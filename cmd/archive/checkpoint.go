package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"
)

var auditDifference = errors.New("audit checkpoint differs, preserve the original reference and investigate coverage, retention and late writes")

func validCheckpointDigest(value string) bool {
	if value == "" {
		return true
	}
	raw, err := hex.DecodeString(value)
	return err == nil && len(raw) == sha256.Size && hex.EncodeToString(raw) == value
}

type auditSummary struct {
	Window window `json:"window"`
	Rows   int    `json:"rows"`
	SHA256 string `json:"sha256"`
	Result string `json:"result"`
}

// Encode every column in stable order. Keep exact operation and operator
// bytes in the digest input and never return either in the checkpoint.
type auditInput struct {
	ID        uint64
	At        time.Time
	Operation []byte
	Source    *uint64
	Operator  []byte
}

func auditCheckpoint(ctx context.Context, db *sql.DB, w window, expected string) (auditSummary, error) {
	var empty auditSummary
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return empty, err
	}
	defer tx.Rollback()
	var now time.Time
	if err = tx.QueryRowContext(ctx, "SELECT UTC_TIMESTAMP(6)").Scan(&now); err != nil {
		return empty, err
	}
	if now.Before(w.To) {
		return empty, invalid
	}
	rows, err := tx.QueryContext(ctx, `SELECT id, occurred_at, CAST(operation AS BINARY), source_id, CAST(operator_name AS BINARY)
FROM access_audit WHERE workspace_id=? AND location_id=? AND occurred_at>=? AND occurred_at<?
ORDER BY occurred_at,id LIMIT 100001`, w.Workspace, w.Location, w.From, w.To)
	if err != nil {
		return empty, err
	}
	defer rows.Close()
	h := sha256.New()
	enc := json.NewEncoder(h)
	if err = enc.Encode("wardstack-audit-v1"); err != nil {
		return empty, err
	}
	if err = enc.Encode(w); err != nil {
		return empty, err
	}
	count := 0
	for rows.Next() {
		if count >= 100000 {
			return empty, tooLarge
		}
		var row auditInput
		if err = rows.Scan(&row.ID, &row.At, &row.Operation, &row.Source, &row.Operator); err != nil {
			return empty, err
		}
		row.At = row.At.UTC()
		if err = enc.Encode(row); err != nil {
			return empty, err
		}
		count++
	}
	if err = rows.Err(); err != nil {
		return empty, err
	}
	if err = rows.Close(); err != nil {
		return empty, err
	}
	if err = enc.Encode(count); err != nil {
		return empty, err
	}
	digest := hex.EncodeToString(h.Sum(nil))
	op := "audit.checkpoint"
	if expected != "" {
		op = "audit.matched"
		if expected != digest {
			op = "audit.changed"
		}
	}
	// The audit entry is outside the closed interval, so a comparison cannot
	// invalidate its own reference. Commit even when a difference is found.
	if err = audit(ctx, tx, w.scope, op); err != nil {
		return empty, err
	}
	if err = tx.Commit(); err != nil {
		return empty, err
	}
	if op == "audit.changed" {
		return empty, auditDifference
	}
	return auditSummary{w, count, digest, op}, nil
}
