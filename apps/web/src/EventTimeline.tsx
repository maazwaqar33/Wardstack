import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  Bell,
  ChevronDown,
  Copy,
  Check,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
  RadioTower,
} from "lucide-react";
import "./eventTimeline.css";

const kinds = {
  heartbeat: ["Heartbeat", Activity],
  "gap.opened": ["Reporting gap", RadioTower],
  "gap.closed": ["Gap closed", RadioTower],
  "access.audit": ["Access activity", ShieldCheck],
  "accounts.snapshot": ["Account snapshot", UserRound],
  "notification.finished": ["Delivery attempt", Bell],
} as const;
const outcomes = {
  success: "Success",
  attention: "Needs attention",
  failure: "Failed",
  recorded: "Recorded",
  pending: "Pending",
  unknown: "Unknown",
};
const risks = {
  high: "High",
  medium: "Medium",
  low: "Low",
  unknown: "Unknown",
};
export type TimelineEvent = {
  version: 1;
  id: string;
  workspace: string;
  location: string;
  source?: string;
  type: keyof typeof kinds;
  recorded_at: string;
  observed_at?: string;
  outcome: keyof typeof outcomes;
  risk: keyof typeof risks;
  action: string;
  evidence: {
    collection: string;
    key: string;
    pending?: number;
    rule_version?: number;
    last_seen?: string;
    incomplete?: boolean;
    incident?: string;
    route?: string;
    attempt?: number;
  };
};
const reasons = {
  same_gap: "The opening and closure share a gap ID and source.",
  same_incident: "Both delivery attempts refer to the same incident.",
  gap_case:
    "The source and opening time match the reporting gap for this incident.",
  backlog_case:
    "A fresh heartbeat with at least 60 queued items falls within this source’s incident window.",
  denial_case:
    "This denial occurred inside the incident’s five-minute grouping window.",
  nearby_gaps:
    "Gaps on different sources were detected within 60 seconds under the same rule version. A shared cause is unconfirmed.",
  reporting_resumed:
    "A fresh heartbeat from this source arrived within 10 seconds before reporting resumed.",
  account_capture:
    "The same source logged a capture within 30 seconds of the snapshot.",
};
export type Related = {
  version: 1;
  limited: boolean;
  matches: {
    rule: keyof typeof reasons;
    confidence: "high" | "medium" | "low";
    incident?: string;
    event: TimelineEvent;
  }[];
};
type Page = { events: TimelineEvent[]; next?: string; related?: Related };
function isEvent(e: TimelineEvent) {
  return (
    e.version === 1 &&
    Object.hasOwn(kinds, e.type) &&
    Object.hasOwn(outcomes, e.outcome) &&
    Object.hasOwn(risks, e.risk) &&
    e.id &&
    e.action &&
    e.evidence?.key &&
    e.recorded_at
  );
}
function validLinks(data: Page) {
  const anchor = data.events[0];
  const links = data.related;
  return (
    anchor &&
    links?.version === 1 &&
    typeof links.limited === "boolean" &&
    Array.isArray(links.matches) &&
    links.matches.every(
      ({ event, confidence, rule }) =>
        isEvent(event) &&
        event.workspace === anchor.workspace &&
        event.location === anchor.location &&
        event.id !== anchor.id &&
        Object.hasOwn(reasons, rule) &&
        ["high", "medium", "low"].includes(confidence),
    )
  );
}
const stamp = (value: string) => value.replace("T", " ").replace("Z", " UTC");
const caption = (value: string) =>
  value[0].toUpperCase() + value.slice(1).replace(/[._]/g, " ");

