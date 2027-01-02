import { useState } from "react";
import type { reliability, Event } from "../../../packages/observability";
import type { diagnostics } from "../../../packages/observability/diagnostics";
import { routes } from "./ScheduleEditor";
import { SignalTrace, type RelatedIssues } from "./SignalTrace";

type Monitor = ReturnType<typeof reliability>["monitors"][number];
type Report = ReturnType<typeof diagnostics>;
const causes = {
  missed: "Missed check-in",
  failure: "Failed check",
  timeout: "Timed out",
  recovery: "Recovered",
};
const actions = { open: "Notify", escalate: "Escalate", recover: "Recovery" };
function time(at: number) {
  return new Date(at).toLocaleString();
}
function duration(ms: number) {
  if (ms < 1000) return ms + " ms";
  if (ms < 60000) return Math.floor(ms / 1000) + " sec";
  return (
    (ms / 60000).toLocaleString(undefined, { maximumFractionDigits: 1 }) +
    " min"
  );
}
export function OutageHistory({
  monitor,
  now,
  events,
  report,
  related,
}: {
  monitor: Monitor;
  now: number;
  events: Event[];
  report: Report;
  related: RelatedIssues;
}) {
  const [index, pick] = useState(0);
  const [limit, show] = useState(8);
  const outages = monitor.outages.slice().reverse();
  const outage = outages[index];
  if (!outage) return <p>No outages recorded</p>;
  const checks = new Map<number, Event[]>();
  for (const row of events) {
    if (row.kind !== monitor.kind || row.operation !== monitor.operation)
      continue;
    const group = checks.get(row.at) ?? [];
    group.push(row);
    checks.set(row.at, group);
  }
  return (
    <section className="outage-review check-history" aria-label="Outages">
      <div className="check-history-tools">
        <h3>Outages · {outages.length}</h3>
        {outages.length > 1 && (
          <select
            aria-label="Select outage"
            value={index}
            onChange={(e) => {
              pick(Number(e.target.value));
              show(8);
            }}
          >
            {outages.map((item, i) => (
              <option key={item.start} value={i}>
                {i + 1} · {time(item.start)} · {causes[item.cause]}
              </option>
            ))}
          </select>
        )}
      </div>
      <article key={outage.start}>
        <div role="status">
          <b data-failed={outage.recovered === null}>
            {causes[outage.cause]} ·{" "}
            {outage.recovered === null ? "Open" : "Recovered"}
          </b>
          <p>
            {time(outage.start)} –{" "}
            {outage.recovered === null ? "Sample time" : time(outage.recovered)}
          </p>
          <small>
            {duration((outage.recovered ?? now) - outage.start)} ·{" "}
            {outage.missed} missed · {outage.failures} failed or timed out
          </small>
        </div>
        <ol aria-label="Check evidence">
          {outage.evidence.slice(0, limit).map((e, i) => {
            if (e.kind === "gap")
              return (
                <li key={i}>
                  <b>
                    {e.count} missed {e.count === 1 ? "deadline" : "deadlines"}
                  </b>
                  <small>
                    Previous check {time(e.previous)} · Overdue {time(e.at)}
                    {e.count > 1 ? " – " + time(e.through) : ""}
                  </small>
                </li>
              );
            const hits = checks.get(e.at) ?? [];
            const item = hits.length === 1 ? hits[0] : null;
            const timing =
              item?.trace &&
              report.timelines.some(
                (t) =>
                  t.trace === item.trace &&
                  t.entries.some((s) => s.release === e.release),
              );
            return (
              <li key={i}>
                <div>
                  <b>
                    {causes[e.kind]} · {e.ms.toLocaleString()} ms
                  </b>
                  <small>
                    {time(e.at)} · v{e.release}
                  </small>
                </div>
                {item && timing && (
                  <SignalTrace
                    report={report}
                    targets={[item]}
                    related={related}
                    title={causes[e.kind] + " · " + time(e.at)}
                    label="Open trace"
                  />
                )}
              </li>
            );
          })}
        </ol>
        {limit < outage.evidence.length && (
          <button type="button" onClick={() => show(limit + 8)}>
            Show more evidence · {outage.evidence.length - limit} left
          </button>
        )}
        <div className="outage-decisions">
          <b>Routing preview · No messages sent</b>
          {outage.decisions.length ? (
            <ul>
              {outage.decisions.map((d) => (
                <li key={d.id}>
                  <span>
                    {actions[d.action]} · {routes[d.route]}
                  </span>
                  <span>{time(d.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>No notice due</p>
          )}
        </div>
      </article>
    </section>
  );
}
