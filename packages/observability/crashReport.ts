import type { Scope } from "./index.ts";

type Population = Pick<Scope, "project" | "environment" | "runtime"> & {
  service: number;
};
export type CrashWindow = Population & {
  from: number;
  to: number;
  releases: string[];
  minimum: number;
  approved: true;
};
export type Terminations = Population & {
  release: string;
  start: number;
  total: number;
  normal: number;
  fatal: number;
  memory: number;
  watchdog: number;
  unknown: number;
};

const hour = 3600000;
const exact = (row: unknown, fields: string[]) =>
  !!row &&
  typeof row === "object" &&
  !Array.isArray(row) &&
  Object.keys(row).length === fields.length &&
  fields.every((key) => Object.hasOwn(row, key));
const integer = (n: number, max: number, min = 0) =>
  Number.isSafeInteger(n) && n >= min && n <= max;
const counts = ["normal", "fatal", "memory", "watchdog", "unknown"] as const;
const scopeKeys = ["project", "service", "environment", "runtime"];

function validated(policy: CrashWindow, rows: readonly Terminations[]) {
  const invalid = new Error("Invalid termination report");
  if (
    !exact(policy, [
      ...scopeKeys,
      "from",
      "to",
      "minimum",
      "releases",
      "approved",
    ])
  )
    throw invalid;
  const {
    from,
    to,
    project,
    service,
    runtime,
    environment,
    releases,
    minimum,
  } = policy;
  if (
    !integer(project, 65535, 1) ||
    !integer(service, 65535, 1) ||
    !["production", "staging", "development"].includes(environment) ||
    !["node", "go", "php", "browser"].includes(runtime) ||
    !integer(from, 4102444800000, 946684800000) ||
    !integer(to, 4102444800000, 946684800000) ||
    !integer((to - from) / hour, 744, 1) ||
    !integer(minimum, 1e9, 1) ||
    policy.approved !== true ||
    !Array.isArray(releases) ||
    !integer(releases.length, 8, 1) ||
    new Set(releases).size !== releases.length ||
    !Array.from(releases).every(
      (r) => typeof r === "string" && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(r),
    ) ||
    !Array.isArray(rows) ||
    rows.length > (releases.length * (to - from)) / hour
  )
    throw invalid;
  const grouped = new Map(
    releases.map((release) => [release, new Map<number, Terminations>()]),
  );
  for (const row of rows) {
    if (!exact(row, [...scopeKeys, "release", "start", "total", ...counts]))
      throw invalid;
    const slots = grouped.get(row.release);
    if (
      !slots ||
      row.project !== project ||
      row.environment !== environment ||
      row.service !== service ||
      row.runtime !== runtime ||
      !integer(row.start, to - 1, from) ||
      (row.start - from) % hour !== 0 ||
      slots.has(row.start) ||
      !integer(row.total, 1e9) ||
      !counts.every((key) => integer(row[key], 1e9)) ||
      counts.reduce((n, key) => n + row[key], 0) !== row.total
    )
      throw invalid;
    slots.set(row.start, row);
  }
  return grouped;
}

// A provider classifies each observed termination once. Error events,
// check failures and missing check-ins cannot establish a crash.
function summarize(
  rows: readonly Terminations[],
  expected: number,
  minimum: number,
) {
  const totals = { normal: 0, fatal: 0, memory: 0, watchdog: 0, unknown: 0 };
  for (const row of rows) for (const key of counts) totals[key] += row[key];
  const crashes = totals.fatal + totals.memory + totals.watchdog;
  const total = totals.normal + crashes + totals.unknown;
  const status =
    rows.length !== expected
      ? "Missing hours"
      : totals.unknown
        ? "Unknown outcomes"
        : !total
          ? "No terminations"
          : total < minimum
            ? "Too few terminations"
            : "Complete";
  return {
    ...totals,
    crashes,
    total,
    reported: rows.length,
    expected,
    status,
    ratio: status === "Complete" ? crashes / total : null,
  };
}

// Match by the same hour, never by array position. Exclusions are disjoint:
// missing reports take precedence over unknown outcomes and zero traffic.
function sharedHours(
  baseline: string,
  candidate: string,
  grouped: Map<string, Map<number, Terminations>>,
  policy: CrashWindow,
) {
  const left = grouped.get(baseline)!,
    right = grouped.get(candidate)!;
  const prior: Terminations[] = [],
    current: Terminations[] = [];
  const excluded = { missing: 0, unknown: 0, empty: 0 };
  for (let start = policy.from; start < policy.to; start += hour) {
    const a = left.get(start),
      b = right.get(start);
    if (!a || !b) excluded.missing++;
    else if (a.unknown || b.unknown) excluded.unknown++;
    else if (!a.total || !b.total) excluded.empty++;
    else {
      prior.push(a);
      current.push(b);
    }
  }
  const shared = prior.length;
  const before = summarize(prior, shared, policy.minimum);
  const after = summarize(current, shared, policy.minimum);
  const changePoints =
    after.ratio === null || before.ratio === null
      ? null
      : 100 * (after.ratio - before.ratio);
  return { baseline, candidate, shared, excluded, before, after, changePoints };
}

export function crashReport(
  policy: CrashWindow,
  rows: readonly Terminations[],
) {
  const grouped = validated(policy, rows);
  const { from, to, project, service, runtime, environment, minimum } = policy;
  const hours = (to - from) / hour;
  const results = Array.from(grouped, ([release, slots]) => ({
    release,
    ...summarize(Array.from(slots.values()), hours, minimum),
  }));
  const comparisons = policy.releases
    .slice(1)
    .map((candidate) =>
      sharedHours(policy.releases[0], candidate, grouped, policy),
    );
  return {
    project,
    service,
    runtime,
    environment,
    from,
    to,
    minimum,
    results,
    comparisons,
  };
}

export type CrashRule = {
  coveragePercent: number;
  minimumExits: number;
  minimumCrashes: number;
  increaseBasisPoints: number;
};

export function crashDecision(
  comparison: ReturnType<typeof sharedHours>,
  rule: CrashRule,
) {
  if (
    !exact(rule, [
      "coveragePercent",
      "minimumExits",
      "minimumCrashes",
      "increaseBasisPoints",
    ]) ||
    !integer(rule.coveragePercent, 100, 1) ||
    !integer(rule.minimumExits, 1e9, 1) ||
    !integer(rule.minimumCrashes, 1e9, 1) ||
    !integer(rule.increaseBasisPoints, 10000, 1)
  )
    throw Error("Invalid crash rule");
  const { shared, excluded, before, after } = comparison;
  const hours = shared + excluded.missing + excluded.unknown + excluded.empty;
  const hold = (reason: string) => ({ state: "hold" as const, reason });
  if (!shared || shared * 100 < hours * rule.coveragePercent)
    return hold("Too few shared hours");
  if (
    before.ratio === null ||
    after.ratio === null ||
    Math.min(before.total, after.total) < rule.minimumExits
  )
    return hold("Too few exits in one or both releases");
  if (after.crashes < rule.minimumCrashes)
    return { state: "clear" as const, reason: "Below crash count threshold" };
  // Compare the unrounded rates by cross multiplication. The permitted
  // counts across a month can exceed the exact range of float products.
  const a = BigInt(before.total),
    b = BigInt(after.total);
  const increase = BigInt(after.crashes) * a - BigInt(before.crashes) * b;
  return increase * 10000n >= BigInt(rule.increaseBasisPoints) * a * b
    ? {
        state: "review" as const,
        reason: "Crash rate increase reached the threshold",
      }
    : { state: "clear" as const, reason: "Below rate increase threshold" };
}
