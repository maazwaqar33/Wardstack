// Command coverage is an offline operator CLI for the dedicated local lab reader.
// The account is trusted across the lab. It is never exposed to browser clients.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

func run() error {
	workspace := flag.Uint64("workspace", 0, "workspace ID")
	location := flag.Uint64("location", 0, "location ID")
	gaps := flag.Bool("gaps", false, "list gap history in ID order")
	after := flag.Uint64("after", 0, "start after this source ID or gap ID")
	flag.Parse()
	if *workspace == 0 || *location == 0 || flag.NArg() != 0 {
		return fmt.Errorf("specify positive -workspace and -location IDs")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	db, err := store.Open(ctx, "wardstack_reader")
	if err != nil {
		return err
	}
	defer db.Close()
	if *gaps {
		rows, err := db.QueryContext(ctx, `SELECT id,source_id,last_seen,opened_at,closed_at,resolution,rule_version FROM signal_gaps WHERE workspace_id=? AND location_id=? AND id>? ORDER BY id LIMIT 100`, *workspace, *location, *after)
		if err != nil {
			return err
		}
		defer rows.Close()
		encoder := json.NewEncoder(os.Stdout)
		for rows.Next() {
			var gap struct {
				ID, Source       uint64
				LastSeen, Opened time.Time
				Closed           *time.Time
				Resolution       *string
				Rule             uint16
			}
			if err := rows.Scan(&gap.ID, &gap.Source, &gap.LastSeen, &gap.Opened, &gap.Closed, &gap.Resolution, &gap.Rule); err != nil {
				return err
			}
			if err := encoder.Encode(gap); err != nil {
				return err
			}
		}
		return rows.Err()
	}
	rows, err := db.QueryContext(ctx, `SELECT source_id,last_seen,CASE
 WHEN revoked_at IS NOT NULL THEN 'revoked'
 WHEN last_seen IS NULL OR last_seen>UTC_TIMESTAMP(6) THEN 'unknown'
 WHEN last_seen<=UTC_TIMESTAMP(6)-INTERVAL 120 SECOND THEN 'missed'
 ELSE 'reporting' END
 FROM sources WHERE workspace_id=? AND location_id=? AND source_id>? ORDER BY source_id LIMIT 100`, *workspace, *location, *after)
	if err != nil {
		return err
	}
	defer rows.Close()
	encoder := json.NewEncoder(os.Stdout)
	for rows.Next() {
		var result struct {
			Source   uint64
			LastSeen *time.Time
			Status   string
		}
		if err := rows.Scan(&result.Source, &result.LastSeen, &result.Status); err != nil {
			return err
		}
		if err := encoder.Encode(result); err != nil {
			return err
		}
	}
	return rows.Err()
}
func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
