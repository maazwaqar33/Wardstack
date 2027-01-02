import { TraceReview } from "./TraceReview";
import { useMemo, useState } from "react";
import { SignalTrace, type RelatedIssues } from "./SignalTrace";
import { servicePath } from "../../../packages/observability/diagnostics";
import { ServiceDelivery } from "./ServiceDelivery";
import {
  serviceVerdict,
  serviceAlerts,
  type ServiceRule,
} from "../../../packages/observability/serviceAlerts";
import type { diagnostics } from "../../../packages/observability/diagnostics";

type Services = ReturnType<typeof diagnostics>["services"];
type Filters = ServiceRule & {
  service: number;
  operation: number;
};
export type SavedServiceView = Filters & {
  release: string;
  environment: string;
};

const defaults: Filters = {
  service: 0,
  operation: 0,
  latency: 500,
  failure: 5,
  minimum: 5,
};

function evaluation(row: Services["routes"][number], settings: Filters) {
  const verdict = serviceVerdict(row, settings);
  if (verdict.latency === null)
    return { alert: false, label: "Insufficient samples" };
  const alerts = [];
  if (verdict.latency) alerts.push("Latency");
  if (verdict.failure) alerts.push("Failures");
  const partial = verdict.failure === null;
  return {
    alert: alerts.length > 0,
    label:
      (alerts.length
        ? alerts.join(" + ") + " alert"
        : partial
          ? "Latency below threshold"
          : "Below thresholds") + (partial ? " · Too few known outcomes" : ""),
  };
}

export function serviceName(id: number) {
  return (
    (
      {
        1: "Store API",
        2: "Pricing",
        3: "Catalog",
        4: "Receipt worker",
      } as Record<number, string>
    )[id] ?? "Service " + id
  );
}

