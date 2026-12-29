/** Privacy-limited event contract shared by the browser, Node and offline reader. */
export type Scope = {
  project: number;
  environment: "production" | "staging" | "development";
  release: string;
  runtime: "browser" | "node" | "php";
};
export type Fault =
  "TypeError" | "RangeError" | "SyntaxError" | "Timeout" | "Exception";
type Frame = [symbol: number, line: number];
export type Signal =
  | { kind: "error"; fault: Fault; frames: Frame[] }
  | { kind: "span"; ms: number; category: "http" | "db" | "render" | "work" }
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
        [
          "TypeError",
          "RangeError",
          "SyntaxError",
          "Timeout",
          "Exception",
        ].includes(row.fault) &&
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
    case "span":
      fields.push("ms", "category");
      ok =
        integer(row.ms, 86400000, 0) &&
        ["http", "db", "render", "work"].includes(row.category);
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
    !["node", "browser", "php"].includes(row.runtime) ||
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
  function record(operation: number, signal: Signal, trace?: string) {
    try {
      const row = decode({
        ...signal,
        project,
        environment,
        release,
        runtime,
        at: Date.now(),
        operation,
        ...(trace === undefined ? {} : { trace }),
      });
      // Frames are pairs of numbers. Rebuild them so custom serialization cannot add data.
      const clean =
        row.kind === "error"
          ? { ...row, frames: Array.from(row.frames, (f) => [f[0], f[1]]) }
          : row;
      if (sink(JSON.stringify(clean) + "\n") === true) {
        accepted++;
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
  ) {
    const before = performance.now();
    let ended = false;
    return () => {
      if (ended) return false;
      ended = true;
      return record(
        operation,
        { kind: "span", category, ms: Math.round(performance.now() - before) },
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
  return { record, start, exception, counts: () => ({ accepted, dropped }) };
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
        // Stable across deployments and line-number drift. Never group different top symbols.
        const id = [
          row.runtime,
          row.operation,
          row.fault,
          row.frames[0]?.[0] ?? 0,
        ].join("-");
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
