import { useEffect, useRef, useState } from "react";
import { CalendarClock, ChevronDown, RefreshCw } from "lucide-react";
import "./retention.css";

const categories = {
  heartbeats: ["Heartbeats", "Received"],
  signal_gaps: ["Reporting gaps", "Closed"],
  incidents: ["Incidents", "Closed"],
  review_history: ["Access reviews", "Changed"],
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
type Report = {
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

function Periods({ data }: { data: Report }) {
  const { policy, counts } = data;
  return (
    <>
      <div className="retention-state">
        <strong>
          {policy.held ? "On hold · Deletion blocked" : "Manual expiry"}
        </strong>
        <small>
          Policy v{policy.version} · {timestamp(data.as_of)}
        </small>
      </div>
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
              <td>{counts[k]}</td>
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
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const res = await fetch("/v1/retention", { cache: "no-store", signal });
        if (signal.aborted) return;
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
          !Number.isFinite(Date.parse(report.as_of)) ||
          !keys.every(
            (k) =>
              Number.isInteger(report.counts[k]) &&
              report.counts[k] >= 0 &&
              report.counts[k] <= 500 &&
              Number.isFinite(Date.parse(report.cutoffs[k])),
          )
        )
          throw Error();
        if (!signal.aborted) show(report);
      } catch {
        if (!signal.aborted) fail("Couldn’t load retention. Refresh to retry.");
      }
    }
    void load();
    return () => controller.abort();
  }, [open, revision]);
  function reset() {
    show(undefined);
    fail("");
  }
  return (
    <details
      className="retention-preview"
      onToggle={(e) => {
        reset();
        toggle(e.currentTarget.open);
      }}
    >
      <summary>
        <CalendarClock size={17} aria-hidden="true" />
        Retention preview
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      {open && (
        <>
          {error ? (
            <div role="alert">{error}</div>
          ) : data ? (
            <Periods data={data} />
          ) : (
            <div
              className="skeleton"
              role="status"
              aria-label="Loading retention preview"
            />
          )}
          {(error || data) && (
            <button
              type="button"
              title="Refresh the next batch counts"
              onClick={() => {
                reset();
                refresh((n) => n + 1);
              }}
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
