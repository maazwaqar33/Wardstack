import {
  validVital,
  vitalPolicy,
  type VitalPolicy,
  type VitalReading,
} from "./browserVitals.ts";
export type { VitalReading } from "./browserVitals.ts";
import { decode, issueID, type Event, type Scope } from "./index.ts";
import { operationalSignals } from "./operations.ts";
import { serviceInterval } from "./serviceAlerts.ts";

type Alias = [id: number, label: string];
type Original = { artifact: string; line: number };
type Position = [
  symbol: number,
  reported: number,
  artifact: string,
  original: number,
];
type Book = Pick<Scope, "runtime" | "release"> & {
  symbols: Alias[];
  logs: Alias[];
  locations?: Position[];
};
export type DiagnosticWindow = Pick<Scope, "project" | "environment"> & {
  from: number;
  to: number;
  books: Book[];
};

function exact(value: unknown, keys: string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}
function validID(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= 65535;
}

function validLine(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= 10_000_000;
}
function validLabel(value: unknown): value is string {
  return (
    typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(value)
  );
}
function loadBooks(window: DiagnosticWindow) {
  const invalid = new Error("Invalid diagnostic window");
  if (
    !exact(window, ["project", "environment", "from", "to", "books"]) ||
    !validID(window.project) ||
    !["development", "staging", "production"].includes(window.environment) ||
    !Number.isSafeInteger(window.from) ||
    !Number.isSafeInteger(window.to) ||
    window.from < 946684800000 ||
    window.to > 4102444800000 ||
    window.to - window.from < 60000 ||
    window.to - window.from > 31 * 86400000 ||
    !Array.isArray(window.books) ||
    window.books.length > 32
  )
    throw invalid;
  const books = new Map<
    string,
    {
      symbols: Map<number, string>;
      ambiguous: Set<string>;
      logs: Map<number, string>;
      locations: Map<string, Original>;
    }
  >();
  function aliases(pairs: Alias[]) {
    if (!Array.isArray(pairs) || pairs.length > 256) throw invalid;
    const labels = new Map<number, string>();
    for (const pair of pairs) {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !validID(pair[0]) ||
        labels.has(pair[0]) ||
        !validLabel(pair[1])
      )
        throw invalid;
      labels.set(pair[0], pair[1]);
    }
    return labels;
  }
  for (const book of window.books) {
    if (
      (!exact(book, ["runtime", "release", "symbols", "logs"]) &&
        !exact(book, ["runtime", "release", "symbols", "logs", "locations"])) ||
      !["browser", "node", "php", "go"].includes(book.runtime) ||
      typeof book.release !== "string" ||
      !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(book.release)
    )
      throw invalid;
    const key = book.release + "/" + book.runtime;
    if (books.has(key)) throw invalid;
    const symbols = aliases(book.symbols);
    const seen = new Set<string>(),
      ambiguous = new Set<string>();
    for (const label of symbols.values()) {
      if (seen.has(label)) ambiguous.add(label);
      seen.add(label);
    }
    const locations = new Map<string, Original>();
    if (Object.hasOwn(book, "locations")) {
      const entries = book.locations;
      if (!Array.isArray(entries) || entries.length > 256) throw invalid;
      for (const entry of entries) {
        if (!Array.isArray(entry) || entry.length !== 4) throw invalid;
        const [symbol, reported, artifact, line] = entry;
        if (
          !symbols.has(symbol) ||
          !validLine(reported) ||
          !validLabel(artifact) ||
          !validLine(line)
        )
          throw invalid;
        const position = symbol + "/" + reported;
        if (locations.has(position)) throw invalid;
        locations.set(position, { artifact, line });
      }
    }
    books.set(key, {
      symbols,
      ambiguous,
      locations,
      logs: aliases(book.logs),
    });
  }
  return books;
}

type Cause = Pick<Event, "at" | "operation" | "runtime"> & {
  fault: Extract<Event, { kind: "error" }>["fault"];
  symbol: number | null;
  label: string | null;
  line: number | null;
  original?: Original;
};
type Occurrence = {
  operation: number;
  runtime: Scope["runtime"];
  causes: Cause[];
  at: number;
  release: string;
  trace?: string;
  frames: {
    symbol: number;
    line: number;
    label: string | null;
    original?: Original;
  }[];
};
type Group = {
  id: string;
  first: number;
  last: number;
  trend: number[];
  occurrences: Occurrence[];
  releases: Map<
    string,
    { release: string; first: number; last: number; count: number }
  >;
};
type ObservedChecks = {
  kind: "uptime" | "job";
  operation: number;
  runtime: Scope["runtime"];
  total: number;
  failed: number;
};
type FrameCoverage = {
  runtime: Scope["runtime"];
  mapped: number;
  labelOnly: number;
  unknown: number;
  missingStacks: number;
  latestGap: string | null;
};
type Release = {
  release: string;
  first: number;
  last: number;
  deployments: number[];
  errors: number;
  frameCoverage: Map<string, FrameCoverage>;
  checks: Map<string, ObservedChecks>;
};

type Span = Extract<Event, { kind: "span" }>;
type Stack = Extract<Event, { kind: "profile" }>;
type Branch = {
  symbol: number;
  label: string | null;
  inclusiveUs: number;
  selfUs: number;
  children: Map<number, Branch>;
};

