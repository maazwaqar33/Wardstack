import { HealthShortcuts, initialCards } from "./HealthShortcuts";
import type { LogView } from "./LogExplorer";
import { SampleReplay } from "./SampleReplay";
import { CrashReview } from "./CrashReview";
import { TraceCoverage, traceNote } from "./TraceCoverage";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  CircleAlert,
  Database,
  Layers,
  ListFilter,
  Clock3,
  GitBranch,
  UserRound,
  RotateCcw,
} from "lucide-react";
import {
  issueID,
  report,
  reliability,
  type MonitorPolicy,
  type Event,
  type Scope,
} from "../../../packages/observability";
import { Tip } from "./Primitives";
import {
  interactionTiming,
  type InteractionTiming,
} from "../../../packages/observability/interactionTiming";
import {
  diagnostics,
  releaseHealth,
  releaseRegression,
  releaseAdoption,
  type AdoptionBucket,
  type SessionBucket,
  webVitals,
  type VitalReading,
  type DiagnosticWindow,
  type ServiceObservation,
} from "../../../packages/observability/diagnostics";
import { VitalBudget } from "./VitalBudget";
import { ProfileComparison } from "./ProfileComparison";
import {
  issueImpact,
  type ImpactBucket,
} from "../../../packages/observability/issueImpact";
import type { ProfileWindow } from "../../../packages/observability/profileCoverage";
import { ProfileView } from "./ProfileView";
import { ProjectSetup } from "./ProjectSetup";
import { ReportingStatus, sampleReporting } from "./ReportingStatus";
import { ReleaseInventory } from "./ReleaseInventory";
import { ReportCoverage } from "./ReportCoverage";
import { IssueFeedback, useIssueFeedback } from "./IssueFeedback";
import {
  ServiceSummary,
  serviceName,
  type SavedServiceView,
} from "./ServiceSummary";
import { ScheduleEditor, defaultSchedule, routes } from "./ScheduleEditor";
import { OperationalSignals } from "./OperationalSignals";
import { NetworkSummary } from "./NetworkSummary";
import { MailReview } from "./MailReview";
import "./health.css";
import "./issueQueue.css";
import { IssueRows } from "./IssueRows";
import { CheckHistory } from "./CheckHistory";
import { OutageHistory } from "./OutageHistory";
import type { RelatedIssues } from "./SignalTrace";
import { IssueDecision, reasonLabels, type IssueReason } from "./IssueDecision";
import {
  healthDestinations,
  type HealthDestination,
} from "./healthDestinations";
import {
  IssueFilters,
  allIssues,
  filteredIssues,
  type QueueView,
} from "./IssueFilters";

