package access

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata"

	"github.com/go-sql-driver/mysql"
)

type privilegeReview struct {
	Directory uint64     `json:"directory,string"`
	Identity  uint64     `json:"identity,string"`
	Version   uint64     `json:"version,string"`
	Zone      string     `json:"zone"`
	Days      int        `json:"days"`
	Due       *time.Time `json:"due_at"`
	Flagged   bool       `json:"flagged"`
	Ready     bool       `json:"ready"`
}

type privilegeChange struct {
	privilegeReview
	Changed  time.Time  `json:"changed_at"`
	Action   string     `json:"action"`
	Reason   string     `json:"reason"`
	Previous *time.Time `json:"previous_due_at"`
}

const privilegeSelect = `SELECT directory_id,identity_id,version,zone,review_days,due_at,flagged,
 COALESCE(due_at<=UTC_TIMESTAMP(6),0) FROM privilege_reviews WHERE workspace_id=? AND location_id=?`

func (v *privilegeReview) scan(row interface{ Scan(...any) error }) error {
	return row.Scan(&v.Directory, &v.Identity, &v.Version, &v.Zone, &v.Days, &v.Due, &v.Flagged, &v.Ready)
}

func privilegeNumber(raw string) (uint64, bool) {
	n, err := strconv.ParseUint(raw, 10, 64)
	return n, err == nil && n > 0 && strconv.FormatUint(n, 10) == raw
}

func privilegePair(raw string) (uint64, uint64, bool) {
	a, b, ok := strings.Cut(raw, "/")
	d, dOK := privilegeNumber(a)
	i, iOK := privilegeNumber(b)
	return d, i, ok && dOK && iOK
}

func (s *Server) privilegeReviews(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	if _, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie))); err != nil {
		reply(w, nil, err)
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(r.URL.RawQuery) > 256 {
		w.WriteHeader(400)
		return
	}
	for key, values := range q {
		if len(values) != 1 || (key != "history" && key != "view" && key != "after" && key != "before") {
			w.WriteHeader(400)
			return
		}
	}
	if q.Has("history") {
		d, i, ok := privilegePair(q.Get("history"))
		if !ok || q.Has("after") || q.Has("view") {
			w.WriteHeader(400)
			return
		}
		query := `SELECT version,changed_at,action,reason,zone,review_days,previous_due_at,due_at,flagged
    FROM privilege_history WHERE workspace_id=? AND location_id=? AND directory_id=? AND identity_id=?`
		args := []any{s.workspace, s.location, d, i}
		if q.Has("before") {
			before, valid := privilegeNumber(q.Get("before"))
			if !valid {
				w.WriteHeader(400)
				return
			}
			query += " AND version<?"
			args = append(args, before)
		}
		rows, err := s.db.QueryContext(ctx, query+" ORDER BY version DESC LIMIT 21", args...)
		if err != nil {
			reply(w, nil, err)
			return
		}
		defer rows.Close()
		entries := make([]privilegeChange, 0, 20)
		more := false
		for rows.Next() {
			if len(entries) == 20 {
				more = true
				break
			}
			var v privilegeChange
			v.Directory, v.Identity = d, i
			if err := rows.Scan(&v.Version, &v.Changed, &v.Action, &v.Reason, &v.Zone, &v.Days, &v.Previous, &v.Due, &v.Flagged); err != nil {
				reply(w, nil, err)
				return
			}
			entries = append(entries, v)
		}
		reply(w, map[string]any{"items": entries, "more": more}, rows.Err())
		return
	}
	if q.Has("before") {
		w.WriteHeader(400)
		return
	}
	if q.Get("view") == "summary" {
		if len(q) != 1 {
			w.WriteHeader(400)
			return
		}
		var due, flagged uint64
		var oldest *time.Time
		var checked time.Time
		err := s.db.QueryRowContext(ctx, `SELECT COUNT(*),MIN(due_at),UTC_TIMESTAMP(6),
    (SELECT COUNT(*) FROM privilege_reviews WHERE workspace_id=? AND location_id=? AND flagged=1)
    FROM privilege_reviews WHERE workspace_id=? AND location_id=? AND due_at<=UTC_TIMESTAMP(6)`,
			s.workspace, s.location, s.workspace, s.location).Scan(&due, &oldest, &checked, &flagged)
		reply(w, map[string]any{"due": due, "flagged": flagged, "oldest_due": oldest, "checked_at": checked}, err)
		return
	}
	query := privilegeSelect
	args := []any{s.workspace, s.location}
	switch q.Get("view") {
	case "due":
		query += " AND due_at<=UTC_TIMESTAMP(6)"
	case "flagged":
		query += " AND flagged=1"
	case "all":
	default:
		w.WriteHeader(400)
		return
	}
	if q.Has("after") {
		d, i, ok := privilegePair(q.Get("after"))
		if !ok {
			w.WriteHeader(400)
			return
		}
		query += " AND (directory_id>? OR (directory_id=? AND identity_id>?))"
		args = append(args, d, d, i)
	}
	rows, err := s.db.QueryContext(ctx, query+" ORDER BY directory_id,identity_id LIMIT 26", args...)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	items := make([]privilegeReview, 0, 25)
	next := ""
	for rows.Next() {
		if len(items) == 25 {
			last := items[24]
			next = strconv.FormatUint(last.Directory, 10) + "/" + strconv.FormatUint(last.Identity, 10)
			break
		}
		var v privilegeReview
		if err := v.scan(rows); err != nil {
			reply(w, nil, err)
			return
		}
		items = append(items, v)
	}
	reply(w, map[string]any{"items": items, "next": next}, rows.Err())
}