function profile(
  stacks: Stack[],
  book?: { symbols: Map<number, string>; ambiguous: Set<string> },
  requests: Span[] = [],
) {
  const { runtime, operation, release, mode, trace } = stacks[0];
  const first = stacks[0].at,
    last = stacks[stacks.length - 1].at;
  const matches = requests.filter(
    (span) =>
      span.category === "http" &&
      span.runtime === runtime &&
      span.operation === operation &&
      span.release === release &&
      span.at - span.ms <= first &&
      span.at >= last,
  );
  const request =
    matches.length === 1 ? { at: matches[0].at, ms: matches[0].ms } : null;
  const roots = new Map<number, Branch>();
  const intervals = new Set<number>();
  let totalUs = 0,
    samples = 0;
  for (const row of stacks) {
    const weight = row.samples * row.intervalUs;
    intervals.add(row.intervalUs);
    totalUs += weight;
    samples += row.samples;
    let level = roots;
    for (const [i, symbol] of row.stack.entries()) {
      let node = level.get(symbol);
      if (!node) {
        node = {
          symbol,
          label: book?.symbols.get(symbol) ?? null,
          inclusiveUs: 0,
          selfUs: 0,
          children: new Map(),
        };
        level.set(symbol, node);
      }
      node.inclusiveUs += weight;
      if (i === row.stack.length - 1) node.selfUs += weight;
      level = node.children;
    }
  }
  // Flatten in preorder so each stack prefix has one contiguous horizontal
  // range. Self time occupies the unused space above a parent's children.
  const frames: (Omit<Branch, "children"> & {
    ambiguous: boolean;
    depth: number;
    offsetUs: number;
  })[] = [];
  function walk(level: Map<number, Branch>, offsetUs: number, depth: number) {
    const ordered = Array.from(level.values()).sort(
      (a, b) => b.inclusiveUs - a.inclusiveUs || a.symbol - b.symbol,
    );
    for (const { children, ...frame } of ordered) {
      frames.push({
        ...frame,
        ambiguous: !!frame.label && !!book?.ambiguous.has(frame.label),
        depth,
        offsetUs,
      });
      walk(children, offsetUs, depth + 1);
      offsetUs += frame.inclusiveUs;
    }
  }
  walk(roots, 0, 0);
  return {
    runtime,
    operation,
    release,
    mode,
    trace,
    totalUs,
    samples,
    intervalsUs: Array.from(intervals),
    request,
    frames,
  };
}

export type ServiceObservation = { service: number; ok: boolean | null };

type Interval = {
  at: number;
  ms: number;
  parent?: string;
  span?: string;
  outsideParent: boolean;
};

// Merge intervals before counting time. Overlapping work contributes once,
// even when a parent and several children run concurrently.
export function traceCoverage(rows: readonly Interval[]) {
  const ids = new Set(rows.map((row) => row.span).filter(Boolean));
  const intervals = Array.from(rows).sort(
    (a, b) => a.at - a.ms - (b.at - b.ms),
  );
  let end = intervals.length ? intervals[0].at - intervals[0].ms : 0;
  const start = end;
  let gaps = 0,
    unobservedMs = 0,
    longestGapMs = 0,
    missingLinks = 0,
    outside = 0,
    unlinked = 0;
  for (const row of intervals) {
    const gap = row.at - row.ms - end;
    if (gap > 0) {
      gaps++;
      unobservedMs += gap;
      longestGapMs = Math.max(longestGapMs, gap);
    }
    end = Math.max(end, row.at);
    if (row.parent && !ids.has(row.parent)) missingLinks++;
    if (!row.span) unlinked++;
    if (row.outsideParent && row.parent && ids.has(row.parent)) outside++;
  }
  return {
    spans: rows.length,
    elapsedMs: end - start,
    coveredMs: end - start - unobservedMs,
    unobservedMs,
    gaps,
    longestGapMs,
    missingLinks,
    outside,
    unlinked,
  };
}

