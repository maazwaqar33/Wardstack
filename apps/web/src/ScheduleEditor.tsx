import { useRef, useState } from "react";
import {
  reliability,
  type Event,
  type MonitorPolicy,
} from "../../../packages/observability";
import { Modal } from "./Primitives";
import "./scheduleImpact.css";

type Monitor = ReturnType<typeof reliability>["monitors"][number];
function impact(policy: MonitorPolicy, monitor: Monitor) {
  const notices = monitor.outages.flatMap((o) => o.decisions);
  return {
    Status: monitor.status,
    "Next deadline":
      monitor.deadline === null
        ? "Unknown"
        : new Date(monitor.deadline).toLocaleString(),
    Outages: monitor.outages.length,
    "Missed checks": monitor.missed,
    "Timed out": monitor.outages.reduce(
      (n, o) => n + o.evidence.filter((e) => e.kind === "timeout").length,
      0,
    ),
    "Opening notices": notices.filter((n) => n.action === "open").length,
    Escalations: notices.filter((n) => n.action === "escalate").length,
    "Recovery notices": notices.filter((n) => n.action === "recover").length,
    Notify: routes[policy.route],
    "Escalate to": routes[policy.escalateRoute],
    Maintenance: monitor.inMaintenance ? "Active" : "Inactive",
  };
}
function ImpactTable({
  before,
  after,
}: {
  before: ReturnType<typeof impact>;
  after: ReturnType<typeof impact>;
}) {
  const fields = Object.keys(before) as (keyof typeof before)[];
  const differences = fields.filter((k) => before[k] !== after[k]);
  return (
    <>
      <p role="status">
        {differences.length
          ? "Changed results · " + differences.join(", ")
          : "No changes in the measures below."}
      </p>
      <table className="schedule-impact">
        <caption>Impact on this period</caption>
        <thead>
          <tr>
            <th scope="col">Measure</th>
            <th scope="col">Current</th>
            <th scope="col">Draft</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((k) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{before[k]}</td>
              <td data-changed={before[k] !== after[k]}>{after[k]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

const minute = 60000;
export const routes: Record<number, string> = {
  1: "Operations",
  2: "On call",
  3: "Billing",
};

export function defaultSchedule(
  kind: MonitorPolicy["kind"],
  now: number,
): MonitorPolicy {
  const job = kind === "job";
  return {
    kind,
    operation: job ? 5 : 4,
    intervalMs: (job ? 60 : 15) * minute,
    graceMs: (job ? 5 : 2) * minute,
    timeoutMs: job ? 10000 : 2500,
    route: job ? 3 : 1,
    escalateMs: (job ? 30 : 15) * minute,
    escalateRoute: 2,
    maintenance: job ? [] : [[now - 50 * minute, now - 35 * minute]],
  };
}

export function ScheduleEditor({
  current,
  scope,
  undo,
  policy,
  events,
  now,
  apply,
}: {
  current: Monitor;
  scope: Pick<Event, "project" | "environment">;
  undo?: () => void;
  policy: MonitorPolicy;
  events: Event[];
  now: number;
  apply: (next: MonitorPolicy) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<MonitorPolicy | null>(null);
  function close() {
    setDraft(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  if (!draft)
    return (
      <>
        <button
          ref={trigger}
          type="button"
          aria-haspopup="dialog"
          onClick={() => setDraft(policy)}
        >
          Edit schedule
        </button>
        {undo && (
          <button
            type="button"
            onClick={() => {
              undo();
              requestAnimationFrame(() => trigger.current?.focus());
            }}
          >
            Undo schedule change
          </button>
        )}
      </>
    );
  const problem =
    draft.graceMs >= draft.intervalMs
      ? "Grace must be shorter than the interval."
      : draft.route === draft.escalateRoute
        ? "Choose a different escalation destination."
        : "";
  const preview = problem
    ? null
    : reliability(events, {
        asOf: now,
        project: scope.project,
        environment: scope.environment,
        monitors: [draft],
      }).monitors[0];
  const changed = JSON.stringify(draft) !== JSON.stringify(policy);
  const fields = [
    ["intervalMs", "Interval (min)", [5, 10, 15, 30, 60, 120], minute],
    ["graceMs", "Grace (min)", [0, 1, 2, 5, 10, 15], minute],
    ["timeoutMs", "Timeout (sec)", [0.5, 1, 2.5, 5, 10, 30, 60], 1000],
    ["escalateMs", "Escalate after (min)", [5, 10, 15, 30, 60, 120], minute],
    ["route", "Notify", [1, 2, 3], 1],
    ["escalateRoute", "Escalate to", [1, 2, 3], 1],
  ] as const;
  const window = draft.maintenance[0];
  const start = window ? (now - window[0]) / minute : 50;
  const duration = window ? (window[1] - window[0]) / minute : 15;
  function maintenance(
    age: number,
    minutes: number,
  ): MonitorPolicy["maintenance"] {
    const from = now - age * minute;
    return [[from, from + minutes * minute]];
  }
  return (
    <Modal
      title={
        policy.kind === "job"
          ? "Receipt worker schedule"
          : "Storefront uptime schedule"
      }
      close={close}
    >
      <form
        className="ah-project"
        onSubmit={(event) => {
          event.preventDefault();
          if (!preview || !changed) return;
          apply(draft);
          close();
        }}
      >
        <p>
          Preview existing check-ins. Changes last until the sample reloads. No
          messages will be sent.
        </p>
        <div className="ah-project-fields">
          {fields.map(([key, label, choices, unit]) => (
            <label key={key}>
              {label}
              <select
                value={draft[key]}
                onChange={(e) =>
                  setDraft({ ...draft, [key]: Number(e.target.value) })
                }
              >
                {choices.map((value) => (
                  <option key={value} value={value * unit}>
                    {unit === 1 ? routes[value] : value}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label>
          <input
            type="checkbox"
            checked={!!window}
            onChange={(e) =>
              setDraft({
                ...draft,
                maintenance: e.target.checked
                  ? maintenance(start, duration)
                  : [],
              })
            }
          />
          Pause notices during maintenance
        </label>
        {window && (
          <div className="ah-project-fields">
            <label>
              Start before sample time
              <select
                value={start}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    maintenance: maintenance(Number(e.target.value), duration),
                  })
                }
              >
                {[0, 15, 30, 50, 60, 120, 180].map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </select>
            </label>
            <label>
              Duration
              <select
                value={duration}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    maintenance: maintenance(start, Number(e.target.value)),
                  })
                }
              >
                {[15, 30, 60, 120].map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <div className="ah-preview">
          {preview ? (
            <>
              <ImpactTable
                before={impact(policy, current)}
                after={impact(draft, preview)}
              />
              {window && (
                <p>
                  Muted from {new Date(window[0]).toLocaleString()} to{" "}
                  {new Date(window[1]).toLocaleString()}
                </p>
              )}
            </>
          ) : (
            <span role="alert">{problem}</span>
          )}
        </div>
        <div className="ah-tools">
          <button
            type="button"
            className="ah-setup"
            onClick={() => setDraft(defaultSchedule(policy.kind, now))}
          >
            Reset draft
          </button>
          <button type="button" className="ah-setup" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={!preview || !changed}>
            Apply to sample
          </button>
        </div>
      </form>
    </Modal>
  );
}
