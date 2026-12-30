package events

import (
	"cmp"
	"context"
	"database/sql"
	"slices"
	"strings"
	"time"
)

// Every SQL identifier and select list is fixed here. Each projection
// starts with the scope-local evidence key, server timestamp and source.
// Notification attempts belong to a service, not to the affected agent.
type projection struct {
	kind, table, key, stamp, fields, code string
}

// Compute the same code for reads and predicates. A receipt can succeed
// even when its queue needs review. Missing or stale readings are unrated.
const heartbeatCode = `CASE
 WHEN pending IS NULL OR observed_at IS NULL OR observed_at<=received_at-INTERVAL 120 SECOND OR observed_at>received_at THEN 'unrated'
 WHEN pending>=8064 THEN 'critical' WHEN pending>=60 THEN 'backlog' ELSE 'normal' END`
const snapshotCode = `CASE WHEN incomplete AND outcome IN ('baseline','compared')
 THEN CONCAT(outcome,'.partial') ELSE outcome END`

var projections = [...]projection{
	{Heartbeat, "heartbeats", "revision", "received_at", "source_id,observed_at,pending", heartbeatCode},
	{GapOpened, "signal_gaps", "id", "opened_at", "source_id,last_seen,rule_version", "'missing'"},
	{GapClosed, "signal_gaps", "id", "closed_at", "source_id,rule_version", "COALESCE(resolution,'')"},
	// Match the Go allowlist byte for byte even on a case-insensitive database.
	{Audit, "access_audit", "id", "occurred_at", "source_id", "CAST(operation AS BINARY)"},
	{Snapshot, "account_snapshots", "id", "captured_at", "source_id,observed_at,incomplete", snapshotCode},
	{Delivery, "notification_attempts", "id", "finished_at", "NULL,incident_id,route_kind,attempt", "outcome"},
}

func Known(kind string) bool {
	for _, p := range projections {
		if p.kind == kind {
			return true
		}
	}
	return false
}

type Query struct {
	From, To               time.Time
	Source, High           uint64
	Type                   string
	Risk, Outcome, Summary string
	Limit                  int
	// Exact evidence lookup bypasses the listing window.
	Key     uint64
	Related bool `json:"-"`
	Before  time.Time
	TieType string
	TieKey  uint64
}

// Newest first, then type ascending, then numeric key descending.
// This is also the seek order used by each individual SQL query.
func compare(a, b Record) int {
	if c := b.Recorded.Compare(a.Recorded); c != 0 {
		return c
	}
	if c := strings.Compare(a.Type, b.Type); c != 0 {
		return c
	}
	return cmp.Compare(b.Evidence.Key, a.Evidence.Key)
}

// Read takes at most limit+1 rows per index. All reads in a page share one
// snapshot, including the two distinct transitions of a reporting gap.
func Read(ctx context.Context, tx *sql.Tx, workspace, location uint64, q Query) ([]Record, bool, error) {
	records := make([]Record, 0, q.Limit+1)
	for _, p := range projections {
		if (q.Type != "" && q.Type != p.kind) || (q.Source != 0 && p.kind == Delivery) {
			continue
		}
		page, err := p.fetch(ctx, tx, workspace, location, q)
		if err != nil {
			return nil, false, err
		}
		records = append(records, page...)
	}
	slices.SortFunc(records, compare)
	if len(records) > q.Limit {
		return records[:q.Limit], true, nil
	}
	return records, false, nil
}

func (p projection) fetch(ctx context.Context, tx *sql.Tx, workspace, location uint64, q Query) ([]Record, error) {
	var sqlText string
	var args []any
	if q.Key != 0 {
		sqlText = p.key + "=? AND " + p.stamp + " IS NOT NULL"
		args = append(args, q.Key)
	} else {
		condition, values, possible := p.filter(q)
		if !possible {
			return nil, nil
		}
		sqlText = p.stamp + ">=? AND " + p.stamp + "<?" + condition
		args = append([]any{q.From, q.To}, values...)
		if q.Source != 0 {
			sqlText += " AND source_id=?"
			args = append(args, q.Source)
		}
		if !q.Before.IsZero() {
			switch strings.Compare(p.kind, q.TieType) {
			case -1:
				sqlText += " AND " + p.stamp + "<?"
				args = append(args, q.Before)
			case 1:
				sqlText += " AND " + p.stamp + "<=?"
				args = append(args, q.Before)
			default:
				sqlText += " AND (" + p.stamp + "<? OR (" + p.stamp + "=? AND " + p.key + "<?))"
				args = append(args, q.Before, q.Before, q.TieKey)
			}
		}
	}
	return p.selectRecords(ctx, tx, workspace, location, q.High, q.Limit+1, sqlText, args...)
}

// List and relationship reads use the same scope, watermark and field allowlist.
// The predicate is fixed by the calling rule. Only values are bound at runtime.
func (p projection) selectRecords(ctx context.Context, tx *sql.Tx, workspace, location, high uint64, limit int, predicate string, values ...any) ([]Record, error) {
	sqlText := "SELECT " + p.key + "," + p.stamp + "," + p.fields + "," + p.code + " FROM " + p.table + " WHERE workspace_id=? AND location_id=? AND (" + predicate + ")"
	args := append([]any{workspace, location}, values...)
	if p.kind == Heartbeat {
		sqlText += " AND revision<=?"
		args = append(args, high)
	}
	sqlText += " ORDER BY " + p.stamp + " DESC," + p.key + " DESC LIMIT ?"
	args = append(args, limit)
	rows, err := tx.QueryContext(ctx, sqlText, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var page []Record
	for rows.Next() {
		r := Record{Version: 1, Workspace: workspace, Location: location, Type: p.kind, Evidence: Evidence{Collection: p.table}}
		if err := r.read(rows); err != nil {
			return nil, err
		}
		page = append(page, r)
	}
	return page, rows.Err()
}
