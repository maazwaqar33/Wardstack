package access

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/events"
)

var badCase = errors.New("invalid incident request")
var conflict = errors.New("incident changed or invalid transition")

func incidentError(w http.ResponseWriter, err error) bool {
	switch err {
	case badCase:
		w.WriteHeader(http.StatusBadRequest)
	case conflict:
		w.WriteHeader(http.StatusConflict)
	case sql.ErrNoRows:
		w.WriteHeader(http.StatusNotFound)
	default:
		return false
	}
	return true
}

type incident struct {
	DuplicateOf      uint64     `json:"duplicate_of,omitempty,string"`
	DuplicateCount   int        `json:"duplicate_count"`
	Assignee         string     `json:"assignee,omitempty"`
	AssignmentActive bool       `json:"assignment_active"`
	ID               uint64     `json:"id,string"`
	Source           uint64     `json:"source,omitempty,string"`
	Rule             string     `json:"rule"`
	RuleVersion      int        `json:"rule_version"`
	Bucket           time.Time  `json:"bucket_at"`
	First            time.Time  `json:"first_at"`
	Last             time.Time  `json:"last_at"`
	Hits             uint64     `json:"hits"`
	Peak             uint64     `json:"peak,omitempty"`
	Priority         int        `json:"priority"`
	State            string     `json:"state"`
	BlockedReason    *string    `json:"blocked_reason,omitempty"`
	Version          uint64     `json:"version,string"`
	Closed           *time.Time `json:"closed_at,omitempty"`
}

// A re-enrolled operator can have the same name but a different grant.
// Use the same check to display an assignment and to filter the owner list.
const assignmentGrantSQL = `o.workspace_id=i.workspace_id AND o.location_id=i.location_id AND o.operator_name=i.assigned_operator
 AND o.incident_grant=i.assigned_grant AND o.revoked_at IS NULL AND o.registered_at IS NOT NULL`
const assignmentActiveSQL = "EXISTS(SELECT 1 FROM management_operators o WHERE " + assignmentGrantSQL + ")"

// New signals can advance the case version without writing an owner decision.
// Keep the reason on the original step and look it up only for blocked cases.
const caseColumns = `i.id,source_id,rule_code,rule_version,bucket_at,first_at,last_at,hits,peak,priority,state,version,closed_at,
 CASE WHEN i.state='blocked' THEN (SELECT s.reason FROM incident_steps s
 WHERE s.workspace_id=i.workspace_id AND s.location_id=i.location_id AND s.incident_id=i.id
 AND s.action='block' AND s.version<=i.version ORDER BY s.version DESC LIMIT 1) END,
 COALESCE(i.assigned_operator,''),` + assignmentActiveSQL + `,
 COALESCE((SELECT l.primary_id FROM incident_links l WHERE l.workspace_id=i.workspace_id
 AND l.location_id=i.location_id AND l.duplicate_id=i.id),0),
 (SELECT COUNT(*) FROM incident_links l WHERE l.workspace_id=i.workspace_id
 AND l.location_id=i.location_id AND l.primary_id=i.id)`

const caseFrom = ` FROM incidents i WHERE workspace_id=? AND location_id=?`
const caseSelect = "SELECT " + caseColumns + caseFrom

func (c *incident) read(row interface{ Scan(...any) error }) error {
	return row.Scan(c.scanFields()...)
}

func (c *incident) scanFields() []any {
	return []any{
		&c.ID, &c.Source, &c.Rule, &c.RuleVersion, &c.Bucket, &c.First, &c.Last,
		&c.Hits, &c.Peak, &c.Priority, &c.State, &c.Version, &c.Closed, &c.BlockedReason,
		&c.Assignee, &c.AssignmentActive, &c.DuplicateOf, &c.DuplicateCount,
	}
}

// Signals and duplicate links can advance the version after dismissal.
// Read the latest state decision before checking its reason so a reopen
// cannot expose a previous dismissal when the current decision is missing.
const dismissalReasonSQL = `CASE WHEN i.state='dismissed' THEN (
 SELECT CASE WHEN s.action='dismiss' AND s.reason IN ('expected','duplicate','false_positive') THEN s.reason END
 FROM incident_steps s
 WHERE s.workspace_id=i.workspace_id AND s.location_id=i.location_id AND s.incident_id=i.id
 AND s.version<=i.version AND s.action IN ('investigate','resolve','dismiss','reopen','block','resume')
 ORDER BY s.version DESC LIMIT 1) END`

