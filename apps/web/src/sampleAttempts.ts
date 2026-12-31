import type { Attempt } from "./DeliveryHistory";

// Fixed UTC times keep the preview independent of the live worker and retry timer.
function attempt(
  recipient: number,
  number: number,
  time: string,
  status: Attempt["status"],
  reason?: Attempt["reason"],
): Attempt {
  const at = "2026-12-31T" + time;
  return {
    id: recipient + "-" + number,
    recipient,
    attempt: number,
    route:
      recipient === 10
        ? "webhook"
        : recipient === 9
          ? "escalation"
          : recipient === 1
            ? "primary"
            : "additional",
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
  ],
};
