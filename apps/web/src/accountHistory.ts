export type Schedule = {
  source: string;
  version: string;
  days: number;
  due_at: string | null;
  active: boolean;
  suspended?: boolean;
};
export type Choice = "reviewed" | "follow_up";
export type Snapshot = {
  id: string;
  source: string;
  version: string;
  days: number;
  captured_at: string;
  due_at: string;
  observed_at: string | null;
  prior_at: string | null;
  digest: string;
  outcome: "baseline" | "compared" | "gap" | "missing" | "invalid" | "stale";
  incomplete: boolean;
  accounts: number;
  admins: number;
  unknowns: number;
  differences: number;
  new_admins: number;
  decision: Choice | null;
  decided_at: string | null;
};
export type Page = {
  retention_days?: number;
  configured: boolean;
  schedule?: Schedule;
  schedules?: Schedule[];
  items?: Snapshot[];
  next?: string;
};
export type View = "pending" | "follow_up" | "scheduled";
export const labels = {
  pending: "Pending",
  follow_up: "Flagged",
  scheduled: "Schedules",
};
export const outcomes = {
  baseline: "First reading · baseline saved",
  compared: "Compared with the previous export",
  gap: "Previous export missing or different · new baseline",
  missing: "Current export missing",
  invalid: "Invalid export, permissions or scope",
  stale: "Export repeated, too old or ahead of the clock",
};

export function sampleHistory() {
  const at = (hours: number) =>
    new Date(Date.now() + hours * 3600000).toISOString();
  const schedules: Schedule[] = ["12", "18", "24"].map((source, i) => ({
    source,
    version: "1",
    days: [7, 1, 0][i],
    active: true,
    due_at: i === 2 ? null : at(i ? 21 : 167),
  }));
  const first: Snapshot = {
    id: "3",
    source: "12",
    version: "1",
    days: 7,
    captured_at: at(-1),
    due_at: at(-1),
    observed_at: at(-2),
    prior_at: at(-170),
    digest: "",
    outcome: "compared",
    incomplete: false,
    accounts: 3,
    admins: 1,
    unknowns: 0,
    differences: 4,
    new_admins: 1,
    decision: null,
    decided_at: null,
  };
  const items: Snapshot[] = [
    first,
    {
      ...first,
      id: "2",
      source: "18",
      days: 1,
      captured_at: at(-3),
      due_at: at(-3),
      observed_at: at(-4),
      prior_at: null,
      incomplete: true,
      unknowns: 1,
      outcome: "baseline",
      differences: 0,
      new_admins: 0,
      decision: "follow_up",
      decided_at: at(-2),
    },
    {
      ...first,
      id: "1",
      captured_at: at(-169),
      due_at: at(-169),
      observed_at: at(-170),
      prior_at: null,
      outcome: "baseline",
      admins: 0,
      differences: 0,
      new_admins: 0,
      decision: "reviewed",
      decided_at: at(-168),
    },
  ];
  return { schedules, items };
}

export function readSample(
  data: ReturnType<typeof sampleHistory>,
  source: string,
  view: View,
): Page {
  if (source) {
    const schedule = data.schedules.find((s) => s.source === source);
    if (!schedule) throw Error("Use sample source 12, 18 or 24.");
    return {
      configured: true,
      retention_days: 90,
      schedule,
      items: data.items.filter((item) => item.source === source),
    };
  }
  if (view === "scheduled")
    return {
      configured: true,
      schedules: data.schedules.filter((s) => s.days),
    };
  return {
    configured: true,
    items: data.items.filter(
      (item) => item.decision === (view === "pending" ? null : "follow_up"),
    ),
  };
}
