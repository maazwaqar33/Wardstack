import type { Attempt } from "./DeliveryHistory";
import type { TimelineEvent } from "./EventTimeline";

// Fixed UTC times keep the preview independent of the live worker and retry timer.
function attempt(
  recipient: number,
  number: number,
  time: string,
  status: Attempt["status"],
  reason?: Attempt["reason"],
  route?: Attempt["route"],
): Attempt {
  const at = "2026-12-31T" + time;
  return {
    id: time.replace(":", "") + "-" + recipient + "-" + number,
    recipient,
    attempt: number,
    route:
      route ??
      (recipient === 10
        ? "webhook"
        : recipient === 9
          ? "escalation"
          : recipient === 1
            ? "primary"
            : "additional"),
    started_at: at + ":00Z",
    finished_at: at + ":02Z",
    status,
    reason,
  };
}

export const sampleAttempts: Record<string, Attempt[]> = {
  "2041": [
    attempt(3, 2, "10:01", "retrying", "unavailable"),
    attempt(3, 1, "10:00", "retrying", "unavailable"),
    attempt(2, 1, "09:59", "failed", "rejected"),
    attempt(1, 1, "09:58", "accepted"),
  ],
  "2042": [
    attempt(10, 5, "10:16", "failed", "unavailable"),
    attempt(10, 4, "09:16", "retrying", "unavailable"),
    attempt(10, 3, "09:01", "retrying", "unavailable"),
    attempt(9, 1, "09:00", "failed", "rejected"),
    attempt(10, 2, "08:56", "retrying", "unavailable"),
    attempt(10, 1, "08:55", "retrying", "unavailable"),
    attempt(1, 1, "08:54", "accepted"),
  ],
  "2043": [attempt(10, 1, "08:30", "failed", "rejected")],
  "2044": [
    attempt(9, 1, "08:00", "failed", "rejected"),
    attempt(1, 1, "07:55", "accepted"),
    attempt(1, 3, "07:50", "failed", "rejected", "fallback"),
    {
      ...attempt(1, 2, "07:45", "interrupted", "interrupted", "fallback"),
      finished_at: "2026-12-31T07:50:00Z",
    },
    attempt(1, 1, "07:44", "retrying", "unavailable"),
  ],
};

const ratings = {
  accepted: ["success", "low"],
  retrying: ["pending", "medium"],
  failed: ["failure", "high"],
  interrupted: ["unknown", "unknown"],
} as const;

export function sampleDeliveryEvent(
  incident: string,
  attempt: Attempt,
): TimelineEvent | undefined {
  if (!attempt.finished_at || attempt.status === "sending") return;
  const [outcome, risk] = ratings[attempt.status];
  const key = incident + "-" + attempt.id;
  return {
    version: 1,
    id: "sample:notification.finished:" + key,
    workspace: "1",
    location: "1",
    type: "notification.finished",
    recorded_at: attempt.finished_at,
    action: attempt.status,
    outcome,
    risk,
    evidence: {
      collection: "notification_attempts",
      key,
      incident,
      route: attempt.route,
      attempt: attempt.attempt,
    },
  };
}
