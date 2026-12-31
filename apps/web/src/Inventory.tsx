import {
  Cpu,
  ChevronDown,
  MemoryStick,
  HardDrive,
  TriangleAlert,
  CircleCheck,
} from "lucide-react";
import "./inventory.css";
import { CollectorHealth, type CollectorWindow } from "./CollectorHealth";
import { readingSummary } from "./readingPermissions";
import type { ReactNode } from "react";
import type { SavedAssessment } from "./InventoryDecisions";
import { Findings } from "./InventoryFindings";
import { assess, type Assessment } from "./inventoryRules";

export type Capacity = {
  memory_total_mib?: number;
  memory_available_mib?: number;
  spool_total_mib?: number;
  spool_available_mib?: number;
};
export type CapacityReading = Capacity & {
  revision: string;
  observed_at: string;
};
export type Version = Capacity & {
  revision: string;
  latest_revision?: string;
  first_observed: string;
  last_observed: string;
  samples: number;
  linux_arch?: string;
  logical_cpus?: number;
};
type Reading = "ok" | "low" | "stale" | "unknown" | "incomplete";
export type History = {
  collector?: CollectorWindow;
  readings?: number;
  source?: string;
  decisions?: SavedAssessment[];
  prior_capacity?: CapacityReading[];
  assessment?: {
    assessed_at: string;
    threshold_percent: number;
    memory: Reading;
    spool: Reading;
  };
  versions: Version[];
  partial: boolean;
};

function stamp(iso: string) {
  return new Date(iso).toISOString().slice(0, 19).replace("T", " ") + " UTC";
}

function description(v: Version) {
  if (!v.linux_arch || !v.logical_cpus) return "CPU unavailable";
  return (
    v.linux_arch +
    " · " +
    v.logical_cpus +
    (v.logical_cpus === 1 ? " logical CPU" : " logical CPUs")
  );
}

export function changeLabel([latest, previous]: Version[]) {
  if (!latest?.linux_arch || !previous?.linux_arch) return "";
  const changes = [];
  if (latest.linux_arch !== previous.linux_arch)
    changes.push(previous.linux_arch + " → " + latest.linux_arch);
  if (latest.logical_cpus !== previous.logical_cpus)
    changes.push(previous.logical_cpus + " → " + latest.logical_cpus + " CPUs");
  return changes.join(" · ");
}

const resources = [
  { key: "memory", label: "Memory", icon: MemoryStick },
  { key: "spool", label: "Queue disk", icon: HardDrive },
] as const;

function size(mib: number) {
  return mib >= 1024 && mib % 1024 === 0
    ? mib / 1024 + " GiB"
    : mib.toLocaleString("en-US") + " MiB";
}

export function lowCapacity({ assessment }: History) {
  return resources
    .filter(({ key }) => assessment?.[key] === "low")
    .map(({ label }) => label)
    .join(" & ");
}

function Capacity({
  latest,
  assessment,
  sample,
}: {
  latest: Version;
  assessment: NonNullable<History["assessment"]>;
  sample: boolean;
}) {
  const labels = {
    ok: "OK",
    low: "Low",
    unknown: "Unknown",
    stale: "Stale",
    incomplete: "Incomplete",
  };
  return (
    <div className="capacity">
      {resources.map(({ key, label, icon: Icon }) => {
        const total = latest[`${key}_total_mib`];
        const available = latest[`${key}_available_mib`];
        const status = assessment[key];
        return (
          <div className="capacity-row" key={key}>
            <Icon size={16} aria-hidden="true" />
            <div>
              <b>{label}</b>
              <div>
                {total && available !== undefined
                  ? size(available) + " of " + size(total) + " available"
                  : "Not reported"}
              </div>
              {status === "low" && total && available !== undefined && (
                <div className="capacity-low">
                  {available > 0 && available * 100 < total
                    ? "Under 1"
                    : Math.floor((available * 100) / total)}
                  % left ·{" "}
                  {key === "memory" ? "Review memory use" : "Review disk use"}
                </div>
              )}
            </div>
            <span className={"capacity-" + status}>
              {status === "low" ? (
                <TriangleAlert size={14} />
              ) : status === "ok" ? (
                <CircleCheck size={14} />
              ) : null}
              {labels[status]}
            </span>
          </div>
        );
      })}
      <div className="inventory-note">
        Warning under {assessment.threshold_percent}% available. Stale after 2
        minutes.
        {!sample && (
          <>
            {" "}
            Checked{" "}
            <time dateTime={assessment.assessed_at}>
              {stamp(assessment.assessed_at)}
            </time>
            .
          </>
        )}
      </div>
    </div>
  );
}

