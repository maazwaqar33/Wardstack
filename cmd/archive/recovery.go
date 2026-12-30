package main

import (
	"context"
	"database/sql"
	"maps"
	"strings"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

// The original rows and direct expiries stay in the top-level receipt.
// Recovery.Rows records the final counts observed inside the transaction.
type recoveryReport struct {
	clockSkew  bool
	AsOf       time.Time        `json:"expiry_as_of"`
	Cascaded   map[string]int64 `json:"cascaded"`
	AuditAdded int64            `json:"audit_added"`
	Rows       map[string]int64 `json:"rows"`
	Delivery   *deliveryReview  `json:"delivery"`
}

type selection struct {
	table, from string
	args        []any
}

// Run each count pass in one round trip. Table names and predicates always
// come from the local schema, never from the supplied receipt or archive.
func countRows(ctx context.Context, tx *sql.Tx, queries []selection) (map[string]int64, error) {
	fields := make([]string, len(queries))
	var args []any
	values := make([]int64, len(queries))
	dest := make([]any, len(queries))
	for i, q := range queries {
		fields[i] = "(SELECT COUNT(*)" + q.from + ")"
		args = append(args, q.args...)
		dest[i] = &values[i]
	}
	if err := tx.QueryRowContext(ctx, "SELECT "+strings.Join(fields, ","), args...).Scan(dest...); err != nil {
		return nil, err
	}
	result := make(map[string]int64, len(queries))
	for i, q := range queries {
		result[q.table] = values[i]
	}
	return result, nil
}

func expirySelection(r store.RetentionRule, now time.Time) selection {
	// Use captured periods for every location and keep stored decision
	// expiries absolute. The preview and delete use the same cutoff instant.
	cutoff := "CAST(? AS DATETIME(6))"
	args := []any{now}
	if r.Clock != "expires_at" {
		cutoff = "DATE_SUB(" + cutoff + ",INTERVAL COALESCE(p." + r.Table + "_days,?) DAY)"
		args = append(args, r.DefaultDays)
	}
	return selection{r.Table, " FROM " + r.Table + ` d LEFT JOIN retention_state p
 ON p.workspace_id=d.workspace_id AND p.location_id=d.location_id
 WHERE d.workspace_id>0 AND d.location_id>0 AND COALESCE(p.held,0)=0 AND d.` + r.Clock + "<" + cutoff, args}
}

// MySQL excludes cascades from RowsAffected. Count each dependent row once
// before expiry, even when both endpoints of a duplicate link are due.
func incidentDependents(parent selection) []selection {
	matches := func(column string) string {
		return "EXISTS(SELECT 1" + parent.from + ` AND d.workspace_id=c.workspace_id
 AND d.location_id=c.location_id AND d.id=c.` + column + ")"
	}
	var children []selection
	for _, table := range []string{"incident_steps", "notification_recipients", "notification_attempts", "notification_escalations", "notification_webhooks"} {
		children = append(children, selection{table, " FROM " + table + " c WHERE " + matches("incident_id"), parent.args})
	}
	return append(children, selection{"incident_links", " FROM incident_links c WHERE " + matches("primary_id") + " OR " + matches("duplicate_id"), append(parent.args, parent.args...)})
}

func reconcile(ctx context.Context, tx *sql.Tx, result *receipt) error {
	var all []selection
	for _, s := range sections {
		all = append(all, selection{table: s.table, from: " FROM " + s.table})
	}
	imported, err := countRows(ctx, tx, all)
	if err != nil {
		return err
	}
	if err = compareRows("import", result.Counts, imported); err != nil {
		return err
	}
	if err = checkRelationships(ctx, tx); err != nil {
		return err
	}
	recovery := &recoveryReport{AuditAdded: 1}
	beforeClock := time.Now()
	if err = tx.QueryRowContext(ctx, "SELECT UTC_TIMESTAMP(6)").Scan(&recovery.AsOf); err != nil {
		return err
	}
	// Bound the database clock comparison by the request and response times.
	recovery.clockSkew = outsideClockWindow(recovery.AsOf, beforeClock, time.Now())
	var direct, children []selection
	for _, r := range store.RetentionRules() {
		q := expirySelection(r, recovery.AsOf)
		direct = append(direct, q)
		if r.Table == "incidents" {
			children = incidentDependents(q)
		}
	}
	due, err := countRows(ctx, tx, direct)
	if err != nil {
		return err
	}
	if due["incidents"] > 0 {
		recovery.Cascaded, err = countRows(ctx, tx, children)
		if err != nil {
			return err
		}
	} else {
		recovery.Cascaded = make(map[string]int64, len(children))
		for _, child := range children {
			recovery.Cascaded[child.table] = 0
		}
	}

	expected := maps.Clone(imported)
	result.Expired = make(map[string]int64, len(direct))
	for _, q := range direct {
		res, err := tx.ExecContext(ctx, "DELETE d"+q.from, q.args...)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if n != due[q.table] {
			return &reconciliationError{Stage: "expiry", Differences: map[string]countDifference{q.table: {Expected: due[q.table], Actual: n}}}
		}
		result.Expired[q.table] = n
		expected[q.table] -= n
	}
	for table, n := range recovery.Cascaded {
		expected[table] -= n
	}
	if err = audit(ctx, tx, scope{}, "restore"); err != nil {
		return err
	}
	expected["access_audit"] += recovery.AuditAdded
	recovery.Rows, err = countRows(ctx, tx, all)
	if err != nil {
		return err
	}
	if err = compareRows("recovery", expected, recovery.Rows); err != nil {
		return err
	}
	// Read the surviving routes only after expiry and row reconciliation.
	// Use a fresh database timestamp for deadlines reached during import.
	var reviewAt time.Time
	if err = tx.QueryRowContext(ctx, "SELECT UTC_TIMESTAMP(6)").Scan(&reviewAt); err != nil {
		return err
	}
	recovery.Delivery, err = summarizeDeliveries(ctx, tx, reviewAt)
	if err != nil {
		return err
	}
	result.Recovery = recovery
	return nil
}
