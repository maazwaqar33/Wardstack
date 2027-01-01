package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"filippo.io/age"
	"github.com/maazwaqar33/Wardstack/internal/secure"
	"github.com/maazwaqar33/Wardstack/internal/store"
)

var invalidArchive = errors.New("invalid archive, key, format or trusted digest")
var unavailable = errors.New("require a new file in a private absolute directory and valid archive keys")
var tooLarge = errors.New("archive exceeds the supported size or row limit")

const maxBytes = 512 << 20

type receipt struct {
	Evidence     *evidenceRecord  `json:"evidence,omitempty"`
	SHA256       string           `json:"sha256"`
	Counts       map[string]int64 `json:"rows"`
	Expired      map[string]int64 `json:"expired,omitempty"`
	Verification string           `json:"verification,omitempty"`
	Recovery     *recoveryReport  `json:"recovery,omitempty"`
	Timing       *archiveTiming   `json:"timing,omitempty"`
}

func privateDir(path string) bool {
	if !filepath.IsAbs(path) || filepath.Clean(path) != path {
		return false
	}
	st, err := os.Lstat(filepath.Dir(path))
	return err == nil && st.IsDir() && st.Mode().Perm() == 0700
}

func readIdentity() (*age.HybridIdentity, error) {
	data, err := secure.ReadSecret(os.Getenv("WARDSTACK_ARCHIVE_IDENTITY"))
	if err != nil {
		return nil, unavailable
	}
	defer clear(data)
	key, err := age.ParseHybridIdentity(strings.TrimSpace(string(data)))
	if err != nil {
		return nil, unavailable
	}
	return key, nil
}

// Only the public recipient goes to stdout. A separate machine can create
// archives using that recipient without possessing the recovery identity.
func identity(create bool) error {
	var key *age.HybridIdentity
	var err error
	if create {
		path := os.Getenv("WARDSTACK_ARCHIVE_IDENTITY")
		if !privateDir(path) {
			return unavailable
		}
		key, err = age.GenerateHybridIdentity()
		if err != nil {
			return err
		}
		f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if err != nil {
			return unavailable
		}
		_, err = fmt.Fprintln(f, key.String())
		if err = errors.Join(err, f.Sync(), f.Close()); err != nil {
			return err
		}
	} else {
		key, err = readIdentity()
		if err != nil {
			return err
		}
	}
	_, err = fmt.Println(key.Recipient().String())
	return err
}

type bounded struct {
	dst  io.Writer
	left int
}

func (b *bounded) Write(p []byte) (int, error) {
	if len(p) > b.left {
		return 0, tooLarge
	}
	b.left -= len(p)
	return b.dst.Write(p)
}

