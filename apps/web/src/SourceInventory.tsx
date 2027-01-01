import { useEffect, useRef, useState, type FormEvent } from "react";
import { Inventory, type History, type Capacity } from "./Inventory";
import { assess, type Assessment } from "./inventoryRules";
import { Search } from "lucide-react";
import type { Scope } from "./grants";
import { EndpointReview } from "./EndpointReview";
import { validCollector } from "./CollectorHealth";
import { validCoverage } from "./readingPermissions";
import {
  InventoryDecisions,
  decisionRequest,
  validDecision,
  type SavedAssessment,
} from "./InventoryDecisions";

const watchLimit = 10;
function validHistory(h: History, source: string) {
  const validDate = (iso: string) =>
    typeof iso === "string" && Number.isFinite(Date.parse(iso));
  const reading = (v: string) =>
    ["ok", "low", "stale", "unknown", "incomplete"].includes(v);
  const assessment = h?.assessment;
  const validCapacity = (v: Capacity) =>
    [
      v.memory_total_mib,
      v.memory_available_mib,
      v.spool_total_mib,
      v.spool_available_mib,
    ].every((n) => n === undefined || (Number.isSafeInteger(n) && n >= 0));
  return (
    h?.source === source &&
    (h.readings === undefined ||
      (Number.isInteger(h.readings) && h.readings >= 0 && h.readings <= 7)) &&
    (h.decisions === undefined ||
      (Array.isArray(h.decisions) &&
        h.decisions.length <= 20 &&
        h.decisions.every(validDecision))) &&
    typeof h.partial === "boolean" &&
    assessment &&
    validDate(assessment.assessed_at) &&
    reading(assessment.memory) &&
    reading(assessment.spool) &&
    Number.isInteger(assessment.threshold_percent) &&
    assessment.threshold_percent > 0 &&
    assessment.threshold_percent <= 100 &&
    Array.isArray(h.versions) &&
    h.versions.length <= 50 &&
    (h.coverage === undefined ||
      validCoverage(h.coverage, h.versions[0]?.latest_revision)) &&
    (h.collector === undefined ||
      validCollector(h.collector, h.versions[0]?.latest_revision)) &&
    (h.prior_capacity === undefined ||
      (Array.isArray(h.prior_capacity) &&
        h.prior_capacity.length <= 10 &&
        h.prior_capacity.every(
          (v) =>
            typeof v?.revision === "string" &&
            /^[1-9]\d{0,19}$/.test(v.revision) &&
            validDate(v.observed_at) &&
            validCapacity(v),
        ))) &&
    h.versions.every(
      (v) =>
        typeof v?.revision === "string" &&
        (v.latest_revision === undefined ||
          typeof v.latest_revision === "string") &&
        Number.isInteger(v.samples) &&
        v.samples > 0 &&
        validDate(v.last_observed) &&
        validDate(v.first_observed) &&
        (v.linux_arch === undefined || typeof v.linux_arch === "string") &&
        (v.logical_cpus === undefined ||
          (Number.isSafeInteger(v.logical_cpus) && v.logical_cpus >= 0)) &&
        validCapacity(v),
    )
  );
}

