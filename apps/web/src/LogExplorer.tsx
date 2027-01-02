import { useMemo, useState } from "react";
import type { diagnostics } from "../../../packages/observability/diagnostics";
import { SignalTrace, type RelatedIssues } from "./SignalTrace";

type Report = ReturnType<typeof diagnostics>;
type Log = Report["logs"][number];
type Series = Report["signals"]["logs"][number];
const seriesKey = (row: Series | Log) =>
  [row.release, row.runtime, row.operation, row.level, row.code].join("/");
const pageSize = 5;
function indexLogs(report: Report, linkage: string) {
  const links = new Map<string, { id: string; index: number } | null>();
  for (const group of report.groups)
    group.occurrences.forEach((event, index) => {
      if (!event.trace) return;
      const id = event.release + "/" + event.trace;
      links.set(id, links.has(id) ? null : { id: group.id, index });
    });
  const runtimes = [...new Set(report.logs.map((e) => e.runtime))].sort();
  const releases = [...new Set(report.logs.map((e) => e.release))].sort(
    (a, b) => b.localeCompare(a, "en", { numeric: true }),
  );
  const events = report.logs
    .filter((e) => {
      if (!linkage) return true;
      if (!e.trace) return linkage === "missing";
      const matched = links.has(e.release + "/" + e.trace);
      return matched ? linkage === "linked" : linkage === "unlinked";
    })
    .sort((a, b) => b.at - a.at);
  const rows = new Map<string, Log[]>();
  for (const event of events) {
    const key = seriesKey(event);
    const batch = rows.get(key) ?? [];
    batch.push(event);
    rows.set(key, batch);
  }
  return { events, rows, links, runtimes, releases };
}

export function LogExplorer({
  report,
  names,
  related,
}: {
  report: Report;
  names: Record<number, string>;
  related: RelatedIssues;
}) {
  const [runtime, setRuntime] = useState(""),
    [release, setRelease] = useState(""),
    [linkage, setLinkage] = useState("");
  const { events, rows, links, runtimes, releases } = useMemo(
    () => indexLogs(report, linkage),
    [report, linkage],
  );
  const [individual, view] = useState(false);
  const [level, filter] = useState("all");
  const [search, find] = useState("");
  const [page, go] = useState(0);
  const terms = search.trim().toLowerCase().split(/\s+/);
  const title = (row: Series | Log) =>
    (names[row.operation] ?? "Operation " + row.operation) +
    " · " +
    row.runtime +
    " · v" +
    row.release;
  const matches = (row: Series | Log) => {
    if (
      (runtime && runtime !== row.runtime) ||
      (release && release !== row.release)
    )
      return false;
    if (level !== "all" && row.level !== level) return false;
    const text = [row.code, row.label, row.level, title(row), row.operation]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  };
  const results: (Series | Log)[] = individual
    ? events.filter(matches)
    : report.signals.logs
        .filter(matches)
        .flatMap((row) => {
          const batch = rows.get(seriesKey(row));
          return batch
            ? [{ ...row, count: batch.length, last: batch[0].at }]
            : [];
        })
        .sort((a, b) => b.count - a.count || b.last - a.last);
  const pages = Math.ceil(results.length / pageSize);
  const current = Math.max(0, Math.min(page, pages - 1));
  return (
    <article>
      <div className="ah-tools">
        <strong>Coded logs</strong>
        <select
          aria-label="Log view"
          value={individual ? "events" : "series"}
          onChange={(e) => {
            view(e.target.value === "events");
            go(0);
          }}
        >
          <option value="series">Series</option>
          <option value="events">Events</option>
        </select>
        <select
          aria-label="Log level"
          value={level}
          onChange={(e) => {
            filter(e.target.value);
            go(0);
          }}
        >
          <option value="all">All levels</option>
          <option value="info">Info</option>
          <option value="warn">Warnings</option>
          <option value="error">Errors</option>
        </select>
      </div>
      <div className="ah-project-fields">
        <label>
          Find coded logs
          <input
            type="search"
            autoComplete="off"
            maxLength={80}
            value={search}
            onChange={(e) => {
              find(e.target.value);
              go(0);
            }}
            placeholder="Code, label or operation"
          />
        </label>
      </div>
      <div className="ah-tools" role="group" aria-label="Log filters">
        <select
          aria-label="Log runtime"
          value={runtime}
          onChange={(e) => {
            setRuntime(e.target.value);
            go(0);
          }}
        >
          <option value="">All runtimes</option>
          {runtimes.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <select
          aria-label="Log release"
          value={release}
          onChange={(e) => {
            setRelease(e.target.value);
            go(0);
          }}
        >
          <option value="">All releases</option>
          {releases.map((n) => (
            <option key={n} value={n}>
              v{n}
            </option>
          ))}
        </select>
        <select
          aria-label="Log issue link"
          value={linkage}
          onChange={(e) => {
            setLinkage(e.target.value);
            go(0);
          }}
        >
          <option value="">Any issue link</option>
          <option value="linked">With issue</option>
          <option value="unlinked">No issue match</option>
          <option value="missing">No trace</option>
        </select>
      </div>
      <p role="status">
        {results.length
          ? results.length +
            (individual ? " matching events" : " matching series")
          : "No matching logs."}
        {pages > 1 && " · Page " + (current + 1) + " of " + pages}
      </p>
      {(search || level !== "all" || runtime || release || linkage) && (
        <button
          type="button"
          className="ah-gap"
          onClick={() => {
            find("");
            filter("all");
            setRuntime("");
            setRelease("");
            setLinkage("");
            go(0);
          }}
        >
          Clear log filters
        </button>
      )}
      {results
        .slice(current * pageSize, (current + 1) * pageSize)
        .map((row, i) => {
          const event = "at" in row ? row : null;
          const link = event?.trace
            ? links.get(event.release + "/" + event.trace)
            : undefined;
          const fault = link && related.faults.get(link.id);
          const when = event ? new Date(event.at).toLocaleString() : "";
          return (
            <div
              className="ah-signal"
              key={[seriesKey(row), when, current, i].join("/")}
            >
              <b>
                {"count" in row && row.count + " × "}
                {row.label ?? "Code " + row.code}
              </b>
              {event && <p>{when}</p>}
              <p>
                {row.level} · {row.code} · {title(row)}
              </p>
              {link && fault && (
                <button
                  type="button"
                  className="ah-gap"
                  onClick={() => related.open(link.id, link.index)}
                >
                  Open {fault}
                </button>
              )}
              {event && !event.trace ? (
                <small>No trace linked</small>
              ) : (
                <SignalTrace
                  related={related}
                  title={
                    "Code " +
                    row.code +
                    " · " +
                    title(row) +
                    (when ? " · " + when : "")
                  }
                  label={event ? "Trace details" : "Review occurrences"}
                  report={report}
                  targets={event ? [event] : (rows.get(seriesKey(row)) ?? [])}
                />
              )}
            </div>
          );
        })}
      {pages > 1 && (
        <div className="ah-tools" role="group" aria-label="Log pages">
          <button
            className="ah-gap"
            type="button"
            disabled={!current}
            onClick={() => go(current - 1)}
          >
            Previous
          </button>
          <button
            className="ah-gap"
            type="button"
            disabled={current + 1 >= pages}
            onClick={() => go(current + 1)}
          >
            Next
          </button>
        </div>
      )}
    </article>
  );
}
