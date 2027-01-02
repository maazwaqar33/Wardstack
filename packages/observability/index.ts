import { spanFactory } from "./traceLink.ts";
export type { TraceLink } from "./traceLink.ts";
/** Privacy-limited event contract shared by the adapters and offline reader. */
const runtimes = Object.freeze(["browser", "node", "php", "go"] as const);
export type Scope = {
  project: number;
  environment: "production" | "staging" | "development";
  release: string;
  runtime: (typeof runtimes)[number];
};
export const faultNames = Object.freeze([
  "TypeError",
  "RangeError",
  "SyntaxError",
  "Timeout",
  "Exception",
  "Http4xx",
  "Http5xx",
  "RequestFailed",
] as const);
export type Fault = (typeof faultNames)[number];
type Frame = [symbol: number, line: number];
export type Signal =
  | { kind: "error"; fault: Fault; frames: Frame[] }
  | {
      kind: "span";
      ms: number;
      category: "http" | "db" | "render" | "work";
      span?: string;
      parent?: string;
    }
  | {
      kind: "profile";
      mode: "transaction" | "continuous";
      stack: number[];
      samples: number;
      intervalUs: number;
    }
  | { kind: "uptime" | "job"; ms: number; ok: boolean }
  | { kind: "log"; level: "info" | "warn" | "error"; code: number }
  | { kind: "deploy" };
export type Event = Scope &
  Signal & {
    at: number;
    operation: number;
    trace?: string;
  };

function integer(value: unknown, max: number, min = 1) {
  return (
    Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max
  );
}

function spanID(value: unknown) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{16}$/.test(value) &&
    !/^0+$/.test(value)
  );
}

// Reject the entire input on unexpected fields. Never include raw values in errors.
export function decode(input: unknown): Event {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("Invalid event");
  const row = input as Event;
  const fields = [
    "project",
    "environment",
    "release",
    "runtime",
    "operation",
    "kind",
    "at",
  ];
  if ("trace" in row) fields.push("trace");
  let ok = false;
  switch (row.kind) {
    case "error":
      fields.push("fault", "frames");
      ok =
        faultNames.includes(row.fault) &&
        Array.isArray(row.frames) &&
        row.frames.length <= 12 &&
        Array.from(row.frames).every(
          (f) =>
            Array.isArray(f) &&
            f.length === 2 &&
            integer(f[0], 65535) &&
            integer(f[1], 10000000),
        );
      break;
    case "profile":
      fields.push("mode", "stack", "samples", "intervalUs");
      ok =
        ((row.mode === "transaction" && "trace" in row) ||
          (row.mode === "continuous" && !("trace" in row))) &&
        integer(row.samples, 65535) &&
        integer(row.intervalUs, 1000000) &&
        Array.isArray(row.stack) &&
        integer(row.stack.length, 32) &&
        Array.from(row.stack).every((id) => integer(id, 65535));
      break;
    case "span":
      fields.push("ms", "category");
      ok =
        integer(row.ms, 86400000, 0) &&
        ["http", "db", "render", "work"].includes(row.category);
      if ("span" in row) {
        fields.push("span");
        ok = ok && "trace" in row && spanID(row.span);
      }
      if ("parent" in row) {
        fields.push("parent");
        ok =
          ok && "span" in row && spanID(row.parent) && row.span !== row.parent;
      }
      break;
    case "job":
    case "uptime":
      fields.push("ms", "ok");
      ok = integer(row.ms, 86400000, 0) && typeof row.ok === "boolean";
      break;
    case "log":
      fields.push("code", "level");
      ok =
        integer(row.code, 65535) &&
        ["info", "warn", "error"].includes(row.level);
      break;
    case "deploy":
      ok = !("trace" in row);
  }
  if (
    !ok ||
    Object.keys(row).length !== fields.length ||
    !fields.every((k) => Object.hasOwn(row, k)) ||
    !integer(row.project, 65535) ||
    !integer(row.operation, 65535) ||
    !integer(row.at, 4102444799999, 946684800000) ||
    !["production", "staging", "development"].includes(row.environment) ||
    !runtimes.includes(row.runtime) ||
    (row.runtime === "go" &&
      (row.kind === "profile" ||
        "span" in row ||
        ((row.kind === "job" || row.kind === "uptime") && "trace" in row))) ||
    typeof row.release !== "string" ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(row.release) ||
    ("trace" in row &&
      (typeof row.trace !== "string" ||
        !/^[a-f0-9]{32}$/.test(row.trace) ||
        /^0+$/.test(row.trace)))
  )
    throw Error("Invalid event");
  return row;
}

