import { useEffect, useRef, useState } from "react";
import { ChevronRight, RefreshCw, ArrowLeft } from "lucide-react";
import { PreviewCard, type OwnerPlan } from "./ResponsePreview";
import { DeliveryHistory } from "./DeliveryHistory";
import { EventReference } from "./EventTimeline";

const states = {
  open: "Open",
  investigating: "In review",
  resolved: "Resolved",
  dismissed: "Dismissed",
};
type State = keyof typeof states;
const rules = {
  signal_gap: "Reporting gap",
  queue_backlog: "Queue backlog",
  access_denials: "Access denials",
};
type Case = {
  id: string;
  version: string;
  source?: string;
  rule: keyof typeof rules;
  priority: number;
  state: State;
  last_at: string;
  rule_version: number;
  hits: number;
};
type Page = { incidents: Case[]; next?: string };
type Detail = {
  incident: Case;
  response_preview?: OwnerPlan;
  evidence_partial: boolean;
  history_partial: boolean;
  evidence: {
    event_id?: string;
    at: string;
    kind: string;
    pending?: number;
    last_seen?: string;
    closed_at?: string;
    resolution?: string;
  }[];
  history: {
    version: string;
    at: string;
    action: string;
    reason: string;
    hits: number;
  }[];
};
function scope(c: Case) {
  return (
    "Incident " +
    c.id +
    " · " +
    (c.source ? "Source " + c.source : "Entire location")
  );
}

class PreviewError extends Error {}

async function readCases<T>(
  query: string,
  signal: AbortSignal,
  expired: () => void,
): Promise<T> {
  const res = await fetch("/v1/incidents?" + query, {
    cache: "no-store",
    signal,
  });
  if (res.status === 403 && !signal.aborted) expired();
  if (!res.ok)
    throw new PreviewError(
      res.status === 429
        ? "Wait one minute and refresh."
        : res.status === 404
          ? "This case is no longer available. Refresh the list."
          : "Couldn’t load incidents. Try again.",
    );
  return res.json();
}