type privilegeInput struct {
	Directory, Identity, Version uint64
	Action, Reason, Zone         string
	Days                         int
}

func parsePrivilege(body io.Reader) (privilegeInput, error) {
	var v privilegeInput
	dec := json.NewDecoder(body)
	start, err := dec.Token()
	if err != nil || start != json.Delim('{') {
		return v, badCase
	}
	var d, i, version, days string
	fields := map[string]*string{"directory": &d, "identity": &i, "version": &version, "action": &v.Action, "reason": &v.Reason, "zone": &v.Zone, "days": &days}
	for dec.More() {
		key, err := dec.Token()
		name, ok := key.(string)
		if err != nil || !ok || fields[name] == nil || dec.Decode(fields[name]) != nil || *fields[name] == "" {
			return v, badCase
		}
		delete(fields, name)
	}
	end, err := dec.Token()
	if err != nil || end != json.Delim('}') || dec.Decode(new(any)) != io.EOF {
		return v, badCase
	}
	var ok bool
	if v.Directory, v.Identity, ok = privilegePair(d + "/" + i); !ok {
		return v, badCase
	}
	if v.Version, ok = privilegeNumber(version); !ok && version != "0" {
		return v, badCase
	}
	if v.Action == "start" {
		v.Days, err = strconv.Atoi(days)
		if err != nil || strconv.Itoa(v.Days) != days || (v.Days != -1 && (v.Days < 1 || v.Days > 365)) || v.Reason != "scheduled" {
			return v, badCase
		}
		if _, err := privilegeZone(v.Zone); err != nil {
			return v, badCase
		}
	} else {
		if days != "" || v.Zone != "" || v.Version == 0 {
			return v, badCase
		}
		delete(fields, "days")
		delete(fields, "zone")
	}
	if len(fields) != 0 {
		return v, badCase
	}
	return v, nil
}

var zonePattern = regexp.MustCompile(`^(UTC|[A-Za-z_]+(/[A-Za-z0-9_+-]+){1,2})$`)

func privilegeZone(name string) (*time.Location, error) {
	if len(name) > 64 || !zonePattern.MatchString(name) {
		return nil, badCase
	}
	loc, err := time.LoadLocation(name)
	if err != nil {
		return nil, badCase
	}
	return loc, nil
}

