import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  Ban,
  Check,
  ChevronDown,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleX,
  History,
  RotateCcw,
} from "lucide-react";

const icons = {
  Open: Circle,
  "In review": CircleDashed,
  Blocked: Ban,
  Resolved: CircleCheck,
  Dismissed: CircleX,
};
export type CaseState = keyof typeof icons;
export type Decision = { state: CaseState; reason: string };
export type CaseLog = Record<string, Decision[]>;
export type Update = (id: string, entry: Decision) => void;
export function statusOf(log: CaseLog, id: string): CaseState {
  return log[id]?.[0]?.state ?? "Open";
}
export function activeCase(log: CaseLog, id: string) {
  const state = statusOf(log, id);
  return state !== "Dismissed" && state !== "Resolved";
}

const transitions = {
  Open: ["In review", "Dismissed"],
  "In review": ["Resolved", "Blocked"],
  Blocked: ["In review"],
  Resolved: ["Open"],
  Dismissed: ["Open"],
} as const satisfies Record<CaseState, readonly CaseState[]>;
const labels = {
  Open: "Reopen",
  "In review": "Review",
  Resolved: "Resolve",
  Blocked: "Blocked",
  Dismissed: "Dismiss",
};
const reasons = {
  Resolved: ["Signal recovered", "Cause corrected"],
  Dismissed: ["Expected activity", "Duplicate", "False positive"],
};
type Closing = keyof typeof reasons;

function Confirmation({
  id,
  choice,
  confirm,
  cancel,
}: {
  id: string;
  choice: Closing;
  confirm: (reason: string) => void;
  cancel: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [reason, setReason] = useState("");
  const noun = choice === "Resolved" ? "resolution" : "dismissal";
  useLayoutEffect(() => {
    form.current?.querySelector("input")?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <form
      className="decision"
      ref={form}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          cancel();
        }
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (reason) confirm(reason);
      }}
    >
      <fieldset>
        <legend>
          Reason for {noun} · {id}
        </legend>
        {reasons[choice].map((item) => (
          <label key={item}>
            <input
              type="radio"
              name="reason"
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
          Confirm {noun}
        </button>
        <button type="button" className="link" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function CaseActions({
  id,
  history,
  update,
  inline = false,
}: {
  id: string;
  history: Decision[];
  update: Update;
  inline?: boolean;
}) {
  const state = history[0]?.state ?? "Open";
  const Icon = icons[state];
  const canUndoReview =
    state === "In review" && history[1]?.state !== "Blocked";
  function undoReview() {
    if (canUndoReview) update(id, { state: "Open", reason: "Review undone" });
  }
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const [expanded, setExpanded] = useState(false);
  const [choice, choose] = useState<Closing | null>(null);

  const startAtEnd = useRef(false);
  useLayoutEffect(() => {
    if (!expanded || !menu.current) return;
    const option = startAtEnd.current ? "button:last-child" : "button";
    menu.current
      .querySelector<HTMLButtonElement>(option)
      ?.focus({ preventScroll: true });
    menu.current.scrollIntoView({ block: "nearest" });
  }, [expanded]);

  useEffect(() => {
    if (!expanded && !choice) return;
    // Let an adjacent row receive the click before collapsing this row.
    function outside(event: MouseEvent) {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        target.closest(".case-decision")?.contains(trigger.current)
      )
        return;
      setExpanded(false);
      if (target.closest(".decision-trigger")) choose(null);
    }
    document.addEventListener("click", outside, true);
    return () => document.removeEventListener("click", outside, true);
  }, [expanded, choice]);

  function cancel() {
    setExpanded(false);
    choose(null);
    trigger.current?.focus({ preventScroll: true });
  }
  function select(next: CaseState) {
    setExpanded(false);
    if (next === "Resolved" || next === "Dismissed") {
      choose(next);
      return;
    }
    const reason =
      next === "Blocked"
        ? "Review paused"
        : next === "Open"
          ? "Reopened"
          : state === "Blocked"
            ? "Review resumed"
            : "Review started";
    update(id, { state: next, reason });
  }
  const control = (
    <>
      <div
        className="case-decision"
        onBlur={(e) => {
          if (
            !e.currentTarget.contains(e.relatedTarget) &&
            e.relatedTarget?.matches(":focus-visible")
          )
            setExpanded(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            cancel();
            return;
          }
          const forward = e.key === "ArrowDown" || e.key === "ArrowRight";
          if (!forward && e.key !== "ArrowUp" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const options = Array.from(
            menu.current?.querySelectorAll("button") ?? [],
          );
          if (!options.length) {
            startAtEnd.current = !forward;
            choose(null);
            setExpanded(true);
            return;
          }
          const current = options.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          options[
            (current + (forward ? 1 : -1) + options.length) % options.length
          ].focus();
        }}
      >
        <button
          className="decision-trigger"
          data-state={state}
          data-decision-id={id}
          ref={trigger}
          aria-label={state + ", decision for " + id}
          aria-expanded={expanded}
          aria-keyshortcuts={canUndoReview ? "Control+z Meta+z" : undefined}
          onKeyDown={(e) => {
            if (
              canUndoReview &&
              (e.ctrlKey || e.metaKey) &&
              !e.shiftKey &&
              e.key.toLowerCase() === "z"
            ) {
              e.preventDefault();
              undoReview();
            }
          }}
          aria-controls={expanded ? menuId : undefined}
          onClick={() => {
            choose(null);
            startAtEnd.current = false;
            setExpanded(!expanded);
          }}
        >
          <Icon size={15} />
          {state}
          <ChevronDown size={14} />
        </button>
        {expanded && (
          <div
            className="decision-options"
            role="group"
            aria-label={"Decision for " + id}
            id={menuId}
            ref={menu}
          >
            {transitions[state].map((next) => {
              const Action = next === "Open" ? RotateCcw : icons[next];
              return (
                <button key={next} onClick={() => select(next)}>
                  <Action size={16} />
                  {state === "Blocked" ? "Resume review" : labels[next]}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {choice && (
        <Confirmation
          id={id}
          choice={choice}
          cancel={cancel}
          confirm={(reason) => update(id, { state: choice, reason })}
        />
      )}
    </>
  );
  if (inline) return control;
  return (
    <section className="case-review" aria-label="Incident decision">
      <div className="drawer-actions">
        <h3>Decision</h3>
        {control}
      </div>
      {state === "Blocked" && (
        <p>Review is paused. The incident remains active.</p>
      )}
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
                {index === 0 && canUndoReview && (
                  <button className="link undo-review" onClick={undoReview}>
                    Undo review
                  </button>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
