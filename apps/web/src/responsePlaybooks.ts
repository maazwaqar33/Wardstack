// These definitions describe fictional observations. They contain no executable steps.
export const playbooks = {
  signal_gap: {
    title: "Heartbeat recovery",
    revision: 1,
    prerequisite:
      "One enrolled agent has an open reporting gap and a known last heartbeat.",
    limit: "Model one check-in. Stop if a heartbeat already closed the gap.",
    conflict: "The gap has already closed. A second check-in is unnecessary.",
    recovery:
      "Confirm the original schedule is intact and no further check-in is pending.",
  },
  queue_backlog: {
    title: "Queue recovery",
    revision: 1,
    prerequisite:
      "The queue revision is current and the receiving service has spare capacity.",
    limit:
      "Model one batch of at most 64 samples. Preserve accepted and quarantined records.",
    conflict:
      "The receiver is at capacity. A retry could increase the backlog.",
    recovery: "Confirm retries stopped and accepted samples remain in history.",
  },
  watch: {
    title: "Asset watch",
    revision: 1,
    prerequisite: "The asset is in scope and no equivalent watch is active.",
    limit: "Model 15 minutes of existing signals on this asset only.",
    conflict: "An equivalent watch is already active for this asset.",
    recovery: "Confirm the watch ended and collection stayed unchanged.",
  },
} as const;
export type Playbook = (typeof playbooks)[keyof typeof playbooks];

export function ownerPlaybook(rule: string) {
  if (rule === "signal_gap" || rule === "queue_backlog") return playbooks[rule];
  return null;
}
