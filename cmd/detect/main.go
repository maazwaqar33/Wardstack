// Command detect evaluates one authorized workspace and location at a time.
// It has no access to the owner vault or to any response mechanism.
package main

import (
	"context"
	"database/sql"
	"errors"
	"flag"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

type rule struct {
	code, query string
}

// All buckets use database UTC wall times. A fresh backlog observation
// describes the agent at collection time. Stale replays cannot raise it.
var rules = []rule{
	{"signal_gap", `SELECT source_id AS src,opened_at AS bucket,opened_at AS first_hit,
 opened_at AS last_hit,1 AS n,0 AS peak_value,1 AS urgency FROM signal_gaps
 WHERE workspace_id=? AND location_id=? AND (active=1 OR opened_at>=UTC_TIMESTAMP(6)-INTERVAL 1 DAY)`},
	{"access_denials", `SELECT 0 AS src,
 TIMESTAMPADD(MINUTE,5*(MINUTE(occurred_at) DIV 5),CAST(DATE_FORMAT(occurred_at,'%Y-%m-%d %H:00:00') AS DATETIME)) AS bucket,
 MIN(occurred_at) AS first_hit,MAX(occurred_at) AS last_hit,COUNT(*) AS n,0 AS peak_value,IF(COUNT(*)>=10,1,2) AS urgency
 FROM access_audit WHERE workspace_id=? AND location_id=?
 AND occurred_at>=UTC_TIMESTAMP(6)-INTERVAL 1 DAY AND occurred_at<=UTC_TIMESTAMP(6)
 AND operation IN ('access.denied','enrollment.denied') GROUP BY bucket HAVING COUNT(*)>=5`},
	{"queue_backlog", `SELECT source_id AS src,CAST(DATE_FORMAT(received_at,'%Y-%m-%d %H:00:00') AS DATETIME) AS bucket,
 MIN(received_at) AS first_hit,MAX(received_at) AS last_hit,COUNT(*) AS n,MAX(pending) AS peak_value,
 IF(MAX(pending)>=8064,1,2) AS urgency FROM heartbeats
 WHERE workspace_id=? AND location_id=? AND received_at>=UTC_TIMESTAMP(6)-INTERVAL 1 DAY
 AND received_at<=UTC_TIMESTAMP(6) AND pending>=60 AND observed_at>received_at-INTERVAL 120 SECOND
 GROUP BY source_id,bucket`},
}

// Read one bounded set of changed groups, then upsert it in one statement.
// Another worker may commit a larger count meanwhile. Never downgrade it.
func (r rule) evaluate(ctx context.Context, db *sql.DB, workspace, location uint64) error {
	query := `SELECT m.src,m.bucket,m.first_hit,m.last_hit,m.n,m.peak_value,m.urgency FROM (` + r.query + `) m
 LEFT JOIN incidents i ON i.workspace_id=? AND i.location_id=? AND i.rule_code=? AND i.rule_version=1
 AND i.source_id=m.src AND i.bucket_at=m.bucket
 WHERE i.id IS NULL OR i.hits<m.n ORDER BY m.urgency,m.bucket,m.src LIMIT 100`
	rows, err := db.QueryContext(ctx, query, workspace, location, workspace, location, r.code)
	if err != nil {
		return err
	}
	defer rows.Close()
	var args []any
	for rows.Next() {
		var src, count, peak, priority uint64
		var bucket, first, last time.Time
		if err = rows.Scan(&src, &bucket, &first, &last, &count, &peak, &priority); err != nil {
			return err
		}
		args = append(args, workspace, location, src, r.code, bucket, first, last, count, peak, priority)
	}
	if err = rows.Err(); err != nil || len(args) == 0 {
		return err
	}
	values := strings.TrimSuffix(strings.Repeat("(?,?,?,?,1,?,?,?,?,?,?),", len(args)/10), ",")
	// A resolved case with additional evidence needs review again. A deliberate
	// dismissal remains in force for its window. Compare hits before assigning it.
	_, err = db.ExecContext(ctx, `INSERT INTO incidents
 (workspace_id,location_id,source_id,rule_code,rule_version,bucket_at,first_at,last_at,hits,peak,priority)
 VALUES `+values+` AS incoming ON DUPLICATE KEY UPDATE
 version=incidents.version+(incoming.hits>incidents.hits),
 closed_at=IF(incoming.hits>incidents.hits AND incidents.state='resolved',NULL,incidents.closed_at),
 state=IF(incoming.hits>incidents.hits AND incidents.state='resolved','open',incidents.state),
 first_at=LEAST(incidents.first_at,incoming.first_at),last_at=GREATEST(incidents.last_at,incoming.last_at),
 peak=GREATEST(incidents.peak,incoming.peak),priority=LEAST(incidents.priority,incoming.priority),
 hits=GREATEST(incidents.hits,incoming.hits)`, args...)
	return err
}

// A change hint only. Delayed commits and equal timestamps can evade a hint,
// so every regular pass still evaluates all rules from the original evidence.
const latest = `SELECT
 COALESCE((SELECT id FROM signal_gaps WHERE workspace_id=? AND location_id=? ORDER BY id DESC LIMIT 1),0),
 COALESCE((SELECT id FROM access_audit WHERE workspace_id=? AND location_id=? ORDER BY occurred_at DESC,id DESC LIMIT 1),0),
 COALESCE((SELECT revision FROM heartbeats WHERE workspace_id=? AND location_id=? ORDER BY revision DESC LIMIT 1),0)`

var sizeChecks = map[string]string{
	"signal_gap":     "SELECT 1 FROM signal_gaps WHERE workspace_id=? AND location_id=? LIMIT 10001",
	"access_denials": "SELECT 1 FROM access_audit WHERE workspace_id=? AND location_id=? AND occurred_at>=UTC_TIMESTAMP(6)-INTERVAL 1 DAY LIMIT 10001",
	"queue_backlog":  "SELECT 1 FROM heartbeats WHERE workspace_id=? AND location_id=? AND received_at>=UTC_TIMESTAMP(6)-INTERVAL 1 DAY LIMIT 10001",
}

// Run serially in the idle time between ordinary passes. Stop extra polling
// for the rest of this interval on error or excessive input for a rule.
func pollChanges(ctx context.Context, db *sql.DB, workspace, location uint64) error {
	var previous [3]uint64
	skip := make(map[string]bool)
	tick := time.NewTicker(3 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-tick.C:
		}
		check, stop := context.WithTimeout(ctx, 1500*time.Millisecond)
		var current [3]uint64
		err := db.QueryRowContext(check, latest, workspace, location, workspace, location, workspace, location).
			Scan(&current[0], &current[1], &current[2])
		if err != nil {
			stop()
			return err
		}
		markers := map[string]int{"signal_gap": 0, "access_denials": 1, "queue_backlog": 2}
		for _, r := range rules {
			i, ok := markers[r.code]
			if !ok || skip[r.code] || current[i] == previous[i] {
				continue
			}
			var count int
			err = db.QueryRowContext(check, "SELECT COUNT(*) FROM ("+sizeChecks[r.code]+") bounded", workspace, location).Scan(&count)
			if err != nil {
				break
			}
			if count > 10000 {
				skip[r.code] = true
				continue
			}
			if err = r.evaluate(check, db, workspace, location); err != nil {
				break
			}
		}
		stop()
		if err != nil {
			return err
		}
		previous = current
	}
}

