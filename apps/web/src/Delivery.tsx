import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Clock3, RefreshCw } from "lucide-react";
import type { CaseLink, OwnerResponses } from "./OwnerResponses";
import "./delivery.css";

const labels = {
  pending: "Queued",
  sending: "Sending",
  retrying: "Retry scheduled",
  accepted: "Relay accepted",
  failed: "Delivery failed",
};
type Status = keyof typeof labels;
type Outcome = {
  status: Status;
  attempts: number;
  reason?: keyof typeof reasons;
  next_at?: string;
  updated_at?: string;
};
type Recipient = Outcome & { number: number };
type Delivery = Outcome & {
  incident: string;
  version?: string;
  state?: "open" | "investigating";
  recipients?: Recipient[];
};
type Report = { items: Delivery[]; more: boolean };
const reasons = {
  unavailable: "Relay unavailable",
  rejected: "Relay rejected the message",
  interrupted: "Final attempt interrupted",
  route_changed:
    "Approved route changed. Check worker settings before retrying.",
};
function StatusLabel({ status }: { status: Status }) {
  const Icon =
    status === "accepted"
      ? CheckCircle2
      : status === "failed"
        ? AlertCircle
        : status === "sending"
          ? RefreshCw
          : Clock3;
  return (
    <span className="delivery-status" data-state={status}>
      <Icon size={16} />
      {labels[status]}
    </span>
  );
}
function when(value: string) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
function OutcomeDetails({ item }: { item: Outcome }) {
  return (
    <>
      <small>
        {item.attempts} {item.attempts === 1 ? "attempt" : "attempts"}
        {item.reason && " · " + reasons[item.reason]}
        {item.updated_at && " · " + when(item.updated_at)}
      </small>
      {item.status === "retrying" && item.next_at && (
        <small>Next attempt due {when(item.next_at)}</small>
      )}
      {item.status === "sending" && item.next_at && (
        <small>Worker lease expires {when(item.next_at)}</small>
      )}
    </>
  );
}

function Recipients({ rows }: { rows: Recipient[] }) {
  const accepted = rows.filter((row) => row.status === "accepted").length;
  const failed = rows.filter((row) => row.status === "failed").length;
  return (
    <details className="delivery-recipients" open={failed > 0}>
      <summary>
        {accepted} of {rows.length} accepted
        {failed > 0 && " · " + failed + " failed"}
      </summary>
      {rows.map((row) => (
        <div key={row.number} className="delivery-recipient">
          <div className="delivery-title">
            <strong>
              {row.number === 1 ? "Primary" : "Recipient " + row.number}
            </strong>
            <StatusLabel status={row.status} />
          </div>
          <OutcomeDetails item={row} />
        </div>
      ))}
    </details>
  );
}

export function DeliveryReport({
  expired,
  Review,
}: {
  expired: () => void;
  Review: typeof OwnerResponses;
}) {
  const [linked, openCase] = useState<CaseLink | null>(null);
  const restore = useRef("");
  const [report, setReport] = useState<Report | null>(null);
  const [refresh, reload] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!report || linked || !restore.current) return;
    const row = document.getElementById("delivery-" + restore.current);
    (row ?? document.getElementById("delivery-refresh"))?.focus();
    restore.current = "";
  }, [report, linked]);
  useEffect(() => {
    if (linked) return;
    const request = new AbortController();
    async function load() {
      try {
        const res = await fetch("/v1/notifications", {
          cache: "no-store",
          signal: request.signal,
        });
        if (request.signal.aborted) return;
        if (res.status === 403) {
          expired();
          return;
        }
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!Array.isArray(data.items)) throw Error();
        if (!request.signal.aborted) setReport(data);
      } catch {
        if (!request.signal.aborted)
          setError("Couldn’t load delivery status. Try again.");
      }
    }
    void load();
    return () => request.abort();
  }, [refresh, expired, linked]);
  if (linked)
    return (
      <Review
        expired={expired}
        linked={{
          target: linked,
          back() {
            restore.current = linked.id;
            setReport(null);
            openCase(null);
          },
        }}
      />
    );
  const loading = !report && !error;
  return (
    <div className="delivery-report">
      <div className="delivery-tools">
        Active incidents
        <button
          id="delivery-refresh"
          disabled={loading}
          onClick={() => {
            setError("");
            setReport(null);
            reload(refresh + 1);
          }}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      {loading && <p role="status">Loading delivery status…</p>}
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          {!report.items.length && <p role="status">No active incidents.</p>}
          {report.items.some((item) => item.status === "failed") && (
            <p>
              Check the worker settings and relay logs before retrying failed
              recipients.
            </p>
          )}
          <ul>
            {report.items.map((item) => (
              <li key={item.incident}>
                <div className="delivery-title">
                  {item.version && item.state ? (
                    <button
                      type="button"
                      id={"delivery-" + item.incident}
                      title="Review evidence and decisions"
                      onClick={() => {
                        openCase({
                          id: item.incident,
                          state: item.state!,
                          version: item.version!,
                        });
                        requestAnimationFrame(() =>
                          document
                            .querySelector<HTMLElement>(".owner-case-heading")
                            ?.focus(),
                        );
                      }}
                    >
                      Incident {item.incident} →
                    </button>
                  ) : (
                    <strong>Incident {item.incident}</strong>
                  )}
                  <StatusLabel status={item.status} />
                </div>
                {item.recipients ? (
                  <Recipients rows={item.recipients} />
                ) : (
                  <OutcomeDetails item={item} />
                )}
              </li>
            ))}
          </ul>
          {report.more && (
            <small>Showing 50 active incidents, failures first.</small>
          )}
          {!!report.items.length && (
            <small>
              The notification worker must be running to process queued
              messages. Acceptance confirms handoff to the relay only.
            </small>
          )}
        </>
      )}
    </div>
  );
}

// The preview has no relay connection. Start the example when first viewed.
export function useSampleDelivery(visible: boolean, active: boolean) {
  const [status, setStatus] = useState<Status>("retrying");
  const [started, start] = useState(false);
  useEffect(() => {
    if (visible) start(true);
  }, [visible]);
  useEffect(() => {
    if (!started || !active || status === "accepted") return;
    const timer = window.setTimeout(
      () => setStatus(status === "retrying" ? "sending" : "accepted"),
      status === "retrying" ? 60000 : 900,
    );
    return () => window.clearTimeout(timer);
  }, [started, status, active]);
  const paused = !active && status !== "accepted";
  return {
    summary: paused ? "Paused" : labels[status],
    delayed: active && status !== "accepted",
    card: (
      <div className="sample-delivery">
        <div className="delivery-title" role="status">
          {paused ? (
            <strong>Delivery paused</strong>
          ) : (
            <StatusLabel status={status} />
          )}
          <span>INC-1048 · Email</span>
        </div>
        {!paused && (
          <Recipients
            rows={[
              { number: 1, status: "accepted", attempts: 1 },
              {
                number: 2,
                status,
                attempts: status === "retrying" ? 1 : 2,
                reason: status === "retrying" ? "unavailable" : undefined,
              },
            ]}
          />
        )}
        <div className="delivery-tools">
          {paused
            ? "Incident closed. No further attempts."
            : status === "accepted"
              ? "The sample relay accepted both messages."
              : status === "sending"
                ? "Retrying recipient 2…"
                : "Recipient 2 will retry within one minute."}
          {!paused && status === "retrying" && (
            <button onClick={() => setStatus("sending")}>
              <RefreshCw size={15} />
              Retry recipient 2
            </button>
          )}
        </div>
      </div>
    ),
  };
}
