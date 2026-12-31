import type { Attempt } from "./DeliveryHistory";
import type { Related, TimelineEvent } from "./EventTimeline";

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
  "2045": [attempt(10, 1, "07:40", "accepted")],
  "2046": [
    attempt(1, 2, "07:36", "accepted", undefined, "fallback"),
    attempt(1, 1, "07:35", "retrying", "unavailable"),
  ],
  "2047": [
    attempt(10, 1, "07:31", "accepted"),
    attempt(1, 1, "07:30", "accepted"),
  ],
  "2048": [attempt(1, 1, "07:20", "accepted")],
  "2049": [attempt(1, 1, "07:10", "accepted")],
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

const sampleContext: Record<string, Related["matches"][number]> = {
  "2041": {
    incident: "2041",
    rule: "backlog_case",
    confidence: "medium",
    event: {
      version: 1,
      workspace: "1",
      location: "1",
      source: "17",
      id: "sample:heartbeat:7484",
      type: "heartbeat",
      recorded_at: "2026-12-31T09:57:18Z",
      observed_at: "2026-12-31T09:57:16Z",
      action: "received",
      outcome: "success",
      risk: "medium",
      evidence: { collection: "heartbeats", key: "7484", pending: 82 },
    },
  },
  "2042": {
    incident: "2042",
    rule: "gap_case",
    confidence: "high",
    event: {
      version: 1,
      workspace: "1",
      location: "1",
      source: "42",
      id: "sample:gap.opened:317",
      type: "gap.opened",
      recorded_at: "2026-12-31T08:53:20Z",
      action: "missing",
      outcome: "attention",
      risk: "high",
      evidence: {
        collection: "signal_gaps",
        key: "317",
        rule_version: 1,
        last_seen: "2026-12-31T08:51:17Z",
      },
    },
  },
  "2043": {
    incident: "2043",
    rule: "denial_case",
    confidence: "medium",
    event: {
      version: 1,
      workspace: "1",
      location: "1",
      id: "sample:access.audit:811",
      type: "access.audit",
      recorded_at: "2026-12-31T08:29:33Z",
      action: "access.denied",
      outcome: "failure",
      risk: "medium",
      evidence: { collection: "access_audit", key: "811" },
    },
  },
};

export function sampleDeliveryLinks(
  incident: string,
  anchor: TimelineEvent,
  attempts: Attempt[],
): Related {
  // The fixtures are newest first. Match across the unfiltered incident,
  // including later attempts when viewing an earlier delivery.
  const others = attempts
    .map((attempt) => sampleDeliveryEvent(incident, attempt))
    .filter(
      (event): event is TimelineEvent => !!event && event.id !== anchor.id,
    );
  const matches: Related["matches"] = others.slice(0, 4).map((event) => ({
    rule: "same_incident",
    confidence: "high",
    incident,
    event,
  }));
  const context = sampleContext[incident];
  if (context) matches.push(context);
  return { version: 1, limited: others.length > 4, matches };
}
