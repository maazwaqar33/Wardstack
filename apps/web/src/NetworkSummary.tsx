import { useMemo, useState } from "react";
import { ChevronDown, Network } from "lucide-react";
import {
  networkSummary,
  hour,
  type NetworkSource,
  type NetworkInterval,
} from "../../../packages/observability/network";
import type { NetworkScope } from "../../../packages/observability/network";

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
        source.kind === "dns" && age === 0 ? 0 : (age + source.source) * 12;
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

export function NetworkSummary({
  environment,
  end,
  hours,
}: {
  environment: NetworkScope["environment"];
  end: number;
  hours: number;
}) {
  const [showGaps, filter] = useState(false);
  const rows = useMemo(
    () => example({ project: 1, service: 1, environment }, end, hours),
    [environment, end, hours],
  );
  const incomplete = rows.filter((row) => row.status !== "Complete");
  return (
    <details className="panel ws-network">
      <summary>
        <Network size={16} />
        Network reports{" "}
        <span>
          {incomplete.length} of {rows.length} sources with gaps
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
