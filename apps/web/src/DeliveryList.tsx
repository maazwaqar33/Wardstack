import type { ReactNode } from "react";
import { AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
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

type Paging = {
  page: number;
  previous: () => void;
  next?: () => void;
  busy?: boolean;
};

function DeliveryPager({ page, previous, next, busy }: Paging) {
  return (
    <div
      className="delivery-pager"
      role="group"
      aria-label="Delivery report pages"
    >
      <button type="button" disabled={busy || page === 1} onClick={previous}>
        <ChevronLeft size={16} aria-hidden="true" /> Previous
      </button>
      <span aria-current="page" aria-live="polite" aria-atomic="true">
        Page {page}
      </span>
      <button type="button" disabled={busy || !next} onClick={next}>
        Next <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export function DeliveryList({
  report,
  incident,
  failuresOnly,
  setFailuresOnly,
  busy = false,
  page,
  previous,
  next,
  children,
}: Paging & {
  report: Report;
  incident: string;
  failuresOnly: boolean;
  setFailuresOnly: (active: boolean) => void;
  children: (
    item: Delivery,
    failures: ReturnType<typeof failedRoutes>,
  ) => ReactNode;
}) {
  const rows = report.items.map((item) => ({
    item,
    failures: failedRoutes(item),
  }));
  if (incident) {
    const result = rows[0];
    return (
      <>
        <div className="delivery-counts" role="status">
          {result
            ? "All routes for INC-" + incident
            : "No active incident found for INC-" + incident + "."}
        </div>
        {result && (
          <ul aria-label="Incident delivery">
            <li key={incident}>{children(result.item, result.failures)}</li>
          </ul>
        )}
      </>
    );
  }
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
  if (!rows.length && page === 1)
    return <p role="status">No active incidents.</p>;
  const paged = page > 1 || report.more;
  const pager = paged && (
    <DeliveryPager page={page} previous={previous} next={next} busy={busy} />
  );
  return (
    <>
      {pager}
      {paged && (
        <small className="delivery-limit">
          Counts and filters apply to this page. Failures appear first.
        </small>
      )}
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
      {report.more && !next && (
        <small className="delivery-limit">
          More incidents exist. Update the access service to view later pages.
        </small>
      )}
      <div className="delivery-counts" role="status">
        {!rows.length ? (
          "This page is now empty. Go back or refresh to see current incidents."
        ) : affected.length ? (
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
        ) : paged ? (
          "No failed deliveries on this page."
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
      {visible.length > 6 && pager}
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
