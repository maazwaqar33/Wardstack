import { useRef, useState, type FormEvent } from "react";
import { ListChecks } from "lucide-react";
import { PermissionPreview } from "./PermissionPreview";
import { maxSize, type Scope } from "./grants";
import { reconcileRoles, sources, type RoleSources } from "./roleSnapshot";

function sampleRoles() {
  const common = "8,21,32,2026-12-28T09:00:00Z,";
  return reconcileRoles(
    { workspace: "1", location: "1" },
    {
      Directory: {
        id: "8",
        text:
          "WSR1,1,1,Directory," +
          common +
          "complete,3\n11,Application,4,3,24,direct\n12,Database,5,3,23,inherited\n13,Database,6,7,24,direct",
      },
      Application: {
        id: "21",
        text:
          "WSR1,1,1,Application," +
          common +
          "complete,2\n11,Application,4,3,24,direct\n11,Application,4,2,-,direct",
      },
      Database: {
        id: "32",
        text:
          "WSR1,1,1,Database," +
          common +
          "partial,1\n12,Database,5,3,24,direct",
      },
    },
  );
}
type Result = ReturnType<typeof reconcileRoles>;
function assignment(record: Result["rows"][number]["actual"]) {
  return !record
    ? "Unobserved"
    : (record.owner === "-" ? "Owner unknown" : "Owner " + record.owner) +
        " · " +
        record.via;
}
function RoleResults({ result }: { result: Result }) {
  const [filter, choose] = useState("All");
  const [offset, page] = useState(0);
  const [alias, search] = useState("");
  const matching = result.rows.filter(
    (row) => !alias || row.identity === alias,
  );
  const views = [
    { label: "All", items: matching },
    {
      label: "Needs review",
      items: matching.filter((row) => row.issues.length),
    },
    ...sources.slice(1).map((label) => ({
      label,
      items: matching.filter((row) => row.target === label),
    })),
  ];
  const items = views.find((view) => view.label === filter)!.items;
  return (
    <>
      {result.reports.map((report) => (
        <div key={report.source} className="review-meta">
          {report.source} {report.id} · {report.time} · {report.count}{" "}
          assignments · {report.complete ? "Complete" : "Partial"}
        </div>
      ))}
      {result.reports.some((report) => !report.complete) && (
        <p className="review-flag">
          Partial coverage · Missing records may still exist.
        </p>
      )}
      <label>
        Directory identity
        <input
          value={alias}
          onChange={(event) => {
            search(event.currentTarget.value.trim());
            page(0);
          }}
          inputMode="numeric"
          maxLength={20}
          placeholder="All aliases"
        />
      </label>
      <div role="group" aria-label="Filter role assignments">
        {views.map((view) => (
          <button
            key={view.label}
            type="button"
            aria-pressed={view.label === filter}
            onClick={() => {
              choose(view.label);
              page(0);
            }}
          >
            {view.label} · {view.items.length}
          </button>
        ))}
      </div>
      <p className="review-meta" role="status">
        {items.length
          ? offset +
            1 +
            "–" +
            Math.min(offset + 10, items.length) +
            " of " +
            items.length +
            " assignments"
          : "No matching assignments"}
      </p>
      {items.slice(offset, offset + 10).map((row) => (
        <div
          key={filter + "/" + alias + "/" + row.key}
          className="review-agent"
        >
          <strong>
            Identity {row.identity} · {row.target} resource {row.resource} ·
            Role {row.role}
          </strong>
          <div className="review-meta">
            Directory · {assignment(row.expected)}
          </div>
          <div className="review-meta">
            {row.target} · {assignment(row.actual)}
          </div>
          {row.issues.length ? (
            <div className="review-flag">{row.issues.join(" · ")}</div>
          ) : (
            <div className="review-meta">Reported assignments match</div>
          )}
          {row.actual && (
            <PermissionPreview row={row} reports={result.reports} />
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
  );
}
export function RoleReview({ scope }: { scope?: Scope }) {
  const [open, toggle] = useState(false);
  const [result, show] = useState<Result | null>(() =>
    scope ? null : sampleRoles(),
  );
  const [state, setState] = useState<"ready" | "reading" | "error">("ready");
  const generation = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const consent = useRef<HTMLInputElement>(null);
  function clear() {
    generation.current++;
    setState("ready");
    show(null);
  }
  async function read(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scope || !consent.current?.checked) return;
    clear();
    const id = generation.current;
    const data = new FormData(event.currentTarget);
    setState("reading");
    try {
      const inputs = {} as RoleSources;
      for (const source of sources) {
        const file = data.get(source);
        if (!(file instanceof File) || !file.size || file.size > maxSize)
          throw Error();
        inputs[source] = {
          id: String(data.get(source + "ID")),
          text: await file.text(),
        };
        if (generation.current !== id) return;
      }
      show(reconcileRoles(scope, inputs));
      setState("ready");
    } catch {
      if (generation.current === id) setState("error");
    }
  }
  return (
    <details
      className="grant-review"
      onToggle={(event) => {
        toggle(event.currentTarget.open);
        if (!event.currentTarget.open && scope) form.current?.reset();
      }}
    >
      <summary>
        <ListChecks size={16} />
        Application and database roles
      </summary>
      <p className="review-meta">
        {scope
          ? "Workspace " + scope.workspace + " · Location " + scope.location
          : "Sample data"}{" "}
        · Compare reported assignments only. No permissions change.
      </p>
      {scope && (
        <form
          ref={form}
          onReset={clear}
          onSubmit={read}
          onChange={(event) => {
            clear();
            if (consent.current && event.nativeEvent.target !== consent.current)
              consent.current.checked = false;
          }}
        >
          <div className="review-meta">
            Choose three approved WSR1 exports, up to 1 MiB each. Files stay in
            this tab.
          </div>
          {sources.map((source) => (
            <div key={source} className="identity-files">
              <label>
                {source} source ID
                <input
                  required
                  name={source + "ID"}
                  inputMode="numeric"
                  maxLength={20}
                />
              </label>
              <label>
                {source} export
                <input required name={source} type="file" accept=".wsr" />
              </label>
            </div>
          ))}
          <label className="identity-consent">
            <input type="checkbox" required ref={consent} />
            These exports and their shared identity, role, resource and owner
            aliases are approved for comparison.
          </label>
          <button
            className="review-save"
            disabled={state === "reading"}
            type="submit"
          >
            {state === "reading" ? "Reading…" : "Compare roles"}
          </button>
          <button type="reset">Clear files</button>
          {state === "error" && (
            <p role="alert">
              Check WSR1 format, file sizes, workspace, location, distinct
              source IDs and duplicate assignments.
            </p>
          )}
        </form>
      )}
      {open && result && <RoleResults result={result} />}
    </details>
  );
}
