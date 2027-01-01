import { useEffect, useRef, useState } from "react";
import { Clock3, Flag, History, RefreshCw } from "lucide-react";
import {
  date,
  interval,
  matches,
  reasons,
  sampleUpdate,
  type Agent,
  type Change,
  type Choice,
  type Sample,
  type View,
} from "./reviewData";
import { GrantReview } from "./GrantReview";
import { IdentitySources } from "./IdentitySources";
import { RoleReview } from "./RoleReview";
import { PrivilegeReviews } from "./PrivilegeReviews";
import { DatabaseReview } from "./DatabaseReview";
import { CloudReview } from "./CloudReview";
import { AccountSnapshots, type Approval } from "./AccountSnapshots";
import type { Scope } from "./grants";
import "./reviews.css";

type Source =
  | {
      sample: Sample;
      change: (data: Sample) => void;
      emergency?: React.ReactNode;
    }
  | { expired: () => void; scope: Scope; approveAccounts: Approval };
const tabs: View[] = ["due", "flagged", "all"];
function status(a: Agent) {
  if (a.captured_at) return "Due";
  if (matches(a, "due")) return "Awaiting snapshot";
  return a.days ? "Scheduled" : "Unscheduled";
}
function evidence(at: string, last: string | null) {
  if (!last) return "No heartbeat recorded";
  const stale = Date.parse(at) - Date.parse(last) >= 120000;
  return (stale ? "Signal delayed" : "Signal current") + " · " + date(last);
}

function ReviewControl({
  agent: a,
  save,
  busy,
}: {
  agent: Agent;
  save: (c: Choice) => void;
  busy: boolean;
}) {
  const [reason, choose] = useState("");
  const [period, setPeriod] = useState(
    !a.days ? "7" : [-1, 1, 7].includes(a.days) ? String(a.days) : "custom",
  );
  const [custom, setCustom] = useState(String(a.days > 1 ? a.days : 14));
  const days = period === "custom" ? custom : period;
  if (a.captured_at)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reason)
            save({
              action: reason === "expected" ? "confirm" : "flag",
              reason,
            });
        }}
      >
        <select
          aria-label={"Decision for source " + a.id}
          required
          disabled={busy}
          value={reason}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="" disabled>
            Choose decision
          </option>
          <option value="expected">Confirm · Access expected</option>
          <optgroup label="Flag for follow-up">
            {Object.entries(reasons)
              .slice(1)
              .map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
          </optgroup>
        </select>
        <button className="review-save" disabled={!reason || busy}>
          {reason && reason !== "expected" ? "Flag" : "Record"}
        </button>
      </form>
    );
  if (matches(a, "due"))
    return (
      <div className="review-meta">Refresh after the next scheduler check.</div>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(
          days === "0"
            ? { action: "pause", reason: "paused" }
            : { action: "schedule", reason: String(Number(days)) },
        );
      }}
    >
      <select
        aria-label={"Schedule for source " + a.id}
        value={period}
        disabled={busy}
        onChange={(e) => setPeriod(e.target.value)}
      >
        <option value="1">Daily</option>
        <option value="7">Weekly</option>
        <option value="-1">Monthly</option>
        <option value="custom">Custom days</option>
        {!!a.days && <option value="0">Pause schedule</option>}
      </select>
      {period === "custom" && (
        <input
          type="number"
          aria-label="Days between reviews"
          required
          min={1}
          max={365}
          step={1}
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
        />
      )}
      <button
        className="review-save"
        disabled={busy || Number(days) === a.days}
      >
        {!a.days ? "Start review" : days === "0" ? "Pause" : "Save"}
      </button>
    </form>
  );
}

function Timeline({ items, more }: { items: Change[]; more: boolean }) {
  return (
    <div className="review-timeline">
      {!items.length && <div>No recorded decisions or schedule changes.</div>}
      {items.map((item) => (
        <div key={item.version}>
          <strong>
            {item.action === "schedule"
              ? "Schedule set · " + interval(item.days)
              : item.action === "recheck"
                ? "Follow-up started"
                : item.action === "pause"
                  ? "Schedule paused"
                  : (item.action === "flag" ? "Flagged" : "Confirmed") +
                    " · " +
                    reasons[item.reason]}
          </strong>
          <div>Owner · {date(item.changed_at)}</div>
          {item.captured_at && (
            <>
              <div>
                Due {date(item.due_at)} · {interval(item.days)}
              </div>
              <div>Snapshot {date(item.captured_at)}</div>
              <div>{evidence(item.captured_at, item.signal_at)}</div>
            </>
          )}
        </div>
      ))}
      {more && <div>Showing the latest 20 entries.</div>}
    </div>
  );
}

type Page = { items: Agent[]; next: string };
type Ledger = { items: Change[]; more: boolean };