export function Inventory({
  history,
  sample = false,
  owner = false,
  findings,
  children,
}: {
  history: History;
  children?: ReactNode;
  findings?: Assessment;
  sample?: boolean;
  owner?: boolean;
}) {
  const { versions, partial, assessment } = history;
  const [latest, previous] = versions;
  const change = changeLabel(versions);
  const collector =
    (owner || sample) && assessment ? history.collector : undefined;
  return (
    <div className="inventory">
      <div className="inventory-label">
        <Cpu size={17} /> Linux inventory{" "}
        <span>{sample && "Sample · "}24 hours</span>
      </div>
      {history.readings !== undefined && (
        <div className="inventory-note">
          Approved now · {readingSummary(history.readings)}
        </div>
      )}
      {partial && (
        <div className="inventory-warning">
          Partial history. Some observations are outside the comparison limit.
        </div>
      )}
      {!latest ? (
        <div className="inventory-note">
          No heartbeat received in this window. Inventory and collector health
          are unknown.
        </div>
      ) : (
        <>
          <strong>{description(latest)}</strong>
          {change && <div className="inventory-change">{change}</div>}
          <div className="inventory-note">
            {!latest.linux_arch
              ? "The latest heartbeat has no CPU data."
              : !previous
                ? latest.samples === 1
                  ? "First sample in view."
                  : "No change in configuration across " +
                    latest.samples +
                    " samples."
                : !previous.linux_arch
                  ? "Previous CPU data unavailable."
                  : change
                    ? ""
                    : "CPU configuration unchanged."}{" "}
            {!collector && (
              <>
                Last observed{" "}
                <time dateTime={latest.last_observed}>
                  {stamp(latest.last_observed)}
                </time>
              </>
            )}
          </div>
          {assessment && (
            <Capacity latest={latest} assessment={assessment} sample={sample} />
          )}
        </>
      )}
      {collector && assessment && (
        <CollectorHealth
          window={collector}
          assessedAt={assessment.assessed_at}
        />
      )}
      <Findings
        assessment={findings ?? assess(history)}
        threshold={assessment?.threshold_percent}
      />
      {children}
      {latest && (
        <details>
          <summary>
            Snapshot history <span>{versions.length}</span>
            <ChevronDown size={16} />
          </summary>
          <ol>
            {versions.map((v) => (
              <li key={v.revision}>
                <strong>{description(v)}</strong>
                <div>
                  Revision {v.revision}
                  {v.latest_revision && v.latest_revision !== v.revision && (
                    <> · Latest {v.latest_revision}</>
                  )}{" "}
                  · {v.samples} {v.samples === 1 ? "sample" : "samples"}
                </div>
                <div>
                  First observed{" "}
                  <time dateTime={v.first_observed}>
                    {stamp(v.first_observed)}
                  </time>
                </div>
                {resources.map(({ key, label }) => {
                  const total = v[`${key}_total_mib`],
                    available = v[`${key}_available_mib`];
                  return total && available !== undefined ? (
                    <div key={key}>
                      {label} · {size(available)} of {size(total)} available at
                      last reading
                    </div>
                  ) : null;
                })}
                {v.samples > 1 && (
                  <div>
                    Last observed{" "}
                    <time dateTime={v.last_observed}>
                      {stamp(v.last_observed)}
                    </time>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
