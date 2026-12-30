package access

import (
	"context"
	"database/sql"
	"strconv"
)

const maxDuplicates = 20

// Load the group from the same snapshot as the current incident. Only
// summaries are returned. Evidence needs a separate owner detail request.
func (s *Server) duplicateContext(ctx context.Context, tx *sql.Tx, c incident) ([]incident, []incident, error) {
	group, suggestions := []incident{}, []incident{}
	if c.DuplicateOf != 0 || c.DuplicateCount > 0 {
		root := c.ID
		if c.DuplicateOf != 0 {
			root = c.DuplicateOf
		}
		var err error
		group, err = caseSummaries(ctx, tx, caseSelect+` AND i.id IN (
 SELECT l.duplicate_id FROM incident_links l WHERE l.workspace_id=? AND l.location_id=? AND l.primary_id=?)
 AND i.id<>? ORDER BY i.id DESC LIMIT ?`, s.workspace, s.location, s.workspace, s.location, root, c.ID, maxDuplicates)
		if err != nil {
			return nil, nil, err
		}
		if c.DuplicateOf != 0 {
			var primary incident
			if err = primary.read(tx.QueryRowContext(ctx, caseSelect+" AND i.id=?", s.workspace, s.location, root)); err != nil {
				return nil, nil, err
			}
			group = append([]incident{primary}, group...)
		}
	}
	if c.DuplicateOf == 0 && c.DuplicateCount < maxDuplicates {
		// Bound the search to recent buckets even when most are already linked.
		recent, err := caseSummaries(ctx, tx, caseSelect+` AND i.rule_code=? AND i.rule_version=? AND i.source_id=?
 AND i.id<>? ORDER BY i.bucket_at DESC LIMIT 24`, s.workspace, s.location, c.Rule, c.RuleVersion, c.Source, c.ID)
		if err != nil {
			return nil, nil, err
		}
		for _, v := range recent {
			if v.DuplicateOf != 0 || v.DuplicateCount >= maxDuplicates || (v.DuplicateCount > 0 && c.DuplicateCount > 0) {
				continue
			}
			suggestions = append(suggestions, v)
			if len(suggestions) == 4 {
				break
			}
		}
	}
	return group, suggestions, nil
}

func caseSummaries(ctx context.Context, tx *sql.Tx, query string, args ...any) ([]incident, error) {
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []incident{}
	for rows.Next() {
		var v incident
		if err = v.read(rows); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

type linkAction struct {
	reciprocal, reason string
	primary            bool
}

var linkActions = map[string]linkAction{
	"add_duplicate":    {"mark_duplicate", "duplicate", true},
	"mark_duplicate":   {"add_duplicate", "duplicate", false},
	"remove_duplicate": {"unmark_duplicate", "distinct", true},
	"unmark_duplicate": {"remove_duplicate", "distinct", false},
}

// Lock both cases in ID order before the first consistent read of membership.
// Every link mutation shares these locks, including a concurrent change to
// a different member of the same group.
func (s *Server) changeLink(ctx context.Context, tx *sql.Tx, actor string, in decision, link linkAction) (any, error) {
	current, other := incident{ID: in.ID}, incident{ID: in.Related}
	first, second := &current, &other
	if first.ID > second.ID {
		first, second = second, first
	}
	for _, c := range []*incident{first, second} {
		err := tx.QueryRowContext(ctx, `SELECT version,source_id,hits,state FROM incidents
 WHERE workspace_id=? AND location_id=? AND id=? FOR UPDATE`, s.workspace, s.location, c.ID).Scan(&c.Version, &c.Source, &c.Hits, &c.State)
		if err != nil {
			return nil, err
		}
	}
	if current.Version != in.Version || other.Version != in.RelatedVersion {
		return nil, conflict
	}
	root, member := current.ID, other.ID
	if !link.primary {
		root, member = member, root
	}
	if link.reason == "duplicate" {
		var alreadyLinked, hasMembers bool
		var members int
		err := tx.QueryRowContext(ctx, `SELECT
 EXISTS(SELECT 1 FROM incident_links WHERE workspace_id=? AND location_id=? AND duplicate_id IN (?,?)),
 EXISTS(SELECT 1 FROM incident_links WHERE workspace_id=? AND location_id=? AND primary_id=?),
 (SELECT COUNT(*) FROM incident_links WHERE workspace_id=? AND location_id=? AND primary_id=?)`,
			s.workspace, s.location, root, member, s.workspace, s.location, member, s.workspace, s.location, root).Scan(&alreadyLinked, &hasMembers, &members)
		if err != nil {
			return nil, err
		}
		if alreadyLinked || hasMembers || members >= maxDuplicates {
			return nil, conflict
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO incident_links(workspace_id,location_id,primary_id,duplicate_id,linked_at)
 VALUES(?,?,?,?,UTC_TIMESTAMP(6))`, s.workspace, s.location, root, member)
		if err != nil {
			return nil, err
		}
	} else {
		result, err := tx.ExecContext(ctx, `DELETE FROM incident_links
 WHERE workspace_id=? AND location_id=? AND primary_id=? AND duplicate_id=?`, s.workspace, s.location, root, member)
		if err != nil {
			return nil, err
		}
		n, err := result.RowsAffected()
		if err != nil {
			return nil, err
		}
		if n != 1 {
			return nil, conflict
		}
	}
	// Preserve state, assignments, evidence, delivery and escalation timers.
	// Each step records the opposite version the owner actually reviewed.
	record := func(c, peer incident, action string) error {
		_, err := tx.ExecContext(ctx, `UPDATE incidents SET version=version+1
 WHERE workspace_id=? AND location_id=? AND id=?`, s.workspace, s.location, c.ID)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO incident_steps(workspace_id,location_id,incident_id,version,changed_at,action,reason,hits,actor_name,related_id,related_version)
 VALUES(?,?,?,?,UTC_TIMESTAMP(6),?,?,?,?,?,?)`, s.workspace, s.location, c.ID, c.Version+1, action, in.Reason, c.Hits, actor, peer.ID, peer.Version)
		if err != nil {
			return err
		}
		return s.audit(ctx, tx, "incident."+action, c.Source)
	}
	if err := record(current, other, in.Action); err != nil {
		return nil, err
	}
	if err := record(other, current, link.reciprocal); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return map[string]any{"id": strconv.FormatUint(current.ID, 10), "version": strconv.FormatUint(current.Version+1, 10), "state": current.State}, nil
}
