package main

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/receiver"
)

type queue struct {
	db                  *sql.DB
	workspace, location uint64
}

type job struct {
	workspace, location, id      uint64
	priority, attempt, recipient int
	lease                        uint64
	webhookOnly                  bool
	destination, failure         string
}

var retrySeconds = [...]int{60, 300, 900, 3600}

const maxAttempts = len(retrySeconds) + 1

// Blocking a review pauses owner work, not normal delivery or retries.
const active = " AND state IN ('open','investigating','blocked')"

// Always lock the scoped incident first. Its queue columns mirror the
// primary channel (mail if enabled, otherwise the webhook). A secondary
// channel has its own schedule. No network request holds a database lock.
const nextRecipient = ` FROM notification_recipients
 WHERE workspace_id=? AND location_id=? AND incident_id=?
 ORDER BY delivery_state IN ('accepted','failed'),next_at,delivery_state='accepted',delivery_state,recipient LIMIT 1`

const webhookRow = ` FROM notification_webhooks WHERE workspace_id=? AND location_id=? AND incident_id=?`

func (q queue) publish(ctx context.Context, tx *sql.Tx, j job) error {
	if j.recipient == escalation || (j.recipient == webhookRecipient && !j.webhookOnly) {
		return tx.Commit()
	}
	source := nextRecipient
	if j.webhookOnly {
		source = webhookRow
	}
	var status string
	var attempts int
	var reason *string
	var next *time.Time
	err := tx.QueryRowContext(ctx, `SELECT delivery_state,attempts,
 IF(failure='route_changed','unavailable',failure),next_at`+source,
		q.workspace, q.location, j.id).Scan(&status, &attempts, &reason, &next)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `UPDATE incidents SET notify_state=?,notify_attempts=?,notify_error=?,
 notify_next_at=?,notify_updated_at=UTC_TIMESTAMP(6) WHERE workspace_id=? AND location_id=? AND id=?`,
		status, attempts, reason, next, q.workspace, q.location, j.id)
	if err != nil {
		return err
	}
	return tx.Commit()
}

