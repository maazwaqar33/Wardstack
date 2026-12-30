import { Archive, Database } from "lucide-react";
import "./storagePressure.css";

const labels = {
  critical: "Critical",
  warning: "Warning",
  stale: "Stale",
  unknown: "Unknown",
  missing: "Missing",
  disabled: "Off",
  ok: "Normal",
};
type State = keyof typeof labels;
type Volume = {
  status: State;
  observed_at?: string;
  total_mib?: number;
  available_mib?: number;
};
type Sample = {
  source: string;
  observed_at?: string;
  pending?: number;
  total_mib?: number;
  available_mib?: number;
};
type Groups = Partial<Record<State, { count: number; examples?: Sample[] }>>;
export type StorageReport = {
  database: Volume;
  archive: Volume;
  agents: {
    sources: number;
    limited: boolean;
    queues: Groups;
    disks: Groups;
  } | null;
};

const date = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "short",
    timeStyle: "short",
  });
const fresh = (state: State) =>
  state === "ok" || state === "warning" || state === "critical";
const numeric = (n: unknown): n is number =>
  Number.isSafeInteger(n) && Number(n) >= 0;

function validVolume(v: Volume) {
  if (!v || !Object.hasOwn(labels, v.status)) return false;
  if (
    (fresh(v.status) || v.status === "stale") &&
    (!v.observed_at || !Number.isFinite(Date.parse(v.observed_at)))
  )
    return false;
  return (
    !fresh(v.status) ||
    (numeric(v.total_mib) &&
      v.total_mib > 0 &&
      numeric(v.available_mib) &&
      v.available_mib <= v.total_mib)
  );
}
export function validStorage(data: StorageReport) {
  const a = data.agents;
  return (
    validVolume(data.database) &&
    validVolume(data.archive) &&
    (a === null ||
      (a &&
        numeric(a.sources) &&
        a.sources <= 10000 &&
        typeof a.limited === "boolean" &&
        [a.queues, a.disks].every((groups, index) => {
          if (!groups || typeof groups !== "object" || Array.isArray(groups))
            return false;
          let count = 0;
          for (const [state, group] of Object.entries(groups)) {
            if (
              !Object.hasOwn(labels, state) ||
              state === "missing" ||
              (index === 0 && state === "disabled") ||
              !group ||
              !numeric(group.count) ||
              !group.count
            )
              return false;
            count += group.count;
            if (
              group.examples &&
              (!Array.isArray(group.examples) ||
                group.examples.length > Math.min(group.count, 3) ||
                group.examples.some(
                  (s: Sample) =>
                    !s ||
                    typeof s.source !== "string" ||
                    !/^\d+$/.test(s.source) ||
                    (s.observed_at !== undefined &&
                      !Number.isFinite(Date.parse(s.observed_at))) ||
                    (s.pending !== undefined && !numeric(s.pending)) ||
                    (s.total_mib !== undefined &&
                      (!numeric(s.total_mib) ||
                        !numeric(s.available_mib) ||
                        s.available_mib > s.total_mib)),
                ))
            )
              return false;
          }
          return count === a.sources;
        })))
  );
}
function space(value: number) {
  if (value < 1024) return value.toLocaleString() + " MiB";
  return (
    (value / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 }) +
    " GiB"
  );
}

function volumeHint(status: State, database: boolean) {
  switch (status) {
    case "stale":
      return "Refresh the host reading.";
    case "missing":
      return "Awaiting a reading from the host.";
    case "unknown":
      return "Check the report, scope and host clock.";
    case "warning":
    case "critical":
      return database
        ? "Review database growth and provision space."
        : "Check free space before writing the next backup.";
  }
}

