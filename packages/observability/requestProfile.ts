import {
  capturePolicy,
  decode,
  monitor,
  type Scope,
  type CapturePolicy,
} from "./index.ts";

// One externally sampled request. No stack unwinding, timers that sample the
// runtime, or shared IDs across requests. Callers own the sampling decision.
export function requestProfile(
  scope: Scope,
  operation: number,
  trace: string,
  symbols: readonly number[],
  approved: () => boolean,
  sink: (line: string) => boolean,
) {
  if (typeof trace !== "string") throw Error("Trace required");
  return profileWindow(
    scope,
    operation,
    trace,
    symbols,
    approved,
    sink,
    1,
    5000,
    512,
  );
}

type ContinuousOptions = {
  operation: number;
  symbols: readonly number[];
  intervalMs: number;
  durationMs: number;
  maxSamples: number;
};
// Make one sampling decision per approved window to keep all of its
// stacks together. The host supplies actual observations and owns renewal.
export function continuousProfile(
  config: CapturePolicy,
  options: ContinuousOptions,
  approved: () => boolean,
  sink: (line: string) => boolean,
) {
  const policy = capturePolicy(config);
  const { operation, symbols, intervalMs, durationMs, maxSamples } = options;
  if (
    !policy.kinds.includes("profile") ||
    !Number.isInteger(intervalMs) ||
    intervalMs < 1 ||
    intervalMs > 1000 ||
    !Number.isInteger(durationMs) ||
    durationMs < 1000 ||
    durationMs > 60000 ||
    intervalMs >= durationMs ||
    !Number.isInteger(maxSamples) ||
    maxSamples < 1 ||
    maxSamples > 4096
  )
    throw Error("Invalid continuous profiling policy");
  if (Math.random() * 100 >= policy.samplePercent) return null;
  return profileWindow(
    policy,
    operation,
    undefined,
    symbols,
    approved,
    sink,
    intervalMs,
    durationMs,
    maxSamples,
  );
}
type Stop = "cleared" | "expired" | "revoked" | "finished" | "invalid";
function profileWindow(
  scope: Scope,
  operation: number,
  trace: string | undefined,
  symbols: readonly number[],
  approved: () => boolean,
  sink: (line: string) => boolean,
  intervalMs: number,
  durationMs: number,
  maxSamples: number,
) {
  const mode = trace === undefined ? "continuous" : "transaction";
  const { project, environment, release, runtime } = scope;
  const target = { project, environment, release, runtime };
  decode({
    ...target,
    operation,
    ...(trace === undefined ? {} : { trace }),
    kind: "profile",
    mode,
    stack: [1],
    samples: 1,
    intervalUs: intervalMs * 1000,
    at: Date.now(),
  });
  const valid = (n: number) => Number.isInteger(n) && n > 0 && n <= 65535;
  if (
    !Array.isArray(symbols) ||
    !symbols.length ||
    symbols.length > 256 ||
    !Array.from(symbols).every(valid)
  )
    throw Error("Invalid profile symbols");
  const permitted = new Set(symbols);
  const stacks = new Map<string, { stack: number[]; samples: number }>();
  const start = performance.now();
  const wallStart = Date.now();
  const omitted = { interval: 0, capacity: 0, invalid: 0, access: 0 };
  let published = 0,
    rejected = 0,
    sampleTimeMs = 0;
  let last = start - intervalMs,
    count = 0,
    closed: Stop | null = null,
    busy = false;
  function stop(reason: Stop) {
    closed ??= reason;
    stacks.clear();
    clearTimeout(timer);
  }
  const timer = setTimeout(() => stop("expired"), durationMs);
  function current() {
    const wall = Date.now() - wallStart,
      elapsed = performance.now() - start;
    if (wall < 0 || elapsed < 0 || Math.max(wall, elapsed) >= durationMs)
      stop("expired");
    return closed === null;
  }
  function allowed() {
    try {
      if (current() && approved() === true && current()) return true;
    } catch {
      /* A failed consent read ends sampling. */
    }
    stop("revoked");
    return false;
  }
  if (!allowed()) throw Error("Profile permission required");
  return {
    clear: () => stop("cleared"),
    counts: () => ({
      mode,
      intervalMs,
      durationMs,
      maxSamples,
      sampled: count,
      omitted: { ...omitted },
      published,
      rejected,
      discarded: closed ? count - published - rejected : 0,
      buffered: closed ? 0 : count - published - rejected,
      reason: closed,
      sampleTimeMs,
    }),
    sample(stack: readonly number[]) {
      if (busy || closed) return false;
      busy = true;
      const before = performance.now();
      const skip = (why: keyof typeof omitted) => {
        omitted[why]++;
        return false;
      };
      try {
        if (!allowed()) return skip("access");
        if (count >= maxSamples) return skip("capacity");
        if (!Array.isArray(stack) || stack.length < 1 || stack.length > 16)
          return skip("invalid");
        const now = performance.now();
        if (now - last < intervalMs) return skip("interval");
        const clean: number[] = [];
        const depth = stack.length;
        for (let i = 0; i < depth; i++) {
          const id = stack[i];
          if (!permitted.has(id)) return skip("invalid");
          clean.push(id);
        }
        if (!current()) return skip("access");
        const key = clean.join("/");
        const entry = stacks.get(key);
        if (!entry && stacks.size >= 64) return skip("capacity");
        if (entry) entry.samples++;
        else stacks.set(key, { stack: clean, samples: 1 });
        count++;
        last = now;
        return true;
      } catch {
        stop("invalid");
        return skip("invalid");
      } finally {
        sampleTimeMs += Math.max(0, performance.now() - before);
        busy = false;
      }
    },
    finish() {
      let submitted = 0,
        accepted = 0;
      if (busy || closed) return { submitted, accepted };
      busy = true;
      try {
        const output = monitor(target, sink);
        for (const entry of stacks.values()) {
          if (!allowed()) break;
          submitted++;
          if (
            output.record(
              operation,
              {
                kind: "profile",
                mode,
                ...entry,
                intervalUs: intervalMs * 1000,
              },
              trace,
            )
          ) {
            accepted++;
            published += entry.samples;
          } else rejected += entry.samples;
        }
        return { submitted, accepted };
      } finally {
        stop("finished");
        busy = false;
      }
    },
  };
}
