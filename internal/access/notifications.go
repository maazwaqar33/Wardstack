package access

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/notification"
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
	Status     string              `json:"status"`
	Attempts   int                 `json:"attempts"`
	Reason     *string             `json:"reason,omitempty"`
	Next       *time.Time          `json:"next_at,omitempty"`
	Updated    *time.Time          `json:"updated_at,omitempty"`
	FailureAge *deliveryFailureAge `json:"failure_age,omitempty"`
}

type deliveryFailureAge struct {
	Minutes          int  `json:"minutes"`
	ThresholdMinutes int  `json:"threshold_minutes"`
	Persistent       bool `json:"persistent"`
}

// Only a current route row records when that route entered the failed state.
// The incident mirror may have advanced when another recipient changed.
func (o *deliveryOutcome) measureFailure(now time.Time, threshold int) {
	if o.Status != "failed" || o.Updated == nil || o.Updated.IsZero() || o.Updated.After(now) {
		return
	}
	elapsed := now.Sub(*o.Updated)
	if !o.Updated.Add(elapsed).Equal(now) {
		return // The interval was outside the range of time.Duration.
	}
	minutes := int(elapsed / time.Minute)
	o.FailureAge = &deliveryFailureAge{Minutes: minutes, ThresholdMinutes: threshold, Persistent: minutes >= threshold}
}

// Use the incident's sort keys, never the displayed recipient or webhook
// outcome. Those can differ even when the incident has not changed.
type deliveryCursor struct {
	// The last incident may have failed even on an unfiltered page.
	FailuresOnly bool `json:",omitempty"`
	Failed       bool
	State        int
	Updated      *time.Time
	ID           uint64
}

type deliveryQuery struct {
	incident    uint64
	after       deliveryCursor
	summaryOnly bool
}

func (s *Server) deliveryParams(raw string, binding []byte) (deliveryQuery, error) {
	var q deliveryQuery
	if raw == "" {
		return q, nil
	}
	if len(raw) > 1024 {
		return q, badCase
	}
	params, err := url.ParseQuery(raw)
	if err != nil || len(params) != 1 {
		return q, badCase
	}
	if len(params["summary"]) == 1 && params.Get("summary") == "persistence" {
		q.summaryOnly = true
		return q, nil
	}
	if len(params["delivery"]) == 1 && params.Get("delivery") == "failed" {
		q.after.FailuresOnly = true
		return q, nil
	}
	if len(params["incident"]) == 1 {
		value := params.Get("incident")
		id, err := strconv.ParseUint(value, 10, 64)
		if err != nil || id == 0 || strconv.FormatUint(id, 10) != value {
			return q, badCase
		}
		q.incident = id
		return q, nil
	}
	if len(params["cursor"]) != 1 {
		return q, badCase
	}
	value := params.Get("cursor")
	token, err := base64.RawURLEncoding.Strict().DecodeString(value)
	if err != nil || len(token) < s.vault.Overhead() || base64.RawURLEncoding.EncodeToString(token) != value {
		return q, badCase
	}
	plain, err := s.vault.Open(nil, nil, token, binding)
	if err != nil || json.Unmarshal(plain, &q.after) != nil || q.after.ID == 0 || q.after.State < 1 || q.after.State > 5 ||
		(q.after.FailuresOnly && !q.after.Failed) {
		return q, badCase
	}
	return q, nil
}

