package access

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

const accountPage = 20

func (s *Server) accountReviews(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	if _, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie))); err != nil {
		reply(w, nil, err)
		return
	}
	params, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		w.WriteHeader(400)
		return
	}
	for key, v := range params {
		valid := len(v) == 1 && ((key == "source" || key == "before") && accountAlias(v[0]) ||
			key == "view" && (v[0] == "scheduled" || v[0] == "follow_up"))
		if !valid {
			w.WriteHeader(400)
			return
		}
	}
	view := params.Get("view")
	if view != "" && params.Has("source") {
		w.WriteHeader(400)
		return
	}
	source, _ := strconv.ParseUint(params.Get("source"), 10, 64)
	before, _ := strconv.ParseUint(params.Get("before"), 10, 64)
	result := map[string]any{"configured": s.accountFiles != nil}
	if view == "scheduled" {
		schedules, e := s.accountSchedules(ctx, before)
		if len(schedules) > accountPage {
			result["next"] = strconv.FormatUint(schedules[accountPage-1].Source, 10)
			schedules = schedules[:accountPage]
		}
		result["schedules"] = schedules
		reply(w, result, e)
		return
	}
	// Read the visibility period and the account page from one snapshot.
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer tx.Rollback()
	policy, err := store.ReadRetention(ctx, tx, s.workspace, s.location, false)
	if err != nil {
		reply(w, nil, err)
		return
	}
	days := policy.Days["account_snapshots"]
	result["retention_days"] = days
	if source != 0 {
		a := accountSchedule{Source: source}
		err = tx.QueryRowContext(ctx, `SELECT account_version,account_days,account_due_at,revoked_at IS NULL,
   account_days>0 AND NOT (account_feed <=> ?)
   FROM sources WHERE workspace_id=? AND location_id=? AND source_id=?`, s.accountFeed(), s.workspace, s.location, source).Scan(&a.Version, &a.Days, &a.Due, &a.Active, &a.Suspended)
		if errors.Is(err, sql.ErrNoRows) {
			w.WriteHeader(404)
			return
		}
		if err != nil {
			reply(w, nil, err)
			return
		}
		result["schedule"] = a
	}
	items, err := s.accountHistory(ctx, tx, source, before, view, days)
	if len(items) > accountPage {
		result["next"] = strconv.FormatUint(items[accountPage-1].ID, 10)
		items = items[:accountPage]
	}
	result["items"] = items
	if err == nil {
		err = tx.Commit()
	}
	reply(w, result, err)
}

func (s *Server) accountSchedules(ctx context.Context, before uint64) ([]accountSchedule, error) {
	query := `SELECT source_id,account_version,account_days,account_due_at,NOT (account_feed <=> ?) FROM sources
 WHERE workspace_id=? AND location_id=? AND revoked_at IS NULL AND account_due_at IS NOT NULL`
	args := []any{s.accountFeed(), s.workspace, s.location}
	if before != 0 {
		query += " AND source_id<?"
		args = append(args, before)
	}
	rows, err := s.db.QueryContext(ctx, query+" ORDER BY source_id DESC LIMIT ?", append(args, accountPage+1)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []accountSchedule{}
	for rows.Next() {
		v := accountSchedule{Active: true}
		if err = rows.Scan(&v.Source, &v.Version, &v.Days, &v.Due, &v.Suspended); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func (s *Server) accountHistory(ctx context.Context, tx *sql.Tx, source, before uint64, view string, days int) ([]accountSnapshot, error) {
	query := `SELECT id,source_id,schedule_version,interval_days,due_at,captured_at,observed_at,prior_at,
 COALESCE(HEX(export_digest),''),outcome,incomplete,accounts,admins,unknowns,differences,new_admins,decision,decided_at
 FROM account_snapshots WHERE workspace_id=? AND location_id=? AND captured_at>=UTC_TIMESTAMP(6)-INTERVAL ? DAY`
	args := []any{s.workspace, s.location, days}
	switch {
	case source != 0:
		query += " AND source_id=?"
		args = append(args, source)
	case view == "follow_up":
		query += " AND decision='follow_up'"
	default:
		query += " AND decision IS NULL"
	}
	if before != 0 {
		query += " AND id<?"
		args = append(args, before)
	}
	rows, err := tx.QueryContext(ctx, query+" ORDER BY id DESC LIMIT ?", append(args, accountPage+1)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []accountSnapshot{}
	for rows.Next() {
		var a accountSnapshot
		if err = rows.Scan(&a.ID, &a.Source, &a.Version, &a.Days, &a.Due, &a.Captured, &a.Observed, &a.Prior, &a.Digest, &a.Outcome,
			&a.Incomplete, &a.Accounts, &a.Admins, &a.Unknowns, &a.Differences, &a.NewAdmins, &a.Decision, &a.Decided); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *Server) decideAccountSnapshot(r *http.Request) (any, error) {
	var in struct {
		ID       uint64 `json:"id,string"`
		Source   uint64 `json:"source,string"`
		Decision string `json:"decision"`
	}
	if decode(r, &in) != nil || in.ID == 0 || in.Source == 0 || (in.Decision != "reviewed" && in.Decision != "follow_up") {
		return nil, badCase
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var ownerID int
	err = tx.QueryRowContext(ctx, `SELECT singleton FROM installation_owner WHERE singleton=1 AND session_digest=?
 AND session_expiry>UTC_TIMESTAMP(6) FOR SHARE`, s.sessionDigest(cookie(r, sessionCookie))).Scan(&ownerID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, denied
	}
	if err != nil {
		return nil, err
	}
	policy, err := store.ReadRetention(ctx, tx, s.workspace, s.location, true)
	if err != nil {
		return nil, err
	}
	result, err := tx.ExecContext(ctx, `UPDATE account_snapshots SET decision=?,decided_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND source_id=? AND id=? AND decision IS NULL
 AND captured_at>=UTC_TIMESTAMP(6)-INTERVAL ? DAY`, in.Decision, s.workspace, s.location, in.Source, in.ID, policy.Days["account_snapshots"])
	if err != nil {
		return nil, err
	}
	if n, _ := result.RowsAffected(); n != 1 {
		return nil, conflict
	}
	if err = s.audit(ctx, tx, "accounts."+in.Decision, in.Source); err != nil {
		return nil, err
	}
	return map[string]bool{"done": true}, tx.Commit()
}