// Only the owner list and primary detail need this field. Keep duplicate
// summaries and decision locks on the original projection.
const ownerCaseColumns = caseColumns + "," + dismissalReasonSQL + " AS dismissal_reason"

type ownerIncident struct {
	incident
	DismissalReason *string `json:"dismissal_reason,omitempty"`
}

func (c *ownerIncident) ownerFields() []any {
	return append(c.scanFields(), &c.DismissalReason)
}

type worklistIncident struct {
	ownerIncident
	DeliveryFailed bool `json:"delivery_failed"`
}

type casePage struct {
	State, Rule, Summary  string
	Limit, Priority, Risk int
	ID, Source            uint64
	FailuresOnly          bool   `json:",omitempty"`
	Assignment            string `json:",omitempty"`
	Assignee              string `json:",omitempty"`
	DismissalReason       string `json:",omitempty"`
}

func validAssignee(name string) bool {
	return names.MatchString(name) && strings.ToLower(name) == name
}

func validDismissalReason(reason string) bool {
	return reason == "duplicate" || reason == "expected" || reason == "false_positive"
}

func (s *Server) incidents(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	session := s.sessionDigest(cookie(r, sessionCookie))
	if _, err := s.watermark(ctx, session); err != nil {
		reply(w, nil, err)
		return
	}
	params, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(r.URL.RawQuery) > 1024 {
		w.WriteHeader(400)
		return
	}
	var result any
	if params.Has("id") {
		id, e := strconv.ParseUint(params.Get("id"), 10, 64)
		if e != nil || id == 0 || len(params) != 1 || len(params["id"]) != 1 {
			w.WriteHeader(400)
			return
		}
		result, err = s.investigation(ctx, id)
	} else {
		binding := append(append(s.binding(), "/incidents/v1/"...), session...)
		result, err = s.worklist(ctx, params, binding)
	}
	if !incidentError(w, err) {
		reply(w, result, err)
	}
}

// The searchable summaries are fixed labels. No raw signal text, names or
// user input becomes a SQL expression or a database wildcard.
var ruleSummaries = []struct{ code, title string }{
	{"signal_gap", "reporting gap"},
	{"access_denials", "access denials"},
	{"queue_backlog", "queue backlog"},
}

func matchRules(rule, summary string) ([]string, error) {
	found := rule == ""
	var codes []string
	for _, entry := range ruleSummaries {
		if rule != "" && entry.code != rule {
			continue
		}
		found = true
		if strings.Contains(entry.code, summary) || strings.Contains(entry.title, summary) {
			codes = append(codes, entry.code)
		}
	}
	if !found {
		return nil, badCase
	}
	return codes, nil
}

