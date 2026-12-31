import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import type { Delivery, Report } from "./Delivery";

export function webhookOutcome(item: Delivery) {
  return item.webhook ?? (item.webhook_only ? item : undefined);
}

export function escalationOutcome(item: Delivery) {
  const e = item.escalation;
  if (
    !e ||
    e.stopped_at ||
    e.status === "pending" ||
    (item.state && item.state !== "open")
  )
    return;
  return e;
}

// Count each destination once. The top-level status mirrors the webhook for
// webhook-only incidents and rolls up recipients for multi-recipient email.
function failedRoutes(item: Delivery) {
  const recipients = item.webhook_only
    ? []
    : item.recipients?.length
      ? item.recipients
      : [item];
  const hook = webhookOutcome(item);
  const escalation = escalationOutcome(item);
  const email = recipients.filter((row) => row.status === "failed").length;
  const webhook = Number(hook?.status === "failed");
  const escalations = Number(escalation?.status === "failed");
  const total = email + webhook + escalations;
  // A future escalation deadline is not another delivery attempt.
  const routes = recipients.length + Number(!!hook) + Number(!!escalation);
  return {
    email,
    webhook,
    escalations,
    total,
    partial: total > 0 && total < routes,
  };
}

export function DeliveryList({
  report,
  failuresOnly,
  setFailuresOnly,
  busy = false,
  children,
}: {
  report: Report;
  failuresOnly: boolean;
  setFailuresOnly: (active: boolean) => void;
  busy?: boolean;
  children: (
    item: Delivery,
    failures: ReturnType<typeof failedRoutes>,
  ) => ReactNode;
}) {
  const rows = report.items.map((item) => ({
    item,
    failures: failedRoutes(item),
  }));
  const affected = rows.filter((row) => row.failures.total > 0);
  const visible = failuresOnly ? affected : rows;
  const counts = affected.reduce(
    (counts, { failures }) => ({
      email: counts.email + failures.email,
      webhook: counts.webhook + failures.webhook,
      escalations: counts.escalations + failures.escalations,
    }),
    { email: 0, webhook: 0, escalations: 0 },
  );
  if (!rows.length) return <p role="status">No active incidents.</p>;
  return (
    <>
      <div
        className="delivery-filters"
        role="group"
        aria-label="Filter incidents by delivery status"
      >
        <button
          type="button"
          disabled={busy}
          aria-pressed={!failuresOnly}
          onClick={() => setFailuresOnly(false)}
        >
          All incidents <b>{rows.length}</b>
        </button>
        <button
          type="button"
          disabled={busy}
          aria-pressed={failuresOnly}
          onClick={() => setFailuresOnly(true)}
        >
          With failures{" "}
          <b data-failed={affected.length > 0}>{affected.length}</b>
        </button>
      </div>
      {report.more && (
        <small className="delivery-limit">
          Only the first {rows.length} active incidents are included in counts
          and filters. Failures appear first.
        </small>
      )}
      <div className="delivery-counts" role="status">
        {affected.length ? (
          <>
            <strong>Failed routes</strong>
            <span>
              {counts.email} email{" "}
              {counts.email === 1 ? "recipient" : "recipients"}
            </span>
            <span>
              {counts.webhook} {counts.webhook === 1 ? "webhook" : "webhooks"}
            </span>
            <span>
              {counts.escalations}{" "}
              {counts.escalations === 1 ? "escalation" : "escalations"}
            </span>
          </>
        ) : (
          "No failed deliveries in this list."
        )}
      </div>
      {failuresOnly && affected.length > 0 && (
        <small className="delivery-advice">
          Check worker settings and destination logs before retrying.
        </small>
      )}
      {visible.length > 0 && (
        <ul
          aria-label={
            failuresOnly
              ? "Incidents with delivery failures"
              : "Active incidents"
          }
        >
          {visible.map(({ item, failures }) => (
            <li key={item.incident}>{children(item, failures)}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export function FailureLabel({
  failures,
}: {
  failures: ReturnType<typeof failedRoutes>;
}) {
  if (!failures.total) return null;
  return (
    <span className="delivery-status" data-state="failed">
      <AlertCircle size={15} aria-hidden="true" />
      {failures.partial ? "Partial failure" : "Delivery failed"}
    </span>
  );
}
