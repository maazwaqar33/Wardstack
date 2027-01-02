import type { Scope } from "./index.ts";

export type SourceStatus = Scope & {
  service: number;
  cadenceMs: number;
  configuredAt: number | null;
  checkedAt: number;
  lastReceiptAt: number | null;
  connection: "connected" | "disconnected" | "unknown";
};
export type StatusScope = Pick<Scope, "project" | "environment"> & {
  release: string | null;
  asOf: number;
  maxCheckAgeMs: number;
};
export type ReportingState =
  | "unconfigured"
  | "waiting"
  | "current"
  | "delayed"
  | "disconnected"
  | "unknown";
function timestamp(n: number) {
  return Number.isSafeInteger(n) && n >= 946684800000 && n < 4102444800000;
}
function cadence(n: number) {
  return Number.isInteger(n) && n >= 1000 && n <= 86400000;
}
function version(s: string) {
  return typeof s === "string" && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s);
}
function id(n: number) {
  return Number.isInteger(n) && n >= 1 && n <= 65535;
}
function exact(v: unknown, keys: string[]) {
  return (
    v !== null &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).length === keys.length &&
    keys.every((k) => Object.hasOwn(v, k))
  );
}

type Deployment = Pick<
  SourceStatus,
  "service" | "release" | "runtime" | "cadenceMs"
>;
export type ReportingPolicy = {
  scope: StatusScope;
  expected: readonly Deployment[];
};

function deploymentKey({
  service,
  runtime,
  release,
}: Omit<Deployment, "cadenceMs">) {
  return [service, runtime, release].join("/");
}
function validDeployment(row: Deployment, scope: StatusScope) {
  return (
    version(row.release) &&
    (scope.release === null || row.release === scope.release) &&
    id(row.service) &&
    ["browser", "node", "php", "go"].includes(row.runtime) &&
    cadence(row.cadenceMs)
  );
}

// Silence alone cannot establish either a disconnection or absence of setup.
// Freshness uses the receiver's observation time, independent of event filters.
export function reportingStatus(
  scope: StatusScope,
  sources: readonly SourceStatus[],
) {
  const invalid = new Error("Invalid reporting evidence");
  if (
    !exact(scope, [
      "project",
      "environment",
      "release",
      "asOf",
      "maxCheckAgeMs",
    ]) ||
    !id(scope.project) ||
    !["development", "staging", "production"].includes(scope.environment) ||
    (scope.release !== null && !version(scope.release)) ||
    !timestamp(scope.asOf) ||
    !cadence(scope.maxCheckAgeMs) ||
    !Array.isArray(sources) ||
    sources.length > 256
  )
    throw invalid;
  const seen = new Set<string>();
  const counts: Record<ReportingState, number> = {
    unconfigured: 0,
    waiting: 0,
    current: 0,
    delayed: 0,
    disconnected: 0,
    unknown: 0,
  };
  const rows = sources.map((row) => {
    if (
      !exact(row, [
        "project",
        "environment",
        "runtime",
        "release",
        "service",
        "cadenceMs",
        "configuredAt",
        "checkedAt",
        "lastReceiptAt",
        "connection",
      ]) ||
      row.project !== scope.project ||
      row.environment !== scope.environment ||
      !validDeployment(row, scope) ||
      !timestamp(row.checkedAt) ||
      row.checkedAt > scope.asOf ||
      !["connected", "disconnected", "unknown"].includes(row.connection)
    )
      throw invalid;
    const {
      configuredAt,
      lastReceiptAt,
      checkedAt,
      connection,
      service,
      runtime,
      release,
    } = row;
    const key = deploymentKey(row);
    if (seen.has(key)) throw invalid;
    seen.add(key);
    if (
      configuredAt === null
        ? lastReceiptAt !== null || connection !== "unknown"
        : !timestamp(configuredAt) ||
          configuredAt > checkedAt ||
          (lastReceiptAt !== null &&
            (!timestamp(lastReceiptAt) ||
              lastReceiptAt < configuredAt ||
              lastReceiptAt > checkedAt))
    )
      throw invalid;
    const dueAt =
      configuredAt === null
        ? null
        : (lastReceiptAt ?? configuredAt) + row.cadenceMs;
    let state: ReportingState;
    if (scope.asOf - checkedAt > scope.maxCheckAgeMs) state = "unknown";
    else if (configuredAt === null) state = "unconfigured";
    else if (connection === "disconnected") state = "disconnected";
    else if (dueAt !== null && checkedAt >= dueAt) state = "delayed";
    else if (dueAt !== null && scope.asOf >= dueAt) state = "unknown";
    else if (lastReceiptAt === null) state = "waiting";
    else state = "current";
    counts[state]++;
    return {
      service,
      runtime,
      release,
      state,
      lastReceiptAt,
      checkedAt,
      dueAt,
    };
  });
  return {
    project: scope.project,
    environment: scope.environment,
    counts,
    rows,
  };
}

// The roster comes from deployment configuration, independently of the receiver.
// Report in roster order so a completely silent deployment remains visible.
export function reportingCoverage(
  policy: ReportingPolicy,
  sources: readonly SourceStatus[],
) {
  const invalid = new Error("Invalid deployment roster");
  if (
    !exact(policy, ["scope", "expected"]) ||
    !Array.isArray(policy.expected) ||
    !policy.expected.length ||
    policy.expected.length > 256
  )
    throw invalid;
  const { scope, expected } = policy;
  const report = reportingStatus(scope, sources);
  const observed = new Map(
    report.rows.map(
      (row, i) =>
        [
          deploymentKey(row),
          { ...row, cadenceMs: sources[i].cadenceMs },
        ] as const,
    ),
  );
  const seen = new Set<string>();
  const rows = expected.map((deployment: Deployment) => {
    if (
      !exact(deployment, ["service", "release", "runtime", "cadenceMs"]) ||
      !validDeployment(deployment, scope)
    )
      throw invalid;
    const key = deploymentKey(deployment);
    if (seen.has(key)) throw invalid;
    seen.add(key);
    const row = observed.get(key);
    if (!row) {
      report.counts.unknown++;
      return {
        ...deployment,
        state: "unknown" as const,
        missing: true,
        checkedAt: null,
        lastReceiptAt: null,
        dueAt: null,
      };
    }
    if (row.cadenceMs !== deployment.cadenceMs) throw invalid;
    observed.delete(key);
    return { ...row, missing: false };
  });
  if (observed.size) throw invalid;
  return {
    ...report,
    asOf: scope.asOf,
    missing: expected.length - report.rows.length,
    rows,
  };
}
