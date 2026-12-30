package main

import (
	"context"
	"database/sql"
	"time"
)

// Route counts describe the post-expiry queue. Attempt counts describe
// history, including older attempts on routes that later succeeded.
type deliveryReview struct {
	AsOf               time.Time               `json:"as_of"`
	Routes             map[string]*routeCounts `json:"routes"`
	UncertainAttempts  map[string]int64        `json:"uncertain_attempts"`
	OverdueEscalations int64                   `json:"overdue_escalations"`
}

type routeCounts struct {
	Pending   int64 `json:"pending"`
	Retrying  int64 `json:"retrying"`
	Sending   int64 `json:"sending"`
	Failed    int64 `json:"failed"`
	Accepted  int64 `json:"accepted"`
	Inactive  int64 `json:"inactive"`
	Uncertain int64 `json:"uncertain"`
}

// SQL comes only from these fixed definitions. Never select a route digest,
// destination, secret or response. The incident mirrors its primary queue.
// Count the mirror only for unclaimed or legacy incidents lacking that queue.
type routeSource struct {
	name, from, active                        string
	status, failure, recipient, updated, next string
	deadline, stopped                         string
}

const ordinaryActive = "i.state IN ('open','investigating','blocked')"
const joinIncident = ` r JOIN incidents i ON i.workspace_id=r.workspace_id
 AND i.location_id=r.location_id AND i.id=r.incident_id WHERE TRUE`
const incidentOnly = ` FROM incidents i
 WHERE NOT EXISTS (SELECT 1 FROM notification_recipients m
 WHERE m.workspace_id=i.workspace_id AND m.location_id=i.location_id AND m.incident_id=i.id)
 AND NOT EXISTS (SELECT 1 FROM notification_webhooks h
 WHERE h.workspace_id=i.workspace_id AND h.location_id=i.location_id AND h.incident_id=i.id AND h.webhook_only=1)`

func storedRoute(channel, table string) routeSource {
	src := routeSource{
		name: channel, from: " FROM " + table + joinIncident, active: ordinaryActive,
		status: "r.delivery_state", failure: "r.failure", recipient: "r.recipient",
		updated: "r.updated_at", next: "r.next_at", deadline: "NULL", stopped: "NULL",
	}
	if channel == "escalation" {
		src.active = "i.state='open' AND r.stopped_at IS NULL"
		src.deadline, src.stopped = "r.due_at", "r.stopped_at"
	}
	return src
}

var reviewSources = []routeSource{
	{
		name: "incident_only", from: incidentOnly, active: ordinaryActive,
		status: "i.notify_state", failure: "i.notify_error", recipient: "NULL",
		updated: "i.notify_updated_at", next: "i.notify_next_at", deadline: "NULL", stopped: "NULL",
	},
	storedRoute("email", "notification_recipients"),
	storedRoute("webhook", "notification_webhooks"),
	storedRoute("escalation", "notification_escalations"),
}

type routeStatus struct {
	State     string `json:"state"`
	Failure   string `json:"failure,omitempty"`
	Active    bool   `json:"active"`
	Uncertain bool   `json:"uncertain"`
	Overdue   bool   `json:"overdue"`
}

func (s *routeStatus) classify(reached bool) {
	s.Uncertain = s.State == "sending" || s.State == "retrying" ||
		s.Failure == "unavailable" || s.Failure == "interrupted" ||
		(s.State == "failed" && s.Failure == "")
	s.Overdue = reached && s.Active && s.State != "accepted"
}

func (src routeSource) statusFields() string {
	return src.status + " AS route_state,COALESCE(" + src.failure + ",'') AS reason," +
		"(" + src.active + ") AS is_active,COALESCE(" + src.deadline + "<=?,0) AS reached"
}

// Aggregate in MySQL before returning rows. Each lane is independent so a
// multi-recipient case never multiplies a webhook or escalation count.
func (d *deliveryReview) countRoutes(ctx context.Context, tx *sql.Tx, src routeSource) error {
	rows, err := tx.QueryContext(ctx, "SELECT "+src.statusFields()+",COUNT(*)"+src.from+
		" GROUP BY route_state,reason,is_active,reached", d.AsOf)
	if err != nil {
		return err
	}
	defer rows.Close()
	totals := &routeCounts{}
	d.Routes[src.name] = totals
	for rows.Next() {
		var status routeStatus
		var reached bool
		var n int64
		if err = rows.Scan(&status.State, &status.Failure, &status.Active, &reached, &n); err != nil {
			return err
		}
		status.classify(reached)
		if status.Uncertain {
			totals.Uncertain += n
		}
		if status.Overdue {
			d.OverdueEscalations += n
		}
		if !status.Active {
			totals.Inactive += n
			continue
		}
		switch status.State {
		case "pending":
			totals.Pending += n
		case "retrying":
			totals.Retrying += n
		case "sending":
			totals.Sending += n
		case "accepted":
			totals.Accepted += n
		case "failed":
			totals.Failed += n
		default:
			return invalidArchive
		}
	}
	return rows.Err()
}

// After recovery even an unexpired sending lease has no confirmed result.
// A timeout can follow remote acceptance. Keep that ambiguity visible across
// requeues, closure and eventual acceptance of another attempt.
const uncertainHistory = ` FROM notification_attempts
 WHERE (outcome IN ('sending','interrupted','retrying')
 OR (outcome='failed' AND (failure IS NULL OR failure IN ('interrupted','unavailable'))))`

func summarizeDeliveries(ctx context.Context, tx *sql.Tx, asOf time.Time) (*deliveryReview, error) {
	report := &deliveryReview{
		AsOf: asOf, Routes: make(map[string]*routeCounts),
		UncertainAttempts: map[string]int64{"primary": 0, "additional": 0, "fallback": 0, "escalation": 0, "webhook": 0},
	}
	for _, src := range reviewSources {
		if err := report.countRoutes(ctx, tx, src); err != nil {
			return nil, err
		}
	}
	rows, err := tx.QueryContext(ctx, "SELECT route_kind,COUNT(*)"+uncertainHistory+" GROUP BY route_kind")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var kind string
		var n int64
		if err = rows.Scan(&kind, &n); err != nil {
			return nil, err
		}
		if _, ok := report.UncertainAttempts[kind]; !ok {
			return nil, invalidArchive
		}
		report.UncertainAttempts[kind] = n
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	return report, nil
}
