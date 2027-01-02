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
      !version(row.release) ||
      (scope.release !== null && row.release !== scope.release) ||
      !id(row.service) ||
      !["browser", "node", "php", "go"].includes(row.runtime) ||
      !cadence(row.cadenceMs) ||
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
    const key = [service, runtime, release].join("/");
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