/** No global hooks, persistence or network requests. Supply an approved local sink. */
export function monitor(scope: Scope, sink: (line: string) => boolean) {
  const { project, environment, release, runtime } = scope;
  let accepted = 0;
  let dropped = 0;
  let lastAttempt: number | null = null;
  let lastAccepted: number | null = null;
  function record(operation: number, signal: Signal, trace?: string) {
    try {
      const at = Date.now();
      lastAttempt = at;
      const row = decode({
        ...signal,
        project,
        environment,
        release,
        runtime,
        at,
        operation,
        ...(trace === undefined ? {} : { trace }),
      });
      // Frames are pairs of numbers. Rebuild them so custom serialization cannot add data.
      const clean =
        row.kind === "error"
          ? { ...row, frames: Array.from(row.frames, (f) => [f[0], f[1]]) }
          : row.kind === "profile"
            ? { ...row, stack: Array.from(row.stack) }
            : row;
      if (sink(JSON.stringify(clean) + "\n") === true) {
        accepted++;
        lastAccepted = at;
        return true;
      }
    } catch {
      // Diagnostics must never interrupt the host operation.
    }
    dropped++;
    return false;
  }
  function start(
    operation: number,
    category: "http" | "db" | "work" | "render",
    trace?: string,
    link?: { span: string; parent?: string },
  ) {
    const before = performance.now();
    let ended = false;
    return () => {
      if (ended) return false;
      ended = true;
      return record(
        operation,
        {
          ...link,
          kind: "span",
          category,
          ms: Math.round(performance.now() - before),
        },
        trace,
      );
    };
  }
  function exception(
    operation: number,
    error: unknown,
    frames: Frame[] = [],
    trace?: string,
  ) {
    try {
      const fault =
        error instanceof TypeError
          ? "TypeError"
          : error instanceof RangeError
            ? "RangeError"
            : error instanceof SyntaxError
              ? "SyntaxError"
              : "Exception";
      return record(operation, { kind: "error", fault, frames }, trace);
    } catch {
      dropped++;
      return false;
    }
  }
  return {
    record,
    start,
    exception,
    counts: () => ({ accepted, dropped, lastAttempt, lastAccepted }),
  };
}

export type Issue = {
  id: string;
  fault: Fault;
  operation: number;
  runtime: Scope["runtime"];
  count: number;
  first: number;
  last: number;
  frames: Frame[];
  release: string;
  trace?: string;
};

// Stable across deployments and line-number drift. Keep grouping identical in every report.
export function issueID(row: Extract<Event, { kind: "error" }>) {
  return [row.runtime, row.operation, row.fault, row.frames[0]?.[0] ?? 0].join(
    "-",
  );
}

// Parse the stable grouping key with the same bounds used by decode.
// A zero top symbol means the observation supplied no frames.
export function parseIssueID(value: unknown) {
  if (typeof value !== "string" || value.length > 64) return null;
  const parts = value.split("-");
  if (parts.length !== 4) return null;
  const [runtime, operation, fault, symbol] = parts;
  const knownRuntime = runtimes.find((item) => item === runtime);
  const knownFault = faultNames.find((item) => item === fault);
  const op = Number(operation),
    frame = Number(symbol);
  if (
    !knownRuntime ||
    !knownFault ||
    !integer(op, 65535) ||
    String(op) !== operation ||
    !integer(frame, 65535, 0) ||
    String(frame) !== symbol
  )
    return null;
  return {
    runtime: knownRuntime,
    operation: op,
    fault: knownFault,
    symbol: frame,
  };
}

