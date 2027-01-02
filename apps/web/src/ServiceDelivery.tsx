import { useState } from "react";
import {
  previewDelivery,
  type SampleRoute,
} from "../../../packages/observability/serviceDelivery";
import {
  serviceAlerts,
  serviceInterval,
  type ServiceChange,
} from "../../../packages/observability/serviceAlerts";

const example = serviceAlerts(
  [720, 630, 280, 210].map((p95, i) => ({
    end: (i + 1) * serviceInterval,
    count: 10,
    known: 10,
    failed: 0,
    p95,
  })),
  4 * serviceInterval,
  { latency: 500, failure: 5, minimum: 5 },
).changes;

export function ServiceDelivery({ changes }: { changes: ServiceChange[] }) {
  const [route, choose] = useState<SampleRoute>("available");
  const [cycle, setCycle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const illustrative = cycle || !changes.length;
  const source = illustrative ? example : changes;
  const result = previewDelivery(
    repeat ? [...source, ...source] : source,
    route,
  );
  return (
    <details className="service-delivery">
      <summary>Simulate delivery</summary>
      <p>Fictional routes only. Nothing leaves this page.</p>
      {changes.length > 0 && (
        <label>
          <input
            type="checkbox"
            checked={cycle}
            onChange={(e) => setCycle(e.target.checked)}
          />
          Use example cycle
        </label>
      )}
      <p>
        {illustrative
          ? "Example only · Two slow windows followed by two healthy windows."
          : "Using all changes for this path and period."}
      </p>
      <label>
        Sample route
        <select
          value={route}
          onChange={(e) => choose(e.target.value as SampleRoute)}
        >
          <option value="available">Route 1 · Available</option>
          <option value="retry">Route 2 · First try fails</option>
          <option value="offline">Route 3 · Offline</option>
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={repeat}
          onChange={(e) => setRepeat(e.target.checked)}
        />
        Replay the same changes twice
      </label>
      <div role="status">
        <b>
          {result.attempts} attempts · {result.delivered} delivered ·{" "}
          {result.failed} failed
        </b>
        <small>
          {result.duplicate} duplicates ignored · {result.suppressed} recoveries
          withheld
        </small>
        {result.suppressed > 0 && (
          <p>A recovery requires a delivered opening notice.</p>
        )}
        {result.receipts.length > 8 && <small>Latest eight results</small>}
        <ol>
          {result.receipts
            .slice(-8)
            .reverse()
            .map((r) => (
              <li key={r.metric + r.at}>
                {r.metric === "latency" ? "Latency" : "Failures"}{" "}
                {r.action === "open" ? "opening" : "recovery"} · {r.result}
                {r.attempts === 2 ? " after retry" : ""}
              </li>
            ))}
        </ol>
      </div>
    </details>
  );
}
