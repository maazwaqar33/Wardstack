package notification

import (
	"context"
	"database/sql"
)

// A reminder contains no addresses, route details or remote responses.
// Count each incident once overall and once in each applicable category.
type Reminder struct {
	Latest, Unresolved, Persistent, Recent, Unknown uint64
	OldestPersistent                                *uint64
}

// Keep the existing latest-incident reference for local supervisors. Only
// the ordering of that reference uses the mirrored incident timestamp.
// A recent or undated failure still warrants a reminder. No matching
// incident leaves latest empty and the query returns sql.ErrNoRows.
const reminderSQL = classifiedSQL + oldestSQL + `, totals AS (
 SELECT ` + countFields + `,
 COUNT(DISTINCT id) AS unresolved,
 COUNT(DISTINCT IF(is_persistent=0,id,NULL)) AS recent FROM classified
), latest AS (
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