const reasons: Record<string, string> = {
  claimed: "Assigned to owner",
  recovered: "Signal recovered",
  corrected: "Issue corrected",
  expected: "Expected activity",
  duplicate: "Duplicate",
  false_positive: "False positive",
  review: "Needs another review",
};
const outcomes: Record<string, State> = {
  investigate: "investigating",
  resolve: "resolved",
  dismiss: "dismissed",
  reopen: "open",
};
const stamp = (v: string) =>
  new Date(v).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const clean = {
  state: "open" as State,
  q: "",
  rule: "",
  priority: "",
  source: "",
};
type Filter = typeof clean;
type Choice = { action: string; reason: string };
function CaseDecision({
  c,
  busy,
  save,
}: {
  c: Case;
  busy: boolean;
  save: (action: Choice) => void;
}) {
  const [action, setAction] = useState("");
  const [reason, choose] = useState("");
  if (c.state === "resolved" || c.state === "dismissed")
    return (
      <button
        className="primary"
        disabled={busy}
        type="button"
        onClick={() => save({ action: "reopen", reason: "review" })}
      >
        Reopen incident
      </button>
    );
  if (!action)
    return (
      <div className="owner-case-actions">
        {c.state === "open" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => save({ action: "investigate", reason: "claimed" })}
          >
            Start review
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setAction("resolve")}
          >
            Resolve
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => setAction("dismiss")}
        >
          Dismiss
        </button>
      </div>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (reason) save({ action, reason });
      }}
    >
      <label>
        {action === "resolve" ? "Resolution" : "Dismissal"} reason
        <select
          autoFocus
          required
          value={reason}
          onChange={(e) => choose(e.target.value)}
          disabled={busy}
        >
          <option value="" disabled>
            Choose a reason
          </option>
          {(action === "resolve"
            ? ["corrected", "recovered"]
            : ["expected", "duplicate", "false_positive"]
          ).map((value) => (
            <option key={value} value={value}>
              {reasons[value]}
            </option>
          ))}
        </select>
      </label>
      <div className="owner-case-actions">
        <button type="submit" disabled={busy || !reason}>
          {action === "resolve" ? "Confirm resolution" : "Confirm dismissal"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setAction("");
            choose("");
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function CaseEvidence({
  detail,
  expired,
}: {
  detail: Detail;
  expired: () => void;
}) {
  return (
    <>
      <details className="owner-case-evidence">
        <summary>
          Evidence · {detail.evidence.length}
          {detail.evidence_partial ? " shown" : ""}
        </summary>
        {detail.evidence_partial && (
          <small>
            Partial evidence. Some records expired or exceed the display limit.
          </small>
        )}
        {!detail.evidence.length && <small>No retained observations.</small>}
        {detail.evidence.map((v, i) => (
          <div key={i}>
            <b>
              {v.kind === "signal_gap"
                ? "Reporting gap"
                : v.kind === "queue_backlog"
                  ? v.pending + " pending"
                  : v.kind === "access.denied"
                    ? "Access denied"
                    : "Enrollment denied"}
            </b>
            <small>
              {stamp(v.at)}
              {v.last_seen ? " · Last seen " + stamp(v.last_seen) : ""}
              {v.closed_at ? " · Closed " + stamp(v.closed_at) : ""}
            </small>
            {v.event_id && (
              <EventReference
                key={v.event_id}
                id={v.event_id}
                expired={expired}
              />
            )}
          </div>
        ))}
      </details>
      <details className="owner-case-evidence">
        <summary>
          Owner history · {detail.history.length}
          {detail.history_partial ? " shown" : ""}
        </summary>
        {detail.history_partial && (
          <small>Only the most recent 50 decisions are shown.</small>
        )}
        {!detail.history.length && <small>No decisions recorded.</small>}
        {detail.history.map((step) => (
          <div key={step.version}>
            <b>{reasons[step.reason] ?? step.action}</b>
            <small>
              {stamp(step.at)} · v{step.version} · {step.hits} matches
            </small>
          </div>
        ))}
      </details>
    </>
  );
}

export type CaseLink = Pick<Case, "id" | "state" | "version">;
export function OwnerResponses({
  expired,
  linked,
}: {
  expired: () => void;
  linked?: { target: CaseLink; back: () => void };
}) {
  const [filter, setFilter] = useState(clean);
  const [cursor, setCursor] = useState<string[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const [target, pick] = useState<CaseLink | null>(linked?.target ?? null);
  const [detail, show] = useState<Detail | null>(null);
  const [error, fail] = useState("");
  const [notice, announce] = useState("");
  const [saving, busy] = useState(false);
  const [revision, update] = useState(0);
  const sending = useRef<AbortController | null>(null);
  const expiredRef = useRef(expired);
  const heading = useRef<HTMLDivElement>(null);
  const restore = useRef("");
  const delay = useRef(false);
  const after = cursor.at(-1);
  useEffect(() => {
    expiredRef.current = expired;
  }, [expired]);
  useEffect(() => () => sending.current?.abort(), []);
  function refresh() {
    setPage(null);
    show(null);
    fail("");
    announce("");
    update((n) => n + 1);
  }
  function change(patch: Partial<Filter>, typing = false) {
    delay.current = typing;
    setCursor([]);
    setFilter({ ...filter, ...patch });
    refresh();
  }
  function back() {
    if (!target || saving) return;
    if (linked) return linked.back();
    restore.current = target.id;
    pick(null);
    show(null);
    fail("");
    announce("");
  }
  useEffect(() => {
    if (target || !page || !restore.current) return;
    const element =
      document.getElementById("owner-incident-" + restore.current) ??
      heading.current;
    restore.current = "";
    element?.focus();
  }, [target, page]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const pause = delay.current;
    delay.current = false;
    async function load() {
      try {
        if (target) {
          const data = await readCases<Detail>(
            "id=" + encodeURIComponent(target.id),
            signal,
            expiredRef.current,
          );
          if (signal.aborted) return;
          if (
            data.incident?.id !== target.id ||
            data.incident?.version !== target.version ||
            data.incident?.state !== target.state
          )
            throw new PreviewError(
              "This incident changed. Return to the previous view for the latest version.",
            );
          const p = data.response_preview;
          if (
            !p ||
            p.execution_enabled !== false ||
            p.policy_version !== 1 ||
            !["preview", "inactive", "unavailable", "protected"].includes(
              p.status,
            ) ||
            !Array.isArray(data.evidence) ||
            !Array.isArray(data.history)
          )
            throw Error();
          show(data);
        } else {
          const params = new URLSearchParams({
            state: filter.state,
            limit: "10",
          });
          for (const key of ["priority", "rule", "source", "q"] as const) {
            if (filter[key].trim()) params.set(key, filter[key].trim());
          }
          const data = await readCases<Page>(
            after ? "cursor=" + encodeURIComponent(after) : params.toString(),
            signal,
            expiredRef.current,
          );
          if (signal.aborted) return;
          if (!Array.isArray(data.incidents)) throw Error();
          setPage(data);
        }
      } catch (err) {
        if (!signal.aborted)
          fail(
            err instanceof PreviewError
              ? err.message
              : "Couldn’t load the incident data. Refresh to retry.",
          );
      }
    }
    const t = window.setTimeout(load, pause ? 250 : 0);
    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [target, filter, after, revision]);

  async function save(choice: Choice) {
    if (!target || !detail || sending.current || error) return;
    const controller = new AbortController();
    sending.current = controller;
    busy(true);
    fail("");
    announce("");
    try {
      const response = await fetch("/v1/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Wardstack": "1" },
        signal: controller.signal,
        body: JSON.stringify({
          id: target.id,
          version: target.version,
          ...choice,
        }),
      });
      if (controller.signal.aborted) return;
      if (response.status === 403) {
        expiredRef.current();
        return;
      }
      if (response.status === 409 || response.status === 404) {
        fail(
          "The incident changed. Return to the previous view before deciding again.",
        );
        return;
      }
      if (!response.ok) throw Error();
      const saved = await response.json();
      if (controller.signal.aborted) return;
      if (
        saved.id !== target.id ||
        saved.state !== outcomes[choice.action] ||
        !/^\d+$/.test(saved.version)
      )
        throw Error();
      setPage(null);
      setCursor([]);
      show(null);
      pick({ ...target, version: saved.version, state: saved.state });
      announce("Decision recorded · " + reasons[choice.reason]);
    } catch {
      if (!controller.signal.aborted)
        fail(
          "Couldn’t verify the change. Return to the previous view and check owner history.",
        );
    } finally {
      sending.current = null;
      busy(false);
      if (!controller.signal.aborted)
        requestAnimationFrame(() => heading.current?.focus());
    }
  }

  const c = detail?.incident;
  const p = detail?.response_preview;
  return (
    <div
      className="response-list"
      onKeyDown={(e) => {
        if (target && e.key === "Escape") {
          e.preventDefault();
          back();
        }
      }}
    >
      <div tabIndex={-1} ref={heading} className="owner-case-heading">
        {target && (
          <button
            type="button"
            className="back"
            disabled={saving}
            onClick={back}
          >
            <ArrowLeft size={15} />
            Back to {linked ? "delivery" : states[filter.state].toLowerCase()}
          </button>
        )}
        {notice && (
          <div role="status" className="success">
            {notice}
          </div>
        )}
        {error && <div role="alert">{error}</div>}
      </div>
      {!target && (
        <>
          <div className="owner-case-filters">
            <select
              value={filter.state}
              aria-label="Incident state"
              onChange={(e) => change({ state: e.target.value as State })}
            >
              {Object.entries(states).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <select
              value={filter.priority}
              aria-label="Incident priority"
              onChange={(e) => change({ priority: e.target.value })}
            >
              <option value="">All priorities</option>
              <option value="1">High</option>
              <option value="2">Medium</option>
            </select>
            <button
              type="button"
              aria-label="Refresh incidents"
              title="Refresh incidents"
              onClick={() => change({})}
            >
              <RefreshCw size={16} />
            </button>
            <select
              value={filter.rule}
              aria-label="Incident type"
              onChange={(e) => change({ rule: e.target.value })}
            >
              <option value="">All types</option>
              {Object.entries(rules).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <input
              aria-label="Incident source"
              inputMode="numeric"
              value={filter.source}
              placeholder="Source ID"
              maxLength={20}
              onChange={(e) => {
                if (/^([1-9][0-9]*)?$/.test(e.target.value))
                  change({ source: e.target.value }, true);
              }}
            />
          </div>
          <input
            type="search"
            aria-label="Search incident summaries"
            placeholder="Search incident types"
            value={filter.q}
            maxLength={48}
            onChange={(e) => change({ q: e.target.value }, true)}
          />
          <div className="response-hint">
            Review changes affect case records only.
          </div>
          {page?.incidents.map((row) => (
            <button
              type="button"
              id={"owner-incident-" + row.id}
              className="response-case"
              key={row.id}
              onClick={() => {
                pick(row);
                show(null);
                fail("");
                announce("");
                setPage(null);
                requestAnimationFrame(() => heading.current?.focus());
              }}
            >
              <span>
                {rules[row.rule]}
                <small>
                  {scope(row)} · {stamp(row.last_at)}
                </small>
              </span>
              <span className={"response-priority p" + row.priority}>
                {row.priority === 1 ? "High" : "Medium"}
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          {page?.incidents.length === 0 && (
            <div role="status">No matching incidents.</div>
          )}
          {(!page?.incidents.length ||
            filter.q ||
            filter.source ||
            filter.rule ||
            filter.priority) && (
            <button
              type="button"
              className="back"
              onClick={() => change(clean)}
            >
              Reset filters
            </button>
          )}
          <div className="owner-case-actions">
            {after && (
              <button
                type="button"
                onClick={() => {
                  setCursor(cursor.slice(0, -1));
                  refresh();
                }}
              >
                Previous
              </button>
            )}
            {page?.next && (
              <button
                type="button"
                onClick={() => {
                  setCursor([...cursor, page.next!]);
                  refresh();
                }}
              >
                Next
              </button>
            )}
          </div>
        </>
      )}
      {!error && !page && !detail && (
        <div
          className="skeleton"
          role="status"
          aria-label="Loading incident data"
        />
      )}
      {detail && p && c && (
        <>
          <h2>
            {rules[c.rule]} · {states[c.state]}
          </h2>
          <div className="response-hint">
            {scope(c)} · {c.priority === 1 ? "High" : "Medium"} priority ·{" "}
            {stamp(c.last_at)}
          </div>
          <CaseEvidence detail={detail} expired={expired} />
          {!error && (
            <CaseDecision key={c.version} c={c} busy={saving} save={save} />
          )}
          <DeliveryHistory key={c.id} id={c.id} expired={expired} />
          <details className="owner-case-preview">
            <summary>Response preview · No execution</summary>
            <PreviewCard
              plan={p}
              version={[c.id, c.version, p.policy_version, p.checked_at].join(
                "/",
              )}
              complete={
                detail.evidence_partial === false &&
                !!c.source &&
                (c.rule === "signal_gap" || c.rule === "queue_backlog")
              }
              scope={
                "Policy v" +
                p.policy_version +
                " · Case v" +
                c.version +
                " · " +
                c.hits +
                " matches"
              }
              cancel={back}
            />
            <small>Checked {stamp(p.checked_at)}</small>
          </details>
        </>
      )}
    </div>
  );
}
