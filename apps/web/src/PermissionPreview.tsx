import { useEffect, useRef, useState } from "react";
import type { reconcileRoles } from "./roleSnapshot";
import { validAlias } from "./grants";
type Result = ReturnType<typeof reconcileRoles>;
type Row = Result["rows"][number];

const safeguards = [
  [
    "protection",
    "Outside protected and emergency accounts",
    "Protected account or status unknown",
  ],
  [
    "admin",
    "Another verified administrator remains",
    "Last-admin risk unresolved",
  ],
  [
    "continuity",
    "Service continuity checked with the owner",
    "Service continuity unconfirmed",
  ],
  [
    "fresh",
    "Current grant and version independently rechecked",
    "Current grant unconfirmed",
  ],
  [
    "conflict",
    "No conflicting proposal or decision",
    "Conflict check unresolved",
  ],
  [
    "recovery",
    "Recovery plan and verification window reviewed",
    "Recovery not established",
  ],
] as const;
function restrictions(row: Row, reports: Result["reports"], now: number) {
  const issues: string[] = [];
  const evidence = reports.filter(
    (item) => item.source === row.target || item.source === "Directory",
  );
  if (evidence.some((item) => !item.complete))
    issues.push("Incomplete reports");
  if (evidence.some((item) => Date.parse(item.time) > now))
    issues.push("Report time ahead of review");
  if (!row.actual || row.actual.via !== "direct")
    issues.push("No confirmed direct assignment");
  if (!row.actual || row.actual.owner === "-") issues.push("Missing owner");
  if (
    row.expected &&
    (row.expected.owner !== row.actual?.owner ||
      row.expected.via !== row.actual?.via)
  )
    issues.push("Resolve owner or assignment path differences first");
  return issues;
}
function assess(data: FormData, row: Row) {
  const read = (id: string) => String(data.get(id) ?? "").trim();
  const requester = read("requester"),
    reviewer = read("reviewer"),
    decision = read("decision"),
    recovery = read("plan");
  const issues: string[] = [];
  if (!validAlias(requester)) issues.push("Missing requester alias");
  if (
    !validAlias(reviewer) ||
    [row.identity, requester, row.actual?.owner].includes(reviewer)
  )
    issues.push("Independent reviewer required");
  if (!validAlias(decision) || read("approval") !== "approved")
    issues.push("No matching approval record");
  if (!validAlias(recovery)) issues.push("Missing recovery reference");
  for (const [id, , issue] of safeguards) if (!data.has(id)) issues.push(issue);
  return issues;
}
function Preview({
  row,
  reports,
  cancel,
}: {
  row: Row;
  reports: Result["reports"];
  cancel: () => void;
}) {
  const [started] = useState(() => ({
    wall: Date.now(),
    tick: performance.now(),
  }));
  const [expired, expire] = useState(false);
  const [action, choose] = useState("pause");
  const [result, report] = useState<string[] | null>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const expiry = started.wall + 300000;
  const outOfTime = () =>
    Date.now() >= expiry ||
    Date.now() < started.wall ||
    performance.now() - started.tick >= 300000;
  useEffect(() => {
    function check() {
      if (outOfTime()) expire(true);
    }
    const timeout = setTimeout(
      () => expire(true),
      Math.max(0, expiry - Date.now()),
    );
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", check);
    };
  }, [started]);
  useEffect(() => {
    if (expired) cancelButton.current?.focus();
  }, [expired]);
  const blocks = restrictions(row, reports, started.wall);
  return (
    <div
      className="permission-preview"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          cancel();
        }
      }}
    >
      <strong>Preview only · Execution disabled</strong>
      <div className="review-meta">
        Directory {reports.find((item) => item.source === "Directory")?.id} ·{" "}
        {row.target} source{" "}
        {reports.find((item) => item.source === row.target)?.id} · Owner{" "}
        {row.actual?.owner ?? "unknown"}
      </div>
      {expired ? (
        <p role="status">
          Preview expired. Open a new preview and recheck the evidence.
        </p>
      ) : (
        <>
          <label>
            Proposed change
            <select
              value={action}
              onChange={(event) => {
                choose(event.target.value);
                report(null);
              }}
            >
              <option value="pause">Suspend this grant for 15 minutes</option>
              <option value="remove">Remove this grant</option>
            </select>
          </label>
          <p>
            {action === "pause"
              ? "The identity could lose access temporarily. Confirm the expiry and verify restoration with the owner."
              : "The identity could lose access until a separate authorized restoration. Check dependencies and the approved recovery plan."}{" "}
            Other access paths may remain.
          </p>
          <p className="review-meta">
            Preview expires {new Date(expiry).toLocaleTimeString()}. Cancelling
            this preview discards the local assessment only.
          </p>
          {blocks.length ? (
            <div className="review-flag">Hold · {blocks.join(" · ")}</div>
          ) : (
            <form
              key={action}
              onChange={() => report(null)}
              onSubmit={(event) => {
                event.preventDefault();
                if (outOfTime()) {
                  expire(true);
                  return;
                }
                report(assess(new FormData(event.currentTarget), row));
              }}
            >
              <p>
                Use aliases from an approved record for this exact scope, grant
                version, action and duration. Reviewers must be independent of
                the requester, owner and affected identity.
              </p>
              <div className="identity-files">
                {[
                  ["requester", "Requester"],
                  ["reviewer", "Reviewer"],
                  ["decision", "Decision record"],
                  ["plan", "Recovery plan"],
                ].map(([id, label]) => (
                  <label key={id}>
                    {label} alias
                    <input
                      name={id}
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={20}
                    />
                  </label>
                ))}
              </div>
              <label>
                External decision
                <select name="approval" defaultValue="unknown">
                  <option value="unknown">Pending or unknown</option>
                  <option value="approved">Approval reported</option>
                  <option value="rejected">Rejected or withdrawn</option>
                </select>
              </label>
              {safeguards.map(([id, label]) => (
                <label key={id} className="identity-consent">
                  <input type="checkbox" name={id} />
                  {label}
                </label>
              ))}
              <button className="review-save">Check proposal</button>
              {result && (
                <div
                  role="status"
                  className={result.length ? "review-flag" : "review-meta"}
                >
                  {result.length
                    ? "Hold · " + result.join(" · ")
                    : "Reported checks complete. Verify decision authority and evidence independently. No approval issued or access changed."}
                </div>
              )}
            </form>
          )}
        </>
      )}
      <button ref={cancelButton} type="button" onClick={cancel}>
        Cancel preview
      </button>
    </div>
  );
}
export function PermissionPreview({
  row,
  reports,
}: {
  row: Row;
  reports: Result["reports"];
}) {
  const [open, toggle] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = () => {
    toggle(false);
    trigger.current?.focus();
  };
  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-label={
          "Preview change for identity " +
          row.identity +
          " " +
          row.target +
          " resource " +
          row.resource +
          " role " +
          row.role
        }
        onClick={() => toggle(!open)}
      >
        Preview change
      </button>
      {open && <Preview row={row} reports={reports} cancel={cancel} />}
    </>
  );
}
