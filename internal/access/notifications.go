package access

import (
	"context"
	"net/http"
	"time"
)

type delivery struct {
	ID       uint64     `json:"incident,string"`
	Version  uint64     `json:"version,string"`
	State    string     `json:"state"`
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
	rows, err := s.db.QueryContext(ctx, `SELECT id,version,state,notify_state,notify_attempts,notify_error,notify_next_at,notify_updated_at
 FROM incidents WHERE workspace_id=? AND location_id=? AND state IN ('open','investigating')
 ORDER BY notify_state,notify_updated_at DESC,id DESC LIMIT 51`, s.workspace, s.location)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	result := struct {
		Items []delivery `json:"items"`
		More  bool       `json:"more"`
	}{Items: []delivery{}}
	for rows.Next() {
		if len(result.Items) == 50 {
			result.More = true
			break
		}
		var d delivery
		if err := rows.Scan(&d.ID, &d.Version, &d.State, &d.Status, &d.Attempts, &d.Reason, &d.Next, &d.Updated); err != nil {
			reply(w, nil, err)
			return
		}
		result.Items = append(result.Items, d)
	}
	reply(w, result, rows.Err())
}
