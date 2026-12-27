package migrations

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"io/fs"
)

// Fingerprint covers the ordered migration names and their exact contents.
// Supplying a transaction additionally verifies the complete installed journal.
func Fingerprint(ctx context.Context, tx *sql.Tx) (string, error) {
	names, err := fs.Glob(schema, "*.sql")
	if err != nil {
		return "", err
	}
	mismatch := errors.New("unexpected migration history")
	var rows *sql.Rows
	if tx != nil {
		rows, err = tx.QueryContext(ctx, "SELECT version,digest,applied_at IS NOT NULL FROM wardstack_schema ORDER BY version")
		if err != nil {
			return "", err
		}
		defer rows.Close()
	}
	h := sha256.New()
	for _, name := range names {
		data, err := schema.ReadFile(name)
		if err != nil {
			return "", err
		}
		digest := sha256.Sum256(data)
		if rows != nil {
			var version string
			var actual []byte
			var applied bool
			if !rows.Next() || rows.Scan(&version, &actual, &applied) != nil || version != name || string(digest[:]) != string(actual) || !applied {
				return "", mismatch
			}
		}
		h.Write([]byte(name))
		h.Write(digest[:])
	}
	if rows != nil && (rows.Next() || rows.Err() != nil) {
		return "", mismatch
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}
