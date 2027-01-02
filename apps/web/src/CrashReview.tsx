import { useMemo, useState } from "react";
import {
  crashReport,
  crashDecision,
  type CrashRule,
  type CrashWindow,
  type Terminations,
} from "../../../packages/observability/crashReport";
import type { DiagnosticWindow } from "../../../packages/observability/diagnostics";
import "./crashReview.css";

const hour = 3600000;
const size = 6;
const names = {
  all: "All hours",
  crashes: "Confirmed crashes",
  gaps: "Missing or unknown",
};
type Filter = keyof typeof names;

// Independent synthetic worker fleet. Keep each hour stable as the view changes.
function sample(scope: DiagnosticWindow, version: string) {
  const population = {
    project: scope.project,
    environment: scope.environment,
    service: 7,
    runtime: "node" as const,
  };
  const releases = version ? [version] : ["2.7.3", "2.8.0"];
  const policy: CrashWindow = {
    ...population,
    approved: true,
    minimum: 100,
    from: scope.from,
    to: scope.to,
    releases,
  };
  const rows: Terminations[] = [];
  for (const release of releases) {
    const current = release === "2.8.0";
    for (let age = 1; age <= (scope.to - scope.from) / hour; age++) {
      if (!current && age === 36) continue;
      const fatal = Number(age % (current ? 7 : 16) === 0),
        memory = Number(current && age % 8 === 2),
        watchdog = Number(age % 29 === 6);
      const unknown = Number(current && age === 41);
      const normal = 18 + ((age * 7) % 13);
      rows.push({
        ...population,
        release,
        start: scope.to - age * hour,
        normal,
        fatal,
        memory,
        watchdog,
        unknown,
        total: normal + fatal + memory + watchdog + unknown,
      });
    }
  }
  return { rows, policy, report: crashReport(policy, rows) };
}

function time(start: number) {
  return new Date(start).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}
const defaults: CrashRule = {
  coveragePercent: 100,
  minimumExits: 100,
  minimumCrashes: 3,
  increaseBasisPoints: 50,
};
const controls = [
  ["coveragePercent", "Shared hours (%)", [75, 90, 95, 100]],
  ["minimumExits", "Exits per release", [100, 250, 500, 1000, 5000]],
  ["minimumCrashes", "Candidate crashes", [1, 3, 5, 10, 25]],
  ["increaseBasisPoints", "Increase (pp)", [10, 25, 50, 100, 200]],
] as const;

