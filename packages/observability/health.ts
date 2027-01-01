import type { projectMonitor, Scope } from "./index.ts";

type Capture = ReturnType<ReturnType<typeof projectMonitor>["counts"]>;
type Delivery = {
  restored: number;
  writing: number;
  queued: number;
  refused: number;
  failedWrites: number;
  uncertainWrites: number;
  delivered: number;
  retries: number;
  available: boolean;
};

function count(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 1e12;
}

// Both counter sets are lifetime values for the same sender instance.
export function deliveryHealth(
  capture: Capture,
  delivery: Delivery,
  denied: number,
) {
  const {
    accepted,
    dropped,
    suppressed,
    sampledOut,
    lastAttempt,
    lastAccepted,
    disabled,
  } = capture;
  const {
    restored,
    writing,
    queued,
    refused,
    failedWrites,
    uncertainWrites,
    delivered,
    retries,
    available,
  } = delivery;
  const otherDrops = dropped - suppressed - sampledOut - refused - denied;
  const pending = queued + writing;
  const difference =
    accepted + restored - delivered - pending - failedWrites - uncertainWrites;
  if (
    ![
      accepted,
      dropped,
      suppressed,
      sampledOut,
      denied,
      restored,
      writing,
      queued,
      refused,
      failedWrites,
      uncertainWrites,
      delivered,
      retries,
      otherDrops,
    ].every(count) ||
    typeof disabled !== "boolean" ||
    typeof available !== "boolean" ||
    [lastAttempt, lastAccepted].some(
      (t) => t !== null && (!Number.isSafeInteger(t) || t < 0),
    )
  )
    throw Error("Invalid sender counters");
  const state = disabled
    ? "Stopped"
    : !available
      ? "Unavailable"
      : difference !== 0 || uncertainWrites > 0
        ? "Reconcile"
        : pending
          ? "Pending"
          : !accepted && !restored && !dropped
            ? "No attempts"
            : "Idle";
  return {
    state,
    lastAttempt,
    lastAccepted,
    attempted: accepted + dropped,
    admitted: accepted,
    suppressed,
    sampledOut,
    denied,
    refused,
    otherDrops,
    restored,
    delivered,
    writing,
    queued,
    pending,
    retries,
    failedWrites,
    uncertainWrites,
    difference,
  };
}

type Measurements = {
  runtime: Scope["runtime"];
  mode: "local" | "unavailable" | "connected";
  overhead: {
    operations: number;
    baselineUs: number;
    enabledUs: number;
  } | null;
  redaction: { expected: number; checked: number; exposed: number } | null;
  navigation: {
    attempts: number;
    completed: number;
    actions: number;
    elapsedMs: number;
  } | null;
};

function valid(input: unknown, fields: string[]) {
  return (
    input !== null &&
    typeof input === "object" &&
    !Array.isArray(input) &&
    Object.keys(input).length === fields.length &&
    fields.every((key) => Object.hasOwn(input, key))
  );
}

/** Aggregate host observations only. Do not record input values or visitor events. */
export function measurementSummary(input: Measurements) {
  const invalid = new Error("Invalid measurement summary");
  if (
    !valid(input, ["runtime", "mode", "overhead", "redaction", "navigation"]) ||
    !["browser", "node", "php", "go"].includes(input.runtime) ||
    !["local", "unavailable", "connected"].includes(input.mode)
  )
    throw invalid;
  const { overhead: o, redaction: r, navigation: n } = input;
  if (
    o !== null &&
    (!valid(o, ["operations", "baselineUs", "enabledUs"]) ||
      ![o.operations, o.baselineUs, o.enabledUs].every(count) ||
      !o.operations ||
      !o.baselineUs)
  )
    throw invalid;
  if (
    r !== null &&
    (!valid(r, ["expected", "checked", "exposed"]) ||
      ![r.expected, r.checked, r.exposed].every(count) ||
      !r.expected ||
      r.exposed > r.checked ||
      r.checked > r.expected)
  )
    throw invalid;
  if (
    n !== null &&
    (!valid(n, ["attempts", "completed", "actions", "elapsedMs"]) ||
      ![n.attempts, n.completed, n.actions, n.elapsedMs].every(count) ||
      !n.attempts ||
      n.completed > n.attempts ||
      (!n.completed && (n.elapsedMs || n.actions)))
  )
    throw invalid;
  return {
    runtime: input.runtime,
    mode: input.mode,
    overhead: o && {
      deltaUsPerOperation: (o.enabledUs - o.baselineUs) / o.operations,
      fraction: (o.enabledUs - o.baselineUs) / o.baselineUs,
    },
    redaction: r && {
      coverage: r.checked / r.expected,
      unchecked: r.expected - r.checked,
      exposed: r.exposed,
    },
    navigation: n && {
      completion: n.completed / n.attempts,
      meanActions: n.completed ? n.actions / n.completed : null,
      meanMs: n.completed ? n.elapsedMs / n.completed : null,
    },
  };
}
