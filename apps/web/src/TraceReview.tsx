import { useMemo, useState } from "react";
import {
  traceFlags,
  summarizeTraces,
} from "../../../packages/observability/traceQuality";
import type { diagnostics } from "../../../packages/observability/diagnostics";
import { SignalTrace, type RelatedIssues } from "./SignalTrace";

type Report = ReturnType<typeof diagnostics>;
const labels = {
  missing: "Missing parent",
  timing: "Parent timing",
  gaps: "Time gaps",
  unlinked: "No span ID",
  multipleRoots: "Multiple roots",
};
type Flag = keyof typeof labels;
const kinds = Object.keys(labels) as Flag[];
const size = 5;

export function TraceReview({
  report,
  related,
}: {
  report: Report;
  related: RelatedIssues;
}) {
  const [filter, choose] = useState<Flag | "affected" | "all">("affected");
  const [index, page] = useState(0);
  const summary = useMemo(() => summarizeTraces(report.timelines), [report]);
  const matches = useMemo(
    () =>
      report.timelines
        .map((t) => {
          const flags = traceFlags(t);
          const tags = kinds.filter((k) => flags[k]);
          return { timeline: t, tags };
        })
        .filter(
          (row) =>
            filter === "all" ||
            (filter === "affected"
              ? row.tags.length > 0
              : row.tags.includes(filter)),
        )
        .sort((a, b) => b.timeline.end - a.timeline.end),
    [filter, report],
  );
  const current = Math.min(
    index,
    Math.max(0, Math.ceil(matches.length / size) - 1),
  );
  const start = current * size;
  const visible = matches.slice(start, start + size);
  return (
    <details className="ah-review trace-review">
      <summary>
        Trace quality · {summary.affected} of {summary.traces} flagged
      </summary>
      <label>
        Show traces{" "}
        <select
          value={filter}
          onChange={(e) => {
            choose(e.target.value as typeof filter);
            page(0);
          }}
        >
          <option value="affected">Flagged ({summary.affected})</option>
          <option value="all">All ({summary.traces})</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {labels[k]} ({summary.flags[k]})
            </option>
          ))}
        </select>
      </label>
      <p role="status">
        {visible.length
          ? start +
            1 +
            "–" +
            (start + visible.length) +
            " of " +
            matches.length +
            " · Newest first"
          : "No matching traces."}
      </p>
      {visible.map(({ timeline, tags }) => {
        const title = new Date(timeline.end).toLocaleString();
        const rows = timeline.entries;
        const selected =
          rows.find(
            (row) =>
              (filter === "missing" && row.parent && !row.parentRelease) ||
              (filter === "timing" && row.outsideParent) ||
              (filter === "unlinked" && !row.span),
          ) ??
          rows.find(
            (row) => row.outsideParent || row.missingParent || !row.span,
          ) ??
          rows[0];
        return (
          <article key={timeline.trace}>
            <div>
              <b>{title}</b> · {rows.length} spans ·{" "}
              {timeline.coverage.elapsedMs} ms
              <small>
                {tags.map((tag) => labels[tag]).join(" · ") || "No flags"}
              </small>
            </div>
            <SignalTrace
              report={report}
              related={related}
              title={"Trace · " + title}
              label="Inspect"
              targets={[selected, ...rows.filter((r) => r !== selected)]}
            />
          </article>
        );
      })}
      {matches.length > size && (
        <div role="group" aria-label="Trace pages">
          <button
            type="button"
            disabled={!current}
            onClick={() => page(current - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={start + size >= matches.length}
            onClick={() => page(current + 1)}
          >
            Next
          </button>
        </div>
      )}
      <small>
        All trace timings in this period and release selection, including
        unmapped services. Each observation opens its own release.
      </small>
    </details>
  );
}