function useEvents(query: string | null, expired?: () => void, refresh = 0) {
  const [result, finish] = useState<{
    query: string;
    refresh: number;
    page?: Page;
    error?: string;
  }>();
  const onExpiry = useRef(expired);
  useEffect(() => {
    onExpiry.current = expired;
  }, [expired]);
  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    const fail = (error: string) => finish({ query, refresh, error });
    async function load(query: string) {
      try {
        const res = await fetch("/v1/events/normalized?" + query, {
          cache: "no-store",
          signal,
        });
        if (signal.aborted) return;
        if (res.status === 403) {
          onExpiry.current?.();
          return;
        }
        if (res.status === 404) {
          fail("This evidence is no longer available.");
          return;
        }
        if (res.status === 400) {
          fail("Check the filters or event ID, then refresh.");
          return;
        }
        if (res.status === 429) {
          fail("Too many requests. Wait a minute and refresh.");
          return;
        }
        if (!res.ok) throw Error();
        const data: Page = await res.json();
        const requestedID = new URLSearchParams(query).get("id");
        if (
          !Array.isArray(data.events) ||
          !data.events.every(isEvent) ||
          (requestedID !== null &&
            (data.events.length !== 1 || data.events[0]?.id !== requestedID)) ||
          (data.related !== undefined && !validLinks(data))
        )
          throw Error();
        if (!signal.aborted) finish({ query, refresh, page: data });
      } catch {
        if (!signal.aborted) fail("Couldn’t load events. Try again.");
      }
    }
    void load(query);
    return () => controller.abort();
  }, [query, refresh]);
  if (!result || result.query !== query || result.refresh !== refresh)
    return { page: undefined, error: undefined };
  return { page: result.page, error: result.error };
}

function riskNote(e: TimelineEvent) {
  if (e.type === "heartbeat")
    return e.risk === "unknown"
      ? "Queue reading missing or outside the freshness window"
      : e.evidence.pending + " queued at receipt";
  if (e.risk === "unknown") return "No rating for this activity";
  if (e.type === "gap.opened") return "Source stopped reporting";
  if (e.type === "notification.finished")
    return "Delivery " + caption(e.action).toLowerCase();
  if (e.type === "accounts.snapshot" && e.evidence.incomplete)
    return "Partial account coverage";
  if (e.type === "access.audit" && e.outcome === "failure")
    return "Access or enrollment denied";
  if (e.outcome === "attention") return "Follow-up required";
  return caption(e.action);
}

function Evidence({ event: e }: { event: TimelineEvent }) {
  const [copy, setCopy] = useState("");
  const d = e.evidence;
  return (
    <div className="event-evidence">
      <dl>
        <dt>Event</dt>
        <dd>{kinds[e.type][0]}</dd>
        <dt>Workspace</dt>
        <dd>
          {e.workspace} · Location {e.location}
        </dd>
        <dt>Origin</dt>
        <dd>{e.source ? "Source " + e.source : "Location service"}</dd>
        <dt>Activity</dt>
        <dd>
          {caption(e.action)} · {outcomes[e.outcome]}
        </dd>
        <dt>Review risk</dt>
        <dd>
          {risks[e.risk]} · {riskNote(e)}
        </dd>
        <dt>Recorded</dt>
        <dd>{stamp(e.recorded_at)}</dd>
        {e.observed_at && (
          <>
            <dt>Observed</dt>
            <dd>{stamp(e.observed_at)}</dd>
          </>
        )}
        {d.last_seen && (
          <>
            <dt>Last seen</dt>
            <dd>{stamp(d.last_seen)}</dd>
          </>
        )}
        {d.rule_version !== undefined && (
          <>
            <dt>Rule</dt>
            <dd>Version {d.rule_version}</dd>
          </>
        )}
        {d.pending !== undefined && (
          <>
            <dt>Pending</dt>
            <dd>{d.pending} queued</dd>
          </>
        )}
        {d.incomplete !== undefined && (
          <>
            <dt>Coverage</dt>
            <dd>{d.incomplete ? "Partial" : "Complete"}</dd>
          </>
        )}
        {d.incident && (
          <>
            <dt>Incident</dt>
            <dd>
              #{d.incident} · {d.route} · Attempt {d.attempt}
            </dd>
          </>
        )}
        <dt>Evidence</dt>
        <dd>
          {d.collection} · {e.type === "heartbeat" ? "revision" : "ID"} {d.key}
        </dd>
        <dt>Event ID</dt>
        <dd>{e.id}</dd>
      </dl>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(e.id);
            setCopy("Copied");
          } catch {
            setCopy("Select the ID above to copy");
          }
        }}
      >
        {copy === "Copied" ? <Check size={15} /> : <Copy size={15} />}
        <span aria-live="polite">{copy || "Copy event ID"}</span>
      </button>
    </div>
  );
}

