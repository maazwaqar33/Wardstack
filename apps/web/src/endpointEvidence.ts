import {
  alias,
  optional,
  code,
  readReport,
  inRange,
  reject,
  numberField,
  type ReportScope,
} from "./reviewExport";
import type { Asset } from "./data";
const kinds = ["file", "service", "collector", "recovery"] as const;
function selection(text: string) {
  const expected = new Map<
    string,
    { kind: (typeof kinds)[number]; id: string }
  >();
  for (const entry of text.split(",")) {
    const [kind, id, ...extra] = entry.trim().split(":");
    const key = kind + "/" + id;
    if (extra.length || expected.has(key) || expected.size >= 100) reject();
    expected.set(key, { kind: code(kind, kinds), id: alias(id) });
  }
  return expected;
}
export function endpointReport(
  text: string,
  scope: ReportScope,
  targets: string,
  minutes: string,
  now: number,
) {
  const { fields, lines, ...period } = readReport(text, scope, "WEP1");
  const age = numberField(minutes, 43200);
  if (fields.length || !age || Date.parse(period.to) > now) reject();
  const expected = selection(targets);
  const found = new Map<
    string,
    {
      at: string;
      before: string | null;
      after: string | null;
      reference: string | null;
      condition: string;
    }
  >();
  for (const line of lines) {
    const [kind, id, at, baseline, observed, status, reference, ...tail] =
      line.split(",");
    const key = kind + "/" + id;
    if (tail.length || !expected.has(key) || found.has(key)) reject();
    const before = optional(baseline),
      after = optional(observed);
    if (kind === "file") code(status, ["present", "absent", "unknown"]);
    if (kind === "service")
      code(status, ["running", "stopped", "missing", "unknown"]);
    if (kind === "collector")
      code(status, ["reporting", "delayed", "interrupted", "unknown"]);
    if (kind === "recovery")
      code(status, ["verified", "overdue", "failed", "unknown"]);
    if ((kind === "collector" || kind === "recovery") && (before || after))
      reject();
    if (["absent", "missing", "unknown"].includes(status) && after) reject();
    found.set(key, {
      at: inRange(at, period),
      before,
      after,
      condition: status,
      reference: optional(reference),
    });
  }
  const rows = Array.from(expected, ([key, target]) => {
    const observation = found.get(key);
    const compares = target.kind === "file" || target.kind === "service";
    const stale =
      !!observation && now - Date.parse(observation.at) >= age * 60000;
    const changed = !!(
      observation?.before &&
      observation.after &&
      observation.before !== observation.after
    );
    const gaps =
      !observation ||
      stale ||
      observation.condition === "unknown" ||
      (compares && (!observation.before || !observation.after));
    const concern =
      !!observation &&
      (changed ||
        [
          "stopped",
          "missing",
          "absent",
          "interrupted",
          "delayed",
          "overdue",
          "failed",
        ].includes(observation.condition));
    const status = !observation
      ? "Unobserved"
      : changed
        ? "Revision changed"
        : compares && observation.before && observation.after
          ? "Revision unchanged"
          : compares
            ? "Comparison unavailable"
            : "Status report";
    return {
      key,
      ...target,
      observation,
      changed,
      status,
      stale,
      gaps,
      concern,
    };
  });
  rows.sort(
    (a, b) =>
      Number(b.concern) - Number(a.concern) || Number(b.gaps) - Number(a.gaps),
  );
  return { ...period, rows, age, asOf: new Date(now).toISOString() };
}
export function endpointSample(asset: Asset) {
  const source = asset.inventory.source!;
  const now = Date.parse(asset.inventory.assessment!.assessed_at);
  const at = asset.inventory.versions[0]?.last_observed;
  const iso = (ms: number) =>
    new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  const rows: string[] = [];
  if (at) {
    const time = iso(Date.parse(at));
    const file = asset.name === "web-prod-03" ? "2" : "1";
    const service = asset.name === "queue-04" ? "3" : "1";
    rows.push(
      "file,1," + time + ",1," + file + ",present,-",
      "service,2," + time + ",1," + service + ",running,-",
      "collector,3," +
        time +
        ",-,-," +
        (asset.state === "Delayed" ? "delayed" : "reporting") +
        ",-",
      "recovery,4," +
        time +
        ",-,-," +
        (asset.name === "storage-02" ? "overdue,-" : "verified,17"),
    );
  }
  return endpointReport(
    [
      "WEP1,1,1," +
        source +
        "," +
        iso(now - 86400000) +
        "," +
        iso(now) +
        "," +
        (asset.state === "Reporting" ? "complete" : "partial") +
        "," +
        rows.length,
      ...rows,
    ].join("\n"),
    { workspace: "1", location: "1", source },
    "file:1,service:2,collector:3,recovery:4",
    "5",
    now,
  );
}
