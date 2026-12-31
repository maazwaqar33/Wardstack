import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Mail,
  RefreshCw,
  Webhook,
} from "lucide-react";
import type { CaseLink, OwnerResponses } from "./OwnerResponses";
import { DeliveryHistory, RouteHistoryLink } from "./DeliveryHistory";
import {
  DeliveryLookup,
  type Lookup,
  type Persistence,
} from "./DeliveryLookup";
import { formatFailureMinutes } from "./deliveryCounts";
import { sampleAttempts } from "./sampleAttempts";
import {
  DeliveryFilters,
  DeliveryList,
  FailureLabel,
  failedRoutes,
  webhookOutcome,
  escalationOutcome,
} from "./DeliveryList";
import "./delivery.css";

const labels = {
  pending: "Queued",
  sending: "Sending",
  retrying: "Retry scheduled",
  accepted: "Relay accepted",
  failed: "Delivery failed",
};
type Status = keyof typeof labels;
type FailureAge = {
  minutes: number;
  threshold_minutes: number;
  persistent: boolean;
};
type Outcome = {
  status: Status;
  attempts: number;
  reason?: keyof typeof reasons;
  next_at?: string;
  updated_at?: string;
  failure_age?: FailureAge;
};
type Recipient = Outcome & { number: number };
type Escalation = Outcome & { due_at: string; stopped_at?: string };
export type Delivery = Outcome & {
  incident: string;
  version?: string;
  state?: "open" | "investigating" | "blocked";
  recipients?: Recipient[];
  escalation?: Escalation;
  webhook?: Outcome;
  webhook_only?: boolean;
};
export type Report = {
  items: Delivery[];
  more: boolean;
  next?: string;
  failures_only?: boolean;
  persistence?: Persistence;
};

const reasons = {
  unavailable: "Relay unavailable",
  rejected: "Relay rejected the message",
  interrupted: "Final attempt interrupted",
  route_changed:
    "Approved route changed. Check worker settings before retrying.",
};
const webhookReasons = {
  ...reasons,
  unavailable: "Receiver unavailable",
  rejected: "Receiver rejected the webhook",
};

function validOutcome(row: Outcome) {
  return (
    Object.hasOwn(labels, row.status) &&
    Number.isInteger(row.attempts) &&
    row.attempts >= 0 &&
    (row.reason === undefined || Object.hasOwn(reasons, row.reason))
  );
}

function validRoutes(item: Delivery) {
  const recipients = item.recipients ?? [];
  return (
    validOutcome(item) &&
    Array.isArray(recipients) &&
    recipients.length <= 8 &&
    recipients.every(
      (row) =>
        Number.isInteger(row.number) &&
        row.number >= 1 &&
        row.number <= 8 &&
        validOutcome(row),
    ) &&
    new Set(recipients.map((row) => row.number)).size === recipients.length &&
    (!item.webhook || validOutcome(item.webhook)) &&
    (!item.escalation ||
      (validOutcome(item.escalation) && !!item.escalation.due_at))
  );
}

// Both owner views use the same scoped read. A lookup can only return the
// requested active incident. The detail view also checks its case version.
export async function readDeliveryReport(
  signal: AbortSignal,
  incident: string,
  cursor?: string,
  failuresOnly = false,
): Promise<Report | 400 | 403 | 429> {
  const query = incident
    ? "?" + new URLSearchParams({ incident })
    : cursor
      ? "?" + new URLSearchParams({ cursor })
      : failuresOnly
        ? "?delivery=failed"
        : "";
  const res = await fetch("/v1/notifications" + query, {
    cache: "no-store",
    signal,
  });
  if (res.status === 400 || res.status === 403 || res.status === 429)
    return res.status;
  if (!res.ok) throw Error();
  const data: Report = await res.json();
  if (
    !Array.isArray(data.items) ||
    (data.failures_only ?? false) !== failuresOnly ||
    (incident && (data.more || data.items.length > 1)) ||
    data.items.length > 50 ||
    ((incident || failuresOnly) &&
      data.items.some(
        (item) =>
          (incident && item.incident !== incident) ||
          !item.state ||
          !["open", "investigating", "blocked"].includes(item.state) ||
          !validRoutes(item) ||
          (failuresOnly && !failedRoutes(item).total),
      )) ||
    typeof data.more !== "boolean" ||
    (data.more && data.items.length !== 50) ||
    (failuresOnly && data.more && !data.next) ||
    (data.next !== undefined &&
      (!data.more ||
        typeof data.next !== "string" ||
        !/^[A-Za-z0-9_-]{1,1017}$/.test(data.next) ||
        data.next === cursor))
  )
    throw Error();
  return data;
}

