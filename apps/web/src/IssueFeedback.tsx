import { useEffect, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import { Modal } from "./Primitives";

const categories = [
  "Workflow blocked",
  "Incorrect result",
  "Slow response",
  "Recovered",
] as const;
type Category = (typeof categories)[number];
type Entry = { scope: string; category: Category; expires: number };
const lifetime = 15 * 60 * 1000;
const limit = 20;

// Keep the store at the sample boundary. Opening another issue resets the
// form but leaves previously approved entries accessible until withdrawal.
export function useIssueFeedback() {
  const [entries, setEntries] = useState<Entry[]>([]);
  useEffect(() => {
    if (!entries.length) return;
    function expire() {
      const now = Date.now();
      setEntries((current) =>
        current.some((e) => e.expires <= now)
          ? current.filter((e) => e.expires > now)
          : current,
      );
    }
    const next = Math.min(...entries.map((e) => e.expires));
    const timer = window.setTimeout(expire, Math.max(0, next - Date.now()) + 1);
    document.addEventListener("visibilitychange", expire);
    window.addEventListener("focus", expire);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", expire);
      window.removeEventListener("focus", expire);
    };
  }, [entries]);
  return {
    entries,
    record(scope: string, category: Category) {
      const now = Date.now();
      setEntries((current) => {
        const kept = current.filter(
          (e) => e.expires > now && e.scope !== scope,
        );
        return kept.length >= limit
          ? kept
          : [...kept, { scope, category, expires: now + lifetime }];
      });
    },
    remove(scope: string) {
      setEntries((current) => current.filter((e) => e.scope !== scope));
    },
  };
}

export function IssueFeedback({
  scope,
  store,
}: {
  scope: string;
  store: ReturnType<typeof useIssueFeedback>;
}) {
  const [open, show] = useState(false);
  const [category, choose] = useState<Category>();
  const [consent, approve] = useState(false);
  const [notice, announce] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const now = Date.now();
  const active = store.entries.filter((e) => e.expires > now);
  const entry = active.find((e) => e.scope === scope);
  const full = active.length >= limit;
  function close() {
    choose(undefined);
    approve(false);
    show(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  return (
    <>
      <button
        className="ah-setup"
        type="button"
        ref={trigger}
        aria-haspopup="dialog"
        onClick={() => {
          announce("");
          show(true);
        }}
      >
        <MessageSquare size={15} />
        {entry ? "Feedback · " + entry.category : "Add feedback"}
      </button>
      <span role="status" className="ah-notice">
        {entry ? "Saved locally" : notice}
      </span>
      {open && (
        <Modal title="Issue feedback" close={close}>
          {entry ? (
            <div className="ah-project">
              <strong>{entry.category}</strong>
              <p>
                Linked to this issue across releases in this environment.
                Expires at {new Date(entry.expires).toLocaleTimeString()} or
                when you leave App health.
              </p>
              <button
                className="primary"
                onClick={() => {
                  store.remove(scope);
                  announce("Feedback removed.");
                  close();
                }}
              >
                Remove feedback
              </button>
            </div>
          ) : (
            <form
              className="ah-project"
              onSubmit={(event) => {
                event.preventDefault();
                if (!consent || !category || full) return;
                store.record(scope, category);
                close();
              }}
            >
              <p>
                This sample keeps the selected category, project, environment,
                issue reference and expiry time in memory for up to 15 minutes.
                Nothing is sent. Reopen feedback to remove it sooner.
              </p>
              <fieldset>
                <legend>What happened?</legend>
                {categories.map((value) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="category"
                      checked={category === value}
                      onChange={() => {
                        choose(value);
                        approve(false);
                      }}
                    />
                    {value}
                  </label>
                ))}
              </fieldset>
              <label>
                <input
                  type="checkbox"
                  disabled={!category}
                  checked={consent}
                  onChange={(event) => approve(event.target.checked)}
                />
                I agree to keep this feedback with this issue across releases.
              </label>
              {full && (
                <p role="alert">
                  Feedback limit reached. Remove an entry or wait for expiry.
                </p>
              )}
              <div className="ah-tools">
                <button className="primary" disabled={!consent || full}>
                  Save in sample
                </button>
                <button className="ah-setup" type="button" onClick={close}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
