import { useRef, useState, type FormEvent } from "react";
import { UsersRound } from "lucide-react";
import { maxSize, validAlias, type Scope } from "./grants";
import { reconcileSources } from "./directorySnapshot";

function example() {
  return reconcileSources(
    { workspace: "1", location: "1", directory: "8", local: "12" },
    "WSD1,1,1,8,12,2026-12-28T09:00:00Z,complete,3\n11,101,person,locked,24\n12,202,service,locked,24\n13,303,person,enabled,-",
    "WSA1,1,1,12,2026-12-28T09:00:00Z,partial,3\n101,person,enabled,yes,2,2|9\n202,service,locked,no,0,8\n404,service,enabled,no,0,8",
  );
}

export function IdentitySources({ scope }: { scope?: Scope }) {
  const [result, show] = useState(() => (scope ? null : example()));
  const [pending, wait] = useState(false);
  const [error, fail] = useState(false);
  const [gaps, filter] = useState(false);
  const [offset, page] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const generation = useRef(0);
  function clear() {
    generation.current++;
    show(null);
    wait(false);
    fail(false);
    filter(false);
    page(0);
  }
  async function read(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scope) return;
    clear();
    const id = generation.current;
    const data = new FormData(event.currentTarget);
    const directory = String(data.get("directory")),
      local = String(data.get("local"));
    const a = data.get("directoryFile"),
      b = data.get("localFile");
    if (
      !data.has("approved") ||
      !validAlias(directory) ||
      !validAlias(local) ||
      directory === local ||
      !(a instanceof File) ||
      !(b instanceof File) ||
      !a.size ||
      !b.size ||
      a.size > maxSize ||
      b.size > maxSize
    ) {
      fail(true);
      return;
    }
    wait(true);
    try {
      const [left, right] = await Promise.all([a.text(), b.text()]);
      if (generation.current === id)
        show(reconcileSources({ ...scope, directory, local }, left, right));
    } catch {
      if (generation.current === id) fail(true);
    } finally {
      if (generation.current === id) wait(false);
    }
  }
  const issues = result?.rows.filter((row) => row.notes.length) ?? [];
  const items = gaps ? issues : (result?.rows ?? []);
  return (
    <details
      className="grant-review"
      onToggle={(e) => {
        if (!e.currentTarget.open && scope) {
          clear();
          form.current?.reset();
        }
      }}
    >
      <summary>
        <UsersRound size={16} />
        Directory and local accounts
      </summary>
      {scope ? (
        <form
          ref={form}
          onSubmit={read}
          onChange={(event) => {
            clear();
            const consent =
              event.currentTarget.querySelector<HTMLInputElement>(
                '[name="approved"]',
              );
            if (consent && event.nativeEvent.target !== consent)
              consent.checked = false;
          }}
        >
          <div className="review-meta">
            Read-only · Workspace {scope.workspace} · Location {scope.location}.
            Choose approved de-identified files only, up to 1 MiB each. Close to
            clear.
          </div>
          <div className="identity-files">
            <label>
              Directory source ID
              <input
                required
                name="directory"
                inputMode="numeric"
                maxLength={20}
              />
            </label>
            <label>
              Directory export
              <input required name="directoryFile" type="file" accept=".wsd" />
            </label>
            <label>
              Local source ID
              <input required name="local" inputMode="numeric" maxLength={20} />
            </label>
            <label>
              Account export
              <input required name="localFile" type="file" accept=".wsa" />
            </label>
          </div>
          <label className="identity-consent">
            <input required type="checkbox" name="approved" />
            Both exports and their alias links are approved for this review.
          </label>
          <button type="submit" className="review-save" disabled={pending}>
            {pending ? "Reading…" : "Compare accounts"}
          </button>
          <button
            type="button"
            onClick={() => {
              clear();
              form.current?.reset();
            }}
          >
            Clear files
          </button>
          {error && (
            <p role="alert">
              Check the WSD1 and WSA1 formats, file sizes, scope and distinct
              approved source IDs.
            </p>
          )}
        </form>
      ) : (
        <p className="review-meta">
          Sample data · Explicit links only. No accounts or permissions change.
        </p>
      )}
      {result && (
        <>
          <p className="review-meta">
            Directory {result.directory} · {result.directoryAt}
            <br />
            Local {result.local} · {result.localAt}
          </p>
          {result.partial && (
            <p className="review-flag">
              Partial coverage · Missing evidence is inconclusive.
            </p>
          )}
          <button
            type="button"
            aria-pressed={gaps}
            onClick={() => {
              page(0);
              filter(!gaps);
            }}
          >
            Needs review · {issues.length}
          </button>
          <p role="status" className="review-meta">
            {items.length
              ? offset +
                1 +
                "–" +
                Math.min(items.length, offset + 10) +
                " of " +
                items.length
              : "No matching records"}
          </p>
          {items.slice(offset, offset + 10).map((row) => (
            <div className="review-agent" key={row.alias + "/" + row.account}>
              <strong>
                Directory {row.alias} · Local {row.account} · {row.kind}
              </strong>
              <div className="review-meta">
                {row.directoryStatus ?? "Unobserved"} /{" "}
                {row.localStatus ?? "Unobserved"} · Owner {row.owner}
              </div>
              {row.notes.length > 0 && (
                <div className="review-flag">{row.notes.join(" · ")}</div>
              )}
            </div>
          ))}
          {items.length > 10 && (
            <div className="review-page">
              <button disabled={!offset} onClick={() => page(offset - 10)}>
                Previous
              </button>
              <button
                disabled={offset + 10 >= items.length}
                onClick={() => page(offset + 10)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </details>
  );
}
