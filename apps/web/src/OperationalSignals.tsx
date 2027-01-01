import { useState } from "react";
import type { operationalSignals } from "../../../packages/observability/operations";

type Signals = ReturnType<typeof operationalSignals>;

export function OperationalSignals({
  data,
  names,
}: {
  data: Signals;
  names: Record<number, string>;
}) {
  const [level, filter] = useState("all");
  const logs = data.logs.filter(
    (row) => level === "all" || row.level === level,
  );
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
    <details className="panel ah-compare">
      <summary>
        Operations · {count} log events · {slow} slow database calls ·{" "}
        {data.jobs.length} job series
      </summary>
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
          {logs.length === 0 && <p>No matching logs.</p>}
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
            </div>
          ))}
        </article>
      </div>
    </details>
  );
}
