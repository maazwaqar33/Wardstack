import {
  alias,
  optional,
  code,
  instant,
  inRange,
  readReport,
  reject,
  type ReportScope,
} from "./reviewExport";

function classify(fields: string[]) {
  const [
    resource,
    classification,
    owner,
    masking,
    encryption,
    access,
    ...extra
  ] = fields;
  if (extra.length) reject();
  return {
    resource: alias(resource),
    classification: code(classification, [
      "public",
      "internal",
      "sensitive",
      "restricted",
      "unknown",
    ]),
    owner: optional(owner),
    masking: code(masking, ["required", "optional", "unknown"]),
    encryption: code(encryption, ["required", "optional", "unknown"]),
    access: code(access, ["allowed", "prohibited", "unknown"]),
  };
}
function readExport(fields: string[], period: { from: string; to: string }) {
  const [
    event,
    time,
    resource,
    actor,
    status,
    permission,
    masking,
    encryption,
    expiry,
    retained,
    dlp,
    ...extra
  ] = fields;
  if (extra.length) reject();
  const at = inRange(time, period);
  const expires = expiry === "-" ? null : instant(expiry);
  if (expires && expires < at) reject();
  const outcome = code(status, ["completed", "blocked", "unknown"]);
  const copy = code(retained, ["present", "removed", "unknown"]);
  if (outcome === "blocked" && (copy === "present" || expires)) reject();
  return {
    id: alias(event),
    at,
    resource: alias(resource),
    actor: optional(actor),
    outcome,
    permission: code(permission, ["approved", "denied", "unknown"]),
    masked: code(masking, ["yes", "no", "unknown"]),
    encrypted: code(encryption, ["yes", "no", "unknown"]),
    expires,
    copy,
    dlp: code(dlp, ["alert", "clear", "unknown"]),
  };
}
type Policy = ReturnType<typeof classify>;
type Evidence = ReturnType<typeof readExport>;
function assess(
  policy: Policy | undefined,
  event: Evidence | undefined,
  asOf: string,
) {
  const alerts: string[] = [],
    gaps: string[] = [];
  if (!policy) gaps.push("No resource policy");
  if (!policy?.owner) gaps.push("Owner unknown");
  if (policy?.classification === "unknown") gaps.push("Unclassified");
  if (policy?.access === "unknown") gaps.push("Export policy unknown");
  if (policy?.masking === "unknown") gaps.push("Masking policy unknown");
  if (policy?.encryption === "unknown") gaps.push("Encryption policy unknown");
  if (event) {
    if (!event.actor) gaps.push("Actor unknown");
    if (event.dlp === "alert") alerts.push("Source data-loss alert");
    if (event.dlp === "unknown") gaps.push("Data-loss result unknown");
    if (event.outcome === "unknown") gaps.push("Export outcome unknown");
    if (event.permission === "unknown") gaps.push("Approval unknown");
    if (event.outcome === "completed") {
      if (policy?.access === "prohibited")
        alerts.push("Prohibited export completed");
      if (event.permission === "denied")
        alerts.push("Export completed after denial");
      if (policy?.masking === "required" && event.masked === "no")
        alerts.push("Required masking absent");
      if (policy?.encryption === "required" && event.encrypted === "no")
        alerts.push("Required encryption absent");
      if (event.masked === "unknown") gaps.push("Masking unknown");
      if (event.encrypted === "unknown") gaps.push("Encryption unknown");
    }
    if (event.outcome !== "blocked") {
      if (!event.expires) gaps.push("Retention deadline unknown");
      if (event.copy === "unknown") gaps.push("Copy status unknown");
      if (event.expires && event.expires <= asOf && event.copy === "present")
        alerts.push("Copy reported past deadline");
    }
  }
  return {
    id: event ? "export/" + event.id : "resource/" + policy!.resource,
    resource: event?.resource ?? policy!.resource,
    policy,
    event,
    alerts,
    gaps,
  };
}

export function reviewProtection(text: string, scope: ReportScope) {
  const { fields, lines, ...period } = readReport(text, scope, "WDP1");
  if (fields.length) reject();
  const policies = new Map<string, Policy>(),
    events = new Map<string, Evidence>();
  for (const line of lines) {
    const [type, ...row] = line.split(",");
    if (type === "resource") {
      const policy = classify(row);
      if (policies.has(policy.resource)) reject();
      policies.set(policy.resource, policy);
    } else if (type === "export") {
      const event = readExport(row, period);
      if (events.has(event.id)) reject();
      events.set(event.id, event);
    } else reject();
  }
  const resources = [...policies.values()].map((policy) =>
    assess(policy, undefined, period.to),
  );
  const exports = [...events.values()].map((event) =>
    assess(policies.get(event.resource), event, period.to),
  );
  const rows = [...exports, ...resources].sort(
    (a, b) =>
      b.alerts.length - a.alerts.length || b.gaps.length - a.gaps.length,
  );
  return { ...period, resources, exports, rows };
}

export function sampleProtection() {
  return reviewProtection(
    [
      "WDP1,1,1,61,2026-12-20T00:00:00Z,2026-12-28T00:00:00Z,partial,7",
      "resource,5,sensitive,24,required,required,allowed",
      "resource,6,restricted,23,required,required,prohibited",
      "resource,7,unknown,-,unknown,required,unknown",
      "export,101,2026-12-21T10:00:00Z,5,11,completed,approved,yes,yes,2026-12-30T10:00:00Z,present,clear",
      "export,102,2026-12-22T10:00:00Z,6,12,blocked,denied,unknown,unknown,-,unknown,alert",
      "export,103,2026-12-23T10:00:00Z,5,13,completed,approved,no,yes,2026-12-25T10:00:00Z,present,alert",
      "export,104,2026-12-26T10:00:00Z,8,-,unknown,unknown,unknown,unknown,-,unknown,unknown",
    ].join("\n"),
    { workspace: "1", location: "1", source: "61" },
  );
}
