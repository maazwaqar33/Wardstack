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
  stage: Step;
  approvals: Reviewer[];
  notes: string[];
};
export function begin(version: string, now: number): Run {
  return { version, started: now, stage: "review", approvals: [], notes: [] };
}
export type Action =
  | { kind: "approve"; who: Reviewer }
  | {
      kind:
        | "cancel"
        | "tick"
        | "change"
        | "advance"
        | "simulate"
        | "pass"
        | "fail"
        | "restore";
    };
export function active(run: Run) {
  return ["review", "ready", "verify"].includes(run.stage);
}

export function advance(
  run: Run,
  action: Action,
  now: number,
  version: string,
  guard: Guard,
): Run {
  function next(stage: Step, note: string, approvals: Reviewer[] = []): Run {
    return { ...run, stage, approvals, notes: [...run.notes, note] };
  }
  if (run.stage === "rollback" && action.kind === "restore")
    return next("restored", "Original state verified in the exercise.");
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
    now < run.started ||
    now - run.started >= lifetime ||
    action.kind === "advance"
  )
    return invalidate("expired", "The five-minute review window ended.");
  if (action.kind === "cancel")
    return invalidate("cancelled", "Exercise cancelled.");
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
  if (run.stage === "verify") {
    if (action.kind === "pass")
      return next("verified", "Expected outcome verified in the exercise.");
    if (action.kind === "fail")
      return next("rollback", "Verification failed. Rehearse rollback.");
  }
  return run;
}