export function ServiceSummary({
  related,
  report,
  close,
  operations,
  saved,
  save,
  release,
  environment,
  selectRelease,
}: {
  report: ReturnType<typeof diagnostics>;
  related: RelatedIssues;
  close: () => void;
  operations: Record<number, string>;
  saved: SavedServiceView[];
  save: (next: SavedServiceView[]) => void;
  release: string;
  environment: string;
  selectRelease: (value: string) => void;
}) {
  const data = report.services;
  const observations = useMemo(() => {
    const grouped = new Map<
      string,
      (typeof report.timelines)[number]["entries"]
    >();
    for (const timeline of report.timelines)
      for (const item of timeline.entries) {
        if (item.service === null) continue;
        const key = servicePath(item);
        const list = grouped.get(key) ?? [];
        list.push(item);
        grouped.set(key, list);
      }
    for (const list of grouped.values())
      list.sort((a, b) => b.ms - a.ms || b.at - a.at);
    return grouped;
  }, [report]);
  const [filters, setFilters] = useState(defaults);
  const [notice, announce] = useState("");
  const views = saved.filter((v) => v.environment === environment);
  const selected = views.findIndex(
    (v) =>
      v.release === release &&
      v.service === filters.service &&
      v.operation === filters.operation &&
      v.latency === filters.latency &&
      v.failure === filters.failure &&
      v.minimum === filters.minimum,
  );
  const routes = data.routes.filter(
    (r) =>
      (!filters.service || r.service === filters.service) &&
      (!filters.operation || r.operation === filters.operation),
  );
  function change(key: keyof Filters, value: number) {
    setFilters({ ...filters, [key]: value });
    announce("");
  }
  function option(
    key: keyof Filters,
    label: string,
    choices: number[],
    name: (id: number) => string,
  ) {
    return (
      <label>
        {label}
        <select
          value={filters[key]}
          onChange={(e) => change(key, Number(e.target.value))}
        >
          {Array.from(new Set([...choices, filters[key]]))
            .sort((a, b) => a - b)
            .map((id) => (
              <option key={id} value={id}>
                {name(id)}
              </option>
            ))}
        </select>
      </label>
    );
  }
  return (
    <section
      className="panel ah-checks"
      aria-label="Service timing"
      data-health="services"
    >
      <div>
        <h2 tabIndex={-1}>Service timing</h2>
        <button onClick={close}>Close timing</button>
      </div>
      <p>
        Traced spans in this view, slowest p95 first. Rates use known outcomes
        only.
        {data.unmapped > 0 && " Unmapped spans excluded · " + data.unmapped}
      </p>
      <TraceReview
        key={[report.from, report.to, release].join("/")}
        report={report}
        related={related}
      />
      <section className="ah-service-options" aria-label="Service filters">
        <div className="ah-project-fields">
          {option(
            "service",
            "Service",
            [0, ...data.routes.map((r) => r.service)],
            (id) => (id ? serviceName(id) : "All services"),
          )}
          {option(
            "operation",
            "Operation",
            [0, ...data.routes.map((r) => r.operation)],
            (id) =>
              id ? (operations[id] ?? "Operation " + id) : "All operations",
          )}
          <label>
            Saved views
            <select
              value={selected}
              disabled={!views.length}
              onChange={(event) => {
                const view = views[Number(event.target.value)];
                if (!view) return;
                const { service, operation, latency, failure, minimum } = view;
                selectRelease(view.release);
                setFilters({ service, operation, latency, failure, minimum });
                announce("View restored for this period.");
              }}
            >
              <option disabled value={-1}>
                {views.length ? "Choose a view" : "None saved"}
              </option>
              {views.map((v, i) => (
                <option key={i} value={i}>
                  {v.service ? serviceName(v.service) : "All services"} ·{" "}
                  {operations[v.operation] ?? "All operations"} ·{" "}
                  {v.release || "All releases"} · {v.latency} ms / {v.failure}%
                  / {v.minimum} min samples
                </option>
              ))}
            </select>
          </label>
        </div>
        <details>
          <summary>
            Alert preview · p95 ≥ {filters.latency} ms or failures ≥{" "}
            {filters.failure}% · Minimum {filters.minimum}
          </summary>
          <div className="ah-project-fields">
            {option(
              "latency",
              "p95 threshold",
              [100, 250, 500, 1000, 3000, 5000],
              (n) => n + " ms",
            )}
            {option(
              "failure",
              "Failure threshold",
              [1, 5, 10, 25, 50, 100],
              (n) => n + "%",
            )}
            {option("minimum", "Minimum samples", [1, 5, 10, 20, 50], String)}
          </div>
          <p>
            Minimums apply separately to durations and known outcomes. No alerts
            are sent.
          </p>
        </details>
        <div className="ah-tools">
          <button
            disabled={selected >= 0 || !routes.length || views.length >= 8}
            onClick={() => {
              save([...saved, { ...filters, release, environment }]);
              announce("View saved for this session.");
            }}
          >
            {selected >= 0 ? "Saved" : "Save view"}
          </button>
          {selected >= 0 && (
            <button
              onClick={() => {
                save(saved.filter((item) => item !== views[selected]));
                announce("Saved view removed.");
              }}
            >
              Remove saved view
            </button>
          )}
          <button
            onClick={() => {
              setFilters(defaults);
              announce("Filters and thresholds reset.");
            }}
          >
            Reset filters
          </button>
          <small role="status">
            {notice ||
              (views.length >= 8
                ? "Eight views saved. Remove one to save another."
                : routes.length + " matching paths")}
          </small>
        </div>
      </section>
      {!routes.length && (
        <p>
          No matches in this release. Reset filters or select another release.
        </p>
      )}
      {routes.map((r) => {
        const result = evaluation(r, filters);
        const { changes, metrics } = serviceAlerts(r.windows, data.to, filters);
        const active = Object.values(metrics).filter(
          (m) => m.openedAt !== null,
        ).length;
        return (
          <article key={r.key} className="ah-route">
            <div>
              <b>
                {!r.root &&
                  (r.parent ? serviceName(r.parent) : "Unknown parent") + " → "}
                {serviceName(r.service)}
              </b>
              <small>
                {operations[r.operation]} · {r.category.toUpperCase()} ·{" "}
                {r.count} spans
              </small>
              <SignalTrace
                related={related}
                key={release + data.from}
                title={
                  serviceName(r.service) +
                  " · " +
                  (operations[r.operation] ?? "Op " + r.operation) +
                  " · " +
                  r.category
                }
                label="Inspect timing"
                report={report}
                targets={observations.get(r.key) ?? []}
              />
            </div>
            <div>
              <b>
                p50 {r.p50} ms · p95 {r.p95} ms
              </b>
              <small>
                {r.failureRatio === null
                  ? "Failure rate unknown"
                  : (r.failureRatio * 100).toFixed(1) +
                    "% failed (" +
                    r.failed +
                    "/" +
                    r.known +
                    ")"}
                {r.count !== r.known &&
                  " · " + (r.count - r.known) + " unknown"}
              </small>
            </div>
            <div>
              <small className="ah-rule" data-alert={result.alert}>
                Full period · {result.label}
              </small>
              <details className="service-history">
                <summary>
                  Alert history · {active} open · {changes.length} changes
                </summary>
                <p>
                  Two consecutive 30-minute windows open or recover an alert.
                  Missing evidence interrupts the count. Preview only.
                </p>
                {(["latency", "failure"] as const).map((metric) => {
                  const item = metrics[metric];
                  return (
                    <small
                      key={metric}
                      className="ah-rule"
                      data-alert={item.openedAt !== null}
                    >
                      {metric === "latency" ? "Latency" : "Failures"} ·{" "}
                      {item.openedAt !== null ? "Open" : "Closed"} · Latest
                      window{" "}
                      {item.latest === null
                        ? "has too few samples"
                        : item.latest
                          ? "at or above threshold"
                          : "below threshold"}
                    </small>
                  );
                })}
                {changes.length > 0 && (
                  <ol>
                    {changes
                      .slice(-8)
                      .reverse()
                      .map((c) => (
                        <li key={c.metric + c.at}>
                          {c.metric === "latency" ? "Latency" : "Failures"}{" "}
                          {c.action === "open" ? "opened" : "recovered"} ·{" "}
                          {new Date(c.at).toLocaleString()}
                        </li>
                      ))}
                  </ol>
                )}
                {changes.length > 8 && (
                  <small>Showing the last eight changes.</small>
                )}
                <ServiceDelivery
                  key={[
                    release,
                    data.from,
                    data.to,
                    filters.latency,
                    filters.failure,
                    filters.minimum,
                  ].join("/")}
                  changes={changes}
                />
              </details>
            </div>
          </article>
        );
      })}
    </section>
  );
}
