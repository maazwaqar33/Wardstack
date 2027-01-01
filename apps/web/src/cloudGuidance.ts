import { alias, code, instant, reject } from "./reviewExport";
import type { cloudRules } from "./cloudEvidence";

type Guidance = { id: string; evidence: string; review: string };
export const guidance = {
  network: {
    id: "CLD-01",
    evidence: "Approved network baseline and scoped configuration report",
    review:
      "Have the network owner reconcile the reported difference with the approved change record.",
  },
  audit: {
    id: "CLD-02",
    evidence: "Expected source list, coverage interval and delivery receipt",
    review:
      "Ask the logging owner to account for missing intervals and confirm the next delivery.",
  },
  privilege: {
    id: "CLD-03",
    evidence: "Approved role mapping and current assignment summary",
    review:
      "Compare effective scope with the directory review. Route any mismatch to the identity owner.",
  },
  verification: {
    id: "CLD-04",
    evidence: "Identity policy and enrollment coverage summary",
    review:
      "Ask the identity owner to reconcile missing verification evidence and applicable exceptions.",
  },
  storage: {
    id: "CLD-05",
    evidence: "Approved audience and reported storage access summary",
    review:
      "Review the audience with the data owner and record the agreed access boundary.",
  },
  encryption: {
    id: "CLD-06",
    evidence: "Resource protection policy and current encryption status",
    review:
      "Ask the resource owner to reconcile coverage and provide a fresh status report.",
  },
  schedule: {
    id: "CLD-07",
    evidence: "Agreed schedule and recent backup completion records",
    review:
      "Compare scheduled and completed runs. Request a fresh receipt for missed windows.",
  },
  retention: {
    id: "CLD-08",
    evidence: "Approved retention period and copy expiry summary",
    review:
      "Review deadlines and holds with the records owner before any disposition decision.",
  },
  copy: {
    id: "CLD-09",
    evidence: "Copy inventory and independently recorded destination receipt",
    review:
      "Ask the backup owner to reconcile copies by recovery point and confirm independent availability.",
  },
  recovery: {
    id: "CLD-10",
    evidence: "Approved recovery readiness summary and exercise receipt",
    review:
      "Check the latest isolated restore result with the recovery owner. Never include key material.",
  },
} satisfies Record<keyof typeof cloudRules, Guidance>;

export function assessment(
  fields: string[],
  exception: boolean | null,
  owner: string | null,
  asOf: number,
) {
  if (fields.length !== 6) reject();
  const [reference, state, date, decision, approver, expiry] = fields;
  const status = code(state, ["open", "planned", "completed", "unknown"]);
  const target = date === "-" ? null : instant(date);
  if ((status === "planned" || status === "completed") !== !!target) reject();
  if (status === "completed" && Date.parse(target!) > asOf) reject();
  let waiver = null;
  if (exception === true) {
    if (!owner || alias(approver) === owner) reject();
    waiver = {
      id: alias(decision),
      approver,
      expires: instant(expiry),
      expired: Date.parse(expiry) <= asOf,
    };
  } else if (decision !== "-" || approver !== "-" || expiry !== "-") reject();
  return {
    reference: alias(reference),
    status,
    target,
    overdue: status === "planned" && Date.parse(target!) <= asOf,
    waiver,
  };
}
