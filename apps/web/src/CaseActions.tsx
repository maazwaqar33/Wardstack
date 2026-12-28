import { useRef, useState } from "react";
import {
  ChevronDown,
  History,
  RotateCcw,
  UserPlus,
  Check,
  CheckCheck,
  CircleCheck,
} from "lucide-react";
import { Tip } from "./Primitives";
export type CaseState = "Open" | "Investigating" | "Resolved" | "Dismissed";
export type Decision = { state: CaseState; reason: string; owner?: string };
export type CaseLog = Record<string, Decision[]>;
export type Update = (id: string, entry: Decision) => void;
export function statusOf(log: CaseLog, id: string): CaseState {
  return log[id]?.[0]?.state ?? "Open";
}
export function activeCase(log: CaseLog, id: string) {
  const state = statusOf(log, id);
  return state === "Open" || state === "Investigating";
}

// Only the bundled preview offers sample teammates. No account or API grants are changed.
export const self = "Jordan Davis";
const team = [self, "Sam Rivera", "Mina Chen"];
type Choice = "Resolved" | "Dismissed";

export function CaseActions({
  id,
  history,
  update,
  reviewed,
  toggle,
  inline = false,
}: {
  id: string;
  history: Decision[];
  update: Update;
  reviewed: boolean;
  toggle: () => void;
  inline?: boolean;
}) {
  const current = history[0]?.state ?? "Open";
  const owner = history[0]?.owner;
  const active = current === "Open" || current === "Investigating";
  const [choice, choose] = useState<Choice | null>(null);
  const [reason, setReason] = useState("");
  const action = useRef<HTMLButtonElement | null>(null);
  const reasons =
    choice === "Resolved"
      ? ["Signal recovered", "Cause corrected"]
      : ["Expected activity", "Duplicate", "False positive"];
  function assign(person: string) {
    if (person === owner) return;
    update(
      id,
      person
        ? {
            state: "Investigating",
            owner: person,
            reason: "Assigned to " + person,
          }
        : { state: "Open", reason: "Assignment removed" },
    );
  }
  function propose(state: Choice, button: HTMLButtonElement) {
    requestAnimationFrame(() =>
      button
        .closest("li, .drawer-actions")
        ?.querySelector("form")
        ?.scrollIntoView({ block: "nearest" }),
    );
    action.current = button;
    setReason("");
    choose(state);
  }
  function cancel() {
    choose(null);
    action.current?.focus();
  }
  const controls = (
    <>
      <div className="assignee">
        {active ? (
          <div className="assignment">
            {!owner && (
              <button
                className="take-case"
                onClick={() => assign(self)}
                aria-label={"Assign to me, " + id}
              >
                <UserPlus size={15} />
                Assign to me
              </button>
            )}
            <label className={"choose-owner" + (owner ? " assigned" : "")}>
              {owner && (
                <>
                  <span className="initials" aria-hidden="true">
                    {owner
                      .split(" ")
                      .map((part) => part[0])
                      .join("")}
                  </span>
                  {owner === self ? "You" : owner}
                </>
              )}
              <ChevronDown size={15} />
              <select
                aria-label={"Assignee for " + id}
                value={owner ?? ""}
                onChange={(e) => assign(e.target.value)}
              >
                <option value="">Unassigned</option>
                {team.map((name) => (
                  <option key={name} value={name}>
                    {name}
                    {name === self ? " (you)" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <span className="closed-owner">
            {owner === self ? "You" : (owner ?? "Unassigned")}
          </span>
        )}
      </div>
      <div className="decisions">
        {active ? (
          <>
            {current === "Investigating" && (
              <button
                className="resolve"
                onClick={(e) => propose("Resolved", e.currentTarget)}
              >
                Resolve
              </button>
            )}
            <button
              className="dismiss"
              onClick={(e) => propose("Dismissed", e.currentTarget)}
            >
              Dismiss
            </button>
          </>
        ) : (
          <button
            className="resolve"
            onClick={() =>
              update(id, { state: "Open", reason: "Reopened for review" })
            }
          >
            <RotateCcw size={14} />
            Reopen
          </button>
        )}
      </div>
      <Tip
        label={
          reviewed ? "Undo review" : "Mark reviewed without changing status"
        }
      >
        <button
          className="review-toggle"
          aria-label={(reviewed ? "Undo review for " : "Review ") + id}
          data-reviewed={reviewed}
          onClick={toggle}
        >
          {reviewed ? <CheckCheck size={18} /> : <CircleCheck size={18} />}
          <span>{reviewed ? "Undo" : "Review"}</span>
        </button>
      </Tip>
      {choice && (
        <form
          className="decision"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              cancel();
            }
          }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!reason) return;
            update(id, { state: choice, reason, owner });
            choose(null);
          }}
        >
          <fieldset>
            <legend>
              {choice === "Resolved"
                ? "Reason for resolution"
                : "Reason for dismissal"}{" "}
              · {id}
            </legend>
            {reasons.map((item, i) => (
              <label key={item}>
                <input
                  type="radio"
                  name="reason"
                  autoFocus={i === 0}
                  required
                  checked={reason === item}
                  onChange={() => setReason(item)}
                />
                {item}
              </label>
            ))}
          </fieldset>
          <div className="confirm-buttons">
            <button type="submit" disabled={!reason} className="primary">
              <Check size={15} />
              {choice === "Resolved"
                ? "Confirm resolution"
                : "Confirm dismissal"}
            </button>
            <button type="button" className="link" onClick={cancel}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </>
  );
  if (inline) return controls;
  return (
    <section className="case-review" aria-label="Investigation">
      <div className={"state-label " + current} tabIndex={-1} role="status">
        <i />
        {current}
      </div>
      <div className="drawer-actions">{controls}</div>
      <small>Sample assignments only · No asset changes</small>
      {history.length > 0 && (
        <div className="case-log">
          <h3>
            <History size={16} />
            Activity
          </h3>
          <ol>
            {history.map(({ state, reason }, index) => (
              <li key={history.length - index}>
                <strong>{state}</strong>
                <span>{reason}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
