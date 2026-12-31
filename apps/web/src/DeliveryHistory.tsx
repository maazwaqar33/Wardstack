import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChevronDown, History } from "lucide-react";
import {
  EventMatch,
  EventReference,
  type Related,
  type TimelineEvent,
} from "./EventTimeline";
import { sampleDeliveryEvent, sampleDeliveryLinks } from "./sampleAttempts";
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
function resultLabel(route: Attempt["route"], status: Attempt["status"]) {
  return route === "webhook" && status === "accepted"
    ? "Receiver accepted"
    : results[status];
}
export type Attempt = {
  id: string;
  event_id?: string;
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

type Match = Related["matches"][number];

// The timeline also supports reverse links and unrelated rules. A delivery
// can have one incident rule and up to four other finished attempts.
function deliveryMatches(anchor: TimelineEvent, links: Related) {
  const incident = anchor.evidence.incident;
  const seen = new Set([anchor.id]);
  const evidence: Match[] = [];
  const attempts: { match: Match; title: string }[] = [];
  for (const match of links.matches) {
    const { event, rule, confidence } = match;
    const d = event.evidence;
    if (
      !incident ||
      incident !== match.incident ||
      (d.incident !== undefined && d.incident !== incident) ||
      seen.has(event.id) ||
      event.workspace !== anchor.workspace ||
      event.location !== anchor.location ||
      (anchor.id.startsWith("ws1:") &&
        (!/^[1-9]\d{0,19}$/.test(d.key) ||
          event.id !==
            ["ws1", anchor.workspace, anchor.location, event.type, d.key].join(
              ":",
            )))
    )
      return;
    seen.add(event.id);
    if (rule === "same_incident") {
      if (
        confidence !== "high" ||
        event.type !== "notification.finished" ||
        d.collection !== "notification_attempts" ||
        d.incident !== incident ||
        !d.route ||
        !Object.hasOwn(routes, d.route) ||
        !d.attempt ||
        !Number.isInteger(d.attempt) ||
        d.attempt < 1 ||
        !Object.hasOwn(results, event.action) ||
        event.action === "sending" ||
        attempts.length >= 4
      )
        return;
      const route = d.route as Attempt["route"];
      const result = resultLabel(route, event.action as Attempt["status"]);
      attempts.push({
        match,
        title: routes[route] + " · Attempt " + d.attempt + " · " + result,
      });
      continue;
    }
    if (evidence.length >= 4 || (evidence.length && evidence[0].rule !== rule))
      return;
    switch (rule) {
      case "gap_case":
        if (
          event.type !== "gap.opened" ||
          confidence !== "high" ||
          d.collection !== "signal_gaps" ||
          d.rule_version !== 1 ||
          !event.source
        )
          return;
        break;
      case "backlog_case":
        if (
          event.type !== "heartbeat" ||
          confidence !== "medium" ||
          d.collection !== "heartbeats" ||
          !event.source ||
          !event.observed_at ||
          typeof d.pending !== "number" ||
          d.pending < 60
        )
          return;
        break;
      case "denial_case":
        if (
          event.type !== "access.audit" ||
          confidence !== "medium" ||
          d.collection !== "access_audit" ||
          !["access.denied", "enrollment.denied"].includes(event.action)
        )
          return;
        break;
      default:
        return;
    }
    evidence.push(match);
  }
  return { evidence, attempts };
}

function relatedDelivery(anchor: TimelineEvent, links?: Related) {
  const grouped = links && deliveryMatches(anchor, links);
  if (!grouped)
    return (
      <small role="status">
        Related evidence unavailable for this incident.
      </small>
    );
  const { evidence, attempts } = grouped;
  return (
    <div
      className="event-connections"
      role="group"
      aria-label="Related evidence"
    >
      <strong>Incident evidence</strong>
      {evidence.length ? (
        <>
          <small>Confidence describes the link to the incident.</small>
          {evidence.map((match) => (
            <EventMatch
              key={match.event.id}
              match={match}
              title={
                match.rule === "backlog_case"
                  ? "Queue backlog · " +
                    match.event.evidence.pending +
                    " queued"
                  : undefined
              }
            />
          ))}
        </>
      ) : (
        <small>No supporting event found in retained records.</small>
      )}
      {attempts.length > 0 && (
        <>
          <strong>Other delivery attempts</strong>
          <small>High confidence · Same incident across all routes</small>
          {attempts.map(({ match, title }) => (
            <EventMatch
              key={match.event.id}
              match={match}
              compact
              title={title}
            />
          ))}
        </>
      )}
      {links?.limited && (
        <small>
          Showing up to four recent matches per rule. More records exist.
        </small>
      )}
    </div>
  );
}

function AttemptRecord({
  incident,
  attempt: a,
  source,
}: {
  incident: string;
  attempt: Attempt;
  source: HistorySource;
}) {
  const note = attemptNote(a);
  const label = (
    <span className="attempt-info">
      <span className="delivery-title">
        <strong>
          {a.route === "additional"
            ? "Recipient " + a.recipient
            : routes[a.route]}{" "}
          · Attempt {a.attempt}
        </strong>
        <span className="delivery-status" data-state={a.status}>
          {resultLabel(a.route, a.status)}
        </span>
      </span>
      <small>
        Started {timestamp(a.started_at)}
        {a.finished_at &&
          (a.status === "interrupted" ? " · Interrupted " : " · Finished ") +
            timestamp(a.finished_at)}
      </small>
      {note && <small>{note}</small>}
    </span>
  );
  if (!a.finished_at || a.status === "sending") {
    return (
      <>
        {label}
        <small>No finish recorded.</small>
      </>
    );
  }
  const summary = (
    <>
      {label}
      <span className="sr-only">Event record</span>
      <ChevronDown size={16} aria-hidden="true" />
    </>
  );
  const sample = source.sample;
  if (sample) {
    const event = sampleDeliveryEvent(incident, a);
    return event ? (
      <EventReference
        sample={event}
        renderRelated={(anchor) =>
          relatedDelivery(anchor, sampleDeliveryLinks(incident, anchor, sample))
        }
      >
        {summary}
      </EventReference>
    ) : (
      label
    );
  }
  const ref = a.event_id;
  if (
    typeof ref !== "string" ||
    !/^ws1:[1-9]\d{0,19}:[1-9]\d{0,19}:notification\.finished:[1-9]\d{0,19}$/.test(
      ref,
    ) ||
    !ref.endsWith(":" + a.id)
  ) {
    return (
      <>
        {label}
        <small>Event record unavailable.</small>
      </>
    );
  }
  // Manual requeues can repeat attempt numbers, so match the immutable
  // history row as well as the visible incident and route.
  const matches = (event: TimelineEvent) =>
    event.type === "notification.finished" &&
    ref ===
      ["ws1", event.workspace, event.location, event.type, a.id].join(":") &&
    event.recorded_at === a.finished_at &&
    event.action === a.status &&
    event.evidence.collection === "notification_attempts" &&
    event.evidence.key === a.id &&
    event.evidence.incident === incident &&
    event.evidence.route === a.route &&
    event.evidence.attempt === a.attempt;
  return (
    <EventReference
      id={ref}
      expired={source.expired}
      matches={matches}
      renderRelated={relatedDelivery}
    >
      {summary}
    </EventReference>
  );
}

function HistoryPage({
  id,
  initial,
  ...source
}: HistorySource & { id: string; initial: string }) {
  const { expired, sample } = source;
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
          {page.items.map((a) => (
            <div className="attempt-row" key={a.id}>
              <AttemptRecord incident={id} attempt={a} source={source} />
            </div>
          ))}
          {(cursor.length > 0 || page.next) && (
            <div className="delivery-tools">
              <button
                type="button"
                disabled={!cursor.length}
                onClick={() => {
                  setPage(undefined);
                  move(cursor.slice(0, -1));
                }}
              >
                Newer
              </button>
              <span>Page {cursor.length + 1}</span>
              <button
                type="button"
                disabled={!page.next}
                onClick={() => {
                  if (!page.next) return;
                  setPage(undefined);
                  move([...cursor, page.next]);
                }}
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
      // A status refresh can remove the failed route while history is open.
      (origin.current.isConnected ? origin.current : summary.current)?.focus();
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
            const record =
              e.target instanceof Element &&
              e.target.closest<HTMLDetailsElement>(
                "details.event-match[open], details.linked-event[open]",
              );
            if (record) {
              record.open = false;
              record.querySelector("summary")?.focus();
              return;
            }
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
