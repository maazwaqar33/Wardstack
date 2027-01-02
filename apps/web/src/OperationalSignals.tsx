import { useState } from "react";
import { RuntimeBudget } from "./RuntimeBudget";
import {
  deliveryHealth,
  measurementSummary,
} from "../../../packages/observability/health";
import type { diagnostics } from "../../../packages/observability/diagnostics";
import type { Event } from "../../../packages/observability";
import { SignalTrace, type RelatedIssues } from "./SignalTrace";

function AdapterHealth({ now }: { now: number }) {
  const sample = deliveryHealth(
    {
      accepted: 96,
      dropped: 12,
      suppressed: 7,
      sampledOut: 3,
      disabled: false,
      lastAttempt: now - 2000,
      lastAccepted: now - 8000,
    },
    {
      restored: 2,
      delivered: 94,
      queued: 3,
      writing: 1,
      retries: 2,
      refused: 1,
      failedWrites: 0,
      uncertainWrites: 0,
      available: true,
    },
    1,
  );
  const measurements = measurementSummary({
    runtime: "node",
    mode: "local",
    overhead: null,
    redaction: null,
    navigation: null,
  });
  return (
    <details className="ah-review">
      <summary>
        Node adapter · {sample.pending} pending · Synthetic counters
      </summary>
      <section className="ah-preview">
        <strong>Store API · v2.8.0 · Since sample startup</strong>
        <p>
          {sample.attempted} attempts · {sample.admitted} admitted ·{" "}
          {sample.sampledOut} sampled out · {sample.suppressed} suppressed ·{" "}
          {sample.denied} denied · {sample.refused} refused ·{" "}
          {sample.otherDrops} other drops
        </p>
        <p>
          {sample.restored} restored · {sample.delivered} delivered ·{" "}
          {sample.queued} queued · {sample.writing} writing · {sample.retries}{" "}
          retries
        </p>
        <p>
          {sample.failedWrites} failed writes · {sample.uncertainWrites}{" "}
          unconfirmed writes · Balance difference {sample.difference}
        </p>
        {sample.lastAttempt && sample.lastAccepted && (
          <p>
            Last attempt {new Date(sample.lastAttempt).toLocaleTimeString()} ·
            Last admission {new Date(sample.lastAccepted).toLocaleTimeString()}
          </p>
        )}
        {!measurements.overhead &&
          !measurements.redaction &&
          !measurements.navigation && (
            <p>
              Host measurements for overhead, redaction and navigation are
              pending.
            </p>
          )}
        <RuntimeBudget />
      </section>
    </details>
  );
}

