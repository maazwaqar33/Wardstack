import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, X } from "lucide-react";
import {
  decisionReasons,
  ownerAction,
  ownerTransitions,
  reasons,
  type CaseState,
  type Reason,
} from "./CaseActions";
import "./bulkDecisions.css";

type Selected = {
  id: string;
  version: string;
  title: string;
  context: string;
  assignee?: string;
};
const labels = {
  investigate: "Start review",
  block: "Block review",
  resume: "Resume review",
  resolve: "Resolve",
  dismiss: "Dismiss",
  reopen: "Reopen",
};
const effects = {
  investigate: "Starts review and stops pending acknowledgement escalation.",
  block: "Pauses review. Delivery and evidence collection continue.",
  resume: "Returns blocked incidents to review.",
  resolve:
    "Closes each incident, clears its assignment and stops new delivery attempts.",
  dismiss:
    "Clears assignments and stops new delivery attempts. New matches in each detection window stay dismissed.",
  reopen:
    "Returns incidents to Open without restoring prior assignments or escalation timers.",
};
const statuses = {
  ready: "Ready",
  applied: "Saved",
  unavailable: "Unavailable",
  changed: "Version changed",
  ineligible: "Action unavailable",
  not_attempted: "Not attempted",
  unknown: "Check owner history",
};
type Item = { id: string; version: string; status: keyof typeof statuses };
type Preview = { items: Item[]; preview: string };
export type BulkResult = { id: string; status: keyof typeof statuses };
type Stage = "edit" | "previewing" | "preview" | "saving" | "results";

export function ResultSummary({
  results,
  clear,
  inspect,
  busy,
}: {
  results: BulkResult[];
  clear: () => void;
  inspect: (id: string) => void;
  busy: boolean;
}) {
  const remaining = results.filter((item) => item.status !== "applied");
  return (
    <div className="bulk-report">
      <div>
        <strong role="status">
          Last batch · {results.length - remaining.length} of {results.length}{" "}
          confirmed
        </strong>
        <button type="button" onClick={clear} aria-label="Dismiss results">
          <X size={16} />
        </button>
      </div>
      {remaining.map((item) => (
        <div key={item.id}>
          <small>
            #{item.id} · {statuses[item.status]}
          </small>
          {item.status !== "unavailable" && (
            <button
              type="button"
              disabled={busy}
              aria-label={"Review incident " + item.id}
              onClick={() => inspect(item.id)}
            >
              Review
            </button>
          )}
        </div>
      ))}
      {remaining.length > 0 && (
        <small>Review the latest case and history before trying again.</small>
      )}
    </div>
  );
}