export function EventMatch({
  match: { rule, event, confidence, incident },
  title,
  compact = false,
}: {
  match: Related["matches"][number];
  title?: string;
  compact?: boolean;
}) {
  return (
    <details className="event-match">
      <summary>
        <span className="match-heading">
          <strong>
            {title ?? kinds[event.type][0] + " · " + caption(event.action)}
          </strong>
          {!compact && (
            <span className="match-confidence" data-level={confidence}>
              {caption(confidence)} confidence
            </span>
          )}
          <ChevronDown size={15} aria-hidden="true" />
        </span>
        <small>
          {!compact && (
            <>
              {event.source ? "Source " + event.source : "Location"}
              {incident && " · Incident #" + incident} ·{" "}
            </>
          )}
          {stamp(event.recorded_at)}
        </small>
        {!compact && <span>{reasons[rule]}</span>}
      </summary>
      <Evidence event={event} />
    </details>
  );
}

function Connections({ links }: { links: Related }) {
  if (!links.matches.length)
    return (
      <div className="event-none">
        No related events found in retained evidence.
      </div>
    );
  return (
    <section className="event-connections" aria-label="Related events">
      <strong>
        Related events · {links.matches.length}
        {links.limited && "+"}
      </strong>
      <small>
        Confidence describes the link. Related records may fall outside your
        filters.
      </small>
      {links.matches.map((match) => (
        <EventMatch key={match.event.id} match={match} />
      ))}
      {links.limited && (
        <small>Showing up to four recent matches per rule.</small>
      )}
    </section>
  );
}

type RenderRelated = (event: TimelineEvent, links?: Related) => ReactNode;

function LinkedEvent({
  id,
  expired,
  fallback,
  matches,
  renderRelated,
}: {
  id: string;
  expired: () => void;
  fallback?: TimelineEvent;
  matches?: (event: TimelineEvent) => boolean;
  renderRelated?: RenderRelated;
}) {
  const [refresh, retry] = useState(0);
  // Fetch the selected event and any requested links in one read snapshot.
  const query = new URLSearchParams({ id });
  if (!matches || renderRelated) query.set("related", "1");
  const { page, error } = useEvents(query.toString(), expired, refresh);
  const event = page?.events[0];
  if (page && (!event || event.id !== id || (matches && !matches(event))))
    return (
      <small role="alert">
        Evidence does not match this record. Refresh the view.
      </small>
    );
  return (
    <>
      {event ? (
        <Evidence event={event} />
      ) : (
        fallback && !error && <Evidence event={fallback} />
      )}
      {error ? (
        <div role="alert">
          {error}{" "}
          <button type="button" onClick={() => retry(refresh + 1)}>
            {matches ? "Retry lookup" : "Retry"}
          </button>
        </div>
      ) : !page ? (
        <small role="status">
          {matches ? "Loading event…" : "Loading related events…"}
        </small>
      ) : renderRelated && event ? (
        renderRelated(event, page.related)
      ) : matches ? null : page.related ? (
        <Connections links={page.related} />
      ) : (
        <small>Related events unavailable.</small>
      )}
    </>
  );
}

type ReferenceProps = {
  children?: ReactNode;
  renderRelated?: RenderRelated;
} & (
  | { sample: TimelineEvent }
  | {
      id: string;
      expired: () => void;
      matches?: (event: TimelineEvent) => boolean;
      refreshKey?: string;
    }
);

export function EventReference(props: ReferenceProps) {
  const [open, expand] = useState(false);
  return (
    <details
      className="linked-event"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>{props.children ?? "Event record"}</summary>
      {open &&
        ("sample" in props ? (
          <>
            <Evidence event={props.sample} />
            {props.renderRelated?.(props.sample)}
          </>
        ) : (
          <LinkedEvent
            key={props.refreshKey ?? props.id}
            id={props.id}
            expired={props.expired}
            matches={props.matches}
            renderRelated={props.renderRelated}
          />
        ))}
    </details>
  );
}

