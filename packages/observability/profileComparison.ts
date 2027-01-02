import { diagnostics, type DiagnosticWindow } from "./diagnostics.ts";
import type { Event } from "./index.ts";

type Report = ReturnType<typeof diagnostics>;
type Profile = Report["profiles"][number];
export type ProfileScope = Pick<Profile, "runtime" | "mode" | "operation">;
export type Comparison = ProfileScope & {
  baseline: string;
  candidate: string;
  minimumSamples: number;
};

export function matchesProfile(p: Profile, scope: ProfileScope) {
  return (
    p.operation === scope.operation &&
    p.runtime === scope.runtime &&
    p.mode === scope.mode
  );
}

// IDs can move between builds. Join only unambiguous, reviewed aliases.
// A frame may occur under several callers or recursively. Only its leaf
// sample weight contributes to self time.
function summarize(profiles: Profile[], target: Comparison, release: string) {
  const weights = new Map<string, number>();
  const intervals = new Set<number>();
  let count = 0,
    samples = 0,
    totalUs = 0,
    unmappedUs = 0;
  for (const p of profiles) {
    if (!matchesProfile(p, target) || p.release !== release) continue;
    count++;
    samples += p.samples;
    totalUs += p.totalUs;
    for (const interval of p.intervalsUs) intervals.add(interval);
    for (const frame of p.frames) {
      if (!frame.label || frame.ambiguous) {
        unmappedUs += frame.selfUs;
        continue;
      }
      weights.set(frame.label, (weights.get(frame.label) ?? 0) + frame.selfUs);
    }
  }
  return {
    weights,
    summary: {
      release,
      count,
      samples,
      totalUs,
      unmappedUs,
      intervalsUs: [...intervals].sort((a, b) => a - b),
    },
  };
}
type Side = ReturnType<typeof summarize>;
function reading(side: Side, name: string, mode: Profile["mode"]) {
  const selfUs = side.weights.get(name);
  if (selfUs === undefined) return null;
  return {
    selfUs,
    share: (100 * selfUs) / side.summary.totalUs,
    perTraceUs: mode === "transaction" ? selfUs / side.summary.count : null,
  };
}
function validateComparison(target: Comparison) {
  const { baseline, candidate, minimumSamples, mode, runtime, operation } =
    target;
  if (
    ![baseline, candidate].every(
      (v) => typeof v === "string" && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v),
    ) ||
    baseline === candidate ||
    !Number.isInteger(minimumSamples) ||
    minimumSamples < 1 ||
    minimumSamples > 1000000 ||
    !Number.isInteger(operation) ||
    operation < 1 ||
    operation > 65535 ||
    !["browser", "node", "php"].includes(runtime) ||
    !["transaction", "continuous"].includes(mode)
  )
    throw Error("Invalid profile comparison");
}
export function compareProfiles(report: Report, target: Comparison) {
  validateComparison(target);
  const { baseline, candidate, minimumSamples, mode } = target;
  const a = summarize(report.profiles, target, baseline);
  const b = summarize(report.profiles, target, candidate);
  const reason =
    !a.summary.count || !b.summary.count
      ? "missing_release"
      : Math.min(a.summary.samples, b.summary.samples) < minimumSamples
        ? "insufficient_samples"
        : null;
  const labels = new Set([...a.weights.keys(), ...b.weights.keys()]);
  const rows = Array.from(labels, (label) => {
    const before = reading(a, label, mode),
      after = reading(b, label, mode);
    const deltaShare =
      !reason && before && after ? after.share - before.share : null;
    const deltaUs =
      !reason &&
      before &&
      after &&
      before.perTraceUs !== null &&
      after.perTraceUs !== null
        ? after.perTraceUs - before.perTraceUs
        : null;
    return { label, before, after, deltaShare, deltaUs };
  }).sort(
    (l, r) =>
      Math.abs(r.deltaUs ?? r.deltaShare ?? 0) -
        Math.abs(l.deltaUs ?? l.deltaShare ?? 0) ||
      (r.after?.selfUs ?? 0) - (l.after?.selfUs ?? 0) ||
      l.label.localeCompare(r.label),
  );
  return { baseline: a.summary, candidate: b.summary, reason, rows };
}

function exact(value: unknown, names: string[]) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

// The command accepts profiles only. Never serialize the underlying
// diagnostics report, which also contains trace and stack identifiers.
export function profileReport(
  policy: { window: DiagnosticWindow; comparison: Comparison },
  rows: readonly Event[],
) {
  const invalid = new Error("Invalid profile batch");
  if (
    !exact(policy, ["window", "comparison"]) ||
    !exact(policy.comparison, [
      "baseline",
      "candidate",
      "mode",
      "runtime",
      "operation",
      "minimumSamples",
    ])
  )
    throw invalid;
  const { window, comparison } = policy;
  validateComparison(comparison);
  const { baseline, candidate, runtime, mode, operation, minimumSamples } =
    comparison;
  const inScope = (release: string) =>
    release === baseline || release === candidate;
  if (
    !window ||
    !Array.isArray(window.books) ||
    window.books.length !== 2 ||
    window.books.some(
      (b) =>
        !b ||
        b.runtime !== runtime ||
        !inScope(b.release) ||
        !Array.isArray(b.logs) ||
        b.logs.length !== 0 ||
        Object.hasOwn(b, "locations"),
    ) ||
    !Array.isArray(rows) ||
    rows.length > 10000 ||
    rows.some(
      (row) =>
        !row ||
        row.kind !== "profile" ||
        row.runtime !== runtime ||
        row.operation !== operation ||
        row.mode !== mode ||
        !inScope(row.release),
    )
  )
    throw invalid;
  const data = diagnostics(rows, window);
  const summary = compareProfiles(data, comparison);
  return {
    project: data.project,
    environment: data.environment,
    from: data.from,
    to: data.to,
    runtime,
    mode,
    operation,
    minimumSamples,
    ...summary,
    comparableFunctions: summary.rows.filter((row) => row.deltaShare !== null)
      .length,
  };
}
