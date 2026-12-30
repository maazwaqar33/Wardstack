import { useEffect, useRef, useState, type FormEvent } from "react";
import { Inventory, type History, type Capacity } from "./Inventory";
import { assess, type Assessment } from "./inventoryRules";
import { Search } from "lucide-react";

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

export function SourceInventory({ expired }: { expired: () => void }) {
  const [result, setResult] = useState<{
    history: History;
    assessment: Assessment;
  } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [remaining, schedule] = useState(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function clear() {
    request.current?.abort();
    setPending(false);
    setError("");
    setResult(null);
    schedule(0);
  }

  async function load(source: string) {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setError("");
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
          assessment: assess(history, old?.assessment),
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
  useEffect(() => {
    const source = result?.history.source;
    if (!remaining || pending || !source || error) return;
    const t = window.setInterval(() => {
      if (document.hidden) return;
      schedule((n) => n - 1);
      void load(source);
    }, 60000);
    return () => window.clearInterval(t);
  }, [result, remaining, pending, error]);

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
            onChange={clear}
          />
        </label>
        <button className="primary" disabled={pending}>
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
          <div aria-live="polite" aria-busy={pending}>
            <Inventory history={result.history} findings={result.assessment} />
          </div>
        </>
      )}
    </>
  );
}
