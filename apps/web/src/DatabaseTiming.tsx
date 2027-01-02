import { useMemo, useState } from "react";
import type { Event } from "../../../packages/observability";
import type { diagnostics } from "../../../packages/observability/diagnostics";
import { SignalTrace, type RelatedIssues } from "./SignalTrace";

type Report = ReturnType<typeof diagnostics>;
type Group = Report["signals"]["database"][number];
type Call = Extract<Event, { kind: "span" }>;
type Series = Pick<Event, "runtime" | "release" | "operation">;
const series = (row: Series) =>
  [row.runtime, row.release, row.operation].join("/");
function indexCalls(report: Report, events: readonly Event[]) {
  const groups = new Map<string, Call[]>();
  for (const row of report.signals.database) groups.set(series(row), []);
  const sorted: Call[] = [];
  for (const event of events) {
    if (
      event.kind !== "span" ||
      event.category !== "db" ||
      event.ms < report.signals.thresholdMs ||
      event.project !== report.project ||
      event.environment !== report.environment ||
      event.at < report.from ||
      event.at >= report.to ||
      !groups.has(series(event))
    )
      continue;
    sorted.push(event);
  }
  sorted.sort((a, b) => b.ms - a.ms || b.at - a.at);
  for (const row of sorted) groups.get(series(row))!.push(row);
  return { sorted, groups };
}
const size = 5;
export function DatabaseTiming({
  events,
  report,
  related,
  title,
}: {
  events: readonly Event[];
  report: Report;
  related: RelatedIssues;
  title: (row: Series) => string;
}) {
  const { sorted, groups } = useMemo(
    () => indexCalls(report, events),
    [events, report],
  );
  const [mode, choose] = useState("series");
  const [scope, select] = useState("");
  const [page, go] = useState(0);
  const data = report.signals;
  const rows: (Group | Call)[] =
    mode === "series"
      ? data.database
      : scope
        ? (groups.get(scope) ?? [])
        : sorted;
  const pages = Math.ceil(rows.length / size);
  const current = Math.min(page, Math.max(0, pages - 1));
  return (
    <article tabIndex={-1} data-health="database" aria-label="Database timing">
      <div className="ah-tools">
        <strong>Database timing</strong>
        <select
          aria-label="Database view"
          value={mode}
          onChange={(e) => {
            choose(e.target.value);
            select("");
            go(0);
          }}
        >
          <option value="series">Series</option>
          <option value="calls">Slow calls</option>
        </select>
      </div>
      <p>Slow at {data.thresholdMs} ms or more</p>
      {mode === "calls" && (
        <div className="ah-tools">
          <select
            style={{ minWidth: 0, maxWidth: "100%" }}
            aria-label="Slow call series"
            value={scope}
            onChange={(e) => {
              select(e.target.value);
              go(0);
            }}
          >
            <option value="">All series</option>
            {data.database.map((row) => (
              <option key={series(row)} value={series(row)}>
                {title(row)}
              </option>
            ))}
          </select>
        </div>
      )}
      <p role="status">
        {rows.length
          ? rows.length + (mode === "series" ? " series" : " slow calls")
          : mode === "series"
            ? "No database spans."
            : "No slow calls for this selection."}
        {pages > 1 && " · Page " + (current + 1) + " of " + pages}
      </p>
      {rows.slice(current * size, (current + 1) * size).map((row, i) =>
        "slow" in row ? (
          <div className="ah-signal" key={series(row)}>
            <b>
              {row.slow} of {row.count} slow · Max {row.max} ms
            </b>
            <p>{title(row)}</p>
            <p>
              p50 {row.p50} ms · p95 {row.p95} ms
            </p>
            {row.slow > 0 && (
              <button
                type="button"
                className="ah-gap"
                onClick={() => {
                  select(series(row));
                  choose("calls");
                  go(0);
                }}
              >
                Review slow calls
              </button>
            )}
          </div>
        ) : (
          <div
            className="ah-signal"
            key={[series(row), row.at, current, i].join("/")}
          >
            <b>
              {row.ms} ms · {new Date(row.at).toLocaleString()}
            </b>
            <p>{title(row)}</p>
            {row.trace ? (
              <SignalTrace
                related={related}
                report={report}
                targets={[row]}
                label="Open call trace"
                title={title(row) + " · " + row.ms + " ms"}
              />
            ) : (
              <small>No trace linked</small>
            )}
          </div>
        ),
      )}
      {pages > 1 && (
        <div className="ah-tools" role="group" aria-label="Database pages">
          <button
            type="button"
            className="ah-gap"
            disabled={current === 0}
            onClick={() => go(current - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="ah-gap"
            disabled={current + 1 === pages}
            onClick={() => go(current + 1)}
          >
            Next
          </button>
        </div>
      )}
    </article>
  );
}