// Index direct children once. Clip to the parent's recorded lifetime,
// then merge the children's ranges before subtracting their time.
export function childTiming(rows: readonly Interval[]) {
  const children = new Map<string, Interval[]>();
  for (const row of rows) {
    if (!row.parent) continue;
    const group = children.get(row.parent) ?? [];
    group.push(row);
    children.set(row.parent, group);
  }
  return rows
    .flatMap((row, index) => {
      const group = row.span ? children.get(row.span) : undefined;
      if (!group?.length) return [];
      const start = row.at - row.ms;
      let cursor = start,
        childMs = 0,
        longestMs = 0,
        offsetMs = 0,
        clipped = 0;
      function gap(end: number) {
        if (end - cursor > longestMs) {
          longestMs = end - cursor;
          offsetMs = cursor - start;
        }
      }
      for (const child of group.sort((a, b) => a.at - a.ms - (b.at - b.ms))) {
        const from = child.at - child.ms;
        if (from < start || child.at > row.at) clipped++;
        const left = Math.max(cursor, from),
          right = Math.min(row.at, child.at);
        if (right <= left) continue;
        gap(left);
        childMs += right - left;
        cursor = right;
      }
      gap(row.at);
      return [
        {
          index,
          children: group.length,
          childMs,
          remainingMs: row.ms - childMs,
          longestMs,
          offsetMs,
          clipped,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.longestMs - a.longestMs ||
        b.remainingMs - a.remainingMs ||
        a.index - b.index,
    );
}

function timeline(
  trace: string,
  spans: Span[],
  observations: ReadonlyMap<Event, ServiceObservation>,
) {
  const byID = new Map<string, Span>();
  for (const row of spans) {
    if (!row.span) continue;
    if (byID.has(row.span)) throw Error("Conflicting span ID");
    byID.set(row.span, row);
  }
  const start = Math.min(...spans.map((s) => s.at - s.ms));
  const end = Math.max(...spans.map((s) => s.at));
  const entries = spans.map((s) => {
    let depth = 0;
    let node = s;
    const seen = new Set<string>();
    while (node.parent && byID.has(node.parent)) {
      if (depth === 64 || seen.has(node.parent))
        throw Error("Invalid trace tree");
      seen.add(node.parent);
      node = byID.get(node.parent)!;
      depth++;
    }
    const observation = observations.get(s);
    if (
      observation !== undefined &&
      (!exact(observation, ["service", "ok"]) ||
        !validID(observation.service) ||
        (observation.ok !== null && typeof observation.ok !== "boolean"))
    )
      throw Error("Invalid service observation");
    const parent = s.parent ? byID.get(s.parent) : undefined;
    return {
      ...s,
      service: observation?.service ?? null,
      ok: observation?.ok ?? null,
      parentService: parent
        ? (observations.get(parent)?.service ?? null)
        : null,
      depth,
      missingParent: Boolean(node.parent),
      parentRelease: parent?.release ?? null,
      outsideParent:
        !!parent && (s.at > parent.at || s.at - s.ms < parent.at - parent.ms),
      offsetMs: s.at - s.ms - start,
    };
  });
  entries.sort((a, b) => a.offsetMs - b.offsetMs || a.depth - b.depth);
  return {
    trace,
    start,
    end,
    entries,
    coverage: traceCoverage(entries),
    childTiming: childTiming(entries),
  };
}

export function servicePath(
  row: ReturnType<typeof timeline>["entries"][number],
) {
  return [
    row.parent ? (row.parentService ?? "unknown") : "root",
    row.service,
    row.operation,
    row.category,
  ].join("/");
}

function serviceMetrics(
  timelines: ReturnType<typeof timeline>[],
  from: number,
  to: number,
) {
  const groups = new Map<
    string,
    {
      key: string;
      service: number;
      parent: number | null;
      root: boolean;
      operation: number;
      category: Span["category"];
      buckets: Map<number, { times: number[]; known: number; failed: number }>;
      times: number[];
      known: number;
      failed: number;
    }
  >();
  let unmapped = 0;
  for (const { entries } of timelines) {
    for (const row of entries) {
      if (row.service === null) {
        unmapped++;
        continue;
      }
      const root = !row.parent;
      const key = servicePath(row);
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          service: row.service,
          parent: row.parentService,
          root,
          operation: row.operation,
          category: row.category,
          buckets: new Map(),
          times: [],
          known: 0,
          failed: 0,
        };
        groups.set(key, group);
      }
      group.times.push(row.ms);
      const end =
        to - Math.floor((to - 1 - row.at) / serviceInterval) * serviceInterval;
      if (end - serviceInterval >= from) {
        const bucket = group.buckets.get(end) ?? {
          times: [] as number[],
          known: 0,
          failed: 0,
        };
        bucket.times.push(row.ms);
        if (row.ok !== null) bucket.known++;
        if (row.ok === false) bucket.failed++;
        group.buckets.set(end, bucket);
      }
      if (row.ok !== null) group.known++;
      if (row.ok === false) group.failed++;
    }
  }
  const routes = Array.from(groups.values(), ({ times, buckets, ...group }) => {
    times.sort((a, b) => a - b);
    const count = times.length;
    return {
      ...group,
      windows: Array.from(buckets, ([end, b]) => ({
        end,
        count: b.times.length,
        known: b.known,
        failed: b.failed,
        p95: b.times.sort((a, b) => a - b)[
          Math.ceil(b.times.length * 0.95) - 1
        ],
      })).sort((a, b) => a.end - b.end),
      count,
      p50: times[Math.ceil(count * 0.5) - 1],
      p95: times[Math.ceil(count * 0.95) - 1],
      failureRatio: group.known ? group.failed / group.known : null,
    };
  });
  return { from, to, unmapped, routes: routes.sort((a, b) => b.p95 - a.p95) };
}

// The explicit window fixes the same 24 bins for every group. Empty bins
// mean no error reports were supplied, not proof of service availability.
export function diagnostics(
  events: readonly Event[],
  window: DiagnosticWindow,
  links: ReadonlyMap<Event, Event> = new Map(),
  observations: ReadonlyMap<Event, ServiceObservation> = new Map(),
) {
  const books = loadBooks(window);
  if (events.length > 10000) throw Error("Batch too large");
  const releases = new Map<string, Release>();
  const groups = new Map<string, Group>();
  const spans = new Map<string, Span[]>();
  const stacks = new Map<string, Stack[]>();
  const requests = new Map<string, Span[]>();
  const requestKey = (row: Span | Stack) =>
    [row.trace, row.release, row.runtime, row.operation].join("/");
  let stackBudget = 50000;
  const logs: (Extract<Event, { kind: "log" }> & { label: string | null })[] =
    [];
  const { from, to, environment, project } = window;
  const rows = events.map(decode).sort((a, b) => a.at - b.at);
  // Only follow explicitly supplied edges between observations in this view.
  const included = new Set(rows);
  function causeChain(error: Event) {
    const causes: Cause[] = [];
    let current = error;
    while (links.has(current)) {
      const cause = links.get(current)!;
      if (!included.has(cause)) break;
      if (
        cause.kind !== "error" ||
        !current.trace ||
        current.trace !== cause.trace ||
        cause.release !== current.release ||
        cause.at >= current.at ||
        causes.length >= 4
      )
        throw Error("Invalid cause chain");
      const [symbol = null, line = null] = cause.frames[0] ?? [];
      const book = books.get(cause.release + "/" + cause.runtime);
      causes.push({
        at: cause.at,
        runtime: cause.runtime,
        operation: cause.operation,
        fault: cause.fault,
        symbol,
        line,
        original:
          symbol === null
            ? undefined
            : book?.locations.get(symbol + "/" + line),
        label: symbol === null ? null : (book?.symbols.get(symbol) ?? null),
      });
      current = cause;
    }
    return causes;
  }
  for (const row of rows) {
    if (
      row.project !== project ||
      row.environment !== environment ||
      row.at < from ||
      row.at >= to
    )
      throw Error("Outside diagnostic window");
    const { release, at, runtime, operation } = row;
    let summary = releases.get(release);
    if (!summary) {
      summary = {
        release,
        first: at,
        last: at,
        deployments: [],
        errors: 0,
        frameCoverage: new Map(),
        checks: new Map(),
      };
      releases.set(release, summary);
    }
    summary.last = at;
    const book = books.get(release + "/" + runtime);
    switch (row.kind) {
      case "span": {
        if (row.trace) {
          const list = spans.get(row.trace) ?? [];
          list.push(row);
          spans.set(row.trace, list);
          if (row.category === "http") {
            const key = requestKey(row),
              group = requests.get(key) ?? [];
            group.push(row);
            requests.set(key, group);
          }
        }
        break;
      }
      case "profile": {
        stackBudget -= row.stack.length;
        if (stackBudget < 0) throw Error("Too many profile frames");
        const key = [release, runtime, operation, row.trace ?? row.mode].join(
          "/",
        );
        const list = stacks.get(key) ?? [];
        list.push(row);
        stacks.set(key, list);
        break;
      }
      case "deploy":
        summary.deployments.push(at);
        break;
      case "job":
      case "uptime": {
        const key = [row.kind, runtime, operation].join("/");
        const c = summary.checks.get(key) ?? {
          kind: row.kind,
          runtime,
          operation,
          total: 0,
          failed: 0,
        };
        c.total++;
        if (!row.ok) c.failed++;
        summary.checks.set(key, c);
        break;
      }
      case "error": {
        summary.errors++;
        const id = issueID(row);
        let group = groups.get(id);
        if (!group) {
          group = {
            id,
            first: at,
            last: at,
            occurrences: [],
            trend: Array<number>(24).fill(0),
            releases: new Map(),
          };
          groups.set(id, group);
        }
        group.last = at;
        group.trend[Math.floor(((at - from) * 24) / (to - from))]++;
        const totals = group.releases.get(release) ?? {
          release,
          first: at,
          last: at,
          count: 0,
        };
        totals.count++;
        totals.last = at;
        group.releases.set(release, totals);
        const coverage: FrameCoverage = summary.frameCoverage.get(runtime) ?? {
          runtime,
          mapped: 0,
          labelOnly: 0,
          unknown: 0,
          missingStacks: 0,
          latestGap: null,
        };
        if (!row.frames.length) {
          coverage.missingStacks++;
          coverage.latestGap = id;
        }
        summary.frameCoverage.set(runtime, coverage);
        group.occurrences.push({
          operation: row.operation,
          runtime: row.runtime,
          causes: causeChain(row),
          at,
          release,
          trace: row.trace,
          frames: row.frames.map(([symbol, line]) => {
            const original = book?.locations.get(symbol + "/" + line);
            const label = book?.symbols.get(symbol) ?? null;
            if (original) coverage.mapped++;
            else {
              coverage.latestGap = id;
              if (label) coverage.labelOnly++;
              else coverage.unknown++;
            }
            return { symbol, line, original, label };
          }),
        });
        break;
      }
      case "log":
        logs.push({ ...row, label: book?.logs.get(row.code) ?? null });
    }
  }
  const timelines = Array.from(spans, ([id, entries]) =>
    timeline(id, entries, observations),
  );
  return {
    project,
    environment,
    from,
    to,
    timelines,
    services: serviceMetrics(timelines, from, to),
    signals: operationalSignals(rows, logs),
    profiles: Array.from(stacks.values(), (list) =>
      profile(
        list,
        books.get(list[0].release + "/" + list[0].runtime),
        list[0].trace ? requests.get(requestKey(list[0])) : undefined,
      ),
    ),
    releases: Array.from(releases.values(), (r) => ({
      ...r,
      frameCoverage: Array.from(r.frameCoverage.values()),
      checks: Array.from(r.checks.values(), (c) => ({
        ...c,
        failureRatio: c.failed / c.total,
      })),
    })),
    groups: Array.from(groups.values(), (g) => ({
      ...g,
      releases: Array.from(g.releases.values()),
      occurrences: g.occurrences.reverse(),
    })),
    logs,
  };
}

// Counts arrive already aggregated. Error events and uptime samples cannot
// supply a session denominator or distinguish crashes from handled failures.
export type SessionBucket = Pick<
  Scope,
  "project" | "environment" | "release"
> & {
  deployedAt: number;
  offsetMinutes: number;
  healthy: number;
  crashed: number;
  unknown: number;
};

export function releaseHealth(
  window: DiagnosticWindow,
  releases: { release: string; deployments: number[] }[],
  buckets: SessionBucket[],
  minutes: number,
) {
  const books = loadBooks(window);
  const invalid = new Error("Invalid release health summary");
  if (
    ![30, 60, 120].includes(minutes) ||
    !Array.isArray(buckets) ||
    buckets.length > 256 ||
    !Array.isArray(releases) ||
    releases.length > 256
  )
    throw invalid;
  const slot = 15 * 60000;
  const markers = new Map<string, number | null>();
  for (const { release, deployments } of releases) {
    if (
      markers.has(release) ||
      !Array.isArray(deployments) ||
      deployments.some(
        (time) =>
          !Number.isSafeInteger(time) ||
          time < window.from ||
          time >= window.to,
      )
    )
      throw invalid;
    markers.set(release, deployments.length ? Math.max(...deployments) : null);
  }
  const counts = new Map<string, SessionBucket>();
  for (const item of buckets) {
    if (
      !exact(item, [
        "project",
        "environment",
        "release",
        "deployedAt",
        "offsetMinutes",
        "healthy",
        "crashed",
        "unknown",
      ]) ||
      item.project !== window.project ||
      item.environment !== window.environment ||
      typeof item.release !== "string" ||
      !books.has(item.release + "/browser") ||
      !Number.isSafeInteger(item.deployedAt) ||
      markers.get(item.release) !== item.deployedAt ||
      !Number.isInteger(item.offsetMinutes) ||
      item.offsetMinutes < 0 ||
      item.offsetMinutes >= 120 ||
      item.offsetMinutes % 15 !== 0 ||
      item.deployedAt + item.offsetMinutes * 60000 + slot > window.to ||
      ![item.healthy, item.crashed, item.unknown].every(
        (count) => Number.isInteger(count) && count >= 0 && count <= 1000000000,
      )
    )
      throw invalid;
    const id = item.release + "/" + item.offsetMinutes;
    if (counts.has(id)) throw invalid;
    counts.set(id, item);
  }
  const results = Array.from(markers, ([release, at]) => {
    let healthy = 0,
      crashed = 0,
      unknown = 0,
      seen = 0;
    for (let offset = 0; offset < minutes; offset += 15) {
      const bucket = counts.get(release + "/" + offset);
      if (!bucket) continue;
      healthy += bucket.healthy;
      crashed += bucket.crashed;
      unknown += bucket.unknown;
      seen++;
    }
    const known = healthy + crashed;
    const status =
      at === null
        ? "No deployment marker"
        : at + minutes * 60000 > window.to
          ? "Window in progress"
          : seen < minutes / 15
            ? "Incomplete coverage"
            : unknown
              ? "Unknown outcomes"
              : !known
                ? "No sessions"
                : "Complete";
    return {
      release,
      at,
      seen,
      total: minutes / 15,
      healthy,
      crashed,
      unknown,
      known,
      status,
      ratio: known ? healthy / known : null,
    };
  }).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const [latest, previous] = results;
  const delta =
    latest?.status === "Complete" &&
    previous?.status === "Complete" &&
    latest.at! >= previous.at! + minutes * 60000
      ? (latest.ratio! - previous.ratio!) * 100
      : null;
  return {
    results: new Map(results.map((r) => [r.release, r])),
    latest: latest?.release,
    previous: previous?.release,
    delta,
  };
}

// Use the exact session counts for the decision, including the equality
// boundary. The percentage-point delta shown in the UI is rounded.
export function releaseRegression(
  health: ReturnType<typeof releaseHealth>,
  minimum: number,
  dropBasisPoints: number,
) {
  if (
    !Number.isSafeInteger(minimum) ||
    minimum < 1 ||
    minimum > 1_000_000_000 ||
    !Number.isInteger(dropBasisPoints) ||
    dropBasisPoints < 1 ||
    dropBasisPoints > 10000
  )
    throw Error("Invalid regression threshold");
  const latest = health.results.get(health.latest);
  const prior = health.results.get(health.previous);
  const hold = (reason: string) => ({ state: "hold" as const, reason });
  if (!latest || !prior) return hold("Two deployments required");
  for (const item of [latest, prior]) {
    if (item.status !== "Complete")
      return hold("v" + item.release + " · " + item.status);
  }
  if (health.delta === null) return hold("Deployment windows overlap");
  for (const item of [latest, prior]) {
    if (item.known < minimum)
      return hold(
        "v" +
          item.release +
          " · " +
          item.known +
          " of " +
          minimum +
          " sessions",
      );
  }
  const a = BigInt(latest.known),
    b = BigInt(prior.known);
  const difference = BigInt(prior.healthy) * a - BigInt(latest.healthy) * b;
  return difference * 10000n >= BigInt(dropBasisPoints) * a * b
    ? {
        state: "review" as const,
        reason: "Crash-free drop reached the threshold",
      }
    : { state: "clear" as const, reason: "Drop threshold not reached" };
}

export type AdoptionBucket = Pick<Scope, "project" | "environment"> & {
  start: number;
  total: number;
  unknown: number;
  counts: [release: string, sessions: number][];
};

// Compare the same wall-clock intervals for every browser release. Deployment-
// relative health buckets have different start times and cannot be reused.
export function releaseAdoption(
  window: DiagnosticWindow,
  buckets: readonly AdoptionBucket[],
  minutes: number,
) {
  loadBooks(window);
  const releases = window.books
    .filter((book) => book.runtime === "browser")
    .map((book) => book.release);
  const permitted = new Set(releases);
  const invalid = new Error("Invalid adoption summary");
  if (
    !Array.isArray(buckets) ||
    buckets.length > 256 ||
    ![30, 60, 120].includes(minutes) ||
    !releases.length
  )
    throw invalid;
  const slot = 15 * 60000;
  const intervals = new Map<number, AdoptionBucket>();
  function count(n: number) {
    return Number.isInteger(n) && n >= 0 && n <= 1_000_000_000;
  }
  for (const bucket of buckets) {
    if (
      !exact(bucket, [
        "project",
        "environment",
        "start",
        "total",
        "unknown",
        "counts",
      ]) ||
      bucket.project !== window.project ||
      bucket.environment !== window.environment ||
      !Number.isSafeInteger(bucket.start) ||
      bucket.start < window.from ||
      bucket.start + slot > window.to ||
      (window.to - bucket.start) % slot !== 0 ||
      intervals.has(bucket.start) ||
      !count(bucket.total) ||
      !count(bucket.unknown) ||
      !Array.isArray(bucket.counts) ||
      bucket.counts.length > releases.length
    )
      throw invalid;
    const seen = new Set<string>();
    for (const pair of bucket.counts) {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !permitted.has(pair[0]) ||
        seen.has(pair[0]) ||
        !count(pair[1])
      )
        throw invalid;
      seen.add(pair[0]);
    }
    intervals.set(bucket.start, bucket);
  }
  function summarize(end: number) {
    const start = end - minutes * 60000;
    const observed = new Map(
      releases.map((release) => [release, 0] as [string, number]),
    );
    let total = 0,
      unknown = 0,
      missing = 0,
      inconsistent = false;
    for (let at = start; at < end; at += slot) {
      const row = intervals.get(at);
      if (!row) {
        missing++;
        continue;
      }
      if (row.counts.length !== releases.length) missing++;
      total += row.total;
      unknown += row.unknown;
      let sum = row.unknown;
      for (const [release, value] of row.counts) {
        observed.set(release, observed.get(release)! + value);
        sum += value;
      }
      if (row.counts.length === releases.length && sum !== row.total)
        inconsistent = true;
    }
    const status = inconsistent
      ? "Totals disagree"
      : missing
        ? "Missing counts"
        : unknown
          ? "Unknown releases"
          : !total
            ? "No sessions"
            : "Complete";
    return { start, end, total, unknown, missing, status, observed };
  }
  const current = summarize(window.to);
  const prior = summarize(current.start);
  const rows = releases.map((release) => {
    const sessions = current.observed.get(release)!;
    const share =
      current.status === "Complete" ? sessions / current.total : null;
    const delta =
      share !== null && prior.status === "Complete"
        ? (share - prior.observed.get(release)! / prior.total) * 100
        : null;
    return { release, sessions, share, delta };
  });
  return { current, prior, rows };
}

