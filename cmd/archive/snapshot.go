package main

import (
	"bufio"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"strconv"
	"strings"
	"time"

	"github.com/maazwaqar33/Wardstack/db/migrations"
	"github.com/maazwaqar33/Wardstack/internal/store"
)

const format = "wardstack-backup-v1"
const rowLimit = 1_000_000

var notEmpty = errors.New("restore requires a freshly migrated empty database")

type section struct {
	table, columns string
}

// A fixed schema makes SQL independent of archive contents. Do not copy
// live sessions, enrollment grants or generated columns.
var sections = []section{
	{"retention_state", "workspace_id,location_id,held,last_run,events_removed,gaps_removed,audits_removed," + store.PolicyColumns},
	{"installation_owner", "singleton,revision,protected_record"},
	// Restore only the directory. The revoked_at rule below suspends every
	// restored name until the owner issues a new device invitation.
	{"management_operators", "workspace_id,location_id,operator_name,inventory_role,revision,revoked_at"},
	// Preserve the consent revision but leave file intake disabled after restore.
	{"sources", "cert_sha256,workspace_id,location_id,source_id,revoked_at,last_seen,review_days,review_version,review_due_at,review_captured_at,review_signal_at,review_outcome,account_version,collection_mask"},
	{"account_snapshots", "id,workspace_id,location_id,source_id,schedule_version,interval_days,due_at,captured_at,observed_at,export_digest,prior_at,outcome,incomplete,accounts,admins,unknowns,differences,new_admins,decision,decided_at"},
	{"review_history", "workspace_id,location_id,source_id,version,changed_at,action,reason,review_days,due_at,captured_at,signal_at"},
	{"inventory_decisions", "workspace_id,location_id,source_id,revision,reference_revision,observed_at,decided_at,expires_at,decision,cpu_version,memory_version,spool_version,threshold_percent,cpu_result,memory_result,spool_result,operator_name"},
	{"signal_clock", "workspace_id,location_id,revision"},
	{"heartbeats", "workspace_id,location_id,source_id,event_id,observed_at,received_at,revision,linux_arch,logical_cpus,pending,quarantined,refused,memory_total_mib,memory_available_mib,spool_total_mib,spool_available_mib"},
	{"signal_gaps", "id,workspace_id,location_id,source_id,cert_sha256,last_seen,opened_at,closed_at,resolution,rule_version"},
	{"incidents", "id,workspace_id,location_id,source_id,rule_code,rule_version,bucket_at,first_at,last_at,hits,peak,priority,state,version,closed_at,notify_state,notify_attempts,notify_error,notify_next_at,notify_updated_at,assigned_operator,assigned_grant"},
	{"incident_links", "workspace_id,location_id,primary_id,duplicate_id,linked_at"},
	{"notification_recipients", "workspace_id,location_id,incident_id,recipient,route_digest,delivery_state,attempts,failure,next_at,updated_at,lease_version"},
	{"notification_attempts", "id,workspace_id,location_id,incident_id,recipient,lease_version,attempt,route_kind,started_at,finished_at,outcome,failure"},
	{"notification_escalations", "workspace_id,location_id,incident_id,recipient,route_digest,due_at,stopped_at,delivery_state,attempts,failure,next_at,updated_at,lease_version"},
	{"notification_webhooks", "workspace_id,location_id,incident_id,recipient,route_digest,webhook_only,priority,delivery_state,attempts,failure,next_at,updated_at,lease_version"},
	{"incident_steps", "workspace_id,location_id,incident_id,version,changed_at,action,reason,hits,actor_name,previous_operator,next_operator,related_id,related_version"},
	{"access_audit", "id,occurred_at,operation,workspace_id,location_id,source_id,operator_name"},
}

type header struct {
	Format, Schema string
	Created        time.Time
}
type record struct {
	Section string
	Values  [][]byte
}

func (s section) query() string {
	// Text conversion keeps DATETIME(6) independent of driver time parsing.
	fields := strings.Split(s.columns, ",")
	for i, col := range fields {
		if strings.HasSuffix(col, "_at") || col == "last_seen" || col == "last_run" {
			fields[i] = "CAST(" + col + " AS CHAR)"
		}
	}
	return "SELECT " + strings.Join(fields, ",") + " FROM " + s.table
}

