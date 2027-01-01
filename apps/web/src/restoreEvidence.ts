import {
  alias,
  code,
  inRange,
  numberField,
  readReport,
  reject,
  type ReportScope,
} from "./reviewExport";

type Targets = { sources: string; age: string; point: string; time: string };
const checks = ["yes", "no", "unknown"] as const;
function elapsed(from: string | null, to: string | null, limit: number) {
  const seconds =
    from && to ? (Date.parse(to) - Date.parse(from)) / 1000 : null;
  if (seconds !== null && seconds < 0) reject();
  const status =
    seconds === null
      ? "Unknown"
      : seconds <= limit
        ? "Within target"
        : "Over target";
  return { seconds, limit, status };
}

export function recoveryReport(
  text: string,
  scope: ReportScope,
  input: Targets,
  now: number,
) {
  const { lines, fields, ...period } = readReport(text, scope, "WBR1");
  const [
    receipt,
    outage,
    restored,
    reopened,
    clocks,
    isolated,
    database,
    application,
    ...tail
  ] = fields;
  if (tail.length || Date.parse(period.to) > now) reject();
  const sourceIDs = input.sources.split(",").map((id) => alias(id.trim()));
  const expected = new Set(sourceIDs);
  if (sourceIDs.length > 100 || expected.size !== sourceIDs.length) reject();
  const age = numberField(input.age, 31536000),
    point = numberField(input.point, 31536000),
    time = numberField(input.time, 31536000);
  const moment = (v: string) => (v === "-" ? null : inRange(v, period));
  const interruption = moment(outage),
    commit = moment(restored),
    usable = moment(reopened);
  if (
    (commit && (!interruption || commit < interruption)) ||
    (usable && (!commit || usable < commit))
  )
    reject();
  const conditions = [
    { label: "Clock order", status: code(clocks, checks) },
    { label: "Isolated target", status: code(isolated, checks) },
    { label: "Database consistency", status: code(database, checks) },
    { label: "Application consistency", status: code(application, checks) },
  ];
  if ((database === "yes" || application === "yes") && !commit) reject();
  const reliable = clocks === "yes";
  const duration = elapsed(reliable ? interruption : null, usable, time);
  const observed = new Map<
    string,
    {
      copy: string | null;
      backup: string | null;
      continuous: string | null;
      verified: string;
      independent: string;
      encrypted: string;
    }
  >();
  for (const line of lines) {
    const [
      source,
      copy,
      backupAt,
      through,
      verified,
      independent,
      encrypted,
      ...extra
    ] = line.split(",");
    if (extra.length || !expected.has(source) || observed.has(source)) reject();
    const backup = moment(backupAt),
      continuous = moment(through);
    if (
      (backup && backup > (interruption ?? period.to)) ||
      (continuous && (!commit || !interruption || continuous > interruption))
    )
      reject();
    if (
      (copy === "-") !== !backup ||
      (!backup && [verified, independent, encrypted].some((x) => x === "yes"))
    )
      reject();
    observed.set(source, {
      copy: copy === "-" ? null : alias(copy),
      backup,
      continuous,
      verified: code(verified, checks),
      independent: code(independent, checks),
      encrypted: code(encrypted, checks),
    });
  }
  const rows = sourceIDs.map((source) => {
    const item = observed.get(source);
    const freshness = elapsed(
      reliable ? (item?.backup ?? null) : null,
      interruption ?? period.to,
      age,
    );
    const loss = elapsed(
      reliable ? (item?.continuous ?? null) : null,
      interruption,
      point,
    );
    const evidence = [item?.verified, item?.independent, item?.encrypted];
    const gaps =
      !item?.backup ||
      !item?.continuous ||
      !reliable ||
      evidence.includes("unknown");
    const failed =
      evidence.includes("no") ||
      freshness.status === "Over target" ||
      loss.status === "Over target";
    return { source, item, freshness, loss, gaps, failed };
  });
  const issues =
    conditions.some((c) => c.status === "no") ||
    rows.some((row) => row.failed) ||
    duration.status === "Over target";
  const incomplete =
    period.partial ||
    conditions.some((c) => c.status === "unknown") ||
    rows.some((row) => row.gaps) ||
    duration.seconds === null;
  return {
    ...period,
    receipt: alias(receipt),
    interruption,
    commit,
    usable,
    duration,
    conditions,
    rows,
    issues,
    incomplete,
  };
}
export function sampleRecovery() {
  return recoveryReport(
    [
      "WBR1,1,1,81,2026-12-27T08:00:00Z,2026-12-28T12:00:00Z,partial,2,201,2026-12-28T10:00:00Z,2026-12-28T10:06:00Z,2026-12-28T10:25:00Z,yes,yes,yes,yes",
      "5,101,2026-12-28T09:30:00Z,2026-12-28T09:58:00Z,yes,yes,yes",
      "6,102,2026-12-27T09:00:00Z,2026-12-28T09:42:00Z,yes,unknown,yes",
    ].join("\n"),
    { workspace: "1", location: "1", source: "81" },
    { sources: "5,6,7", age: "86400", point: "300", time: "1800" },
    Date.now(),
  );
}
