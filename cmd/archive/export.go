package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/events"
)

type window struct {
	scope
	Kind     string    `json:"kind"`
	From     time.Time `json:"from"`
	To       time.Time `json:"to"`
	Evidence *custody  `json:"evidence,omitempty"`
}

func parseWindow(s scope, kind, from, to string) (window, error) {
	start, a := time.Parse(time.RFC3339Nano, from)
	end, b := time.Parse(time.RFC3339Nano, to)
	if a != nil || b != nil || (kind != "events" && kind != "audit") || !start.Before(end) || end.Sub(start) > 7*24*time.Hour ||
		start.UTC().Year() < 1000 || end.UTC().Year() > 9999 || start.Nanosecond()%1000 != 0 || end.Nanosecond()%1000 != 0 {
		return window{}, invalid
	}
	return window{scope: s, Kind: kind, From: start.UTC(), To: end.UTC()}, nil
}

// This allowlist is independent of the backup schema. Never export credential
// material, fingerprints, raw event identifiers, hardware or arbitrary text.
type exportRow struct {
	Source    *uint64    `json:"source,omitempty,string"`
	At        time.Time  `json:"at"`
	Observed  *time.Time `json:"observed_at,omitempty"`
	Operation string     `json:"operation,omitempty"`
}

func exportRows(ctx context.Context, tx *sql.Tx, enc *json.Encoder, w window) (map[string]int64, error) {
	const limit = 100000
	query := `SELECT source_id,received_at,observed_at FROM heartbeats
 WHERE workspace_id=? AND location_id=? AND received_at>=? AND received_at<?`
	order := " ORDER BY received_at,source_id,event_id LIMIT 100001"
	if w.Kind == "audit" {
		query = `SELECT source_id,occurred_at,operation FROM access_audit
 WHERE workspace_id=? AND location_id=? AND occurred_at>=? AND occurred_at<?`
		order = " ORDER BY occurred_at,id LIMIT 100001"
	}
	args := []any{w.Workspace, w.Location, w.From, w.To}
	if w.Evidence != nil {
		query += " AND source_id=?"
		args = append(args, w.Evidence.Source)
	}
	rows, err := tx.QueryContext(ctx, query+order, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	if err = enc.Encode(w); err != nil {
		return nil, err
	}
	var count int64
	for rows.Next() {
		if count == limit {
			return nil, tooLarge
		}
		var row exportRow
		if w.Kind == "audit" {
			err = rows.Scan(&row.Source, &row.At, &row.Operation)
			row.Operation = events.AuditOperation(row.Operation)
		} else {
			err = rows.Scan(&row.Source, &row.At, &row.Observed)
		}
		if err != nil {
			return nil, err
		}
		if err = enc.Encode(row); err != nil {
			return nil, err
		}
		count++
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	return map[string]int64{w.Kind: count}, nil
}
