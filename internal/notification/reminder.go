package notification

import (
	"context"
	"database/sql"
	"time"
)

// Count each incident once overall and once in each applicable category.
type FailureCounts struct {
	Unresolved uint64 `json:"unresolved_incidents"`
	Persistent uint64 `json:"persistent_incidents"`
	Recent     uint64 `json:"recent_incidents"`
	Unknown    uint64 `json:"unknown_age_incidents"`
}

const reminderTotalsSQL = `, totals AS (
 SELECT ` + countFields + `,
 COUNT(DISTINCT id) AS unresolved,
 COUNT(DISTINCT IF(is_persistent=0,id,NULL)) AS recent FROM classified
)`

type FailureReading struct {
	Observed time.Time `json:"observed_at"`
	FailureCounts
}

// The aggregate returns a timestamp and explicit zeroes on an empty scope.
// Do not fetch incident IDs or run the reminder's ordering queries here.
func (s Scope) ReadFailures(ctx context.Context, tx *sql.Tx) (FailureReading, error) {
	var r FailureReading
	err := tx.QueryRowContext(ctx, classifiedSQL+reminderTotalsSQL+`
 SELECT UTC_TIMESTAMP(6),unresolved,affected,recent,unknown_age FROM totals`, s.args()...).
		Scan(&r.Observed, &r.Unresolved, &r.Persistent, &r.Recent, &r.Unknown)
	return r, err
}

type Reminder struct {
	FailureCounts
	Latest           uint64
	OldestPersistent *uint64
}

// Only the latest-incident reference uses the mirrored incident timestamp.
// No matching incident leaves latest empty and returns sql.ErrNoRows.
const reminderSQL = reminderClassifiedSQL + reminderTotalsSQL + oldestSQL + `, latest AS (
 SELECT i.id FROM active_cases i
 WHERE EXISTS (SELECT 1 FROM classified c WHERE c.id=i.id)
 ORDER BY i.notify_updated_at DESC,i.id DESC LIMIT 1
)
 SELECT l.id,t.unresolved,t.affected,t.recent,t.unknown_age,o.id
 FROM latest l CROSS JOIN totals t LEFT JOIN oldest o ON TRUE`

func (s Scope) ReadReminder(ctx context.Context, db *sql.DB) (Reminder, error) {
	var r Reminder
	err := db.QueryRowContext(ctx, reminderSQL, s.args()...).
		Scan(&r.Latest, &r.Unresolved, &r.Persistent, &r.Recent, &r.Unknown, &r.OldestPersistent)
	return r, err
}
