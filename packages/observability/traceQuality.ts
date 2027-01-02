import { diagnostics, type DiagnosticWindow } from "./diagnostics.ts";
import type { Event } from "./index.ts";

type Timeline = ReturnType<typeof diagnostics>["timelines"][number];

export function traceFlags(timeline: Timeline) {
  const { coverage, entries } = timeline;
  const roots = entries.filter((row) => row.span && !row.parent).length;
  return {
    missing: coverage.missingLinks > 0,
    timing: coverage.outside > 0,
    gaps: coverage.gaps > 0,
    unlinked: coverage.unlinked > 0,
    multipleRoots: roots > 1,
    multiRuntime: entries.some((row) => row.runtime !== entries[0].runtime),
    multiRelease: entries.some((row) => row.release !== entries[0].release),
  };
}

export function summarizeTraces(timelines: readonly Timeline[]) {
  let spans = 0,
    missingLinks = 0,
    outsideParent = 0,
    withoutSpanID = 0,
    elapsedMs = 0,
    coveredMs = 0;
  let affected = 0,
    missing = 0,
    timing = 0,
    gaps = 0,
    unlinked = 0,
    multipleRoots = 0,
    multiRuntime = 0,
    multiRelease = 0;
  for (const timeline of timelines) {
    const flags = traceFlags(timeline);
    const row = timeline.coverage;
    spans += row.spans;
    missingLinks += row.missingLinks;
    outsideParent += row.outside;
    withoutSpanID += row.unlinked;
    elapsedMs += row.elapsedMs;
    coveredMs += row.coveredMs;
    if (flags.missing) missing++;
    if (flags.timing) timing++;
    if (flags.gaps) gaps++;
    if (flags.unlinked) unlinked++;
    if (flags.multipleRoots) multipleRoots++;
    if (flags.multiRuntime) multiRuntime++;
    if (flags.multiRelease) multiRelease++;
    if (
      flags.missing ||
      flags.timing ||
      flags.gaps ||
      flags.unlinked ||
      flags.multipleRoots
    )
      affected++;
  }
  const traces = timelines.length;
  return {
    traces,
    affected,
    affectedRatio: traces ? affected / traces : null,
    flags: { missing, timing, gaps, unlinked, multipleRoots },
    multiRuntime,
    multiRelease,
    spans,
    missingLinks,
    outsideParent,
    withoutSpanID,
    coveredRatio: elapsedMs ? coveredMs / elapsedMs : null,
  };
}

// Emit counts and ratios only. Nothing from a row or the supplied policy
// is spread into the output, even for an empty selection.
export function traceQuality(
  policy: DiagnosticWindow,
  events: readonly Event[],
) {
  const report = diagnostics(events, policy);
  const timing = new Set(report.timelines.map((t) => t.trace));
  let spansWithoutTrace = 0,
    errorsWithoutTrace = 0,
    errorsWithoutTiming = 0,
    errorsWithTiming = 0;
  for (const row of events) {
    if (row.kind === "span" && !row.trace) spansWithoutTrace++;
    if (row.kind !== "error") continue;
    if (!row.trace) errorsWithoutTrace++;
    else if (!timing.has(row.trace)) errorsWithoutTiming++;
    else errorsWithTiming++;
  }
  return {
    ...summarizeTraces(report.timelines),
    spansWithoutTrace,
    errorsWithoutTrace,
    errorsWithoutTiming,
    errorsWithTiming,
  };
}
