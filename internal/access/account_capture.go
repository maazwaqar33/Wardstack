package access

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

var accountActions = map[int]string{0: "accounts.pause", 1: "accounts.daily", 7: "accounts.weekly", 30: "accounts.monthly30"}

// A new export directory needs new approval, even for the same source.
func (s *Server) accountFeed() []byte {
	if s.accountFiles == nil {
		return nil
	}
	return digest(string(s.binding()) + "/accounts/" + s.accountFiles.Name())
}

func (s *Server) saveAccountSchedule(ctx context.Context, tx *sql.Tx, f *flow) error {
	feed := s.accountFeed()
	if f.days == 0 {
		feed = nil
	}
	result, err := tx.ExecContext(ctx, `UPDATE sources SET account_version=account_version+1,
 account_days=?,account_feed=?,account_due_at=IF(?=0,NULL,UTC_TIMESTAMP(6))
 WHERE workspace_id=? AND location_id=? AND source_id=? AND revoked_at IS NULL
 AND account_version=? AND (account_days<>? OR NOT (account_feed <=> ?))`, f.days, feed, f.days, s.workspace, s.location, f.source, f.scheduleVersion, f.days, feed)
	if err != nil {
		return err
	}
	if n, _ := result.RowsAffected(); n != 1 {
		return conflict
	}
	return nil
}

type accountSchedule struct {
	Source    uint64     `json:"source,string"`
	Version   uint64     `json:"version,string"`
	Days      int        `json:"days"`
	Due       *time.Time `json:"due_at"`
	Active    bool       `json:"active"`
	Suspended bool       `json:"suspended"`
}
type accountSnapshot struct {
	ID          uint64     `json:"id,string"`
	Source      uint64     `json:"source,string"`
	Version     uint64     `json:"version,string"`
	Days        int        `json:"days"`
	Due         time.Time  `json:"due_at"`
	Captured    time.Time  `json:"captured_at"`
	Observed    *time.Time `json:"observed_at"`
	Prior       *time.Time `json:"prior_at"`
	Digest      string     `json:"digest"`
	Outcome     string     `json:"outcome"`
	Incomplete  bool       `json:"incomplete"`
	Accounts    int        `json:"accounts"`
	Admins      int        `json:"admins"`
	Unknowns    int        `json:"unknowns"`
	Differences int        `json:"differences"`
	NewAdmins   int        `json:"new_admins"`
	Decision    *string    `json:"decision"`
	Decided     *time.Time `json:"decided_at"`
}

// The service reads only files from the private export directory. A file
// fingerprint links the supplied prior export to the last accepted capture.
// It is not an assertion of the publisher's identity.
func (s *Server) summarizeAccounts(a *accountSnapshot, last *time.Time, expected []byte) []byte {
	current, err := s.readAccounts(a.Source, false)
	if err != nil {
		a.Outcome = "invalid"
		if errors.Is(err, os.ErrNotExist) {
			a.Outcome = "missing"
		}
		return nil
	}
	if current.at.After(a.Captured) || current.at.Before(a.Captured.Add(-24*time.Hour)) ||
		(last != nil && !current.at.After(*last)) {
		a.Outcome = "stale"
		return nil
	}
	a.Observed = &current.at
	a.Incomplete = current.partial
	a.Accounts = len(current.rows)
	for _, v := range current.rows {
		if v.admin == "yes" {
			a.Admins++
		}
		if v.admin == "unknown" || v.status == "unknown" {
			a.Unknowns++
		}
	}
	a.Outcome = "baseline"
	if last != nil {
		prior, err := s.readAccounts(a.Source, true)
		if err != nil || !same(expected, prior.digest) || !prior.at.Equal(*last) {
			a.Outcome = "gap"
		} else {
			a.Prior = last
			a.Outcome = "compared"
			a.Incomplete = a.Incomplete || prior.partial
			a.Differences, a.NewAdmins = accountChanges(prior, current)
		}
	}
	return current.digest
}

// Keep the source locked through capture so pause, rotation and revocation
// cannot commit between permission checks and reading the approved export.
func (s *Server) captureAccount(ctx context.Context) (bool, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var a accountSnapshot
	err = tx.QueryRowContext(ctx, `SELECT source_id,account_version,account_days,account_due_at,UTC_TIMESTAMP(6)
 FROM sources WHERE workspace_id=? AND location_id=? AND revoked_at IS NULL AND account_feed=? AND account_due_at<=UTC_TIMESTAMP(6)
 ORDER BY account_due_at,source_id LIMIT 1 FOR UPDATE SKIP LOCKED`, s.workspace, s.location, s.accountFeed()).Scan(&a.Source, &a.Version, &a.Days, &a.Due, &a.Captured)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	policy, err := store.ReadRetention(ctx, tx, s.workspace, s.location, true)
	if err != nil {
		return false, err
	}
	var last *time.Time
	var expected []byte
	err = tx.QueryRowContext(ctx, `SELECT observed_at,export_digest FROM account_snapshots
 WHERE workspace_id=? AND location_id=? AND source_id=? AND schedule_version=?
 AND observed_at IS NOT NULL AND captured_at>=UTC_TIMESTAMP(6)-INTERVAL ? DAY
 ORDER BY observed_at DESC LIMIT 1`, s.workspace, s.location, a.Source, a.Version, policy.Days["account_snapshots"]).Scan(&last, &expected)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return false, err
	}
	hash := s.summarizeAccounts(&a, last, expected)
	_, err = tx.ExecContext(ctx, `INSERT INTO account_snapshots
 (workspace_id,location_id,source_id,schedule_version,interval_days,due_at,captured_at,observed_at,export_digest,prior_at,
 outcome,incomplete,accounts,admins,unknowns,differences,new_admins) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
		s.workspace, s.location, a.Source, a.Version, a.Days, a.Due, a.Captured, a.Observed, hash, a.Prior,
		a.Outcome, a.Incomplete, a.Accounts, a.Admins, a.Unknowns, a.Differences, a.NewAdmins)
	if err != nil {
		return false, err
	}
	// Advance from the scheduled time, skipping missed slots rather than
	// creating multiple records from a single export after an outage.
	interval := time.Duration(a.Days) * 24 * time.Hour
	next := a.Due.Add((a.Captured.Sub(a.Due)/interval + 1) * interval)
	_, err = tx.ExecContext(ctx, `UPDATE sources SET account_due_at=? WHERE workspace_id=? AND location_id=? AND source_id=?`,
		next, s.workspace, s.location, a.Source)
	if err != nil {
		return false, err
	}
	if err = s.audit(ctx, tx, "accounts.capture", a.Source); err != nil {
		return false, err
	}
	return true, tx.Commit()
}

func (s *Server) CaptureAccountSnapshots(parent context.Context) error {
	if s.accountFiles == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(parent, 10*time.Second)
	defer cancel()
	for range 10 {
		more, err := s.captureAccount(ctx)
		if err != nil || !more {
			return err
		}
	}
	return nil
}