func run() error {
	workspace := flag.Uint64("workspace", 0, "workspace ID")
	location := flag.Uint64("location", 0, "location ID")
	watch := flag.Bool("watch", false, "evaluate every 30 seconds")
	fast := flag.Bool("fast", false, "also check small scopes for changes every three seconds in watch mode")
	flag.Parse()
	if *fast && !*watch {
		return errors.New("-fast requires -watch")
	}
	if *workspace == 0 || *location == 0 || flag.NArg() != 0 {
		return errors.New("provide positive workspace and location IDs")
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	db, err := store.Open(ctx, "wardstack_detect")
	if err != nil {
		return err
	}
	defer db.Close()
	for {
		failed := false
		for _, r := range rules {
			check, stop := context.WithTimeout(ctx, 6*time.Second)
			err = r.evaluate(check, db, *workspace, *location)
			stop()
			if ctx.Err() != nil {
				return nil
			}
			if err != nil {
				log.Printf("evaluation failed for %s", r.code)
				failed = true
			}
		}
		if !*watch {
			if failed {
				return errors.New("incomplete evaluation")
			}
			return nil
		}
		idle, finish := context.WithTimeout(ctx, 30*time.Second)
		if *fast && !failed {
			if err := pollChanges(idle, db, *workspace, *location); err != nil && idle.Err() == nil {
				log.Print("extra polling paused until next full evaluation")
			}
		}
		<-idle.Done()
		finish()
		if ctx.Err() != nil {
			return nil
		}
	}
}
func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