func snapshot(ctx context.Context, tx *sql.Tx, enc *json.Encoder) (map[string]int64, error) {
	if err := checkStorage(ctx, tx); err != nil {
		return nil, err
	}
	schema, err := migrations.Fingerprint(ctx, tx)
	if err != nil {
		return nil, err
	}
	if err = enc.Encode(header{format, schema, time.Now().UTC()}); err != nil {
		return nil, err
	}
	counts := map[string]int64{}
	left := int64(rowLimit)
	for _, s := range sections {
		n, err := writeSection(ctx, tx, enc, s, left)
		if err != nil {
			return nil, err
		}
		counts[s.table] = n
		left -= n
	}
	return counts, enc.Encode(counts)
}

func writeSection(ctx context.Context, tx *sql.Tx, enc *json.Encoder, s section, left int64) (int64, error) {
	rows, err := tx.QueryContext(ctx, s.query())
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	values := make([][]byte, strings.Count(s.columns, ",")+1)
	args := make([]any, len(values))
	for i := range values {
		args[i] = &values[i]
	}
	var n int64
	for rows.Next() {
		if n >= left {
			return 0, tooLarge
		}
		if err = rows.Scan(args...); err != nil {
			return 0, err
		}
		if s.table == "retention_state" && !validRetentionRow(values) {
			return invalidArchive
		}
		if err = enc.Encode(record{s.table, values}); err != nil {
			return 0, err
		}
		n++
	}
	if err = rows.Err(); err != nil {
		return 0, err
	}
	return n, enc.Encode(record{Section: s.table})
}

