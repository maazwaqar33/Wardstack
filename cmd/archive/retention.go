package main

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

var held = errors.New("location is on hold, no records removed")

// Limit each category independently so a large event backlog cannot starve
// closed gaps or audits. Keep deduplication history beyond the replay window.
type expiry struct {
	table, column, order string
	days                 int
}

var rules = []expiry{
	{"heartbeats", "received_at", "received_at,source_id,event_id", 14},
	{"signal_gaps", "closed_at", "closed_at,id", 90},
	{"incidents", "closed_at", "closed_at,id", 90},
	{"review_history", "changed_at", "changed_at,source_id,version", 180},
	{"account_snapshots", "captured_at", "captured_at,id", 90},
	// Each assessment carries the expiry set by the policy at decision time.
	{"inventory_decisions", "expires_at", "expires_at,source_id,revision", 0},
	{"access_audit", "occurred_at", "occurred_at,id", 180},
}

func (r expiry) cutoff(now time.Time) time.Time { return now.UTC().AddDate(0, 0, -r.days) }

type retentionResult struct {
	scope
	AsOf   time.Time        `json:"as_of"`
	Held   bool             `json:"held"`
	Action string           `json:"action"`
	Counts map[string]int64 `json:"counts,omitempty"`
}

func retain(ctx context.Context, db *sql.DB, s scope, apply bool, hold string) (retentionResult, error) {
	result := retentionResult{scope: s, Action: "preview", Counts: map[string]int64{}}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: !apply, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if apply {
		// The scope row serializes hold changes with the whole deletion batch.
		_, err = tx.ExecContext(ctx, `INSERT INTO retention_state(workspace_id,location_id) VALUES(?,?)
 ON DUPLICATE KEY UPDATE held=held`, s.Workspace, s.Location)
		if err != nil {
			return result, err
		}
	}
	err = tx.QueryRowContext(ctx, `SELECT UTC_TIMESTAMP(6),COALESCE((SELECT held FROM retention_state
 WHERE workspace_id=? AND location_id=?),0)`, s.Workspace, s.Location).Scan(&result.AsOf, &result.Held)
	if err != nil {
		return result, err
	}
	if hold != "" {
		result.Action = "hold." + hold
		result.Held = hold == "on"
		if _, err = tx.ExecContext(ctx, "UPDATE retention_state SET held=? WHERE workspace_id=? AND location_id=?", result.Held, s.Workspace, s.Location); err != nil {
			return result, err
		}
	} else {
		if apply && result.Held {
			return result, held
		}
		for _, rule := range rules {
			// Only fixed identifiers from rules are appended. NULL closed_at keeps
			// unresolved gaps out of the eligible set.
			fragment := " FROM " + rule.table + " WHERE workspace_id=? AND location_id=? AND " + rule.column + "<? ORDER BY " + rule.order + " LIMIT 500"
			args := []any{s.Workspace, s.Location, rule.cutoff(result.AsOf)}
			if !apply {
				var n int64
				err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM (SELECT 1"+fragment+") batch", args...).Scan(&n)
				if err != nil {
					return result, err
				}
				result.Counts[rule.table] = n
				continue
			}
			res, e := tx.ExecContext(ctx, "DELETE"+fragment, args...)
			if e != nil {
				return result, e
			}
			n, e := res.RowsAffected()
			if e != nil {
				return result, e
			}
			result.Counts[rule.table] = n
		}
		if !apply {
			return result, tx.Commit()
		}
		result.Action = "delete"
		_, err = tx.ExecContext(ctx, `UPDATE retention_state SET last_run=?,events_removed=events_removed+?,
 gaps_removed=gaps_removed+?,audits_removed=audits_removed+? WHERE workspace_id=? AND location_id=?`,
			result.AsOf, result.Counts["heartbeats"], result.Counts["signal_gaps"], result.Counts["access_audit"], s.Workspace, s.Location)
		if err != nil {
			return result, err
		}
	}
	if err = audit(ctx, tx, s, "retention."+result.Action); err != nil {
		return result, err
	}
	return result, tx.Commit()
}
