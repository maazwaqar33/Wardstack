import { faultNames, type Scope } from "./index.ts";

const hour = 3600000;
export type ImpactWindow = Pick<Scope, "project" | "environment"> & {
  from: number;
  to: number;
  issue: string;
  releases: string[];
  minimum: number;
  approved: true;
};
export type ImpactBucket = Pick<
  Scope,
  "project" | "environment" | "release"
> & {
  start: number;
  issue: string;
  total: number;
  affected: number;
  unknown: number;
};
function fields(value: unknown, keys: string[]) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}
function validIssue(id: string) {
  if (typeof id !== "string") return false;
  const [runtime, operation, fault, symbol, ...rest] = id.split("-");
  return (
    !rest.length &&
    runtime === "browser" &&
    faultNames.some((item) => item === fault) &&
    /^[1-9]\d{0,4}$/.test(operation) &&
    Number(operation) <= 65535 &&
    /^(0|[1-9]\d{0,4})$/.test(symbol) &&
    Number(symbol) <= 65535
  );
}
// Hosts count each completed session once in exactly one release and hour.
// No visitor, trace or session identifier is accepted by this contract.
export function issueImpact(
  policy: ImpactWindow,
  buckets: readonly ImpactBucket[],
) {
  const invalid = new Error("Invalid issue impact summary");
  if (
    !fields(policy, [
      "project",
      "environment",
      "from",
      "to",
      "issue",
      "releases",
      "minimum",
      "approved",
    ])
  )
    throw invalid;
  const { project, environment, from, to, issue, releases, minimum } = policy;
  const hours = (to - from) / hour;
  if (
    policy.approved !== true ||
    !validIssue(issue) ||
    !Number.isInteger(project) ||
    project < 1 ||
    project > 65535 ||
    !["development", "staging", "production"].includes(environment) ||
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 946684800000 ||
    to > 4102444800000 ||
    !Number.isInteger(hours) ||
    hours < 1 ||
    hours > 744 ||
    !Array.isArray(releases) ||
    !releases.length ||
    releases.length > 8 ||
    new Set(releases).size !== releases.length ||
    !Array.from(releases).every(
      (v) => typeof v === "string" && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v),
    ) ||
    !Number.isInteger(minimum) ||
    minimum < 1 ||
    minimum > 1e9 ||
    !Array.isArray(buckets) ||
    buckets.length > hours * releases.length
  )
    throw invalid;
  const sums = new Map(
    releases.map((r) => [
      r,
      { slots: new Set<number>(), total: 0, affected: 0, unknown: 0 },
    ]),
  );
  for (const b of buckets) {
    if (
      !fields(b, [
        "project",
        "environment",
        "release",
        "issue",
        "start",
        "total",
        "affected",
        "unknown",
      ])
    )
      throw invalid;
    const sum = sums.get(b.release);
    if (
      !sum ||
      b.project !== project ||
      b.environment !== environment ||
      b.issue !== issue ||
      !Number.isSafeInteger(b.start) ||
      b.start < from ||
      b.start >= to ||
      (b.start - from) % hour !== 0 ||
      sum.slots.has(b.start) ||
      ![b.total, b.affected, b.unknown].every(
        (n) => Number.isInteger(n) && n >= 0 && n <= 1e9,
      ) ||
      b.affected + b.unknown > b.total
    )
      throw invalid;
    sum.slots.add(b.start);
    sum.total += b.total;
    sum.affected += b.affected;
    sum.unknown += b.unknown;
  }
  function summarize(
    observed: number,
    expected: number,
    total: number,
    affected: number,
    unknown: number,
  ) {
    const reason =
      observed !== expected
        ? "missing_hours"
        : unknown
          ? "unknown_outcomes"
          : !total
            ? "no_sessions"
            : total < minimum
              ? "small_cohort"
              : null;
    return {
      observed,
      expected,
      reason,
      total: reason ? null : total,
      affected: reason ? null : affected,
      rate: reason ? null : affected / total,
    };
  }
  const values = Array.from(sums.values());
  const overall = summarize(
    values.reduce((n, s) => n + s.slots.size, 0),
    hours * releases.length,
    values.reduce((n, s) => n + s.total, 0),
    values.reduce((n, s) => n + s.affected, 0),
    values.reduce((n, s) => n + s.unknown, 0),
  );
  const byRelease = Array.from(sums, ([release, s]) => ({
    release,
    ...summarize(s.slots.size, hours, s.total, s.affected, s.unknown),
  }));
  // Avoid revealing a suppressed cohort by subtraction from the combined count.
  if (byRelease.some((row) => row.reason === "small_cohort") && !overall.reason)
    Object.assign(overall, {
      reason: "small_cohort",
      total: null,
      affected: null,
      rate: null,
    });
  const shared =
    releases.length === 2
      ? compareActiveHours(releases, buckets, minimum, overall.reason)
      : null;
  return {
    project,
    environment,
    issue,
    from,
    to,
    minimum,
    overall,
    byRelease,
    shared,
  };
}

// Compare only hours in which both builds were used. A missing or unknown
// interval anywhere in the window invalidates the comparison. Do not expose
// an undersized remainder by subtracting a shared total from a full total.
function compareActiveHours(
  releases: string[],
  buckets: readonly ImpactBucket[],
  minimum: number,
  reason: string | null,
) {
  const unavailable = (why: string) => ({
    reason: why,
    hours: null,
    baseline: null,
    candidate: null,
    deltaPoints: null,
  });
  if (reason) return unavailable(reason);
  const [baseline, candidate] = releases.map(
    (release) =>
      new Map(
        buckets.filter((b) => b.release === release).map((b) => [b.start, b]),
      ),
  );
  const shared = new Set<number>();
  for (const [at, b] of baseline)
    if (b.total && candidate.get(at)?.total) shared.add(at);
  if (!shared.size) return unavailable("no_shared_hours");
  const summarize = (rows: Map<number, ImpactBucket>, release: string) => {
    let total = 0,
      affected = 0,
      other = 0;
    for (const [at, b] of rows) {
      if (shared.has(at)) {
        total += b.total;
        affected += b.affected;
      } else other += b.total;
    }
    if (total < minimum || (other > 0 && other < minimum)) return null;
    return { release, total, affected, rate: affected / total };
  };
  const a = summarize(baseline, releases[0]),
    b = summarize(candidate, releases[1]);
  if (!a || !b) return unavailable("small_cohort");
  return {
    reason: null,
    hours: shared.size,
    baseline: a,
    candidate: b,
    deltaPoints: (b.rate - a.rate) * 100,
  };
}
