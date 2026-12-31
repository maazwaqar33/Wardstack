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
export function failedRoutes(item: Delivery) {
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

// Keep the controls mounted while a new page loads or the query fails.
export function DeliveryFilters({
  failuresOnly,
  change,
  busy = false,
}: {
  failuresOnly: boolean;
  change: (active: boolean) => void;
  busy?: boolean;
}) {
  return (
    <div
      className="delivery-filters"
      role="group"
      aria-label="Filter active incidents across all pages"
    >
      <button
        type="button"
        disabled={busy}
        aria-pressed={!failuresOnly}
        onClick={() => failuresOnly && change(false)}
      >
        All incidents
      </button>
      <button
        type="button"
        disabled={busy}
        aria-pressed={failuresOnly}
        title="Show incidents with failed routes across all pages"
        onClick={() => !failuresOnly && change(true)}
      >
        With failures
      </button>
    </div>
  );
}

export function DeliveryList({
  report,
  incident,
  failuresOnly,
  busy = false,
  page,
  previous,
  next,
  children,
}: Paging & {
  report: Report;
  incident: string;
  failuresOnly: boolean;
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
  const counts = affected.reduce(
    (counts, { failures }) => ({
      email: counts.email + failures.email,
      webhook: counts.webhook + failures.webhook,
      escalations: counts.escalations + failures.escalations,
    }),
    { email: 0, webhook: 0, escalations: 0 },
  );
  if (!rows.length && page === 1)
    return (
      <p role="status">
        {failuresOnly
          ? "No active incidents have delivery failures."
          : "No active incidents."}
      </p>
    );
  const paged = page > 1 || report.more;
  const pager = paged && (
    <DeliveryPager page={page} previous={previous} next={next} busy={busy} />
  );
  return (
    <>
      {pager}
      {report.more && !next && (
        <small className="delivery-limit">
          More incidents exist. Update the access service to view later pages.
        </small>
      )}
      <div className="delivery-counts" role="status">
        {!rows.length ? (
          "This page is now empty. Choose Previous or Refresh."
        ) : (
          <>
            <strong>
              This page · {rows.length}{" "}
              {rows.length === 1 ? "incident" : "incidents"}
              {failuresOnly
                ? " with failures"
                : " · " + affected.length + " with failures"}
            </strong>
            {affected.length > 0 && (
              <>
                <span>Failed routes</span>
                <span>
                  {counts.email} email{" "}
                  {counts.email === 1 ? "recipient" : "recipients"}
                </span>
                <span>
                  {counts.webhook}{" "}
                  {counts.webhook === 1 ? "webhook" : "webhooks"}
                </span>
                <span>
                  {counts.escalations}{" "}
                  {counts.escalations === 1 ? "escalation" : "escalations"}
                </span>
              </>
            )}
          </>
        )}
      </div>
      {failuresOnly && affected.length > 0 && (
        <small className="delivery-advice">
          Check worker settings and destination logs before retrying.
        </small>
      )}
      {rows.length > 0 && (
        <ul
          aria-label={
            failuresOnly
              ? "Incidents with delivery failures"
              : "Active incidents"
          }
        >
          {rows.map(({ item, failures }) => (
            <li key={item.incident}>{children(item, failures)}</li>
          ))}
        </ul>
      )}
      {rows.length > 6 && pager}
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