function Entry({
  event: e,
  expired,
  links,
  exact = false,
}: {
  exact?: boolean;
  event: TimelineEvent;
  expired?: () => void;
  links?: Related;
}) {
  const [open, expand] = useState(exact);
  const [name, Icon] = kinds[e.type];
  const time = stamp(e.recorded_at).slice(5, 19);
  return (
    <details
      className="event-entry"
      open={exact}
      onToggle={(event) => expand(event.currentTarget.open)}
    >
      <summary>
        <Icon size={17} aria-hidden="true" />
        <span>
          <strong>{name}</strong>{" "}
          <span className="event-risk" data-risk={e.risk} title={riskNote(e)}>
            {risks[e.risk]} risk
          </span>
          <small>
            {caption(e.action)} · {e.source ? "Source " + e.source : "Location"}
          </small>
        </span>
        <time dateTime={e.recorded_at}>{time}</time>
        <span className="event-badge" data-outcome={e.outcome}>
          {outcomes[e.outcome]}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      {open &&
        (expired && !links ? (
          <LinkedEvent id={e.id} expired={expired} fallback={e} />
        ) : (
          <>
            <Evidence event={e} />
            {links && <Connections links={links} />}
          </>
        ))}
    </details>
  );
}

type Options =
  | {
      sample: { events: TimelineEvent[]; links: Record<string, Related> };
      expired?: never;
    }
  | { sample?: never; expired: () => void };
function matchesSummary(e: TimelineEvent, term: string) {
  const title = kinds[e.type][0] + " " + caption(e.action);
  return (
    e.type.includes(term) ||
    e.action.includes(term) ||
    title.toLowerCase().includes(term)
  );
}

