import { Cpu, ChevronDown, TriangleAlert } from "lucide-react";
import "./inventory.css";
import { CollectorHealth, type CollectorWindow } from "./CollectorHealth";
import { ReportingHistory, type ReportingWindow } from "./ReportingHistory";
import { optionalReadings, type Coverage } from "./readingPermissions";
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
  reporting?: ReportingWindow;
  collector?: CollectorWindow;
  readings?: number;
  coverage?: Coverage;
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
  { key: "memory", label: "Memory" },
  { key: "spool", label: "Queue disk" },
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

const reportLabels = {
  missing: "Missing",
  partial: "Partial",
  invalid: "Invalid",
  recent: "Present",
  stale: "Stale",
  clock: "Check clock",
  limited: "Unconfirmed",
};

function ReadingCoverage({
  history,
  sample,
  showObserved,
}: {
  history: History;
  sample: boolean;
  showObserved: boolean;
}) {
  const { readings, coverage, assessment, versions } = history;
  const [latest, previous] = versions;
  const change = changeLabel(versions);
  const retained =
    coverage &&
    readings !== undefined &&
    optionalReadings.some(
      ({ key, bit }) => !(readings & bit) && coverage[key] !== "missing",
    );
  return (
    <div className="capacity">
      <table
        className="reading-coverage"
        aria-label="Optional reading coverage"
      >
        <thead>
          <tr>
            <th scope="col">Reading</th>
            <th scope="col">Approved now</th>
            <th scope="col">Latest report</th>
          </tr>
        </thead>
        <tbody>
          {optionalReadings.map(({ key, label, bit, flag }) => {
            const approved =
              readings === undefined ? undefined : !!(readings & bit);
            const field = coverage?.[key];
            const status = field === "present" ? coverage?.freshness : field;
            const total =
              key !== "cpu" ? latest?.[`${key}_total_mib`] : undefined;
            const available =
              key !== "cpu" ? latest?.[`${key}_available_mib`] : undefined;
            const capacity = key !== "cpu" ? assessment?.[key] : undefined;
            const gap =
              approved && (status === "missing" || status === "partial");
            const warn =
              gap ||
              status === "invalid" ||
              status === "stale" ||
              status === "clock" ||
              status === "limited";
            return (
              <tr key={key}>
                <th scope="row">
                  {label}
                  {key === "cpu" && latest?.linux_arch && (
                    <div>{description(latest)}</div>
                  )}
                  {!!total && available !== undefined && available <= total && (
                    <>
                      <div>
                        {size(available)} of {size(total)} available
                      </div>
                      {capacity === "low" && (
                        <div className="capacity-low">
                          <TriangleAlert size={13} aria-hidden="true" />{" "}
                          {available > 0 && available * 100 < total
                            ? "Under 1"
                            : Math.floor((available * 100) / total)}
                          % left ·{" "}
                          {key === "memory"
                            ? "Review memory use"
                            : "Review disk use"}
                        </div>
                      )}
                    </>
                  )}
                  {gap && (
                    <div>
                      Check <code>{flag}</code> on the agent.
                    </div>
                  )}
                </th>
                <td>
                  {approved === undefined ? "Unknown" : approved ? "Yes" : "No"}
                </td>
                <td>
                  <span
                    className={
                      warn
                        ? "capacity-low"
                        : approved && status === "recent" && capacity !== "low"
                          ? "capacity-ok"
                          : undefined
                    }
                  >
                    {status
                      ? reportLabels[status]
                      : latest
                        ? "Unknown"
                        : "No report"}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {coverage &&
        optionalReadings.some(({ key }) => coverage[key] === "partial") && (
          <div className="inventory-note">
            Partial means only one of the two required values arrived.
          </div>
        )}
      {retained && (
        <div className="inventory-note">
          A retained reading can predate a change in approval.
        </div>
      )}
      {readings === undefined && (
        <div className="inventory-note">
          Current approval is unavailable for this source.
        </div>
      )}
      {history.partial && (showObserved || !history.collector?.limited) && (
        <div className="inventory-warning">
          {coverage?.freshness === "limited"
            ? "Only 2,048 receipts were compared. The latest observation is uncertain."
            : "Partial history. Some observations are outside the comparison limit."}
        </div>
      )}
      {!latest ? (
        <div className="inventory-note">
          No heartbeat received in this window. Inventory and collector health
          are unknown.
        </div>
      ) : (
        <>
          {!coverage && (
            <div className="inventory-note">
              This service did not supply reading coverage.
            </div>
          )}
          {coverage?.freshness === "stale" && (
            <div className="inventory-warning">
              The observation was at least 2 minutes old at lookup. Check for a
              newer report.
            </div>
          )}
          {coverage?.freshness === "clock" && (
            <div className="inventory-warning">
              The observation time is in the future. Check the agent clock.
            </div>
          )}
          {change && <div className="inventory-change">{change}</div>}
          <div className="inventory-note">
            {latest.linux_arch &&
              !change &&
              (!previous
                ? latest.samples === 1
                  ? "First sample in view."
                  : "No change in configuration across " +
                    latest.samples +
                    " samples."
                : !previous.linux_arch
                  ? "Previous CPU data unavailable."
                  : "CPU configuration unchanged.")}{" "}
            {showObserved && (
              <>
                Observed{" "}
                <time dateTime={latest.last_observed}>
                  {stamp(latest.last_observed)}
                </time>
                .{" "}
              </>
            )}
            {assessment && (
              <>
                Warnings start below {assessment.threshold_percent}% available.{" "}
                {!sample && (
                  <>
                    Checked{" "}
                    <time dateTime={assessment.assessed_at}>
                      {stamp(assessment.assessed_at)}
                    </time>
                    .
                  </>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function Inventory({
  history,
  sample = false,
  owner = false,
  onExpiry,
  findings,
  children,
}: {
  history: History;
  children?: ReactNode;
  findings?: Assessment;
  sample?: boolean;
  owner?: boolean;
  onExpiry?: () => void;
}) {
  const { versions, assessment } = history;
  const [latest] = versions;
  const collector =
    (owner || sample) && assessment ? history.collector : undefined;
  return (
    <div className="inventory">
      <div className="inventory-label">
        <Cpu size={17} /> Linux inventory{" "}
        <span>{sample && "Sample · "}24 hours</span>
      </div>
      {(owner || sample) && assessment && (
        <ReportingHistory
          history={history.reporting}
          assessedAt={assessment.assessed_at}
          sample={sample}
          source={history.source}
          onExpiry={onExpiry}
        />
      )}
      <ReadingCoverage
        history={history}
        sample={sample}
        showObserved={!collector}
      />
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
