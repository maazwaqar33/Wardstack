import type { Scope, Signal } from "./index.ts";
import {
  serviceAlerts,
  serviceInterval,
  type ServiceRule,
  type ServiceWindow,
} from "./serviceAlerts.ts";
import { previewDelivery, type SampleRoute } from "./serviceDelivery.ts";

type Path = Omit<Scope, "runtime"> & {
  service: number;
  parent: number | "root" | "unknown";
  operation: number;
  category: Extract<Signal, { kind: "span" }>["category"];
};
type Config = {
  path: Path;
  from: number;
  to: number;
  rule: ServiceRule;
  simulation: SampleRoute;
};
type Observation = ServiceWindow & { path: Path };
const fields = [
  "project",
  "environment",
  "release",
  "service",
  "parent",
  "operation",
  "category",
] as const;
function exact(value: unknown, keys: readonly string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}
function alias(n: number) {
  return Number.isInteger(n) && n > 0 && n <= 65535;
}

export function serviceReport(policy: Config, rows: readonly Observation[]) {
  const invalid = new Error("Invalid service alert batch");
  if (
    !exact(policy, ["path", "from", "to", "rule", "simulation"]) ||
    !exact(policy.path, fields) ||
    !exact(policy.rule, ["latency", "failure", "minimum"]) ||
    !Array.isArray(rows)
  )
    throw invalid;
  const { path, from, to, rule, simulation } = policy;
  const expected = (to - from) / serviceInterval;
  if (
    !alias(path.project) ||
    !alias(path.service) ||
    !alias(path.operation) ||
    !(
      path.parent === "root" ||
      path.parent === "unknown" ||
      alias(path.parent)
    ) ||
    !["development", "staging", "production"].includes(path.environment) ||
    typeof path.release !== "string" ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(path.release) ||
    !["db", "http", "render", "work"].includes(path.category) ||
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 946684800000 ||
    to > 4102444800000 ||
    !Number.isInteger(expected) ||
    expected < 1 ||
    expected > 1440 ||
    rows.length > expected
  )
    throw invalid;
  let durations = 0,
    outcomes = 0;
  for (const row of rows) {
    if (
      !exact(row, ["path", "end", "count", "known", "failed", "p95"]) ||
      !exact(row.path, fields) ||
      fields.some((field) => row.path[field] !== path[field]) ||
      !Number.isSafeInteger(row.end) ||
      row.end <= from ||
      !Number.isSafeInteger(row.count) ||
      row.count > 10000000 ||
      !Number.isSafeInteger(row.p95) ||
      row.p95 > 86400000
    )
      throw invalid;
    if (row.count >= rule.minimum) durations++;
    if (row.known >= rule.minimum) outcomes++;
  }
  const { metrics, changes } = serviceAlerts(rows, to, rule);
  const { receipts, ...delivery } = previewDelivery(changes, simulation);
  return {
    path,
    from,
    to,
    rule,
    coverage: {
      expected,
      observed: rows.length,
      missing: expected - rows.length,
      durations,
      outcomes,
    },
    metrics,
    changes,
    simulation: { route: simulation, ...delivery, receipts },
  };
}
