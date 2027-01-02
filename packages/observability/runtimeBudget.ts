import type { Scope } from "./index.ts";
import { measurementSummary } from "./health.ts";

export const runtimeModes = ["local", "unavailable", "connected"] as const;
export type RuntimeMode = (typeof runtimeModes)[number];
type Workload = Scope & { service: number; workload: number };
export type RuntimeLimits = {
  elapsedUs: number;
  cpuUs: number;
  peakKiB: number;
  lossBps: number;
};
type Run = {
  operations: number;
  elapsedUs: number;
  cpuUs: number | null;
  peakKiB: number | null;
};
export type RuntimePair = {
  scope: Workload;
  mode: RuntimeMode;
  baseline: Run;
  enabled: Run;
  delivery: { expected: number; received: number; pending: number } | null;
};
export type RuntimePolicy = {
  scope: Workload;
  minimum: number;
  limits: RuntimeLimits;
};

function exact(value: unknown, fields: readonly string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}
function count(n: number, min = 0, max = 1e12) {
  return Number.isSafeInteger(n) && n >= min && n <= max;
}
function run(r: Run) {
  return (
    exact(r, ["operations", "elapsedUs", "cpuUs", "peakKiB"]) &&
    count(r.operations, 1) &&
    count(r.elapsedUs, 1) &&
    (r.cpuUs === null || count(r.cpuUs)) &&
    (r.peakKiB === null || count(r.peakKiB, 1))
  );
}
function delta(enabled: number | null, baseline: number | null, divisor = 1) {
  return enabled === null || baseline === null
    ? null
    : (enabled - baseline) / divisor;
}

const dimensions = ["elapsedUs", "cpuUs", "peakKiB", "lossBps"] as const;
const scopeKeys = [
  "project",
  "environment",
  "runtime",
  "release",
  "service",
  "workload",
] as const;

export function runtimeBudget(
  policy: RuntimePolicy,
  pairs: readonly RuntimePair[],
) {
  const invalid = new Error("Invalid runtime measurements");
  if (
    !exact(policy, ["scope", "minimum", "limits"]) ||
    !exact(policy.scope, scopeKeys) ||
    !exact(policy.limits, dimensions) ||
    !Array.isArray(pairs) ||
    pairs.length > runtimeModes.length
  )
    throw invalid;
  const { scope, minimum, limits } = policy;
  if (
    ![scope.project, scope.service, scope.workload].every((n) =>
      count(n, 1, 65535),
    ) ||
    !["development", "staging", "production"].includes(scope.environment) ||
    !["node", "browser", "go", "php"].includes(scope.runtime) ||
    typeof scope.release !== "string" ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(scope.release) ||
    !count(minimum, 1) ||
    !dimensions.every((key) => count(limits[key])) ||
    limits.lossBps > 10000
  )
    throw invalid;

  const modes = new Map<RuntimeMode, RuntimePair>();
  for (const row of pairs) {
    if (
      !exact(row, ["scope", "mode", "baseline", "enabled", "delivery"]) ||
      !exact(row.scope, scopeKeys) ||
      scopeKeys.some((k) => row.scope[k] !== scope[k]) ||
      !runtimeModes.includes(row.mode) ||
      modes.has(row.mode) ||
      !run(row.baseline) ||
      !run(row.enabled) ||
      row.baseline.operations !== row.enabled.operations
    )
      throw invalid;
    const d = row.delivery;
    if (
      d !== null &&
      (!exact(d, ["expected", "received", "pending"]) ||
        !count(d.expected, 1, 1e10) ||
        !count(d.received) ||
        !count(d.pending) ||
        d.pending + d.received > d.expected)
    )
      throw invalid;
    modes.set(row.mode, row);
  }
  const results = runtimeModes.map((mode) => {
    const pair = modes.get(mode);
    if (!pair) return { mode, status: "missing" as const };
    const { baseline, enabled, delivery } = pair;
    const operations = baseline.operations;
    if (operations < minimum)
      return { mode, operations, status: "insufficient" as const };
    const elapsed = measurementSummary({
      runtime: scope.runtime,
      mode,
      overhead: {
        operations,
        baselineUs: baseline.elapsedUs,
        enabledUs: enabled.elapsedUs,
      },
      redaction: null,
      navigation: null,
    }).overhead!;
    const values = {
      elapsedUs: elapsed.deltaUsPerOperation,
      cpuUs: delta(enabled.cpuUs, baseline.cpuUs, operations),
      peakKiB: delta(enabled.peakKiB, baseline.peakKiB),
      lossBps:
        delivery && delivery.pending === 0 && delivery.expected >= minimum
          ? ((delivery.expected - delivery.received) * 10000) /
            delivery.expected
          : null,
    };
    const exceeded = dimensions.filter(
      (k) => values[k] !== null && values[k] > limits[k],
    );
    const missing = dimensions.filter((k) => values[k] === null);
    return {
      mode,
      operations,
      values,
      deliveryEvidence: !delivery
        ? "missing"
        : delivery.pending
          ? "pending"
          : delivery.expected < minimum
            ? "insufficient"
            : "settled",
      exceeded,
      missing,
      status: exceeded.length
        ? ("exceeded" as const)
        : missing.length
          ? ("incomplete" as const)
          : ("within" as const),
    };
  });
  return {
    scope,
    minimum,
    limits,
    results,
    status: results.some((r) => r.status === "exceeded")
      ? "exceeded"
      : results.every((r) => r.status === "within")
        ? "within"
        : "incomplete",
  };
}