export function report(events: readonly Event[]) {
  if (events.length > 10000) throw Error("Batch too large");
  const issues = new Map<string, Issue>();
  const times = new Map<string, number[]>();
  const checks = new Map<
    string,
    {
      kind: "uptime" | "job";
      operation: number;
      total: number;
      failed: number;
      last: number;
      ok: boolean;
      ms: number;
      recovered: number | null;
    }
  >();
  const deployments: Event[] = [];
  const logs: Event[] = [];
  const traces = new Map<string, Event[]>();
  const rows = events.map(decode).sort((a, b) => a.at - b.at);
  const first = rows[0];
  for (const row of rows) {
    if (row.project !== first.project || row.environment !== first.environment)
      throw Error("Mixed scope");
    if (row.trace) {
      const trace = traces.get(row.trace) ?? [];
      trace.push(row);
      traces.set(row.trace, trace);
    }
    switch (row.kind) {
      case "deploy":
        deployments.push(row);
        break;
      case "log":
        logs.push(row);
        break;
      case "error": {
        const id = issueID(row);
        const previous = issues.get(id);
        issues.set(id, {
          id,
          runtime: row.runtime,
          operation: row.operation,
          fault: row.fault,
          count: (previous?.count ?? 0) + 1,
          first: previous?.first ?? row.at,
          last: row.at,
          release: row.release,
          trace: row.trace,
          frames: row.frames,
        });
        break;
      }
      case "span": {
        const key = [row.runtime, row.operation, row.category].join("/");
        const values = times.get(key) ?? [];
        values.push(row.ms);
        times.set(key, values);
        break;
      }
      case "job":
      case "uptime": {
        const key = [row.kind, row.operation].join("/");
        const prior = checks.get(key);
        checks.set(key, {
          kind: row.kind,
          operation: row.operation,
          total: (prior?.total ?? 0) + 1,
          failed: (prior?.failed ?? 0) + Number(!row.ok),
          last: row.at,
          ok: row.ok,
          ms: row.ms,
          recovered: !row.ok
            ? null
            : prior?.ok === false
              ? row.at
              : (prior?.recovered ?? null),
        });
      }
    }
  }
  const timings = Array.from(times, ([key, values]) => {
    values.sort((a, b) => a - b);
    return {
      key,
      count: values.length,
      p50: values[Math.ceil(values.length * 0.5) - 1],
      p95: values[Math.ceil(values.length * 0.95) - 1],
    };
  });
  return {
    project: first?.project ?? null,
    environment: first?.environment ?? null,
    count: rows.length,
    first: first?.at ?? null,
    last: rows.at(-1)?.at ?? null,
    issues: Array.from(issues.values()).sort((a, b) => b.last - a.last),
    timings,
    checks: Array.from(checks.values()),
    deployments,
    logs,
    traces: Object.fromEntries(traces),
  };
}

export type MonitorPolicy = {
  kind: "job" | "uptime";
  operation: number;
  intervalMs: number;
  graceMs: number;
  timeoutMs: number;
  route: number;
  escalateMs: number;
  escalateRoute: number;
  maintenance: [start: number, end: number][];
};

export type ReliabilityPolicy = Pick<Scope, "project" | "environment"> & {
  asOf: number;
  monitors: MonitorPolicy[];
};

type Check = Extract<Event, { kind: "job" | "uptime" }>;
type Cause = "missed" | "failure" | "timeout";
type OutageEvidence =
  | {
      kind: "gap";
      at: number;
      through: number;
      count: number;
      previous: number;
    }
  | {
      kind: "failure" | "timeout" | "recovery";
      at: number;
      ms: number;
      release: string;
    };
type Outage = {
  evidence: OutageEvidence[];
  start: number;
  cause: Cause;
  failures: number;
  missed: number;
  recovered: number | null;
};
type Decision = {
  id: string;
  action: "open" | "escalate" | "recover";
  at: number;
  route: number;
};

function exactFields(value: unknown, fields: string[]) {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}

const instant = (n: number) => integer(n, 4102444799999, 946684800000);
function validatePolicy(policy: ReliabilityPolicy) {
  const invalid = new Error("Invalid reliability policy");
  if (
    !exactFields(policy, ["project", "environment", "asOf", "monitors"]) ||
    !integer(policy.project, 65535) ||
    !["production", "staging", "development"].includes(policy.environment) ||
    !instant(policy.asOf) ||
    !Array.isArray(policy.monitors) ||
    !integer(policy.monitors.length, 32)
  )
    throw invalid;
  const keys = new Set<string>();
  for (const p of policy.monitors) {
    if (
      !exactFields(p, [
        "kind",
        "operation",
        "intervalMs",
        "graceMs",
        "timeoutMs",
        "maintenance",
        "route",
        "escalateMs",
        "escalateRoute",
      ]) ||
      !["uptime", "job"].includes(p.kind) ||
      !integer(p.operation, 65535) ||
      !integer(p.intervalMs, 31 * 86400000, 1000) ||
      !integer(p.graceMs, p.intervalMs - 1, 0) ||
      !integer(p.timeoutMs, 86400000) ||
      !integer(p.escalateMs, 31 * 86400000) ||
      !integer(p.route, 65535) ||
      !integer(p.escalateRoute, 65535) ||
      p.route === p.escalateRoute ||
      !Array.isArray(p.maintenance) ||
      p.maintenance.length > 16
    )
      throw invalid;
    const key = p.kind + "/" + p.operation;
    if (keys.has(key)) throw invalid;
    keys.add(key);
    let until = 0;
    for (const window of p.maintenance) {
      if (
        !Array.isArray(window) ||
        window.length !== 2 ||
        !instant(window[0]) ||
        !instant(window[1]) ||
        window[0] < until ||
        window[1] <= window[0]
      )
        throw invalid;
      until = window[1];
    }
  }
}

