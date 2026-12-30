import type { Capacity, CapacityReading, History, Version } from "./Inventory";

export const rules = [
  {
    key: "cpu",
    code: "CPU-01",
    version: 1,
    label: "CPU configuration",
    severity: "Advisory",
    owner: "Installation owner",
    applies: "Linux sources reporting architecture and logical CPU count.",
    risk: "A change can affect workload sizing. A change alone cannot establish its cause.",
    action:
      "Compare with the approved resize or migration record before changing anything.",
    verify:
      "Refresh after the next heartbeat. Both architecture and CPU count must match the reference to pass.",
  },
  {
    key: "memory",
    code: "MEM-01",
    version: 1,
    label: "Available memory",
    severity: "Medium",
    owner: "Installation owner",
    applies: "Linux sources reporting total and available memory.",
    risk: "Limited memory may slow workloads or interrupt collection.",
    action:
      "Review memory pressure with the service owner before reducing load.",
    verify:
      "Refresh after a new reading. Available memory must meet the displayed threshold.",
  },
  {
    key: "spool",
    code: "DISK-01",
    version: 1,
    label: "Queue disk",
    severity: "High",
    owner: "Installation owner",
    applies: "Linux sources reporting queue filesystem capacity.",
    risk: "A full queue volume may interrupt offline delivery.",
    action:
      "Check disk use and delivery status. Preserve the agent queue and key.",
    verify:
      "Refresh after a new reading. Free space must meet the displayed threshold.",
  },
] as const;
type Rule = (typeof rules)[number];
type Status = "Pass" | "Fail" | "Partial" | "Unknown" | "Not applicable";
type Point = {
  revision: string;
  observed: string;
  status: Status;
  evidence: string;
};
export type Finding = {
  rule: Rule;
  current: Point;
  prior?: Point;
  readings?: Point[];
  transition: "New finding" | "Resolved" | "Regressed" | "Ongoing" | null;
  failedBefore: boolean;
};
export type Assessment = {
  source?: string;
  reference?: Version;
  findings: Finding[];
};

function cpu(v: Version | undefined) {
  return v?.linux_arch && v.logical_cpus
    ? v.linux_arch +
        " · " +
        v.logical_cpus +
        (v.logical_cpus === 1 ? " logical CPU" : " logical CPUs")
    : undefined;
}

function capacity(
  key: "memory" | "spool",
  v: Capacity,
  threshold: number,
): Pick<Point, "status" | "evidence"> {
  const available = v[`${key}_available_mib`];
  const total = v[`${key}_total_mib`];
  if (
    total === undefined ||
    available === undefined ||
    total <= 0 ||
    available < 0 ||
    available > total
  )
    return { status: "Unknown", evidence: "No usable reading." };
  return {
    status: available * 100 < total * threshold ? "Fail" : "Pass",
    evidence:
      available.toLocaleString("en-US") +
      " of " +
      total.toLocaleString("en-US") +
      " MiB available",
  };
}

function point(
  rule: Rule,
  history: History,
  reference: Version | undefined,
): Point {
  const v = history.versions[0],
    check = history.assessment;
  const revision = v?.latest_revision ?? v?.revision ?? "";
  const observed = v?.last_observed ?? "";
  const result = (status: Status, evidence: string) => ({
    revision,
    observed,
    status,
    evidence,
  });
  if (!v || !check)
    return result("Unknown", "No assessed observation in this window.");
  const age = Date.parse(check.assessed_at) - Date.parse(observed);
  if (!Number.isFinite(age) || age < -5000)
    return result("Unknown", "Check the source clock.");
  if (
    (rule.key !== "cpu" && check[rule.key] === "incomplete") ||
    (rule.key === "cpu" && history.partial)
  )
    return result(
      "Partial",
      "The history limit prevents a reliable comparison.",
    );
  if (age >= 120000)
    return result("Unknown", "Reading is at least two minutes old.");
  if (rule.key === "cpu") {
    const actual = cpu(v),
      expected = cpu(reference);
    if (!actual)
      return result("Unknown", "CPU details missing from the latest sample.");
    if (!expected || (reference?.revision === revision && v.samples === 1))
      return history.versions[1]
        ? result("Unknown", "CPU details missing from the previous version.")
        : result(
            "Not applicable",
            "One observation only. Comparison needs a reference.",
          );
    return result(actual === expected ? "Pass" : "Fail", actual);
  }
  const status = check[rule.key];
  if (status !== "ok" && status !== "low")
    return result(
      "Unknown",
      status === "stale" ? "The reading is stale." : "No usable reading.",
    );
  const reading = capacity(rule.key, v, check.threshold_percent);
  // The owner service decides current capacity. Never promote missing or inconsistent evidence to a pass.
  if (reading.status !== (status === "low" ? "Fail" : "Pass"))
    return result("Unknown", "Capacity evidence is inconsistent.");
  return result(reading.status, reading.evidence);
}