const operations: Record<number, string> = {
  1: "Checkout",
  2: "Product search",
  3: "Order history",
  4: "Storefront",
  5: "Receipt worker",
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

const books: DiagnosticWindow["books"] = ["2.7.3", "2.8.0"].flatMap(
  (release): DiagnosticWindow["books"] => [
    {
      release,
      runtime: "browser",
      symbols: [
        [11, release === "2.7.3" ? "formatPrice" : "formatAmount"],
        [12, "renderSummary"],
        [13, "submitOrder"],
      ],
      locations: [
        [11, 42, "Pricing", release === "2.7.3" ? 72 : 91],
        [12, 108, "Summary", 38],
      ],
      logs: [[17, "missingCurrency"]],
    },
    {
      release,
      runtime: "node",
      symbols: [
        [21, "loadCatalog"],
        [22, "listProducts"],
        [23, "handleRequest"],
        [24, "readPrices"],
        [25, "computeTotals"],
        [26, "formatResponse"],
      ],
      locations: [[25, 64, "Totals", 122]],
      logs: [
        [31, "cacheRefill"],
        [32, "catalogUnavailable"],
      ],
    },
    {
      release,
      runtime: "php",
      symbols: [
        [31, "parseOrder"],
        [32, "fetchOrders"],
      ],
      logs: [],
    },
  ],
);

type Diagnostics = ReturnType<typeof diagnostics>;

const vitalLabels = {
  LCP: "Largest Contentful Paint",
  INP: "Interaction to Next Paint",
  CLS: "Cumulative Layout Shift",
};

function Adoption({
  scope,
  buckets,
}: {
  scope: DiagnosticWindow;
  buckets: AdoptionBucket[];
}) {
  const [minutes, setMinutes] = useState(60);
  const { current, prior, rows } = useMemo(
    () => releaseAdoption(scope, buckets, minutes),
    [scope, buckets, minutes],
  );
  return (
    <section className="ah-adoption" aria-label="Release adoption">
      <label className="ah-tools">
        Session share
        <select
          value={minutes}
          onChange={(event) => setMinutes(Number(event.target.value))}
        >
          {[30, 60, 120].map((n) => (
            <option key={n} value={n}>
              Last {n} minutes
            </option>
          ))}
        </select>
      </label>
      <p role="status">
        {current.status !== "Complete"
          ? current.status + " · Share unavailable"
          : current.total.toLocaleString() +
            " sessions · " +
            (prior.status === "Complete"
              ? "Change vs previous " + minutes + " minutes"
              : "Previous period unavailable")}
      </p>
      {current.status === "Complete" &&
        rows.map(({ release, share, delta, sessions }) => (
          <div key={release}>
            <strong>v{release}</strong>
            <meter
              min={0}
              max={1}
              value={share!}
              aria-label={"Session share for v" + release}
            />
            <span>
              {(share! * 100).toFixed(1)}% · {sessions.toLocaleString()}
              {delta !== null &&
                " · " + (delta > 0 ? "+" : "") + delta.toFixed(1) + " pp"}
            </span>
          </div>
        ))}
    </section>
  );
}

function RegressionRule({
  health,
}: {
  health: ReturnType<typeof releaseHealth>;
}) {
  const [minimum, setMinimum] = useState(250);
  const [drop, setDrop] = useState(50);
  const result = releaseRegression(health, minimum, drop);
  return (
    <details className="ah-regression">
      <summary>
        Regression preview ·{" "}
        {result.state === "hold"
          ? "Insufficient evidence"
          : result.state === "review"
            ? "Review release"
            : "Below threshold"}
      </summary>
      <div className="ah-tools">
        <label>
          Minimum sessions per release{" "}
          <select
            value={minimum}
            onChange={(e) => setMinimum(Number(e.target.value))}
          >
            {[100, 250, 500, 1000, 5000].map((n) => (
              <option value={n} key={n}>
                {n.toLocaleString()}
              </option>
            ))}
          </select>
        </label>
        <label>
          Crash-free drop{" "}
          <select
            value={drop}
            onChange={(e) => setDrop(Number(e.target.value))}
          >
            {[10, 25, 50, 100, 200, 500].map((n) => (
              <option value={n} key={n}>
                {(n / 100).toFixed(2)} percentage points
              </option>
            ))}
          </select>
        </label>
      </div>
      <p role="status">{result.reason} · Sample only, no alerts sent.</p>
    </details>
  );
}

function ReleaseComparison({
  profileWindows,
  adoption,
  reviewGap,
  data,
  readings,
  sessions,
  scope,
}: {
  reviewGap: (release: string, id: string) => void;
  profileWindows: ProfileWindow[];
  data: Diagnostics;
  readings: VitalReading[];
  sessions: SessionBucket[];
  adoption: AdoptionBucket[];
  scope: DiagnosticWindow;
}) {
  const [page, setPage] = useState(1);
  const [minutes, setMinutes] = useState(60);
  const health = useMemo(
    () =>
      releaseHealth(
        scope,
        data.releases,
        sessions.filter(
          (item) =>
            item.environment === scope.environment &&
            item.deployedAt >= scope.from &&
            item.deployedAt + (item.offsetMinutes + 15) * 60000 <= scope.to,
        ),
        minutes,
      ),
    [scope, data, sessions, minutes],
  );
  const vitals = useMemo(
    () =>
      webVitals(
        readings.filter(
          (row) =>
            row.environment === scope.environment &&
            row.at >= scope.from &&
            row.at < scope.to,
        ),
        scope,
        page,
      ),
    [readings, scope, page],
  );
  return (
    <details className="panel ah-compare" data-health="releases">
      <summary>
        Compare releases · {data.releases.length}
        {health.delta !== null &&
          " · Crash-free " +
            (health.delta > 0 ? "+" : "") +
            health.delta.toFixed(2) +
            " pp"}
      </summary>
      <Adoption scope={scope} buckets={adoption} />
      <label className="ah-tools">
        After deployment
        <select
          value={minutes}
          onChange={(e) => setMinutes(Number(e.currentTarget.value))}
        >
          {[30, 60, 120].map((value) => (
            <option value={value} key={value}>
              First {value} minutes
            </option>
          ))}
        </select>
      </label>
      <p>
        {health.delta === null
          ? "A comparison needs two complete, non-overlapping windows with known outcomes."
          : "v" +
            health.latest +
            " vs v" +
            health.previous +
            " · " +
            (health.delta > 0 ? "+" : "") +
            health.delta.toFixed(2) +
            " percentage points in crash-free sessions."}
      </p>
      <RegressionRule health={health} />
      <p>
        Session rates use known outcomes only. Errors, checks and Web Vitals
        cover the full selected period.
      </p>
      <label className="ah-tools">
        Web Vitals · p75
        <select
          aria-label="Page for Web Vitals"
          value={page}
          onChange={(e) => setPage(Number(e.target.value))}
        >
          <option value={1}>Checkout</option>
          <option value={2}>Product search</option>
        </select>
      </label>
      <VitalBudget
        page={page}
        readings={vitals}
        baseline="2.7.3"
        candidate="2.8.0"
      />
      <ProfileComparison
        windows={profileWindows}
        data={data}
        names={operations}
        baseline="2.7.3"
        candidate="2.8.0"
      />
      <div>
        {data.releases.map((r) => (
          <article key={r.release}>
            <strong>
              v{r.release} · {r.errors} error events
            </strong>
            <p>
              {r.deployments.length
                ? "Deployed " + stamp(r.deployments.at(-1)!)
                : "No deployment marker"}
            </p>
            <SessionHealth value={health.results.get(r.release)!} />
            <section className="ah-signal">
              <strong>Stack coverage</strong>
              {!r.frameCoverage.length && <p>No errors reported.</p>}
              {r.frameCoverage.map((c) => (
                <div key={c.runtime}>
                  <p>
                    <b>{c.runtime}</b> · {c.mapped} mapped · {c.labelOnly} label
                    only · {c.unknown} unknown
                    {c.missingStacks > 0 &&
                      " · Missing stacks " + c.missingStacks}
                  </p>
                  {c.latestGap && (
                    <button
                      type="button"
                      className="ah-gap"
                      aria-label={
                        "Review gap for " + c.runtime + " " + r.release
                      }
                      onClick={() =>
                        c.latestGap && reviewGap(r.release, c.latestGap)
                      }
                    >
                      Review gap
                    </button>
                  )}
                </div>
              ))}
            </section>
            <dl className="ah-vitals">
              {(["LCP", "INP", "CLS"] as const).map((metric) => {
                const result = vitals.get(r.release)?.[metric];
                return (
                  <div key={metric}>
                    <dt>
                      <abbr title={vitalLabels[metric]}>{metric}</abbr>
                    </dt>
                    <dd>
                      {!result || result.p75 === null ? (
                        "No samples"
                      ) : (
                        <>
                          <b>
                            {metric === "CLS"
                              ? result.p75.toFixed(3)
                              : Math.round(result.p75) + " ms"}
                          </b>
                          <small> · {result.count} samples</small>
                        </>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
            {r.checks.map((c) => (
              <p key={[c.runtime, c.kind, c.operation].join("/")}>
                {operations[c.operation]} · {c.failed}/{c.total} failed (
                {(100 * c.failureRatio).toFixed(1)}%)
              </p>
            ))}
            <ReleaseInventory
              scope={{
                project: scope.project,
                environment: scope.environment,
                service: 1,
                release: r.release,
              }}
              asOf={scope.to - 1}
            />
            <ReportCoverage
              scope={{
                project: scope.project,
                environment: scope.environment,
                service: 1,
                release: r.release,
              }}
              asOf={scope.to - 1}
            />
          </article>
        ))}
      </div>
    </details>
  );
}

function SessionHealth({
  value: v,
}: {
  value: NonNullable<
    ReturnType<ReturnType<typeof releaseHealth>["results"]["get"]>
  >;
}) {
  return (
    <section
      className="ah-session-health"
      aria-label={"Session health for release " + v.release}
    >
      <strong>
        {v.ratio === null
          ? "Crash-free rate unknown"
          : (100 * v.ratio).toFixed(2) + "% crash-free"}
      </strong>
      <p>
        {v.healthy} of {v.known} known · {v.crashed} crashed · {v.unknown}{" "}
        unknown
      </p>
      <small>
        {v.seen}/{v.total} intervals · {v.status}
      </small>
    </section>
  );
}

function Occurrences({
  startAtGap,
  startIndex,
  group,
  data,
  timings,
}: {
  timings: InteractionTiming[];
  startAtGap: boolean;
  startIndex?: number;
  group: Diagnostics["groups"][number];
  data: Diagnostics;
}) {
  const [index, select] = useState(
    () =>
      startIndex ??
      (startAtGap
        ? Math.max(
            0,
            group.occurrences.findIndex(
              (event) =>
                !event.frames.length ||
                event.frames.some((frame) => !frame.original),
            ),
          )
        : 0),
  );
  const selector = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (startIndex === undefined) return;
    const frame = requestAnimationFrame(() => {
      selector.current?.focus({ preventScroll: true });
      selector.current?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [startIndex]);
  const event = group.occurrences[index];
  const logs = event.trace
    ? data.logs.filter(
        (row) => row.trace === event.trace && row.release === event.release,
      )
    : [];
  const breadcrumbs = logs.filter((row) => row.at < event.at).slice(-8);
  const otherLogs = logs.filter((row) => !breadcrumbs.includes(row));
  const spans =
    data.timelines
      .find((t) => t.trace === event.trace)
      ?.entries.filter((s) => s.release === event.release) ?? [];
  const start = spans.length ? Math.min(...spans.map((s) => s.at - s.ms)) : 0;
  const elapsed = spans.length
    ? Math.max(...spans.map((s) => s.at)) - start
    : 0;
  const timing = interactionTiming(data, event, timings);
  const stackRef = useRef<HTMLHeadingElement>(null),
    activityRef = useRef<HTMLHeadingElement>(null);
  const replayRef = useRef<HTMLDetailsElement>(null),
    profileRef = useRef<HTMLDetailsElement>(null);
  function jump(target: HTMLElement | null) {
    if (!target) return;
    if (target instanceof HTMLDetailsElement) target.open = true;
    const heading = target.querySelector("summary") ?? target;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  }
  const replay =
    timing?.request &&
    timing.operation === 1 &&
    group.id === checkoutIssue &&
    timing.fault - timing.input - timing.network === 44;
  const warningRef = useRef<HTMLLIElement>(null),
    requestRef = useRef<HTMLDivElement>(null);
  const warnings = logs.filter(
    (row) =>
      row.runtime === "browser" &&
      row.level === "warn" &&
      row.code === 17 &&
      event.at - row.at === 12,
  );
  const warning =
    warnings.length === 1 && breadcrumbs.includes(warnings[0])
      ? warnings[0]
      : undefined;
  function returnToPlayer(e: React.KeyboardEvent<HTMLElement>) {
    if (
      !replay ||
      e.key !== "Escape" ||
      e.target !== e.currentTarget ||
      !replayRef.current?.open
    )
      return;
    e.stopPropagation();
    e.preventDefault();
    jump(replayRef.current.querySelector<HTMLElement>("input[type=range]"));
  }
  const profiles = data.profiles.filter(
    (p) => p.trace && p.trace === event.trace && p.release === event.release,
  );
  const profile =
    timing?.profile ?? (profiles.length === 1 ? profiles[0] : undefined);
  const first = event.frames[0];
  const peak = Math.max(...group.trend);
  const bin = (data.to - data.from) / group.trend.length;
  return (
    <>
      <p>
        First {stamp(group.first)} · Latest {stamp(group.last)}
      </p>
      <div
        className="ah-frequency"
        role="img"
        aria-label={
          "Reported errors by interval, oldest first. " + group.trend.join(", ")
        }
      >
        {group.trend.map((n, i) => (
          <i
            key={i}
            title={stamp(data.from + bin * i) + " · " + n + " reported"}
            data-empty={n === 0}
            style={{ height: n ? (100 * n) / peak + "%" : "2px" }}
          />
        ))}
      </div>
      <small>
        {group.occurrences.length} reported · {Math.round(bin / 3600000)}h
        intervals
      </small>
      <div className="ah-occurrence">
        <label htmlFor="ah-event">Occurrence</label>
        <select
          id="ah-event"
          ref={selector}
          value={index}
          onChange={(e) => select(Number(e.target.value))}
        >
          {group.occurrences.map((o, i) => (
            <option key={i} value={i}>
              {stamp(o.at)} · v{o.release}
            </option>
          ))}
        </select>
      </div>
      {first && (
        <p className="issue-location">
          <b>Top frame</b>{" "}
          {first.original
            ? first.original.artifact + " · Line " + first.original.line
            : (first.label ?? "Symbol " + first.symbol) +
              " · Reported line " +
              first.line}
        </p>
      )}
      {(first ||
        replay ||
        profile ||
        spans.length > 0 ||
        otherLogs.length > 0) && (
        <div
          className="issue-links"
          role="group"
          aria-label="Evidence for this occurrence"
        >
          {first && (
            <button type="button" onClick={() => jump(stackRef.current)}>
              Stack ({event.frames.length})
            </button>
          )}
          {replay && (
            <button type="button" onClick={() => jump(replayRef.current)}>
              Sample replay
            </button>
          )}
          {profile && (
            <button type="button" onClick={() => jump(profileRef.current)}>
              CPU profile
            </button>
          )}
          {(spans.length > 0 || otherLogs.length > 0) && (
            <button type="button" onClick={() => jump(activityRef.current)}>
              Related activity
            </button>
          )}
        </div>
      )}
      {timing ? (
        <section
          className="ah-interaction"
          aria-label="Sample interaction timing"
        >
          <strong>
            {timing.device === "mobile" ? "Mobile web" : "Desktop web"} ·{" "}
            {timing.total} ms to paint
          </strong>
          <div aria-hidden="true">
            {[timing.input, timing.network, timing.paint].map((ms, i) => (
              <i key={i} style={{ flexGrow: ms }} />
            ))}
          </div>
          <small>
            Input {timing.input} ms · Request {timing.network} ms · Paint{" "}
            {timing.paint} ms
          </small>
          <small>Error at +{timing.fault} ms · Sample timing</small>
          {!profile && <small>No unique profile</small>}
          {!replay && <small>No linked replay</small>}
        </section>
      ) : (
        <small>No unique interaction timing for this occurrence.</small>
      )}
      {event.causes.length > 0 && (
        <>
          <h3>Reported causes</h3>
          <ol className="ah-stack ah-context">
            {event.causes.map((cause, i) => (
              <li key={i}>
                <div>
                  <strong>{cause.fault}</strong> · {cause.runtime}
                  <small>
                    {operations[cause.operation] ??
                      "Operation " + cause.operation}
                    {cause.symbol !== null && (
                      <>
                        {" "}
                        · {cause.label ?? "Symbol " + cause.symbol} · Line{" "}
                        {cause.line}
                        {cause.original && (
                          <>
                            {" "}
                            · {cause.original.artifact} line{" "}
                            {cause.original.line}
                          </>
                        )}
                      </>
                    )}
                  </small>
                </div>
                <span>{event.at - cause.at} ms before</span>
              </li>
            ))}
          </ol>
        </>
      )}
      <h3
        ref={stackRef}
        className={replay ? "replay-evidence" : undefined}
        onKeyDown={returnToPlayer}
        tabIndex={-1}
      >
        Stack trace
      </h3>
      {event.frames.length ? (
        <ol className="ah-stack">
          {event.frames.map(({ symbol, line, label, original }, i) => (
            <li key={i}>
              <code>{label ?? "Symbol " + symbol}</code>
              <span>
                {original && (
                  <strong>
                    {original.artifact} line {original.line} ·{" "}
                  </strong>
                )}
                Reported line {line}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p>No frames supplied.</p>
      )}
      {breadcrumbs.length > 0 && (
        <>
          <h3>Before the error</h3>
          <ol className="ah-stack ah-context">
            {breadcrumbs.map((row, i) => (
              <li
                key={i}
                {...(replay && row === warning
                  ? {
                      ref: warningRef,
                      tabIndex: -1,
                      className: "replay-evidence",
                      onKeyDown: returnToPlayer,
                    }
                  : {})}
              >
                <div>
                  <code>{row.label ?? "Code " + row.code}</code>
                  <small>
                    {row.runtime} · {row.level} · {row.code}
                  </small>
                </div>
                <span>{event.at - row.at} ms before</span>
              </li>
            ))}
          </ol>
        </>
      )}
      {replay && timing && (
        <SampleReplay
          key={event.trace}
          duration={timing.network}
          delayMs={timing.input}
          target={replayRef}
          links={{
            request: {
              label: "View HTTP span",
              open: () => jump(requestRef.current),
            },
            warning: warning
              ? {
                  label: "View warning log",
                  open: () => jump(warningRef.current),
                }
              : undefined,
            fault: event.frames.length
              ? {
                  label: "View stack trace",
                  open: () => jump(stackRef.current),
                }
              : undefined,
          }}
        />
      )}
      {profiles.map((p) => (
        <ProfileView
          key={[p.trace, p.runtime, p.operation, p.release].join("/")}
          profile={p}
          target={p === profile ? profileRef : undefined}
        />
      ))}
      <h3 ref={activityRef} tabIndex={-1}>
        Related activity
      </h3>
      {spans.length > 0 && (
        <>
          <small>Request timeline · {elapsed} ms</small>
          <TraceCoverage rows={spans} />
          {spans.map((row, i) => {
            const scale = 100 / Math.max(1, elapsed);
            const offset = row.at - row.ms - start;
            return (
              <div
                className="ah-span"
                key={i}
                {...(replay && timing?.request === row
                  ? {
                      ref: requestRef,
                      tabIndex: -1,
                      className: "ah-span replay-evidence",
                      onKeyDown: returnToPlayer,
                    }
                  : {})}
              >
                <span>
                  {row.depth ? "↳ " : ""}
                  {row.category.toUpperCase()}
                </span>
                <div>
                  <i
                    style={{
                      marginLeft: offset * scale + "%",
                      width: row.ms * scale + "%",
                    }}
                  />
                </div>
                <b>{row.ms} ms</b>
                <small>
                  {row.service && serviceName(row.service) + " · "}
                  {row.runtime} · +{offset} ms
                  {row.ok !== null && (row.ok ? " · Passed" : " · Failed")}
                  {traceNote(row) && " · " + traceNote(row)}
                </small>
              </div>
            );
          })}
        </>
      )}
      {otherLogs.length > 0 && (
        <details key={index}>
          <summary>Other trace logs ({otherLogs.length})</summary>
          {otherLogs.map((row, i) => (
            <p key={i}>
              {stamp(row.at)} · v{row.release} · {row.level} {row.code}
              {row.label && " · " + row.label}
            </p>
          ))}
        </details>
      )}
      {!spans.length && (
        <p>
          {event.trace
            ? "No spans supplied for this trace."
            : "No trace linked to this occurrence."}
        </p>
      )}
    </>
  );
}

const checkoutIssue = "browser-1-TypeError-11";
// These synthetic session totals are independent of the event list.
function sampleImpact(now: number) {
  const buckets: ImpactBucket[] = [];
  for (let i = 0; i < 168; i++) {
    for (const release of ["2.7.3", "2.8.0"]) {
      const current = release === "2.8.0";
      buckets.push({
        project: 1,
        environment: "production",
        release,
        issue: checkoutIssue,
        start: now + 1 - (i + 1) * 3600000,
        total: current
          ? i === 0
            ? 710
            : i === 1
              ? 340
              : 0
          : i < 2
            ? 400
            : 980,
        affected: current ? (i === 0 ? 7 : i === 1 ? 3 : 0) : i === 35 ? 1 : 0,
        unknown: 0,
      });
    }
  }
  return buckets;
}
type Impact = ReturnType<typeof issueImpact>;
function ImpactSummary({ impact }: { impact: Impact }) {
  const { overall: s, shared } = impact;
  const message =
    s.reason === "missing_hours"
      ? s.observed + " of " + s.expected + " release hours reported"
      : s.reason === "unknown_outcomes"
        ? "Unconfirmed session outcomes"
        : s.reason === "small_cohort"
          ? "Below the minimum cohort"
          : "No sessions reported";
  return (
    <div className="ah-session-health" role="status">
      {s.rate === null ? (
        <strong>Session impact unavailable · {message}</strong>
      ) : (
        <strong>
          {s.affected?.toLocaleString()} of {s.total?.toLocaleString()} sessions
          affected ·{" "}
          {(s.rate * 100).toLocaleString(undefined, {
            maximumFractionDigits: 3,
          })}
          %
        </strong>
      )}
      <p>
        Sample counts · Each session counts once, even with repeated errors.
      </p>
      {shared &&
        s.rate !== null &&
        (shared.deltaPoints === null ? (
          <p>
            {shared.reason === "no_shared_hours"
              ? "No shared hours with traffic."
              : "Shared comparison below the cohort minimum."}
          </p>
        ) : (
          <details className="impact-hours">
            <summary>
              v{shared.candidate.release} vs v{shared.baseline.release} ·{" "}
              {shared.deltaPoints.toLocaleString(undefined, {
                maximumFractionDigits: 3,
                signDisplay: "exceptZero",
              })}{" "}
              pp over {shared.hours} shared{" "}
              {shared.hours === 1 ? "hour" : "hours"}
            </summary>
            {[shared.baseline, shared.candidate].map((r) => (
              <p key={r.release}>
                <b>v{r.release}</b> · {r.affected.toLocaleString()} of{" "}
                {r.total.toLocaleString()} affected (
                {r.rate.toLocaleString(undefined, {
                  style: "percent",
                  maximumFractionDigits: 3,
                })}
                )
              </p>
            ))}
            <small>
              Percentage-point change uses only hours with sessions on both
              versions. Traffic mix may differ.
            </small>
          </details>
        ))}
    </div>
  );
}

function samples(now: number) {
  const rows: Event[] = [];
  const readings: VitalReading[] = [];
  for (const page of [1, 2]) {
    for (const age of [10, 25, 50, 65, 80, 110, 125, 140, 160, 175]) {
      const old = age > 90;
      const scope = {
        project: 1,
        environment: "production" as const,
        release: old ? "2.7.3" : "2.8.0",
        page,
        at: now - age * 60000,
      };
      readings.push(
        {
          ...scope,
          metric: "LCP",
          value: (old ? 2470 : 1920) + page * (age % 35) * 10,
        },
        {
          ...scope,
          metric: "CLS",
          value: (old ? 0.09 : 0.04) + (age % 13) / 1000,
        },
      );
      if (!old || page !== 2)
        readings.push({
          ...scope,
          metric: "INP",
          value: (old ? 228 : 165) + page * (age % 15),
        });
    }
  }
  const links = new Map<Event, Event>();
  const observations = new Map<Event, ServiceObservation>();
  const timings: InteractionTiming[] = [];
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
  for (const minutes of [7, 18, 56, 115, 132])
    rows.push({
      ...base(minutes, 2),
      kind: "log",
      level: minutes === 18 ? "error" : "info",
      code: minutes === 18 ? 32 : 31,
    });
  // Baseline traces include successful checkouts without an error occurrence.
  for (const minutes of [105, 120, 135, 150]) {
    const trace = (30000 + minutes).toString(16).padStart(32, "0");
    rows.push({
      ...base(minutes, 1),
      kind: "log",
      level: "info",
      code: 31,
      trace,
    });
    for (const [symbol, samples] of [
      [24, 30],
      [25, 42],
      [26, 19],
      [23, 6],
    ]) {
      rows.push({
        ...base(minutes, 1),
        kind: "profile",
        mode: "transaction",
        trace,
        stack: symbol === 23 ? [23] : [23, symbol],
        samples,
        intervalUs: 1000,
      });
    }
  }
  for (const [i, minutes] of [
    4, 9, 13, 23, 26, 27, 32, 36, 41, 47, 51, 58, 64, 75, 81, 83, 2100, 12000,
  ].entries()) {
    const trace = (i + 1).toString(16).padStart(32, "0");
    const error = base(minutes, 1, "browser");
    const mobile = i % 2 === 1;
    const receivedAt = error.at - 44,
      sentAt = receivedAt - (420 + i * 17);
    timings.push({
      project: error.project,
      environment: error.environment,
      release: error.release,
      trace,
      operation: 1,
      device: mobile ? "mobile" : "desktop",
      inputAt: sentAt - (mobile ? 65 : 20),
      sentAt,
      receivedAt,
      faultAt: error.at,
      paintedAt: error.at + (mobile ? 80 : 26),
    });
    rows.push(
      {
        ...base(minutes, 1),
        at: error.at - (i === 2 ? 30 : 120),
        kind: "span",
        category: "db",
        span: "0000000000000002",
        parent: i === 1 ? "0000000000000003" : "0000000000000001",
        ms: 120 + i * 7,
        trace,
      },
      {
        ...base(minutes, 1),
        at: error.at - 44,
        kind: "span",
        category: "http",
        span: "0000000000000001",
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
    observations.set(rows[rows.length - 4], {
      service: 2,
      ok: i === 1 ? null : i !== 0,
    });
    observations.set(rows[rows.length - 3], { service: 1, ok: i !== 0 });
    if (i === 0) {
      const cause: Event = {
        ...base(minutes, 1),
        at: error.at - 63,
        trace,
        kind: "error",
        fault: "RangeError",
        frames: [[25, 64]],
      };
      links.set(rows[rows.length - 1], cause);
      rows.push(cause);
    }
    for (const [stack, count] of [
      [[23, 24], 26],
      [[23, 25], 66 + i],
      [[23, 26], 19],
      [[23], 6],
    ] as const)
      rows.push({
        ...base(minutes, 1),
        kind: "profile",
        at: error.at - 50,
        mode: "transaction",
        trace,
        stack: [...stack],
        samples: count,
        intervalUs: 1000,
      });
  }
  const profileWindows: ProfileWindow[] = [];
  for (const minutes of [110, 12]) {
    const older = minutes > 90,
      target = base(minutes, 2);
    const published = older ? 360 : 320,
      rejected = older ? 0 : 12;
    profileWindows.push({
      ...target,
      counts: {
        mode: "continuous",
        intervalMs: 10,
        durationMs: 5000,
        maxSamples: 400,
        sampled: published + rejected,
        published,
        rejected,
        discarded: 0,
        buffered: 0,
        reason: "finished",
        omitted: {
          access: 0,
          capacity: 0,
          interval: older ? 12 : 40,
          invalid: 0,
        },
        sampleTimeMs: older ? 4 : 7,
      },
    });
    const catalog = older ? 160 : 208;
    for (const [stack, count] of [
      [[22, 21], catalog],
      [[22], published - catalog],
    ] as const) {
      rows.push({
        ...target,
        kind: "profile",
        mode: "continuous",
        stack: [...stack],
        samples: count,
        intervalUs: 10000,
      });
    }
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
    observations.set(rows[rows.length - 2], { service: 3, ok: false });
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
    if (i % 4 === 0) {
      const run = base(i === 12 ? 127 : minutes, 5);
      const trace = (20000 + i).toString(16).padStart(32, "0");
      const ms = 880 + ((i * 7) % 130);
      const work: Event = {
        ...run,
        kind: "span",
        category: "work",
        trace,
        ms,
        span: "0000000000000001",
      };
      const db: Event = {
        ...run,
        kind: "span",
        category: "db",
        trace,
        ms: i === 0 ? 430 : 125,
        at: run.at - 50,
        span: "0000000000000002",
        parent: work.span,
      };
      observations.set(work, { service: 4, ok: i !== 0 });
      observations.set(db, { service: 4, ok: i !== 0 });
      rows.push(db, work);
      rows.push({
        // One late check-in, followed by a normal run on the original schedule.
        ...run,
        trace,
        kind: "job",
        ok: i !== 0,
        ms,
      });
    }
  }
  const sessions: SessionBucket[] = [];
  for (const age of [90, 1700]) {
    const { project, environment, release, at } = base(age, 1);
    for (let offset = 0; offset + 15 <= Math.min(age, 120); offset += 15) {
      sessions.push({
        project,
        environment,
        release,
        deployedAt: at,
        offsetMinutes: offset,
        healthy: age === 90 ? 145 + offset : 120 + offset,
        crashed: age === 90 ? 3 : 1,
        unknown: offset === 60 ? 2 : 0,
      });
    }
  }
  const adoption: AdoptionBucket[] = Array.from({ length: 16 }, (_, i) => {
    const cohort = sessions.find(
      (row) => row.release === "2.8.0" && row.offsetMinutes === (5 - i) * 15,
    );
    const recent = cohort
      ? cohort.healthy + cohort.crashed + cohort.unknown
      : 0;
    const unknown = i === 7 ? 4 : 0;
    return {
      project: 1,
      environment: "production",
      start: now + 1 - (i + 1) * 15 * 60000,
      total: 260,
      unknown,
      counts: [
        ["2.7.3", 260 - recent - unknown],
        ["2.8.0", recent],
      ],
    };
  });
  return {
    rows,
    links,
    observations,
    readings,
    sessions,
    timings,
    adoption,
    profileWindows,
  };
}
const minute = 60000;

function CheckSchedule({
  undo,
  report,
  related,
  policy,
  events,
  now,
  apply,
}: {
  policy: MonitorPolicy;
  report: Diagnostics;
  related: RelatedIssues;
  undo?: () => void;
  events: Event[];
  now: number;
  apply: (next: MonitorPolicy) => void;
}) {
  const monitor = reliability(events, {
    project: report.project,
    environment: report.environment,
    asOf: now,
    monitors: [policy],
  }).monitors[0];
  return (
    <section className="ah-schedule" aria-label="Schedule and outage history">
      <div className="ah-tools">
        <h3>Schedule · {monitor.status}</h3>
        <ScheduleEditor
          current={monitor}
          scope={report}
          undo={undo}
          policy={policy}
          events={events}
          now={now}
          apply={apply}
        />
      </div>
      <p>
        Every {policy.intervalMs / minute} min · {policy.graceMs / minute} min
        grace · {policy.timeoutMs / 1000}s timeout
      </p>
      {policy.maintenance.map(([start, end]) => (
        <p key={start}>
          Maintenance {stamp(start)} – {stamp(end)}
        </p>
      ))}
      <p>
        {routes[policy.route]} · Escalate to {routes[policy.escalateRoute]}{" "}
        after {policy.escalateMs / minute} min
      </p>
      <OutageHistory
        key={JSON.stringify([policy, report.from, report.to])}
        monitor={monitor}
        now={now}
        events={events}
        report={report}
        related={related}
      />
    </section>
  );
}

type IssueRow = ReturnType<typeof report>["issues"][number];
type Assignment = { id: string; assigned: boolean };
type Review = {
  assigned?: boolean;
  resolved?: boolean;
  history: {
    at: number;
    label: string;
    release?: string;
    reason?: IssueReason;
  }[];
  regression?: string;
};

// The sample contains a past resolution. Replay observations across releases
// before applying display filters so filtering cannot reopen a group.
function sampleReviews(rows: Event[], now: number): Record<string, Review> {
  const errors = rows
    .filter((row) => row.kind === "error")
    .sort((a, b) => a.at - b.at);
  const resolvedAt = now - 100 * 60000;
  const original = errors.find(
    (row) =>
      row.operation === 1 && row.runtime === "browser" && row.at <= resolvedAt,
  );
  if (!original) return {};
  const id = issueID(original);
  const review: Review = {
    resolved: true,
    history: [
      {
        at: resolvedAt,
        label: "Resolved by reviewer",
        release: original.release,
      },
    ],
  };
  const later = errors.find(
    (row) => row.at > resolvedAt && issueID(row) === id,
  );
  if (later) {
    review.regression = later.release;
    review.resolved = false;
    review.history.unshift({
      at: later.at,
      label: "Reopened by a new occurrence",
      release: later.release,
    });
  }
  return { [id]: review };
}

function ReviewContext({
  review,
  feedback,
  scope,
  releases,
  release,
  select,
}: {
  review?: Review;
  feedback: ReturnType<typeof useIssueFeedback>;
  scope: string;
  releases: Diagnostics["groups"][number]["releases"];
  release: string;
  select: (value: string) => void;
}) {
  return (
    <>
      <div
        className="ah-versions"
        role="group"
        aria-label="Affected releases in this period"
      >
        <button aria-pressed={!release} onClick={() => select("")}>
          All releases
        </button>
        {releases.map((r) => (
          <button
            key={r.release}
            aria-pressed={r.release === release}
            onClick={() => select(r.release)}
          >
            v{r.release} ({r.count})
          </button>
        ))}
        <IssueFeedback key={scope} scope={scope} store={feedback} />
      </div>
      {review && (
        <details className="ah-review">
          <summary>
            {review.regression ? (
              <strong>Regression in v{review.regression}</strong>
            ) : (
              review.history[0].label
            )}
            {" · "}Review history ({review.history.length})
          </summary>
          <small>
            Applies to this issue across all releases · Latest 32 decisions and
            changes
          </small>
          <ol className="ah-stack ah-context">
            {review.history.map((item, i) => (
              <li key={i}>
                <div>
                  {item.label}
                  {item.reason && " · " + reasonLabels[item.reason]}
                  {item.release && " · v" + item.release}
                </div>
                <span>{stamp(item.at)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}

export default function Health({
  period,
  destinationRequest,
  onDestination,
}: {
  period: number;
  destinationRequest: HealthDestination | null;
  onDestination: (value: HealthDestination | null) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const [cards, arrange] = useState(initialCards);
  const [unavailable, warn] = useState("");
  const evidence = useRef<HTMLDivElement>(null);
  const [details, showDetails] = useState<"uptime" | "job" | "services" | null>(
    null,
  );
  const [now] = useState(Date.now);
  const feedback = useIssueFeedback();
  const [schedules, configure] = useState(() => ({
    job: defaultSchedule("job", now),
    uptime: defaultSchedule("uptime", now),
  }));
  const [priorSchedules, rememberSchedule] = useState<
    Partial<Record<MonitorPolicy["kind"], MonitorPolicy>>
  >({});
  const [release, setRelease] = useState("");
  const [logViews, saveLogViews] = useState<LogView[]>([]);
  const [views, saveViews] = useState<SavedServiceView[]>([]);
  const [environment, setEnvironment] = useState("production");
  const [selected, pick] = useState("");
  const [issueVisit, visit] = useState<{
    id: string;
    release: string;
    sequence: number;
    period: number;
    occurrence?: number;
  } | null>(null);
  const [resolved, showResolved] = useState(false);
  const [notice, announce] = useState("");
  useEffect(() => {
    visit((current) =>
      current &&
      (current.release !== release ||
        current.id !== selected ||
        current.period !== period)
        ? null
        : current,
    );
  }, [release, selected, environment, period]);
  const scopeWindow = useMemo<DiagnosticWindow>(
    () => ({
      project: 1,
      environment: environment === "staging" ? "staging" : "production",
      from: now + 1 - [1, 7, 30][period] * 86400000,
      to: now + 1,
      books,
    }),
    [period, environment, now],
  );
  const sample = useMemo(() => samples(now), [now]);
  const impact = useMemo(() => {
    if (scopeWindow.environment !== "production") return null;
    const releases = release ? [release] : ["2.7.3", "2.8.0"];
    return issueImpact(
      {
        project: scopeWindow.project,
        environment: scopeWindow.environment,
        from: scopeWindow.from,
        to: scopeWindow.to,
        issue: checkoutIssue,
        releases,
        minimum: 100,
        approved: true,
      },
      sampleImpact(now).filter(
        (b) =>
          b.start >= scopeWindow.from &&
          b.start < scopeWindow.to &&
          releases.includes(b.release),
      ),
    );
  }, [scopeWindow, release, now]);
  const [decisions, update] = useState(() => sampleReviews(sample.rows, now));
  const [undo, setUndo] = useState<{
    restore: Assignment[];
    message: string;
    origin: HTMLButtonElement;
  } | null>(null);
  const queue = useRef<HTMLDivElement>(null);
  const queueOrigin = useRef<{ button: HTMLButtonElement; top: number } | null>(
    null,
  );
  function returnToQueue() {
    if (outside) visit(null);
    const saved = queueOrigin.current;
    queueOrigin.current = null;
    requestAnimationFrame(() => {
      const row = queue.current?.querySelector<HTMLButtonElement>(
        '.ah-row[aria-pressed="true"]',
      );
      const control =
        row ??
        queue.current?.querySelector<HTMLInputElement>(
          'input[type="search"]',
        ) ??
        queue.current;
      control?.focus({ preventScroll: true });
      if (
        row &&
        saved?.button === row &&
        saved.top >= 0 &&
        saved.top + row.offsetHeight <= window.innerHeight
      ) {
        window.scrollBy(0, row.getBoundingClientRect().top - saved.top);
      } else control?.scrollIntoView({ block: "nearest" });
    });
  }
  const undoButton = useRef<HTMLButtonElement>(null);
  useEffect(() => setUndo(null), [environment, release, period]);
  const history = useMemo(
    () =>
      sample.rows.filter(
        (e) =>
          e.environment === scopeWindow.environment &&
          e.at >= scopeWindow.from &&
          e.at < scopeWindow.to,
      ),
    [scopeWindow, sample],
  );
  const events = useMemo(
    () => (release ? history.filter((e) => e.release === release) : history),
    [history, release],
  );
  const compare = useMemo(
    () => diagnostics(history, scopeWindow, sample.links, sample.observations),
    [history, scopeWindow, sample],
  );
  const detail = useMemo(
    () =>
      release
        ? diagnostics(events, scopeWindow, sample.links, sample.observations)
        : compare,
    [events, scopeWindow, release, compare, sample],
  );
  const data = useMemo(() => report(events), [events]);
  const checks = events
    .filter(
      (e): e is Extract<Event, { kind: "uptime" | "job" }> =>
        (e.kind === "uptime" || e.kind === "job") &&
        e.kind === details &&
        e.operation === schedules[e.kind].operation,
    )
    .sort((a, b) => b.at - a.at);
  const [criteria, filterIssues] = useState(allIssues);
  const [queues, saveQueues] = useState<QueueView[]>([]);
  const matching = filteredIssues(data.issues, criteria, operations, decisions);
  const visible = matching.filter(
    (i) => !!decisions[i.id]?.resolved === resolved,
  );
  const linked =
    issueVisit?.period === period &&
    issueVisit.release === release &&
    issueVisit.id === selected
      ? data.issues.find(
          (i) => i.id === selected && !!decisions[i.id]?.resolved === resolved,
        )
      : undefined;
  const outside = linked && !visible.includes(linked);
  const issue = linked ?? visible.find((i) => i.id === selected) ?? visible[0];
  const related = {
    faults: new Map(data.issues.map((i) => [i.id, i.fault])),
    open(id: string, occurrence: number) {
      const event = detail.groups.find((g) => g.id === id)?.occurrences[
        occurrence
      ];
      if (!event) return;
      pick(id);
      showResolved(!!decisions[id]?.resolved);
      visit((prev) => ({
        id,
        release,
        period,
        occurrence,
        sequence: (prev?.sequence ?? 0) + 1,
      }));
      announce(
        "Showing linked occurrence · " +
          stamp(event.at) +
          " · v" +
          event.release,
      );
    },
  };
  const destination =
    issueVisit?.id === issue?.id &&
    issueVisit?.release === release &&
    issueVisit.period === period
      ? issueVisit
      : null;
  const group = detail.groups.find((g) => g.id === issue?.id);
  const affected = compare.groups.find((g) => g.id === issue?.id);
  const assigned = issue && decisions[issue.id]?.assigned;
  const age = (at: number) => ago(Math.round((now - at) / 60000));
  const deploy = data.deployments.at(-1);
  const reporting = sampleReporting(scopeWindow.environment, release, now);
  const check = data.checks.find((c) => c.kind === "uptime");
  const job = data.checks.find((c) => c.kind === "job");
  const http = data.timings.find((t) => t.key === "node/1/http");
  useEffect(() => warn(""), [period, release, environment]);
  const servicesAvailable = detail.services.routes.length > 0;
  useEffect(() => {
    if (!destinationRequest) return;
    warn("");
    const { target, title } = destinationRequest;
    const pane =
      target === "uptime" || target === "job" || target === "services"
        ? target
        : null;
    const valid =
      pane === "job"
        ? !!job
        : pane === "uptime"
          ? !!check
          : pane === "services"
            ? servicesAvailable
            : true;
    if (pane && valid && details !== pane) {
      showDetails(pane);
      return;
    }
    const frame = requestAnimationFrame(() => {
      const section = valid
        ? root.current?.querySelector<HTMLElement>(
            '[data-health="' + target + '"]',
          )
        : null;
      const owner = section?.closest("details");
      if (owner) owner.open = true;
      if (!section)
        warn(
          title +
            " is unavailable for these filters. Check the environment, release and time period.",
        );
      const focus = section?.matches("article")
        ? section
        : (section?.querySelector<HTMLElement>(
            'summary, input[type="search"], h2',
          ) ??
          section ??
          root.current);
      focus?.focus({ preventScroll: true });
      focus?.scrollIntoView({
        block: section?.matches("article") ? "start" : "center",
      });
      onDestination(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [
    destinationRequest,
    onDestination,
    details,
    job,
    check,
    servicesAvailable,
  ]);
  function applyAssignments(changes: Assignment[], undoing = false) {
    const at = Date.now();
    update((prev) => {
      const next = { ...prev };
      for (const { id, assigned } of changes) {
        const label =
          (undoing ? "Undo · " : "") +
          (assigned ? "Assigned to you" : "Unassigned by you");
        next[id] = {
          ...prev[id],
          assigned,
          history: [{ at, label }, ...(prev[id]?.history ?? [])].slice(0, 32),
        };
      }
      return next;
    });
  }
  function assign(rows: IssueRow[], value: boolean, origin: HTMLButtonElement) {
    const changed = rows.filter((r) => !!decisions[r.id]?.assigned !== value);
    if (!changed.length) return;
    const label =
      changed.length === 1
        ? changed[0].fault + " · " + operations[changed[0].operation]
        : changed.length + " issues";
    applyAssignments(changed.map((r) => ({ id: r.id, assigned: value })));
    setUndo({
      origin,
      restore: changed.map((r) => ({ id: r.id, assigned: !value })),
      message:
        label +
        " · " +
        (value ? "Assigned to you" : "Unassigned") +
        " across all releases",
    });
    requestAnimationFrame(() => {
      if (!origin.isConnected || origin.disabled) undoButton.current?.focus();
    });
    announce("");
  }
  function undoAssignment() {
    if (!undo) return;
    applyAssignments(undo.restore, true);
    setUndo(null);
    announce(
      undo.restore.length === 1
        ? "Previous assignment restored."
        : undo.restore.length + " assignments restored.",
    );
    requestAnimationFrame(() => {
      if (undo.origin.isConnected && !undo.origin.disabled) undo.origin.focus();
      else queue.current?.focus();
    });
  }
  function decide(reason: IssueReason) {
    setUndo(null);
    const at = Date.now();
    const label = resolved ? "Reopened by you" : "Resolved by you";
    update((prev) => {
      const current = prev[issue.id];
      return {
        ...prev,
        [issue.id]: {
          ...current,
          resolved: !resolved,
          regression: undefined,
          history: [{ at, label, reason }, ...(current?.history ?? [])].slice(
            0,
            32,
          ),
        },
      };
    });
    announce(
      operations[issue.operation] +
        " · " +
        label +
        " across all releases · " +
        reasonLabels[reason],
    );
    visit(null);
    const index = visible.findIndex((row) => row.id === issue.id);
    const next =
      index < 0 ? visible[0] : (visible[index + 1] ?? visible[index - 1]);
    if (!next && !criteria.regression) showResolved(!resolved);
    pick(next?.id ?? issue.id);
    requestAnimationFrame(() => {
      const target = evidence.current ?? queue.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
    });
  }
  function showPanel(target: HealthDestination["target"]) {
    onDestination(healthDestinations.find((d) => d.target === target) ?? null);
  }
  const stats = useMemo(() => {
    const logErrors = detail.logs.reduce(
      (n, row) => n + Number(row.level === "error"),
      0,
    );
    let calls = 0,
      slow = 0;
    for (const row of detail.signals.database) {
      calls += row.count;
      slow += row.slow;
    }
    let mapped = 0,
      frames = 0,
      missing = 0;
    for (const release of detail.releases)
      for (const c of release.frameCoverage) {
        mapped += c.mapped;
        frames += c.mapped + c.unknown + c.labelOnly;
        missing += c.missingStacks;
      }
    return { logErrors, calls, slow, mapped, frames, missing };
  }, [detail]);
  const summaryCards = {
    logs: (
      <>
        <button type="button" onClick={() => showPanel("log-errors")}>
          <ListFilter />
          Log errors
        </button>
        <b>{detail.logs.length ? stats.logErrors : "Unknown"}</b>
        <small>
          {detail.logs.length
            ? detail.logs.length + " coded logs"
            : "No logs supplied"}
        </small>
      </>
    ),
    database: (
      <>
        <button type="button" onClick={() => showPanel("database")}>
          <Database />
          Slow calls
        </button>
        <b>{stats.calls ? stats.slow : "Unknown"}</b>
        <small>
          {stats.calls
            ? "Of " +
              stats.calls +
              " calls · ≥ " +
              detail.signals.thresholdMs +
              " ms"
            : "No database spans"}
          {detail.signals.omitted > 0 && " · Series limited"}
        </small>
      </>
    ),
    frames: (
      <>
        <button type="button" onClick={() => showPanel("releases")}>
          <Layers />
          Mapped frames
        </button>
        <b>
          {stats.frames
            ? Math.floor((100 * stats.mapped) / stats.frames) + "%"
            : "Unknown"}
        </b>
        <small>
          {stats.frames
            ? stats.mapped + " of " + stats.frames + " frames"
            : "No frames supplied"}
          {stats.missing > 0 && " · " + stats.missing + " missing stacks"}
        </small>
      </>
    ),
    issues: (
      <>
        <button type="button" onClick={() => showPanel("issues")}>
          <CircleAlert />
          Error events
        </button>
        <b>{data.issues.reduce((sum, i) => sum + i.count, 0)}</b>
        <small>{data.issues.length} issue groups</small>
      </>
    ),
    services: (
      <>
        <button
          aria-expanded={details === "services"}
          aria-label="Checkout p95 and service timing"
          disabled={!detail.services.routes.length}
          onClick={() =>
            showDetails(details === "services" ? null : "services")
          }
        >
          <Clock3 />
          Checkout p95
        </button>
        <b>{http ? http.p95 + " ms" : "Unknown"}</b>
        <small>{http?.count ?? 0} HTTP spans</small>
      </>
    ),
    uptime: (
      <>
        <button
          aria-expanded={details === "uptime"}
          disabled={!check}
          onClick={() => showDetails(details === "uptime" ? null : "uptime")}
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
      </>
    ),
    job: (
      <>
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
        <small>{job ? "Last run " + age(job.last) : "No check-ins"}</small>
      </>
    ),
  };
  return (
    <section
      id="app-health"
      ref={root}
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
            filterIssues(allIssues);
            visit(null);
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
        <ProjectSetup
          preset={{
            project: scopeWindow.project,
            environment: scopeWindow.environment,
            release: release || undefined,
          }}
        />
        <MailReview
          key={environment}
          environment={scopeWindow.environment}
          from={scopeWindow.from}
          to={scopeWindow.to}
        />
        {deploy && (
          <span>
            <GitBranch size={15} />v{deploy.release} deployed {age(deploy.at)}
          </span>
        )}
      </div>
      <HealthShortcuts cards={cards} arrange={arrange} open={onDestination} />
      {unavailable && <p role="status">{unavailable}</p>}
      <ReportingStatus
        key={environment + release}
        report={reporting}
        now={now}
      />
      {!data.count ? (
        <div className="panel empty">
          <Activity />
          <h2>
            {reporting.rows.length &&
            reporting.counts.unconfigured === reporting.rows.length
              ? "Project setup needed"
              : "No events in this period"}
          </h2>
          <p>Review the selected environment and release in Project setup.</p>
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
          {cards.length > 0 && (
            <div className="ah-stats panel" data-count={cards.length}>
              {cards.map((id) => (
                <div key={id}>{summaryCards[id]}</div>
              ))}
            </div>
          )}
          {details === "services" && (
            <ServiceSummary
              related={related}
              key={environment}
              operations={operations}
              release={release}
              environment={environment}
              saved={views}
              save={saveViews}
              selectRelease={setRelease}
              report={detail}
              close={() => showDetails(null)}
            />
          )}
          {details && details !== "services" && checks.length > 0 && (
            <section
              className="panel ah-checks"
              aria-label="Check history"
              data-health={details}
            >
              <div>
                <h2 tabIndex={-1}>
                  {details === "job" ? "Receipt worker" : "Storefront uptime"}
                </h2>
                <button onClick={() => showDetails(null)}>Close history</button>
              </div>
              <CheckHistory
                key={[
                  details,
                  environment,
                  release,
                  period,
                  schedules[details].timeoutMs,
                ].join("/")}
                rows={checks}
                policy={schedules[details]}
                report={detail}
                related={related}
                stamp={stamp}
              />
              {release ? (
                <p>Choose All releases to review schedule gaps.</p>
              ) : (
                <CheckSchedule
                  key={details}
                  report={detail}
                  related={related}
                  policy={schedules[details]}
                  events={events}
                  now={now}
                  undo={
                    priorSchedules[details]
                      ? () => {
                          const prior = priorSchedules[details];
                          if (!prior) return;
                          configure((current) => ({
                            ...current,
                            [details]: prior,
                          }));
                          rememberSchedule((old) => ({
                            ...old,
                            [details]: undefined,
                          }));
                          announce(
                            operations[prior.operation] +
                              " schedule restored for this sample.",
                          );
                        }
                      : undefined
                  }
                  apply={(next) => {
                    rememberSchedule((old) => ({
                      ...old,
                      [next.kind]: schedules[next.kind],
                    }));
                    configure((previous) => ({
                      ...previous,
                      [next.kind]: next,
                    }));
                    announce(
                      operations[next.operation] +
                        " schedule updated for this sample.",
                    );
                  }}
                />
              )}
            </section>
          )}
          <OperationalSignals
            errorRequest={destinationRequest?.target === "log-errors"}
            library={{
              scope: [scopeWindow.project, environment, release, period].join(
                "/",
              ),
              saved: logViews,
              save: saveLogViews,
            }}
            related={related}
            key={[environment, release, period].join("/")}
            report={detail}
            events={events}
            names={operations}
            sampleTime={!release || release === "2.8.0" ? now : undefined}
          />
          <NetworkSummary
            events={history}
            uptime={schedules.uptime}
            environment={scopeWindow.environment}
            end={now}
            hours={(scopeWindow.to - scopeWindow.from) / 3600000}
          />
          <CrashReview
            key={[environment, release, period].join("/")}
            scope={scopeWindow}
            version={release}
          />
          <ReleaseComparison
            reviewGap={(version, id) => {
              setRelease(version);
              pick(id);
              showResolved(!!decisions[id]?.resolved);
              visit((previous) => ({
                id,
                release: version,
                period,
                sequence: (previous?.sequence ?? 0) + 1,
              }));
              announce("Showing the latest stack gap in v" + version);
              requestAnimationFrame(() => {
                evidence.current?.focus({ preventScroll: true });
                evidence.current?.scrollIntoView({ block: "nearest" });
              });
            }}
            data={compare}
            profileWindows={sample.profileWindows}
            adoption={sample.adoption.filter(
              (bucket) =>
                bucket.environment === scopeWindow.environment &&
                bucket.start >= scopeWindow.from,
            )}
            sessions={sample.sessions}
            readings={sample.readings}
            scope={scopeWindow}
          />
          <div className="panel ah-work">
            <div
              className="ah-list"
              data-health="issues"
              ref={queue}
              tabIndex={-1}
              aria-label="Issue queue"
              role="region"
            >
              <div className="ah-tabs">
                {["Open", "Resolved"].map((v, i) => (
                  <button
                    key={v}
                    aria-pressed={resolved === !!i}
                    onClick={() => {
                      showResolved(!!i);
                      visit(null);
                      announce("");
                    }}
                  >
                    {v} ·{" "}
                    {
                      matching.filter(
                        (row) => !!decisions[row.id]?.resolved === !!i,
                      ).length
                    }
                  </button>
                ))}
              </div>
              <IssueFilters
                key={environment}
                view={{ ...criteria, resolved, environment, release }}
                total={visible.length}
                change={({
                  query,
                  owner,
                  regression,
                  order,
                  release,
                  resolved,
                }) => {
                  filterIssues({ query, owner, regression, order });
                  showResolved(resolved);
                  setRelease(release);
                  visit(null);
                  announce("");
                }}
                saved={queues}
                save={saveQueues}
              />
              {outside && (
                <div className="ah-assignment">
                  <span>Linked issue outside filters</span>
                  <button type="button" onClick={returnToQueue}>
                    Back to matches
                  </button>
                </div>
              )}
              {undo && (
                <div className="ah-assignment">
                  <span role="status">{undo.message}</span>
                  <button
                    type="button"
                    ref={undoButton}
                    onClick={undoAssignment}
                  >
                    <RotateCcw size={15} /> Undo
                  </button>
                </div>
              )}
              <IssueRows
                key={JSON.stringify([
                  environment,
                  release,
                  period,
                  resolved,
                  criteria,
                  visible.map((row) => row.id),
                ])}
                rows={visible}
                selected={issue?.id}
                reviews={decisions}
                operations={operations}
                age={age}
                impact={(id) =>
                  id === checkoutIssue
                    ? (impact?.overall.affected ?? null)
                    : null
                }
                assign={assign}
                open={(id, button, keyboard) => {
                  queueOrigin.current = {
                    button,
                    top: button.getBoundingClientRect().top,
                  };
                  pick(id);
                  if (keyboard || matchMedia("(max-width: 760px)").matches)
                    requestAnimationFrame(() => {
                      evidence.current?.focus({ preventScroll: true });
                      evidence.current?.scrollIntoView({ block: "start" });
                    });
                  announce("");
                }}
              />
            </div>
            {issue ? (
              <div
                className="ah-evidence"
                tabIndex={-1}
                ref={evidence}
                role="region"
                aria-label={issue.fault + " evidence"}
                onKeyDown={(e) => {
                  if (
                    e.key !== "Escape" ||
                    e.defaultPrevented ||
                    e.metaKey ||
                    e.altKey ||
                    e.ctrlKey ||
                    e.shiftKey ||
                    !(e.target instanceof HTMLElement) ||
                    !e.currentTarget.contains(e.target) ||
                    e.target.closest(
                      'input,select,textarea,[contenteditable],[role="combobox"],[role="menu"]',
                    )
                  )
                    return;
                  e.preventDefault();
                  returnToQueue();
                }}
              >
                <button
                  type="button"
                  className="issue-back"
                  onClick={returnToQueue}
                  aria-keyshortcuts="Escape"
                >
                  <ArrowLeft size={16} /> Back to issues <kbd>Esc</kbd>
                </button>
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
                        onClick={(e) =>
                          assign([issue], !assigned, e.currentTarget)
                        }
                      >
                        <UserRound size={15} />
                        {assigned ? "Assigned" : "Assign"}
                      </button>
                    </Tip>
                    <IssueDecision
                      key={JSON.stringify([
                        issue.id,
                        resolved,
                        environment,
                        release,
                        period,
                      ])}
                      resolved={resolved}
                      title={
                        operations[issue.operation] +
                        " · " +
                        issue.fault +
                        " · " +
                        issue.runtime
                      }
                      environment={environment}
                      confirm={decide}
                    />
                  </div>
                </div>
                {issue.id === checkoutIssue && impact && (
                  <ImpactSummary impact={impact} />
                )}
                {affected && (
                  <ReviewContext
                    key={issue.id}
                    review={decisions[issue.id]}
                    scope={[scopeWindow.project, environment, issue.id].join(
                      "/",
                    )}
                    feedback={feedback}
                    releases={affected.releases}
                    release={release}
                    select={(value) => {
                      pick(issue.id);
                      setRelease(value);
                      announce(
                        issue.fault +
                          " · " +
                          (value ? "v" + value : "All releases"),
                      );
                    }}
                  />
                )}
                {group && (
                  <Occurrences
                    key={[
                      group.id,
                      release,
                      period,
                      destination?.sequence,
                    ].join("/")}
                    startAtGap={
                      !!destination && destination.occurrence === undefined
                    }
                    startIndex={destination?.occurrence}
                    group={group}
                    data={detail}
                    timings={sample.timings}
                  />
                )}
              </div>
            ) : (
              <div className="empty">
                <h2>No {resolved ? "resolved" : "open"} issues</h2>
                <p>Try a different release, status or issue filter.</p>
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
