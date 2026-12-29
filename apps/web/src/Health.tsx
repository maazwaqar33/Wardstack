import { useMemo, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  CircleAlert,
  Clock3,
  GitBranch,
  UserRound,
  RotateCcw,
} from "lucide-react";
import {
  report,
  type Event,
  type Scope,
} from "../../../packages/observability";
import { Tip } from "./Primitives";
import "./health.css";

const operations: Record<number, string> = {
  1: "Checkout",
  2: "Product search",
  3: "Order history",
  4: "Storefront",
  5: "Receipt worker",
};
const symbols: Record<number, string> = {
  11: "formatAmount",
  12: "renderSummary",
  13: "submitOrder",
  21: "loadCatalog",
  22: "listProducts",
  31: "parseOrder",
  32: "fetchOrders",
};
const stamp = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const ago = (age: number) =>
  age < 60
    ? age + "m ago"
    : age < 1440
      ? Math.floor(age / 60) + "h ago"
      : Math.floor(age / 1440) + "d ago";

function samples(now: number) {
  const rows: Event[] = [];
  function base(
    minutes: number,
    operation: number,
    runtime: Scope["runtime"] = "node",
  ) {
    return {
      project: 1,
      environment: "production" as const,
      release: minutes > 90 ? "2.7.3" : "2.8.0",
      at: now - minutes * 60000,
      operation,
      runtime,
    };
  }
  for (const minutes of [90, 1700])
    rows.push({ ...base(minutes, 1), kind: "deploy" });
  for (const [i, minutes] of [
    4, 9, 13, 23, 26, 27, 32, 36, 41, 47, 51, 58, 64, 75, 81, 83, 2100, 12000,
  ].entries()) {
    const trace = (i + 1).toString(16).padStart(32, "0");
    const error = base(minutes, 1, "browser");
    rows.push(
      {
        ...base(minutes, 1),
        at: error.at - 120,
        kind: "span",
        category: "db",
        ms: 120 + i * 7,
        trace,
      },
      {
        ...base(minutes, 1),
        at: error.at - 44,
        kind: "span",
        category: "http",
        ms: 420 + i * 17,
        trace,
      },
      {
        ...error,
        at: error.at - 12,
        kind: "log",
        level: "warn",
        code: 17,
        trace,
      },
      {
        ...error,
        kind: "error",
        fault: "TypeError",
        frames: [
          [11, 42],
          [12, 108],
          [13, 214],
        ],
        trace,
      },
    );
  }
  for (const minutes of [18, 45, 86, 152, 180, 250, 3100, 14500]) {
    const trace = (100 + minutes).toString(16).padStart(32, "0");
    rows.push(
      { ...base(minutes, 2), kind: "span", category: "http", ms: 3000, trace },
      {
        ...base(minutes, 2),
        kind: "error",
        fault: "Timeout",
        frames: [
          [21, 87],
          [22, 53],
        ],
        trace,
      },
    );
  }
  for (const minutes of [63, 72, 97, 230, 300])
    rows.push({
      ...base(minutes, 3, "php"),
      kind: "error",
      fault: "SyntaxError",
      frames: [
        [31, 92],
        [32, 175],
      ],
    });
  for (let i = 0; i < 96; i++) {
    const minutes = 1 + i * 15;
    const ok = i !== 2 && i !== 3;
    rows.push({
      ...base(minutes, 4),
      kind: "uptime",
      ok,
      ms: ok ? 56 + ((i * 17) % 68) : 3000,
    });
    if (i % 4 === 0)
      rows.push({
        ...base(minutes, 5),
        kind: "job",
        ok: i !== 0,
        ms: 880 + ((i * 7) % 130),
      });
  }
  return rows;
}
type Decision = { assigned?: boolean; resolved?: boolean };
export default function Health({ period }: { period: number }) {
  const evidence = useRef<HTMLDivElement>(null);
  const [details, showDetails] = useState<"uptime" | "job" | null>(null);
  const [now] = useState(Date.now);
  const [release, setRelease] = useState("");
  const [environment, setEnvironment] = useState("production");
  const [selected, pick] = useState("");
  const [resolved, showResolved] = useState(false);
  const [decisions, update] = useState<Record<string, Decision>>({});
  const [notice, announce] = useState("");
  const events = useMemo(
    () =>
      samples(now).filter(
        (e) =>
          e.environment === environment &&
          (!release || e.release === release) &&
          now - e.at <= [1, 7, 30][period] * 86400000,
      ),
    [period, release, environment, now],
  );
  const data = useMemo(() => report(events), [events]);
  const checks = events
    .filter((e) => e.kind === details)
    .sort((a, b) => b.at - a.at);
  const visible = data.issues.filter(
    (i) => !!decisions[i.id]?.resolved === resolved,
  );
  const issue = visible.find((i) => i.id === selected) ?? visible[0];
  const trace = issue?.trace ? data.traces[issue.trace] : [];
  const longest = Math.max(
    1,
    ...trace.map((t) => (t.kind === "span" ? t.ms : 0)),
  );
  const assigned = issue && decisions[issue.id]?.assigned;
  const age = (at: number) => ago(Math.round((now - at) / 60000));
  const deploy = data.deployments.at(-1);
  const check = data.checks.find((c) => c.kind === "uptime");
  const job = data.checks.find((c) => c.kind === "job");
  const http = data.timings.find((t) => t.key === "node/1/http");
  function decide(change: Decision) {
    update((prev) => ({
      ...prev,
      [issue.id]: { ...prev[issue.id], ...change },
    }));
    announce(
      operations[issue.operation] +
        " · " +
        (change.resolved !== undefined
          ? change.resolved
            ? "Resolved"
            : "Reopened"
          : change.assigned
            ? "Assigned to you"
            : "Unassigned"),
    );
    if (change.resolved !== undefined && visible.length === 1)
      showResolved(!resolved);
  }
  return (
    <section
      id="app-health"
      tabIndex={-1}
      className="app-health screen"
      aria-label="Application health"
    >
      <div className="ah-tools">
        <strong>Storefront</strong>
        <select
          aria-label="Application environment"
          value={environment}
          onChange={(e) => {
            setEnvironment(e.target.value);
            announce("");
          }}
        >
          <option value="production">Production</option>
          <option value="staging">Staging</option>
        </select>
        <select
          aria-label="Application release"
          value={release}
          onChange={(e) => {
            setRelease(e.target.value);
            announce("");
          }}
        >
          <option value="">All releases</option>
          <option>2.8.0</option>
          <option>2.7.3</option>
        </select>
        {deploy && (
          <span>
            <GitBranch size={15} />v{deploy.release} deployed {age(deploy.at)}
          </span>
        )}
      </div>
      {!data.count ? (
        <div className="panel empty">
          <Activity />
          <h2>No telemetry received</h2>
          <p>
            Check the project, environment and release on the local adapter.
          </p>
          <button
            className="primary"
            onClick={() => {
              setRelease("");
              setEnvironment("production");
            }}
          >
            Show production sample
          </button>
        </div>
      ) : (
        <>
          <div className="ah-stats panel">
            <div>
              <span>
                <CircleAlert />
                Error events
              </span>
              <b>{data.issues.reduce((sum, i) => sum + i.count, 0)}</b>
              <small>{data.issues.length} issue groups</small>
            </div>
            <div>
              <span>
                <Clock3 />
                Checkout p95
              </span>
              <b>{http ? http.p95 + " ms" : "Unknown"}</b>
              <small>{http?.count ?? 0} HTTP spans</small>
            </div>
            <div>
              <button
                aria-expanded={details === "uptime"}
                disabled={!check}
                onClick={() =>
                  showDetails(details === "uptime" ? null : "uptime")
                }
              >
                <Activity />
                Uptime checks
              </button>
              <b>
                {check
                  ? ((1 - check.failed / check.total) * 100).toFixed(1) + "%"
                  : "Unknown"}
              </b>
              <small>
                {check?.recovered
                  ? "Recovered " + age(check.recovered)
                  : check
                    ? check.failed + " failed of " + check.total
                    : "No checks"}
              </small>
            </div>
            <div>
              <button
                aria-expanded={details === "job"}
                disabled={!job}
                onClick={() => showDetails(details === "job" ? null : "job")}
              >
                <RotateCcw />
                Receipt worker
              </button>
              <b data-failed={job && !job.ok}>
                {job ? (job.ok ? "Passed" : "Failed") : "Unknown"}
              </b>
              <small>
                {job ? "Last run " + age(job.last) : "No check-ins"}
              </small>
            </div>
          </div>
          {details && checks.length > 0 && (
            <section className="panel ah-checks" aria-label="Check history">
              <div>
                <h2>
                  {details === "job" ? "Receipt worker" : "Storefront uptime"}
                </h2>
                <button onClick={() => showDetails(null)}>Close history</button>
              </div>
              <p>
                {
                  checks.filter(
                    (e) => (e.kind === "uptime" || e.kind === "job") && !e.ok,
                  ).length
                }{" "}
                failed of {checks.length} checks · Latest five shown
              </p>
              {checks.slice(0, 5).map(
                (e) =>
                  (e.kind === "uptime" || e.kind === "job") && (
                    <div key={e.at}>
                      <span>{stamp(e.at)}</span>
                      <span>{e.ms} ms</span>
                      <strong>{e.ok ? "Passed" : "Failed"}</strong>
                    </div>
                  ),
              )}
            </section>
          )}
          <div className="panel ah-work">
            <div className="ah-list">
              <div className="ah-tabs">
                {["Open", "Resolved"].map((v, i) => (
                  <button
                    key={v}
                    aria-pressed={resolved === !!i}
                    onClick={() => {
                      showResolved(!!i);
                      announce("");
                    }}
                  >
                    {v} ·{" "}
                    {
                      data.issues.filter(
                        (row) => !!decisions[row.id]?.resolved === !!i,
                      ).length
                    }
                  </button>
                ))}
              </div>
              {visible.map((row) => (
                <button
                  key={row.id}
                  className="ah-row"
                  aria-pressed={row.id === issue?.id}
                  onClick={() => {
                    pick(row.id);
                    if (matchMedia("(max-width: 760px)").matches)
                      requestAnimationFrame(() => {
                        evidence.current?.focus({ preventScroll: true });
                        evidence.current?.scrollIntoView({ block: "nearest" });
                      });
                    announce("");
                  }}
                >
                  <strong>{row.fault}</strong>
                  <b>{row.count}</b>
                  <small>
                    {operations[row.operation]} · {row.runtime}
                  </small>
                  <small>{age(row.last)}</small>
                </button>
              ))}
            </div>
            {issue ? (
              <div className="ah-evidence" tabIndex={-1} ref={evidence}>
                <div className="ah-heading">
                  <h2>
                    {operations[issue.operation]} · {issue.fault}
                  </h2>
                  <div>
                    <Tip
                      label={assigned ? "Remove my assignment" : "Assign to me"}
                    >
                      <button
                        aria-pressed={!!assigned}
                        onClick={() => decide({ assigned: !assigned })}
                      >
                        <UserRound size={15} />
                        {assigned ? "Assigned" : "Assign"}
                      </button>
                    </Tip>
                    <button
                      className="primary"
                      onClick={() => decide({ resolved: !resolved })}
                    >
                      {resolved ? (
                        <RotateCcw size={15} />
                      ) : (
                        <CheckCircle2 size={15} />
                      )}
                      {resolved ? "Reopen" : "Resolve"}
                    </button>
                  </div>
                </div>
                <p>
                  First {stamp(issue.first)} · Latest {stamp(issue.last)} · v
                  {issue.release}
                </p>
                <h3>Stack trace</h3>
                <ol className="ah-stack">
                  {issue.frames.map(([symbol, line], index) => (
                    <li key={index}>
                      <code>{symbols[symbol]}</code>
                      <span>Line {line}</span>
                    </li>
                  ))}
                </ol>
                <h3>Related activity</h3>
                {trace.length ? (
                  trace.map((event, i) =>
                    event.kind === "span" ? (
                      <div className="ah-span" key={i}>
                        <span>{event.category.toUpperCase()}</span>
                        <div>
                          <i
                            style={{
                              width: (100 * event.ms) / longest + "%",
                            }}
                          />
                        </div>
                        <b>{event.ms} ms</b>
                      </div>
                    ) : event.kind === "log" ? (
                      <p key={i}>
                        Warning {event.code} · Missing currency value
                      </p>
                    ) : null,
                  )
                ) : (
                  <p>No trace linked to this occurrence.</p>
                )}
              </div>
            ) : (
              <div className="empty">
                <h2>No {resolved ? "resolved" : "open"} issues</h2>
                <p>Try a different release or status.</p>
              </div>
            )}
          </div>
          <div role="status" className="ah-notice">
            {notice}
          </div>
        </>
      )}
    </section>
  );
}
