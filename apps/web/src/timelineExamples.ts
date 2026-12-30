import type { TimelineEvent, Related } from "./EventTimeline";

// Selected examples from the last hour of the sample chart, all in UTC.
function entry(
  type: TimelineEvent["type"],
  minute: string,
  source: string | undefined,
  action: string,
  outcome: TimelineEvent["outcome"],
  risk: TimelineEvent["risk"],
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
    risk,
    evidence,
    recorded_at: "2026-05-31T23:" + minute + "Z",
    observed_at: observed && "2026-05-31T23:" + observed + "Z",
  };
}
const events = [
  entry(
    "heartbeat",
    "59:28",
    "17",
    "received",
    "success",
    "low",
    { collection: "heartbeats", key: "7482", pending: 0 },
    "59:26",
  ),
  entry("gap.closed", "58:44", "42", "reporting", "success", "low", {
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
    "low",
    { collection: "heartbeats", key: "7478", pending: 3 },
    "58:42",
  ),
  entry(
    "access.audit",
    "56:19",
    undefined,
    "access.denied",
    "failure",
    "medium",
    {
      collection: "access_audit",
      key: "810",
    },
  ),
  entry(
    "notification.finished",
    "54:20",
    undefined,
    "accepted",
    "success",
    "low",
    {
      collection: "notification_attempts",
      key: "321",
      incident: "1029",
      route: "webhook",
      attempt: 1,
    },
  ),
  entry(
    "notification.finished",
    "54:12",
    undefined,
    "retrying",
    "pending",
    "medium",
    {
      collection: "notification_attempts",
      key: "320",
      incident: "1029",
      route: "additional",
      attempt: 1,
    },
  ),
  entry("gap.opened", "51:26", "58", "missing", "attention", "high", {
    collection: "signal_gaps",
    key: "316",
    last_seen: "2026-05-31T23:49:23Z",
    rule_version: 1,
  }),
  entry("gap.opened", "51:03", "42", "missing", "attention", "high", {
    collection: "signal_gaps",
    key: "315",
    last_seen: "2026-05-31T23:49:01Z",
    rule_version: 1,
  }),
  entry(
    "access.audit",
    "48:41",
    "17",
    "accounts.capture",
    "recorded",
    "unknown",
    {
      collection: "access_audit",
      key: "803",
    },
  ),
  entry(
    "accounts.snapshot",
    "48:40",
    "17",
    "compared",
    "attention",
    "medium",
    { collection: "account_snapshots", key: "29", incomplete: true },
    "48:20",
  ),
  entry(
    "access.audit",
    "43:25",
    "17",
    "review.confirm",
    "recorded",
    "unknown",
    {
      collection: "access_audit",
      key: "799",
    },
  ),
];

// Prelinked fixtures keep the preview independent from the owner API.
const links: Record<string, Related> = {};
for (const event of events) {
  links[event.id] = { version: 1, limited: false, matches: [] };
}
type Example = Related["matches"][number];
function pair(
  left: string,
  right: string,
  rule: Example["rule"],
  confidence: Example["confidence"],
  incident?: string,
) {
  const a = events.find((e) => e.id === "ws1:1:1:" + left)!;
  const b = events.find((e) => e.id === "ws1:1:1:" + right)!;
  links[a.id].matches.push({ rule, confidence, incident, event: b });
  links[b.id].matches.push({ rule, confidence, incident, event: a });
}
pair("gap.opened:315", "gap.closed:315", "same_gap", "high");
pair(
  "notification.finished:321",
  "notification.finished:320",
  "same_incident",
  "high",
  "1029",
);
pair("gap.opened:315", "notification.finished:321", "gap_case", "high", "1029");
pair("gap.opened:315", "notification.finished:320", "gap_case", "high", "1029");
pair("gap.closed:315", "heartbeat:7478", "reporting_resumed", "medium");
pair("accounts.snapshot:29", "access.audit:803", "account_capture", "medium");
pair("gap.opened:315", "gap.opened:316", "nearby_gaps", "low");

export const timelineExamples = { events, links };