export function EventTimeline({ sample, expired }: Options) {
  const [kind, choose] = useState("");
  const [risk, setRisk] = useState("");
  const [outcome, setOutcome] = useState("");
  const [hours, duration] = useState(24);
  const [input, edit] = useState("");
  const [source, setSource] = useState("");
  const [exact, lookup] = useState("");
  const [text, setText] = useState("");
  const [summary, search] = useState("");
  const [end, resetEnd] = useState(() => Date.now());
  const [pages, move] = useState<string[]>([]);
  const top = useRef<HTMLDivElement>(null);
  const sourceInput = useRef<HTMLInputElement>(null);
  const [retry, refresh] = useState(0);
  const term = text.trim().toLowerCase();
  const invalid = /[^ -~]/.test(text);
  const typing = summary !== term;
  useEffect(() => {
    if (!typing || invalid || exact) return;
    const timeout = window.setTimeout(() => {
      search(term);
      move([]);
      resetEnd(Date.now());
    }, 280);
    return () => window.clearTimeout(timeout);
  }, [term, typing, invalid, exact]);

  const params = new URLSearchParams({
    limit: "20",
    from: new Date(end - hours * 3600000).toISOString(),
    to: new Date(end).toISOString(),
  });
  for (const [key, value] of Object.entries({
    type: kind,
    source,
    risk,
    outcome,
    q: summary,
  })) {
    if (value) params.set(key, value);
  }
  const cursor = pages.at(-1);
  const query = exact
    ? new URLSearchParams({ id: exact, related: "1" }).toString()
    : cursor
      ? "cursor=" + encodeURIComponent(cursor)
      : params.toString();
  const paused = !exact && (invalid || typing);
  const { page, error } = useEvents(
    sample || paused ? null : query,
    expired,
    exact ? retry : end,
  );
  const entries = paused
    ? undefined
    : sample
      ? sample.events.filter((e) =>
          exact
            ? e.id === exact
            : (!kind || kind === e.type) &&
              (!source || e.source === source) &&
              (!outcome || e.outcome === outcome) &&
              (!risk || e.risk === risk) &&
              matchesSummary(e, summary),
        )
      : page?.events;
  function reset() {
    move([]);
    resetEnd(Date.now());
  }
  function clear() {
    edit("");
    setSource("");
    lookup("");
    choose("");
    setRisk("");
    setOutcome("");
    setText("");
    search("");
    duration(24);
    reset();
  }
  function back() {
    lookup("");
    edit(source);
    sourceInput.current?.focus();
  }
  function go(next: string[]) {
    move(next);
    top.current?.focus();
  }
  const filtered = !!(
    source ||
    kind ||
    hours !== 24 ||
    text ||
    risk ||
    outcome
  );
  return (
    <div className="event-feed" ref={top} tabIndex={-1}>
      <div className="event-controls">
        <div className="event-searches">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const value = input.trim();
              if (value.startsWith("ws1:")) {
                lookup(value);
                return;
              }
              lookup("");
              setSource(value);
              reset();
            }}
          >
            <input
              type="search"
              ref={sourceInput}
              maxLength={110}
              pattern="\s*(?:[1-9][0-9]{0,19}|ws1:[0-9]+:[0-9]+:[a-z.]+:[0-9]+)\s*"
              title="Enter a positive source number or paste an event ID"
              placeholder="Source or event ID"
              aria-label="Source number or event ID"
              aria-keyshortcuts={sample ? "Control+/ Meta+/" : undefined}
              value={input}
              onChange={(e) => {
                edit(e.target.value);
                if (!e.target.value) {
                  if (exact) back();
                  else {
                    setSource("");
                    reset();
                  }
                }
              }}
            />
            <button
              type="submit"
              aria-label="Find events"
              title="Find source or event"
            >
              <Search size={17} />
            </button>
          </form>
          {!exact && (
            <input
              className="event-text"
              type="search"
              maxLength={48}
              value={text}
              aria-label="Search event summaries"
              placeholder="Search event summaries"
              autoComplete="off"
              title="Search event types and actions, such as access denied"
              aria-invalid={invalid}
              onChange={(e) => setText(e.target.value)}
            />
          )}
          {!sample && !exact && (
            <button
              type="button"
              aria-label="Refresh events"
              title="Refresh events"
              onClick={reset}
            >
              <RefreshCw size={16} />
            </button>
          )}
          {exact && (
            <button type="button" onClick={back}>
              Back to results
            </button>
          )}
        </div>
        {!exact && (
          <div className="event-selects">
            <select
              aria-label="Event type"
              value={kind}
              onChange={(e) => {
                choose(e.target.value);
                reset();
              }}
            >
              <option value="">All event types</option>
              {Object.entries(kinds).map(([value, [label]]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {!sample && (
              <select
                aria-label="Time range"
                value={hours}
                onChange={(e) => {
                  duration(Number(e.target.value));
                  reset();
                }}
              >
                <option value="1">Last hour</option>
                <option value="24">Last 24 hours</option>
                <option value="168">Last 7 days</option>
              </select>
            )}
            <select
              aria-label="Event outcome"
              value={outcome}
              onChange={(e) => {
                setOutcome(e.target.value);
                reset();
              }}
            >
              <option value="">All outcomes</option>
              {Object.entries(outcomes).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="Review risk"
              title="Review risk for each event. Incident priorities stay unchanged."
              value={risk}
              onChange={(e) => {
                setRisk(e.target.value);
                reset();
              }}
            >
              <option value="">All risk levels</option>
              {Object.entries(risks).map(([value, label]) => (
                <option key={value} value={value}>
                  {label} risk
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className="event-info">
        <span aria-live="polite">
          {sample ? "Sample records" : "Event timeline"} · UTC
          {exact ? " · " + exact : source ? " · Source " + source : ""}
        </span>
        {!exact && filtered && (
          <button type="button" onClick={clear}>
            Clear filters
          </button>
        )}
      </div>
      {invalid && !exact ? (
        <div role="alert">Use up to 48 printable ASCII characters.</div>
      ) : error ? (
        <div role="alert">
          {error}
          {!sample && (
            <button
              type="button"
              onClick={exact ? () => refresh((n) => n + 1) : reset}
            >
              Refresh
            </button>
          )}
        </div>
      ) : !entries ? (
        <div
          className="event-loading"
          role="status"
          aria-label="Loading events"
        >
          <span />
          <span />
          <span />
        </div>
      ) : !entries.length ? (
        <div className="event-empty" role="status">
          {exact
            ? "This event is unavailable."
            : filtered
              ? "No events match these filters."
              : "No events in this time range."}
        </div>
      ) : (
        entries.map((e) => (
          <Entry
            key={(exact ? "exact-" : "") + e.id}
            event={e}
            expired={expired}
            exact={!!exact}
            links={sample?.links[e.id] ?? (exact ? page?.related : undefined)}
          />
        ))
      )}
      {!sample && !exact && !paused && (pages.length > 0 || page?.next) && (
        <div className="event-pages">
          <button
            type="button"
            disabled={!pages.length}
            onClick={() => go(pages.slice(0, -1))}
          >
            Newer
          </button>
          <span>Page {pages.length + 1}</span>
          <button
            type="button"
            disabled={!page?.next}
            onClick={() => page?.next && go([...pages, page.next])}
          >
            Older
          </button>
        </div>
      )}
    </div>
  );
}
