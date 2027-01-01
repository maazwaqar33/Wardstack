import type { Scope } from "./index.ts";

export type MailScope = Pick<Scope, "project" | "environment"> & {
  source: number;
};
export const checks = ["spf", "dkim", "dmarc"] as const;
type Result = "pass" | "fail" | "unknown";
export type MailItem = MailScope &
  Record<(typeof checks)[number], Result> & {
    reference: number;
    at: number;
    outcome: "held" | "delivered" | "rejected";
    warning: "impersonation" | "attachment" | "link" | "none";
  };
export const reasons = ["impersonation", "unexpected", "suspicious"] as const;
export type MailReport = MailScope & {
  reference: number;
  reason: (typeof reasons)[number];
};

function exact(value: unknown, fields: string[]) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
  );
}
const keys = ["project", "environment", "source"];
const id = (n: number) => Number.isInteger(n) && n >= 1 && n <= 65535;
function matches(scope: MailScope, row: MailScope) {
  return (
    row.project === scope.project &&
    row.environment === scope.environment &&
    row.source === scope.source
  );
}

// Consume already classified gateway metadata. No message content, addresses or headers.
export function mailSummary(
  scope: MailScope,
  items: readonly MailItem[],
  reports: readonly MailReport[],
  from: number,
  to: number,
) {
  const invalid = new Error("Invalid mail summary");
  if (
    !exact(scope, keys) ||
    !id(scope.project) ||
    !id(scope.source) ||
    !["development", "staging", "production"].includes(scope.environment) ||
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 946684800000 ||
    to > 4102444800000 ||
    to <= from ||
    to - from > 31 * 86400000 ||
    !Array.isArray(items) ||
    items.length > 2000 ||
    !Array.isArray(reports) ||
    reports.length > 2000
  )
    throw invalid;
  const byID = new Map<number, MailItem>();
  for (const item of items) {
    if (
      !exact(item, [
        ...keys,
        ...checks,
        "reference",
        "at",
        "outcome",
        "warning",
      ]) ||
      !matches(scope, item) ||
      !id(item.reference) ||
      !Number.isSafeInteger(item.at) ||
      item.at < from ||
      item.at >= to ||
      !checks.every((key) => ["pass", "fail", "unknown"].includes(item[key])) ||
      !["held", "delivered", "rejected"].includes(item.outcome) ||
      !["none", "impersonation", "link", "attachment"].includes(item.warning)
    )
      throw invalid;
    const previous = byID.get(item.reference);
    if (
      previous &&
      (previous.at !== item.at ||
        previous.outcome !== item.outcome ||
        previous.warning !== item.warning ||
        checks.some((key) => previous[key] !== item[key]))
    )
      throw invalid;
    byID.set(item.reference, item);
  }
  const flags = new Map<number, MailReport["reason"]>();
  for (const report of reports) {
    if (
      !exact(report, [...keys, "reference", "reason"]) ||
      !matches(scope, report) ||
      !byID.has(report.reference) ||
      !reasons.includes(report.reason) ||
      (flags.has(report.reference) &&
        flags.get(report.reference) !== report.reason)
    )
      throw invalid;
    flags.set(report.reference, report.reason);
  }
  const rows = Array.from(byID.values(), (item) => ({
    ...item,
    report: flags.get(item.reference) ?? null,
  })).sort((a, b) => b.at - a.at || a.reference - b.reference);
  const counts = checks.map((key) => {
    const result = { key, pass: 0, fail: 0, unknown: 0 };
    for (const row of rows) result[row[key]]++;
    return result;
  });
  return {
    rows,
    counts,
    reported: flags.size,
    held: rows.filter((row) => row.outcome === "held").length,
  };
}
