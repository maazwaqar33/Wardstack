import { useEffect, useRef, useState } from "react";
import "./delivery.css";

const routes = {
  primary: "Primary",
  additional: "Recipient",
  fallback: "Primary fallback",
  escalation: "Escalation",
  webhook: "Private webhook",
};
const results = {
  accepted: "Relay accepted",
  failed: "Delivery failed",
  retrying: "Retry scheduled",
  sending: "Sending",
  interrupted: "Outcome unknown",
};
type Attempt = {
  id: string;
  recipient: number;
  attempt: number;
  route: keyof typeof routes;
  started_at: string;
  finished_at?: string;
  status: keyof typeof results;
  reason?: "unavailable" | "rejected" | "interrupted";
};
type Page = { items: Attempt[]; next?: string; recipients: number[] };

function recipientLabel(number: number) {
  switch (number) {
    case 1:
      return "Primary and fallback";
    case 9:
      return routes.escalation;
    case 10:
      return routes.webhook;
    default:
      return "Recipient " + number;
  }
}

function attemptNote(attempt: Attempt) {
  const webhook = attempt.route === "webhook";
  if (attempt.status === "interrupted") {
    return webhook
      ? "Check the receiver log before retrying."
      : "Check the relay log before retrying.";
  }
  if (attempt.reason === "rejected") {
    return webhook
      ? "Receiver rejected the webhook"
      : "Relay rejected the message";
  }
  if (attempt.reason === "unavailable") {
    return webhook ? "Receiver unavailable" : "Relay unavailable";
  }
}

function timestamp(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}

function HistoryPage({ id, expired }: { id: string; expired: () => void }) {
  const [cursor, move] = useState<string[]>([]);
  const [recipient, select] = useState("");
  const [choices, setChoices] = useState<number[]>([]);
  const [page, setPage] = useState<Page>();
  const [failed, fail] = useState(false);
  const [revision, reload] = useState(0);
  const ownerExpired = useRef(expired);
  useEffect(() => {
    ownerExpired.current = expired;
  }, [expired]);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ incident: id });
    if (recipient) params.set("recipient", recipient);
    const before = cursor.at(-1);
    if (before) params.set("before", before);
    setPage(undefined);
    fail(false);
    async function load() {
      try {
        const res = await fetch("/v1/notifications/history?" + params, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (res.status === 403) {
          ownerExpired.current();
          return;
        }
        if (!res.ok) throw Error();
        const data: Page = await res.json();
        if (!Array.isArray(data.items) || !Array.isArray(data.recipients))
          throw Error();
        if (!controller.signal.aborted) {
          setPage(data);
          setChoices(data.recipients);
        }
      } catch {
        if (!controller.signal.aborted) fail(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [cursor, id, revision, recipient]);
  return (
    <>
      {choices.length > 1 && (
        <select
          aria-label={"Filter delivery history for incident " + id}
          value={recipient}
          onChange={(e) => {
            select(e.target.value);
            move([]);
          }}
        >
          <option value="">All recipients</option>
          {choices.map((n) => (
            <option key={n} value={n}>
              {recipientLabel(n)}
            </option>
          ))}
        </select>
      )}
      {failed ? (
        <div role="alert">
          Couldn’t load attempts.{" "}
          <button type="button" onClick={() => reload(revision + 1)}>
            Try again
          </button>
        </div>
      ) : !page ? (
        <small role="status">Loading attempts…</small>
      ) : (
        <>
          {!page.items.length && (
            <small>
              No recorded attempts. History starts with the upgraded worker.
            </small>
          )}
          {page.items.map((a) => {
            const note = attemptNote(a);
            return (
              <div className="attempt-row" key={a.id}>
                <div className="delivery-title">
                  <strong>
                    {a.route === "additional"
                      ? "Recipient " + a.recipient
                      : routes[a.route]}{" "}
                    · Attempt {a.attempt}
                  </strong>
                  <span className="delivery-status" data-state={a.status}>
                    {a.route === "webhook" && a.status === "accepted"
                      ? "Receiver accepted"
                      : results[a.status]}
                  </span>
                </div>
                <small>
                  Started {timestamp(a.started_at)}
                  {a.finished_at &&
                    (a.status === "interrupted"
                      ? " · Interrupted "
                      : " · Finished ") + timestamp(a.finished_at)}
                </small>
                {note && <small>{note}</small>}
              </div>
            );
          })}
          {(cursor.length > 0 || page.next) && (
            <div className="delivery-tools">
              <button
                type="button"
                disabled={!cursor.length}
                onClick={() => move(cursor.slice(0, -1))}
              >
                Newer
              </button>
              <span>Page {cursor.length + 1}</span>
              <button
                type="button"
                disabled={!page.next}
                onClick={() => page.next && move([...cursor, page.next])}
              >
                Older
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

export function DeliveryHistory({
  id,
  expired,
}: {
  id: string;
  expired: () => void;
}) {
  const [open, expand] = useState(false);
  return (
    <details
      className="delivery-history"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>Delivery history</summary>
      {open && <HistoryPage key={id} id={id} expired={expired} />}
    </details>
  );
}