/** Local, consented, final readings only. No page addresses or visitor IDs. */
export function webVitals(
  readings: readonly VitalReading[],
  window: DiagnosticWindow,
  page: number,
) {
  if (!validID(page)) throw Error("Invalid page");
  return groupVitals(readings, window, (row) =>
    row.page === page ? row.release : undefined,
  );
}

function groupVitals(
  readings: readonly VitalReading[],
  window: DiagnosticWindow,
  select: (row: VitalReading) => string | undefined,
) {
  const books = loadBooks(window);
  if (!Array.isArray(readings) || readings.length > 10000)
    throw Error("Invalid performance batch");
  const groups = new Map<string, Record<VitalReading["metric"], number[]>>();
  for (const row of readings) {
    if (
      !exact(row, [
        "project",
        "environment",
        "release",
        "at",
        "page",
        "metric",
        "value",
      ]) ||
      row.project !== window.project ||
      row.environment !== window.environment ||
      typeof row.release !== "string" ||
      !books.has(row.release + "/browser") ||
      !Number.isSafeInteger(row.at) ||
      row.at < window.from ||
      row.at >= window.to ||
      !validID(row.page) ||
      !validVital(row.metric, row.value)
    )
      throw Error("Invalid performance reading");
    const group = select(row);
    if (group === undefined) continue;
    let values = groups.get(group);
    if (!values) {
      values = { LCP: [], INP: [], CLS: [] };
      groups.set(group, values);
    }
    values[row.metric as VitalReading["metric"]].push(row.value);
  }
  function summarize(values: number[]) {
    values.sort((a, b) => a - b);
    return {
      count: values.length,
      p75: values.length ? values[Math.ceil(values.length * 0.75) - 1] : null,
    };
  }
  return new Map(
    Array.from(
      groups,
      ([group, values]) =>
        [
          group,
          {
            LCP: summarize(values.LCP),
            INP: summarize(values.INP),
            CLS: summarize(values.CLS),
          },
        ] as const,
    ),
  );
}

