package access

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

const eligibleOperator = " AND registered_at IS NOT NULL AND revoked_at IS NULL AND incident_grant IS NOT NULL"

type assignmentTotals struct {
	Unassigned uint64            `json:"unassigned"`
	Inactive   uint64            `json:"inactive"`
	Operators  map[string]uint64 `json:"operators"`
}

// A missing grant match is inactive only when a name is recorded. Group by
// the matched directory name so former operators are never listed. Include
// eligible names with zero work in the same snapshot as the incident counts.
func (s *Server) assignmentCounts(ctx context.Context, where string, args []any) (assignmentTotals, error) {
	totals := assignmentTotals{Operators: make(map[string]uint64)}
	query := `SELECT i.assigned_operator IS NULL, o.operator_name, COUNT(*)
 FROM incidents i LEFT JOIN management_operators o ON ` + assignmentGrantSQL + where + `
 GROUP BY i.assigned_operator IS NULL, o.operator_name
 UNION ALL
 SELECT FALSE, operator_name, 0 FROM management_operators` + operatorScope + eligibleOperator + " LIMIT ?"
	// At most one count and one zero per operator, plus the two unnamed groups.
	args = append(args, s.workspace, s.location, 2*operatorLimit+3)
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return assignmentTotals{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var unassigned bool
		var operator sql.NullString
		var count uint64
		if err := rows.Scan(&unassigned, &operator, &count); err != nil {
			return assignmentTotals{}, err
		}
		switch {
		case unassigned:
			totals.Unassigned = count
		case !operator.Valid:
			totals.Inactive = count
		default:
			totals.Operators[operator.String] += count
			if len(totals.Operators) > operatorLimit {
				return assignmentTotals{}, errors.New("operator limit exceeded")
			}
		}
	}
	return totals, rows.Err()
}

type candidate struct {
	Name  string `json:"name"`
	Grant uint64 `json:"grant,string"`
}

// Return only the name and permission generation. Neither device details nor
// the changing login revision are needed to pick an assignee.
func (s *Server) candidates(ctx context.Context, tx *sql.Tx) ([]candidate, error) {
	rows, err := tx.QueryContext(ctx, "SELECT operator_name,incident_grant FROM management_operators"+
		operatorScope+eligibleOperator+" ORDER BY operator_name LIMIT ?", s.workspace, s.location, operatorLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []candidate{}
	for rows.Next() {
		var v candidate
		if err := rows.Scan(&v.Name, &v.Grant); err != nil {
			return nil, err
		}
		list = append(list, v)
	}
	return list, rows.Err()
}

// The transition already holds the installation session and incident locks.
// A directory change cannot race the eligibility check and commit.
func (s *Server) assign(ctx context.Context, tx *sql.Tx, c incident, in decision) error {
	if c.State != "open" && c.State != "investigating" && c.State != "blocked" {
		return conflict
	}
	if in.Action == "assign" {
		var one int
		err := tx.QueryRowContext(ctx, "SELECT 1 FROM management_operators"+operatorScope+eligibleOperator+
			" AND operator_name=? AND incident_grant=? FOR SHARE", s.workspace, s.location, in.Assignee, in.Grant).Scan(&one)
		if errors.Is(err, sql.ErrNoRows) || (c.Assignee == in.Assignee && c.AssignmentActive) {
			return conflict
		}
		if err != nil {
			return err
		}
	} else if c.Assignee == "" {
		return conflict
	}
	_, err := tx.ExecContext(ctx, `UPDATE incidents SET assigned_operator=NULLIF(?,''),assigned_grant=NULLIF(?,0),version=version+1
 WHERE workspace_id=? AND location_id=? AND id=?`, in.Assignee, in.Grant, s.workspace, s.location, c.ID)
	return err
}

type assignmentSummary struct {
	ID       uint64    `json:"id,string"`
	Rule     string    `json:"rule"`
	Priority int       `json:"priority"`
	State    string    `json:"state"`
	Last     time.Time `json:"last_at"`
}

// Operators have a distinct, read-only feed. Never accept a name, scope or
// grant from the caller. Keep the directory row locked until the read ends.
func (s *Server) assignments(w http.ResponseWriter, r *http.Request) {
	params, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(r.URL.RawQuery) > 64 || len(params) > 1 {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	var before uint64
	if len(params) > 0 {
		before, err = strconv.ParseUint(params.Get("before"), 10, 64)
		if err != nil || before == 0 || len(params["before"]) != 1 || strconv.FormatUint(before, 10) != params.Get("before") {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer tx.Rollback()
	v, err := s.operatorSession(ctx, tx, cookie(r, sessionCookie), true)
	if err != nil {
		reply(w, nil, err)
		return
	}
	if !v.Assignments {
		reply(w, nil, denied)
		return
	}
	query := `SELECT i.id,i.rule_code,i.priority,i.state,i.last_at FROM management_operators o
 JOIN incidents i ON i.workspace_id=o.workspace_id AND i.location_id=o.location_id
 AND i.assigned_operator=o.operator_name AND i.assigned_grant=o.incident_grant
 WHERE o.workspace_id=? AND o.location_id=? AND o.operator_name=? AND o.revoked_at IS NULL
 AND o.registered_at IS NOT NULL AND i.state IN ('open','investigating','blocked')`
	args := []any{s.workspace, s.location, v.Name}
	if before != 0 {
		query += " AND i.id<?"
		args = append(args, before)
	}
	rows, err := tx.QueryContext(ctx, query+" ORDER BY i.id DESC LIMIT 21", args...)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	items := []assignmentSummary{}
	for rows.Next() {
		var item assignmentSummary
		if err = rows.Scan(&item.ID, &item.Rule, &item.Priority, &item.State, &item.Last); err != nil {
			reply(w, nil, err)
			return
		}
		items = append(items, item)
	}
	if err = rows.Err(); err != nil {
		reply(w, nil, err)
		return
	}
	reply(w, map[string]any{"items": items[:min(len(items), 20)], "more": len(items) > 20, "operator": v.Name}, tx.Commit())
}
