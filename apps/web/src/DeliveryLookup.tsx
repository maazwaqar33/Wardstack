import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import type { Delivery, Report } from "./Delivery";
import { escalationOutcome, webhookOutcome } from "./DeliveryList";

type PersistentRoute = {
  incident: string;
  recipient: number;
  updated_at: string;
  minutes: number;
};
export type Lookup = string | PersistentRoute;
export type Persistence = {
  observed_at: string;
  threshold_minutes: number;
  incidents: number;
  unknown_incidents: number;
  oldest?: PersistentRoute;
};

export function formatFailureMinutes(minutes: number) {
  if (!minutes) return "<1m";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return [
    days && days + "d",
    hours && hours + "h",
    minutes % 60 && (minutes % 60) + "m",
  ]
    .filter(Boolean)
    .join(" ");
}

function validSummary(value: Persistence) {
  const { incidents, unknown_incidents, threshold_minutes, oldest } = value;
  if (
    !Number.isFinite(Date.parse(value.observed_at)) ||
    !Number.isSafeInteger(incidents) ||
    incidents < 0 ||
    !Number.isSafeInteger(unknown_incidents) ||
    unknown_incidents < 0 ||
    !Number.isSafeInteger(threshold_minutes) ||
    threshold_minutes < 1 ||
    threshold_minutes > 10080
  )
    return false;
  if (!incidents) return oldest === undefined;
  return (
    !!oldest &&
    typeof oldest.incident === "string" &&
    /^[1-9][0-9]{0,19}$/.test(oldest.incident) &&
    BigInt(oldest.incident) <= 18446744073709551615n &&
    Number.isInteger(oldest.recipient) &&
    oldest.recipient >= 1 &&
    oldest.recipient <= 10 &&
    Number.isSafeInteger(oldest.minutes) &&
    oldest.minutes >= threshold_minutes &&
    Date.parse(oldest.updated_at) <= Date.parse(value.observed_at)
  );
}

function routeName(number: number) {
  if (number === 10) return "Private webhook";
  if (number === 9) return "Escalation";
  return number === 1 ? "Primary email" : "Recipient " + number;
}

function selectedRoute(item: Delivery, number: number) {
  if (number === 10) return webhookOutcome(item);
  if (number === 9) return escalationOutcome(item);
  if (item.webhook_only) return;
  if (item.recipients?.length)
    return item.recipients.find((r) => r.number === number);
  if (number === 1) return item;
}

// A requeued route can fail again without changing the case version.
function sameFailure(item: Delivery, target: PersistentRoute) {
  const route = selectedRoute(item, target.recipient);
  return (
    route?.status === "failed" &&
    route.updated_at === target.updated_at &&
    route.failure_age?.persistent === true
  );
}

export function DeliveryLookup({
  value,
  change,
  report,
  busy = false,
  loading = false,
}: {
  value: Lookup;
  change: (value: Lookup) => void;
  report: Report | null;
  busy?: boolean;
  loading?: boolean;
}) {
  const target = typeof value === "string" ? null : value;
  const summary = report?.persistence;
  const oldestButton = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const fallback = useRef<HTMLDivElement>(null);
  const returning = useRef(false);
  useEffect(() => {
    if (target) back.current?.focus();
  }, [target]);
  useEffect(() => {
    if (returning.current && !loading && !value) {
      returning.current = false;
      (
        oldestButton.current ?? fallback.current?.querySelector("input")
      )?.focus();
    }
  }, [loading, report, value]);
  const item = report?.items[0];
  const valid = summary && validSummary(summary);
  const oldest = valid ? summary?.oldest : undefined;
  return (
    <>
      <div hidden={!!target} ref={fallback}>
        <IncidentSearch
          incident={typeof value === "string" ? value : ""}
          lookup={(id) => {
            returning.current = false;
            change(id);
          }}
          busy={busy}
        />
      </div>
      {target ? (
        <div className="delivery-persistence">
          <button
            ref={back}
            type="button"
            disabled={busy}
            onClick={() => {
              returning.current = true;
              change("");
            }}
          >
            <ArrowLeft size={15} aria-hidden="true" /> Back to report
          </button>
          {item && (
            <span role="status">
              {sameFailure(item, target)
                ? routeName(target.recipient) + " · Still persistent"
                : "The selected failure has changed. Review the current routes below."}
            </span>
          )}
        </div>
      ) : (
        !value &&
        summary &&
        (!valid ? (
          <small role="status">Failure summary unavailable.</small>
        ) : (
          (summary.incidents > 0 || summary.unknown_incidents > 0) && (
            <div className="delivery-persistence">
              <div role="status">
                <strong>
                  All pages ·{" "}
                  {summary.incidents === 0
                    ? "No confirmed persistent failures"
                    : summary.incidents === 1
                      ? "1 incident with a persistent failure"
                      : summary.incidents +
                        " incidents with persistent failures"}
                </strong>
                <small>
                  Threshold {formatFailureMinutes(summary.threshold_minutes)}
                  {summary.unknown_incidents > 0 &&
                    " · " +
                      summary.unknown_incidents +
                      (summary.unknown_incidents === 1
                        ? " incident"
                        : " incidents") +
                      " with unknown age"}
                </small>
              </div>
              {oldest && (
                <button
                  ref={oldestButton}
                  type="button"
                  disabled={busy}
                  title={
                    "Inspect " +
                    routeName(oldest.recipient) +
                    " on the oldest known persistent failure"
                  }
                  onClick={() => change(oldest)}
                >
                  Oldest · INC-{oldest.incident} ·{" "}
                  {formatFailureMinutes(oldest.minutes)}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          )
        ))
      )}
    </>
  );
}

function IncidentSearch({
  incident,
  lookup,
  busy = false,
}: {
  incident: string;
  lookup: (id: string) => void;
  busy?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const hint = useId();
  const [draft, edit] = useState(incident ? "INC-" + incident : "");
  const [invalid, setInvalid] = useState(false);

  function clear() {
    edit("");
    setInvalid(false);
    if (incident) lookup("");
    input.current?.focus();
  }

  return (
    <form
      role="search"
      aria-label="Find incident deliveries"
      className="delivery-lookup"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        // Keep the full decimal ID even when it exceeds JS integer precision.
        const id = draft.trim().replace(/^INC-/i, "");
        if (
          !/^[1-9][0-9]{0,19}$/.test(id) ||
          BigInt(id) > 18446744073709551615n
        ) {
          setInvalid(true);
          input.current?.focus();
          return;
        }
        edit("INC-" + id);
        setInvalid(false);
        lookup(id);
      }}
    >
      <div className="delivery-search">
        <Search size={16} aria-hidden="true" />
        <input
          ref={input}
          aria-label="Active incident ID, with or without INC-"
          aria-invalid={invalid}
          aria-describedby={invalid ? hint : undefined}
          placeholder="Incident ID"
          value={draft}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          onChange={(event) => {
            edit(event.target.value);
            setInvalid(false);
          }}
        />
        {(incident || draft) && (
          <button type="button" onClick={clear} disabled={busy}>
            Clear
          </button>
        )}
        <button type="submit" disabled={busy}>
          Find
        </button>
      </div>
      {invalid && (
        <small id={hint} role="alert">
          Enter an incident ID such as 2047 or INC-2047.
        </small>
      )}
    </form>
  );
}
