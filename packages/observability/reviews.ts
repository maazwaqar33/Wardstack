import { checkDeployment, type Deployment } from "./inventory.ts";

// Records are prior human decisions. No package lookup or version inference.
type Decision = {
  reference: number;
  disposition: "pending" | "affected" | "unaffected" | "resolved";
  reviewer: number;
};
export type ReviewReport = Deployment & {
  source: number;
  revision: number;
  issued: number;
  expires: number;
  decisions: Decision[];
};

function exact(value: unknown, keys: string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}
function alias(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= 65535;
}

/** Apply a reviewed full replacement only after validating the whole report. */
export function reviewedRecords(
  scope: Deployment,
  source: number,
  asOf: number,
  current: ReviewReport | null,
  update?: ReviewReport,
) {
  checkDeployment(scope);
  const invalid = new Error("Invalid review report");
  if (
    !alias(source) ||
    !Number.isSafeInteger(asOf) ||
    asOf < 946684800000 ||
    asOf >= 4102444800000
  )
    throw invalid;
  function read(input: ReviewReport) {
    if (
      !exact(input, [
        "project",
        "environment",
        "service",
        "release",
        "source",
        "revision",
        "issued",
        "expires",
        "decisions",
      ]) ||
      input.project !== scope.project ||
      input.service !== scope.service ||
      input.environment !== scope.environment ||
      input.release !== scope.release ||
      input.source !== source ||
      !Number.isSafeInteger(input.revision) ||
      input.revision < 1 ||
      !Number.isSafeInteger(input.issued) ||
      input.issued < 946684800000 ||
      input.issued > asOf ||
      !Number.isSafeInteger(input.expires) ||
      input.expires <= input.issued ||
      input.expires >= 4102444800000 ||
      !Array.isArray(input.decisions) ||
      input.decisions.length > 1000
    )
      throw invalid;
    const grouped = new Map<number, Decision & { copies: number }>();
    for (const row of input.decisions) {
      if (
        !exact(row, ["reference", "disposition", "reviewer"]) ||
        !alias(row.reference) ||
        !alias(row.reviewer) ||
        !["pending", "affected", "unaffected", "resolved"].includes(
          row.disposition,
        )
      )
        throw invalid;
      const old = grouped.get(row.reference);
      if (
        old &&
        (old.disposition !== row.disposition || old.reviewer !== row.reviewer)
      )
        throw invalid;
      grouped.set(row.reference, {
        reference: row.reference,
        disposition: row.disposition,
        reviewer: row.reviewer,
        copies: (old?.copies ?? 0) + 1,
      });
    }
    return {
      source,
      revision: input.revision,
      issued: input.issued,
      expires: input.expires,
      stale: input.expires <= asOf,
      ageMs: asOf - input.issued,
      records: Array.from(grouped.values()).sort(
        (a, b) => a.reference - b.reference,
      ),
      duplicates: input.decisions.length - grouped.size,
    };
  }
  const prior = current === null ? null : read(current);
  if (update === undefined) return prior;
  const next = read(update);
  if (
    next.stale ||
    (prior && (next.revision <= prior.revision || next.issued < prior.issued))
  )
    throw invalid;
  return next;
}

export type RemediationEvidence = Deployment & {
  source: number;
  revision: number;
  reference: number;
  owner: number;
  planned: number;
  change: {
    at: number;
    operator: number;
    before: string;
    after: string;
  } | null;
  verification: {
    at: number;
    reviewer: number;
    changeAt: number;
    version: string;
    confirmed: boolean;
  } | null;
};

/** Display operator attestations independently of the original reviewer decision. */
export function remediationEvidence(
  scope: Deployment,
  source: number,
  asOf: number,
  report: ReviewReport,
  entries: readonly RemediationEvidence[],
) {
  const review = reviewedRecords(scope, source, asOf, report);
  const invalid = new Error("Invalid remediation evidence");
  if (
    !review ||
    !Array.isArray(entries) ||
    entries.length > review.records.length
  )
    throw invalid;
  const eligible = new Set(
    review.records
      .filter(
        (row) =>
          row.disposition === "affected" || row.disposition === "resolved",
      )
      .map((row) => row.reference),
  );
  const expires = review.expires;
  const time = (at: number, from: number) =>
    Number.isSafeInteger(at) && at >= from && at <= asOf && at < expires;
  const version = (value: string) =>
    typeof value === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$/.test(value);
  const results = new Map<
    number,
    {
      owner: number;
      planned: number;
      change: RemediationEvidence["change"];
      verification: RemediationEvidence["verification"];
      status: "stale" | "planned" | "changed" | "verified" | "recheck";
    }
  >();
  for (const item of entries) {
    if (
      !exact(item, [
        "project",
        "environment",
        "service",
        "release",
        "source",
        "revision",
        "reference",
        "owner",
        "planned",
        "change",
        "verification",
      ]) ||
      item.project !== scope.project ||
      item.service !== scope.service ||
      item.environment !== scope.environment ||
      item.release !== scope.release ||
      item.source !== source ||
      item.revision !== review.revision ||
      !eligible.has(item.reference) ||
      results.has(item.reference) ||
      !alias(item.owner) ||
      !time(item.planned, review.issued)
    )
      throw invalid;
    const { owner, planned, change, verification } = item;
    if (
      change !== null &&
      (!exact(change, ["at", "operator", "before", "after"]) ||
        !alias(change.operator) ||
        !time(change.at, planned) ||
        !version(change.before) ||
        !version(change.after) ||
        change.before === change.after)
    )
      throw invalid;
    if (
      verification !== null &&
      (!change ||
        !exact(verification, [
          "at",
          "reviewer",
          "changeAt",
          "version",
          "confirmed",
        ]) ||
        !alias(verification.reviewer) ||
        verification.reviewer === owner ||
        verification.reviewer === change.operator ||
        !time(verification.at, change.at + 1) ||
        verification.changeAt !== change.at ||
        verification.version !== change.after ||
        typeof verification.confirmed !== "boolean")
    )
      throw invalid;
    results.set(item.reference, {
      owner,
      planned,
      change: change && { ...change },
      verification: verification && { ...verification },
      status: review.stale
        ? "stale"
        : !change
          ? "planned"
          : !verification
            ? "changed"
            : verification.confirmed
              ? "verified"
              : "recheck",
    });
  }
  return results;
}
