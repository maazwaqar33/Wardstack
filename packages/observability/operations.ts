import type { Event } from "./index.ts";

type Log = Extract<Event, { kind: "log" }> & { label: string | null };
type MetricScope = Pick<Event, "runtime" | "release" | "operation">;
type Counter = MetricScope &
  Pick<Log, "level" | "code" | "label"> & { count: number; last: number };
type Database = MetricScope & { durations: number[]; slow: number };
type Run = MetricScope & {
  at: number;
  ms: number;
  ok: boolean;
  spans: number | null;
  dbCalls: number;
};

// Internal projection over the decoded, time-ordered diagnostic batch.
// Fixed dimensions only. Extra series never evict an already counted series.
export function operationalSignals(
  rows: readonly Event[],
  logs: readonly Log[],
) {
  const counters = new Map<string, Counter>();
  const databases = new Map<string, Database>();
  const gauges = new Map<string, Run>();
  const linked = new Map<string, { spans: number; dbCalls: number }>();
  const thresholdMs = 200;
  const limit = 128;
  let omitted = 0;
  const scope = (row: Event) => ({
    release: row.release,
    operation: row.operation,
    runtime: row.runtime,
  });
  const key = (row: Event) =>
    [row.release, row.runtime, row.operation].join("/");
  const traceKey = (row: Event) => [row.release, row.trace].join("/");
  for (const log of logs) {
    const id = [key(log), log.level, log.code].join("/");
    let counter = counters.get(id);
    if (!counter) {
      if (counters.size >= limit) {
        omitted++;
        continue;
      }
      counter = {
        ...scope(log),
        code: log.code,
        level: log.level,
        label: log.label,
        count: 0,
        last: log.at,
      };
      counters.set(id, counter);
    }
    counter.count++;
    counter.last = log.at;
  }
  for (const row of rows) {
    if (row.kind !== "span") continue;
    if (row.trace) {
      const id = traceKey(row);
      const totals = linked.get(id) ?? { spans: 0, dbCalls: 0 };
      totals.spans++;
      if (row.category === "db") totals.dbCalls++;
      linked.set(id, totals);
    }
    if (row.category !== "db") continue;
    const id = key(row);
    let group = databases.get(id);
    if (!group) {
      if (databases.size >= limit) {
        omitted++;
        continue;
      }
      group = { ...scope(row), durations: [], slow: 0 };
      databases.set(id, group);
    }
    group.durations.push(row.ms);
    if (row.ms >= thresholdMs) group.slow++;
  }
  for (const row of rows) {
    if (row.kind !== "job") continue;
    const id = key(row);
    if (!gauges.has(id) && gauges.size >= limit) {
      omitted++;
      continue;
    }
    const totals = row.trace ? linked.get(traceKey(row)) : undefined;
    gauges.set(id, {
      ...scope(row),
      at: row.at,
      ms: row.ms,
      ok: row.ok,
      spans: row.trace ? (totals?.spans ?? 0) : null,
      dbCalls: totals?.dbCalls ?? 0,
    });
  }
  const distributions = Array.from(
    databases.values(),
    ({ durations, ...group }) => {
      durations.sort((a, b) => a - b);
      const count = durations.length;
      return {
        ...group,
        count,
        p50: durations[Math.ceil(count * 0.5) - 1],
        p95: durations[Math.ceil(count * 0.95) - 1],
        max: durations[count - 1],
      };
    },
  );
  return {
    thresholdMs,
    omitted,
    logs: Array.from(counters.values()).sort(
      (a, b) => b.count - a.count || b.last - a.last,
    ),
    database: distributions.sort((a, b) => b.p95 - a.p95),
    jobs: Array.from(gauges.values()).sort((a, b) => b.at - a.at),
  };
}
