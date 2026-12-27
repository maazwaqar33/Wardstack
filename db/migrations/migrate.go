// Package migrations applies the embedded, ordered InnoDB schema with a dedicated connection.
package migrations

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"time"
)

//go:embed *.sql
var schema embed.FS

const journal = "CREATE TABLE IF NOT EXISTS wardstack_schema (version VARCHAR(128) PRIMARY KEY, digest BINARY(32) NOT NULL, applied_at DATETIME(6) NULL) ENGINE=InnoDB"

// Apply is a separate administrative operation. MySQL DDL commits implicitly.
// Record intent first so an interrupted operation requires inspection before retry.
func Apply(ctx context.Context, db *sql.DB) error {
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	var locked int
	if err = conn.QueryRowContext(ctx, "SELECT GET_LOCK('wardstack.migrate', 5)").Scan(&locked); err != nil {
		return err
	}
	if locked != 1 {
		return errors.New("migration lock unavailable")
	}
	defer func() {
		release, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		conn.ExecContext(release, "SELECT RELEASE_LOCK('wardstack.migrate')")
	}()
	if _, err = conn.ExecContext(ctx, journal); err != nil {
		return err
	}
	names, err := fs.Glob(schema, "*.sql")
	if err != nil {
		return err
	}
	rows, err := conn.QueryContext(ctx, "SELECT version, digest, applied_at IS NOT NULL FROM wardstack_schema ORDER BY version")
	if err != nil {
		return err
	}
	defer rows.Close()
	done := 0
	for rows.Next() {
		var version string
		var digest []byte
		var applied bool
		if err = rows.Scan(&version, &digest, &applied); err != nil {
			return err
		}
		if done >= len(names) || names[done] != version || !applied {
			return errors.New("incomplete or incompatible migration history")
		}
		contents, err := schema.ReadFile(version)
		if err != nil {
			return err
		}
		expected := sha256.Sum256(contents)
		if string(expected[:]) != string(digest) {
			return fmt.Errorf("migration changed: %s", version)
		}
		done++
	}
	if err = rows.Err(); err != nil {
		return err
	}
	for _, name := range names[done:] {
		contents, err := schema.ReadFile(name)
		if err != nil {
			return err
		}
		hash := sha256.Sum256(contents)
		if _, err = conn.ExecContext(ctx, "INSERT INTO wardstack_schema (version,digest) VALUES (?,?)", name, hash[:]); err != nil {
			return err
		}
		if _, err = conn.ExecContext(ctx, string(contents)); err != nil {
			return fmt.Errorf("apply %s: %w", name, err)
		}
		if _, err = conn.ExecContext(ctx, "UPDATE wardstack_schema SET applied_at=UTC_TIMESTAMP(6) WHERE version=?", name); err != nil {
			return err
		}
	}
	return nil
}