export type PageBudget = {
  minimum: number;
  limits: Record<VitalReading["metric"], number>;
};

// Use one page summary so both releases share a window and environment.
// Compare unrounded readings. A missing baseline can still leave a valid
// current budget result, but can never establish a change.
export function compareVitalBudget(
  readings: ReturnType<typeof webVitals>,
  baseline: string,
  candidate: string,
  rule: PageBudget,
) {
  const metrics = ["LCP", "INP", "CLS"] as const;
  if (
    !exact(rule, ["minimum", "limits"]) ||
    !exact(rule.limits, [...metrics]) ||
    !Number.isInteger(rule.minimum) ||
    rule.minimum < 1 ||
    rule.minimum > 10000 ||
    !metrics.every((metric) => validVital(metric, rule.limits[metric])) ||
    ![baseline, candidate].every(
      (value) =>
        typeof value === "string" && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value),
    ) ||
    baseline === candidate
  )
    throw Error("Invalid page comparison");
  return metrics.map((metric) => {
    function evaluate(release: string) {
      const row = readings.get(release)?.[metric];
      const count = row?.count ?? 0;
      const value = count >= rule.minimum ? (row?.p75 ?? null) : null;
      const status =
        value === null
          ? count
            ? "Too few samples"
            : "No samples"
          : value > rule.limits[metric]
            ? "Over budget"
            : "Within budget";
      return { release, count, value, status };
    }
    const previous = evaluate(baseline);
    const current = evaluate(candidate);
    const change =
      current.value !== null && previous.value !== null
        ? current.value - previous.value
        : null;
    return { metric, previous, current, change };
  });
}

