import {
  traceCoverage,
  type diagnostics,
} from "../../../packages/observability/diagnostics";
type Row = ReturnType<
  typeof diagnostics
>["timelines"][number]["entries"][number];

export function traceNote(row: Row) {
  if (!row.span) return "No span ID";
  if (row.parentRelease && row.parentRelease !== row.release)
    return "Parent in another release";
  if (row.parent && !row.parentRelease) return "Parent missing";
  return [
    row.missingParent && "Ancestor missing",
    row.outsideParent && "Outside parent timing",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function TraceCoverage({ rows }: { rows: readonly Row[] }) {
  const info = traceCoverage(rows);
  if (!rows.length) return null;
  return (
    <details className="ah-review">
      <summary>
        Observed {info.coveredMs} of {info.elapsedMs} ms
        {info.missingLinks > 0 && " · Missing links " + info.missingLinks}
        {info.outside > 0 && " · Timing conflicts " + info.outside}
      </summary>
      <p>
        {info.gaps
          ? info.unobservedMs +
            " ms between spans · Longest gap " +
            info.longestGapMs +
            " ms"
          : "No gaps between supplied spans."}
      </p>
      <p>
        Missing parents in this release · {info.missingLinks}. Spans without IDs
        · {info.unlinked}.
      </p>
      <small>
        Overlaps count once. Gaps do not establish idle time. Check clock
        alignment and asynchronous work before interpreting timing conflicts.
      </small>
    </details>
  );
}
