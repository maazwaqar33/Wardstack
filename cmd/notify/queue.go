package main

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

type queue struct {
	db                  *sql.DB
	workspace, location uint64
}

type job struct {
	workspace, location, id uint64
	priority, attempt       int
}

var retrySeconds = [...]int{60, 300, 900, 3600}

const maxAttempts = len(retrySeconds) + 1
const active = " AND state IN ('open','investigating')"

// Commit the lease before talking to SMTP. The detector and owner can still
// update the incident while the relay is unavailable.
func (q queue) claim(ctx context.Context, quiet bool) (job, error) {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	j := job{workspace: q.workspace, location: q.location}
	tx, err := q.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return j, err
	}
	defer tx.Rollback()
	filter := ""
	if quiet {
		// Retire expired final leases even during the quiet period.
		filter = " AND (priority=1 OR notify_attempts>=5)"
	}
	err = tx.QueryRowContext(ctx, `SELECT id,priority,notify_attempts FROM incidents
 WHERE workspace_id=? AND location_id=? AND notify_state IN ('retrying','sending','pending')
 AND (notify_next_at IS NULL OR notify_next_at<=UTC_TIMESTAMP(6))`+active+filter+`
 ORDER BY notify_state,notify_next_at,priority,id LIMIT 1 FOR UPDATE SKIP LOCKED`, q.workspace, q.location).Scan(&j.id, &j.priority, &j.attempt)
	if err != nil {
		return j, err
	}
	// An expired lease on the last attempt has an unknown delivery outcome.
	if j.attempt >= maxAttempts {
		_, err = tx.ExecContext(ctx, `UPDATE incidents SET notify_state='failed',notify_error='interrupted',
 notify_next_at=NULL,notify_updated_at=UTC_TIMESTAMP(6) WHERE workspace_id=? AND location_id=? AND id=?`, q.workspace, q.location, j.id)
		j.attempt = 0
	} else {
		j.attempt++
		_, err = tx.ExecContext(ctx, `UPDATE incidents SET notify_state='sending',notify_attempts=?,notify_error=NULL,
 notify_next_at=UTC_TIMESTAMP(6)+INTERVAL 1 MINUTE,notify_updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND id=?`, j.attempt, q.workspace, q.location, j.id)
	}
	if err != nil {
		return j, err
	}
	return j, tx.Commit()
}

func outcome(attempt int, sendErr error) (string, any, any) {
	if sendErr == nil {
		return "accepted", nil, nil
	}
	if permanent(sendErr) {
		return "failed", "rejected", nil
	}
	if attempt >= maxAttempts {
		return "failed", "unavailable", nil
	}
	return "retrying", "unavailable", retrySeconds[attempt-1]
}

func changed(result sql.Result, err error) error {
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil || n != 1 {
		return errors.New("delivery state changed or unavailable")
	}
	return nil
}

func (q queue) finish(ctx context.Context, j job, sendErr error) (string, error) {
	// Even on shutdown, record a relay acceptance if one was received.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 4*time.Second)
	defer cancel()
	status, reason, delay := outcome(j.attempt, sendErr)
	err := changed(q.db.ExecContext(ctx, `UPDATE incidents SET notify_state=?,notify_error=?,
 notify_next_at=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(6)),notify_updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND id=? AND notify_state='sending' AND notify_attempts=?`,
		status, reason, delay, q.workspace, q.location, j.id, j.attempt))
	return status, err
}

// Re-arming is explicit and never applies to a closed or accepted case.
func (q queue) rearm(ctx context.Context, id uint64) error {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	return changed(q.db.ExecContext(ctx, `UPDATE incidents SET notify_state='pending',notify_attempts=0,
 notify_error=NULL,notify_next_at=NULL,notify_updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND id=? AND notify_state='failed'`+active, q.workspace, q.location, id))
}
