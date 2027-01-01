import { useMemo, useState } from "react";
import { ChevronDown, Network } from "lucide-react";
import {
  networkSummary,
  trafficReview,
  type NetworkScope,
  hour,
  type NetworkSource,
  type NetworkInterval,
} from "../../../packages/observability/network";
import type { Event, MonitorPolicy } from "../../../packages/observability";

const sources: NetworkSource[] = [
  { kind: "gateway", source: 21 },
  { kind: "firewall", source: 22 },
  { kind: "dns", source: 23 },
  { kind: "vpn", source: 24 },
  { kind: "network", source: 25 },
];
const names = {
  gateway: "Gateway",
  firewall: "Firewall",
  dns: "DNS",
  vpn: "VPN",
  network: "Network",
};
const date = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

function example(scope: NetworkScope, end: number, hours: number) {
  if (
    scope.project !== 1 ||
    scope.service !== 1 ||
    scope.environment !== "production"
  )
    return [];
  const rows: NetworkInterval[] = [];
  for (const source of sources) {
    for (let age = 0; age < Math.min(hours, 24); age++) {
      if (
        source.kind === "network" ||
        (source.kind === "vpn" && age < 3) ||
        (source.kind === "firewall" && age === 5)
      )
        continue;
      const observedMinutes = source.kind === "firewall" && age === 2 ? 30 : 60;
      const total =
        source.kind === "gateway" && [0, 4].includes(age)
          ? 1200
          : source.kind === "dns" && age === 0
            ? 0
            : (age + source.source) * 12;
      rows.push({
        ...scope,
        ...source,
        end: end - age * hour,
        observedMinutes,
        total,
        failed: total ? age % 3 : 0,
      });
    }
  }
  return networkSummary(scope, sources, rows, end, hours);
}

function TrafficReview({ rows }: { rows: ReturnType<typeof trafficReview> }) {
  const [index, select] = useState(0);
  const visible = rows.slice(0, 24);
  const row = visible[index] ?? visible[0];
  if (!row) return null;
  function label(item: typeof row) {
    if (item.peak === null) return "Insufficient coverage";
    if (!item.peak) return "Below peak threshold";
    return item.expected ? "Expected peak" : "Unexpected peak";
  }
  return (
    <section
      className="ah-preview ws-traffic"
      aria-label="Gateway traffic and availability"
    >
      <div className="ah-tools">
        <strong>Gateway traffic</strong>
        <select
          aria-label="Hour ending"
          value={index}
          onChange={(event) => select(Number(event.target.value))}
        >
          {visible.map((slot, i) => (
            <option key={slot.at} value={i}>
              {date(slot.at)} · {label(slot)}
              {slot.checks.failed ? " · Check failures" : ""}
            </option>
          ))}
        </select>
      </div>
      <div role="status">
        <b>{label(row)}</b>
        <p>
          {row.count === null
            ? "No report"
            : row.count.toLocaleString() +
              " events in " +
              row.minutes +
              " min"}{" "}
          ·{" "}
          {row.baseline === null
            ? "No baseline"
            : "Prior median " + row.baseline.toLocaleString()}{" "}
          ({row.sampleCount} hours)
        </p>
        <p>
          {row.expected ? "Planned busy period" : "No planned peak"} ·{" "}
          {row.checks.total
            ? row.checks.failed +
              " of " +
              row.checks.total +
              " uptime checks failed or timed out"
            : "No uptime observations"}
        </p>
        {row.checks.failed > 0 && (
          <strong>Review availability even during planned traffic.</strong>
        )}
      </div>
      <details>
        <summary>How this comparison works</summary>
        <p>
          Each hour needs four complete, unplanned hours from the previous six.
          A peak requires at least twice the median and 100 extra events.
          Timeouts use the sample uptime schedule. Coinciding failures alone
          cannot explain a peak.
        </p>
      </details>
    </section>
  );
}

export function NetworkSummary({
  events,
  uptime,
  environment,
  end,
  hours,
}: {
  environment: NetworkScope["environment"];
  events: Event[];
  uptime: MonitorPolicy;
  end: number;
  hours: number;
}) {
  const [showGaps, filter] = useState(false);
  const rows = useMemo(
    () => example({ project: 1, service: 1, environment }, end, hours),
    [environment, end, hours],
  );
  const incomplete = rows.filter((row) => row.status !== "Complete");
  const review = useMemo(() => {
    const gateway = rows.find((row) => row.kind === "gateway");
    return gateway
      ? trafficReview(gateway, events, {
          service: 1,
          operation: uptime.operation,
          timeoutMs: uptime.timeoutMs,
          busy: [end],
        })
      : [];
  }, [rows, events, uptime, end]);
  return (
    <details className="panel ws-network">
      <summary>
        <Network size={16} />
        Network reports{" "}
        <span>
          {review.filter((r) => r.peak).length} peaks · {incomplete.length} of{" "}
          {rows.length} sources with gaps
        </span>
        <ChevronDown size={16} />
      </summary>
      <div className="ah-tools">
        <strong>Store API · {environment} · All releases</strong>
        <button aria-pressed={showGaps} onClick={() => filter(!showGaps)}>
          Gaps only
        </button>
      </div>
      <p>
        Monitor only · {hours} hours ending {date(end)}. Totals include observed
        minutes only. No traffic changes.
      </p>
      {!showGaps && <TrafficReview rows={review} />}
      {(showGaps ? incomplete : rows).map((row) => (
        <details key={row.source} className="ws-source">
          <summary>
            <b>
              {names[row.kind]} <small>#{row.source}</small>
            </b>
            <span data-gap={row.status !== "Complete"}>{row.status}</span>
            <span>
              {row.total === null
                ? "No count"
                : row.total.toLocaleString() + " events"}
            </span>
            <span>
              {row.minutes.toLocaleString()} / {(hours * 60).toLocaleString()}{" "}
              min
            </span>
          </summary>
          <p>
            {row.last
              ? "Last report " + date(row.last)
              : "No reports in this window"}{" "}
            · {row.missing} missing hours · {row.partial} partial hours
          </p>
          {row.last && (
            <ol tabIndex={0} aria-label={names[row.kind] + " interval history"}>
              {row.slots
                .slice()
                .reverse()
                .map((slot, i) => (
                  <li key={i}>
                    <span>{date(end - i * hour)}</span>
                    <span>
                      {slot
                        ? slot.total.toLocaleString() +
                          " events · " +
                          slot.failed +
                          " failed · " +
                          slot.observedMinutes +
                          " min"
                        : "No report"}
                    </span>
                  </li>
                ))}
            </ol>
          )}
        </details>
      ))}
      {showGaps && !incomplete.length && <p>No gaps in this window.</p>}
    </details>
  );
}
