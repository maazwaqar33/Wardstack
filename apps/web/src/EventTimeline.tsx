import { useEffect, useRef, useState } from "react";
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
type Page = { events: TimelineEvent[]; next?: string };
const stamp = (value: string) => value.replace("T", " ").replace("Z", " UTC");
const caption = (value: string) =>
  value[0].toUpperCase() + value.slice(1).replace(/[._]/g, " ");

function useEvents(query: string | null, expired?: () => void, refresh = 0) {
  const [page, setPage] = useState<Page>();
  const [error, fail] = useState("");
  const onExpiry = useRef(expired);
  useEffect(() => {
    onExpiry.current = expired;
  }, [expired]);
  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    setPage(undefined);
    fail("");
    async function load() {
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
          fail("Check the source, event ID or time range and refresh.");
          return;
        }
        if (!res.ok) throw Error();
        const data: Page = await res.json();
        if (
          !Array.isArray(data.events) ||
          !data.events.every(
            (e) =>
              e.version === 1 &&
              Object.hasOwn(kinds, e.type) &&
              Object.hasOwn(outcomes, e.outcome) &&
              e.id &&
              e.action &&
              e.evidence?.key &&
              e.recorded_at,
          )
        )
          throw Error();
        if (!signal.aborted) setPage(data);
      } catch {
        if (!signal.aborted) fail("Couldn’t load events. Try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [query, refresh]);
  return { page, error };
}

function Evidence({ event: e }: { event: TimelineEvent }) {
  const [copy, setCopy] = useState("");
  const d = e.evidence;
  return (
    <div className="event-evidence">
      <dl>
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

function LinkedEvent({ id, expired }: { id: string; expired: () => void }) {
  const { page, error } = useEvents(
    new URLSearchParams({ id }).toString(),
    expired,
  );
  if (error) return <small role="alert">{error}</small>;
  if (!page) return <small role="status">Loading event…</small>;
  const event = page.events[0];
  if (event?.id !== id) return <small>Evidence unavailable</small>;
  return <Evidence event={event} />;
}

export function EventReference({
  id,
  expired,
}: {
  id: string;
  expired: () => void;
}) {
  const [open, expand] = useState(false);
  return (
    <details
      className="linked-event"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>Event record</summary>
      {open && <LinkedEvent id={id} expired={expired} />}
    </details>
  );
}

function Entry({ event: e }: { event: TimelineEvent }) {
  const [name, Icon] = kinds[e.type];
  const time = stamp(e.recorded_at).slice(5, 19);
  return (
    <details className="event-entry">
      <summary>
        <Icon size={17} aria-hidden="true" />
        <span>
          <strong>{name}</strong>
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
      <Evidence event={e} />
    </details>
  );
}

type Options =
  | { sample: TimelineEvent[]; expired?: never }
  | { sample?: never; expired: () => void };
export function EventTimeline({ sample, expired }: Options) {
  const [kind, choose] = useState("");
  const [hours, duration] = useState(24);
  const [input, edit] = useState("");
  const [search, filter] = useState("");
  const [end, resetEnd] = useState(() => Date.now());
  const [pages, move] = useState<string[]>([]);
  const top = useRef<HTMLDivElement>(null);
  const exact = search.startsWith("ws1:");
  const params = exact
    ? new URLSearchParams({ id: search })
    : new URLSearchParams({
        limit: "20",
        from: new Date(end - hours * 3600000).toISOString(),
        to: new Date(end).toISOString(),
      });
  if (!exact && kind) params.set("type", kind);
  if (!exact && search) params.set("source", search);
  const cursor = pages.at(-1);
  const { page, error } = useEvents(
    sample
      ? null
      : cursor
        ? "cursor=" + encodeURIComponent(cursor)
        : params.toString(),
    expired,
    end,
  );
  const entries = sample
    ? sample.filter((e) =>
        exact
          ? e.id === search
          : (!kind || kind === e.type) && (!search || e.source === search),
      )
    : page?.events;
  function reset() {
    move([]);
    resetEnd(Date.now());
  }
  function clear() {
    edit("");
    filter("");
    choose("");
    duration(24);
    reset();
  }
  function go(next: string[]) {
    move(next);
    top.current?.focus();
  }
  return (
    <div className="event-feed" ref={top} tabIndex={-1}>
      <div className="event-controls">
        <select
          aria-label="Event type"
          disabled={exact}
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
            disabled={exact}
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
        <form
          onSubmit={(e) => {
            e.preventDefault();
            filter(input.trim());
            reset();
          }}
        >
          <input
            type="search"
            aria-keyshortcuts={sample ? "Control+/ Meta+/" : undefined}
            maxLength={110}
            pattern="\s*(?:[1-9][0-9]{0,19}|ws1:[0-9]+:[0-9]+:[a-z.]+:[0-9]+)\s*"
            title="Enter a positive source number or a copied event ID"
            placeholder="Source or event ID"
            aria-label="Source number or event ID"
            value={input}
            onChange={(e) => {
              edit(e.target.value);
              if (!e.target.value) {
                filter("");
                reset();
              }
            }}
          />
          <button type="submit" aria-label="Find events">
            <Search size={17} />
          </button>
        </form>
        {!sample && (
          <button
            type="button"
            title="Refresh events"
            aria-label="Refresh events"
            onClick={reset}
          >
            <RefreshCw size={16} />
          </button>
        )}
      </div>
      <div className="event-info">
        <span aria-live="polite">
          {sample ? "Sample records" : "Event timeline"} · UTC
          {search ? " · " + search : ""}
        </span>
        {(search || kind || hours !== 24) && (
          <button type="button" onClick={clear}>
            Clear filters
          </button>
        )}
      </div>
      {error ? (
        <div role="alert">{error}</div>
      ) : !entries ? (
        <div role="status">Loading events…</div>
      ) : entries.length === 0 ? (
        <div role="status">No events match these filters.</div>
      ) : (
        entries.map((e) => <Entry key={e.id} event={e} />)
      )}
      {!sample && (pages.length > 0 || page?.next) && (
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