export function BulkDecisions({
  rows,
  state,
  cancel,
  done,
  expired,
}: {
  rows: Selected[];
  state: CaseState;
  cancel: () => void;
  done: (items: BulkResult[]) => void;
  expired: () => void;
}) {
  const choices = ownerTransitions(state);
  const [next, choose] = useState<CaseState>(choices[0]);
  const [reason, pick] = useState<Reason | "">("");
  const [stage, go] = useState<Stage>("edit");
  const [error, fail] = useState("");
  const [plan, setPlan] = useState<Preview>();
  const [results, setResults] = useState<Item[]>([]);
  const [expiredPlan, expire] = useState(false);
  const request = useRef<AbortController | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef<HTMLSelectElement>(null);
  const action = ownerAction(state, next);
  const options: readonly Reason[] =
    next === "Open"
      ? ["review"]
      : next === "In review"
        ? [state === "Blocked" ? "resumed" : "claimed"]
        : reasons[next];
  const selectedReason = options.length === 1 ? options[0] : reason;
  const ready = plan?.items.filter((row) => row.status === "ready").length ?? 0;
  const saved = results.filter((row) => row.status === "applied").length;
  const saving = stage === "saving";
  const editing = stage === "edit";
  const finished = stage === "results";

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (stage !== "preview") return;
    const timer = window.setTimeout(() => expire(true), 120000);
    return () => window.clearTimeout(timer);
  }, [stage]);
  useEffect(() => {
    if (stage === "preview" || stage === "results" || error) {
      title.current?.focus({ preventScroll: true });
      title.current?.closest("[role=dialog]")?.scrollTo(0, 0);
    }
  }, [stage, error]);
  function close() {
    if (saving) return;
    if (finished) done(results);
    else cancel();
  }
  function edit() {
    fail("");
    setPlan(undefined);
    expire(false);
    go("edit");
    requestAnimationFrame(() => first.current?.focus());
  }
  async function submit(apply: boolean) {
    if (
      request.current ||
      !selectedReason ||
      (apply
        ? stage !== "preview" || !plan?.preview || !ready || expiredPlan
        : !editing)
    )
      return;
    const controller = new AbortController();
    request.current = controller;
    go(apply ? "saving" : "previewing");
    fail("");
    const body = apply
      ? plan!.preview
      : rows.map(({ id, version }) => ({
          id,
          version,
          action,
          reason: selectedReason,
        }));
    const timer = window.setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(
        "/v1/incidents/" + (apply ? "apply" : "preview"),
        {
          method: "POST",
          cache: "no-store",
          signal: controller.signal,
          headers: { "X-Wardstack": "1", "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (res.status === 403) {
        expired();
        return;
      }
      if (
        res.status === 429 ||
        (apply && (res.status === 400 || res.status === 409))
      ) {
        edit();
        fail(
          res.status === 429
            ? "Wait one minute and preview again."
            : "Preview expired or session changed. Preview again.",
        );
        return;
      }
      if (!res.ok) throw Error();
      const data = (await res.json()) as Preview;
      if (
        !Array.isArray(data.items) ||
        data.items.length !== rows.length ||
        data.items.some(
          (item, i) =>
            item.id !== rows[i].id ||
            item.version !== rows[i].version ||
            !Object.hasOwn(statuses, item.status) ||
            (apply
              ? item.status === "ready"
              : !["ready", "unavailable", "changed", "ineligible"].includes(
                  item.status,
                )),
        )
      )
        throw Error();
      if (apply) {
        setResults(data.items);
        go("results");
      } else {
        if (
          typeof data.preview !== "string" ||
          Boolean(data.preview) !== data.items.some((i) => i.status === "ready")
        )
          throw Error();
        setPlan(data);
        go("preview");
      }
    } catch {
      if (apply && plan) {
        // The service may have committed part of the selection before the
        // connection ended. Never offer a blind retry of an uncertain batch.
        setResults(
          plan.items.map<Item>((item) =>
            item.status === "ready" ? { ...item, status: "unknown" } : item,
          ),
        );
        fail(
          "Couldn’t confirm the result. Check owner history before repeating any decision.",
        );
        go("results");
      } else {
        edit();
        fail("Couldn’t load a preview. No decisions were submitted.");
      }
    } finally {
      window.clearTimeout(timer);
      request.current = null;
    }
  }
  const items = finished ? results : plan?.items;
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="decision-overlay" />
        <Dialog.Content
          className="decision-popup bulk-dialog"
          data-outcome={next}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            first.current?.focus();
          }}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            if (saving) event.preventDefault();
          }}
          onPointerDownOutside={(event) => event.preventDefault()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <div className="decision-heading">
            <Dialog.Title tabIndex={-1} ref={title}>
              {finished
                ? "Decision results"
                : editing
                  ? "Bulk decision"
                  : saving
                    ? "Saving decisions"
                    : "Review decisions"}
            </Dialog.Title>
            <Dialog.Close
              type="button"
              className="icon"
              aria-label="Close"
              disabled={saving}
            >
              <X size={18} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="decision-context">
            {finished
              ? error
                ? "Review required"
                : saved + " of " + rows.length + " confirmed"
              : stage === "previewing"
                ? "Checking selected incidents…"
                : editing
                  ? rows.length + " selected · " + state
                  : ready +
                    " of " +
                    rows.length +
                    " eligible · " +
                    state +
                    " → " +
                    next}
          </Dialog.Description>
          {error && <p role="alert">{error}</p>}
          {editing ? (
            <>
              <label>
                Decision
                <select
                  ref={first}
                  value={next}
                  onChange={(e) => {
                    choose(e.target.value as CaseState);
                    pick("");
                  }}
                >
                  {choices.map((choice) => (
                    <option key={choice} value={choice}>
                      {labels[ownerAction(state, choice)]}
                    </option>
                  ))}
                </select>
              </label>
              {options.length > 1 && (
                <label>
                  Reason
                  <select
                    value={reason}
                    onChange={(e) => pick(e.target.value as Reason)}
                  >
                    <option value="" disabled>
                      Choose a reason
                    </option>
                    {options.map((code) => (
                      <option key={code} value={code}>
                        {decisionReasons[code]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <small>
                {effects[action]}
                {selectedReason === "duplicate" &&
                  " Dismissal does not link cases."}
              </small>
            </>
          ) : stage === "previewing" ? (
            <div
              role="status"
              aria-label="Checking versions"
              className="skeleton"
            />
          ) : (
            <>
              <strong>
                {labels[action]}
                {options.length > 1 &&
                  selectedReason &&
                  " · " + decisionReasons[selectedReason]}
              </strong>
              {!finished && (
                <small>
                  {effects[action]}{" "}
                  {ready > 0 &&
                    !saving &&
                    !expiredPlan &&
                    "Confirm within two minutes."}
                </small>
              )}
              <ul className="bulk-items">
                {rows.map((row, i) => {
                  const status = items![i].status;
                  return (
                    <li key={row.id}>
                      <div>
                        <b>
                          #{row.id} · {row.title}
                        </b>
                        <span data-result={status}>{statuses[status]}</span>
                      </div>
                      <small>
                        {row.context} · v{row.version}
                        {row.assignee && " · " + row.assignee}
                      </small>
                    </li>
                  );
                })}
              </ul>
              {!finished &&
                !saving &&
                (!ready || expiredPlan || ready !== rows.length) && (
                  <small role="status">
                    {expiredPlan
                      ? "Preview expired. Go back and preview again."
                      : !ready
                        ? "No eligible cases. Refresh the list."
                        : "Only ready incidents will change."}
                  </small>
                )}
              {finished && !error && saved !== rows.length && (
                <small>
                  Choose Done to review skipped cases and uncertain results.
                </small>
              )}
            </>
          )}
          <div className="confirm-buttons">
            {finished ? (
              <button className="primary" type="button" onClick={close}>
                Done
              </button>
            ) : saving ? (
              <span role="status">Saving each decision…</span>
            ) : stage === "preview" ? (
              <>
                <button
                  className="cancel-decision"
                  type="button"
                  onClick={edit}
                >
                  <ArrowLeft size={15} /> Back
                </button>
                {ready === 0 ? (
                  <button
                    className="primary"
                    type="button"
                    onClick={() => done([])}
                  >
                    Refresh list
                  </button>
                ) : (
                  <button
                    className="primary"
                    type="button"
                    disabled={expiredPlan}
                    onClick={() => void submit(true)}
                  >
                    Confirm {labels[action].toLowerCase()} · {ready}
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="cancel-decision"
                  onClick={close}
                >
                  Cancel
                </button>
                <button
                  className="primary"
                  type="button"
                  disabled={!editing || !selectedReason}
                  onClick={() => void submit(false)}
                >
                  Preview
                </button>
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
