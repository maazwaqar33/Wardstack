import { useRef, useState } from "react";
import { Check, CircleDot, History, RotateCcw, UserRound } from "lucide-react";
import { Tip } from "./Primitives";

export type CaseState = "Open" | "Investigating" | "Resolved" | "Dismissed";
export type Decision = { state: CaseState; reason: string };
export type CaseLog = Record<string, Decision[]>;
export function statusOf(log: CaseLog, id: string): CaseState {
  return log[id]?.[0]?.state ?? "Open";
}
export function activeCase(log: CaseLog, id: string) {
  const state = statusOf(log, id);
  return state === "Open" || state === "Investigating";
}
export function CaseActions({
  history,
  update,
  reviewed,
  toggle,
}: {
  history: Decision[];
  update: (entry: Decision) => void;
  reviewed: boolean;
  toggle: () => void;
}) {
  const current = history[0]?.state ?? "Open";
  const [choice, setChoice] = useState<"Dismissed" | "Resolved" | null>(null);
  const [reason, setReason] = useState("");
  const status = useRef<HTMLDivElement>(null);
  const reasons =
    choice === "Resolved"
      ? ["Signal recovered", "Cause corrected"]
      : ["Expected activity", "Duplicate", "False positive"];
  function decide(state: CaseState, why: string) {
    update({ state, reason: why });
    setChoice(null);
    setReason("");
    status.current?.focus();
  }
  const active = current === "Open" || current === "Investigating";
  return (
    <section className="case-review" aria-label="Investigation">
      <div
        className="case-state"
        ref={status}
        tabIndex={-1}
        role="status"
        aria-atomic="true"
      >
        <CircleDot size={15} />
        {current}
        {current === "Investigating" && (
          <span>
            <UserRound size={14} />
            Assigned to you
          </span>
        )}
      </div>
      <p>
        {current === "Open"
          ? "Take ownership to investigate, or dismiss a known issue."
          : current === "Investigating"
            ? "Check the evidence and confirm recovery before resolving."
            : history[0].reason}
      </p>
      {choice ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (reason) decide(choice, reason);
          }}
        >
          <fieldset>
            <legend>
              {choice === "Resolved"
                ? "Reason for resolution"
                : "Reason for dismissal"}
            </legend>
            {reasons.map((item, i) => (
              <label key={item}>
                <input
                  type="radio"
                  name="reason"
                  required
                  autoFocus={i === 0}
                  checked={reason === item}
                  onChange={() => setReason(item)}
                />
                {item}
              </label>
            ))}
          </fieldset>
          <div className="case-buttons">
            <button className="primary" disabled={!reason}>
              {choice === "Resolved"
                ? "Confirm resolution"
                : "Confirm dismissal"}
            </button>
            <button
              className="link"
              type="button"
              onClick={() => {
                setReason("");
                setChoice(null);
                status.current?.focus();
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="case-buttons">
          {active ? (
            <>
              <button
                className="primary"
                onClick={() =>
                  current === "Open"
                    ? decide("Investigating", "Claimed by you")
                    : setChoice("Resolved")
                }
              >
                {current === "Open" ? "Start investigation" : "Resolve"}
              </button>
              <button className="link" onClick={() => setChoice("Dismissed")}>
                Dismiss
              </button>
            </>
          ) : (
            <button
              className="primary"
              onClick={() => decide("Open", "Reopened for review")}
            >
              <RotateCcw size={14} />
              Reopen case
            </button>
          )}
        </div>
      )}
      <div className="case-meta">
        <Tip label="A personal review mark leaves the case status unchanged">
          <button className="link" onClick={toggle}>
            <Check size={15} />
            {reviewed ? "Undo review" : "Mark reviewed"}
          </button>
        </Tip>
        <span>Preview only · No asset changes</span>
      </div>
      {history.length > 0 && (
        <div className="case-log">
          <h3>
            <History size={15} />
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
