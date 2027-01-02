import { Tip } from "./Primitives";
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
  return { events, links, runtimes, releases };
}

function logThreshold(
  bins: readonly { count: number }[],
  value: string,
  required: number,
) {
  const valid = value === "" || /^[1-9]\d{0,4}$/.test(value);
  const limit = Number(value);
  const hits: number[] = [];
  let episodes = 0,
    run = 0;
  if (valid && limit > 0) {
    bins.forEach((b, i) => {
      run = b.count >= limit ? run + 1 : 0;
      if (run === required) episodes++;
      if (run >= required) hits.push(i);
    });
  }
  return { valid, hits, episodes };
}
export type LogView = {
  threshold: string;
  required: number;
  scope: string;
  runtime: string;
  release: string;
  linkage: string;
  interval: number;
  individual: boolean;
  level: string;
  search: string;
};
export type LogLibrary = {
  scope: string;
  saved: LogView[];
  save: (items: LogView[]) => void;
};
function describe(v: LogView) {
  return [
    v.individual ? "Events" : "Series",
    v.level === "all" ? "" : v.level,
    v.runtime,
    v.release,
    v.linkage === "missing" ? "no trace" : v.linkage,
    v.interval >= 0 ? "Interval " + (v.interval + 1) : "",
    v.threshold ? v.threshold + "+ for " + v.required : "",
    v.search,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function LogExplorer({
  errorRequest,
  library: { scope, saved, save },
  report,
  names,
  related,
}: {
  errorRequest: boolean;
  library: LogLibrary;
  report: Report;
  names: Record<number, string>;
  related: RelatedIssues;
}) {
  const [runtime, setRuntime] = useState(""),
    [release, setRelease] = useState(""),
    [linkage, setLinkage] = useState("");
  const { events, links, runtimes, releases } = useMemo(
    () => indexLogs(report, linkage),
    [report, linkage],
  );
  const [individual, view] = useState(false);
  const [level, filter] = useState("all");
  const [search, find] = useState("");
  const [page, go] = useState(0);
  const [notice, say] = useState("");
  const [interval, chooseInterval] = useState(-1);
  const [threshold, setThreshold] = useState(""),
    [required, setRequired] = useState(1);
  const currentView = {
    threshold,
    required: threshold ? required : 1,
    interval,
    scope,
    runtime,
    release,
    linkage,
    level,
    individual,
    search: search.trim(),
  };
  function apply(v: LogView) {
    setRelease(v.release);
    setRuntime(v.runtime);
    setLinkage(v.linkage);
    view(v.individual);
    chooseInterval(v.interval);
    setThreshold(v.threshold);
    setRequired(v.required);
    filter(v.level);
    find(v.search);
    go(0);
  }
  const [previous, remember] = useState<{
    filters: LogView;
    page: number;
  } | null>(null);
  const [requested, setRequested] = useState(false);
  if (requested !== errorRequest) {
    setRequested(errorRequest);
    if (errorRequest) {
      if (!previous) remember({ filters: currentView, page });
      apply({
        scope,
        level: "error",
        individual: true,
        release: "",
        runtime: "",
        linkage: "",
        threshold: "",
        required: 1,
        interval: -1,
        search: "",
      });
      say("Showing error logs for the selected deployment.");
    }
  }
  const views = saved.filter((v) => v.scope === scope);
  const selected = views.findIndex((v) =>
    Object.entries(currentView).every(
      ([k, value]) => v[k as keyof LogView] === value,
    ),
  );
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
  const bins = Array.from({ length: 6 }, (_, i) => ({
    from: report.from + Math.floor((i * (report.to - report.from)) / 6),
    to: report.from + Math.floor(((i + 1) * (report.to - report.from)) / 6),
    count: 0,
  }));
  const visible: Log[] = [];
  const rows = new Map<string, Log[]>();
  for (const event of events) {
    if (!matches(event)) continue;
    const i = bins.findIndex((b) => event.at >= b.from && event.at < b.to);
    if (i < 0) continue;
    bins[i].count++;
    if (interval !== -1 && i !== interval) continue;
    visible.push(event);
    const key = seriesKey(event);
    const batch = rows.get(key) ?? [];
    batch.push(event);
    rows.set(key, batch);
  }
  const { valid, episodes, hits } = logThreshold(bins, threshold, required);
  const peak = Math.max(1, ...bins.map((b) => b.count));
  const range = (b: (typeof bins)[number]) =>
    new Date(b.from).toLocaleString() +
    " – " +
    new Date(b.to - 1).toLocaleString();
  const results: (Series | Log)[] = individual
    ? visible
    : report.signals.logs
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
    <article
      data-health="log-errors"
      tabIndex={-1}
      aria-label="Coded logs"
      onChangeCapture={() => say("")}
    >
      {previous && (
        <button
          type="button"
          className="ah-gap"
          onClick={() => {
            apply(previous.filters);
            go(previous.page);
            remember(null);
            say("Log view restored.");
          }}
        >
          Restore log view
        </button>
      )}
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
      <div className="ah-tools" role="group" aria-label="Session log views">
        {views.length > 0 && (
          <select
            style={{ maxWidth: "100%", minWidth: 0 }}
            aria-label="Saved log views"
            value={selected}
            onChange={(e) => {
              const v = views[Number(e.target.value)];
              if (!v) return;
              apply(v);
              say("Log view applied.");
            }}
          >
            <option disabled value={-1}>
              Saved views ({views.length})
            </option>
            {views.map((v, i) => (
              <option key={i} value={i}>
                {describe(v)}
              </option>
            ))}
          </select>
        )}
        {selected < 0 ? (
          <button
            className="ah-gap"
            type="button"
            disabled={views.length >= 8 || !valid}
            onClick={() => {
              save([...saved, currentView]);
              say("Log view saved for this session.");
            }}
          >
            Save log view
          </button>
        ) : (
          <button
            type="button"
            className="ah-gap"
            onClick={() => {
              save(saved.filter((v) => v !== views[selected]));
              say("Saved view removed. Filters kept.");
            }}
          >
            Remove saved view
          </button>
        )}
      </div>
      <small role="status">
        {views.length >= 8
          ? "Eight views saved for this scope. Remove one to save another."
          : notice}
      </small>
      <details className="log-limit">
        <summary>
          Count preview
          {!valid
            ? " · Check limit"
            : threshold
              ? " · " + episodes + " runs"
              : ""}
        </summary>
        <div className="ah-project-fields">
          <label>
            Events per interval
            <input
              inputMode="numeric"
              maxLength={5}
              placeholder="Off"
              value={threshold}
              aria-invalid={!valid}
              onChange={(e) => setThreshold(e.target.value)}
            />
          </label>
          <label>
            Consecutive intervals
            <select
              value={required}
              disabled={!threshold}
              onChange={(e) => setRequired(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        <p role="status">
          {!valid
            ? "Enter a whole number from 1 to 99999."
            : threshold
              ? hits.length +
                " qualifying intervals · " +
                episodes +
                " runs · No notifications"
              : "Preview only · No notifications"}
        </p>
        {hits.length > 0 && (
          <button
            type="button"
            className="ah-gap"
            onClick={() => {
              chooseInterval(hits.find((i) => i > interval) ?? hits[0]);
              go(0);
              say("");
            }}
          >
            Next qualifying interval
          </button>
        )}
        {threshold && (
          <button
            type="button"
            className="ah-gap"
            onClick={() => {
              setThreshold("");
              setRequired(1);
              say("");
            }}
          >
            Turn off
          </button>
        )}
      </details>
      <div
        className="log-volume"
        role="group"
        aria-label="Matching events by time, oldest first"
      >
        {bins.map((b, i) => {
          const label =
            range(b) +
            " · " +
            b.count +
            " events" +
            (hits.includes(i) ? " · Qualifies" : "");
          return (
            <Tip key={i} label={label}>
              <button
                type="button"
                aria-label={label}
                aria-pressed={i === interval}
                onClick={() => {
                  chooseInterval(i === interval ? -1 : i);
                  go(0);
                  say("");
                }}
              >
                <span>
                  {hits.includes(i) ? "◆ " : ""}
                  {b.count}
                </span>
                <i
                  aria-hidden="true"
                  style={{
                    height: b.count
                      ? Math.max(3, Math.round((36 * b.count) / peak))
                      : 1,
                  }}
                />
              </button>
            </Tip>
          );
        })}
      </div>
      <small aria-live="polite">
        {interval < 0 ? "Events · Oldest to newest" : range(bins[interval])}
      </small>
      {interval >= 0 && (
        <button
          className="ah-gap"
          type="button"
          onClick={() => {
            chooseInterval(-1);
            go(0);
            say("");
          }}
        >
          Show full period
        </button>
      )}
      <p role="status">
        {results.length
          ? results.length +
            (individual ? " matching events" : " matching series")
          : "No matching logs."}
        {pages > 1 && " · Page " + (current + 1) + " of " + pages}
      </p>
      {(search ||
        level !== "all" ||
        runtime ||
        release ||
        linkage ||
        threshold ||
        interval >= 0) && (
        <button
          type="button"
          className="ah-gap"
          onClick={() => {
            find("");
            filter("all");
            setRuntime("");
            setRelease("");
            setLinkage("");
            setThreshold("");
            setRequired(1);
            chooseInterval(-1);
            go(0);
            say("");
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