function VolumeRow({
  volume,
  database = false,
}: {
  volume: Volume;
  database?: boolean;
}) {
  const { status, observed_at, total_mib, available_mib } = volume;
  const percent =
    fresh(status) && total_mib && available_mib !== undefined
      ? (available_mib / total_mib) * 100
      : undefined;
  const hint = volumeHint(status, database);
  const Icon = database ? Database : Archive;
  return (
    <div className="pressure-row" data-level={status}>
      <div className="pressure-line">
        <Icon size={15} aria-hidden="true" />
        <strong>{database ? "Database volume" : "Archive destination"}</strong>
        <span>{labels[status]}</span>
      </div>
      {percent !== undefined && (
        <>
          <div className="space-track" aria-hidden="true">
            <span style={{ width: percent + "%" }} />
          </div>
          <small>
            {space(available_mib!)} free of {space(total_mib!)} ·{" "}
            {percent > 0 && percent < 0.1 ? "<0.1" : percent.toFixed(1)}% free
          </small>
        </>
      )}
      {hint && <small>{hint}</small>}
      {observed_at && <small>Measured {date(observed_at)}</small>}
    </div>
  );
}

const levels = [
  "critical",
  "warning",
  "stale",
  "unknown",
  "disabled",
  "ok",
] as const;
function AgentRow({
  groups,
  disk = false,
}: {
  groups: Groups;
  disk?: boolean;
}) {
  const metrics = levels.filter((state) => groups[state]);
  const worst = metrics[0];
  const urgent = !!(groups.critical || groups.warning);
  return (
    <div className="pressure-row" data-level={worst}>
      <div className="pressure-line">
        <strong>{disk ? "Queue disks" : "Queued samples"}</strong>
        <span>
          {worst === "disabled" && groups.ok ? "Partial" : labels[worst]}
        </span>
      </div>
      <small>
        {metrics
          .map(
            (state) => groups[state]!.count + " " + labels[state].toLowerCase(),
          )
          .join(" · ")}
      </small>
      {urgent && (
        <small>
          {disk
            ? "Provision space on the affected queue volumes."
            : "Check agent delivery and controller availability."}
        </small>
      )}
      {metrics.map((state) => {
        const examples = groups[state]?.examples;
        if (!examples?.length) return null;
        return (
          <div key={state} className="pressure-examples" data-level={state}>
            {examples.map((s) => (
              <small key={s.source}>
                <b>
                  {labels[state]} · Source {s.source}
                </b>
                {s.pending !== undefined &&
                  " · " + s.pending.toLocaleString() + " pending"}
                {s.available_mib !== undefined &&
                  s.total_mib !== undefined &&
                  " · " +
                    space(s.available_mib) +
                    " free of " +
                    space(s.total_mib)}
                {s.observed_at && " · " + date(s.observed_at)}
              </small>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function StoragePressure({ data }: { data: StorageReport }) {
  const { agents } = data;
  return (
    <div className="storage-pressure">
      <VolumeRow volume={data.database} database />
      <VolumeRow volume={data.archive} />
      {data.database.status === "disabled" && (
        <small>Set WARDSTACK_STORAGE_DIR to enable host readings.</small>
      )}
      {!agents ? (
        <small role="alert">
          Agent readings unavailable. Refresh to retry.
        </small>
      ) : (
        <>
          <div className="pressure-line">
            <strong>
              Active sources · {agents.sources.toLocaleString()}
              {agents.limited ? "+" : ""}
            </strong>
          </div>
          {agents.limited && (
            <small role="alert">
              Partial coverage. Only the first 10,000 active sources are
              included.
            </small>
          )}
          {agents.sources === 0 ? (
            <small>No active agents in this location.</small>
          ) : (
            <>
              <AgentRow groups={agents.queues} />
              <AgentRow groups={agents.disks} disk />
              {(agents.queues.stale ||
                agents.queues.unknown ||
                agents.disks.unknown) && (
                <small>
                  Check the latest heartbeat and approved agent readings. Queue
                  disk reporting is optional.
                </small>
              )}
            </>
          )}
        </>
      )}
      <details className="pressure-key">
        <summary>How warnings work</summary>
        <small>
          Free space below 10% triggers a warning and below 5% is critical. The
          archive also warns at 512 MiB free or less.
        </small>
        <small>
          Queues warn at 60 pending samples and become critical at 8,064. Off
          means collection is disabled. Host readings expire after five minutes
          and agent readings after two.
        </small>
        <small>
          Up to three source examples per issue. Check source inventory for
          details.
        </small>
      </details>
    </div>
  );
}