export type VitalReview = {
  policy: VitalPolicy;
  from: number;
  to: number;
  minimum: number;
};

// A trusted reviewer supplies the selection. A batch may narrow neither the
// time window nor the metric allowlist. Reject unexpected rows as a unit.
export function vitalReport(
  review: VitalReview,
  readings: readonly VitalReading[],
) {
  if (
    !exact(review, ["policy", "from", "to", "minimum"]) ||
    !Number.isInteger(review.minimum) ||
    review.minimum < 1 ||
    review.minimum > 10000
  )
    throw Error("Invalid performance review");
  const { from, to, minimum } = review;
  const { project, environment, release, pages, metrics } = vitalPolicy(
    review.policy,
  );
  const scope = { project, environment, release };
  const permitted = new Set(pages);
  const groups = groupVitals(
    readings,
    {
      project,
      environment,
      from,
      to,
      books: [{ runtime: "browser", release, symbols: [], logs: [] }],
    },
    (row) => {
      if (!permitted.has(row.page) || !metrics.includes(row.metric))
        throw Error("Reading outside policy");
      return String(row.page);
    },
  );
  return {
    ...scope,
    from,
    to,
    minimum,
    readings: readings.length,
    pages: pages.map((page) => {
      const values = groups.get(String(page));
      return {
        page,
        metrics: metrics.map((metric) => {
          const result = values?.[metric];
          const count = result?.count ?? 0;
          return {
            metric,
            count,
            status:
              count === 0
                ? "missing"
                : count < minimum
                  ? "insufficient"
                  : "available",
            p75: count >= minimum ? result!.p75 : null,
          };
        }),
      };
    }),
  };
}

