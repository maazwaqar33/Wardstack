import type { Deployment } from "./inventory.ts";
import { decode, type Event } from "./index.ts";

const kinds = ["gateway", "firewall", "dns", "vpn", "network"] as const;
export type NetworkSource = { kind: (typeof kinds)[number]; source: number };
export type NetworkScope = Omit<Deployment, "release">;
export type NetworkInterval = NetworkScope &
  NetworkSource & {
    end: number;
    observedMinutes: number;
    total: number;
    failed: number;
  };
export const hour = 3600000;

function exact(value: unknown, fields: string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}

// A missing report, a partial hour and an observed zero have different meanings.
export function networkSummary(
  scope: NetworkScope,
  approved: readonly NetworkSource[],
  input: readonly NetworkInterval[],
  end: number,
  hours: number,
) {
  const invalid = new Error("Invalid network summary");
  if (
    !exact(scope, ["project", "service", "environment"]) ||
    ![scope.project, scope.service].every(
      (n) => Number.isInteger(n) && n > 0 && n <= 65535,
    ) ||
    !["production", "staging", "development"].includes(scope.environment)
  )
    throw invalid;
  if (
    !Number.isInteger(hours) ||
    hours < 1 ||
    hours > 744 ||
    !Number.isSafeInteger(end) ||
    end - hours * hour < 946684800000 ||
    end >= 4102444800000 ||
    !Array.isArray(approved) ||
    approved.length > 32 ||
    !Array.isArray(input) ||
    input.length > approved.length * hours
  )
    throw invalid;
  const sources = new Map<
    number,
    { kind: NetworkSource["kind"]; slots: (NetworkInterval | null)[] }
  >();
  for (const grant of approved) {
    if (
      !exact(grant, ["kind", "source"]) ||
      !kinds.includes(grant.kind) ||
      !Number.isInteger(grant.source) ||
      grant.source < 1 ||
      grant.source > 65535 ||
      sources.has(grant.source)
    )
      throw invalid;
    sources.set(grant.source, {
      kind: grant.kind,
      slots: Array(hours).fill(null),
    });
  }
  for (const row of input) {
    if (
      !exact(row, [
        "project",
        "environment",
        "service",
        "kind",
        "source",
        "end",
        "observedMinutes",
        "total",
        "failed",
      ]) ||
      row.project !== scope.project ||
      row.environment !== scope.environment ||
      row.service !== scope.service ||
      !Number.isSafeInteger(row.end) ||
      !Number.isInteger(row.observedMinutes) ||
      row.observedMinutes < 1 ||
      row.observedMinutes > 60 ||
      !Number.isInteger(row.total) ||
      row.total < 0 ||
      row.total > 1e9 ||
      !Number.isInteger(row.failed) ||
      row.failed < 0 ||
      row.failed > row.total
    )
      throw invalid;
    const source = sources.get(row.source);
    const index = hours - 1 - (end - row.end) / hour;
    if (
      !source ||
      source.kind !== row.kind ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= hours ||
      source.slots[index] !== null
    )
      throw invalid;
    source.slots[index] = {
      ...scope,
      kind: row.kind,
      source: row.source,
      end: row.end,
      observedMinutes: row.observedMinutes,
      total: row.total,
      failed: row.failed,
    };
  }
  return Array.from(sources, ([source, { kind, slots }]) => {
    let total = 0,
      failed = 0,
      minutes = 0,
      missing = 0,
      partial = 0;
    let last: number | null = null;
    for (const slot of slots) {
      if (!slot) {
        missing++;
        continue;
      }
      total += slot.total;
      failed += slot.failed;
      minutes += slot.observedMinutes;
      if (slot.observedMinutes < 60) partial++;
      last = slot.end;
    }
    return {
      scope: { ...scope },
      end,
      source,
      kind,
      slots,
      last,
      missing,
      partial,
      minutes,
      total: last === null ? null : total,
      failed: last === null ? null : failed,
      status:
        last === null
          ? "Unobserved"
          : last < end
            ? "Stale"
            : missing || partial
              ? "Partial"
              : "Complete",
    };
  });
}

// For a single validated gateway series. Comparison windows never include
// the hour being evaluated, incomplete hours or declared peak periods.
export function trafficReview(
  gateway: ReturnType<typeof networkSummary>[number],
  events: readonly Event[],
  policy: {
    service: number;
    operation: number;
    timeoutMs: number;
    busy: number[];
  },
) {
  const invalid = new Error("Invalid traffic context");
  const { scope, end, slots } = gateway;
  if (
    gateway.kind !== "gateway" ||
    policy.service !== scope.service ||
    !Number.isInteger(policy.operation) ||
    policy.operation < 1 ||
    policy.operation > 65535 ||
    !Number.isInteger(policy.timeoutMs) ||
    policy.timeoutMs < 1 ||
    policy.timeoutMs > 86400000 ||
    !Array.isArray(policy.busy) ||
    policy.busy.length > slots.length ||
    !Array.isArray(events) ||
    events.length > 10000
  )
    throw invalid;
  const start = end - slots.length * hour;
  const busy = new Set(policy.busy);
  for (const at of busy) {
    if (
      !Number.isSafeInteger(at) ||
      at <= start ||
      at > end ||
      (end - at) % hour !== 0
    )
      throw invalid;
  }
  const checks = slots.map(() => ({ total: 0, failed: 0 }));
  const seen = new Map<number, { ms: number; ok: boolean }>();
  for (const event of events) {
    const row = decode(event);
    if (
      row.project !== scope.project ||
      row.environment !== scope.environment ||
      row.at <= start ||
      row.at > end
    )
      throw invalid;
    if (row.kind !== "uptime" || row.operation !== policy.operation) continue;
    const previous = seen.get(row.at);
    if (previous) {
      if (previous.ms !== row.ms || previous.ok !== row.ok) throw invalid;
      continue;
    }
    seen.set(row.at, row);
    const bucket = checks[slots.length - 1 - Math.floor((end - row.at) / hour)];
    bucket.total++;
    if (!row.ok || row.ms > policy.timeoutMs) bucket.failed++;
  }
  return slots
    .map((slot, index) => {
      const at = start + (index + 1) * hour;
      const prior = slots
        .slice(Math.max(0, index - 6), index)
        .flatMap((v) =>
          v?.observedMinutes === 60 && !busy.has(v.end) ? [v.total] : [],
        )
        .sort((a, b) => a - b);
      const mid = Math.floor(prior.length / 2);
      const baseline =
        prior.length < 4
          ? null
          : (prior[mid] + prior[Math.floor((prior.length - 1) / 2)]) / 2;
      const peak =
        slot?.observedMinutes !== 60 || baseline === null
          ? null
          : slot.total >= 2 * baseline && slot.total - baseline >= 100;
      return {
        at,
        baseline,
        sampleCount: prior.length,
        peak,
        expected: busy.has(at),
        count: slot?.total ?? null,
        minutes: slot?.observedMinutes ?? 0,
        checks: checks[index],
      };
    })
    .reverse();
}
