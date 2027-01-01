import type { Ref } from "react";
import {
  ChevronDown,
  Eye,
  ShieldCheck,
  ShieldAlert,
  RotateCcw,
  Activity,
  ListChecks,
} from "lucide-react";
import type { Incident } from "./data";
import { playbooks, type Playbook } from "./responsePlaybooks";
import { Rehearsal, type OwnerRecheck } from "./Rehearsal";
import {
  boundaryLabels,
  canRehearse,
  evidenceLabels,
  statusLabels,
  type Plan,
  type Safeguards,
} from "./responseSafeguards";
import "./response.css";

const boundaries = [
  ["last_administrator", "Last administrator"],
  ["emergency_access", "Emergency access"],
  ["service_dependencies", "Service dependencies"],
] as const;

function ProtectionChecks({ checks }: { checks: Safeguards }) {
  return (
    <div className="response-checks">
      <dl aria-label="Protection checks">
        {boundaries.map(([key, name]) => (
          <div key={key}>
            <dt>{name}</dt>
            <dd data-check={checks[key]}>{boundaryLabels[checks[key]]}</dd>
          </div>
        ))}
        <div>
          <dt>Evidence</dt>
          <dd data-check={checks.evidence}>
            {evidenceLabels[checks.evidence]}
          </dd>
        </div>
      </dl>
      {checks.emergency_access === "protected" && (
        <small>
          Policy protects recovery access. Verify availability separately.
        </small>
      )}
      {checks.service_dependencies === "out_of_scope" && (
        <small>
          This proposal leaves access and service settings unchanged.
        </small>
      )}
    </div>
  );
}

export function PreviewCard({
  playbook,
  plan,
  scope,
  cancel,
  version,
  owner,
}: {
  playbook: Playbook | null;
  plan: Plan;
  scope: string;
  cancel: () => void;
  version: string | null;
  owner?: OwnerRecheck;
}) {
  const StatusIcon =
    plan.status === "protected"
      ? ShieldCheck
      : plan.status === "unavailable"
        ? ShieldAlert
        : Eye;
  return (
    <div className="response-card" role="region" aria-label="Response preview">
      <div className="response-caption">
        <span className={"response-status " + plan.status}>
          <StatusIcon size={15} />
          {statusLabels[plan.status]}
        </span>
        Preview only
      </div>
      <strong>{plan.proposal}</strong>
      <div className="response-scope">{scope}</div>
      <div>{plan.reason}</div>
      <ProtectionChecks checks={plan.safeguards} />
      <div className="response-facts">
        <div>
          <Activity size={15} />
          <div>
            <b>Expected impact</b>
            {plan.impact}
          </div>
        </div>
        <div>
          <RotateCcw size={15} />
          <div>
            <b>Rollback</b>
            {plan.rollback}
          </div>
        </div>
        <div>
          <ListChecks size={15} />
          <div>
            <b>What to verify</b>
            {plan.verify}
          </div>
        </div>
      </div>
      {version &&
        playbook &&
        (owner || !("policy_version" in plan)) &&
        canRehearse(plan) && (
          <Rehearsal
            key={JSON.stringify([version, playbook])}
            version={JSON.stringify([version, playbook])}
            playbook={playbook}
            owner={owner}
            verify={plan.verify}
            rollback={plan.rollback}
          />
        )}
      <div className="response-end">
        <span>No changes applied</span>
        <button type="button" onClick={cancel}>
          Cancel preview
        </button>
      </div>
    </div>
  );
}

// These examples never call the owner API. Each describes the scope of a
// hypothetical change independently of the incident's review decision.
function samplePlan(item: Incident): Plan {
  const agent: Safeguards = {
    last_administrator: "out_of_scope",
    emergency_access: "out_of_scope",
    service_dependencies: "out_of_scope",
    evidence: "current",
  };
  switch (item.id) {
    case "INC-1048":
    case "INC-1043":
    case "INC-1046": {
      const service = item.id === "INC-1048";
      const admin = item.id === "INC-1043";
      return {
        status: "protected",
        safeguards: {
          last_administrator: "protected",
          emergency_access: "protected",
          service_dependencies: service ? "protected" : "unknown",
          evidence: service
            ? "current"
            : admin
              ? "unconfirmed"
              : "unattributed",
        },
        proposal: "Temporary sign-in restriction",
        reason: service
          ? "This service account supports the production API. Service access is protected."
          : admin
            ? "Another administrator with working recovery access has not been confirmed."
            : "The failed sign-ins do not identify a single account. Owner access must stay available.",
        impact: service
          ? "A restriction could interrupt production requests."
          : "A restriction could prevent legitimate sign-ins or lock out the last administrator.",
        rollback: "Nothing to undo. The account stays unchanged.",
        verify: item.next,
      };
    }
    case "INC-1044":
      return {
        status: "preview",
        safeguards: agent,
        proposal: "Request one agent check-in",
        reason: "Two scheduled heartbeats are missing.",
        impact:
          "A fresh heartbeat could close the gap. An offline agent may not respond.",
        rollback:
          "Cancel before sending. A received heartbeat stays in history.",
        verify: "Check the next heartbeat and confirm that reporting resumes.",
      };
    case "INC-1040":
      return {
        status: "unavailable",
        safeguards: { ...agent, evidence: "unconfirmed" },
        proposal: "Queue retry unavailable",
        reason:
          "The latest reading is 11 minutes old. A retry needs current queue evidence.",
        impact:
          "Retrying a batch could add load to an already delayed connection.",
        rollback: "Accepted events cannot be recalled.",
        verify: "Check the pending count on a fresh heartbeat.",
      };
    default:
      return {
        status: "preview",
        safeguards: agent,
        proposal: "Watch this asset for 15 minutes",
        reason:
          "Follow new signals for this incident using existing telemetry.",
        impact:
          "This would highlight new events from one asset without changing collection or access.",
        rollback:
          "End the watch early or let it expire. Existing records stay intact.",
        verify: item.next,
      };
  }
}

export function SampleResponse({
  item,
  open,
  toggle,
  trigger,
}: {
  item: Incident;
  open: boolean;
  toggle: () => void;
  trigger: Ref<HTMLButtonElement>;
}) {
  return (
    <div className="sample-response">
      <button
        ref={trigger}
        type="button"
        className="preview-toggle"
        aria-expanded={open}
        onClick={toggle}
      >
        <Eye size={17} />
        Response preview
        <ChevronDown size={16} />
      </button>
      {open && (
        <PreviewCard
          plan={samplePlan(item)}
          playbook={
            item.id === "INC-1044" ? playbooks.signal_gap : playbooks.watch
          }
          version={JSON.stringify(["sample-v1", item])}
          scope={"Sample · " + item.asset + " · " + item.id}
          cancel={toggle}
        />
      )}
    </div>
  );
}