export type ReplayStep = {
  action: "view" | "select" | "submit" | "request" | "warning" | "fault";
  code: number;
  offsetMs: number;
  durationMs?: number;
};

// Return only an index. Callers must authorize access to the underlying
// steps before using this helper. The supplied anchor is exclusive.
export function replayIndex(
  steps: readonly ReplayStep[],
  action: ReplayStep["action"],
  direction: "previous" | "next" = "previous",
  anchor?: number,
  code?: number,
) {
  if (
    steps.length > 256 ||
    (direction !== "previous" && direction !== "next") ||
    (anchor !== undefined &&
      (!Number.isInteger(anchor) || anchor < 0 || anchor >= steps.length)) ||
    (code !== undefined && !validID(code))
  )
    return -1;
  const step = direction === "previous" ? -1 : 1;
  const origin = anchor ?? (step === 1 ? -1 : steps.length);
  for (let i = origin + step; i >= 0 && i < steps.length; i += step) {
    if (
      steps[i].action === action &&
      (code === undefined || steps[i].code === code)
    )
      return i;
  }
  return -1;
}

type ReplayScope = Readonly<
  Pick<Scope, "project" | "environment" | "release"> & { trace: string }
>;
export type ReplayPolicy = {
  actions: readonly (readonly [ReplayStep["action"], number])[];
  lifetimeMs: number;
  maxSteps: number;
};

function compileReplayPolicy(policy: ReplayPolicy) {
  const invalid = new Error("Invalid action replay policy");
  if (!exact(policy, ["actions", "lifetimeMs", "maxSteps"])) throw invalid;
  const { actions, lifetimeMs, maxSteps } = policy;
  if (
    !Array.isArray(actions) ||
    actions.length < 1 ||
    actions.length > 128 ||
    !Number.isInteger(lifetimeMs) ||
    lifetimeMs < 1 ||
    lifetimeMs > 300000 ||
    !Number.isInteger(maxSteps) ||
    maxSteps < 1 ||
    maxSteps > 256
  )
    throw invalid;
  const codes = new Map<string, Set<number>>();
  for (const pair of actions) {
    if (!Array.isArray(pair) || pair.length !== 2) throw invalid;
    const [action, code] = pair;
    if (
      !["view", "select", "submit", "request", "warning", "fault"].includes(
        action,
      ) ||
      !validID(code)
    )
      throw invalid;
    const group = codes.get(action) ?? new Set<number>();
    if (group.has(code)) throw invalid;
    group.add(code);
    codes.set(action, group);
  }
  return { codes, lifetimeMs, maxSteps };
}

