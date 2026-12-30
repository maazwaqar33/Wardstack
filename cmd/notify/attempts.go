package main

import (
	"context"
	"database/sql"
)

// Reserve a separate route for the acknowledgement deadline. It never
// contributes to the normal recipient count or primary retry schedule.
const (
	escalation       = 9
	webhookRecipient = 10
)

func (j job) table() string {
	if j.recipient == webhookRecipient {
		return "notification_webhooks"
	}
	if j.recipient == escalation {
		return "notification_escalations"
	}
	return "notification_recipients"
}

func (j job) schedule(ctx context.Context, tx *sql.Tx, p policy) error {
	digest := p.binding(j, escalation, p.unacknowledged)
	_, err := tx.ExecContext(ctx, `INSERT INTO notification_escalations
 (workspace_id,location_id,incident_id,route_digest,due_at,next_at)
 VALUES(?,?,?,?,TIMESTAMPADD(MINUTE,?,UTC_TIMESTAMP(6)),TIMESTAMPADD(MINUTE,?,UTC_TIMESTAMP(6)))`,
		j.workspace, j.location, j.id, digest[:], p.minutes, p.minutes)
	return err
}

func (j job) startAttempt(ctx context.Context, tx *sql.Tx, p policy) error {
	kind := "additional"
	switch {
	case j.recipient == webhookRecipient:
		kind = "webhook"
	case j.recipient == escalation:
		kind = "escalation"
	case j.recipient == 1 && p.attempt > 0 && j.attempt >= p.attempt:
		kind = "fallback"
	case j.recipient == 1:
		kind = "primary"
	}
	_, err := tx.ExecContext(ctx, `INSERT INTO notification_attempts
 (workspace_id,location_id,incident_id,recipient,lease_version,attempt,route_kind,started_at)
 VALUES(?,?,?,?,?,?,?,UTC_TIMESTAMP(6))`, j.workspace, j.location, j.id, j.recipient, j.lease, j.attempt, kind)
	return err
}
