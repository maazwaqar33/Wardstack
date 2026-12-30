import { ChevronDown } from "lucide-react";
import { type Assessment, type Finding } from "./inventoryRules";
import "./inventoryRules.css";

function statusText(f: Finding) {
  return f.transition ?? f.current.status;
}
function info(f: Finding) {
  const s = f.current.status;
  if (s === "Unknown")
    return "Wait for a fresh heartbeat with this reading before deciding.";
  if (s === "Partial")
    return "Review the observation window and collection rate before deciding.";
  if (s === "Not applicable") return "Refresh after the next heartbeat.";
  return s === "Fail" ? f.rule.action : f.rule.verify;
}
export function Findings({
  assessment,
  threshold,
}: {
  assessment: Assessment;
  threshold?: number;
}) {
  const { findings, reference } = assessment;
  const failures = findings.filter((f) => f.current.status === "Fail").length;
  return (
    <div
      className="inventory-rules"
      role="group"
      aria-label="Inventory assessment"
    >
      <div className="checks-title">
        <strong>Assessment</strong>
        <span>
          {failures
            ? failures + " failed"
            : findings.filter((f) => f.current.status === "Pass").length +
              " of " +
              findings.length +
              " passed"}
        </span>
      </div>
      {findings.map((f) => {
        const { rule, current, prior } = f;
        const isMeasured =
          current.status === "Pass" || current.status === "Fail";
        return (
          <details key={rule.code}>
            <summary>
              <span>{rule.label}</span>
              <span className="rule-outcome" data-state={current.status}>
                {statusText(f)}
              </span>
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div className="rule-evidence">
              <div className="rule-line">
                {rule.code} v{rule.version} · {rule.severity} risk
              </div>
              <div>{rule.applies}</div>
              {rule.key !== "cpu" && threshold !== undefined && (
                <div>Minimum available · {threshold}%</div>
              )}
              {rule.key === "cpu" && reference && isMeasured && (
                <div>
                  Reference · {reference.linux_arch} · {reference.logical_cpus}{" "}
                  CPUs · Rev {reference.revision}
                </div>
              )}
              {prior && (
                <div>
                  Earlier · {prior.status} · {prior.evidence} · Rev{" "}
                  {prior.revision}
                </div>
              )}
              <div className="rule-current">
                {current.status} · {current.evidence}
                {current.revision && " · Rev " + current.revision}
              </div>
              <div>
                Confidence ·{" "}
                {isMeasured
                  ? "High for this reading"
                  : current.status === "Partial"
                    ? "Limited"
                    : "Unrated"}
              </div>
              <div>Owner · {rule.owner}</div>
              {current.status === "Fail" && <div>{rule.risk}</div>}
              <div className="rule-guidance">{info(f)}</div>
              {current.status === "Fail" && <div>{rule.verify}</div>}
            </div>
          </details>
        );
      })}
      <div className="inventory-note">
        Read-only · Changes compare separate readings. Confirm the cause with
        the service owner.
      </div>
    </div>
  );
}