export function OperationalSignals({
  related,
  report,
  events,
  names,
  sampleTime,
}: {
  report: ReturnType<typeof diagnostics>;
  related: RelatedIssues;
  events: readonly Event[];
  names: Record<number, string>;
  sampleTime?: number;
}) {
  const data = report.signals;
  const matches = (
    event: Event,
    row: Pick<Event, "release" | "runtime" | "operation">,
  ) =>
    event.release === row.release &&
    event.runtime === row.runtime &&
    event.operation === row.operation &&
    event.project === report.project &&
    event.environment === report.environment &&
    event.at >= report.from &&
    event.at < report.to;
  const slowCalls = (row: (typeof data.database)[number]) =>
    events
      .filter(
        (e): e is Extract<Event, { kind: "span" }> =>
          e.kind === "span" &&
          e.category === "db" &&
          e.ms >= data.thresholdMs &&
          matches(e, row),
      )
      .sort((a, b) => b.ms - a.ms || b.at - a.at);
  const job = (row: (typeof data.jobs)[number]) => {
    const runs = events.filter(
      (e) =>
        e.kind === "job" &&
        e.ms === row.ms &&
        e.at === row.at &&
        e.ok === row.ok &&
        matches(e, row),
    );
    return runs.length === 1 ? runs : [];
  };
  const [level, filter] = useState("all");
  const [search, find] = useState("");
  const terms = search.trim().toLowerCase().split(/\s+/);
  const logs = data.logs.filter((row) => {
    if (level !== "all" && row.level !== level) return false;
    const text = [
      row.code,
      row.label,
      row.level,
      row.runtime,
      "v" + row.release,
      names[row.operation],
      row.operation,
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  const count = data.logs.reduce((total, row) => total + row.count, 0);
  const slow = data.database.reduce((total, row) => total + row.slow, 0);
  const title = (row: {
    operation: number;
    release: string;
    runtime: string;
  }) =>
    (names[row.operation] ?? "Operation " + row.operation) +
    " · " +
    row.runtime +
    " · v" +
    row.release;
  if (!count && !data.database.length && !data.jobs.length) return null;
  return (
    <details className="panel ah-compare" data-health="operations">
      <summary>
        Operations · {count} log events · {slow} slow database calls ·{" "}
        {data.jobs.length} job series
      </summary>
      {sampleTime !== undefined && <AdapterHealth now={sampleTime} />}
      {data.omitted > 0 && (
        <p role="status">
          Series limit reached · {data.omitted} observations omitted
        </p>
      )}
      <div>
        <article>
          <div className="ah-tools">
            <strong>Coded logs</strong>
            <select
              aria-label="Log level"
              value={level}
              onChange={(e) => filter(e.target.value)}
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
                onChange={(e) => find(e.target.value)}
                placeholder="Code, label or operation"
              />
            </label>
          </div>
          <p role="status">
            {logs.length
              ? logs.length + " matching series"
              : "No matching logs."}
          </p>
          {(search || level !== "all") && (
            <button
              type="button"
              className="ah-gap"
              onClick={() => {
                find("");
                filter("all");
              }}
            >
              Clear log filters
            </button>
          )}
          {logs.map((row) => (
            <div
              className="ah-signal"
              key={[title(row), row.level, row.code].join("/")}
            >
              <b>
                {row.count} × {row.label ?? "Code " + row.code}
              </b>
              <p>
                {row.level} · {row.code} · {title(row)}
              </p>
              <SignalTrace
                related={related}
                title={"Code " + row.code + " · " + title(row)}
                label="Review occurrences"
                report={report}
                targets={report.logs
                  .filter(
                    (item) =>
                      matches(item, row) &&
                      item.code === row.code &&
                      item.level === row.level,
                  )
                  .reverse()}
              />
            </div>
          ))}
        </article>
        <article>
          <strong>Database timing</strong>
          <p>Slow at {data.thresholdMs} ms or more</p>
          {!data.database.length && <p>No database spans.</p>}
          {data.database.map((row) => (
            <div className="ah-signal" key={title(row)}>
              <b>
                {row.slow} of {row.count} slow · Max {row.max} ms
              </b>
              <p>{title(row)}</p>
              <p>
                p50 {row.p50} ms · p95 {row.p95} ms
              </p>
              {row.slow > 0 && (
                <SignalTrace
                  related={related}
                  title={title(row)}
                  label="Review slow calls"
                  report={report}
                  targets={slowCalls(row)}
                />
              )}
            </div>
          ))}
        </article>
        <article>
          <strong>Latest job runs</strong>
          {!data.jobs.length && <p>No job check-ins.</p>}
          {data.jobs.map((row) => (
            <div className="ah-signal" key={title(row)}>
              <b>
                {row.ok ? "Passed" : "Failed"} · {row.ms} ms
              </b>
              <p>{title(row)}</p>
              <p>
                {row.spans === null
                  ? "No trace linked"
                  : row.spans === 0
                    ? "No spans available"
                    : row.spans +
                      " linked spans · " +
                      row.dbCalls +
                      " database calls"}
              </p>
              {!!row.spans && (
                <SignalTrace
                  related={related}
                  title={title(row)}
                  label="Open job trace"
                  report={report}
                  targets={job(row)}
                />
              )}
            </div>
          ))}
        </article>
      </div>
    </details>
  );
}