// Maintenance mutes notices, not evidence. A condition that clears before
// its opening notice is eligible never generates an orphan recovery.
function decisions(
  policy: ReliabilityPolicy,
  p: MonitorPolicy,
  outage: Outage,
) {
  const notices: Decision[] = [];
  function eligible(at: number) {
    for (const [start, end] of p.maintenance) {
      if (at >= start && at < end) at = end;
    }
    return at;
  }
  function emit(action: Decision["action"], at: number, route: number) {
    const id = [
      policy.project,
      policy.environment,
      p.kind,
      p.operation,
      outage.start,
      action,
      route,
    ].join("/");
    notices.push({ id, action, at, route });
  }
  const active = (at: number) =>
    at <= policy.asOf && (outage.recovered === null || at < outage.recovered);
  const first = eligible(outage.start);
  if (active(first)) {
    emit("open", first, p.route);
    const next = eligible(first + p.escalateMs);
    const escalated = active(next);
    if (escalated) emit("escalate", next, p.escalateRoute);
    if (outage.recovered !== null) {
      const recovered = eligible(outage.recovered);
      if (recovered <= policy.asOf) {
        emit("recover", recovered, p.route);
        if (escalated) emit("recover", recovered, p.escalateRoute);
      }
    }
  }
  return notices;
}

function evaluateMonitor(
  policy: ReliabilityPolicy,
  p: MonitorPolicy,
  checks: Check[],
) {
  const outages: Outage[] = [];
  let last: Check | undefined;
  let open: Outage | undefined;
  let missed = 0;
  function begin(start: number, cause: Cause) {
    if (!open) {
      open = {
        start,
        cause,
        failures: 0,
        missed: 0,
        recovered: null,
        evidence: [],
      };
      outages.push(open);
    }
    return open;
  }
  // Count even very long gaps arithmetically. A check right at the end
  // of grace is timely, one millisecond later records a missed deadline.
  function gap(until: number) {
    if (!last) return 0;
    const first = last.at + p.intervalMs + p.graceMs + 1;
    if (until < first) return 0;
    const count = 1 + Math.floor((until - first) / p.intervalMs);
    const incident = begin(first, "missed");
    incident.missed += count;
    incident.evidence.push({
      kind: "gap",
      at: first,
      through: first + (count - 1) * p.intervalMs,
      count,
      previous: last.at,
    });
    missed += count;
    return count;
  }
  for (const row of checks) {
    if (last?.at === row.at) {
      if (last.ms !== row.ms || last.ok !== row.ok)
        throw Error("Conflicting check");
      continue;
    }
    gap(row.at);
    if (!row.ok || row.ms > p.timeoutMs) {
      const kind = row.ok ? "timeout" : "failure";
      const incident = begin(row.at, kind);
      incident.failures++;
      incident.evidence.push({
        kind,
        at: row.at,
        ms: row.ms,
        release: row.release,
      });
    } else if (open) {
      open.recovered = row.at;
      open.evidence.push({
        kind: "recovery",
        at: row.at,
        ms: row.ms,
        release: row.release,
      });
      open = undefined;
    }
    last = row;
  }
  const overdue = gap(policy.asOf) > 0;
  const status = !last
    ? "unknown"
    : overdue
      ? "overdue"
      : !last.ok
        ? "failed"
        : last.ms > p.timeoutMs
          ? "timeout"
          : "healthy";
  return {
    kind: p.kind,
    operation: p.operation,
    status,
    last: last?.at ?? null,
    deadline: last ? last.at + p.intervalMs + p.graceMs : null,
    inMaintenance: p.maintenance.some(
      ([start, end]) => policy.asOf >= start && policy.asOf < end,
    ),
    missed,
    outages: outages.map((outage) => ({
      ...outage,
      decisions: decisions(policy, p, outage),
    })),
  };
}

