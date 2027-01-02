import type { CapturePolicy, Scope, monitor } from "./index.ts";

// An explicit handoff between approved operations. Never copy transport
// headers, routing data or an application identity into this object.
export type TraceLink = Readonly<
  Pick<Scope, "project" | "environment"> & {
    trace: string;
    parent: string;
    depth: number;
  }
>;

function randomID(bytes: number) {
  const value = globalThis.crypto.getRandomValues(new Uint8Array(bytes));
  if (!value.some(Boolean)) throw Error("No trace ID");
  return Array.from(value, (b) => b.toString(16).padStart(2, "0")).join("");
}

function readParent(input: TraceLink, policy: CapturePolicy) {
  const keys = ["project", "environment", "trace", "parent", "depth"];
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).length !== keys.length ||
    !keys.every((k) => Object.hasOwn(input, k))
  )
    return null;
  const { project, environment, trace, parent, depth } = input;
  if (
    project !== policy.project ||
    environment !== policy.environment ||
    typeof trace !== "string" ||
    !/^[0-9a-f]{32}$/.test(trace) ||
    /^0+$/.test(trace) ||
    typeof parent !== "string" ||
    !/^[0-9a-f]{16}$/.test(parent) ||
    /^0+$/.test(parent) ||
    !Number.isInteger(depth) ||
    depth < 0 ||
    depth >= 64
  )
    return null;
  return { trace, parent, depth };
}

export function spanFactory(
  policy: CapturePolicy,
  app: ReturnType<typeof monitor>,
  enabled: () => boolean,
) {
  return function linkedSpan(
    operation: number,
    category: "http" | "db" | "work" | "render",
    incoming?: TraceLink,
  ) {
    try {
      if (
        !enabled() ||
        !policy.kinds.includes("span") ||
        !["browser", "node"].includes(policy.runtime) ||
        !Number.isInteger(operation) ||
        operation < 1 ||
        operation > 65535 ||
        !["http", "db", "work", "render"].includes(category)
      )
        return null;
      const source =
        incoming === undefined ? null : readParent(incoming, policy);
      if (incoming !== undefined && !source) return null;
      const trace = source?.trace ?? randomID(16);
      const span = randomID(8);
      if (span === source?.parent) return null;
      const depth = source ? source.depth + 1 : 0;
      const end = app.start(
        operation,
        category,
        trace,
        source ? { span, parent: source.parent } : { span },
      );
      let closed = false;
      return {
        trace,
        link(): TraceLink | null {
          try {
            if (
              closed ||
              depth >= 64 ||
              !enabled() ||
              parseInt(trace.slice(0, 8), 16) * 100 >=
                policy.samplePercent * 4294967296
            )
              return null;
            return Object.freeze({
              project: policy.project,
              environment: policy.environment,
              trace,
              parent: span,
              depth,
            });
          } catch {
            return null;
          }
        },
        finish() {
          if (closed) return false;
          closed = true;
          try {
            return end();
          } catch {
            return false;
          }
        },
      };
    } catch {
      return null;
    }
  };
}