// The journal alone cannot guarantee transactional storage after a manual
// database change. Both snapshot consistency and rollback depend on InnoDB.
func checkStorage(ctx context.Context, tx *sql.Tx) error {
	rows, err := tx.QueryContext(ctx, `SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA=DATABASE() AND ENGINE='InnoDB'`)
	if err != nil {
		return err
	}
	defer rows.Close()
	seen := make(map[string]bool)
	for rows.Next() {
		var table string
		if err = rows.Scan(&table); err != nil {
			return err
		}
		seen[table] = true
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if !seen["wardstack_schema"] {
		return failed
	}
	for _, s := range sections {
		if !seen[s.table] {
			return failed
		}
	}
	return nil
}

func emptyTarget(ctx context.Context, tx *sql.Tx) error {
	if err := checkStorage(ctx, tx); err != nil {
		return err
	}
	var strict bool
	err := tx.QueryRowContext(ctx, `SELECT FIND_IN_SET('STRICT_TRANS_TABLES',@@SESSION.sql_mode)>0
 OR FIND_IN_SET('STRICT_ALL_TABLES',@@SESSION.sql_mode)>0`).Scan(&strict)
	if err != nil || !strict {
		return failed
	}
	if _, err := migrations.Fingerprint(ctx, tx); err != nil {
		return err
	}
	// Serializable reads also protect empty ranges until the restore commits.
	for _, s := range append([]section{{table: "enrollment_grants"}}, sections...) {
		var one int
		err := tx.QueryRowContext(ctx, "SELECT 1 FROM "+s.table+" LIMIT 1").Scan(&one)
		if err == nil {
			return notEmpty
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
	}
	return nil
}

// Check the policy even during offline verification. A restore must never
// derive an expiry from malformed periods or an ambiguous hold value.
func validRetentionRow(values [][]byte) bool {
	rules := store.RetentionRules()
	versionIndex := len(values) - len(rules) - 1
	if versionIndex < 3 || (string(values[2]) != "0" && string(values[2]) != "1") {
		return false
	}
	version, err := strconv.ParseUint(string(values[versionIndex]), 10, 64)
	if err != nil || version == 0 {
		return false
	}
	for i, rule := range rules {
		raw := string(values[versionIndex+1+i])
		days, err := strconv.Atoi(raw)
		if err != nil || strconv.Itoa(days) != raw || !store.ValidPeriod(rule.Table, days) {
			return false
		}
	}
	return true
}

// consume authenticates the complete stream, including the final age chunk.
// A nil transaction performs the same structural verification offline.
func consume(ctx context.Context, plain io.Reader, tx *sql.Tx) (map[string]int64, error) {
	scanner := bufio.NewScanner(plain)
	scanner.Buffer(make([]byte, 32<<10), 128<<10)
	next := func(out any) bool {
		return ctx.Err() == nil && scanner.Scan() && json.Unmarshal(scanner.Bytes(), out) == nil
	}
	var h header
	schema, err := migrations.Fingerprint(ctx, nil)
	if err != nil || !next(&h) || h.Format != format || h.Schema != schema || h.Created.IsZero() {
		return nil, invalidArchive
	}
	counts := map[string]int64{}
	left := rowLimit
	for _, s := range sections {
		counts[s.table] = 0
		width := strings.Count(s.columns, ",") + 1
		args := make([]any, 0, 100*width)
		for {
			var row record
			if !next(&row) || row.Section != s.table {
				return nil, invalidArchive
			}
			if row.Values != nil {
				if len(row.Values) != width || left == 0 || (s.table == "retention_state" && !validRetentionRow(row.Values)) {
					return nil, invalidArchive
				}
				left--
				counts[s.table]++
				for _, v := range row.Values {
					if v == nil {
						args = append(args, nil)
					} else {
						args = append(args, v)
					}
				}
			}
			if len(args) == cap(args) || row.Values == nil {
				if tx != nil && len(args) > 0 {
					if err = s.insert(ctx, tx, args); err != nil {
						return nil, err
					}
				}
				args = args[:0]
			}
			if row.Values == nil {
				break
			}
		}
	}
	var trailer map[string]int64
	if !next(&trailer) || !maps.Equal(counts, trailer) || scanner.Scan() || scanner.Err() != nil {
		return nil, invalidArchive
	}
	return counts, nil
}

func (s section) insert(ctx context.Context, tx *sql.Tx, args []any) error {
	fields := strings.Split(s.columns, ",")
	for i, col := range fields {
		fields[i] = "?"
		// A backup must never reactivate an operator or agent.
		if col == "revoked_at" {
			fields[i] = "COALESCE(?,UTC_TIMESTAMP(6))"
		}
	}
	tuple := "(" + strings.Join(fields, ",") + ")"
	pairs := strings.TrimSuffix(strings.Repeat(tuple+",", len(args)/len(fields)), ",")
	_, err := tx.ExecContext(ctx, "INSERT INTO "+s.table+" ("+s.columns+") VALUES "+pairs, args...)
	return err
}

func reconcile(ctx context.Context, tx *sql.Tx, counts map[string]int64) (map[string]int64, error) {
	for _, s := range sections {
		var n int64
		if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+s.table).Scan(&n); err != nil {
			return nil, err
		}
		if n != counts[s.table] {
			return nil, invalidArchive
		}
	}
	var bad bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM heartbeats h LEFT JOIN signal_clock c
 USING(workspace_id,location_id) WHERE h.revision IS NOT NULL AND (c.revision IS NULL OR h.revision>c.revision))`).Scan(&bad)
	if err != nil {
		return nil, err
	}
	if bad {
		return nil, invalidArchive
	}
	// Foreign keys enforce scope. Reject chains (including cycles and
	// self-links) and groups that exceed the incident review limit.
	err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM incident_links a JOIN incident_links b
 ON b.workspace_id=a.workspace_id AND b.location_id=a.location_id AND b.duplicate_id=a.primary_id)
 OR EXISTS(SELECT 1 FROM incident_links GROUP BY workspace_id,location_id,primary_id HAVING COUNT(*)>20)`).Scan(&bad)
	if err != nil {
		return nil, err
	}
	if bad {
		return nil, invalidArchive
	}
	var now time.Time
	if err = tx.QueryRowContext(ctx, "SELECT UTC_TIMESTAMP(6)").Scan(&now); err != nil {
		return nil, err
	}
	// Apply the same expiry policy before exposing restored rows. Rows under
	// a location hold retain their original age and remain available for review.
	expired := map[string]int64{}
	for _, r := range store.RetentionRules() {
		// Use the recovered location policy, including when the backup spans
		// multiple workspaces. Preserve stored decision expiries as absolute times.
		cutoff := "CAST(? AS DATETIME(6))"
		args := []any{now}
		if r.Clock != "expires_at" {
			cutoff = "DATE_SUB(" + cutoff + ",INTERVAL COALESCE(p." + r.Table + "_days,?) DAY)"
			args = append(args, r.DefaultDays)
		}
		res, err := tx.ExecContext(ctx, "DELETE d FROM "+r.Table+` d LEFT JOIN retention_state p
 ON p.workspace_id=d.workspace_id AND p.location_id=d.location_id
 WHERE d.workspace_id>0 AND d.location_id>0 AND COALESCE(p.held,0)=0 AND d.`+r.Clock+"<"+cutoff, args...)
		if err != nil {
			return nil, err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return nil, err
		}
		expired[r.Table] = n
	}
	return expired, nil
}
