package store

import (
	"context"
	"database/sql"
)

// CheckGaps reconciles bounded batches after restarts and certificate changes.
// Unknown sources have no observation baseline. The unique generated key
// permits multiple historical gaps and at most one open gap per source.
func CheckGaps(ctx context.Context, db *sql.DB) error {
	_, err := db.ExecContext(ctx, `UPDATE signal_gaps g JOIN sources s
 USING (workspace_id,location_id,source_id)
 JOIN (SELECT a.id FROM signal_gaps a JOIN sources b USING(workspace_id,location_id,source_id)
 WHERE a.active=1 AND (b.revoked_at IS NOT NULL OR b.cert_sha256<>a.cert_sha256
 OR b.last_seen>UTC_TIMESTAMP(6)-INTERVAL 120 SECOND) ORDER BY a.id LIMIT 100) candidates ON candidates.id=g.id
 SET g.closed_at=UTC_TIMESTAMP(6),g.resolution=CASE WHEN s.cert_sha256<>g.cert_sha256 THEN 'rotated'
 WHEN s.revoked_at IS NOT NULL THEN 'revoked' ELSE 'reporting' END
 WHERE g.active=1 AND (s.revoked_at IS NOT NULL OR g.cert_sha256<>s.cert_sha256
 OR s.last_seen>UTC_TIMESTAMP(6)-INTERVAL 120 SECOND)`)
	if err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, `INSERT INTO signal_gaps(workspace_id,location_id,source_id,cert_sha256,last_seen,opened_at)
 SELECT s.workspace_id,s.location_id,s.source_id,s.cert_sha256,s.last_seen,UTC_TIMESTAMP(6)
 FROM sources s LEFT JOIN signal_gaps g ON g.workspace_id=s.workspace_id AND g.location_id=s.location_id
 AND g.source_id=s.source_id AND g.active=1
 WHERE s.revoked_at IS NULL AND s.last_seen<=UTC_TIMESTAMP(6)-INTERVAL 120 SECOND AND g.id IS NULL
 ORDER BY s.last_seen LIMIT 100 ON DUPLICATE KEY UPDATE id=signal_gaps.id`)
	return err
}
