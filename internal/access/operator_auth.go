package access

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-webauthn/webauthn/protocol"
)

// Reuse the password and WebAuthn credential representation, with a
// separate encryption context for each operator, role and named device.
func (s *Server) operatorBinding(v *operatorFlow) []byte {
	return append(s.binding(), []byte("/operator/"+v.Name+"/"+v.Role+"/"+v.Device)...)
}

func (s *Server) beginOperator(w http.ResponseWriter, ctx context.Context, in request) (any, error) {
	if !names.MatchString(in.Name) {
		return nil, denied
	}
	v := &operatorFlow{operatorEntry: operatorEntry{Name: strings.ToLower(in.Name)}}
	o := &owner{Name: v.Name}
	f := &flow{action: "operator.login", account: o, operator: v}
	if in.Action == "activate" {
		if !names.MatchString(in.Device) || len(in.Bootstrap) != 43 {
			return nil, denied
		}
		v.Device = in.Device
		v.invite = digest(in.Bootstrap)
		err := s.db.QueryRowContext(ctx, `SELECT inventory_role,revision FROM management_operators`+operatorScope+
			" AND operator_name=? AND revoked_at IS NULL AND invite_digest=? AND invite_expiry>UTC_TIMESTAMP(6)",
			s.workspace, s.location, v.Name, v.invite).Scan(&v.Role, &v.Version)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, denied
		}
		if err != nil {
			return nil, err
		}
		o.ID = random(32)
		if err = o.password(in.Password); err != nil {
			return nil, err
		}
		f.register = true
		f.action = "operator.activate"
	} else {
		var blob []byte
		err := s.db.QueryRowContext(ctx, `SELECT inventory_role,revision,device_label,protected_record FROM management_operators`+operatorScope+
			" AND operator_name=? AND registered_at IS NOT NULL AND revoked_at IS NULL",
			s.workspace, s.location, v.Name).Scan(&v.Role, &v.Version, &v.Device, &blob)
		if errors.Is(err, sql.ErrNoRows) {
			derive(in.Password, random(16))
			return nil, denied
		}
		if err != nil {
			return nil, err
		}
		if len(blob) < s.vault.Overhead() {
			return nil, denied
		}
		raw, err := s.vault.Open(nil, nil, blob, s.operatorBinding(v))
		if err != nil {
			return nil, denied
		}
		defer clear(raw)
		if json.Unmarshal(raw, o) != nil || o.Name != v.Name || len(o.ID) != 32 || len(o.Keys) != 1 || len(o.Salt) != 16 || len(o.Hash) != 32 ||
			o.Keys[0].Flags.BackupEligible || !same(derive(in.Password, o.Salt), o.Hash) {
			return nil, denied
		}
	}
	return s.challenge(w, f)
}

func (s *Server) finishOperator(w http.ResponseWriter, ctx context.Context, f *flow) (any, error) {
	o, v := f.account, f.operator
	if len(o.Keys) != 1 || o.Keys[0].Flags.BackupEligible || o.Keys[0].Authenticator.Attachment != protocol.Platform {
		return nil, denied
	}
	raw, err := json.Marshal(o)
	if err != nil {
		return nil, err
	}
	defer clear(raw)
	blob := s.vault.Seal(nil, nil, raw, s.operatorBinding(v))
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var result sql.Result
	var session string
	if f.action == "operator.activate" {
		// Consume the invitation only once, at the same commit as device registration.
		result, err = tx.ExecContext(ctx, `UPDATE management_operators SET revision=revision+1,device_label=?,protected_record=?,
   registered_at=UTC_TIMESTAMP(6),invite_digest=NULL,invite_expiry=NULL`+operatorScope+
			" AND operator_name=? AND revision=? AND revoked_at IS NULL AND invite_digest=? AND invite_expiry>UTC_TIMESTAMP(6)",
			v.Device, blob, s.workspace, s.location, v.Name, v.Version, v.invite)
	} else {
		session = secret()
		result, err = tx.ExecContext(ctx, `UPDATE management_operators SET revision=revision+1,protected_record=?,session_digest=?,
   session_expiry=UTC_TIMESTAMP(6)+INTERVAL 15 MINUTE`+operatorScope+
			" AND operator_name=? AND revision=? AND registered_at IS NOT NULL AND revoked_at IS NULL",
			blob, s.sessionDigest(session), s.workspace, s.location, v.Name, v.Version)
	}
	if err != nil {
		return nil, err
	}
	if n, _ := result.RowsAffected(); n != 1 {
		return nil, denied
	}
	if err = s.operatorAudit(ctx, tx, f.action, v.Name, 0); err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	if session != "" {
		setCookie(w, sessionCookie, session, 900)
	}
	return map[string]bool{"done": true}, nil
}
