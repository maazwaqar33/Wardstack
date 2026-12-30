package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"
)

type window struct {
	scope
	Kind string    `json:"kind"`
	From time.Time `json:"from"`
	To   time.Time `json:"to"`
}

func parseWindow(s scope, kind, from, to string) (window, error) {
	start, a := time.Parse(time.RFC3339Nano, from)
	end, b := time.Parse(time.RFC3339Nano, to)
	if a != nil || b != nil || (kind != "events" && kind != "audit") || !start.Before(end) || end.Sub(start) > 7*24*time.Hour ||
		start.UTC().Year() < 1000 || end.UTC().Year() > 9999 || start.Nanosecond()%1000 != 0 || end.Nanosecond()%1000 != 0 {
		return window{}, invalid
	}
	return window{s, kind, start.UTC(), end.UTC()}, nil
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
 WHERE workspace_id=? AND location_id=? AND received_at>=? AND received_at<?
 ORDER BY received_at,source_id,event_id LIMIT 100001`
	if w.Kind == "audit" {
		query = `SELECT source_id,occurred_at,operation FROM access_audit
 WHERE workspace_id=? AND location_id=? AND occurred_at>=? AND occurred_at<?
 ORDER BY occurred_at,id LIMIT 100001`
	}
	rows, err := tx.QueryContext(ctx, query, w.Workspace, w.Location, w.From, w.To)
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
			switch row.Operation {
			case "authentication.started", "access.denied", "enrollment.accepted", "enrollment.denied",
				"login", "logout", "recover", "setup", "installation", "replace", "revoke", "rotate", "enroll",
				"export.audit", "export.events", "retention.hold.on", "retention.hold.off", "retention.delete",
				"review.schedule", "review.pause", "review.confirm", "review.flag", "review.recheck",
				"inventory.reviewed", "inventory.follow_up",
				"accounts.daily", "accounts.weekly", "accounts.monthly30", "accounts.pause",
				"accounts.capture", "accounts.reviewed", "accounts.follow_up",
				"operator.invite.viewer", "operator.invite.reviewer", "operator.revoke",
				"operator.activate", "operator.login", "operator.logout",
				"incident.investigate", "incident.resolve", "incident.dismiss", "incident.reopen":
			default:
				row.Operation = "other"
			}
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