// Sort urgency first, then newest ID. A cursor is valid for one session,
// scope, filters and page size. Refresh from the top after changing a case.
func (s *Server) worklist(ctx context.Context, params url.Values, binding []byte) (any, error) {
	p := casePage{State: "open", Limit: 25}
	counts := false
	for k, v := range params {
		if len(v) != 1 || v[0] == "" {
			return nil, badCase
		}
		switch k {
		case "cursor":
			raw, err := base64.RawURLEncoding.Strict().DecodeString(v[0])
			if err != nil || len(params) != 1 || len(raw) < s.vault.Overhead() {
				return nil, badCase
			}
			data, err := s.vault.Open(nil, nil, raw, binding)
			if err != nil || json.Unmarshal(data, &p) != nil {
				return nil, badCase
			}
		case "state":
			p.State = v[0]
		case "counts":
			if v[0] != "assignment" {
				return nil, badCase
			}
			counts = true
		case "rule":
			p.Rule = v[0]
		case "assignment":
			p.Assignment = v[0]
		case "assignee":
			p.Assignee = v[0]
		case "dismissal_reason":
			p.DismissalReason = v[0]
		case "delivery":
			if v[0] != "failed" {
				return nil, badCase
			}
			p.FailuresOnly = true
		case "priority":
			if v[0] != "1" && v[0] != "2" {
				return nil, badCase
			}
			p.Risk = int(v[0][0] - '0')
		case "source":
			n, err := strconv.ParseUint(v[0], 10, 64)
			if err != nil || n == 0 || strconv.FormatUint(n, 10) != v[0] {
				return nil, badCase
			}
			p.Source = n
		case "q":
			if len(v[0]) > 48 || strings.TrimSpace(v[0]) == "" {
				return nil, badCase
			}
			for _, c := range v[0] {
				if c < ' ' || c > '~' {
					return nil, badCase
				}
			}
			p.Summary = strings.ToLower(strings.TrimSpace(v[0]))
		case "limit":
			n, err := strconv.Atoi(v[0])
			if err != nil {
				return nil, badCase
			}
			p.Limit = n
		default:
			return nil, badCase
		}
	}
	switch p.State {
	case "open", "investigating", "blocked":
	case "resolved", "dismissed":
		if counts || p.FailuresOnly || p.Assignment != "" || p.Assignee != "" {
			return nil, badCase
		}
	default:
		return nil, badCase
	}
	if p.DismissalReason != "" && (p.State != "dismissed" || !validDismissalReason(p.DismissalReason)) {
		return nil, badCase
	}
	if p.Limit < 1 || p.Limit > 100 {
		return nil, badCase
	}
	if counts && (p.Assignment != "" || p.Assignee != "" || params.Has("limit")) {
		return nil, badCase
	}
	// The list and its assignment totals share all non-assignment filters.
	where := " WHERE i.workspace_id=? AND i.location_id=? AND i.state=?"
	args := []any{s.workspace, s.location, p.State}
	if p.Risk != 0 {
		where += " AND i.priority=?"
		args = append(args, p.Risk)
	}
	if p.Source != 0 {
		where += " AND i.source_id=?"
		args = append(args, p.Source)
	}
	if p.Rule != "" || p.Summary != "" {
		codes, err := matchRules(p.Rule, p.Summary)
		if err != nil {
			return nil, err
		}
		if len(codes) == 0 {
			where += " AND FALSE"
		} else {
			where += " AND i.rule_code IN (" + strings.TrimSuffix(strings.Repeat("?,", len(codes)), ",") + ")"
			for _, code := range codes {
				args = append(args, code)
			}
		}
	}
	failureColumn := deliveryFailureSQL
	if p.FailuresOnly {
		where += " AND " + deliveryFailureSQL
		failureColumn = "TRUE"
	}
	if counts {
		return s.assignmentCounts(ctx, where, args)
	}
	query := "SELECT workspace_id,location_id,id FROM incidents i" + where
	// Filter the page keys and lookahead together. An inactive grant still
	// has a named assignee, so it must not match the unassigned queue.
	switch p.Assignment {
	case "":
	case "unassigned":
		query += " AND i.assigned_operator IS NULL"
	case "inactive":
		query += " AND i.assigned_operator IS NOT NULL AND NOT " + assignmentActiveSQL
	default:
		return nil, badCase
	}
	if p.Assignee != "" {
		if p.Assignment != "" || !validAssignee(p.Assignee) {
			return nil, badCase
		}
		query += " AND i.assigned_operator=? AND " + assignmentActiveSQL
		args = append(args, p.Assignee)
	}
	if p.ID != 0 {
		query += " AND (priority>? OR (priority=? AND id<?))"
		args = append(args, p.Priority, p.Priority, p.ID)
	}
	// Apply the current decision before the page boundary, including the
	// lookahead. Reuse the matched value instead of reading history twice.
	columns := ownerCaseColumns
	if p.DismissalReason != "" {
		query += " AND (" + dismissalReasonSQL + ")=?"
		columns = caseColumns + ",? AS dismissal_reason"
		args = append(args, p.DismissalReason, p.Limit+1, p.DismissalReason)
	} else {
		args = append(args, p.Limit+1)
	}
	query = `WITH selected_cases AS (` + query + ` ORDER BY priority,id DESC LIMIT ?)
 SELECT ` + columns + `,` + failureColumn + ` AS delivery_failed
 FROM selected_cases k JOIN incidents i ON i.workspace_id=k.workspace_id AND i.location_id=k.location_id AND i.id=k.id
 ORDER BY i.priority,i.id DESC`
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	page := struct {
		Cases []worklistIncident `json:"incidents"`
		Next  string             `json:"next,omitempty"`
	}{Cases: make([]worklistIncident, 0, p.Limit)}
	for rows.Next() {
		if len(page.Cases) == p.Limit {
			last := page.Cases[p.Limit-1]
			p.ID, p.Priority = last.ID, last.Priority
			plain, err := json.Marshal(p)
			if err != nil {
				return nil, err
			}
			page.Next = base64.RawURLEncoding.EncodeToString(s.vault.Seal(nil, nil, plain, binding))
			break
		}
		var c worklistIncident
		if err = rows.Scan(append(c.ownerFields(), &c.DeliveryFailed)...); err != nil {
			return nil, err
		}
		page.Cases = append(page.Cases, c)
	}
	return page, rows.Err()
}

