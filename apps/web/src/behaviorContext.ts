import type { sampleTimeline } from "./caseEvidence";

type Timeline = ReturnType<typeof sampleTimeline>;
type Scope = Pick<
  Timeline["scope"],
  "workspace" | "location" | "asset" | "incident"
>;
type Workload = {
  asset: string;
  metric: string;
  current: number | null;
  regular: (number | null)[];
  planned: (number | null)[];
  context: "scheduled" | "review" | "uncertain";
  register: string;
  reference: number;
  reviewer: number;
  validHours: number;
  note: string;
};
const samples: Record<string, Workload> = {
  "INC-1047": {
    asset: "edge-gw-02",
    metric: "Outbound MiB",
    current: 400,
    regular: [95, 100, 104, null, 102, 98, 100],
    planned: [394, 390, 410, 400, 388, 405, 410],
    context: "scheduled",
    register: "Transfer register",
    reference: 52,
    reviewer: 23,
    validHours: 6,
    note: "An approved transfer is scheduled for this interval. Confirm the actual job and byte count with its owner.",
  },
  "INC-1046": {
    asset: "auth-srv-01",
    metric: "Rejected sign-ins",
    current: 18,
    regular: [1, 2, 2, 1, 3, 4, 2],
    planned: [4, 5, 5, 4, 3, null, 6],
    context: "review",
    register: "Identity review",
    reference: 41,
    reviewer: 24,
    validHours: 4,
    note: "A previously reviewed retry pattern merits follow-up. The count does not identify a cause.",
  },
  "INC-1048": {
    asset: "prod-api-01",
    metric: "Administrator changes",
    current: 1,
    regular: [0, 0, 0, 0, null, 0, 0],
    planned: [1, 0, 1, 1, 2, 1, null],
    context: "uncertain",
    register: "Change review",
    reference: 35,
    reviewer: 26,
    validHours: 0.5,
    note: "The earlier review expired. Compare the conflicting change windows with the owner.",
  },
  "INC-1045": {
    asset: "web-prod-03",
    metric: "Configuration changes",
    current: 1,
    regular: [null, 0, 0, 1, null, null, null],
    planned: [1, 1, null, 0, 1, 2, 1],
    context: "uncertain",
    register: "Deployment review",
    reference: 71,
    reviewer: 25,
    validHours: 4,
    note: "A deployment record alone cannot establish that this change was planned.",
  },
  "INC-1044": {
    asset: "db-replica-02",
    metric: "Heartbeats",
    current: null,
    regular: [5, 5, 5, 5, 5, 5, 5],
    planned: [null, null, null, null, null, null, null],
    context: "uncertain",
    register: "Coverage review",
    reference: 17,
    reviewer: 25,
    validHours: 4,
    note: "No complete current count. Resolve reporting gaps before comparing activity.",
  },
};
function baseline(values: (number | null)[], current: number | null) {
  if (
    values.length !== 7 ||
    [...values, current].some(
      (value) => value !== null && (!Number.isSafeInteger(value) || value < 0),
    )
  )
    throw Error("Invalid activity totals");
  const sorted = values
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const n = sorted.length;
  const median =
    n < 5
      ? null
      : (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2;
  const ratio = median && current !== null ? current / median : null;
  const delta = current !== null && median !== null ? current - median : null;
  const label =
    delta === null
      ? "Insufficient coverage"
      : delta === 0
        ? "At median"
        : delta > 0
          ? "Above median"
          : "Below median";
  return { n, median, ratio, label, delta };
}
export function reviewContext(
  scope: Scope,
  reference: Scope & {
    reviewed: number;
    expires: number;
    reviewer: number;
    reference: number;
    register: string;
  },
  at: number,
) {
  if (
    reference.workspace !== scope.workspace ||
    reference.location !== scope.location ||
    reference.asset !== scope.asset ||
    reference.incident !== scope.incident ||
    !Number.isSafeInteger(reference.reviewer) ||
    reference.reviewer < 1 ||
    !Number.isSafeInteger(reference.reference) ||
    reference.reference < 1 ||
    !reference.register.trim() ||
    ![at, reference.reviewed, reference.expires].every(Number.isSafeInteger) ||
    reference.expires <= reference.reviewed ||
    reference.reviewed > at
  )
    return "Unverified";
  return reference.expires <= at ? "Expired" : "Current";
}
export function behavior(data: Timeline) {
  const sample = samples[data.scope.incident];
  if (!sample) return null;
  const reviewed = data.triggered - 3600000;
  const reference = {
    workspace: "1",
    location: "1",
    incident: data.scope.incident,
    ...sample,
    reviewed,
    expires: reviewed + sample.validHours * 3600000,
  };
  const state = reviewContext(data.scope, reference, data.scope.to);
  if (state === "Unverified") return null;
  const linked = data.rows.find((row) => row.relation === "trigger");
  const current = linked && !linked.clockWarning ? sample.current : null;
  const regular = baseline(sample.regular, current),
    planned = baseline(sample.planned, current);
  const applicable =
    state === "Current" && !data.conflicts && linked && !linked.clockWarning;
  const interpretation = !applicable
    ? "Review context unavailable"
    : sample.context === "scheduled"
      ? "Scheduled work reported"
      : sample.context === "review"
        ? "Pattern flagged for review"
        : "Context inconclusive";
  return { current, regular, planned, reference, state, interpretation };
}