export function replayPolicy(policy: ReplayPolicy): ReplayPolicy {
  const { codes, lifetimeMs, maxSteps } = compileReplayPolicy(policy);
  const actions: [ReplayStep["action"], number][] = [];
  for (const [kind, ids] of codes)
    for (const id of ids) actions.push([kind as ReplayStep["action"], id]);
  return { actions, lifetimeMs, maxSteps };
}

// Manual, content-free action history for a single approved browser trace.
// The application supplies permission checks. No DOM, input or console hooks.
export function interactionHistory(
  scope: Pick<Scope, "project" | "environment" | "release">,
  trace: string,
  consent: (context: ReplayScope) => boolean,
  mayReview: (context: ReplayScope) => boolean,
  policy: ReplayPolicy,
) {
  const { project, environment, release } = scope;
  decode({
    project,
    environment,
    release,
    trace,
    runtime: "browser",
    operation: 1,
    kind: "log",
    code: 1,
    level: "info",
    at: Date.now(),
  });
  const { codes, lifetimeMs, maxSteps } = compileReplayPolicy(policy);
  const context = Object.freeze({ project, environment, release, trace });
  const steps: ReplayStep[] = [];
  const opened = Date.now();
  const started = performance.now();
  let closed = false;
  let stopPlayback: (() => void) | undefined;
  const expiry = setTimeout(clear, lifetimeMs);
  if (typeof window !== "undefined")
    window.addEventListener("pagehide", clear, { once: true });
  function clear() {
    closed = true;
    steps.length = 0;
    clearTimeout(expiry);
    stopPlayback?.();
    if (typeof window !== "undefined")
      window.removeEventListener("pagehide", clear);
  }
  function current() {
    const wall = Date.now() - opened,
      elapsed = performance.now() - started;
    return (
      !closed &&
      wall >= 0 &&
      elapsed >= 0 &&
      Math.max(wall, elapsed) < lifetimeMs
    );
  }
  function allowed() {
    try {
      if (current() && consent(context) === true && current()) return true;
    } catch {
      // Permission callback failures end capture.
    }
    clear();
    return false;
  }
  function review(select: () => number) {
    if (!allowed()) return null;
    try {
      if (mayReview(context) !== true || !allowed()) return null;
    } catch {
      return null;
    }
    const index = select();
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= steps.length ||
      !current()
    )
      return null;
    return {
      project,
      environment,
      release,
      trace,
      index,
      total: steps.length,
      step: { ...steps[index] },
    };
  }
  // One reader per trace. Only the next index and timing cross a timer boundary.
  function play(
    first: number,
    render: (frame: ReturnType<typeof review>) => void,
    speed: 0.5 | 1 | 1.5 | 2 = 1,
  ) {
    if (typeof render !== "function" || ![0.5, 1, 1.5, 2].includes(speed))
      throw Error("Invalid replay controls");
    stopPlayback?.();
    if (
      stopPlayback ||
      closed ||
      (typeof document !== "undefined" && document.hidden)
    )
      return () => {};
    const limit = steps.length;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function stop() {
      if (stopPlayback !== stop) return;
      stopPlayback = undefined;
      if (timer !== undefined) clearTimeout(timer);
      if (typeof document !== "undefined")
        document.removeEventListener("visibilitychange", visibility);
      try {
        render(null);
      } catch {
        /* Cleanup must complete even if the viewer fails. */
      }
    }
    function visibility() {
      if (document.hidden) stop();
    }
    function display(index: number) {
      if (stopPlayback !== stop) return;
      if (
        index >= limit ||
        (typeof document !== "undefined" && document.hidden)
      )
        return stop();
      const frame = review(() => index);
      if (!frame || stopPlayback !== stop) return stop();
      const delay =
        index + 1 < limit
          ? Math.max(
              100,
              (steps[index + 1].offsetMs - frame.step.offsetMs) / speed,
            )
          : 1000;
      try {
        render({ ...frame, total: limit });
      } catch {
        return stop();
      }
      if (stopPlayback !== stop) return;
      if (!current()) return clear();
      timer = setTimeout(() => display(index + 1), delay);
    }
    stopPlayback = stop;
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", visibility);
    display(first);
    return stop;
  }
  if (!allowed()) throw Error("Consent required");
  return {
    play,
    clear,
    mark(action: ReplayStep["action"], code: number, durationMs?: number) {
      if (
        !allowed() ||
        steps.length >= maxSteps ||
        !codes.get(action)?.has(code)
      )
        return false;
      if (action === "request") {
        if (
          durationMs === undefined ||
          !Number.isInteger(durationMs) ||
          durationMs < 0 ||
          durationMs > 300000
        )
          return false;
      } else if (durationMs !== undefined) return false;
      const offsetMs = Math.floor(performance.now() - started);
      if (offsetMs >= lifetimeMs) {
        clear();
        return false;
      }
      steps.push({
        action,
        code,
        offsetMs,
        ...(durationMs === undefined ? {} : { durationMs }),
      });
      return true;
    },
    review(index: number) {
      return review(() => index);
    },
    seek(
      action: ReplayStep["action"],
      direction: "previous" | "next" = "previous",
      anchor?: number,
      code?: number,
    ) {
      return review(() => replayIndex(steps, action, direction, anchor, code));
    },
  };
}
