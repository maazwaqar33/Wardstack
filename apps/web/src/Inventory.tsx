import { Cpu, ChevronDown } from "lucide-react";
import "./inventory.css";

export type Version = {
  revision: string;
  first_observed: string;
  last_observed: string;
  samples: number;
  linux_arch?: string;
  logical_cpus?: number;
};
export type History = {
  versions: Version[];
  partial: boolean;
};

function stamp(iso: string) {
  return new Date(iso).toISOString().slice(0, 19).replace("T", " ") + " UTC";
}

function description(v: Version) {
  if (!v.linux_arch || !v.logical_cpus) return "Inventory unavailable";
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

export function Inventory({
  history,
  sample = false,
}: {
  history: History;
  sample?: boolean;
}) {
  const { versions, partial } = history;
  const [latest, previous] = versions;
  const change = changeLabel(versions);
  return (
    <div className="inventory">
      <div className="inventory-label">
        <Cpu size={17} /> Linux inventory{" "}
        <span>{sample && "Sample · "}24 hours</span>
      </div>
      {partial && (
        <div className="inventory-warning">
          Partial history. Some observations are outside the comparison limit.
        </div>
      )}
      {!latest ? (
        <div className="inventory-note">
          No heartbeat received in this window. Inventory is unknown.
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
                  : "No change across " + latest.samples + " samples."
                : !previous.linux_arch
                  ? "Previous inventory unavailable."
                  : "Changed since the previous snapshot."}{" "}
            Last observed{" "}
            <time dateTime={latest.last_observed}>
              {stamp(latest.last_observed)}
            </time>
          </div>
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
                    Revision {v.revision} · {v.samples}{" "}
                    {v.samples === 1 ? "sample" : "samples"}
                  </div>
                  <div>
                    First observed{" "}
                    <time dateTime={v.first_observed}>
                      {stamp(v.first_observed)}
                    </time>
                  </div>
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
        </>
      )}
    </div>
  );
}