function CrashRulePreview({
  comparison,
}: {
  comparison: ReturnType<typeof crashReport>["comparisons"][number];
}) {
  const [rule, update] = useState(defaults);
  const result = crashDecision(comparison, rule);
  const label = {
    review: "Review release",
    hold: "Insufficient evidence",
    clear: "Below threshold",
  }[result.state];
  return (
    <details className="ah-review">
      <summary>Regression preview · {label}</summary>
      <div className="ah-project-fields">
        {controls.map(([field, name, choices]) => (
          <label key={field}>
            {name}
            <select
              value={rule[field]}
              onChange={(event) =>
                update({ ...rule, [field]: Number(event.target.value) })
              }
            >
              {choices.map((value) => (
                <option key={value} value={value}>
                  {field === "increaseBasisPoints"
                    ? (value / 100).toFixed(2)
                    : value}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p role="status">{result.reason} · No alerts sent</p>
      <button type="button" onClick={() => update(defaults)}>
        Reset rule
      </button>
    </details>
  );
}
function SharedHours({
  comparison: c,
}: {
  comparison: ReturnType<typeof crashReport>["comparisons"][number];
}) {
  const { before, after, changePoints, shared, excluded } = c;
  return (
    <details className="ah-review">
      <summary>
        Shared hours · {shared} ·{" "}
        {changePoints === null
          ? "Insufficient evidence"
          : (changePoints > 0 ? "+" : "") + changePoints.toFixed(2) + " pp"}
      </summary>
      <p>
        Excluded hours · {excluded.missing} missing · {excluded.unknown} unknown
        · {excluded.empty} without traffic
      </p>
      {(
        [
          [c.baseline, before],
          [c.candidate, after],
        ] as const
      ).map(([release, summary]) => (
        <p key={release}>
          v{release} · {summary.crashes} crashes /{" "}
          {summary.total.toLocaleString()} exits ·{" "}
          {summary.ratio === null
            ? summary.status
            : (summary.ratio * 100).toFixed(2) + "%"}
        </p>
      ))}
      <small>
        Positive change means a higher crash rate in v{c.candidate}. Only paired
        hours count.
      </small>
      <CrashRulePreview comparison={c} />
    </details>
  );
}
export function CrashReview({
  scope,
  version,
}: {
  scope: DiagnosticWindow;
  version: string;
}) {
  const { report, rows } = useMemo(
    () => sample(scope, version),
    [scope, version],
  );
  const [selected, choose] = useState(version || "2.8.0");
  const [filter, setFilter] = useState<Filter>("crashes");
  const [page, move] = useState(0);
  const total = report.results.reduce((sum, r) => sum + r.crashes, 0);
  const hours = useMemo(() => {
    const times = new Map(
      rows
        .filter((r) => r.release === selected)
        .map((r) => [r.start, r] as const),
    );
    return Array.from({ length: (scope.to - scope.from) / hour }, (_, i) => {
      const start = scope.to - (i + 1) * hour;
      return { start, row: times.get(start) };
    }).filter(
      ({ row }) =>
        filter === "all" ||
        (filter === "gaps"
          ? !row || row.unknown > 0
          : row && row.fatal + row.memory + row.watchdog > 0),
    );
  }, [rows, scope, selected, filter]);
  const start = page * size;
  const shown = hours.slice(start, start + size);
  return (
    <details className="panel ah-compare crash-review" data-health="crashes">
      <summary>
        Application crashes · {total} confirmed
        {report.results.some((r) => r.reported < r.expected || r.unknown)
          ? " · Incomplete evidence"
          : ""}
      </summary>
      <p>
        Sample export workers · Node · Service 7 · Share of reported
        terminations
      </p>
      <div role="group" aria-label="Release for hourly evidence">
        {report.results.map((r) => (
          <button
            type="button"
            key={r.release}
            aria-pressed={r.release === selected}
            onClick={() => {
              choose(r.release);
              move(0);
            }}
          >
            <b>
              v{r.release} ·{" "}
              {r.ratio === null
                ? r.status
                : (r.ratio * 100).toFixed(2) + "% crashes"}
            </b>
            <span>
              {r.crashes} confirmed / {r.total.toLocaleString()} exits
            </span>
            <span>
              Fatal {r.fatal} · Memory {r.memory} · Watchdog {r.watchdog}
            </span>
            <small>
              {r.reported}/{r.expected} hours · {r.unknown} unknown
            </small>
          </button>
        ))}
      </div>
      {report.comparisons.map((comparison) => (
        <SharedHours key={comparison.candidate} comparison={comparison} />
      ))}
      <section className="check-history">
        <label className="ah-tools">
          v{selected} · Hourly evidence
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as Filter);
              move(0);
            }}
          >
            {Object.entries(names).map(([value, name]) => (
              <option value={value} key={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p role="status">
          {shown.length
            ? start +
              1 +
              "–" +
              (start + shown.length) +
              " of " +
              hours.length +
              " hours · Newest first"
            : "No matching hours. Choose All hours to see coverage."}
        </p>
        <ol>
          {shown.map(({ start, row }) => (
            <li key={start}>
              <time dateTime={new Date(start).toISOString()}>
                {time(start)}
              </time>
              {row ? (
                <span>
                  {row.total} exits · {row.normal} normal · {row.unknown}{" "}
                  unknown
                  <small>
                    Fatal {row.fatal} · Memory {row.memory} · Watchdog{" "}
                    {row.watchdog}
                  </small>
                </span>
              ) : (
                <b>Missing report</b>
              )}
            </li>
          ))}
        </ol>
        {hours.length > size && (
          <div role="navigation" aria-label="Hourly termination pages">
            <button
              type="button"
              disabled={!page}
              onClick={() => move(page - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={start + size >= hours.length}
              onClick={() => move(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </details>
  );
}