function StatusLabel({
  status,
  webhook = false,
  recipient,
}: {
  status: Status;
  webhook?: boolean;
  recipient?: number;
}) {
  const Icon =
    status === "accepted"
      ? CheckCircle2
      : status === "failed"
        ? AlertCircle
        : status === "sending"
          ? RefreshCw
          : Clock3;
  const label = (
    <span className="delivery-status" data-state={status}>
      <Icon size={16} aria-hidden="true" />
      {webhook && status === "accepted" ? "Receiver accepted" : labels[status]}
    </span>
  );
  return status === "failed" && recipient ? (
    <RouteHistoryLink recipient={recipient}>{label}</RouteHistoryLink>
  ) : (
    label
  );
}
function when(value: string) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function RouteAge({ age }: { age?: FailureAge }) {
  const meetsThreshold = age && age.minutes >= age.threshold_minutes;
  if (
    !age ||
    !Number.isSafeInteger(age.minutes) ||
    age.minutes < 0 ||
    !Number.isSafeInteger(age.threshold_minutes) ||
    age.threshold_minutes < 1 ||
    age.persistent !== meetsThreshold
  )
    return (
      <span
        className="delivery-age"
        title="No reliable start time for this failure"
      >
        Failure age unknown
      </span>
    );
  return (
    <span
      className="delivery-age"
      data-persistent={age.persistent}
      title={
        "Measured at last read. Persistent at " +
        formatFailureMinutes(age.threshold_minutes) +
        " or longer."
      }
    >
      <Clock3 size={13} aria-hidden="true" />
      {age.persistent ? "Persistent failure · " : "Failed for "}
      {formatFailureMinutes(age.minutes)}
    </span>
  );
}

