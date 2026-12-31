import { Activity, ChevronDown } from "lucide-react";

type Reading = {
  revision: string;
  observed_at: string;
  received_at: string;
  pending?: number;
  refused?: string;
  quarantined?: string;
};
export type CollectorWindow = {
  limited: boolean;
  newer_receipt_at?: string;
  samples: Reading[];
};

const counters = [
  ["pending", "Pending"],
  ["refused", "Refused"],
  ["quarantined", "Quarantined"],
] as const;

function unsigned(value: string) {
  return (
    typeof value === "string" &&
    /^(0|[1-9][0-9]{0,19})$/.test(value) &&
    BigInt(value) <= 18446744073709551615n
  );
}
function validDate(value: string) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}
export function validCollector(w: CollectorWindow, latest?: string) {
  if (
    !w ||
    typeof w.limited !== "boolean" ||
    !Array.isArray(w.samples) ||
    w.samples.length > 2 ||
    (w.limited && w.samples.length !== 1) ||
    (w.newer_receipt_at !== undefined && !validDate(w.newer_receipt_at))
  )
    return false;
  if (!w.samples.length) return !latest && !w.newer_receipt_at;
  return (
    w.samples[0]?.revision === latest &&
    w.samples.every(
      (s) =>
        s &&
        unsigned(s.revision) &&
        s.revision !== "0" &&
        validDate(s.observed_at) &&
        validDate(s.received_at) &&
        (s.pending === undefined ||
          (Number.isInteger(s.pending) &&
            s.pending >= 0 &&
            s.pending <= 4294967295)) &&
        (s.refused === undefined || unsigned(s.refused)) &&
        (s.quarantined === undefined || unsigned(s.quarantined)),
    )
  );
}

export function Timestamp({ iso }: { iso: string }) {
  return (
    <time dateTime={iso}>
      {new Date(iso).toISOString().slice(0, 19).replace("T", " ")} UTC
    </time>
  );
}
export function duration(ms: number) {
  if (ms < 1000) return ms === 0 ? "0 sec" : "Under 1 sec";
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return seconds + " sec";
  if (seconds < 3600)
    return Math.floor(seconds / 60) + " min " + (seconds % 60) + " sec";
  return (
    Math.floor(seconds / 3600) +
    " hr " +
    Math.floor((seconds % 3600) / 60) +
    " min"
  );
}

export function CollectorHealth({
  window: w,
  assessedAt,
}: {
  window: CollectorWindow;
  assessedAt: string;
}) {
  const [latest, prior] = w.samples;
  if (!latest) return null; // The inventory already explains the empty window.
  const observed = Date.parse(latest.observed_at);
  const receipt = Date.parse(latest.received_at);
  const age = Date.parse(assessedAt) - observed;
  const delay = receipt - observed;
  const skew = age < 0 || delay < 0 || receipt > Date.parse(assessedAt);
  const stale = age >= 120000;
  const missing = counters.some(([key]) => latest[key] === undefined);
  const comparable =
    !w.limited &&
    !skew &&
    prior &&
    prior.revision !== latest.revision &&
    Date.parse(prior.observed_at) < observed &&
    Date.parse(prior.observed_at) <= Date.parse(prior.received_at) &&
    Date.parse(prior.received_at) <= Date.parse(assessedAt);
  const rows = counters.map(([key, label]) => {
    const value = latest[key];
    const previous = prior?.[key];
    const delta =
      comparable && value !== undefined && previous !== undefined
        ? BigInt(value) - BigInt(previous)
        : undefined;
    const reset = key !== "pending" && delta !== undefined && delta < 0n;
    const warning =
      reset || (key === "pending" ? Number(value) >= 60 : (delta ?? 0n) > 0n);
    const change =
      value === undefined
        ? "Missing"
        : reset
          ? "Possible reset"
          : delta === undefined
            ? "No baseline"
            : delta === 0n
              ? "Unchanged"
              : (delta > 0n ? "+" : "−") +
                (delta < 0n ? -delta : delta).toLocaleString();
    return { key, label, value, change, warning };
  });
  const status = w.limited
    ? "Partial window"
    : skew
      ? "Check clocks"
      : stale
        ? "Stale report"
        : missing
          ? "Missing counters"
          : rows.some((r) => r.warning)
            ? "Review queue"
            : "Recent report";
  return (
    <div className="collector" role="group" aria-label="Collector health">
      <div className="collector-heading">
        <Activity size={16} aria-hidden="true" />
        Collector health
        <span data-warning={status !== "Recent report"}>{status}</span>
      </div>
      <dl
        className="collector-counters"
        aria-label="Queue counts and changes since the previous observation"
      >
        {rows.map(({ key, label, value, change, warning }) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd data-warning={warning}>
              <b>
                {value === undefined ? "—" : BigInt(value).toLocaleString()}
              </b>
              <span>{change}</span>
            </dd>
          </div>
        ))}
      </dl>
      <dl className="collector-times">
        <dt>Observed</dt>
        <dd>
          <Timestamp iso={latest.observed_at} />
        </dd>
        <dt>Received</dt>
        <dd>
          <Timestamp iso={latest.received_at} />
        </dd>
        <dt>Delivery lag</dt>
        <dd>{skew ? "Check clock sync" : duration(delay)}</dd>
      </dl>
      {w.limited && (
        <div className="inventory-warning">
          Only the newest 2,048 receipts were checked. The latest observation is
          uncertain.
        </div>
      )}
      {stale && !skew && (
        <div className="inventory-note">
          Observation was {duration(age)} old at lookup. Counts may have
          changed.
        </div>
      )}
      {w.newer_receipt_at && (
        <div className="inventory-note">
          An older observation arrived later at{" "}
          <Timestamp iso={w.newer_receipt_at} />. Its counters did not replace
          this reading.
        </div>
      )}
      <details>
        <summary>
          How to read these counts <ChevronDown size={16} />
        </summary>
        <div className="inventory-note">
          Revision {latest.revision} · Checked <Timestamp iso={assessedAt} />.
          {comparable ? (
            <>
              {" "}
              Changes compare with revision {prior.revision} observed{" "}
              <Timestamp iso={prior.observed_at} />.
            </>
          ) : (
            " No reliable earlier comparison is available."
          )}
        </div>
        <div className="inventory-note">
          <b>Pending</b> counts samples waiting before this heartbeat was
          queued. At 60 or more, check delivery and queue capacity.
        </div>
        <div className="inventory-note">
          <b>Refused</b> counts samples the full queue could not accept.{" "}
          <b>Quarantined</b> counts samples set aside after rejection or a local
          validation failure. Check agent logs before retrying.
        </div>
        <div className="inventory-note">
          Both totals accumulate over the queue’s lifetime. A decrease can mean
          a reset. Missing means the agent supplied no count. These
          self-reported values cannot establish collector integrity or account
          for every missing event.
        </div>
      </details>
    </div>
  );
}