// Freeze recipients at first claim. A legacy retry, including a manual
// requeue, must never start a second wave of notifications after an upgrade.
func (q queue) initialize(ctx context.Context, tx *sql.Tx, j *job, routing policy, fresh bool) error {
	var exists bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM notification_recipients
 WHERE workspace_id=? AND location_id=? AND incident_id=?),COALESCE((SELECT webhook_only`+webhookRow+`),0)`,
		q.workspace, q.location, j.id, q.workspace, q.location, j.id).Scan(&exists, &j.webhookOnly)
	if err != nil || exists || j.webhookOnly {
		return err
	}
	if fresh && routing.hook != nil {
		j.webhookOnly = len(routing.recipients) == 0
		digest := routing.hook.binding(*j)
		_, err = tx.ExecContext(ctx, `INSERT INTO notification_webhooks
 (workspace_id,location_id,incident_id,route_digest,webhook_only,priority,next_at)
 VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(6))`, q.workspace, q.location, j.id, digest[:], j.webhookOnly, j.priority)
		if err != nil || j.webhookOnly {
			return err
		}
	}
	if !fresh || (len(routing.recipients) == 1 && routing.minutes == 0) {
		_, err = tx.ExecContext(ctx, `INSERT INTO notification_recipients
 (workspace_id,location_id,incident_id,recipient,delivery_state,attempts,failure,next_at,updated_at)
 SELECT workspace_id,location_id,id,1,notify_state,notify_attempts,notify_error,notify_next_at,notify_updated_at
 FROM incidents WHERE workspace_id=? AND location_id=? AND id=?`, q.workspace, q.location, j.id)
		return err
	}
	for i, address := range routing.recipients {
		digest := routing.binding(*j, i+1, address)
		_, err = tx.ExecContext(ctx, `INSERT INTO notification_recipients
 (workspace_id,location_id,incident_id,recipient,route_digest) VALUES (?,?,?,?,?)`,
			q.workspace, q.location, j.id, i+1, digest[:])
		if err != nil {
			return err
		}
	}
	return nil
}

func (q queue) claim(ctx context.Context, routing policy, turn int) (job, error) {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	j := job{workspace: q.workspace, location: q.location}
	tx, err := q.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return j, err
	}
	defer tx.Rollback()

	// Rotate among the queues, using the other if one is empty.
	// The incident lock serializes claims with owner acknowledgement.
	quiet := routing.quiet(time.Now())
	var digest []byte
	var due bool
	lanes := [...]int{0, webhookRecipient, escalation}
	for offset := range lanes {
		lane := lanes[(turn+offset)%len(lanes)]
		switch lane {
		case webhookRecipient:
			// Only mixed deliveries need an independent webhook queue.
			err = tx.QueryRowContext(ctx, `SELECT i.id,h.priority FROM notification_webhooks h
 JOIN incidents i ON i.workspace_id=h.workspace_id AND i.location_id=h.location_id AND i.id=h.incident_id
 WHERE h.workspace_id=? AND h.location_id=? AND h.webhook_only=0 AND i.state IN ('open','investigating','blocked')
 AND h.delivery_state IN ('pending','retrying','sending') AND h.next_at<=UTC_TIMESTAMP(6)
 AND (?=0 OR i.priority=1 OR h.attempts>=5)
 ORDER BY h.next_at,i.priority,i.id LIMIT 1 FOR UPDATE OF i SKIP LOCKED`, q.workspace, q.location, quiet).Scan(&j.id, &j.priority)
		case escalation:
			err = tx.QueryRowContext(ctx, `SELECT i.id,i.priority FROM notification_escalations e
 JOIN incidents i ON i.workspace_id=e.workspace_id AND i.location_id=e.location_id AND i.id=e.incident_id
 WHERE e.workspace_id=? AND e.location_id=? AND e.stopped_at IS NULL AND i.state='open'
 AND e.delivery_state IN ('pending','retrying','sending') AND e.next_at<=UTC_TIMESTAMP(6)
 AND (?=0 OR i.priority=1 OR e.attempts>=5)
 ORDER BY e.next_at,i.priority,i.id LIMIT 1 FOR UPDATE OF i SKIP LOCKED`, q.workspace, q.location, quiet).Scan(&j.id, &j.priority)
		default:
			var fresh, open bool
			err = tx.QueryRowContext(ctx, `SELECT id,priority,notify_state='pending' AND notify_updated_at IS NULL AND notify_attempts=0,state='open'
 FROM incidents WHERE workspace_id=? AND location_id=? AND notify_state IN ('retrying','sending','pending')
 AND (notify_next_at IS NULL OR notify_next_at<=UTC_TIMESTAMP(6))`+active+`
 AND (?=0 OR priority=1 OR notify_attempts>=5)
 ORDER BY notify_state,notify_next_at,priority,id LIMIT 1 FOR UPDATE SKIP LOCKED`, q.workspace, q.location, quiet).Scan(&j.id, &j.priority, &fresh, &open)
			if err == nil {
				if err = q.initialize(ctx, tx, &j, routing, fresh); err != nil {
					return j, err
				}
				if fresh && open && routing.minutes > 0 {
					if err = j.schedule(ctx, tx, routing); err != nil {
						return j, err
					}
				}
			}
		}
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return j, err
		}
		source := nextRecipient
		if lane == webhookRecipient || j.webhookOnly {
			// Replay the original priority even if new evidence has raised it.
			err = tx.QueryRowContext(ctx, `SELECT recipient,route_digest,attempts,lease_version,priority,
 delivery_state IN ('pending','sending','retrying') AND next_at<=UTC_TIMESTAMP(6)`+webhookRow,
				q.workspace, q.location, j.id).Scan(&j.recipient, &digest, &j.attempt, &j.lease, &j.priority, &due)
			break
		}
		if lane == escalation {
			source = ` FROM notification_escalations WHERE workspace_id=? AND location_id=? AND incident_id=? AND stopped_at IS NULL`
		}
		err = tx.QueryRowContext(ctx, `SELECT recipient,route_digest,attempts,lease_version,
 delivery_state IN ('pending','sending','retrying') AND (next_at IS NULL OR next_at<=UTC_TIMESTAMP(6))`+source,
			q.workspace, q.location, j.id).Scan(&j.recipient, &digest, &j.attempt, &j.lease, &due)
		break
	}
	if err != nil {
		return j, err
	}
	if !due {
		return j, errors.New("inconsistent recipient queue")
	}

	if j.lease > 0 {
		// Only a still-open attempt can be interrupted. A pre-upgrade
		// lease has no history entry and must not create one.
		_, err = tx.ExecContext(ctx, `UPDATE notification_attempts SET outcome='interrupted',failure='interrupted',finished_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND recipient=? AND lease_version=? AND outcome='sending'`,
			j.workspace, j.location, j.id, j.recipient, j.lease)
		if err != nil {
			return j, err
		}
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
		err = changed(tx.ExecContext(ctx, `UPDATE `+j.table()+` SET delivery_state='failed',failure=?,
 next_at=NULL,updated_at=UTC_TIMESTAMP(6) WHERE workspace_id=? AND location_id=? AND incident_id=? AND recipient=?`,
			j.failure, q.workspace, q.location, j.id, j.recipient))
	} else {
		j.lease++
		err = changed(tx.ExecContext(ctx, `UPDATE `+j.table()+` SET delivery_state='sending',attempts=?,
 lease_version=?,failure=NULL,next_at=UTC_TIMESTAMP(6)+INTERVAL 1 MINUTE,updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND recipient=?`,
			j.attempt, j.lease, q.workspace, q.location, j.id, j.recipient))
	}
	if err != nil {
		return j, err
	}
	if j.failure == "" {
		if err = j.startAttempt(ctx, tx, routing); err != nil {
			return j, err
		}
	}
	return j, q.publish(ctx, tx, j)
}

func outcome(attempt int, sendErr error) (string, any, any) {
	if sendErr == nil {
		return "accepted", nil, nil
	}
	if errors.Is(sendErr, receiver.ErrRejected) || permanent(sendErr) {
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
	err = changed(tx.ExecContext(ctx, `UPDATE `+j.table()+` SET delivery_state=?,failure=?,
 next_at=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(6)),updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND recipient=? AND delivery_state='sending' AND lease_version=?`,
		status, reason, delay, q.workspace, q.location, j.id, j.recipient, j.lease))
	if err != nil {
		return "", err
	}
	err = changed(tx.ExecContext(ctx, `UPDATE notification_attempts SET outcome=?,failure=?,finished_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND recipient=? AND lease_version=? AND outcome='sending'`,
		status, reason, j.workspace, j.location, j.id, j.recipient, j.lease))
	if err != nil {
		return "", err
	}
	return status, q.publish(ctx, tx, j)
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
	eligible := active
	if recipient == escalation {
		eligible = " AND state='open'"
	}
	err = tx.QueryRowContext(ctx, `SELECT id FROM incidents WHERE workspace_id=? AND location_id=? AND id=?`+eligible+` FOR UPDATE`,
		q.workspace, q.location, id).Scan(&locked)
	if err != nil {
		return err
	}
	j := job{workspace: q.workspace, location: q.location, id: id, recipient: recipient}
	if recipient == webhookRecipient {
		if err = tx.QueryRowContext(ctx, `SELECT webhook_only`+webhookRow, q.workspace, q.location, id).Scan(&j.webhookOnly); err != nil {
			return err
		}
		err = changed(tx.ExecContext(ctx, `UPDATE notification_webhooks SET delivery_state='pending',attempts=0,
 failure=NULL,next_at=UTC_TIMESTAMP(6),updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND delivery_state='failed'`, q.workspace, q.location, id))
		if err != nil {
			return err
		}
		return q.publish(ctx, tx, j)
	}
	if recipient == escalation {
		err = changed(tx.ExecContext(ctx, `UPDATE notification_escalations SET delivery_state='pending',attempts=0,
 failure=NULL,next_at=UTC_TIMESTAMP(6),updated_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND stopped_at IS NULL AND delivery_state='failed'`,
			q.workspace, q.location, id))
		if err != nil {
			return err
		}
		return tx.Commit()
	}
	if err = q.initialize(ctx, tx, &j, policy{}, false); err != nil {
		return err
	}
	if j.webhookOnly {
		return errors.New("use -recipient 10 to retry a failed webhook")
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
	return q.publish(ctx, tx, j)
}
