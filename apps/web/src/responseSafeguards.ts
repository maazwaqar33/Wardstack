export const statusLabels = {
  preview: "Dry run",
  protected: "Protected",
  unavailable: "Unavailable",
  inactive: "Inactive",
};

export const boundaryLabels = {
  protected: "Protected",
  unknown: "Unknown",
  out_of_scope: "Outside scope",
};

export const evidenceLabels = {
  current: "Current at review",
  missing: "Missing",
  partial: "Incomplete",
  unconfirmed: "Unconfirmed",
  unattributed: "Account unknown",
  unsupported: "Unsupported",
  inactive: "Inactive",
};

type Boundary = keyof typeof boundaryLabels;
export type Safeguards = {
  last_administrator: Boundary;
  emergency_access: Boundary;
  service_dependencies: Boundary;
  evidence: keyof typeof evidenceLabels;
};
export type Plan = {
  status: keyof typeof statusLabels;
  proposal: string;
  reason: string;
  impact: string;
  rollback: string;
  verify: string;
  safeguards: Safeguards;
};
export type OwnerPlan = Plan & {
  policy_version: 2;
  checked_at: string;
  execution_enabled: false;
};

export function canRehearse(plan: Plan) {
  const g = plan.safeguards;
  return (
    plan.status === "preview" &&
    g.evidence === "current" &&
    g.last_administrator === "out_of_scope" &&
    g.emergency_access === "out_of_scope" &&
    g.service_dependencies === "out_of_scope"
  );
}

type Context = {
  incident: {
    id: string;
    version: string;
    priority: number;
    last_at: string;
    state: string;
    hits: number;
    source?: string;
    rule: string;
    rule_version: number;
  };
  evidence: {
    kind: string;
    at: string;
    event_id?: string;
    pending?: number;
    revision?: string;
    last_seen?: string;
    closed_at?: string;
    resolution?: string;
  }[];
  evidence_partial: boolean;
  response_preview?: OwnerPlan;
};

// Only fields that describe the selected case, policy and retained evidence
// bind a rehearsal. checked_at changes on every read. Keep decimal IDs and
// original timestamps intact, including any sub-millisecond precision.
export function rehearsalVersion(data: Context): string | null {
  const { incident: c, response_preview: p } = data;
  if (!p || !validOwnerPlan(data) || !canRehearse(p)) return null;
  const g = p.safeguards;
  return JSON.stringify([
    c.id,
    c.version,
    c.state,
    c.source,
    c.rule,
    c.rule_version,
    c.priority,
    c.hits,
    c.last_at,
    p.policy_version,
    p.execution_enabled,
    p.status,
    p.proposal,
    p.reason,
    p.impact,
    p.rollback,
    p.verify,
    g.last_administrator,
    g.emergency_access,
    g.service_dependencies,
    g.evidence,
    data.evidence.map((e) => [
      e.event_id,
      e.kind,
      e.at,
      e.revision,
      e.pending,
      e.last_seen,
      e.closed_at,
      e.resolution,
    ]),
  ]);
}

// Validate the owner response independently of fictional sample plans. A
// mismatched build can still show the case without enabling an exercise.
export function validOwnerPlan(data: Context) {
  const { incident: c, evidence, response_preview: p } = data;
  const g = p?.safeguards;
  const partial = evidence.length < c.hits;
  if (
    !p ||
    !g ||
    typeof c.id !== "string" ||
    !/^[1-9][0-9]*$/.test(c.id) ||
    typeof c.version !== "string" ||
    !/^[1-9][0-9]*$/.test(c.version) ||
    typeof c.last_at !== "string" ||
    !Number.isFinite(Date.parse(c.last_at)) ||
    (c.priority !== 1 && c.priority !== 2) ||
    p.policy_version !== 2 ||
    p.execution_enabled !== false ||
    typeof p.checked_at !== "string" ||
    !Number.isFinite(Date.parse(p.checked_at)) ||
    ![p.proposal, p.reason, p.verify, p.impact, p.rollback].every(
      (v) => typeof v === "string" && v.trim().length > 0,
    ) ||
    typeof p.status !== "string" ||
    !Object.hasOwn(statusLabels, p.status) ||
    typeof g.evidence !== "string" ||
    !Object.hasOwn(evidenceLabels, g.evidence) ||
    !Number.isSafeInteger(c.hits) ||
    c.hits < 1 ||
    evidence.length > 25 ||
    data.evidence_partial !== partial
  )
    return false;

  const supported = c.rule_version === 1;
  const active = c.state === "open" || c.state === "investigating";
  const denial = c.rule === "access_denials";
  const agent =
    supported &&
    typeof c.source === "string" &&
    /^[1-9][0-9]*$/.test(c.source) &&
    (c.rule === "queue_backlog" || c.rule === "signal_gap");
  const identity = denial ? "protected" : agent ? "out_of_scope" : "unknown";
  if (
    g.last_administrator !== identity ||
    g.emergency_access !== identity ||
    g.service_dependencies !== (agent ? "out_of_scope" : "unknown")
  )
    return false;

  const coverage = !evidence.length
    ? "missing"
    : evidence.length !== c.hits
      ? "partial"
      : undefined;
  if (coverage && g.evidence !== coverage) return false;
  if (!active)
    return p.status === "inactive" && g.evidence === (coverage ?? "inactive");
  if (!supported)
    return (
      p.status === "unavailable" && g.evidence === (coverage ?? "unsupported")
    );
  if (denial)
    return (
      p.status === "protected" && g.evidence === (coverage ?? "unattributed")
    );
  if (coverage) return p.status === "unavailable";
  if (p.status === "unavailable")
    return g.evidence === "unconfirmed" || g.evidence === "unsupported";
  const latest = evidence[0];
  if (!agent || !latest || latest.kind !== c.rule) return false;
  if (c.rule === "signal_gap" && latest.closed_at !== undefined)
    return p.status === "inactive" && g.evidence === "inactive";
  if (!canRehearse(p)) return false;
  return evidence.every((v) => {
    if (
      !v ||
      v.kind !== c.rule ||
      typeof v.event_id !== "string" ||
      !v.event_id ||
      !Number.isFinite(Date.parse(v.at))
    )
      return false;
    if (c.rule === "signal_gap")
      return (
        evidence.length === 1 &&
        !!v.last_seen &&
        Number.isFinite(Date.parse(v.last_seen))
      );
    return (
      typeof v.revision === "string" &&
      /^[1-9][0-9]*$/.test(v.revision) &&
      typeof v.pending === "number" &&
      Number.isInteger(v.pending) &&
      v.pending >= 60
    );
  });
}
