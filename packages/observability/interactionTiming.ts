import type { diagnostics } from "./diagnostics.ts";
type Report = ReturnType<typeof diagnostics>;
type Occurrence = Report["groups"][number]["occurrences"][number];

export type InteractionTiming = Pick<Report, "project" | "environment"> & {
  release: string;
  trace: string;
  operation: number;
  device: "desktop" | "mobile";
  inputAt: number;
  sentAt: number;
  receivedAt: number;
  faultAt: number;
  paintedAt: number;
};

// Join only approved local timings to the selected occurrence. Ambiguous joins
// never pick an arbitrary span or imply permission to read interaction history.
export function interactionTiming(
  report: Report,
  event: Occurrence,
  readings: readonly InteractionTiming[],
) {
  if (
    !event.trace ||
    event.runtime !== "browser" ||
    !Array.isArray(readings) ||
    readings.length > 10000
  )
    return null;
  const matches = readings.filter(
    (r) =>
      r &&
      r.project === report.project &&
      r.environment === report.environment &&
      r.release === event.release &&
      r.trace === event.trace &&
      r.faultAt === event.at,
  );
  if (matches.length !== 1) return null;
  const row = matches[0];
  const fields = [
    "project",
    "environment",
    "release",
    "trace",
    "operation",
    "device",
    "inputAt",
    "sentAt",
    "receivedAt",
    "faultAt",
    "paintedAt",
  ];
  const times = [
    row.inputAt,
    row.sentAt,
    row.receivedAt,
    row.faultAt,
    row.paintedAt,
  ];
  if (
    row.operation !== event.operation ||
    Object.keys(row).length !== fields.length ||
    !fields.every((k) => Object.hasOwn(row, k)) ||
    !["mobile", "desktop"].includes(row.device) ||
    !Number.isInteger(row.operation) ||
    row.operation < 1 ||
    row.operation > 65535 ||
    !times.every(
      (t, i) =>
        Number.isSafeInteger(t) &&
        t >= report.from &&
        t < report.to &&
        (!i || t >= times[i - 1]),
    ) ||
    row.paintedAt - row.inputAt > 300000
  )
    return null;
  const spans = report.timelines
    .find((t) => t.trace === event.trace)
    ?.entries.filter(
      (s) =>
        s.category === "http" &&
        s.release === row.release &&
        s.operation === row.operation &&
        s.at - s.ms >= row.sentAt &&
        s.at <= row.receivedAt,
    );
  const request = spans?.length === 1 ? spans[0] : null;
  const profile = request
    ? report.profiles.find(
        (p) =>
          p.trace === event.trace &&
          p.release === row.release &&
          p.runtime === request.runtime &&
          p.operation === request.operation &&
          p.request?.at === request.at &&
          p.request.ms === request.ms,
      )
    : undefined;
  return {
    device: row.device,
    operation: row.operation,
    total: row.paintedAt - row.inputAt,
    input: row.sentAt - row.inputAt,
    network: row.receivedAt - row.sentAt,
    paint: row.paintedAt - row.receivedAt,
    fault: row.faultAt - row.inputAt,
    request,
    profile,
  };
}
