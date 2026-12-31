import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { History } from "lucide-react";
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
export type Attempt = {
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

type HistorySource =
  | { expired: () => void; sample?: never }
  | { sample: Attempt[]; expired?: never };

function HistoryPage({
  id,
  expired,
  sample,
  initial,
}: HistorySource & { id: string; initial: string }) {
  const [cursor, move] = useState<string[]>([]);
  const [recipient, select] = useState(initial);
  const [choices, setChoices] = useState<number[]>([]);
  const [page, setPage] = useState<Page>();
  const [failed, fail] = useState(false);
  const [revision, reload] = useState(0);
  const ownerExpired = useRef(expired);
  useEffect(() => {
    ownerExpired.current = expired;
  }, [expired]);
  useEffect(() => {
    if (sample) {
      const recipients = [...new Set(sample.map((a) => a.recipient))].sort(
        (a, b) => a - b,
      );
      setChoices(recipients);
      setPage({
        recipients,
        items: sample.filter(
          (a) => !recipient || a.recipient === Number(recipient),
        ),
      });
      return;
    }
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
          ownerExpired.current?.();
          return;
        }
        if (!res.ok) throw Error();
        const data: Page = await res.json();
        if (
          !Array.isArray(data.items) ||
          !Array.isArray(data.recipients) ||
          data.items.length > 20 ||
          data.recipients.some(
            (n) => !Number.isInteger(n) || n < 1 || n > 10,
          ) ||
          data.items.some(
            (a) =>
              !data.recipients.includes(a.recipient) ||
              (recipient && a.recipient !== Number(recipient)),
          )
        )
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
  }, [cursor, id, revision, recipient, sample]);
  const options =
    initial && !choices.includes(Number(initial))
      ? [...choices, Number(initial)]
      : choices;
  return (
    <>
      {(options.length > 1 || initial !== "") && (
        <select
          aria-label={"Filter delivery history for incident " + id}
          value={recipient}
          onChange={(e) => {
            setPage(undefined);
            fail(false);
            select(e.target.value);
            move([]);
          }}
        >
          <option value="">All recipients</option>
          {options.map((n) => (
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
            <small role="status">
              {recipient
                ? "No retained attempts for this route."
                : "No recorded attempts. History starts with the upgraded worker."}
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

const RouteContext = createContext<{
  incident: string;
  panel: string;
  show: (recipient: number, origin: HTMLButtonElement) => void;
} | null>(null);

export function RouteHistoryLink({
  recipient,
  children,
}: {
  recipient: number;
  children: ReactNode;
}) {
  const history = useContext(RouteContext);
  if (!history) return <>{children}</>;
  return (
    <button
      type="button"
      className="route-history-link"
      aria-controls={history.panel}
      aria-label={`Delivery failed. View history for ${recipientLabel(recipient)}, incident ${history.incident}`}
      onClick={(e) => history.show(recipient, e.currentTarget)}
    >
      {children}
      <History size={15} aria-hidden="true" />
    </button>
  );
}

export function DeliveryHistory({
  id,
  children,
  ...source
}: HistorySource & { id: string; children?: ReactNode }) {
  const panel = useId();
  const summary = useRef<HTMLElement>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const [request, setRequest] = useState<{
    initial: string;
    sequence: number;
  } | null>(null);
  function show(recipient: number, button: HTMLButtonElement) {
    origin.current = button;
    setRequest((old) => ({
      initial: String(recipient),
      sequence: (old?.sequence ?? 0) + 1,
    }));
  }
  useEffect(() => {
    if (request?.initial) {
      summary.current?.focus({ preventScroll: true });
      summary.current?.scrollIntoView({ block: "center" });
    } else if (!request && origin.current) {
      origin.current.focus();
      origin.current = null;
    }
  }, [request]);
  return (
    <>
      <RouteContext.Provider value={{ incident: id, panel, show }}>
        {children}
      </RouteContext.Provider>
      <details
        id={panel}
        className="delivery-history"
        open={request !== null}
        onToggle={(e) => {
          const opened = e.currentTarget.open;
          setRequest((old) =>
            opened ? (old ?? { initial: "", sequence: 0 }) : null,
          );
        }}
        onKeyDown={(e) => {
          if (
            e.key === "Escape" &&
            request &&
            !(e.target instanceof HTMLSelectElement)
          ) {
            e.preventDefault();
            e.stopPropagation();
            setRequest(null);
            if (!origin.current) summary.current?.focus();
          }
        }}
      >
        <summary ref={summary}>Delivery history</summary>
        {request && (
          <HistoryPage
            key={id + "-" + request.sequence}
            id={id}
            initial={request.initial}
            {...source}
          />
        )}
      </details>
    </>
  );
}