type evidence struct {
	EventID    string     `json:"event_id,omitempty"`
	At         time.Time  `json:"at"`
	Kind       string     `json:"kind"`
	Pending    *uint32    `json:"pending,omitempty"`
	Revision   *uint64    `json:"revision,omitempty,string"`
	LastSeen   *time.Time `json:"last_seen,omitempty"`
	Closed     *time.Time `json:"closed_at,omitempty"`
	Resolution *string    `json:"resolution,omitempty"`
}
type step struct {
	Related        *uint64   `json:"related_id,omitempty,string"`
	RelatedVersion *uint64   `json:"related_version,omitempty,string"`
	Actor          *string   `json:"actor,omitempty"`
	Previous       *string   `json:"previous_operator,omitempty"`
	Next           *string   `json:"next_operator,omitempty"`
	Version        uint64    `json:"version,string"`
	At             time.Time `json:"at"`
	Action         string    `json:"action"`
	Reason         string    `json:"reason"`
	Hits           uint64    `json:"hits"`
}

// Keep the summary, history and supporting records on a single snapshot.
// Expiry can remove raw evidence while the case remains open.
func (s *Server) investigation(ctx context.Context, id uint64) (any, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var c ownerIncident
	const detailQuery = "SELECT " + ownerCaseColumns + caseFrom + " AND i.id=?"
	if err = tx.QueryRowContext(ctx, detailQuery, s.workspace, s.location, id).Scan(c.ownerFields()...); err != nil {
		return nil, err
	}
	history := make([]step, 0)
	rows, err := tx.QueryContext(ctx, `SELECT version,changed_at,action,reason,hits,actor_name,previous_operator,next_operator,related_id,related_version FROM incident_steps
 WHERE workspace_id=? AND location_id=? AND incident_id=? ORDER BY version DESC LIMIT 51`, s.workspace, s.location, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var v step
		if err = rows.Scan(&v.Version, &v.At, &v.Action, &v.Reason, &v.Hits, &v.Actor, &v.Previous, &v.Next, &v.Related, &v.RelatedVersion); err != nil {
			return nil, err
		}
		history = append(history, v)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	var query, eventType string
	args := []any{s.workspace, s.location}
	switch c.Rule {
	case "signal_gap":
		eventType = events.GapOpened
		query = `SELECT id,opened_at,'signal_gap',NULL,NULL,last_seen,closed_at,resolution FROM signal_gaps
 WHERE workspace_id=? AND location_id=? AND source_id=? AND opened_at=? LIMIT 1`
		args = append(args, c.Source, c.Bucket)
	case "access_denials":
		eventType = events.Audit
		query = `SELECT id,occurred_at,operation,NULL,NULL,NULL,NULL,NULL FROM access_audit
 WHERE workspace_id=? AND location_id=? AND occurred_at>=? AND occurred_at<=?
 AND operation IN ('access.denied','enrollment.denied') ORDER BY occurred_at DESC,id DESC LIMIT 25`
		args = append(args, c.First, c.Last)
	case "queue_backlog":
		eventType = events.Heartbeat
		query = `SELECT revision,received_at,'queue_backlog',pending,revision,NULL,NULL,NULL FROM heartbeats
 WHERE workspace_id=? AND location_id=? AND source_id=? AND received_at>=? AND received_at<=?
 AND pending>=60 AND observed_at>received_at-INTERVAL 120 SECOND ORDER BY received_at DESC,revision DESC LIMIT 25`
		args = append(args, c.Source, c.First, c.Last)
	default:
		return nil, badCase
	}
	records, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer records.Close()
	items := make([]evidence, 0)
	for records.Next() {
		var v evidence
		var key *uint64
		if err = records.Scan(&key, &v.At, &v.Kind, &v.Pending, &v.Revision, &v.LastSeen, &v.Closed, &v.Resolution); err != nil {
			return nil, err
		}
		if key != nil {
			v.EventID = events.Reference(s.workspace, s.location, eventType, *key)
		}
		items = append(items, v)
	}
	if err = records.Err(); err != nil {
		return nil, err
	}
	preview, err := s.previewResponse(ctx, tx, c.incident, items)
	if err != nil {
		return nil, err
	}
	list := []candidate{}
	if c.State != "resolved" && c.State != "dismissed" {
		list, err = s.candidates(ctx, tx)
		if err != nil {
			return nil, err
		}
	}
	group, suggestions, err := s.duplicateContext(ctx, tx, c.incident)
	if err != nil {
		return nil, err
	}
	return map[string]any{"group": group, "suggestions": suggestions, "candidates": list, "incident": c, "response_preview": preview, "evidence": items, "evidence_partial": uint64(len(items)) < c.Hits,
		"history": history[:min(len(history), 50)], "history_partial": len(history) > 50}, tx.Commit()
}

// Only the signed-in installation owner can claim a case. All transitions
// are review decisions and never execute a response on the affected source.
func nextState(current, action, reason string) string {
	switch action {
	case "investigate":
		if current == "open" && reason == "claimed" {
			return "investigating"
		}
	case "block":
		if current == "investigating" && (reason == "awaiting_evidence" || reason == "awaiting_approval" || reason == "dependency") {
			return "blocked"
		}
	case "resume":
		if current == "blocked" && reason == "resumed" {
			return "investigating"
		}
	case "resolve":
		if current == "investigating" && (reason == "recovered" || reason == "corrected") {
			return "resolved"
		}
	case "dismiss":
		if (current == "open" || current == "investigating") && validDismissalReason(reason) {
			return "dismissed"
		}
	case "reopen":
		if (current == "resolved" || current == "dismissed") && reason == "review" {
			return "open"
		}
	}
	return ""
}

type decision struct {
	Related, RelatedVersion uint64
	Assignee                string
	Grant                   uint64
	ID, Version             uint64
	Action, Reason          string
}

// Require each field exactly once. Duplicate keys must not let two parsers
// disagree about which case or which action was approved.
func parseDecision(body io.Reader) (decision, error) {
	var in decision
	dec := json.NewDecoder(body)
	token, err := dec.Token()
	if err != nil || token != json.Delim('{') {
		return in, badCase
	}
	var id, version, grant, related, relatedVersion string
	fields := map[string]*string{"related": &related, "related_version": &relatedVersion, "assignee": &in.Assignee, "grant": &grant, "id": &id, "version": &version, "action": &in.Action, "reason": &in.Reason}
	for dec.More() {
		token, err = dec.Token()
		name, ok := token.(string)
		if err != nil || !ok || fields[name] == nil || dec.Decode(fields[name]) != nil || *fields[name] == "" {
			return in, badCase
		}
		delete(fields, name)
	}
	token, err = dec.Token()
	if link, ok := linkActions[in.Action]; ok {
		if in.Reason != link.reason {
			return in, badCase
		}
		var parseErr error
		in.Related, parseErr = strconv.ParseUint(related, 10, 64)
		if parseErr != nil || in.Related == 0 || strconv.FormatUint(in.Related, 10) != related {
			return in, badCase
		}
		in.RelatedVersion, parseErr = strconv.ParseUint(relatedVersion, 10, 64)
		if parseErr != nil || in.RelatedVersion == 0 || strconv.FormatUint(in.RelatedVersion, 10) != relatedVersion {
			return in, badCase
		}
	} else {
		if related != "" || relatedVersion != "" {
			return in, badCase
		}
		delete(fields, "related")
		delete(fields, "related_version")
	}
	if in.Action == "assign" {
		n, parseErr := strconv.ParseUint(grant, 10, 64)
		if parseErr != nil || n == 0 || strconv.FormatUint(n, 10) != grant || !validAssignee(in.Assignee) || in.Reason != "assigned" {
			return in, badCase
		}
		in.Grant = n
	} else {
		if grant != "" || in.Assignee != "" || (in.Action == "unassign" && in.Reason != "cleared") {
			return in, badCase
		}
		delete(fields, "grant")
		delete(fields, "assignee")
	}
	if err != nil || token != json.Delim('}') || len(fields) != 0 || dec.Decode(new(any)) != io.EOF {
		return in, badCase
	}
	in.ID, err = strconv.ParseUint(id, 10, 64)
	if err != nil || in.ID == 0 || in.ID == in.Related {
		return in, badCase
	}
	in.Version, err = strconv.ParseUint(version, 10, 64)
	if err != nil || in.Version == 0 {
		return in, badCase
	}
	return in, nil
}

func (s *Server) transition(r *http.Request) (any, error) {
	in, err := parseDecision(r.Body)
	if err != nil {
		return nil, badCase
	}
	return s.saveDecision(r, in)
}

// Both single and bulk decisions recheck the owner and case under lock.
// Each decision has its own commit, history entry and escalation handling.
func (s *Server) saveDecision(r *http.Request, in decision) (any, error) {
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var blob []byte
	err = tx.QueryRowContext(ctx, `SELECT protected_record FROM installation_owner WHERE singleton=1
 AND session_digest=? AND session_expiry>UTC_TIMESTAMP(6) FOR SHARE`, s.sessionDigest(cookie(r, sessionCookie))).Scan(&blob)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, denied
	}
	if err != nil {
		return nil, err
	}
	actor, err := s.openOwner(new(owner), blob)
	if err != nil {
		return nil, err
	}
	if link, ok := linkActions[in.Action]; ok {
		return s.changeLink(ctx, tx, actor.Name, in, link)
	}
	var c incident
	if err = c.read(tx.QueryRowContext(ctx, caseSelect+" AND id=? FOR UPDATE", s.workspace, s.location, in.ID)); err != nil {
		return nil, err
	}
	if c.Version != in.Version {
		return nil, conflict
	}
	state := c.State
	assignment := in.Action == "assign" || in.Action == "unassign"
	previous, next := "", ""
	if assignment {
		previous, next = c.Assignee, in.Assignee
		err = s.assign(ctx, tx, c, in)
	} else {
		state = nextState(c.State, in.Action, in.Reason)
		if state == "" {
			return nil, conflict
		}
		closing := state == "resolved" || state == "dismissed"
		if closing {
			previous = c.Assignee
		}
		_, err = tx.ExecContext(ctx, `UPDATE incidents SET state=?,version=version+1,
 closed_at=IF(?,UTC_TIMESTAMP(6),NULL),assigned_operator=IF(?,NULL,assigned_operator),
 assigned_grant=IF(?,NULL,assigned_grant) WHERE workspace_id=? AND location_id=? AND id=?`,
			state, closing, closing, closing, s.workspace, s.location, in.ID)
	}
	if err != nil {
		return nil, err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO incident_steps(workspace_id,location_id,incident_id,version,changed_at,action,reason,hits,actor_name,previous_operator,next_operator)
 VALUES(?,?,?,?,UTC_TIMESTAMP(6),?,?,?,?,NULLIF(?,''),NULLIF(?,''))`, s.workspace, s.location, in.ID, in.Version+1, in.Action, in.Reason, c.Hits, actor.Name, previous, next)
	if err != nil {
		return nil, err
	}
	// A claim or closure ends the acknowledgement timer permanently. Keep
	// in-flight outcomes and do not revive an old deadline on reopen.
	if !assignment && state != "open" {
		_, err = tx.ExecContext(ctx, `UPDATE notification_escalations SET stopped_at=UTC_TIMESTAMP(6)
 WHERE workspace_id=? AND location_id=? AND incident_id=? AND stopped_at IS NULL`, s.workspace, s.location, in.ID)
		if err != nil {
			return nil, err
		}
	}
	if err = s.audit(ctx, tx, "incident."+in.Action, c.Source); err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return map[string]any{"id": strconv.FormatUint(in.ID, 10), "version": strconv.FormatUint(in.Version+1, 10), "state": state}, nil
}