// Both owner lists evaluate current outcomes for incident alias i. A
// dedicated route supersedes the incident's primary status. Only legacy
// incidents without a primary route need the mirrored status as a fallback.
const deliveryFailureSQL = `(i.state IN ('open','investigating','blocked') AND (
 EXISTS (SELECT 1 FROM notification_webhooks h
  WHERE h.workspace_id=i.workspace_id AND h.location_id=i.location_id AND h.incident_id=i.id AND h.delivery_state='failed')
 OR (i.state='open' AND EXISTS (SELECT 1 FROM notification_escalations e
  WHERE e.workspace_id=i.workspace_id AND e.location_id=i.location_id AND e.incident_id=i.id
  AND e.stopped_at IS NULL AND e.delivery_state='failed'))
 OR (NOT EXISTS (SELECT 1 FROM notification_webhooks w
  WHERE w.workspace_id=i.workspace_id AND w.location_id=i.location_id AND w.incident_id=i.id AND w.webhook_only=1)
  AND (
   EXISTS (SELECT 1 FROM notification_recipients r
    WHERE r.workspace_id=i.workspace_id AND r.location_id=i.location_id AND r.incident_id=i.id AND r.delivery_state='failed')
   OR (i.notify_state='failed' AND NOT EXISTS (SELECT 1 FROM notification_recipients m
    WHERE m.workspace_id=i.workspace_id AND m.location_id=i.location_id AND m.incident_id=i.id))
  ))
))`

