import { decode, monitor, type Scope } from "./index.ts";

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
  const { project, environment, release, runtime } = scope;
  const target = { project, environment, release, runtime };
  decode({
    ...target,
    operation,
    trace,
    kind: "profile",
    mode: "transaction",
    stack: [1],
    samples: 1,
    intervalUs: 1000,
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
  let last = start - 1,
    count = 0,
    closed = false,
    busy = false;
  function clear() {
    closed = true;
    stacks.clear();
    clearTimeout(timer);
  }
  const timer = setTimeout(clear, 5000);
  function allowed() {
    try {
      if (
        !closed &&
        approved() === true &&
        !closed &&
        performance.now() - start < 5000
      )
        return true;
    } catch {
      /* A failed consent read ends sampling. */
    }
    clear();
    return false;
  }
  if (!allowed()) throw Error("Profile permission required");
  return {
    clear,
    sample(stack: readonly number[]) {
      if (busy || closed) return false;
      busy = true;
      try {
        if (
          !allowed() ||
          count >= 512 ||
          !Array.isArray(stack) ||
          stack.length < 1 ||
          stack.length > 16
        )
          return false;
        const now = performance.now();
        if (now - last < 1) return false;
        const clean: number[] = [];
        for (let i = 0; i < stack.length; i++) {
          const id = stack[i];
          if (!permitted.has(id)) return false;
          clean.push(id);
        }
        const key = clean.join("/");
        const entry = stacks.get(key);
        if (!entry && stacks.size >= 64) return false;
        if (entry) entry.samples++;
        else stacks.set(key, { stack: clean, samples: 1 });
        count++;
        last = now;
        return true;
      } catch {
        clear();
        return false;
      } finally {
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
                mode: "transaction",
                ...entry,
                intervalUs: 1000,
              },
              trace,
            )
          )
            accepted++;
        }
        return { submitted, accepted };
      } finally {
        clear();
        busy = false;
      }
    },
  };
}
