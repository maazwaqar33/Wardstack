export type View = "due" | "flagged" | "all";
export type Evidence = {
  version: string;
  days: number;
  due_at: string | null;
  captured_at: string | null;
  signal_at: string | null;
};
export type Agent = Evidence & {
  id: string;
  name?: string;
  last_seen: string | null;
  outcome: "flag" | "confirm" | null;
};
export type Action = "schedule" | "pause" | "flag" | "confirm" | "recheck";
export type Choice = { action: Action; reason: string };
export type Change = Evidence & Choice & { changed_at: string };
export type Sample = { agents: Agent[]; history: Record<string, Change[]> };
export const reasons: Record<string, string> = {
  expected: "Access expected",
  unknown_owner: "Owner unknown",
  unexpected: "Access unexpected",
  missing_evidence: "Missing evidence",
};
export function interval(days: number) {
  if (days === -1) return "Monthly";
  if (days === 0) return "Off";
  if (days === 1) return "Daily";
  if (days === 7) return "Weekly";
  return "Every " + days + " days";
}
export function date(value: string | null) {
  return value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "No signal";
}
export function matches(agent: Agent, view: View) {
  return (
    view === "all" ||
    (view === "due"
      ? !!agent.captured_at ||
        (!!agent.due_at && Date.parse(agent.due_at) <= Date.now())
      : agent.outcome === "flag")
  );
}

export function sampleReviews(): Sample {
  const ago = (minutes: number) =>
    new Date(Date.now() - minutes * 60000).toISOString();
  const agents: Agent[] = [
    {
      id: "12",
      name: "db-replica-02",
      days: 7,
      version: "4",
      due_at: ago(42),
      captured_at: ago(42),
      signal_at: null,
      last_seen: null,
      outcome: "flag",
    },
    {
      id: "18",
      name: "prod-api-01",
      days: 1,
      version: "2",
      due_at: ago(12),
      captured_at: ago(12),
      signal_at: ago(13),
      last_seen: ago(0.2),
      outcome: null,
    },
    {
      id: "24",
      name: "edge-gw-02",
      days: 0,
      version: "1",
      due_at: null,
      captured_at: null,
      signal_at: null,
      last_seen: ago(0.5),
      outcome: null,
    },
  ];
  return {
    agents,
    history: {
      "12": [
        {
          version: "3",
          action: "flag",
          reason: "missing_evidence",
          days: 7,
          due_at: ago(10140),
          captured_at: ago(10140),
          signal_at: null,
          changed_at: ago(10122),
        },
      ],
    },
  };
}
function nextDate(days: number, now: Date) {
  if (!days) return null;
  const next = new Date(now);
  if (days === -1) {
    next.setUTCMonth(next.getUTCMonth() + 2, 0);
    next.setUTCDate(Math.min(next.getUTCDate(), now.getUTCDate()));
  } else next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString();
}
export function sampleUpdate(
  data: Sample,
  agent: Agent,
  choice: Choice,
): Sample {
  const now = new Date();
  const { action, reason } = choice;
  const days =
    action === "pause"
      ? 0
      : action === "schedule"
        ? Number(reason)
        : agent.days;
  const version = String(Number(agent.version) + 1);
  const first = action === "recheck" || (action === "schedule" && !agent.days);
  const updated: Agent = {
    ...agent,
    days,
    version,
    outcome: action === "confirm" || action === "flag" ? action : agent.outcome,
    due_at: first ? now.toISOString() : nextDate(days, now),
    captured_at: first ? now.toISOString() : null,
    signal_at: first ? agent.last_seen : null,
  };
  const item: Change = {
    version,
    days,
    action,
    reason: action === "schedule" ? "interval" : reason,
    changed_at: now.toISOString(),
    due_at: agent.due_at,
    captured_at: agent.captured_at,
    signal_at: agent.signal_at,
  };
  return {
    agents: data.agents.map((a) => (a.id === agent.id ? updated : a)),
    history: {
      ...data.history,
      [agent.id]: [item, ...(data.history[agent.id] ?? [])].slice(0, 20),
    },
  };
}