// Keep failures first. Only expose status codes, never relay replies or mailboxes.
func (s *Server) notifications(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	session := s.sessionDigest(cookie(r, sessionCookie))
	if _, err := s.watermark(ctx, session); err != nil {
		reply(w, nil, err)
		return
	}
	binding := append(append(s.binding(), "/delivery-report/v1/"...), session...)
	q, err := s.deliveryParams(r.URL.RawQuery, binding)
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	scope := notification.Scope{Workspace: s.workspace, Location: s.location, ThresholdMinutes: s.failureMinutes}
	if q.summaryOnly {
		counts, err := scope.ReadCounts(ctx, s.db)
		reply(w, counts, err)
		return
	}
	args := []any{s.workspace, s.location}
	// Narrow the same active, scoped report before joining any recipients.
	// Absence, closure and records in another scope all yield an empty list.
	filter := ""
	query := s.db.QueryContext
	var tx *sql.Tx
	var summary *notification.Summary
	if q.incident != 0 {
		filter = " AND i.id=?"
		args = append(args, q.incident)
	} else {
		// Keep a single snapshot even for empty pages. An exact lookup never
		// reads unrelated incidents or exposes report-wide counts.
		tx, err = s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
		if err != nil {
			reply(w, nil, err)
			return
		}
		defer tx.Rollback()
		summary, err = scope.ReadSummary(ctx, tx)
		if err != nil {
			reply(w, nil, err)
			return
		}
		query = tx.QueryContext
	}
	// Apply the report filter to both the visible keys and the lookahead.
	// The seek condition must stay grouped under it across all sort keys.
	pageWhere := " WHERE TRUE"
	if q.after.FailuresOnly {
		pageWhere = " WHERE has_failure=1"
	}
	if after := q.after; after.ID != 0 {
		// ENUM ordering uses the declaration index. Descending timestamps
		// put NULL last, with the descending ID breaking ties including NULL.
		pageWhere += ` AND (has_failure < ? OR (has_failure = ? AND
 (state_order > ? OR (state_order = ? AND (
 (? IS NOT NULL AND (notify_updated_at IS NULL OR notify_updated_at < ?))
 OR (notify_updated_at <=> ? AND id < ?))))))`
		args = append(args, after.Failed, after.Failed, after.State, after.State,
			after.Updated, after.Updated, after.Updated, after.ID)
	}
	// Limit incidents before joining recipient rows, so a page never splits
	// a partially failed incident. The scheduler can still be retrying a sibling.
	rows, err := query(ctx, `WITH scoped_incidents AS (
 SELECT id,workspace_id,location_id,version,state,notify_state,notify_state+0 AS state_order,notify_attempts,notify_error,notify_next_at,notify_updated_at,
 `+deliveryFailureSQL+` AS has_failure
 FROM incidents i WHERE workspace_id=? AND location_id=? AND state IN ('open','investigating','blocked')`+filter+`
 ), page AS (
 SELECT * FROM scoped_incidents`+pageWhere+`
 ORDER BY has_failure DESC,state_order,notify_updated_at DESC,id DESC LIMIT 51)
 SELECT p.id,p.version,p.state,p.has_failure,p.state_order,p.notify_updated_at,COALESCE(r.recipient,1),COALESCE(r.delivery_state,p.notify_state),
 COALESCE(r.attempts,p.notify_attempts),IF(r.recipient IS NULL,p.notify_error,r.failure),
 IF(r.recipient IS NULL,p.notify_next_at,r.next_at),IF(r.recipient IS NULL,p.notify_updated_at,r.updated_at),
 e.due_at,e.stopped_at,COALESCE(e.delivery_state,''),COALESCE(e.attempts,0),e.failure,e.next_at,e.updated_at,
 COALESCE(h.webhook_only,0),COALESCE(h.delivery_state,''),COALESCE(h.attempts,0),h.failure,h.next_at,h.updated_at,
 r.recipient IS NOT NULL,UTC_TIMESTAMP(6)
 FROM page p LEFT JOIN notification_recipients r
 ON r.workspace_id=p.workspace_id AND r.location_id=p.location_id AND r.incident_id=p.id
 LEFT JOIN notification_escalations e
 ON e.workspace_id=p.workspace_id AND e.location_id=p.location_id AND e.incident_id=p.id
 LEFT JOIN notification_webhooks h
 ON h.workspace_id=p.workspace_id AND h.location_id=p.location_id AND h.incident_id=p.id
 ORDER BY p.has_failure DESC,p.state_order,p.notify_updated_at DESC,p.id DESC,r.recipient`, args...)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	result := struct {
		Items        []delivery            `json:"items"`
		More         bool                  `json:"more"`
		Next         string                `json:"next,omitempty"`
		FailuresOnly bool                  `json:"failures_only,omitempty"`
		Persistence  *notification.Summary `json:"persistence,omitempty"`
	}{Items: []delivery{}, FailuresOnly: q.after.FailuresOnly, Persistence: summary}
	var last deliveryCursor
	rank := map[string]int{"failed": 0, "retrying": 1, "sending": 2, "pending": 3, "accepted": 4}
	for rows.Next() {
		var d delivery
		var key deliveryCursor
		var route recipientOutcome
		var e escalationOutcome
		var hook deliveryOutcome
		var recordedRecipient bool
		var observed time.Time
		if err := rows.Scan(&d.ID, &d.Version, &d.State, &key.Failed, &key.State, &key.Updated,
			&route.Number, &route.Status, &route.Attempts, &route.Reason, &route.Next, &route.Updated,
			&e.Due, &e.Stopped, &e.Status, &e.Attempts, &e.Reason, &e.Next, &e.Updated,
			&d.WebhookOnly, &hook.Status, &hook.Attempts, &hook.Reason, &hook.Next, &hook.Updated,
			&recordedRecipient, &observed); err != nil {
			reply(w, nil, err)
			return
		}
		if summary != nil {
			observed = summary.Observed
		}
		if recordedRecipient && !d.WebhookOnly {
			route.measureFailure(observed, s.failureMinutes)
		}
		n := len(result.Items)
		if n == 0 || result.Items[n-1].ID != d.ID {
			if n == 50 {
				result.More = true
				plain, err := json.Marshal(last)
				if err != nil {
					reply(w, nil, err)
					return
				}
				result.Next = base64.RawURLEncoding.EncodeToString(s.vault.Seal(nil, nil, plain, binding))
				break
			}
			key.ID = d.ID
			key.FailuresOnly = q.after.FailuresOnly
			last = key
			d.deliveryOutcome = route.deliveryOutcome
			if e.Due != nil {
				if d.State == "open" && e.Stopped == nil {
					e.measureFailure(observed, s.failureMinutes)
				}
				d.Escalation = &e
			}
			if hook.Status != "" {
				hook.measureFailure(observed, s.failureMinutes)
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
		} else if len(result.Items[i].Recipients) > 1 {
			// The rollup is not a destination and has no single start time.
			result.Items[i].FailureAge = nil
		}
	}
	err = rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err == nil && tx != nil {
		err = tx.Commit()
	}
	reply(w, result, err)
}
