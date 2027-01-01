package access

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"
)

const operatorLimit = 100

type operatorEntry struct {
	Assignments bool       `json:"assignments"`
	Name        string     `json:"name"`
	Role        string     `json:"role"`
	Version     uint64     `json:"version,string"`
	Device      string     `json:"device"`
	Registered  *time.Time `json:"registered_at"`
	Expires     *time.Time `json:"expires_at"`
}

type operatorFlow struct {
	operatorEntry
	invite []byte
}

func (s *Server) operatorAudit(ctx context.Context, tx *sql.Tx, action, name string, source uint64) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO access_audit(occurred_at,operation,workspace_id,location_id,operator_name,source_id)
 VALUES (UTC_TIMESTAMP(6),?,?,?,?,NULLIF(?,0))`, action, s.workspace, s.location, name, source)
	return err
}

const operatorScope = " WHERE workspace_id=? AND location_id=?"
const openOperators = operatorScope + " AND revoked_at IS NULL AND (registered_at IS NOT NULL OR invite_expiry>UTC_TIMESTAMP(6))"

// The directory is owner-only. Expired invitations free their places automatically.
func (s *Server) operators(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	if _, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie))); err != nil {
		reply(w, nil, err)
		return
	}
	rows, err := s.db.QueryContext(ctx, `SELECT operator_name,inventory_role,revision,COALESCE(device_label,''),registered_at,invite_expiry,incident_grant IS NOT NULL
 FROM management_operators`+openOperators+" ORDER BY operator_name LIMIT ?", s.workspace, s.location, operatorLimit)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	entries := []operatorEntry{}
	for rows.Next() {
		var v operatorEntry
		if err = rows.Scan(&v.Name, &v.Role, &v.Version, &v.Device, &v.Registered, &v.Expires, &v.Assignments); err != nil {
			reply(w, nil, err)
			return
		}
		entries = append(entries, v)
	}
	reply(w, entries, rows.Err())
}

// Bound the scope before filtering. A quiet operator may have no visible
// event even when their registered device or invitation is still active.
func (s *Server) operatorActivity(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	if _, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie))); err != nil {
		reply(w, nil, err)
		return
	}
	rows, err := s.db.QueryContext(ctx, `SELECT operator_name, operation, occurred_at FROM
 (SELECT id, operator_name, operation, occurred_at FROM access_audit
 WHERE workspace_id=? AND location_id=? ORDER BY occurred_at DESC,id DESC LIMIT 500) recent
 WHERE operator_name IS NOT NULL AND operation IN ('operator.invite.viewer','operator.invite.reviewer',
 'operator.activate','operator.revoke','operator.cases.allow','operator.cases.remove')
 ORDER BY occurred_at DESC,id DESC LIMIT 50`, s.workspace, s.location)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	type change struct {
		Name      string    `json:"name"`
		Operation string    `json:"operation"`
		At        time.Time `json:"at"`
	}
	items := make([]change, 0, 50)
	for rows.Next() {
		var item change
		if err := rows.Scan(&item.Name, &item.Operation, &item.At); err != nil {
			reply(w, nil, err)
			return
		}
		items = append(items, item)
	}
	reply(w, items, rows.Err())
}

// Owner passkey completion holds the installation row, serializing changes to
// the directory. A new invitation cannot replace an active operator.
func (s *Server) manageOperator(ctx context.Context, tx *sql.Tx, f *flow) (string, error) {
	v := f.operator
	if f.action == "operator.cases.allow" || f.action == "operator.cases.remove" {
		// A fresh grant uses the next directory revision. Later logins change
		// revision but preserve the grant. Re-enrollment never reuses it.
		enable := f.action == "operator.cases.allow"
		res, err := tx.ExecContext(ctx, `UPDATE management_operators
 SET incident_grant=IF(?,revision+1,NULL),revision=revision+1,session_digest=NULL,session_expiry=NULL`+
			operatorScope+` AND operator_name=? AND revision=? AND revoked_at IS NULL
 AND registered_at IS NOT NULL AND (incident_grant IS NULL)=?`, enable, s.workspace, s.location, v.Name, v.Version, enable)
		if err != nil {
			return "", err
		}
		if n, err := res.RowsAffected(); err != nil || n != 1 {
			return "", conflict
		}
		return "", s.operatorAudit(ctx, tx, f.action, v.Name, 0)
	}
	if f.action == "operator.revoke" {
		res, err := tx.ExecContext(ctx, `UPDATE management_operators SET revision=revision+1,revoked_at=UTC_TIMESTAMP(6),
  incident_grant=NULL,invite_digest=NULL,invite_expiry=NULL,device_label=NULL,registered_at=NULL,protected_record=NULL,session_digest=NULL,session_expiry=NULL`+
			operatorScope+" AND operator_name=? AND revision=? AND revoked_at IS NULL", s.workspace, s.location, v.Name, v.Version)
		if err != nil {
			return "", err
		}
		if n, _ := res.RowsAffected(); n != 1 {
			return "", conflict
		}
		return "", s.operatorAudit(ctx, tx, f.action, v.Name, 0)
	}
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM management_operators"+openOperators, s.workspace, s.location).Scan(&count); err != nil {
		return "", err
	}
	if count >= operatorLimit {
		return "", conflict
	}
	code := secret()
	var reusable bool
	err := tx.QueryRowContext(ctx, `SELECT revoked_at IS NOT NULL OR (registered_at IS NULL AND invite_expiry<=UTC_TIMESTAMP(6))
 FROM management_operators`+operatorScope+" AND operator_name=? FOR UPDATE", s.workspace, s.location, v.Name).Scan(&reusable)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		_, err = tx.ExecContext(ctx, `INSERT INTO management_operators(workspace_id,location_id,operator_name,inventory_role,revision,invite_digest,invite_expiry)
  VALUES(?,?,?,?,1,?,UTC_TIMESTAMP(6)+INTERVAL 5 MINUTE)`, s.workspace, s.location, v.Name, v.Role, digest(code))
	case err != nil:
		return "", err
	case !reusable:
		return "", conflict
	default:
		_, err = tx.ExecContext(ctx, `UPDATE management_operators SET inventory_role=?,revision=revision+1,revoked_at=NULL,incident_grant=NULL,
   invite_digest=?,invite_expiry=UTC_TIMESTAMP(6)+INTERVAL 5 MINUTE`+operatorScope+" AND operator_name=?",
			v.Role, digest(code), s.workspace, s.location, v.Name)
	}
	if err != nil {
		return "", err
	}
	return code, s.operatorAudit(ctx, tx, "operator.invite."+v.Role, v.Name, 0)
}

type operatorQuery interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

// Inventory and assigned summaries can use an operator session. Other management routes
// continue to require a session in installation_owner.
func (s *Server) operatorSession(ctx context.Context, db operatorQuery, token string, lock bool) (operatorEntry, error) {
	var v operatorEntry
	if token == "" {
		return v, denied
	}
	query := "SELECT operator_name,inventory_role,incident_grant IS NOT NULL FROM management_operators" + operatorScope +
		" AND session_digest=? AND session_expiry>UTC_TIMESTAMP(6) AND revoked_at IS NULL AND registered_at IS NOT NULL"
	if lock {
		query += " FOR SHARE"
	}
	err := db.QueryRowContext(ctx, query, s.workspace, s.location, s.sessionDigest(token)).Scan(&v.Name, &v.Role, &v.Assignments)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && v.Role != "viewer" && v.Role != "reviewer") {
		return v, denied
	}
	return v, err
}

func (s *Server) logoutOperator(ctx context.Context, tx *sql.Tx, token string) error {
	var name string
	err := tx.QueryRowContext(ctx, "SELECT operator_name FROM management_operators"+operatorScope+
		" AND session_digest=? FOR UPDATE", s.workspace, s.location, s.sessionDigest(token)).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "UPDATE management_operators SET session_digest=NULL,session_expiry=NULL,revision=revision+1"+
		operatorScope+" AND operator_name=?", s.workspace, s.location, name)
	if err != nil {
		return err
	}
	return s.operatorAudit(ctx, tx, "operator.logout", name, 0)
}

func operatorRequest(in request, o *owner) (*operatorFlow, error) {
	if !names.MatchString(in.Name) || strings.EqualFold(in.Name, o.Name) {
		return nil, denied
	}
	v := &operatorFlow{operatorEntry: operatorEntry{Name: strings.ToLower(in.Name), Role: in.Role, Version: in.Version}}
	if in.Action == "operator.invite" && v.Role != "viewer" && v.Role != "reviewer" {
		return nil, denied
	}
	if in.Action != "operator.invite" && v.Version == 0 {
		return nil, denied
	}
	return v, nil
}
