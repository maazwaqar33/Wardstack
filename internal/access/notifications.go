package access

import (
	"context"
	"net/http"
	"time"
)

type delivery struct {
	ID      uint64 `json:"incident,string"`
	Version uint64 `json:"version,string"`
	State   string `json:"state"`
	deliveryOutcome
	Recipients  []recipientOutcome `json:"recipients,omitempty"`
	Escalation  *escalationOutcome `json:"escalation,omitempty"`
	Webhook     *deliveryOutcome   `json:"webhook,omitempty"`
	WebhookOnly bool               `json:"webhook_only,omitempty"`
}

type escalationOutcome struct {
	Due     *time.Time `json:"due_at"`
	Stopped *time.Time `json:"stopped_at,omitempty"`
	deliveryOutcome
}

type recipientOutcome struct {
	Number int `json:"number"`
	deliveryOutcome
}

type deliveryOutcome struct {
	Status   string     `json:"status"`
	Attempts int        `json:"attempts"`
	Reason   *string    `json:"reason,omitempty"`
	Next     *time.Time `json:"next_at,omitempty"`
	Updated  *time.Time `json:"updated_at,omitempty"`
}

// Keep failures first. Only expose status codes, never relay replies or mailboxes.
func (s *Server) notifications(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	if _, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie))); err != nil {
		reply(w, nil, err)
		return
	}
	// Limit incidents before joining recipient rows, so a page never splits
	// a partially failed incident. The scheduler can still be retrying a sibling.
	rows, err := s.db.QueryContext(ctx, `WITH page AS (
 SELECT id,workspace_id,location_id,version,state,notify_state,notify_attempts,notify_error,notify_next_at,notify_updated_at,
 (notify_state='failed' OR EXISTS (SELECT 1 FROM notification_webhooks h
 WHERE h.workspace_id=i.workspace_id AND h.location_id=i.location_id AND h.incident_id=i.id AND h.delivery_state='failed')
 OR EXISTS (SELECT 1 FROM notification_escalations e
 WHERE e.workspace_id=i.workspace_id AND e.location_id=i.location_id AND e.incident_id=i.id AND e.stopped_at IS NULL AND e.delivery_state='failed')
 OR EXISTS (SELECT 1 FROM notification_recipients f
 WHERE f.workspace_id=i.workspace_id AND f.location_id=i.location_id AND f.incident_id=i.id AND f.delivery_state='failed')) AS has_failure
 FROM incidents i WHERE workspace_id=? AND location_id=? AND state IN ('open','investigating','blocked')
 ORDER BY has_failure DESC,notify_state,notify_updated_at DESC,id DESC LIMIT 51)
 SELECT p.id,p.version,p.state,COALESCE(r.recipient,1),COALESCE(r.delivery_state,p.notify_state),
 COALESCE(r.attempts,p.notify_attempts),IF(r.recipient IS NULL,p.notify_error,r.failure),
 IF(r.recipient IS NULL,p.notify_next_at,r.next_at),IF(r.recipient IS NULL,p.notify_updated_at,r.updated_at),
 e.due_at,e.stopped_at,COALESCE(e.delivery_state,''),COALESCE(e.attempts,0),e.failure,e.next_at,e.updated_at,
 COALESCE(h.webhook_only,0),COALESCE(h.delivery_state,''),COALESCE(h.attempts,0),h.failure,h.next_at,h.updated_at
 FROM page p LEFT JOIN notification_recipients r
 ON r.workspace_id=p.workspace_id AND r.location_id=p.location_id AND r.incident_id=p.id
 LEFT JOIN notification_escalations e
 ON e.workspace_id=p.workspace_id AND e.location_id=p.location_id AND e.incident_id=p.id
 LEFT JOIN notification_webhooks h
 ON h.workspace_id=p.workspace_id AND h.location_id=p.location_id AND h.incident_id=p.id
 ORDER BY p.has_failure DESC,p.notify_state,p.notify_updated_at DESC,p.id DESC,r.recipient`, s.workspace, s.location)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	result := struct {
		Items []delivery `json:"items"`
		More  bool       `json:"more"`
	}{Items: []delivery{}}
	rank := map[string]int{"failed": 0, "retrying": 1, "sending": 2, "pending": 3, "accepted": 4}
	for rows.Next() {
		var d delivery
		var route recipientOutcome
		var e escalationOutcome
		var hook deliveryOutcome
		if err := rows.Scan(&d.ID, &d.Version, &d.State, &route.Number, &route.Status, &route.Attempts, &route.Reason, &route.Next, &route.Updated,
			&e.Due, &e.Stopped, &e.Status, &e.Attempts, &e.Reason, &e.Next, &e.Updated,
			&d.WebhookOnly, &hook.Status, &hook.Attempts, &hook.Reason, &hook.Next, &hook.Updated); err != nil {
			reply(w, nil, err)
			return
		}
		n := len(result.Items)
		if n == 0 || result.Items[n-1].ID != d.ID {
			if n == 50 {
				result.More = true
				break
			}
			d.deliveryOutcome = route.deliveryOutcome
			if e.Due != nil {
				d.Escalation = &e
			}
			if hook.Status != "" {
				d.Webhook = &hook
			}
			if d.WebhookOnly {
				d.deliveryOutcome = hook
			}
			result.Items = append(result.Items, d)
		}
		current := &result.Items[len(result.Items)-1]
		if current.WebhookOnly {
			continue
		}
		if rank[route.Status] < rank[current.Status] {
			current.deliveryOutcome = route.deliveryOutcome
		}
		current.Recipients = append(current.Recipients, route)
	}
	for i := range result.Items {
		if len(result.Items[i].Recipients) == 1 {
			result.Items[i].Recipients = nil
		}
	}
	reply(w, result, rows.Err())
}
