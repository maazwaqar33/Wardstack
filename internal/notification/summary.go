// Package notification provides scoped, read-only delivery summaries for the
// owner console and the local notification worker.
package notification

import (
	"context"
	"database/sql"
	"time"
)

type Scope struct {
	Workspace, Location uint64
	ThresholdMinutes    int
}

type PersistentRoute struct {
	Incident  uint64    `json:"incident,string"`
	Recipient int       `json:"recipient"`
	Updated   time.Time `json:"updated_at"`
	Minutes   int       `json:"minutes"`
}

type Counts struct {
	Observed         time.Time `json:"observed_at"`
	ThresholdMinutes int       `json:"threshold_minutes"`
	Incidents        uint64    `json:"incidents"`
	UnknownIncidents uint64    `json:"unknown_incidents"`
}

type Summary struct {
	Counts
	Oldest *PersistentRoute `json:"oldest,omitempty"`
}

// Only the worker reminder needs the incident's mirrored update time.
const activeCaseColumns = `WITH active_cases AS (
 SELECT workspace_id,location_id,id,state,notify_state`

const classifiedSQL = activeCaseColumns + classifyRoutesSQL
const reminderClassifiedSQL = activeCaseColumns + ",notify_updated_at" + classifyRoutesSQL

// Project only the failed destinations used by deliveryFailureSQL. A legacy
// primary has no route timestamp. Webhook-only incidents have no email route.
// The two distinct counts may overlap when siblings have different evidence.
const classifyRoutesSQL = ` FROM incidents
 WHERE workspace_id=? AND location_id=? AND state IN ('open','investigating','blocked')
), failed_routes AS (
 SELECT i.id,COALESCE(r.recipient,1) AS recipient,r.updated_at
 FROM active_cases i LEFT JOIN notification_recipients r
 ON r.workspace_id=i.workspace_id AND r.location_id=i.location_id AND r.incident_id=i.id
 WHERE (r.delivery_state='failed' OR (r.recipient IS NULL AND i.notify_state='failed'))
 AND NOT EXISTS (SELECT 1 FROM notification_webhooks h WHERE h.workspace_id=i.workspace_id
 AND h.location_id=i.location_id AND h.incident_id=i.id AND h.webhook_only=1)
 UNION ALL
 SELECT i.id,9,e.updated_at FROM active_cases i JOIN notification_escalations e
 ON e.workspace_id=i.workspace_id AND e.location_id=i.location_id AND e.incident_id=i.id
 WHERE i.state='open' AND e.stopped_at IS NULL AND e.delivery_state='failed'
 UNION ALL
 SELECT i.id,10,h.updated_at FROM active_cases i JOIN notification_webhooks h
 ON h.workspace_id=i.workspace_id AND h.location_id=i.location_id AND h.incident_id=i.id
 WHERE h.delivery_state='failed'
), elapsed AS (
 SELECT id,recipient,updated_at,TIMESTAMPDIFF(MICROSECOND,updated_at,UTC_TIMESTAMP(6)) AS age_us
 FROM failed_routes
), classified AS (
 SELECT id,recipient,updated_at,CASE WHEN age_us BETWEEN 0 AND ? THEN age_us>=? END AS is_persistent
 FROM elapsed
)`

const countFields = `COUNT(DISTINCT IF(is_persistent=1,id,NULL)) AS affected,
 COUNT(DISTINCT IF(is_persistent IS NULL,id,NULL)) AS unknown_age`

const deliveryTotalsSQL = classifiedSQL + `, totals AS (
 SELECT ` + countFields + ` FROM classified
)`

const oldestSQL = `, oldest AS (
 SELECT id,recipient,updated_at FROM classified WHERE is_persistent=1
 ORDER BY updated_at,id,recipient LIMIT 1
)`

const deliverySummarySQL = deliveryTotalsSQL + oldestSQL + `
 SELECT UTC_TIMESTAMP(6),t.affected,t.unknown_age,o.id,o.recipient,o.updated_at
 FROM totals t LEFT JOIN oldest o ON TRUE`

func (s Scope) args() []any {
	// Match the console's representable interval and inclusive threshold.
	maxAge := time.Duration(1<<63 - 1).Microseconds()
	threshold := (time.Duration(s.ThresholdMinutes) * time.Minute).Microseconds()
	return []any{s.Workspace, s.Location, maxAge, threshold}
}

// The home screen needs neither a sorted destination nor a report page.
func (s Scope) ReadCounts(ctx context.Context, db *sql.DB) (Counts, error) {
	counts := Counts{ThresholdMinutes: s.ThresholdMinutes}
	err := db.QueryRowContext(ctx, deliveryTotalsSQL+`
 SELECT UTC_TIMESTAMP(6),affected,unknown_age FROM totals`, s.args()...).
		Scan(&counts.Observed, &counts.Incidents, &counts.UnknownIncidents)
	return counts, err
}

func (s Scope) ReadSummary(ctx context.Context, tx *sql.Tx) (*Summary, error) {
	summary := &Summary{}
	summary.ThresholdMinutes = s.ThresholdMinutes
	var id *uint64
	var recipient *int
	var updated *time.Time
	err := tx.QueryRowContext(ctx, deliverySummarySQL, s.args()...).
		Scan(&summary.Observed, &summary.Incidents, &summary.UnknownIncidents, &id, &recipient, &updated)
	if err != nil {
		return nil, err
	}
	if id != nil && recipient != nil && updated != nil {
		summary.Oldest = &PersistentRoute{
			Incident: *id, Recipient: *recipient, Updated: *updated,
			Minutes: int(summary.Observed.Sub(*updated) / time.Minute),
		}
	}
	return summary, nil
}
