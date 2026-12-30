import { useRef, useState, type KeyboardEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import "./caseDecision.css";
import type { Incident } from "./data";
import {
  Ban,
  X,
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
export const decisionReasons = {
  claimed: "Review started",
  resumed: "Review resumed",
  review: "Reopened",
  recovered: "Signal recovered",
  corrected: "Cause corrected",
  expected: "Expected activity",
  duplicate: "Duplicate",
  false_positive: "False positive",
  awaiting_evidence: "Waiting for evidence",
  awaiting_approval: "Waiting for approval",
  dependency: "Waiting on another team",
};
export type Reason = keyof typeof decisionReasons;
export const reasons = {
  Resolved: ["recovered", "corrected"],
  Dismissed: ["expected", "duplicate", "false_positive"],
  Blocked: ["awaiting_evidence", "awaiting_approval", "dependency"],
} as const satisfies Record<string, readonly Reason[]>;
export function ownerTransitions(state: CaseState): readonly CaseState[] {
  return state === "In review"
    ? ["Resolved", "Blocked", "Dismissed"]
    : transitions[state];
}

export function ownerAction(
  state: CaseState,
  next: CaseState,
): "investigate" | "block" | "resume" | "resolve" | "dismiss" | "reopen" {
  switch (next) {
    case "Open":
      return "reopen";
    case "In review":
      return state === "Blocked" ? "resume" : "investigate";
    case "Blocked":
      return "block";
    case "Resolved":
      return "resolve";
    case "Dismissed":
      return "dismiss";
  }
}

type Prompt = keyof typeof reasons;
type Summary = Pick<Incident, "id" | "title" | "asset">;

function Confirmation({
  owner,
  incident,
  choice,
  confirm,
  cancel,
}: {
  owner: boolean;
  incident: Summary;
  choice: Prompt;
  confirm: (reason: Reason) => void;
  cancel: () => void;
}) {
  const [reason, setReason] = useState<Reason | "">("");
  const noun =
    choice === "Blocked"
      ? "blocking review"
      : choice === "Resolved"
        ? "resolution"
        : "dismissal";
  const Icon = icons[choice];
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay decision-overlay" />
        <Dialog.Content
          className="decision-popup"
          data-outcome={choice}
          onKeyDown={(event) => event.stopPropagation()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement)
              .querySelector<HTMLInputElement>("input")
              ?.focus({ preventScroll: true });
          }}
        >
          <div className="decision-heading">
            <span className="decision-icon">
              <Icon size={20} />
            </span>
            <Dialog.Title>
              {choice === "Blocked"
                ? "Block review"
                : labels[choice] + " incident"}
            </Dialog.Title>
            <Dialog.Close className="icon" aria-label="Close confirmation">
              <X size={18} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="decision-context">
            <strong>{incident.title}</strong>
            {incident.id} · {incident.asset}
            {choice === "Blocked" && (
              <span className="decision-note">
                Only review pauses. The incident stays active.
              </span>
            )}
            {owner && reason === "duplicate" && (
              <span className="decision-note">
                Dismissal only. Link duplicates in incident details.
              </span>
            )}
          </Dialog.Description>
          <form
            className="decision"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason) confirm(reason);
            }}
          >
            <fieldset>
              <legend>Reason for {noun}</legend>
              {reasons[choice].map((item) => (
                <label key={item}>
                  <input
                    type="radio"
                    name="reason"
                    required
                    checked={reason === item}
                    onChange={() => setReason(item)}
                  />
                  {decisionReasons[item]}
                </label>
              ))}
            </fieldset>
            <div className="confirm-buttons">
              <Dialog.Close type="button" className="cancel-decision">
                Cancel
              </Dialog.Close>
              <button type="submit" disabled={!reason} className="primary">
                {choice === "Blocked" ? "Block review" : "Confirm " + noun}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function DecisionMenu({
  incident,
  state,
  decide,
  busy = false,
  owner = false,
  undoReview,
}: {
  incident: Summary;
  state: CaseState;
  decide: (state: CaseState, reason: Reason) => void;
  busy?: boolean;
  owner?: boolean;
  undoReview?: () => void;
}) {
  const { id } = incident;
  const Icon = icons[state];
  const canReview = state === "Open" || state === "Blocked";
  const canUndoReview = !!undoReview;
  const choices: readonly CaseState[] = owner
    ? ownerTransitions(state)
    : transitions[state];
  const trigger = useRef<HTMLButtonElement>(null);
  const [choice, choose] = useState<Prompt | null>(null);
  function cancel() {
    choose(null);
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  }
  function select(next: CaseState) {
    if (next === "Resolved" || next === "Dismissed" || next === "Blocked") {
      choose(next);
      return;
    }
    decide(
      next,
      next === "Open" ? "review" : state === "Blocked" ? "resumed" : "claimed",
    );
  }
  const reviewAction = useRef<HTMLDivElement>(null);
  function reviewShortcut(e: KeyboardEvent<HTMLElement>) {
    if (
      canReview &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.repeat &&
      e.key.toLowerCase() === "r"
    ) {
      e.preventDefault();
      // Let the menu handle selection and focus restoration when open.
      if (reviewAction.current) reviewAction.current.click();
      else select("In review");
    }
  }
  if (owner && state === "Blocked") {
    return (
      <button
        type="button"
        className="resume-review"
        aria-label={"Resume review of " + id}
        aria-keyshortcuts="R"
        onKeyDown={reviewShortcut}
        disabled={busy}
        onClick={() => select("In review")}
      >
        <RotateCcw size={15} />
        Resume review
      </button>
    );
  }
  return (
    <>
      <Dropdown.Root modal={false}>
        <Dropdown.Trigger
          className="decision-trigger"
          disabled={busy}
          data-status={state}
          data-decision-id={id}
          ref={trigger}
          aria-label={state + ", decision for " + id}
          aria-keyshortcuts={
            canReview ? "R" : canUndoReview ? "Control+z Meta+z" : undefined
          }
          onKeyDown={(e) => {
            reviewShortcut(e);
            if (
              canUndoReview &&
              (e.ctrlKey || e.metaKey) &&
              !e.shiftKey &&
              e.key.toLowerCase() === "z"
            ) {
              e.preventDefault();
              undoReview?.();
            }
          }}
        >
          <Icon size={15} />
          {state}
          <ChevronDown size={14} />
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content
            className="decision-options"
            aria-label={"Decision for " + id}
            align="end"
            sideOffset={6}
            collisionPadding={{
              top: 10,
              right: 10,
              left: 10,
              bottom: matchMedia("(max-width:710px)").matches ? 76 : 10,
            }}
            loop
            onKeyDown={reviewShortcut}
            onCloseAutoFocus={(event) => {
              if (choice) event.preventDefault();
            }}
          >
            {choices.map((next) => {
              const Action = next === "Open" ? RotateCcw : icons[next];
              return (
                <Dropdown.Item
                  ref={next === "In review" ? reviewAction : undefined}
                  data-outcome={next}
                  key={next}
                  onSelect={() => select(next)}
                >
                  <Action size={16} />
                  {state === "Blocked"
                    ? "Resume review"
                    : owner && next === "In review"
                      ? "Start review"
                      : labels[next]}
                  {next === "In review" && <kbd aria-hidden="true">R</kbd>}
                </Dropdown.Item>
              );
            })}
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
      {choice && (
        <Confirmation
          owner={owner}
          incident={incident}
          choice={choice}
          cancel={cancel}
          confirm={(reason) => {
            choose(null);
            decide(choice, reason);
          }}
        />
      )}
    </>
  );
}

export function CaseActions({
  incident,
  history,
  update,
  inline = false,
}: {
  incident: Incident;
  history: Decision[];
  update: Update;
  inline?: boolean;
}) {
  const { id } = incident;
  const state = history[0]?.state ?? "Open";
  const canUndoReview =
    state === "In review" && history[1]?.state !== "Blocked";
  function undoReview() {
    if (canUndoReview) update(id, { state: "Open", reason: "Review undone" });
  }
  const control = (
    <DecisionMenu
      incident={incident}
      state={state}
      undoReview={canUndoReview ? undoReview : undefined}
      decide={(next, code) =>
        update(id, { state: next, reason: decisionReasons[code] })
      }
    />
  );
  if (inline) return control;
  return (
    <section className="case-review" aria-label="Incident decision">
      <div className="drawer-actions">
        <h3>Decision</h3>
        {control}
      </div>
      {state === "Blocked" && (
        <p>{history[0]?.reason}. The incident remains active.</p>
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
