package access

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/events"
)

type deliveryAttempt struct {
	ID        uint64     `json:"id,string"`
	EventID   string     `json:"event_id,omitempty"`
	Recipient int        `json:"recipient"`
	Attempt   int        `json:"attempt"`
	Route     string     `json:"route"`
	Started   time.Time  `json:"started_at"`
	Finished  *time.Time `json:"finished_at,omitempty"`
	Status    string     `json:"status"`
	Reason    *string    `json:"reason,omitempty"`
}

// Closed cases retain delivery evidence until the incident itself expires.
// Page on the immutable attempt ID, even when a manual retry resets the count.
func (s *Server) notificationHistory(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	if _, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie))); err != nil {
		reply(w, nil, err)
		return
	}
	if len(r.URL.RawQuery) > 128 {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	params, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || !params.Has("incident") {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	var incidentID, before, recipient uint64
	for key, values := range params {
		n, e := strconv.ParseUint(values[0], 10, 64)
		if e != nil || n == 0 || len(values) != 1 {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		switch key {
		case "incident":
			incidentID = n
		case "before":
			before = n
		case "recipient":
			if n > 10 {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			recipient = n
		default:
			w.WriteHeader(http.StatusBadRequest)
			return
		}
	}
	page := struct {
		Items      []deliveryAttempt `json:"items"`
		Recipients []int             `json:"recipients"`
		Next       string            `json:"next,omitempty"`
	}{Items: []deliveryAttempt{}, Recipients: []int{}}
	options, err := s.db.QueryContext(ctx, `SELECT DISTINCT recipient FROM notification_attempts
 WHERE workspace_id=? AND location_id=? AND incident_id=? ORDER BY recipient`, s.workspace, s.location, incidentID)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer options.Close()
	for options.Next() {
		var number int
		if err = options.Scan(&number); err != nil {
			reply(w, nil, err)
			return
		}
		page.Recipients = append(page.Recipients, number)
	}
	if err = options.Err(); err != nil {
		reply(w, nil, err)
		return
	}
	query := `SELECT id,recipient,attempt,route_kind,started_at,finished_at,
 IF(outcome='sending' AND started_at<=UTC_TIMESTAMP(6)-INTERVAL 1 MINUTE,'interrupted',outcome),failure
 FROM notification_attempts WHERE workspace_id=? AND location_id=? AND incident_id=?`
	args := []any{s.workspace, s.location, incidentID}
	if recipient > 0 {
		query += " AND recipient=?"
		args = append(args, recipient)
	}
	if before != 0 {
		query += " AND id<?"
		args = append(args, before)
	}
	rows, err := s.db.QueryContext(ctx, query+" ORDER BY id DESC LIMIT 21", args...)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	for rows.Next() {
		if len(page.Items) == 20 {
			page.Next = strconv.FormatUint(page.Items[19].ID, 10)
			break
		}
		var a deliveryAttempt
		if err = rows.Scan(&a.ID, &a.Recipient, &a.Attempt, &a.Route, &a.Started, &a.Finished, &a.Status, &a.Reason); err != nil {
			reply(w, nil, err)
			return
		}
		// A stale sending lease can look interrupted before the worker
		// records a finish. Only a stored finish has a timeline event.
		if a.Finished != nil {
			a.EventID = events.Reference(s.workspace, s.location, events.Delivery, a.ID)
		}
		page.Items = append(page.Items, a)
	}
	reply(w, page, rows.Err())
}
