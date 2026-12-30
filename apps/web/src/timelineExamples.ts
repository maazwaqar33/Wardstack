import type { TimelineEvent } from "./EventTimeline";

// Selected examples from the last hour of the sample chart, all in UTC.
function entry(
  type: TimelineEvent["type"],
  minute: string,
  source: string | undefined,
  action: string,
  outcome: TimelineEvent["outcome"],
  evidence: TimelineEvent["evidence"],
  observed?: string,
): TimelineEvent {
  return {
    version: 1,
    workspace: "1",
    location: "1",
    id: ["ws1", 1, 1, type, evidence.key].join(":"),
    type,
    source,
    action,
    outcome,
    evidence,
    recorded_at: "2026-05-31T23:" + minute + "Z",
    observed_at: observed && "2026-05-31T23:" + observed + "Z",
  };
}
export const timelineExamples = [
  entry(
    "heartbeat",
    "59:28",
    "17",
    "received",
    "success",
    { collection: "heartbeats", key: "7482", pending: 0 },
    "59:26",
  ),
  entry("gap.closed", "58:44", "42", "reporting", "success", {
    collection: "signal_gaps",
    key: "315",
    rule_version: 1,
  }),
  entry(
    "heartbeat",
    "58:43",
    "42",
    "received",
    "success",
    { collection: "heartbeats", key: "7478", pending: 3 },
    "58:42",
  ),
  entry("access.audit", "56:19", undefined, "access.denied", "failure", {
    collection: "access_audit",
    key: "810",
  }),
  entry("notification.finished", "54:20", undefined, "accepted", "success", {
    collection: "notification_attempts",
    key: "321",
    incident: "1048",
    route: "webhook",
    attempt: 1,
  }),
  entry("notification.finished", "54:12", undefined, "retrying", "pending", {
    collection: "notification_attempts",
    key: "320",
    incident: "1048",
    route: "additional",
    attempt: 1,
  }),
  entry("gap.opened", "51:03", "42", "missing", "attention", {
    collection: "signal_gaps",
    key: "315",
    last_seen: "2026-05-31T23:49:01Z",
    rule_version: 1,
  }),
  entry(
    "accounts.snapshot",
    "48:40",
    "17",
    "compared",
    "attention",
    { collection: "account_snapshots", key: "29", incomplete: true },
    "48:20",
  ),
  entry("access.audit", "43:25", "17", "review.confirm", "recorded", {
    collection: "access_audit",
    key: "799",
  }),
];
