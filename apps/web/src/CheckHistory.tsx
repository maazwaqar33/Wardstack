import { useState } from "react";
import type { Event, MonitorPolicy } from "../../../packages/observability";
import type { diagnostics } from "../../../packages/observability/diagnostics";
import { SignalTrace, type RelatedIssues } from "./SignalTrace";
import "./checkHistory.css";

type Check = Extract<Event, { kind: "uptime" | "job" }>;
const pageSize = 5;
const filters = ["All", "Failed", "Timed out", "Passed"] as const;
type Result = (typeof filters)[number];
function outcome(row: Check, policy: MonitorPolicy): Result {
  if (!row.ok) return "Failed";
  return row.ms > policy.timeoutMs ? "Timed out" : "Passed";
}

export function CheckHistory({
  rows,
  policy,
  report,
  related,
  stamp,
}: {
  rows: Check[];
  policy: MonitorPolicy;
  report: ReturnType<typeof diagnostics>;
  related: RelatedIssues;
  stamp: (at: number) => string;
}) {
  const [filter, show] = useState<Result>("All");
  const [page, go] = useState(0);
  const totals: Record<Result, number> = {
    All: rows.length,
    Failed: 0,
    "Timed out": 0,
    Passed: 0,
  };
  const matches = rows.filter((row) => {
    const result = outcome(row, policy);
    totals[result]++;
    return filter === "All" || result === filter;
  });
  const offset = page * pageSize;
  const pageRows = matches.slice(offset, offset + pageSize);
  return (
    <section className="check-history" aria-label="Recorded check-ins">
      <div className="check-history-tools">
        <h3>Observations</h3>
        <label>
          Result
          <select
            value={filter}
            onChange={(e) => {
              show(e.target.value as Result);
              go(0);
            }}
          >
            {filters.map((label) => (
              <option value={label} key={label}>
                {label} ({totals[label]})
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        Newest first · {totals.Failed} failed · {totals["Timed out"]} timed out
        · {policy.timeoutMs.toLocaleString()} ms limit
      </p>
      {pageRows.map((row, i) => {
        const result = outcome(row, policy);
        const linked =
          row.trace &&
          report.timelines.some(
            (t) =>
              t.trace === row.trace &&
              t.entries.some((s) => s.release === row.release),
          );
        return (
          <article key={[row.at, row.release, row.runtime, i].join("/")}>
            <div>
              <b data-failed={result !== "Passed"}>{result}</b> ·{" "}
              {row.ms.toLocaleString()} ms
              <small>
                {stamp(row.at)} · {row.runtime} · v{row.release}
              </small>
            </div>
            {linked ? (
              <SignalTrace
                title={
                  (row.kind === "job"
                    ? "Receipt worker"
                    : "Storefront uptime") +
                  " · " +
                  stamp(row.at)
                }
                label="Open trace"
                targets={[row]}
                report={report}
                related={related}
              />
            ) : row.trace ? (
              <small>Timing unavailable</small>
            ) : null}
          </article>
        );
      })}
      <div className="check-history-tools">
        <small role="status">
          {matches.length
            ? offset +
              1 +
              "–" +
              (offset + pageRows.length) +
              " of " +
              matches.length
            : "No matching observations"}
        </small>
        {matches.length > pageSize && (
          <div>
            <button
              type="button"
              disabled={page === 0}
              onClick={() => go(page - 1)}
            >
              Previous
            </button>
            <select
              aria-label="Observation page"
              value={page}
              onChange={(e) => go(Number(e.target.value))}
            >
              {Array.from(
                { length: Math.ceil(matches.length / pageSize) },
                (_, i) => (
                  <option key={i} value={i}>
                    Page {i + 1}
                  </option>
                ),
              )}
            </select>
            <button
              type="button"
              disabled={offset + pageSize >= matches.length}
              onClick={() => go(page + 1)}
            >
              Next
            </button>
          </div>
        )}
        {filter !== "All" && (
          <button
            type="button"
            onClick={() => {
              show("All");
              go(0);
            }}
          >
            Show all
          </button>
        )}
      </div>
    </section>
  );
}
