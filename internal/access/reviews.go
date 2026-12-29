package access

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"time"
)

// Capture each due source once. An overdue review stays due until a decision.
// A missing last_seen is evidence of missing reporting, never a time of zero.
func (s *Server) CaptureReviews(parent context.Context) error {
	ctx, cancel := context.WithTimeout(parent, 4*time.Second)
	defer cancel()
	_, err := s.db.ExecContext(ctx, `UPDATE sources SET review_captured_at=UTC_TIMESTAMP(6),
 review_signal_at=last_seen,review_version=review_version+1
 WHERE workspace_id=? AND location_id=? AND revoked_at IS NULL
 AND review_captured_at IS NULL AND review_due_at<=UTC_TIMESTAMP(6)
 ORDER BY review_due_at,source_id LIMIT 100`, s.workspace, s.location)
	return err
}

type sourceReview struct {
	ID       uint64     `json:"id,string"`
	Version  uint64     `json:"version,string"`
	Days     int        `json:"days"`
	Due      *time.Time `json:"due_at"`
	Captured *time.Time `json:"captured_at"`
	Signal   *time.Time `json:"signal_at"`
	Outcome  *string    `json:"outcome"`
	Last     *time.Time `json:"last_seen"`
}

const reviewSelect = `SELECT source_id,review_version,review_days,review_due_at,
 review_captured_at,review_signal_at,review_outcome,last_seen
 FROM sources WHERE workspace_id=? AND location_id=? AND revoked_at IS NULL`

func (v *sourceReview) scan(row interface{ Scan(...any) error }) error {
	return row.Scan(&v.ID, &v.Version, &v.Days, &v.Due, &v.Captured, &v.Signal, &v.Outcome, &v.Last)
}

// Zero means disabled, -1 means one calendar month, otherwise UTC days.
func nextReview(now time.Time, days int) *time.Time {
	if days == 0 {
		return nil
	}
	next := now.AddDate(0, 0, days)
	if days == -1 {
		end := time.Date(now.Year(), now.Month()+2, 0, 0, 0, 0, 0, time.UTC)
		next = time.Date(end.Year(), end.Month(), min(now.Day(), end.Day()), now.Hour(), now.Minute(), now.Second(), now.Nanosecond(), time.UTC)
	}
	return &next
}

func (v *sourceReview) apply(in decision, now time.Time) (string, error) {
	if in.Version != v.Version {
		return "", conflict
	}
	cause := in.Reason
	switch in.Action {
	case "schedule", "pause":
		if v.Captured != nil || (v.Due != nil && !v.Due.After(now)) {
			return "", conflict
		}
		days := 0
		if in.Action == "schedule" {
			n, err := strconv.Atoi(in.Reason)
			if err != nil || strconv.Itoa(n) != in.Reason || n == 0 || n < -1 || n > 365 {
				return "", badCase
			}
			days = n
			cause = "interval"
		} else if in.Reason != "paused" {
			return "", badCase
		}
		if v.Days == days {
			return "", conflict
		}
		if v.Days == 0 {
			// The owner sees a first review immediately after opting in.
			v.Due, v.Captured, v.Signal = &now, &now, v.Last
		} else {
			v.Due = nextReview(now, days)
		}
		v.Days = days
	case "recheck":
		if cause != "follow_up" {
			return "", badCase
		}
		if v.Outcome == nil || *v.Outcome != "flag" || v.Captured != nil || v.Days == 0 {
			return "", conflict
		}
		v.Due, v.Captured, v.Signal = &now, &now, v.Last
	case "confirm", "flag":
		if v.Captured == nil || v.Days == 0 {
			return "", conflict
		}
		if in.Action == "confirm" {
			if cause != "expected" {
				return "", badCase
			}
		} else if cause != "unknown_owner" && cause != "unexpected" && cause != "missing_evidence" {
			return "", badCase
		}
		v.Outcome = &in.Action
		v.Due = nextReview(now, v.Days)
		v.Captured, v.Signal = nil, nil
	default:
		return "", badCase
	}
	v.Version++
	return cause, nil
}

func (s *Server) recordReview(r *http.Request) (any, error) {
	in, err := parseDecision(r.Body)
	if err != nil {
		return nil, badCase
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var now time.Time
	err = tx.QueryRowContext(ctx, `SELECT UTC_TIMESTAMP(6) FROM installation_owner WHERE singleton=1
 AND session_digest=? AND session_expiry>UTC_TIMESTAMP(6) FOR SHARE`, s.sessionDigest(cookie(r, sessionCookie))).Scan(&now)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, denied
	}
	if err != nil {
		return nil, err
	}
	var v sourceReview
	if err = v.scan(tx.QueryRowContext(ctx, reviewSelect+" AND source_id=? FOR UPDATE", s.workspace, s.location, in.ID)); err != nil {
		return nil, err
	}
	before := v
	cause, err := v.apply(in, now)
	if err != nil {
		return nil, err
	}
	_, err = tx.ExecContext(ctx, `UPDATE sources SET review_version=?,review_days=?,review_due_at=?,
 review_captured_at=?,review_signal_at=?,review_outcome=? WHERE workspace_id=? AND location_id=? AND source_id=?`,
		v.Version, v.Days, v.Due, v.Captured, v.Signal, v.Outcome, s.workspace, s.location, v.ID)
	if err != nil {
		return nil, err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO review_history
 (workspace_id,location_id,source_id,version,changed_at,action,reason,review_days,due_at,captured_at,signal_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?)`, s.workspace, s.location, v.ID, v.Version, now, in.Action, cause, v.Days, before.Due, before.Captured, before.Signal)
	if err != nil {
		return nil, err
	}
	if err = s.audit(ctx, tx, "review."+in.Action, v.ID); err != nil {
		return nil, err
	}
	return v, tx.Commit()
}