// Only ciphertext touches disk. Link publishes without replacing a previous
// archive. An audit commit is mandatory before the final name becomes visible.
func publish(ctx context.Context, db *sql.DB, path string, w window) (receipt, error) {
	var result receipt
	if !privateDir(path) || filepath.Ext(path) != ".age" {
		return result, unavailable
	}
	if _, err := os.Lstat(path); !os.IsNotExist(err) {
		return result, unavailable
	}
	raw, err := secure.ReadSecret(os.Getenv("WARDSTACK_ARCHIVE_RECIPIENT"))
	if err != nil {
		return result, unavailable
	}
	recipient, err := age.ParseHybridRecipient(strings.TrimSpace(string(raw)))
	if err != nil {
		return result, unavailable
	}
	dir := filepath.Dir(path)
	file, err := os.CreateTemp(dir, ".pending.age.*")
	if err != nil {
		return result, unavailable
	}
	defer os.Remove(file.Name())
	defer file.Close()
	hash := sha256.New()
	encrypted, err := age.Encrypt(&bounded{io.MultiWriter(file, hash), maxBytes}, recipient)
	if err != nil {
		return result, err
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	enc := json.NewEncoder(encrypted)
	op := "backup"
	if w.Kind == "" {
		result.Counts, err = snapshot(ctx, tx, enc)
	} else {
		op = "export." + w.Kind
		if w.Evidence != nil {
			op = "preserve." + w.Kind
		}
		result.Counts, err = exportRows(ctx, tx, enc, w)
	}
	if err != nil {
		return result, err
	}
	if w.Evidence != nil {
		var insertion sql.Result
		insertion, err = tx.ExecContext(ctx, `INSERT INTO access_audit(occurred_at,operation,workspace_id,location_id,source_id)
 VALUES(UTC_TIMESTAMP(6),?,?,?,?)`, op, w.Workspace, w.Location, w.Evidence.Source)
		if err != nil {
			return result, err
		}
		id, e := insertion.LastInsertId()
		if e != nil || id <= 0 {
			return result, failed
		}
		result.Evidence = &evidenceRecord{Window: w, Audit: uint64(id)}
		if err = enc.Encode(result.Evidence); err != nil {
			return result, err
		}
	}
	if err = encrypted.Close(); err != nil {
		return result, err
	}
	if err = errors.Join(file.Sync(), file.Close()); err != nil {
		return result, err
	}
	if w.Evidence == nil {
		err = audit(ctx, tx, w.scope, op)
	}
	if err != nil {
		return result, err
	}
	if err = tx.Commit(); err != nil {
		return result, err
	}
	if err = os.Link(file.Name(), path); err != nil {
		return result, unavailable
	}
	directory, err := os.Open(dir)
	if err != nil {
		return result, err
	}
	if err = errors.Join(directory.Sync(), directory.Close()); err != nil {
		return result, err
	}
	result.SHA256 = hex.EncodeToString(hash.Sum(nil))
	return result, nil
}

func readBackup(ctx context.Context, path string, expected receipt, restore bool, started time.Time) (receipt, error) {
	var result receipt
	if !privateDir(path) || filepath.Ext(path) != ".age" || len(expected.SHA256) != 64 {
		return result, invalid
	}
	st, err := os.Lstat(path)
	if err != nil || !st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0 || st.Size() > maxBytes {
		return result, invalidArchive
	}
	file, err := os.Open(path)
	if err != nil {
		return result, invalidArchive
	}
	defer file.Close()
	// Match the independently retained receipt before parsing any records.
	hash := sha256.New()
	if _, err = io.Copy(hash, io.LimitReader(file, maxBytes+1)); err != nil || hex.EncodeToString(hash.Sum(nil)) != expected.SHA256 {
		return result, invalidArchive
	}
	if _, err = file.Seek(0, io.SeekStart); err != nil {
		return result, err
	}
	key, err := readIdentity()
	if err != nil {
		return result, err
	}
	hash.Reset()
	plain, err := age.Decrypt(io.TeeReader(io.LimitReader(file, maxBytes+1), hash), key)
	if err != nil {
		return result, invalidArchive
	}
	if expected.Evidence != nil {
		if restore || verifyEvidence(ctx, plain, expected) != nil || hex.EncodeToString(hash.Sum(nil)) != expected.SHA256 {
			return result, invalidArchive
		}
		expected.Verification = "evidence"
		return expected, nil
	}
	var tx *sql.Tx
	if restore {
		db, e := store.Open(ctx, "wardstack_restore")
		if e != nil {
			return result, e
		}
		defer db.Close()
		tx, e = db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelSerializable})
		if e != nil {
			return result, e
		}
		defer tx.Rollback()
		if err = emptyTarget(ctx, tx); err != nil {
			return result, err
		}
	}
	snapshot, err := consume(ctx, plain, tx)
	if err != nil {
		return result, err
	}
	result.SHA256 = hex.EncodeToString(hash.Sum(nil))
	if result.SHA256 != expected.SHA256 {
		return result, invalidArchive
	}
	result.Counts = snapshot.counts
	result.Verification = "digest"
	if expected.Counts != nil {
		if err = compareRows("archive", expected.Counts, result.Counts); err != nil {
			return result, err
		}
		result.Verification = "receipt"
	}
	if tx != nil {
		if err = reconcile(ctx, tx, &result); err != nil {
			return result, err
		}
		if err = tx.Commit(); err != nil {
			return result, err
		}
	}
	result.Timing = measureTiming(started, time.Now(), snapshot.created, result.Recovery)
	return result, nil
}