/** Deterministic passive evaluation. No automatic probing or delivery. */
export function reliability(
  events: readonly Event[],
  policy: ReliabilityPolicy,
) {
  validatePolicy(policy);
  if (events.length > 10000) throw Error("Batch too large");
  const groups = new Map<string, Check[]>();
  for (const event of events) {
    const row = decode(event);
    if (
      row.project !== policy.project ||
      row.environment !== policy.environment ||
      row.at > policy.asOf
    )
      throw Error("Invalid evaluation scope");
    if (row.kind !== "uptime" && row.kind !== "job") continue;
    const key = row.kind + "/" + row.operation;
    const checks = groups.get(key) ?? [];
    checks.push(row);
    groups.set(key, checks);
  }
  const monitors = policy.monitors.map((p) => {
    const checks = groups.get(p.kind + "/" + p.operation) ?? [];
    return evaluateMonitor(
      policy,
      p,
      checks.sort((a, b) => a.at - b.at),
    );
  });
  return {
    project: policy.project,
    environment: policy.environment,
    asOf: policy.asOf,
    monitors,
  };
}

export const captureKinds = [
  "error",
  "span",
  "profile",
  "log",
  "uptime",
  "job",
  "deploy",
] as const;
export type CapturePolicy = Scope & {
  service: number;
  approved: true;
  kinds: Signal["kind"][];
  samplePercent: number;
};

// A deployment-specific allowlist for an explicit adapter. Reuse this check
// at the receiving boundary with a policy from the operator, never the sender.
export function capturePolicy(value: CapturePolicy): CapturePolicy {
  if (
    !exactFields(value, [
      "project",
      "environment",
      "runtime",
      "release",
      "service",
      "approved",
      "kinds",
      "samplePercent",
    ]) ||
    value.approved !== true ||
    !integer(value.service, 65535) ||
    !integer(value.samplePercent, 100, 0) ||
    !Array.isArray(value.kinds) ||
    !integer(value.kinds.length, captureKinds.length) ||
    new Set(value.kinds).size !== value.kinds.length ||
    (value.runtime === "go" && value.kinds.includes("profile")) ||
    !Array.from(value.kinds).every((k) => captureKinds.includes(k))
  )
    throw Error("Invalid capture policy");
  const { project, environment, runtime, release, service, samplePercent } =
    value;
  decode({
    project,
    environment,
    runtime,
    release,
    operation: 1,
    at: Date.now(),
    kind: "deploy",
  });
  return {
    project,
    environment,
    runtime,
    release,
    service,
    samplePercent,
    approved: true,
    kinds: Array.from(value.kinds),
  };
}

export function permits(policy: CapturePolicy, row: Event) {
  return (
    policy.approved === true &&
    policy.project === row.project &&
    policy.environment === row.environment &&
    policy.release === row.release &&
    policy.runtime === row.runtime &&
    policy.kinds.includes(row.kind)
  );
}

export function projectMonitor(
  config: CapturePolicy,
  sink: (line: string) => boolean,
  canLink: () => boolean = () => true,
) {
  const policy = capturePolicy(config);
  let disabled = false,
    suppressed = 0,
    sampledOut = 0;
  const app = monitor(policy, (line) => {
    const event = decode(JSON.parse(line));
    if (disabled || !permits(policy, event)) {
      suppressed++;
      return false;
    }
    // Keep complete traces together. Scheduled check-ins and deployment
    // markers must never be randomly omitted from schedule calculations.
    if (
      event.kind !== "deploy" &&
      event.kind !== "uptime" &&
      event.kind !== "job"
    ) {
      const fraction = event.trace
        ? parseInt(event.trace.slice(0, 8), 16) / 4294967296
        : Math.random();
      if (fraction * 100 >= policy.samplePercent) {
        sampledOut++;
        return false;
      }
    }
    return sink(line);
  });
  return {
    ...app,
    linkedSpan: spanFactory(
      policy,
      app,
      () => !disabled && canLink() === true && !disabled,
    ),
    revoke() {
      disabled = true;
    },
    counts: () => ({ ...app.counts(), suppressed, sampledOut, disabled }),
  };
}
