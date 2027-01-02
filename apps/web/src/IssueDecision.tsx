import { useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CheckCircle2, RotateCcw, X } from "lucide-react";
import "./caseDecision.css";

export const reasonLabels = {
  verified: "Fix verified",
  recovered: "Service recovered",
  recurring: "Issue recurred",
  investigation: "Further review needed",
};
export type IssueReason = keyof typeof reasonLabels;

export function IssueDecision({
  resolved,
  title,
  environment,
  confirm,
}: {
  resolved: boolean;
  title: string;
  environment: string;
  confirm: (reason: IssueReason) => void;
}) {
  const [open, show] = useState(false);
  const [reason, choose] = useState<IssueReason | null>(null);
  const submitted = useRef(false);
  const action = resolved ? "Reopen" : "Resolve";
  const Icon = resolved ? RotateCcw : CheckCircle2;
  const choices: IssueReason[] = resolved
    ? ["recurring", "investigation"]
    : ["verified", "recovered"];
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (value) {
          submitted.current = false;
          choose(null);
        }
        show(value);
      }}
    >
      <Dialog.Trigger type="button" className="primary">
        <Icon size={15} />
        {action}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay decision-overlay" />
        <Dialog.Content
          className="decision-popup issue-decision"
          data-outcome={resolved ? "Open" : "Resolved"}
          onCloseAutoFocus={(e) => {
            if (submitted.current) e.preventDefault();
          }}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement)
              .querySelector<HTMLInputElement>("input")
              ?.focus({ preventScroll: true });
          }}
        >
          <div className="decision-heading">
            <span className="decision-icon">
              <Icon size={20} />
            </span>
            <Dialog.Title>{action} issue</Dialog.Title>
            <Dialog.Close
              type="button"
              className="icon"
              aria-label="Close confirmation"
            >
              <X size={18} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="decision-context">
            <strong>{title}</strong>
            Sample · {environment} · All releases
            <span className="decision-note">
              This changes the entire issue group. Assignment stays the same.
            </span>
          </Dialog.Description>
          <form
            className="decision"
            onSubmit={(e) => {
              e.preventDefault();
              if (!reason || submitted.current || !choices.includes(reason))
                return;
              submitted.current = true;
              show(false);
              confirm(reason);
            }}
          >
            <fieldset>
              <legend>
                {resolved ? "Reason for reopening" : "Reason for resolution"}
              </legend>
              {choices.map((code) => (
                <label key={code}>
                  <input
                    type="radio"
                    name="reason"
                    required
                    checked={reason === code}
                    onChange={() => choose(code)}
                  />
                  {reasonLabels[code]}
                </label>
              ))}
            </fieldset>
            <div className="confirm-buttons">
              <Dialog.Close className="cancel-decision" type="button">
                Cancel
              </Dialog.Close>
              <button type="submit" className="primary" disabled={!reason}>
                {resolved ? "Confirm reopening" : "Confirm resolution"}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
