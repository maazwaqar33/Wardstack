package main

import (
	"context"
	"database/sql"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

// Recovery operators can locate the affected incidents without starting the
// console or the notification worker. A page never splits a case's routes.
type deliveryPage struct {
	scope
	AsOf  time.Time      `json:"as_of"`
	Items []deliveryCase `json:"items"`
	Next  uint64         `json:"next,string,omitempty"`
}

type deliveryCase struct {
	ID        uint64           `json:"incident,string"`
	State     string           `json:"state"`
	Routes    []reviewRoute    `json:"routes"`
	Uncertain []attemptSummary `json:"uncertain_attempts,omitempty"`
}

type reviewRoute struct {
	routeStatus
	Channel   string     `json:"channel"`
	Recipient *int       `json:"recipient,omitempty"`
	Updated   *time.Time `json:"updated_at,omitempty"`
	Next      *time.Time `json:"next_at,omitempty"`
	Deadline  *time.Time `json:"due_at,omitempty"`
	Stopped   *time.Time `json:"stopped_at,omitempty"`
}

type attemptSummary struct {
	Recipient int       `json:"recipient"`
	Kind      string    `json:"route_kind"`
	Outcome   string    `json:"outcome"`
	Count     int64     `json:"count"`
	First     time.Time `json:"first_started_at"`
	Last      time.Time `json:"last_started_at"`
}

const caseLimit = 50

func reviewDeliveries(ctx context.Context, s scope, after uint64) (deliveryPage, error) {
	page := deliveryPage{scope: s, Items: make([]deliveryCase, 0, caseLimit)}
	db, err := store.Open(ctx, "wardstack_restore")
	if err != nil {
		return page, err
	}
	defer db.Close()
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return page, err
	}
	defer tx.Rollback()
	if err = tx.QueryRowContext(ctx, "SELECT UTC_TIMESTAMP(6)").Scan(&page.AsOf); err != nil {
		return page, err
	}
	if err = page.loadCases(ctx, tx, after); err != nil {
		return page, err
	}
	if len(page.Items) > 0 {
		cases := make(map[uint64]*deliveryCase, len(page.Items))
		for i := range page.Items {
			cases[page.Items[i].ID] = &page.Items[i]
		}
		// The ID range was selected under the same snapshot and scope.
		bounds := []any{s.Workspace, s.Location, page.Items[0].ID, page.Items[len(page.Items)-1].ID}
		for _, src := range reviewSources {
			if err = page.loadRoutes(ctx, tx, src, cases, bounds); err != nil {
				return page, err
			}
		}
		if err = loadAttempts(ctx, tx, cases, bounds); err != nil {
			return page, err
		}
	}
	return page, tx.Commit()
}

func (p *deliveryPage) loadCases(ctx context.Context, tx *sql.Tx, after uint64) error {
	rows, err := tx.QueryContext(ctx, `SELECT id,state FROM incidents
 WHERE workspace_id=? AND location_id=? AND id>? ORDER BY id LIMIT ?`, p.Workspace, p.Location, after, caseLimit+1)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		if len(p.Items) == caseLimit {
			p.Next = p.Items[caseLimit-1].ID
			break
		}
		var c deliveryCase
		if err = rows.Scan(&c.ID, &c.State); err != nil {
			return err
		}
		p.Items = append(p.Items, c)
	}
	return rows.Err()
}

func (p *deliveryPage) loadRoutes(ctx context.Context, tx *sql.Tx, src routeSource, cases map[uint64]*deliveryCase, bounds []any) error {
	query := "SELECT i.id," + src.statusFields() + "," + src.recipient + " AS recipient_no," +
		src.updated + "," + src.next + "," + src.deadline + "," + src.stopped + src.from +
		` AND i.workspace_id=? AND i.location_id=? AND i.id BETWEEN ? AND ? ORDER BY i.id,recipient_no`
	rows, err := tx.QueryContext(ctx, query, append([]any{p.AsOf}, bounds...)...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id uint64
		var reached bool
		route := reviewRoute{Channel: src.name}
		if err = rows.Scan(&id, &route.State, &route.Failure, &route.Active, &reached,
			&route.Recipient, &route.Updated, &route.Next, &route.Deadline, &route.Stopped); err != nil {
			return err
		}
		c := cases[id]
		if c == nil {
			return failed
		}
		route.classify(reached)
		c.Routes = append(c.Routes, route)
	}
	return rows.Err()
}

func loadAttempts(ctx context.Context, tx *sql.Tx, cases map[uint64]*deliveryCase, bounds []any) error {
	rows, err := tx.QueryContext(ctx, `SELECT incident_id,recipient,route_kind,outcome,COUNT(*),MIN(started_at),MAX(started_at)`+uncertainHistory+
		` AND workspace_id=? AND location_id=? AND incident_id BETWEEN ? AND ?
 GROUP BY incident_id,recipient,route_kind,outcome ORDER BY incident_id,recipient,route_kind,outcome`, bounds...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id uint64
		var a attemptSummary
		if err = rows.Scan(&id, &a.Recipient, &a.Kind, &a.Outcome, &a.Count, &a.First, &a.Last); err != nil {
			return err
		}
		c := cases[id]
		if c == nil {
			return failed
		}
		c.Uncertain = append(c.Uncertain, a)
	}
	return rows.Err()
}