export function SourceInventory({
  expired,
  scope,
  owner,
  readOnly = false,
}: {
  expired: () => void;
  scope: Scope;
  owner: boolean;
  readOnly?: boolean;
}) {
  const [result, setResult] = useState<{
    history: History;
    assessment: Assessment;
  } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [decisionError, setDecisionError] = useState("");
  const [remaining, schedule] = useState(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function clear() {
    request.current?.abort();
    setSaving(false);
    setChoosing(false);
    setDecisionError("");
    setPending(false);
    setError("");
    setResult(null);
    schedule(0);
  }

  async function load(source: string) {
    if (saving || choosing) return;
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setError("");
    setDecisionError("");
    setPending(true);
    try {
      const res = await fetch(
        "/v1/inventory?source=" + encodeURIComponent(source),
        { cache: "no-store", signal: current.signal },
      );
      if (current.signal.aborted) return;
      if (res.status === 403) {
        clear();
        expired();
        return;
      }
      if (!res.ok) {
        schedule(0);
        setError(
          res.status === 400
            ? "Enter a valid source ID."
            : res.status === 429
              ? "Wait one minute and try again."
              : "Inventory unavailable. Try again.",
        );
        return;
      }
      const history: History = await res.json();
      if (!validHistory(history, source)) throw Error();
      if (!current.signal.aborted)
        setResult((old) => ({
          history,
          assessment: assess(
            history,
            decisionError ? undefined : old?.assessment,
          ),
        }));
    } catch {
      if (!current.signal.aborted) {
        schedule(0);
        setError("Couldn’t load inventory. Try again.");
      }
    } finally {
      if (!current.signal.aborted) setPending(false);
    }
  }
  async function saveDecision(decision: SavedAssessment["decision"]) {
    if (
      readOnly ||
      !result?.history.assessment ||
      pending ||
      saving ||
      decisionError
    )
      return;
    const payload = decisionRequest(
      result.assessment,
      result.history.assessment.threshold_percent,
      decision,
    );
    const current = new AbortController();
    request.current = current;
    setSaving(true);
    try {
      const res = await fetch("/v1/inventory/decisions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Wardstack": "1" },
        signal: current.signal,
        body: JSON.stringify(payload),
      });
      if (current.signal.aborted) return;
      if (res.status === 403) {
        clear();
        expired();
        return;
      }
      if (!res.ok) {
        schedule(0);
        setDecisionError(
          res.status === 409
            ? "This reading changed, expired or was already reviewed. Refresh inventory to see the latest result."
            : res.status === 404
              ? "This source is no longer active."
              : res.status === 429
                ? "Wait one minute, then refresh inventory."
                : "Couldn’t confirm the decision. Refresh inventory before trying again.",
        );
        return;
      }
      const saved: SavedAssessment = await res.json();
      if (current.signal.aborted) return;
      if (
        !validDecision(saved) ||
        saved.revision !== payload.revision ||
        saved.decision !== decision
      )
        throw Error();
      setResult({
        ...result,
        history: {
          ...result.history,
          decisions: [saved, ...(result.history.decisions ?? [])].slice(0, 20),
        },
      });
    } catch {
      if (!current.signal.aborted) {
        schedule(0);
        setDecisionError(
          "Couldn’t confirm the decision. Refresh inventory before trying again.",
        );
      }
    } finally {
      if (!current.signal.aborted) setSaving(false);
    }
  }
  useEffect(() => {
    const source = result?.history.source;
    if (!remaining || pending || saving || choosing || !source || error) return;
    const t = window.setInterval(() => {
      if (document.hidden) return;
      schedule((n) => n - 1);
      void load(source);
    }, 60000);
    return () => window.clearInterval(t);
  }, [result, remaining, pending, saving, choosing, error]);

  function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(String(new FormData(event.currentTarget).get("source")));
  }
  return (
    <>
      <form onSubmit={lookup}>
        <label>
          Source ID
          <input
            name="source"
            required
            autoComplete="off"
            inputMode="numeric"
            pattern="[1-9][0-9]{0,19}"
            placeholder="Positive numeric ID"
            disabled={saving}
            onChange={clear}
          />
        </label>
        <button className="primary" disabled={pending || saving}>
          <Search size={17} />
          {pending
            ? "Loading inventory…"
            : result
              ? "Refresh inventory"
              : "View inventory"}
        </button>
      </form>
      {error && (
        <p className="lookup-error" role="alert">
          {error}
        </p>
      )}
      {pending && !result && (
        <div
          className="skeleton"
          role="status"
          aria-label="Loading inventory"
        />
      )}
      {result && !error && (
        <>
          <div className="inventory-watch">
            <label>
              <input
                type="checkbox"
                checked={remaining > 0}
                onChange={(e) => schedule(e.target.checked ? watchLimit : 0)}
              />
              Recheck every minute
            </label>
            <small role="status">
              {remaining
                ? remaining + " checks left while visible."
                : "Up to " + watchLimit + " checks while visible."}{" "}
              Leaving stops rechecks and clears the CPU reference.
            </small>
          </div>
          {owner && result.history.source && (
            <EndpointReview
              key={[
                scope.workspace,
                scope.location,
                result.history.source,
              ].join("/")}
              scope={scope}
              source={result.history.source}
            />
          )}
          <div aria-live="polite" aria-busy={pending}>
            <Inventory
              history={result.history}
              findings={result.assessment}
              owner={owner}
              onExpiry={() => {
                clear();
                expired();
              }}
            >
              <InventoryDecisions
                readOnly={readOnly}
                history={result.history}
                saving={saving}
                pending={pending}
                error={decisionError}
                onOpen={setChoosing}
                onSave={saveDecision}
              />
            </Inventory>
          </div>
        </>
      )}
    </>
  );
}
