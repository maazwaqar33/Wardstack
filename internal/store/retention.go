package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
)

// SQL identifiers only come from this fixed list. The order also defines
// the policy columns in a backup. Keep defaults aligned with migrations 043 and 046.
type RetentionRule struct {
	Table, Clock, Order string
	DefaultDays         int
}

var retentionRules = [...]RetentionRule{
	{"heartbeats", "received_at", "received_at,source_id,event_id", 14},
	{"signal_gaps", "closed_at", "closed_at,id", 90},
	{"incidents", "closed_at", "closed_at,id", 90},
	{"review_history", "changed_at", "changed_at,source_id,version", 180},
	{"account_snapshots", "captured_at", "captured_at,id", 90},
	{"inventory_decisions", "expires_at", "expires_at,source_id,revision", 180},
	{"access_audit", "occurred_at", "occurred_at,id", 180},
	{"privilege_history", "changed_at", "changed_at,directory_id,identity_id,version", 180},
}

func RetentionRules() [len(retentionRules)]RetentionRule { return retentionRules }

const PolicyColumns = "policy_version,heartbeats_days,signal_gaps_days,incidents_days,review_history_days,account_snapshots_days,inventory_decisions_days,access_audit_days,privilege_history_days"

type RetentionPolicy struct {
	Version uint64         `json:"version,string"`
	Held    bool           `json:"held"`
	Days    map[string]int `json:"days"`
}

func ValidPeriod(table string, days int) bool {
	if days < 1 || days > 3650 {
		return false
	}
	if table == "heartbeats" && time.Duration(days)*24*time.Hour <= heartbeat.ReplayWindow {
		return false
	}
	for _, r := range retentionRules {
		if table == r.Table {
			return true
		}
	}
	return false
}

type policyReader interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

// A missing scope uses the installation defaults. A failed read must never
// silently shorten a configured period. Writers can lock the reviewed policy.
func ReadRetention(ctx context.Context, db policyReader, workspace, location uint64, lock bool) (RetentionPolicy, error) {
	p := RetentionPolicy{Version: 1, Days: map[string]int{}}
	stmt := "SELECT held," + PolicyColumns + " FROM retention_state WHERE workspace_id=? AND location_id=?"
	if lock {
		stmt += " FOR SHARE"
	}
	var periods [len(retentionRules)]int
	dest := []any{&p.Held, &p.Version}
	for i := range periods {
		dest = append(dest, &periods[i])
	}
	err := db.QueryRowContext(ctx, stmt, workspace, location).Scan(dest...)
	if err != nil && err != sql.ErrNoRows {
		return p, err
	}
	if p.Version == 0 {
		return p, errors.New("invalid retention version")
	}
	for i, r := range retentionRules {
		days := periods[i]
		if err == sql.ErrNoRows {
			days = r.DefaultDays
		}
		if !ValidPeriod(r.Table, days) {
			return p, errors.New("invalid retention period")
		}
		p.Days[r.Table] = days
	}
	return p, nil
}

type RetentionReport struct {
	Policy  RetentionPolicy      `json:"policy"`
	AsOf    time.Time            `json:"as_of"`
	Cutoffs map[string]time.Time `json:"cutoffs"`
	Counts  map[string]int64     `json:"counts"`
	More    map[string]bool      `json:"more,omitempty"`
}

func NewRetentionReport(policy RetentionPolicy, now time.Time) RetentionReport {
	report := RetentionReport{Policy: policy, AsOf: now.UTC(), Cutoffs: map[string]time.Time{}, Counts: map[string]int64{}}
	for _, r := range retentionRules {
		// A policy change only affects decisions made after the change.
		cutoff := report.AsOf
		if r.Clock != "expires_at" {
			cutoff = cutoff.AddDate(0, 0, -policy.Days[r.Table])
		}
		report.Cutoffs[r.Table] = cutoff
	}
	return report
}

// Preview and removal use the same ordered, bounded candidate set.
// NULL closing timestamps keep open cases and gaps out of both.
func (r RetentionRule) candidates() string {
	return " FROM " + r.Table + " WHERE workspace_id=? AND location_id=? AND " + r.Clock + "<? ORDER BY " + r.Order
}

func (r RetentionRule) Batch() string { return r.candidates() + " LIMIT 500" }

// Look one row beyond the removal limit. A full batch alone does not
// establish that another batch will be needed.
func (p *RetentionReport) Preview(ctx context.Context, tx *sql.Tx, workspace, location uint64) error {
	p.More = make(map[string]bool, len(retentionRules))
	for _, r := range retentionRules {
		var n int64
		err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM (SELECT 1"+r.candidates()+" LIMIT 501) batch", workspace, location, p.Cutoffs[r.Table]).Scan(&n)
		if err != nil {
			return err
		}
		p.Counts[r.Table] = min(n, 500)
		p.More[r.Table] = n > 500
	}
	return nil
}
