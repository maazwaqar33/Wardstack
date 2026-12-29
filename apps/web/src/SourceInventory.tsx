import { useEffect, useRef, useState, type FormEvent } from "react";
import { Inventory, type History } from "./Inventory";
import { Search } from "lucide-react";

export function SourceInventory({ expired }: { expired: () => void }) {
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function clear() {
    request.current?.abort();
    setPending(false);
    setError("");
    setHistory(null);
  }
  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clear();
    const source = String(new FormData(event.currentTarget).get("source"));
    const current = new AbortController();
    request.current = current;
    setPending(true);
    try {
      const res = await fetch(
        "/v1/inventory?source=" + encodeURIComponent(source),
        { cache: "no-store", signal: current.signal },
      );
      if (current.signal.aborted) return;
      if (res.status === 403) {
        expired();
        return;
      }
      if (!res.ok) {
        setError(
          res.status === 400
            ? "Enter a valid source ID."
            : res.status === 429
              ? "Wait one minute and try again."
              : "Inventory unavailable. Try again.",
        );
        return;
      }
      const data = await res.json();
      if (data.source !== source || !Array.isArray(data.versions))
        throw Error();
      if (!current.signal.aborted) setHistory(data);
    } catch {
      if (!current.signal.aborted)
        setError("Couldn’t load inventory. Try again.");
    } finally {
      if (!current.signal.aborted) setPending(false);
    }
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
            : history
              ? "Refresh inventory"
              : "View inventory"}
        </button>
      </form>
      {error && (
        <p className="lookup-error" role="alert">
          {error}
        </p>
      )}
      <div aria-live="polite">{history && <Inventory history={history} />}</div>
    </>
  );
}
