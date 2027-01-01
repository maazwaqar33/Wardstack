// This reducer models review only. Its output is never a permission or a command.
export const reviewers = ["Ari", "Sam"] as const;
type Reviewer = (typeof reviewers)[number];
export type Guard =
  "last-admin" | "dependency" | "emergency" | "unknown" | "protected" | "clear";

export const protections: Record<Exclude<Guard, "clear">, string> = {
  "last-admin": "The last administrator must keep access.",
  dependency: "A dependent service could lose access.",
  emergency: "The recovery path must remain available.",
  unknown: "Required evidence is missing.",
  protected: "The current policy does not permit a rehearsal.",
};
export const lifetime = 5 * 60 * 1000;
type Step =
  | "prerequisite"
  | "review"
  | "ready"
  | "verify"
  | "verified"
  | "rollback"
  | "restored"
  | "expired"
  | "conflict"
  | "cancelled";
export type Run = {
  version: string;
  started: number;
  last: number;
  stale?: boolean;
  prerequisiteFailed?: boolean;
  stage: Step;
  approvals: Reviewer[];
  notes: string[];
};
export function begin(version: string, now: number): Run {
  return {
    version,
    started: now,
    last: now,
    stage: "prerequisite",
    approvals: [],
    notes: [],
  };
}
export type Action =
  | {
      kind: "observations";
      phase: "verify" | "rollback";
      readings: readonly [Observation, Observation];
    }
  | { kind: "prerequisite"; met: boolean }
  | { kind: "approve"; who: Reviewer }
  | {
      kind: "invalid";
      reason: "changed" | "unavailable" | "failed" | "timeout" | "expired";
    }
  | {
      kind: "cancel" | "tick" | "change" | "advance" | "simulate";
    };
export type Observation = "expected" | "unexpected" | "unknown";
export function active(run: Run) {
  return ["prerequisite", "review", "ready", "verify"].includes(run.stage);
}

const issues = {
  changed: "The incident, evidence or policy changed.",
  unavailable: "The evidence or policy no longer supports this exercise.",
  failed: "The case could not be checked.",
  timeout: "The evidence check timed out.",
  expired: "Owner access expired. Sign in again.",
};

export function advance(
  run: Run,
  action: Action,
  now: number,
  version: string,
  guard: Guard,
): Run {
  function next(stage: Step, note: string, approvals: Reviewer[] = []): Run {
    return { ...run, last: now, stage, approvals, notes: [...run.notes, note] };
  }
  if (
    run.stage === "rollback" &&
    action.kind === "observations" &&
    action.phase === "rollback"
  ) {
    if (!confirmed(action.readings)) return run;
    return next(
      "restored",
      "Simulated recovery checks met. Incident status unchanged.",
    );
  }
  if (!active(run)) return run;
  function invalidate(
    stage: "expired" | "conflict" | "cancelled",
    reason: string,
  ) {
    if (run.stage === "verify")
      return next("rollback", reason + " Rehearse rollback.");
    return next(stage, reason);
  }
  if (
    !version ||
    run.version !== version ||
    action.kind === "change" ||
    guard !== "clear"
  )
    return invalidate(
      "conflict",
      "The evidence or policy changed. Approvals cleared.",
    );
  if (
    !Number.isFinite(now - run.started) ||
    now < run.last ||
    now - run.started >= lifetime ||
    action.kind === "advance"
  )
    return invalidate(
      "expired",
      now < run.last
        ? "The clock moved backwards. Reviews cleared."
        : "The five-minute review window ended. Reviews cleared.",
    );
  if (action.kind === "invalid") {
    return {
      ...invalidate("conflict", issues[action.reason] + " Reviews cleared."),
      stale: true,
    };
  }
  if (action.kind === "tick") return { ...run, last: now };
  if (action.kind === "cancel")
    return invalidate("cancelled", "Exercise cancelled.");
  if (action.kind === "prerequisite" && run.stage === "prerequisite")
    return action.met
      ? next("review", "Sample prerequisites met.")
      : {
          ...next("conflict", "Sample prerequisite failed. Dry run stopped."),
          prerequisiteFailed: true,
        };
  if (action.kind === "approve" && run.stage === "review") {
    if (!reviewers.includes(action.who) || run.approvals.includes(action.who))
      return run;
    const votes = [...run.approvals, action.who];
    return next(
      votes.length === 2 ? "ready" : "review",
      action.who + " reviewed the example.",
      votes,
    );
  }
  if (
    run.stage === "ready" &&
    action.kind === "simulate" &&
    new Set(run.approvals).size === 2
  )
    return next("verify", "Simulated outcome ready to check.");
  if (
    run.stage === "verify" &&
    action.kind === "observations" &&
    action.phase === "verify"
  ) {
    if (confirmed(action.readings))
      return next("verified", "Expected outcome verified in the exercise.");
    return next(
      "rollback",
      action.readings.includes("unknown")
        ? "Evidence incomplete. Rehearse rollback."
        : "Unexpected result. Rehearse rollback.",
    );
  }
  return run;
}

function confirmed(values: readonly [Observation, Observation]) {
  return values[0] === "expected" && values[1] === "expected";
}