function OutcomeDetails({
  item,
  webhook = false,
}: {
  item: Outcome;
  webhook?: boolean;
}) {
  const descriptions = webhook ? webhookReasons : reasons;
  return (
    <>
      {item.status === "failed" && <RouteAge age={item.failure_age} />}
      <small>
        {item.attempts} {item.attempts === 1 ? "attempt" : "attempts"}
        {item.reason && " · " + descriptions[item.reason]}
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

function ChannelStatus({
  status,
  webhook = false,
  recipient,
}: {
  status: Status;
  webhook?: boolean;
  recipient?: number;
}) {
  const Icon = webhook ? Webhook : Mail;
  return (
    <div className="delivery-title delivery-channel">
      <strong>
        <Icon aria-hidden="true" size={15} />
        {webhook ? "Private webhook" : "Email"}
      </strong>
      <StatusLabel
        status={status}
        webhook={webhook}
        recipient={webhook ? 10 : recipient}
      />
    </div>
  );
}

export function DeliveryOutcomes({
  item,
  showEmail = false,
}: {
  item: Delivery;
  showEmail?: boolean;
}) {
  const webhook = webhookOutcome(item);
  return (
    <>
      {!item.webhook_only && (
        <>
          {(showEmail || webhook || escalationOutcome(item)) && (
            <ChannelStatus
              status={item.status}
              recipient={item.recipients?.length ? undefined : 1}
            />
          )}
          {item.recipients?.length ? (
            <Recipients rows={item.recipients} />
          ) : (
            <OutcomeDetails item={item} />
          )}
        </>
      )}
      {webhook && (
        <>
          <ChannelStatus status={webhook.status} webhook />
          <OutcomeDetails item={webhook} webhook />
        </>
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
            <StatusLabel status={row.status} recipient={row.number} />
          </div>
          <OutcomeDetails item={row} />
        </div>
      ))}
    </details>
  );
}

export function Acknowledgement({
  item,
  start,
  busy,
}: {
  item: Delivery;
  start?: () => void;
  busy: boolean;
}) {
  const e = item.escalation;
  const open = item.state === "open";
  return (
    <div className="delivery-ack">
      <div className="delivery-title">
        <strong>
          {open
            ? "Awaiting review"
            : item.state === "blocked"
              ? "Acknowledged · Blocked"
              : "Acknowledged · In review"}
        </strong>
        {open && start && (
          <button
            type="button"
            disabled={busy}
            onClick={start}
            aria-label={"Start review of incident " + item.incident}
          >
            Start review
          </button>
        )}
      </div>
      {e &&
        (e.status === "accepted" ? (
          <small>
            Escalation accepted by relay
            {e.updated_at && " · " + when(e.updated_at)}
          </small>
        ) : e.stopped_at ? (
          <small>
            Escalation stopped
            {e.status === "sending"
              ? ". An in-flight message may finish."
              : " · " + when(e.stopped_at)}
          </small>
        ) : !open ? (
          <small>Escalation no longer active</small>
        ) : e.status === "pending" ? (
          <small>Escalation due {when(e.next_at ?? e.due_at)}</small>
        ) : (
          <>
            <div className="delivery-title">
              Escalation <StatusLabel status={e.status} recipient={9} />
            </div>
            <OutcomeDetails item={e} />
          </>
        ))}
    </div>
  );
}

export function DeliveryReport({
  expired,
  Review,
  initialFailuresOnly = false,
}: {
  expired: () => void;
  Review: typeof OwnerResponses;
  initialFailuresOnly?: boolean;
}) {
  const [linked, openCase] = useState<CaseLink | null>(null);
  const restore = useRef("");
  const [report, setReport] = useState<Report | null>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [lookup, setLookup] = useState<Lookup>("");
  const incident = typeof lookup === "string" ? lookup : lookup.incident;
  const page = pages.length + 1;
  // A lookup temporarily replaces the list, leaving its position and filter intact.
  const cursor = incident ? undefined : pages.at(-1);
  const heading = useRef<HTMLDivElement>(null);
  const focusPage = useRef(false);
  const [failuresOnly, setFailuresOnly] = useState(initialFailuresOnly);
  const [refresh, reload] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, announce] = useState("");
  const saving = useRef<AbortController | null>(null);
  useEffect(() => () => saving.current?.abort(), []);
  function navigate(to: string[], lookup?: Lookup) {
    if (saving.current) return;
    focusPage.current = lookup === undefined;
    restore.current = "";
    announce("");
    setError("");
    setReport(null);
    setLookup(lookup ?? "");
    setPages(to);
    reload((n) => n + 1);
  }
  function previous() {
    navigate(pages.slice(0, -1));
  }
  function filterReport(active: boolean) {
    if (saving.current) return;
    setFailuresOnly(active);
    // Reset the cursor stack without moving focus off the filter button.
    navigate([], "");
  }
  async function acknowledge(item: Delivery) {
    if (saving.current || !item.version || item.state !== "open") return;
    const controller = new AbortController();
    saving.current = controller;
    setBusy(true);
    setError("");
    announce("");
    try {
      const res = await fetch("/v1/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Wardstack": "1" },
        body: JSON.stringify({
          id: item.incident,
          version: item.version,
          action: "investigate",
          reason: "claimed",
        }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.status === 403) {
        expired();
        return;
      }
      if (!res.ok) throw Error();
      const saved = await res.json();
      if (controller.signal.aborted) return;
      if (
        saved.id !== item.incident ||
        saved.state !== "investigating" ||
        !/^\d+$/.test(saved.version)
      )
        throw Error();
      restore.current = item.incident;
      announce("Incident " + item.incident + " acknowledged. Review started.");
      setReport(null);
      reload((n) => n + 1);
    } catch {
      if (!controller.signal.aborted)
        setError(
          "Couldn’t confirm the review. Refresh to check the incident before trying again.",
        );
    } finally {
      saving.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    if (linked || (!report && !error)) return;
    if (focusPage.current) {
      heading.current?.focus();
      focusPage.current = false;
    }
    if (!restore.current) return;
    const row = document.getElementById("delivery-" + restore.current);
    (row ?? document.getElementById("delivery-refresh"))?.focus();
    restore.current = "";
  }, [report, error, linked]);
  const onExpiry = useRef(expired);
  useEffect(() => {
    onExpiry.current = expired;
  }, [expired]);
  useEffect(() => {
    if (linked) return;
    const request = new AbortController();
    async function load() {
      try {
        const data = await readDeliveryReport(
          request.signal,
          incident,
          cursor,
          !incident && failuresOnly,
        );
        if (request.signal.aborted) return;
        if (data === 403) {
          onExpiry.current();
          return;
        }
        if (data === 429) {
          setError("Too many requests. Wait a minute and refresh.");
          return;
        }
        if (data === 400) {
          setError(
            incident
              ? "Incident lookup is unavailable. Return to the report and refresh."
              : failuresOnly && !cursor
                ? "Failure filtering is unavailable. Choose All incidents or update the access service."
                : "This page is unavailable. Refresh to start from the first page.",
          );
          return;
        }
        setReport(data);
      } catch {
        if (!request.signal.aborted)
          setError(
            incident
              ? "Couldn’t load this incident. Refresh to try again."
              : "Couldn’t load delivery status. Refresh to try again.",
          );
      }
    }
    void load();
    return () => request.abort();
  }, [refresh, cursor, incident, linked, failuresOnly]);
  if (linked)
    return (
      <Review
        expired={expired}
        linked={{
          target: linked,
          back() {
            restore.current = linked.id;
            setError("");
            setReport(null);
            openCase(null);
          },
        }}
      />
    );
  const loading = !report && !error;
  const next = report?.next;
  return (
    <div className="delivery-report">
      <div
        className="delivery-tools"
        ref={heading}
        tabIndex={-1}
        role="group"
        aria-label={
          incident ? "Incident delivery" : "Active incidents, page " + page
        }
      >
        {incident ? "Incident delivery" : "Active incidents"}
        <button
          id="delivery-refresh"
          disabled={(loading && !cursor) || busy}
          onClick={() => (incident ? navigate(pages, lookup) : navigate([]))}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      <DeliveryLookup
        value={lookup}
        report={report}
        loading={loading}
        busy={busy}
        change={(value) => navigate(pages, value)}
      />
      {!incident && (
        <DeliveryFilters
          failuresOnly={failuresOnly}
          change={filterReport}
          busy={busy}
        />
      )}
      {loading && (
        <div
          className="skeleton"
          role="status"
          aria-label={
            incident
              ? "Finding INC-" + incident
              : "Loading delivery status for page " + page
          }
        />
      )}
      {notice && (
        <p role="status" className="success">
          {notice}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {error && !report && cursor && (
        <div className="delivery-tools">
          <button type="button" onClick={previous}>
            Previous page
          </button>
          <button type="button" onClick={() => navigate(pages)}>
            Retry page
          </button>
        </div>
      )}
      {report && (
        <>
          <DeliveryList
            report={report}
            incident={incident}
            page={page}
            previous={previous}
            next={next ? () => navigate([...pages, next]) : undefined}
            failuresOnly={failuresOnly}
            busy={busy}
          >
            {(item, failures) => (
              <DeliveryHistory id={item.incident} expired={expired}>
                <div className="delivery-title">
                  {item.version && item.state ? (
                    <button
                      type="button"
                      id={"delivery-" + item.incident}
                      disabled={busy}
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
                  {failures.partial || failures.total > 1 ? (
                    <FailureLabel failures={failures} />
                  ) : (
                    !webhookOutcome(item) &&
                    !escalationOutcome(item) && (
                      <StatusLabel
                        status={item.status}
                        recipient={item.recipients?.length ? undefined : 1}
                      />
                    )
                  )}
                </div>
                <DeliveryOutcomes item={item} />
                {item.state && item.version && (
                  <Acknowledgement
                    item={item}
                    start={() => void acknowledge(item)}
                    busy={busy || Boolean(error)}
                  />
                )}
              </DeliveryHistory>
            )}
          </DeliveryList>
          {!!report.items.length && (
            <small>
              The notification worker must be running to process queued
              messages. Acceptance confirms handoff to the destination only.
            </small>
          )}
        </>
      )}
    </div>
  );
}

// Fixed examples stay independent of the browser clock and live service.
const sampleObserved = "2026-12-31T10:30:02Z";
function sampleFailureTiming(updated_at: string) {
  const observed = Date.parse(sampleObserved);
  const minutes = Math.floor((observed - Date.parse(updated_at)) / 60000);
  return {
    updated_at,
    failure_age: { minutes, threshold_minutes: 60, persistent: minutes >= 60 },
  };
}

const sampleEscalation = sampleFailureTiming("2026-12-31T09:00:02Z");
const samplePersistence: Persistence = {
  observed_at: sampleObserved,
  threshold_minutes: sampleEscalation.failure_age.threshold_minutes,
  incidents: 1,
  unknown_incidents: 1,
  oldest: {
    incident: "2042",
    recipient: 9,
    updated_at: sampleEscalation.updated_at,
    minutes: sampleEscalation.failure_age.minutes,
  },
};
const sampleDeliveries: Delivery[] = [
  {
    incident: "2041",
    status: "failed",
    attempts: 1,
    recipients: [
      { number: 1, status: "accepted", attempts: 1 },
      {
        number: 2,
        status: "failed",
        attempts: 1,
        reason: "rejected",
        ...sampleFailureTiming("2026-12-31T09:59:02Z"),
      },
      { number: 3, status: "retrying", attempts: 2, reason: "unavailable" },
    ],
  },
  {
    incident: "2042",
    state: "open",
    status: "accepted",
    attempts: 1,
    webhook: {
      status: "failed",
      attempts: 5,
      reason: "unavailable",
      ...sampleFailureTiming("2026-12-31T10:16:02Z"),
    },
    escalation: {
      status: "failed",
      attempts: 1,
      reason: "rejected",
      due_at: "2026-12-31T09:00:00Z",
      ...sampleEscalation,
    },
  },
  {
    incident: "2043",
    webhook_only: true,
    status: "failed",
    attempts: 1,
    reason: "rejected",
  },
  {
    incident: "2044",
    state: "investigating",
    status: "accepted",
    attempts: 1,
    escalation: {
      status: "failed",
      attempts: 1,
      due_at: "2026-12-31T08:00:00Z",
      stopped_at: "2026-12-31T08:12:00Z",
    },
  },
  { incident: "2045", status: "accepted", attempts: 1, webhook_only: true },
  { incident: "2046", status: "accepted", attempts: 2 },
  {
    incident: "2047",
    status: "accepted",
    attempts: 1,
    webhook: { status: "accepted", attempts: 1 },
  },
  { incident: "2048", status: "accepted", attempts: 1 },
  { incident: "2049", status: "accepted", attempts: 1 },
];
const samplePageSize = 4;

export function DeliveryExamples({ preview = false }: { preview?: boolean }) {
  const [failuresOnly, setFailuresOnly] = useState(false);
  const [index, setIndex] = useState(0);
  const [lookup, setLookup] = useState<Lookup>("");
  const incident = typeof lookup === "string" ? lookup : lookup.incident;
  const matches = incident
    ? sampleDeliveries.filter((item) => item.incident === incident)
    : failuresOnly
      ? sampleDeliveries.filter((item) => failedRoutes(item).total > 0)
      : sampleDeliveries;
  const start = incident ? 0 : index * samplePageSize;
  const report = {
    items: matches.slice(start, start + samplePageSize),
    more: matches.length > start + samplePageSize,
    persistence: incident ? undefined : samplePersistence,
  };
  const heading = useRef<HTMLElement>(null);
  function navigate(to: number) {
    setIndex(to);
    heading.current?.focus();
  }
  return (
    <details className="delivery-report delivery-examples" open={preview}>
      <summary ref={heading}>Delivery failure examples</summary>
      <DeliveryLookup value={lookup} change={setLookup} report={report} />
      {!incident && (
        <DeliveryFilters
          failuresOnly={failuresOnly}
          change={(active) => {
            setFailuresOnly(active);
            setIndex(0);
          }}
        />
      )}
      <DeliveryList
        report={report}
        incident={incident}
        page={index + 1}
        previous={() => navigate(index - 1)}
        next={report.more ? () => navigate(index + 1) : undefined}
        failuresOnly={failuresOnly}
      >
        {(item, failures) => (
          <details
            className="delivery-example"
            open={!!incident || (preview && item.incident === "2042")}
          >
            <summary>
              <span>INC-{item.incident}</span>
              {failures.total ? (
                <FailureLabel failures={failures} />
              ) : (
                <StatusLabel status={item.status} webhook={item.webhook_only} />
              )}
            </summary>
            <DeliveryHistory
              id={item.incident}
              sample={sampleAttempts[item.incident] ?? []}
            >
              <DeliveryOutcomes item={item} />
              {item.escalation && <Acknowledgement item={item} busy={false} />}
            </DeliveryHistory>
          </details>
        )}
      </DeliveryList>
    </details>
  );
}

// The preview has no relay connection. Start the example when first viewed.
export function useSampleDelivery(
  visible: boolean,
  active: boolean,
  reviewed: boolean,
  stopped: boolean,
  startReview: () => void,
) {
  const [status, setStatus] = useState<Status>("retrying");
  const [started, start] = useState(false);
  const [deadline, setDeadline] = useState(0);
  const [escalated, setEscalated] = useState(false);
  useEffect(() => {
    if (visible && !started) {
      start(true);
      if (active && !stopped) setDeadline(Date.now() + 5 * 60_000);
    }
  }, [visible, started, active, stopped]);
  useEffect(() => {
    if (!active || stopped || !deadline || escalated) return;
    const timer = window.setTimeout(
      () => setEscalated(true),
      Math.max(0, deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [active, stopped, deadline, escalated]);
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
        <ChannelStatus status="accepted" webhook />
        {active && (
          <div className="delivery-ack">
            <div className="delivery-title">
              <strong>{reviewed ? "Acknowledged" : "Awaiting review"}</strong>
              {!reviewed && (
                <button type="button" onClick={startReview}>
                  Start review
                </button>
              )}
            </div>
            {escalated ? (
              <small>Sample escalation accepted by relay</small>
            ) : stopped ? (
              <small>No escalation pending</small>
            ) : (
              deadline > 0 && (
                <small>
                  Sample escalation due {when(new Date(deadline).toISOString())}
                </small>
              )
            )}
          </div>
        )}
        <details className="delivery-history">
          <summary>Delivery history</summary>
          {escalated && (
            <div className="attempt-row">
              Escalation · Attempt 1 · Relay accepted
            </div>
          )}
          {status !== "retrying" && (
            <div className="attempt-row">
              Recipient 2 · Attempt 2 · {labels[status]}
            </div>
          )}
          <div className="attempt-row">
            Private webhook · Attempt 1 · Receiver accepted
          </div>
          <div className="attempt-row">
            Recipient 2 · Attempt 1 · Relay unavailable
          </div>
          <div className="attempt-row">
            Primary · Attempt 1 · Relay accepted
          </div>
        </details>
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
