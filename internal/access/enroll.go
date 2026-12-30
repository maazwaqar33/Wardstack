package access

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"net/http"
)

// The owner authorizes a specific, independently issued leaf certificate.
// Redemption requires both the one-time grant and proof of key possession.
func (s *Server) manage(ctx context.Context, tx *sql.Tx, f *flow) (string, error) {
	var previous []byte
	var revoked bool
	err := tx.QueryRowContext(ctx, `SELECT cert_sha256,revoked_at IS NOT NULL FROM sources
 WHERE workspace_id=? AND location_id=? AND source_id=? FOR UPDATE`, s.workspace, s.location, f.source).Scan(&previous, &revoked)
	exists := err == nil
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return "", err
	}
	if f.action == "enroll" && exists || f.action == "rotate" && !exists {
		return "", denied
	}
	if same(previous, f.fingerprint) {
		return "", denied
	}
	deleted, err := tx.ExecContext(ctx, "DELETE FROM enrollment_grants WHERE workspace_id=? AND location_id=? AND source_id=?", s.workspace, s.location, f.source)
	if err != nil {
		return "", err
	}
	if f.action == "revoke" {
		if n, _ := deleted.RowsAffected(); !exists && n == 0 {
			return "", denied
		}
		if exists && !revoked {
			_, err = tx.ExecContext(ctx, `UPDATE sources SET revoked_at=UTC_TIMESTAMP(6),
 account_version=account_version+1,account_days=0,account_due_at=NULL,account_feed=NULL WHERE cert_sha256=?`, previous)
		}
		return "", err
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM enrollment_grants WHERE workspace_id=? AND location_id=? AND expires_at<=UTC_TIMESTAMP(6) LIMIT 100", s.workspace, s.location); err != nil {
		return "", err
	}
	code := secret()
	_, err = tx.ExecContext(ctx, `INSERT INTO enrollment_grants
 (workspace_id,location_id,source_id,token_digest,cert_sha256,previous_cert,expires_at,collection_mask)
 VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(6)+INTERVAL 5 MINUTE,?)`, s.workspace, s.location, f.source, digest(code), f.fingerprint, previous, f.readings)
	return code, err
}

func (s *Server) Enroll(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !allowed(r, s.agents) || r.Method != "POST" || r.URL.Path != "/v1/enroll" || r.URL.RawQuery != "" || r.Header.Get("Content-Type") != "application/json" || len(r.TLS.VerifiedChains) == 0 || len(r.TLS.VerifiedChains[0]) == 0 {
		w.WriteHeader(403)
		return
	}
	if !s.enrollments.Allow() {
		w.WriteHeader(429)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1024)
	var body struct{ Token string }
	if decode(r, &body) != nil || len(body.Token) != 43 {
		w.WriteHeader(403)
		return
	}
	fp := sha256.Sum256(r.TLS.VerifiedChains[0][0].Raw)
	err := s.redeem(r.Context(), digest(body.Token), fp[:])
	if errors.Is(err, denied) {
		_, _ = s.db.ExecContext(r.Context(), "INSERT INTO access_audit(occurred_at,operation,workspace_id,location_id) VALUES(UTC_TIMESTAMP(6),'enrollment.denied',?,?)", s.workspace, s.location)
		w.WriteHeader(403)
	} else if err != nil {
		w.WriteHeader(503)
	} else {
		w.WriteHeader(204)
	}
}

func (s *Server) redeem(ctx context.Context, token, cert []byte) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var id uint64
	var previous []byte
	var mask uint8
	err = tx.QueryRowContext(ctx, `SELECT source_id,previous_cert,collection_mask FROM enrollment_grants
 WHERE workspace_id=? AND location_id=? AND token_digest=? AND cert_sha256=?
 AND expires_at>UTC_TIMESTAMP(6) AND collection_mask IS NOT NULL FOR UPDATE`, s.workspace, s.location, token, cert).Scan(&id, &previous, &mask)
	if errors.Is(err, sql.ErrNoRows) {
		return denied
	}
	if err != nil {
		return err
	}
	if previous == nil {
		_, err = tx.ExecContext(ctx, `INSERT INTO sources(cert_sha256,workspace_id,location_id,source_id,collection_mask)
  VALUES(?,?,?,?,?)`, cert, s.workspace, s.location, id, mask)
	} else {
		var result sql.Result
		result, err = tx.ExecContext(ctx, `UPDATE sources SET cert_sha256=?,collection_mask=?,last_seen=NULL,revoked_at=NULL,
  account_version=account_version+1,account_days=0,account_due_at=NULL,account_feed=NULL,
  review_version=review_version+1,review_due_at=IF(review_days=0,NULL,UTC_TIMESTAMP(6)),
  review_captured_at=NULL,review_signal_at=NULL,review_outcome=IF(review_outcome='flag','flag',NULL)
  WHERE workspace_id=? AND location_id=? AND source_id=? AND cert_sha256=?`, cert, mask, s.workspace, s.location, id, previous)
		if err == nil {
			if n, _ := result.RowsAffected(); n != 1 {
				return denied
			}
		}
	}
	if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM enrollment_grants WHERE token_digest=?", token); err != nil {
		return err
	}
	if err = s.audit(ctx, tx, "enrollment.accepted", id); err != nil {
		return err
	}
	return tx.Commit()
}