function conclusive(point: Point) {
  return point.status === "Pass" || point.status === "Fail";
}

// Compare adjacent readings only. Missing evidence, ties and reporting gaps
// break continuity even if earlier evidence is still visible.
function capacityTrend(
  key: "memory" | "spool",
  current: Point,
  samples: CapacityReading[],
  threshold: number,
) {
  const readings = samples.map((v) => ({
    revision: v.revision,
    observed: v.observed_at,
    ...capacity(key, v, threshold),
  }));
  let previous = current;
  let prior: Point | undefined;
  let failedBefore = false;
  for (const reading of readings) {
    const elapsed =
      Date.parse(previous.observed) - Date.parse(reading.observed);
    if (
      !conclusive(previous) ||
      !conclusive(reading) ||
      !(elapsed > 0 && elapsed < 120000)
    )
      break;
    prior ??= reading;
    failedBefore ||= reading.status === "Fail";
    previous = reading;
  }
  return { readings, prior, failedBefore };
}

export function assess(history: History, last?: Assessment): Assessment {
  if (!history.source || history.source !== last?.source) last = undefined;
  const [v, older] = history.versions;
  const threshold = history.assessment?.threshold_percent;
  const reference =
    last?.reference ??
    (!history.partial && cpu(older)
      ? older
      : !history.partial && !older && v?.samples > 1 && cpu(v)
        ? v
        : undefined);
  const findings = rules.map((rule): Finding => {
    const current = point(rule, history, reference);
    const trend =
      rule.key !== "cpu" && history.prior_capacity && threshold
        ? capacityTrend(rule.key, current, history.prior_capacity, threshold)
        : undefined;
    const old = trend
      ? undefined
      : last?.findings.find((f) => f.rule.key === rule.key);
    let prior: Point | undefined;
    if (trend) {
      prior = trend.prior;
    } else if (old) {
      if (old.current.revision === current.revision) prior = old.prior;
      else if (
        conclusive(old.current) &&
        Date.parse(current.observed) > Date.parse(old.current.observed)
      )
        prior = old.current;
    } else if (
      older &&
      threshold &&
      Date.parse(current.observed) > Date.parse(older.last_observed) &&
      !history.partial &&
      rule.key !== "cpu"
    ) {
      const reading = capacity(rule.key, older, threshold);
      if (reading.status !== "Unknown")
        prior = {
          revision: older.latest_revision ?? older.revision,
          observed: older.last_observed,
          ...reading,
        };
    }
    let transition: Finding["transition"] = null;
    if (current.status === "Pass" && prior?.status === "Fail")
      transition = "Resolved";
    if (current.status === "Fail" && prior?.status === "Fail")
      transition = "Ongoing";
    if (current.status === "Fail" && prior?.status === "Pass")
      transition =
        old?.current.revision === current.revision
          ? old.transition
          : trend?.failedBefore || old?.failedBefore
            ? "Regressed"
            : "New finding";
    return {
      rule,
      current,
      readings: trend?.readings,
      prior,
      transition,
      failedBefore: Boolean(
        trend?.failedBefore ||
        old?.failedBefore ||
        current.status === "Fail" ||
        prior?.status === "Fail",
      ),
    };
  });
  const latestCPU = findings[0].current;
  return {
    source: history.source,
    findings,
    reference:
      reference ?? (latestCPU.status === "Not applicable" ? v : undefined),
  };
}
