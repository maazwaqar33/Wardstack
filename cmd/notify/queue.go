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
	workspace, location, id      uint64
	priority, attempt, recipient int
	lease                        uint64
	destination, failure         string
}

var retrySeconds = [...]int{60, 300, 900, 3600}

const maxAttempts = len(retrySeconds) + 1
const active = " AND state IN ('open','investigating')"

// Always lock the scoped incident first. Its queue columns point at the next
// recipient due, or the final outcome once no more work remains. An SMTP
// exchange never holds a database lock.
const nextRecipient = ` FROM notification_recipients
 WHERE workspace_id=? AND location_id=? AND incident_id=?
 ORDER BY delivery_state IN ('accepted','failed'),next_at,delivery_state='accepted',delivery_state,recipient LIMIT 1`

func (q queue) publish(ctx context.Context, tx *sql.Tx, id uint64) error {
	var status string
	var attempts int
	var reason *string
	var next *time.Time
	err := tx.QueryRowContext(ctx, `SELECT delivery_state,attempts,
 IF(failure='route_changed','unavailable',failure),next_at`+nextRecipient,
		q.workspace, q.location, id).Scan(&status, &attempts, &reason, &next)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `UPDATE incidents SET notify_state=?,notify_attempts=?,notify_error=?,
 notify_next_at=?,notify_updated_at=UTC_TIMESTAMP(6) WHERE workspace_id=? AND location_id=? AND id=?`,
		status, attempts, reason, next, q.workspace, q.location, id)
	if err != nil {
		return err
	}
	return tx.Commit()
}

// Freeze recipients at first claim. A legacy retry, including a manual
// requeue, must never start a second wave of notifications after an upgrade.
func (q queue) initialize(ctx context.Context, tx *sql.Tx, j job, routing policy, fresh bool) error {
	var exists bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM notification_recipients
 WHERE workspace_id=? AND location_id=? AND incident_id=?)`, q.workspace, q.location, j.id).Scan(&exists)
	if err != nil || exists {
		return err
	}
	if !fresh || len(routing.recipients) == 1 {
		_, err = tx.ExecContext(ctx, `INSERT INTO notification_recipients
 (workspace_id,location_id,incident_id,recipient,delivery_state,attempts,failure,next_at,updated_at)
 SELECT workspace_id,location_id,id,1,notify_state,notify_attempts,notify_error,notify_next_at,notify_updated_at
 FROM incidents WHERE workspace_id=? AND location_id=? AND id=?`, q.workspace, q.location, j.id)
		return err
	}
	for i, address := range routing.recipients {
		digest := routing.binding(j, i+1, address)
		_, err = tx.ExecContext(ctx, `INSERT INTO notification_recipients
 (workspace_id,location_id,incident_id,recipient,route_digest) VALUES (?,?,?,?,?)`,
			q.workspace, q.location, j.id, i+1, digest[:])
		if err != nil {
			return err
		}
	}
	return nil
}

func (q queue) claim(ctx context.Context, routing policy) (job, error) {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	j := job{workspace: q.workspace, location: q.location}
	tx, err := q.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return j, err
	}
	defer tx.Rollback()
	filter := ""
	if routing.quiet(time.Now()) {
		filter = " AND (priority=1 OR notify_attempts>=5)"
	}
	var fresh bool
	err = tx.QueryRowContext(ctx, `SELECT id,priority,notify_state='pending' AND notify_updated_at IS NULL AND notify_attempts=0
 FROM incidents WHERE workspace_id=? AND location_id=? AND notify_state IN ('retrying','sending','pending')
 AND (notify_next_at IS NULL OR notify_next_at<=UTC_TIMESTAMP(6))`+active+filter+`
 ORDER BY notify_state,notify_next_at,priority,id LIMIT 1 FOR UPDATE SKIP LOCKED`, q.workspace, q.location).Scan(&j.id, &j.priority, &fresh)
	if err != nil {
		return j, err
	}
	if err = q.initialize(ctx, tx, j, routing, fresh); err != nil {
		return j, err
	}
	var digest []byte
	var due bool
	err = tx.QueryRowContext(ctx, `SELECT recipient,route_digest,attempts,lease_version,
 delivery_state IN ('pending','sending','retrying') AND (next_at IS NULL OR next_at<=UTC_TIMESTAMP(6))`+nextRecipient,
		q.workspace, q.location, j.id).Scan(&j.recipient, &digest, &j.attempt, &j.lease, &due)
	if err != nil {
		return j, err
	}
	if !due {
		return j, errors.New("inconsistent recipient queue")
	}

	if j.attempt >= maxAttempts {
		j.failure = "interrupted"
	} else {
		j.attempt++
		j.destination = routing.destination(j, digest)
		if j.destination == "" {
			j.failure = "route_changed"
		}
	}
	if j.failure != "" {
		err = changed(tx.ExecContext(ctx, `UPDATE notification_recipients SET delivery_state='failed',failure=?,
 next_at=NULL,updated_at=UTC_TIMESTAMP(6) WHERE workspace_id=? AND location_id=? AND incident_id=? AND recipient=?`,
			j.failure, q.workspace, q.location, j.id, j.recipient))
	} else {
		j.lease++
		err = changed(tx.ExecContext(ctx, `UPDATE notification_recipients SET delivery_state='sending',attempts=?,
 lease_version=?,failure=NULL,next_at=UTC_TIMESTAMP(6)+INTERVAL 1 MINUTE,updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND recipient=?`,
			j.attempt, j.lease, q.workspace, q.location, j.id, j.recipient))
	}
	if err != nil {
		return j, err
	}
	return j, q.publish(ctx, tx, j.id)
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
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 4*time.Second)
	defer cancel()
	tx, err := q.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	var locked uint64
	err = tx.QueryRowContext(ctx, `SELECT id FROM incidents WHERE workspace_id=? AND location_id=? AND id=? FOR UPDATE`,
		q.workspace, q.location, j.id).Scan(&locked)
	if err != nil {
		return "", err
	}
	status, reason, delay := outcome(j.attempt, sendErr)
	err = changed(tx.ExecContext(ctx, `UPDATE notification_recipients SET delivery_state=?,failure=?,
 next_at=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(6)),updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND recipient=? AND delivery_state='sending' AND lease_version=?`,
		status, reason, delay, q.workspace, q.location, j.id, j.recipient, j.lease))
	if err != nil {
		return "", err
	}
	return status, q.publish(ctx, tx, j.id)
}

func (q queue) rearm(ctx context.Context, id uint64, recipient int) error {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	tx, err := q.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var locked uint64
	err = tx.QueryRowContext(ctx, `SELECT id FROM incidents WHERE workspace_id=? AND location_id=? AND id=?`+active+` FOR UPDATE`,
		q.workspace, q.location, id).Scan(&locked)
	if err != nil {
		return err
	}
	if err = q.initialize(ctx, tx, job{id: id}, policy{}, false); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, `UPDATE notification_recipients SET delivery_state='pending',attempts=0,
 failure=NULL,next_at=NULL,updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND delivery_state='failed' AND (?=0 OR recipient=?)`,
		q.workspace, q.location, id, recipient, recipient)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n == 0 {
		return errors.New("no matching failed recipient on this active incident")
	}
	return q.publish(ctx, tx, id)
}
