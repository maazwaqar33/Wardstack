import { useRef, useState } from "react";
import { Users } from "lucide-react";
import { compare, maxSize, type Scope } from "./grants";

type Result = ReturnType<typeof compare>;
function demo() {
  return compare(
    "WSA1,1,1,12,2026-12-21T09:00:00Z,complete,3\n101,person,enabled,no,1,2\n202,service,enabled,no,1,8\n303,person,locked,no,0,-",
    "WSA1,1,1,12,2026-12-28T09:00:00Z,complete,3\n101,person,enabled,yes,2,2|9\n202,service,locked,no,0,8\n404,service,enabled,no,0,8",
    { workspace: "1", location: "1" },
  );
}

export function GrantReview({ scope }: { scope?: Scope }) {
  const [result, setResult] = useState<Result | null>(() =>
    scope ? null : demo(),
  );
  const [selected, setSelected] = useState<[File | null, File | null]>([
    null,
    null,
  ]);
  const [error, fail] = useState(false);
  const [pending, wait] = useState(false);
  const [index, page] = useState(0);
  const [filter, filterBy] = useState(false);
  const revision = useRef(0);
  const title = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);

  function clear() {
    revision.current++;
    setSelected([null, null]);
    setResult(null);
    wait(false);
    fail(false);
    filterBy(false);
    page(0);
    form.current
      ?.querySelectorAll("input")
      .forEach((input) => (input.value = ""));
  }
  async function choose(i: number, file: File | null) {
    if (!scope) return;
    const current = ++revision.current;
    const pair: [File | null, File | null] = [...selected];
    pair[i] = file;
    setSelected(pair);
    setResult(null);
    fail(false);
    filterBy(false);
    page(0);
    wait(false);
    if (pair.some((f) => f && (f.size > maxSize || !f.size))) {
      fail(true);
      return;
    }
    const [old, recent] = pair;
    if (!old || !recent) return;
    wait(true);
    try {
      const [before, after] = await Promise.all([old.text(), recent.text()]);
      if (revision.current === current)
        setResult(compare(before, after, scope));
    } catch {
      if (revision.current === current) fail(true);
    } finally {
      if (revision.current === current) wait(false);
    }
  }
  const items = result?.items.filter((item) => !filter || item.elevated) ?? [];
  const elevated = result?.items.filter((item) => item.elevated).length ?? 0;
  function move(next: number) {
    page(next);
    requestAnimationFrame(() => title.current?.focus());
  }
  return (
    <details
      className="grant-review"
      onToggle={(e) => {
        if (scope && !e.currentTarget.open) clear();
      }}
    >
      <summary>
        <Users size={16} />
        Compare Linux accounts
      </summary>
      {scope ? (
        <div ref={form}>
          <div className="review-meta">
            Choose two approved WSA1 files, up to 1 MiB each. They stay in this
            tab. Close to clear.
          </div>
          {["Earlier snapshot", "Later snapshot"].map((label, i) => (
            <label key={label}>
              {label}
              <input
                type="file"
                accept=".wsa"
                onChange={(e) =>
                  void choose(i, e.currentTarget.files?.[0] ?? null)
                }
              />
            </label>
          ))}
          {(selected[0] || selected[1]) && (
            <button type="button" onClick={clear}>
              Clear files
            </button>
          )}
          {pending && (
            <div
              role="status"
              aria-label="Comparing accounts"
              className="skeleton"
            />
          )}
          {error && (
            <div role="alert">
              Check the WSA1 format, size and date order. Both files must match
              this workspace, location and the same source.
            </div>
          )}
        </div>
      ) : (
        <div className="review-meta">
          Sample snapshots · No permissions are changed.
        </div>
      )}
      {result && (
        <>
          <div className="review-meta">
            Source {result.source} · {result.current}{" "}
            {result.current === 1 ? "account" : "accounts"} in latest file
          </div>
          <div className="review-meta">
            <time dateTime={result.from}>{result.from.replace("T", " ")}</time>{" "}
            → <time dateTime={result.to}>{result.to.replace("T", " ")}</time>
          </div>
          {result.partial && (
            <div className="review-flag">
              Partial coverage. Missing records may still exist.
            </div>
          )}
          {result.unknown > 0 && (
            <div className="review-flag">
              {result.unknown} with unknown status or admin rights
            </div>
          )}
          <div
            className="grant-heading"
            tabIndex={-1}
            ref={title}
            role="status"
          >
            {items.length === 1
              ? "1 difference"
              : items.length
                ? index +
                  1 +
                  "–" +
                  Math.min(index + 10, items.length) +
                  " of " +
                  items.length +
                  " differences"
                : "No differences in reported fields"}
          </div>
          {elevated > 0 && (
            <button
              type="button"
              aria-pressed={filter}
              onClick={() => {
                filterBy(!filter);
                page(0);
              }}
            >
              New admins · {elevated}
            </button>
          )}
          {items.slice(index, index + 10).map((item) => (
            <div className="review-agent" key={item.id}>
              <strong>
                Account {item.id} · {item.summary}
              </strong>
              {item.elevated && (
                <div className="review-flag">Verify new admin access</div>
              )}
              {item.uncertain && (
                <div className="review-meta">Incomplete evidence</div>
              )}
              {item.details.map((line) => (
                <div key={line} className="review-meta">
                  {line}
                </div>
              ))}
            </div>
          ))}
          {items.length > 10 && (
            <div className="review-page">
              <button
                type="button"
                disabled={!index}
                onClick={() => move(index - 10)}
              >
                Previous changes
              </button>
              <button
                type="button"
                disabled={index + 10 >= items.length}
                onClick={() => move(index + 10)}
              >
                Next changes
              </button>
            </div>
          )}
        </>
      )}
    </details>
  );
}
