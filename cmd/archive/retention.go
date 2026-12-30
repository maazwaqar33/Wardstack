package main

import (
	"context"
	"database/sql"
	"errors"
	"maps"
	"strconv"
	"strings"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

var held = errors.New("location is on hold, no records removed")
var stalePolicy = errors.New("retention version changed, preview this location again")
var needVersion = errors.New("preview retention first and supply -version from the active policy")

type retentionOptions struct {
	apply, remove bool
	hold          string
	version       uint64
	changes       map[string]int
}

func (o *retentionOptions) set(value string) error {
	table, raw, ok := strings.Cut(value, "=")
	days, err := strconv.Atoi(raw)
	if !ok || err != nil || strconv.Itoa(days) != raw || !store.ValidPeriod(table, days) || o.changes[table] != 0 {
		return invalid
	}
	if o.changes == nil {
		o.changes = map[string]int{}
	}
	o.changes[table] = days
	return nil
}

func (o retentionOptions) validate() error {
	if o.remove && (!o.apply || o.hold != "" || len(o.changes) > 0) {
		return invalid
	}
	if o.apply && !o.remove && o.hold == "" && len(o.changes) == 0 {
		return invalid
	}
	if o.hold != "" {
		if (o.hold != "on" && o.hold != "off") || !o.apply || len(o.changes) > 0 {
			return invalid
		}
	}
	if !o.apply && o.version != 0 {
		return invalid
	}
	if o.apply && o.version == 0 && o.hold != "on" {
		return needVersion
	}
	return nil
}

type retentionResult struct {
	scope
	store.RetentionReport
	Held     bool                   `json:"held"`
	Action   string                 `json:"action"`
	Proposed *store.RetentionReport `json:"proposed,omitempty"`
	Previous *store.RetentionPolicy `json:"previous,omitempty"`
}

func retain(ctx context.Context, db *sql.DB, s scope, opts retentionOptions) (retentionResult, error) {
	result := retentionResult{scope: s, Action: "preview"}
	if err := opts.validate(); err != nil {
		return result, err
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: !opts.apply, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if opts.apply {
		// Serialize policy edits, hold changes and the entire removal batch.
		_, err = tx.ExecContext(ctx, `INSERT INTO retention_state(workspace_id,location_id) VALUES(?,?)
 ON DUPLICATE KEY UPDATE held=held`, s.Workspace, s.Location)
		if err != nil {
			return result, err
		}
	}
	current, err := store.ReadRetention(ctx, tx, s.Workspace, s.Location, opts.apply)
	if err != nil {
		return result, err
	}
	if opts.version != 0 && opts.version != current.Version {
		return result, stalePolicy
	}
	var now time.Time
	if err = tx.QueryRowContext(ctx, "SELECT UTC_TIMESTAMP(6)").Scan(&now); err != nil {
		return result, err
	}
	result.RetentionReport = store.NewRetentionReport(current, now)
	result.Held = current.Held
	next := current
	if len(opts.changes) > 0 {
		next.Days = maps.Clone(current.Days)
		maps.Copy(next.Days, opts.changes)
		if maps.Equal(current.Days, next.Days) {
			return result, invalid
		}
		next.Version++
	}
	if !opts.apply {
		if err = result.Preview(ctx, tx, s.Workspace, s.Location); err != nil {
			return result, err
		}
		if len(opts.changes) > 0 {
			proposed := store.NewRetentionReport(next, now)
			if err = proposed.Preview(ctx, tx, s.Workspace, s.Location); err != nil {
				return result, err
			}
			result.Proposed = &proposed
		}
		return result, tx.Commit()
	}
	switch {
	case opts.hold != "":
		result.Action = "hold." + opts.hold
		next.Held = opts.hold == "on"
		next.Version++
		_, err = tx.ExecContext(ctx, `UPDATE retention_state SET held=?,policy_version=policy_version+1
 WHERE workspace_id=? AND location_id=?`, next.Held, s.Workspace, s.Location)
	case len(opts.changes) > 0:
		result.Action = "policy"
		var columns []string
		var values []any
		for _, r := range store.RetentionRules() {
			columns = append(columns, r.Table+"_days=?")
			values = append(values, next.Days[r.Table])
		}
		_, err = tx.ExecContext(ctx, "UPDATE retention_state SET "+strings.Join(columns, ",")+
			",policy_version=policy_version+1 WHERE workspace_id=? AND location_id=?", append(values, s.Workspace, s.Location)...)
	case opts.remove:
		if current.Held {
			return result, held
		}
		result.Action = "delete"
		for _, rule := range store.RetentionRules() {
			res, e := tx.ExecContext(ctx, "DELETE"+rule.Batch(), s.Workspace, s.Location, result.Cutoffs[rule.Table])
			if e != nil {
				return result, e
			}
			n, e := res.RowsAffected()
			if e != nil {
				return result, e
			}
			result.Counts[rule.Table] = n
		}
		_, err = tx.ExecContext(ctx, `UPDATE retention_state SET last_run=?,events_removed=events_removed+?,
 gaps_removed=gaps_removed+?,audits_removed=audits_removed+? WHERE workspace_id=? AND location_id=?`,
			result.AsOf, result.Counts["heartbeats"], result.Counts["signal_gaps"], result.Counts["access_audit"], s.Workspace, s.Location)
	default:
		return result, invalid
	}
	if err != nil {
		return result, err
	}
	if result.Action != "delete" {
		result.Previous = &current
		result.RetentionReport = store.NewRetentionReport(next, now)
		result.Held = next.Held
	}
	if err = audit(ctx, tx, s, "retention."+result.Action); err != nil {
		return result, err
	}
	return result, tx.Commit()
}
