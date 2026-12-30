package events

import (
	"slices"
	"strings"
)

// The SQL code identifies a finite presentation class. The same class
// supplies the wire fields and determines whether a filter matches. Risk
// ranks individual observations for review, independently of case priority.
type label struct{ action, outcome, risk string }

var titles = map[string]string{
	Heartbeat: "heartbeat", GapOpened: "reporting gap", GapClosed: "gap closed",
	Audit: "access activity", Snapshot: "account snapshot", Delivery: "delivery attempt",
}

var labels = map[string]map[string]label{
	Heartbeat: {
		"normal":   {"received", "success", "low"},
		"backlog":  {"received", "success", "medium"},
		"critical": {"received", "success", "high"},
		"unrated":  {"received", "success", "unknown"},
	},
	GapOpened: {"missing": {"missing", "attention", "high"}},
	GapClosed: {
		"reporting": {"reporting", "success", "low"},
		"revoked":   {"revoked", "recorded", "unknown"},
		"rotated":   {"rotated", "recorded", "unknown"},
	},
	Audit: auditLabels,
	Snapshot: {
		"compared":         {"compared", "success", "low"},
		"baseline":         {"baseline", "success", "low"},
		"compared.partial": {"compared", "attention", "medium"},
		"baseline.partial": {"baseline", "attention", "medium"},
		"missing":          {"missing", "attention", "medium"},
		"gap":              {"gap", "attention", "medium"},
		"stale":            {"stale", "attention", "medium"},
		"invalid":          {"invalid", "failure", "medium"},
	},
	Delivery: {
		"accepted":    {"accepted", "success", "low"},
		"retrying":    {"retrying", "pending", "medium"},
		"failed":      {"failed", "failure", "high"},
		"interrupted": {"interrupted", "unknown", "unknown"},
	},
}

func unknownLabel(kind string) label {
	if kind == Audit {
		return label{"other", "unknown", "unknown"}
	}
	return label{"unknown", "unknown", "unknown"}
}

func (q Query) ValidFilters() bool {
	switch q.Risk {
	case "", "high", "medium", "low", "unknown":
	default:
		return false
	}
	switch q.Outcome {
	case "", "success", "failure", "attention", "pending", "recorded", "unknown":
	default:
		return false
	}
	if len(q.Summary) > 48 || (q.Summary != "" && strings.TrimSpace(q.Summary) == "") {
		return false
	}
	for _, r := range q.Summary {
		if r < ' ' || r > '~' {
			return false
		}
	}
	return true
}

var caption = strings.NewReplacer(".", " ", "_", " ")

func (q Query) matches(kind string, l label) bool {
	if q.Risk != "" && q.Risk != l.risk || q.Outcome != "" && q.Outcome != l.outcome {
		return false
	}
	if q.Summary == "" {
		return true
	}
	term := strings.ToLower(strings.TrimSpace(q.Summary))
	return strings.Contains(kind, term) || strings.Contains(l.action, term) ||
		strings.Contains(titles[kind]+" "+caption.Replace(l.action), term)
}

// Resolve literal summary text against fixed labels in memory. Bind only
// internal codes, never a user pattern. Apply the predicate before LIMIT.
// If the fallback matches, exclude known misses instead so unrecognized
// journal entries can only be found under their public "other" label.
func (p projection) filter(q Query) (predicate string, args []any, possible bool) {
	if q.Summary == "" && q.Outcome == "" && q.Risk == "" {
		return "", nil, true
	}
	// These two projections produce only fixed codes by construction.
	closed := p.kind == Heartbeat || p.kind == GapOpened
	exclude := !closed && q.matches(p.kind, unknownLabel(p.kind))
	var keys []string
	for code, l := range labels[p.kind] {
		if q.matches(p.kind, l) != exclude {
			keys = append(keys, code)
		}
	}
	if len(keys) == 0 {
		return "", nil, exclude
	}
	if closed && len(keys) == len(labels[p.kind]) {
		return "", nil, true
	}
	slices.Sort(keys)
	for _, code := range keys {
		args = append(args, code)
	}
	op := " IN "
	if exclude {
		op = " NOT IN "
	}
	return " AND (" + p.code + ")" + op + "(" + strings.TrimSuffix(strings.Repeat("?,", len(keys)), ",") + ")", args, true
}
