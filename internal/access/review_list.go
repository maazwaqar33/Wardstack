package access

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

func (s *Server) reviews(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	if _, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie))); err != nil {
		reply(w, nil, err)
		return
	}
	p, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(r.URL.RawQuery) > 256 {
		w.WriteHeader(400)
		return
	}
	var id uint64
	for k, values := range p {
		if len(values) != 1 {
			w.WriteHeader(400)
			return
		}
		switch k {
		case "source", "history", "after":
			id, err = strconv.ParseUint(values[0], 10, 64)
			if err != nil || id == 0 || (k != "after" && len(p) != 1) {
				w.WriteHeader(400)
				return
			}
		case "view":
			if values[0] != "all" && values[0] != "due" && values[0] != "flagged" {
				w.WriteHeader(400)
				return
			}
		default:
			w.WriteHeader(400)
			return
		}
	}
	if p.Has("history") {
		s.reviewHistory(ctx, w, id)
		return
	}
	query := reviewSelect + " AND source_id>?"
	if p.Has("source") {
		query = reviewSelect + " AND source_id=?"
	}
	switch p.Get("view") {
	case "due":
		query += " AND review_due_at<=UTC_TIMESTAMP(6)"
	case "flagged":
		query += " AND review_outcome='flag'"
	}
	rows, err := s.db.QueryContext(ctx, query+" ORDER BY source_id LIMIT 26", s.workspace, s.location, id)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	items := make([]sourceReview, 0, 25)
	next := ""
	for rows.Next() {
		if len(items) == 25 {
			next = strconv.FormatUint(items[24].ID, 10)
			break
		}
		var v sourceReview
		if err := v.scan(rows); err != nil {
			reply(w, nil, err)
			return
		}
		items = append(items, v)
	}
	reply(w, map[string]any{"items": items, "next": next}, rows.Err())
}

type reviewChange struct {
	Version  uint64     `json:"version,string"`
	At       time.Time  `json:"changed_at"`
	Action   string     `json:"action"`
	Reason   string     `json:"reason"`
	Days     int        `json:"days"`
	Due      *time.Time `json:"due_at"`
	Captured *time.Time `json:"captured_at"`
	Signal   *time.Time `json:"signal_at"`
}

func (s *Server) reviewHistory(ctx context.Context, w http.ResponseWriter, id uint64) {
	rows, err := s.db.QueryContext(ctx, `SELECT version,changed_at,action,reason,review_days,due_at,captured_at,signal_at
 FROM review_history WHERE workspace_id=? AND location_id=? AND source_id=? ORDER BY version DESC LIMIT 21`, s.workspace, s.location, id)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	items := make([]reviewChange, 0, 20)
	more := false
	for rows.Next() {
		if len(items) == 20 {
			more = true
			break
		}
		var v reviewChange
		if err := rows.Scan(&v.Version, &v.At, &v.Action, &v.Reason, &v.Days, &v.Due, &v.Captured, &v.Signal); err != nil {
			reply(w, nil, err)
			return
		}
		items = append(items, v)
	}
	reply(w, map[string]any{"items": items, "more": more}, rows.Err())
}
