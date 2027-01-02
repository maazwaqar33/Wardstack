// Fixed half-hour windows ending at the report boundary. Keep empty windows
// implicit so the number of buckets never exceeds the number of spans.
export const serviceInterval = 30 * 60 * 1000;
export type ServiceRule = { latency: number; failure: number; minimum: number };
export type ServiceWindow = {
  end: number;
  count: number;
  known: number;
  failed: number;
  p95: number;
};
export type ServiceMetric = "latency" | "failure";
export type ServiceChange = {
  metric: ServiceMetric;
  action: "open" | "recover";
  at: number;
  openedAt: number;
};

export function serviceVerdict(
  row: Omit<ServiceWindow, "end">,
  rule: ServiceRule,
) {
  return {
    latency: row.count >= rule.minimum ? row.p95 >= rule.latency : null,
    failure:
      row.known >= rule.minimum
        ? row.failed * 100 >= rule.failure * row.known
        : null,
  };
}

// Require two adjacent qualifying windows to change state in either direction.
// A gap breaks a streak and cannot close an open alert.
export function serviceAlerts(
  windows: readonly ServiceWindow[],
  end: number,
  rule: ServiceRule,
) {
  if (
    !Number.isInteger(rule.minimum) ||
    rule.minimum < 1 ||
    rule.minimum > 10000 ||
    !Number.isInteger(rule.failure) ||
    rule.failure < 1 ||
    rule.failure > 100 ||
    !Number.isInteger(rule.latency) ||
    rule.latency < 1 ||
    rule.latency > 86400000 ||
    !Number.isSafeInteger(end) ||
    windows.length > 10000
  )
    throw Error("Invalid service rule");
  const changes: ServiceChange[] = [];
  const state = () => ({
    openedAt: null as number | null,
    latest: null as boolean | null,
  });
  const metrics = { latency: state(), failure: state() };
  let previous: number | undefined;
  for (const row of windows) {
    if (
      !Number.isSafeInteger(row.end) ||
      row.end > end ||
      (end - row.end) % serviceInterval !== 0 ||
      (previous !== undefined && row.end <= previous) ||
      ![row.known, row.failed, row.count, row.p95].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) ||
      !row.count ||
      row.known > row.count ||
      row.failed > row.known
    )
      throw Error("Invalid service window");
    const verdict = serviceVerdict(row, rule);
    for (const metric of ["latency", "failure"] as const) {
      const item = metrics[metric];
      const value = verdict[metric];
      if (
        previous === row.end - serviceInterval &&
        value !== null &&
        item.latest === value &&
        value !== (item.openedAt !== null)
      ) {
        const openedAt = item.openedAt ?? row.end;
        changes.push({
          metric,
          action: value ? "open" : "recover",
          at: row.end,
          openedAt,
        });
        item.openedAt = value ? openedAt : null;
      }
      item.latest = value;
    }
    previous = row.end;
  }
  if (previous !== end) metrics.latency.latest = metrics.failure.latest = null;
  return { changes, metrics };
}
