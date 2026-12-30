package access

import (
	"bytes"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
)

const bulkLimit = 10

type bulkItem struct {
	ID      uint64 `json:"id,string"`
	Version uint64 `json:"version,string"`
	Status  string `json:"status"`
	Next    string `json:"next,omitempty"`
}

type bulkPlan struct {
	Action  string     `json:"action"`
	Reason  string     `json:"reason"`
	Expires time.Time  `json:"expires"`
	Items   []bulkItem `json:"items"`
}

func (s *Server) bulkDecisions(r *http.Request) (any, error) {
	session := s.sessionDigest(cookie(r, sessionCookie))
	if _, err := s.watermark(r.Context(), session); err != nil {
		return nil, err
	}
	binding := append(append(s.binding(), "/incidents/bulk/v1/"...), session...)
	if r.URL.Path == "/v1/incidents/preview" {
		return s.previewDecisions(r, binding)
	}
	return s.applyDecisions(r, binding)
}

// A page shares one decision and reason. Reuse the strict single-case
// parser, including duplicate-field rejection. Assignment stays individual.
func (s *Server) previewDecisions(r *http.Request, binding []byte) (any, error) {
	var raw []json.RawMessage
	if decode(r, &raw) != nil || len(raw) == 0 || len(raw) > bulkLimit {
		return nil, badCase
	}
	var plan bulkPlan
	args := []any{s.workspace, s.location}
	positions := make(map[uint64]int, len(raw))
	for i, body := range raw {
		d, err := parseDecision(bytes.NewReader(body))
		if err != nil {
			return nil, badCase
		}
		if _, seen := positions[d.ID]; seen {
			return nil, badCase
		}
		if i == 0 {
			plan.Action, plan.Reason = d.Action, d.Reason
			valid := false
			for _, state := range []string{"open", "investigating", "blocked", "resolved", "dismissed"} {
				if nextState(state, d.Action, d.Reason) != "" {
					valid = true
					break
				}
			}
			if !valid {
				return nil, badCase
			}
		} else if d.Action != plan.Action || d.Reason != plan.Reason {
			return nil, badCase
		}
		args = append(args, d.ID)
		positions[d.ID] = i
		plan.Items = append(plan.Items, bulkItem{ID: d.ID, Version: d.Version, Status: "unavailable"})
	}

	// A missing row and a row outside the owner's scope look identical.
	marks := strings.TrimSuffix(strings.Repeat("?,", len(raw)), ",")
	rows, err := s.db.QueryContext(r.Context(), `SELECT id,version,state FROM incidents
 WHERE workspace_id=? AND location_id=? AND id IN (`+marks+")", args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ready := false
	for rows.Next() {
		var id, version uint64
		var state string
		if err := rows.Scan(&id, &version, &state); err != nil {
			return nil, err
		}
		item := &plan.Items[positions[id]]
		switch next := nextState(state, plan.Action, plan.Reason); {
		case version != item.Version:
			item.Status = "changed"
		case next == "":
			item.Status = "ineligible"
		default:
			item.Status, item.Next = "ready", next
			ready = true
		}
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	plan.Expires = time.Now().UTC().Add(2 * time.Minute)
	var token string
	if ready {
		data, err := json.Marshal(plan)
		if err != nil {
			return nil, err
		}
		token = base64.RawURLEncoding.EncodeToString(s.vault.Seal(nil, nil, data, binding))
	}
	return map[string]any{"items": plan.Items, "preview": token, "expires": plan.Expires}, nil
}

// The caller can only return the sealed preview. Ineligible rows remain
// skipped even if they become actionable before confirmation. Replaying an
// old preview cannot repeat a committed change because versions advance.
func (s *Server) applyDecisions(r *http.Request, binding []byte) (any, error) {
	var token string
	if decode(r, &token) != nil || token == "" {
		return nil, badCase
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(token)
	if err != nil || len(raw) < s.vault.Overhead() {
		return nil, badCase
	}
	data, err := s.vault.Open(nil, nil, raw, binding)
	var plan bulkPlan
	if err != nil || json.Unmarshal(data, &plan) != nil || len(plan.Items) == 0 || len(plan.Items) > bulkLimit {
		return nil, badCase
	}
	if !time.Now().Before(plan.Expires) {
		return nil, conflict
	}

	stopped := false
	for i := range plan.Items {
		item := &plan.Items[i]
		if item.Status != "ready" {
			continue
		}
		if stopped || r.Context().Err() != nil || !time.Now().Before(plan.Expires) {
			item.Status = "not_attempted"
			continue
		}
		_, err := s.saveDecision(r, decision{ID: item.ID, Version: item.Version, Action: plan.Action, Reason: plan.Reason})
		switch {
		case err == nil:
			item.Status = "applied"
		case errors.Is(err, conflict):
			item.Status = "changed"
		case errors.Is(err, sql.ErrNoRows):
			item.Status = "unavailable"
		case errors.Is(err, denied):
			item.Status = "not_attempted"
			stopped = true
		default:
			// A commit error can mean its reply was lost. Never retry here.
			item.Status = "unknown"
			stopped = true
		}
	}
	return map[string]any{"items": plan.Items}, nil
}
