import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ChevronDown, CircleCheck, Flag } from "lucide-react";
import type { History } from "./Inventory";
import type { Assessment } from "./inventoryRules";
import "./inventoryDecisions.css";

type Choice = "reviewed" | "follow_up";
type Outcome = "Pass" | "Fail" | "Unknown";
export type SavedAssessment = {
  operator?: string;
  revision: string;
  reference_revision?: string;
  observed_at: string;
  decided_at: string;
  expires_at: string;
  decision: Choice;
  threshold_percent: number;
  cpu_version: number;
  memory_version: number;
  spool_version: number;
  cpu_result: Outcome | "Not applicable";
  memory_result: Outcome;
  spool_result: Outcome;
};

export function validDecision(d: SavedAssessment) {
  const id = (s: string) => typeof s === "string" && /^[1-9]\d{0,19}$/.test(s);
  const outcomes = ["Pass", "Fail", "Unknown"];
  return (
    id(d?.revision) &&
    (d.operator === undefined ||
      (typeof d.operator === "string" &&
        /^[a-z0-9][a-z0-9._-]{2,63}$/.test(d.operator))) &&
    (d.reference_revision === undefined || id(d.reference_revision)) &&
    (d.decision === "reviewed" || d.decision === "follow_up") &&
    [d.decided_at, d.observed_at, d.expires_at].every(
      (s) => typeof s === "string" && Number.isFinite(Date.parse(s)),
    ) &&
    Date.parse(d.expires_at) > Date.parse(d.decided_at) &&
    [
      d.cpu_version,
      d.memory_version,
      d.spool_version,
      d.threshold_percent,
    ].every((v) => Number.isSafeInteger(v) && v > 0) &&
    d.threshold_percent <= 100 &&
    (outcomes.includes(d.cpu_result) || d.cpu_result === "Not applicable") &&
    outcomes.includes(d.memory_result) &&
    outcomes.includes(d.spool_result)
  );
}

export function decisionRequest(
  assessment: Assessment,
  threshold: number,
  decision: Choice,
) {
  const [cpu, memory, spool] = assessment.findings;
  return {
    source: assessment.source,
    revision: cpu.current.revision,
    reference_revision: ["Pass", "Fail"].includes(cpu.current.status)
      ? assessment.reference?.revision
      : undefined,
    decision,
    threshold_percent: threshold,
    cpu_version: cpu.rule.version,
    memory_version: memory.rule.version,
    spool_version: spool.rule.version,
    cpu_result: cpu.current.status,
    memory_result: memory.current.status,
    spool_result: spool.current.status,
  };
}

function stamp(value: string) {
  return (
    <time dateTime={value}>
      {new Date(value).toISOString().slice(0, 19).replace("T", " ")} UTC
    </time>
  );
}

function label(d: SavedAssessment) {
  return d.decision === "reviewed" ? "Reviewed" : "Flagged for follow-up";
}

export function InventoryDecisions({
  readOnly,
  history,
  saving,
  pending,
  error,
  onOpen,
  onSave,
}: {
  readOnly: boolean;
  history: History;
  saving: boolean;
  pending: boolean;
  error: string;
  onOpen: (open: boolean) => void;
  onSave: (decision: Choice) => void;
}) {
  const latest = history.versions[0];
  const decisions = history.decisions;
  const assessment = history.assessment;
  if (!decisions || !assessment) return null;
  const saved = decisions.find((d) => d.revision === latest?.latest_revision);
  const age = latest
    ? Date.parse(assessment.assessed_at) - Date.parse(latest.last_observed)
    : NaN;
  const ready =
    latest?.latest_revision && !history.partial && age >= -5000 && age < 120000;
  return (
    <>
      {latest && (!readOnly || saved) && (
        <div className="inventory-decision">
          {saved ? (
            <span role="status" data-choice={saved.decision}>
              {label(saved)} · Rev {saved.revision}
            </span>
          ) : !ready ? (
            <span>
              Refresh with a fresh, complete reading to record a decision.
            </span>
          ) : (
            <>
              <Dropdown.Root onOpenChange={onOpen}>
                <Dropdown.Trigger disabled={pending || saving || !!error}>
                  {saving ? "Saving…" : "Record decision"}{" "}
                  <ChevronDown size={16} aria-hidden />
                </Dropdown.Trigger>
                <Dropdown.Portal>
                  <Dropdown.Content
                    className="inventory-menu"
                    align="start"
                    sideOffset={4}
                    collisionPadding={12}
                  >
                    <Dropdown.Item onSelect={() => onSave("reviewed")}>
                      <CircleCheck size={16} aria-hidden />
                      Mark reviewed
                    </Dropdown.Item>
                    <Dropdown.Item onSelect={() => onSave("follow_up")}>
                      <Flag size={16} aria-hidden />
                      Flag for follow-up
                    </Dropdown.Item>
                  </Dropdown.Content>
                </Dropdown.Portal>
              </Dropdown.Root>
              <small>
                One decision per reading · Rev {latest.latest_revision}
              </small>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      {decisions.length > 0 && (
        <details className="inventory-saved">
          <summary>
            Decision history <span>{decisions.length}</span>
            <ChevronDown size={16} aria-hidden />
          </summary>
          <div className="inventory-note">
            Latest 20 decisions. Each uses the rules in effect when saved.
          </div>
          <ol>
            {decisions.map((d) => (
              <li key={d.revision}>
                <b data-choice={d.decision}>{label(d)}</b> · Rev {d.revision}
                <div>
                  Saved by {d.operator ?? "installation owner"} ·{" "}
                  {stamp(d.decided_at)}
                </div>
                <div>Observed {stamp(d.observed_at)}</div>
                <div>
                  CPU-01 v{d.cpu_version} · {d.cpu_result}
                  {d.reference_revision &&
                    " · Reference " + d.reference_revision}
                </div>
                <div>
                  MEM-01 v{d.memory_version} · {d.memory_result}
                </div>
                <div>
                  DISK-01 v{d.spool_version} · {d.spool_result}
                </div>
                <div>Minimum available · {d.threshold_percent}%</div>
                <div>Expires {stamp(d.expires_at)}</div>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}
