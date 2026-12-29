import { useEffect, useRef, useState } from "react";
import { ChevronRight, RefreshCw } from "lucide-react";
import { PreviewCard, type OwnerPlan } from "./ResponsePreview";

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
  state: string;
  hits: number;
};
type Page = { incidents: Case[]; next?: string };
type Detail = {
  incident: Case;
  response_preview?: OwnerPlan;
  evidence_partial: boolean;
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

export function OwnerResponses({ expired }: { expired: () => void }) {
  const [state, setState] = useState("open");
  const [page, setPage] = useState<Page>({ incidents: [] });
  const [selected, setSelected] = useState<Case | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);

  function clear() {
    request.current?.abort();
    setBusy(false);
    setError("");
    setDetail(null);
    setSelected(null);
  }
  function cancel() {
    clear();
    trigger.current?.focus();
  }
  async function load(filter: string, target?: Case, cursor?: string) {
    clear();
    setState(filter);
    setSelected(target ?? null);
    if (!target && !cursor) setPage({ incidents: [] });
    const current = new AbortController();
    request.current = current;
    setBusy(true);
    try {
      if (target) {
        const result = await readCases<Detail>(
          "id=" + encodeURIComponent(target.id),
          current.signal,
          expired,
        );
        if (current.signal.aborted) return;
        const p = result.response_preview;
        if (
          result.incident?.id !== target.id ||
          result.incident.version !== target.version ||
          result.incident.state !== filter
        ) {
          setError(
            "The incident changed. Refresh the list to review it again.",
          );
          return;
        }
        if (
          !p ||
          p.execution_enabled !== false ||
          p.policy_version !== 1 ||
          !["preview", "unavailable", "protected", "inactive"].includes(
            p.status,
          )
        ) {
          setError("This service does not support the current preview policy.");
          return;
        }
        setDetail(result);
      } else {
        const result = await readCases<Page>(
          cursor
            ? "cursor=" + encodeURIComponent(cursor)
            : "state=" + filter + "&limit=10",
          current.signal,
          expired,
        );
        if (current.signal.aborted) return;
        if (!Array.isArray(result.incidents)) throw Error();
        setPage((old) => ({
          incidents: cursor
            ? [...old.incidents, ...result.incidents]
            : result.incidents,
          next: result.next,
        }));
      }
    } catch (err) {
      if (!current.signal.aborted)
        setError(
          err instanceof PreviewError
            ? err.message
            : "Couldn’t load the preview. Try again.",
        );
    } finally {
      if (!current.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    void load("open");
    return () => request.current?.abort();
  }, []);
  return (
    <div
      className="response-list"
      onKeyDown={(e) => {
        if (selected && e.key === "Escape") {
          e.preventDefault();
          cancel();
        }
      }}
    >
      <div className="response-tabs">
        {["open", "investigating"].map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={value === state}
            onClick={() => void load(value)}
          >
            {value === "open" ? "Open" : "In review"}
          </button>
        ))}
        <button
          type="button"
          aria-label="Refresh incidents"
          onClick={() => void load(state)}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <div className="response-hint">
        Choose an incident to preview its impact. Execution is disabled.
      </div>
      {page.incidents.map((c) => {
        const active = selected?.id === c.id;
        const p = detail?.response_preview;
        return (
          <div className="response-item" key={c.id}>
            <button
              className="response-case"
              type="button"
              aria-expanded={active}
              onClick={(e) => {
                if (active) {
                  cancel();
                  return;
                }
                trigger.current = e.currentTarget;
                void load(state, c);
              }}
            >
              <span>
                {rules[c.rule] ?? "Incident"}
                <small>{scope(c)}</small>
              </span>
              <span className={"response-priority p" + c.priority}>
                {c.priority === 1 ? "High" : "Medium"}
              </span>
              <ChevronRight size={16} />
            </button>
            {active && (
              <div aria-live="polite">
                {busy && <div role="status">Checking evidence…</div>}
                {error && <div role="alert">{error}</div>}
                {p && detail ? (
                  <>
                    <PreviewCard
                      plan={p}
                      scope={
                        "Policy v" +
                        p.policy_version +
                        " · Case v" +
                        c.version +
                        " · " +
                        detail.incident.hits +
                        (detail.incident.hits === 1 ? " match" : " matches") +
                        (detail.evidence_partial ? " · Partial evidence" : "")
                      }
                      cancel={cancel}
                    />
                    <small>
                      Checked {new Date(p.checked_at).toLocaleString()}
                    </small>
                  </>
                ) : (
                  <button type="button" className="back" onClick={cancel}>
                    Cancel preview
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!selected && (
        <>
          {error && <div role="alert">{error}</div>}
          {busy ? (
            <div role="status">Loading incidents…</div>
          ) : (
            !error &&
            page.incidents.length === 0 && (
              <div role="status">No incidents in this view.</div>
            )
          )}
          {page.next && (
            <button
              className="back"
              disabled={busy}
              onClick={() => void load(state, undefined, page.next)}
            >
              Load more
            </button>
          )}
        </>
      )}
    </div>
  );
}