// Advance by local calendar dates at noon. A late decision covers one overdue
// review. No scheduled job copies evidence or makes a decision on the owner's behalf.
func (v *privilegeReview) apply(in privilegeInput, now time.Time) error {
	if in.Version != v.Version {
		return conflict
	}
	switch in.Action {
	case "start":
		if v.Due != nil {
			return conflict
		}
		v.Zone, v.Days, v.Due = in.Zone, in.Days, &now
	case "cancel":
		if in.Reason != "cancelled" {
			return badCase
		}
		if v.Due == nil {
			return conflict
		}
		v.Due = nil
	case "recheck":
		if in.Reason != "follow_up" {
			return badCase
		}
		if !v.Flagged || v.Due == nil || !v.Due.After(now) {
			return conflict
		}
		v.Due = &now
	case "confirm", "flag":
		if v.Due == nil || v.Due.After(now) {
			return conflict
		}
		if in.Action == "confirm" && in.Reason != "expected" || in.Action == "flag" && in.Reason != "unknown_owner" && in.Reason != "unexpected" && in.Reason != "missing_evidence" {
			return badCase
		}
		loc, err := privilegeZone(v.Zone)
		if err != nil {
			return err
		}
		local := now.In(loc)
		y, m, d := local.Date()
		if v.Days == -1 {
			m++
			d = min(d, time.Date(y, m+1, 0, 12, 0, 0, 0, loc).Day())
		} else {
			d += v.Days
		}
		next := time.Date(y, m, d, 12, 0, 0, 0, loc).UTC()
		if !next.After(now) {
			return conflict
		}
		v.Due = &next
		v.Flagged = in.Action == "flag"
	default:
		return badCase
	}
	v.Version++
	v.Ready = v.Due != nil && !v.Due.After(now)
	return nil
}

func (s *Server) recordPrivilegeReview(r *http.Request) (any, error) {
	in, err := parsePrivilege(r.Body)
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var now time.Time
	err = tx.QueryRowContext(ctx, `SELECT UTC_TIMESTAMP(6) FROM installation_owner WHERE singleton=1
 AND session_digest=? AND session_expiry>UTC_TIMESTAMP(6) FOR SHARE`, s.sessionDigest(cookie(r, sessionCookie))).Scan(&now)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, denied
	}
	if err != nil {
		return nil, err
	}
	v := privilegeReview{Directory: in.Directory, Identity: in.Identity}
	if in.Version != 0 {
		err = v.scan(tx.QueryRowContext(ctx, privilegeSelect+" AND directory_id=? AND identity_id=? FOR UPDATE", s.workspace, s.location, in.Directory, in.Identity))
		if errors.Is(err, sql.ErrNoRows) {
			return nil, conflict
		}
		if err != nil {
			return nil, err
		}
	}
	prior := v.Due
	if err = v.apply(in, now); err != nil {
		return nil, err
	}
	if in.Version == 0 {
		_, err = tx.ExecContext(ctx, `INSERT INTO privilege_reviews (workspace_id,location_id,directory_id,identity_id,version,zone,review_days,due_at,flagged)
 VALUES (?,?,?,?,?,?,?,?,?)`, s.workspace, s.location, v.Directory, v.Identity, v.Version, v.Zone, v.Days, v.Due, v.Flagged)
		var dbErr *mysql.MySQLError
		if errors.As(err, &dbErr) && dbErr.Number == 1062 {
			return nil, conflict
		}
	} else {
		_, err = tx.ExecContext(ctx, `UPDATE privilege_reviews SET version=?,zone=?,review_days=?,due_at=?,flagged=?
 WHERE workspace_id=? AND location_id=? AND directory_id=? AND identity_id=?`, v.Version, v.Zone, v.Days, v.Due, v.Flagged, s.workspace, s.location, v.Directory, v.Identity)
	}
	if err != nil {
		return nil, err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO privilege_history (workspace_id,location_id,directory_id,identity_id,version,changed_at,action,reason,zone,review_days,previous_due_at,due_at,flagged)
 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, s.workspace, s.location, v.Directory, v.Identity, v.Version, now, in.Action, in.Reason, v.Zone, v.Days, prior, v.Due, v.Flagged)
	if err != nil {
		return nil, err
	}
	if err = s.audit(ctx, tx, "privilege."+in.Action, 0); err != nil {
		return nil, err
	}
	return v, tx.Commit()
}