export function AccessReviews(props: Source) {
  const sample = "sample" in props ? props.sample : null;
  const [view, setView] = useState<View>("due");
  const [source, search] = useState("");
  const [cursor, page] = useState<string[]>([]);
  const [result, setResult] = useState<Page | null>(null);
  const [selected, select] = useState("");
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [error, fail] = useState("");
  const [message, announce] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [saving, busy] = useState(false);
  const [revision, reload] = useState({ typed: false });
  const note = useRef<HTMLDivElement>(null);
  const allAgents = useRef<HTMLButtonElement>(null);
  const sending = useRef(false);
  const request = useRef<AbortController | null>(null);
  const after = cursor.at(-1);
  function reset(typed = false) {
    fail("");
    setLedger(null);
    select("");
    setResult(null);
    announce("");
    setFollowUp("");
    reload({ typed });
  }
  function switchView(next: View, id = "") {
    setView(next);
    search(id);
    page([]);
    reset();
    if (id) allAgents.current?.focus();
  }
  function history(id: string) {
    reload({ typed: false });
    fail("");
    setLedger(null);
    select(selected === id ? "" : id);
  }

  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    const { signal } = controller;
    const params: Record<string, string> = selected
      ? { history: selected }
      : source
        ? { source }
        : { view, ...(after ? { after } : {}) };
    const query = new URLSearchParams(params);
    async function load() {
      try {
        const response = await fetch("/v1/reviews?" + query, {
          signal,
          cache: "no-store",
        });
        if (signal.aborted) return;
        if (response.status === 403) {
          if ("expired" in props) props.expired();
          return;
        }
        if (!response.ok) throw Error();
        const data = await response.json();
        if (signal.aborted) return;
        if (selected) setLedger(data);
        else setResult(data);
      } catch {
        if (!signal.aborted)
          fail("Couldn’t load access reviews. Refresh to try again.");
      }
    }
    // Only delay typed lookups. History, refresh and post-save reads are immediate.
    let timer: number | undefined;
    if (revision.typed) timer = window.setTimeout(load, 250);
    else void load();
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [sample, selected, source, view, after, revision]);
  useEffect(() => () => request.current?.abort(), []);
  async function save(agent: Agent, choice: Choice) {
    if (sending.current) return;
    sending.current = true;
    busy(true);
    fail("");
    announce("");
    setFollowUp("");
    const controller = new AbortController();
    request.current = controller;
    try {
      if ("sample" in props) {
        props.change(sampleUpdate(props.sample, agent, choice));
      } else {
        const res = await fetch("/v1/reviews", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Wardstack": "1" },
          body: JSON.stringify({
            id: agent.id,
            version: agent.version,
            ...choice,
          }),
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (res.status === 403) {
          props.expired();
          return;
        }
        if (!res.ok) {
          fail(
            res.status === 409 || res.status === 404
              ? "This review changed. Refresh before deciding."
              : "Couldn’t verify the update. Refresh and check history.",
          );
          return;
        }
      }
      reset();
      const summary = {
        confirm: "Access confirmed",
        flag: "Flagged for follow-up",
        pause: "Schedule paused",
        recheck: "Follow-up started",
        schedule: agent.days ? "Schedule updated" : "First review due now",
      };
      announce(summary[choice.action] + " · Source " + agent.id);
      if (choice.action === "flag" && view === "due") setFollowUp(agent.id);
    } catch {
      if (!controller.signal.aborted)
        fail("Couldn’t verify the update. Refresh and check history.");
    } finally {
      sending.current = false;
      busy(false);
      if (!controller.signal.aborted)
        requestAnimationFrame(() => note.current?.focus());
    }
  }
  const items = sample
    ? sample.agents.filter(
        (a) => matches(a, view) && (!source || source === a.id),
      )
    : result?.items;
  const entries = sample
    ? { items: sample.history[selected] ?? [], more: false }
    : ledger;
  return (
    <div className="access-reviews">
      {"sample" in props && props.emergency}
      <AccountSnapshots owner={"scope" in props ? props : undefined} />
      <GrantReview scope={"scope" in props ? props.scope : undefined} />
      <IdentitySources
        key={
          "scope" in props
            ? props.scope.workspace + "/" + props.scope.location
            : "sample"
        }
        scope={"scope" in props ? props.scope : undefined}
      />
      <RoleReview
        key={
          "scope" in props
            ? "roles/" + props.scope.workspace + "/" + props.scope.location
            : "sample-roles"
        }
        scope={"scope" in props ? props.scope : undefined}
      />
      <PrivilegeReviews
        key={
          "scope" in props
            ? "privileges/" + props.scope.workspace + "/" + props.scope.location
            : "sample-privileges"
        }
        scope={"scope" in props ? props.scope : undefined}
        expired={"expired" in props ? props.expired : undefined}
      />
      <DatabaseReview
        key={
          "scope" in props
            ? "database/" + props.scope.workspace + "/" + props.scope.location
            : "sample-database"
        }
        scope={"scope" in props ? props.scope : undefined}
      />
      <CloudReview
        key={
          "scope" in props
            ? "cloud/" + props.scope.workspace + "/" + props.scope.location
            : "sample-cloud"
        }
        scope={"scope" in props ? props.scope : undefined}
      />
      <h2 className="agent-schedule-title">Agent permissions</h2>
      <div className="review-meta">
        {sample && "Sample data · "}Review each agent’s permission to submit
        signals. Decisions record your assessment and leave access unchanged.
      </div>
      <div className="review-tabs" role="group" aria-label="Review list">
        {tabs.map((v) => (
          <button
            key={v}
            ref={v === "all" ? allAgents : undefined}
            disabled={saving}
            aria-pressed={view === v}
            onClick={() => switchView(v)}
          >
            {v === "due" ? "Due" : v === "all" ? "All agents" : "Flagged"}
          </button>
        ))}
        {!sample && (
          <button
            disabled={saving}
            aria-label="Refresh reviews"
            title="Refresh reviews"
            onClick={() => reset()}
          >
            <RefreshCw size={16} />
          </button>
        )}
      </div>
      {view === "all" && (
        <input
          className="review-search"
          value={source}
          aria-label="Find source by ID"
          placeholder="Find source by ID"
          maxLength={20}
          inputMode="numeric"
          disabled={saving}
          onChange={(e) => {
            if (!/^([1-9][0-9]*)?$/.test(e.target.value)) return;
            page([]);
            search(e.target.value);
            reset(true);
          }}
        />
      )}
      <div className="review-feedback" ref={note} tabIndex={-1}>
        {error && <div role="alert">{error}</div>}
        {message && <div role="status">{message}</div>}
        {followUp && (
          <button onClick={() => switchView("all", followUp)}>
            View flagged source
          </button>
        )}
      </div>
      {!items && !error && (
        <div role="status" aria-label="Loading reviews" className="skeleton" />
      )}
      {items?.length === 0 && (
        <div className="review-empty">
          {source
            ? "No active agent with this ID."
            : view === "due"
              ? "No reviews due on this page."
              : view === "flagged"
                ? "No agents flagged."
                : "No active agents."}
          {view !== "all" && (
            <button onClick={() => switchView("all")}>View all agents</button>
          )}
        </div>
      )}
      {items?.map((a) => (
        <div className="review-agent" key={a.id + "-" + a.version}>
          <div className="review-title">
            <strong>{a.name ?? "Source " + a.id}</strong>
            <span data-due={!!a.captured_at}>{status(a)}</span>
          </div>
          <div className="review-meta">
            {a.name && "Source " + a.id + " · "}
            {interval(a.days)}
            {a.due_at && " · Due " + date(a.due_at)}
          </div>
          {a.outcome === "flag" && (
            <div className="review-flag">
              <Flag size={14} />
              Flagged for follow-up
            </div>
          )}
          {a.captured_at ? (
            <div className="review-evidence">
              <strong>{evidence(a.captured_at, a.signal_at)}</strong>
              <div>
                <Clock3 size={13} />
                Snapshot {date(a.captured_at)}
              </div>
            </div>
          ) : (
            <div className="review-meta">
              {a.last_seen
                ? "Last signal " + date(a.last_seen)
                : "No heartbeat recorded"}
            </div>
          )}
          <ReviewControl
            agent={a}
            save={(choice) => void save(a, choice)}
            busy={saving || !!error}
          />
          <button
            className="review-history"
            disabled={saving}
            aria-expanded={selected === a.id}
            aria-label={"History for source " + a.id}
            onClick={() => history(a.id)}
          >
            <History size={15} />
            History
          </button>
          {a.outcome === "flag" && a.days !== 0 && !a.captured_at && (
            <button
              disabled={saving || !!error}
              onClick={() =>
                void save(a, { action: "recheck", reason: "follow_up" })
              }
            >
              Review again
            </button>
          )}
          {selected === a.id &&
            (entries ? (
              <Timeline {...entries} />
            ) : (
              !error && <div role="status">Loading history…</div>
            ))}
        </div>
      ))}
      {(after || result?.next) && (
        <div className="review-page">
          {after && (
            <button
              disabled={saving}
              onClick={() => {
                page(cursor.slice(0, -1));
                reset();
              }}
            >
              Previous
            </button>
          )}
          {result?.next && (
            <button
              disabled={saving}
              onClick={() => {
                page([...cursor, result.next]);
                reset();
              }}
            >
              Next
            </button>
          )}
        </div>
      )}
    </div>
  );
}
