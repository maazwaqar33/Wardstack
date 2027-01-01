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
