import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { incidentNumber } from "./IncidentSearch";

export function IncidentNumber({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<"ready" | "copying" | "copied" | "manual">(
    "ready",
  );
  const reference = "#" + id;
  useEffect(() => {
    if (state !== "copied") return;
    const timer = window.setTimeout(() => setState("ready"), 2200);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy() {
    if (state === "copying" || state === "copied") return;
    setState("copying");
    try {
      await navigator.clipboard.writeText(reference);
      setState("copied");
    } catch {
      setState("manual");
    }
  }

  const copied = state === "copied";
  const Icon = copied ? Check : Copy;
  return (
    <div className="incident-reference" id={"incident-reference-" + id}>
      {id && incidentNumber(reference) === id && (
        <button
          type="button"
          title="Copy incident number"
          aria-label={"Copy incident " + reference}
          aria-disabled={state === "copying" || copied}
          data-copied={copied}
          onClick={copy}
        >
          <Icon size={14} aria-hidden="true" />
          <span>{reference}</span>
        </button>
      )}
      <span>{children}</span>
      <span
        role="status"
        className={state === "manual" ? "copy-manual" : "copy-status"}
      >
        {copied && "Copied " + reference}
        {state === "manual" && (
          <>
            Copy the number manually.
            <input
              readOnly
              aria-label="Incident number to copy"
              value={reference}
              onFocus={(event) => event.currentTarget.select()}
            />
          </>
        )}
      </span>
    </div>
  );
}
