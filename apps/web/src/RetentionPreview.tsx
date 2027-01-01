import { useEffect, useRef, useState } from "react";
import { CalendarClock, ChevronDown, RefreshCw } from "lucide-react";
import "./retention.css";
import {
  StoragePressure,
  validStorage,
  type StorageReport,
} from "./StoragePressure";

const categories = {
  heartbeats: ["Heartbeats", "Received"],
  signal_gaps: ["Reporting gaps", "Closed"],
  incidents: ["Incidents", "Closed"],
  review_history: ["Access reviews", "Changed"],
  privilege_history: ["Privilege reviews", "Changed"],
  account_snapshots: ["Account snapshots", "Captured"],
  inventory_decisions: ["Inventory decisions", "Stored expiry"],
  access_audit: ["Access audit", "Recorded"],
} as const;

type Category = keyof typeof categories;
const keys = Object.keys(categories) as Category[];
export type RetentionPolicy = {
  version: string;
  held: boolean;
  days: Record<Category, number>;
};
type Report = StorageReport & {
  more: Record<Category, boolean>;
  as_of: string;
  policy: RetentionPolicy;
  counts: Record<Category, number>;
  cutoffs: Record<Category, string>;
};

export function validPolicy(p?: RetentionPolicy): p is RetentionPolicy {
  return (
    !!p &&
    typeof p.version === "string" &&
    /^[1-9][0-9]*$/.test(p.version) &&
    typeof p.held === "boolean" &&
    keys.every(
      (k) =>
        Number.isInteger(p.days?.[k]) &&
        p.days[k] >= (k === "heartbeats" ? 8 : 1) &&
        p.days[k] <= 3650,
    )
  );
}

const timestamp = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

function Periods({ data, reload }: { data: Report; reload: () => void }) {
  const backlog = keys.filter((k) => data.more[k]);
  const { policy, counts } = data;
  return (
    <>
      <div className="retention-state">
        <div>
          <strong>
            {policy.held ? "On hold · Deletion blocked" : "Manual expiry"}
          </strong>
          <small>
            Policy v{policy.version} · {timestamp(data.as_of)}
          </small>
        </div>
        <button
          type="button"
          title="Refresh retention and storage"
          aria-label="Refresh retention and storage"
          onClick={reload}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      {backlog.length > 0 && (
        <div className="retention-backlog" role="status">
          More than one batch ·{" "}
          {backlog.map((k) => categories[k][0]).join(", ")}.{" "}
          {policy.held
            ? "Hold active. Plan additional space."
            : "Review capacity and retention periods."}
        </div>
      )}
      <StoragePressure data={data} />
      <strong>Next retention batch</strong>
      {!keys.some((k) => counts[k] > 0) && (
        <small role="status">No records are due for removal.</small>
      )}
      <table>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">Days</th>
            <th scope="col">Eligible</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => (
            <tr key={k}>
              <th scope="row">
                {categories[k][0]}
                <small>
                  {categories[k][1]} before {timestamp(data.cutoffs[k])}
                </small>
              </th>
              <td>
                {policy.days[k]}
                {k === "inventory_decisions" ? "*" : ""}
              </td>
              <td
                data-more={data.more[k]}
                title={
                  data.more[k]
                    ? "More eligible rows remain after this batch"
                    : undefined
                }
              >
                {counts[k]}
                {data.more[k] ? "+" : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        Up to 500 rows per category. Holds preserve eligible records.
      </small>
      <small>
        * New decisions only. Saved decisions keep their original expiry.
      </small>
      <small>Manage periods and holds using the archive command.</small>
    </>
  );
}

export function RetentionPreview({ expired }: { expired: () => void }) {
  const [open, toggle] = useState(false);
  const [data, show] = useState<Report>();
  const [error, fail] = useState("");
  const [revision, refresh] = useState(0);
  const onExpiry = useRef(expired);
  useEffect(() => {
    onExpiry.current = expired;
  }, [expired]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    let request: AbortController | undefined;
    async function load() {
      if (request || document.hidden || !active) return;
      const controller = new AbortController();
      request = controller;
      const { signal } = controller;
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch("/v1/retention", { cache: "no-store", signal });
        if (!active) return;
        if (res.status === 403) {
          onExpiry.current();
          return;
        }
        if (res.status === 429) {
          fail("Wait a minute and refresh.");
          return;
        }
        if (!res.ok) throw Error();
        const report: Report = await res.json();
        if (
          !validPolicy(report.policy) ||
          !validStorage(report) ||
          !Number.isFinite(Date.parse(report.as_of)) ||
          !keys.every(
            (k) =>
              typeof report.more[k] === "boolean" &&
              (!report.more[k] || report.counts[k] === 500) &&
              Number.isInteger(report.counts[k]) &&
              report.counts[k] >= 0 &&
              report.counts[k] <= 500 &&
              Number.isFinite(Date.parse(report.cutoffs[k])),
          )
        )
          throw Error();
        if (active) {
          show(report);
          fail("");
        }
      } catch {
        if (active)
          fail("Retention and storage unavailable. Refresh to retry.");
      } finally {
        window.clearTimeout(timeout);
        request = undefined;
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      request?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [open, revision]);
  function reset() {
    show(undefined);
    fail("");
  }
  function reload() {
    if (error) reset();
    refresh((n) => n + 1);
  }
  return (
    <details
      className="retention-preview"
      onToggle={(e) => {
        if (e.target !== e.currentTarget) return;
        reset();
        toggle(e.currentTarget.open);
      }}
    >
      <summary>
        <CalendarClock size={17} aria-hidden="true" />
        Retention preview &amp; storage
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      {open && (
        <>
          {error ? (
            <div role="alert">{error}</div>
          ) : data ? (
            <Periods data={data} reload={reload} />
          ) : (
            <div
              className="skeleton"
              role="status"
              aria-label="Loading retention preview"
            />
          )}
          {error && (
            <button
              type="button"
              title="Retry retention and storage"
              onClick={reload}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
          )}
        </>
      )}
    </details>
  );
}
