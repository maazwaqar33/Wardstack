import { checkDeployment, type Deployment } from "./inventory.ts";

type Resource = {
  kind: "website" | "api" | "container";
  asset: number;
  source: number;
};
export type Approval = Resource & { owner: number; expected: number };
export type CoverageReport = Resource &
  Deployment & {
    observed: number;
    issued: number;
    expires: number;
  };

function exact(value: unknown, keys: string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}
const id = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= 65535;

/** The host supplies the approved register independently of reported coverage. */
export function reportCoverage(
  scope: Deployment,
  approved: readonly Approval[],
  reports: readonly CoverageReport[],
  asOf: number,
) {
  checkDeployment(scope);
  const invalid = new Error("Invalid coverage data");
  if (
    !Number.isSafeInteger(asOf) ||
    asOf < 946684800000 ||
    asOf >= 4102444800000 ||
    !Array.isArray(approved) ||
    approved.length > 256 ||
    !Array.isArray(reports) ||
    reports.length > approved.length
  )
    throw invalid;
  const register = new Map<string, Approval>();
  for (const entry of approved) {
    if (
      !exact(entry, ["kind", "asset", "source", "owner", "expected"]) ||
      !["website", "api", "container"].includes(entry.kind) ||
      !id(entry.asset) ||
      !id(entry.source) ||
      !id(entry.owner) ||
      !id(entry.expected)
    )
      throw invalid;
    const key = entry.kind + "/" + entry.asset;
    if (register.has(key)) throw invalid;
    register.set(key, entry);
  }
  const evidence = new Map<string, CoverageReport>();
  for (const row of reports) {
    if (
      !exact(row, [
        "project",
        "service",
        "release",
        "environment",
        "kind",
        "asset",
        "source",
        "observed",
        "issued",
        "expires",
      ]) ||
      row.project !== scope.project ||
      row.environment !== scope.environment ||
      row.service !== scope.service ||
      row.release !== scope.release ||
      !["website", "api", "container"].includes(row.kind) ||
      !id(row.asset) ||
      !Number.isSafeInteger(row.issued) ||
      row.issued < 946684800000 ||
      row.issued > asOf ||
      !Number.isSafeInteger(row.expires) ||
      row.expires <= row.issued ||
      row.expires >= 4102444800000
    )
      throw invalid;
    const key = row.kind + "/" + row.asset;
    const entry = register.get(key);
    if (
      !entry ||
      row.source !== entry.source ||
      evidence.has(key) ||
      !Number.isInteger(row.observed) ||
      row.observed < 0 ||
      row.observed > entry.expected
    )
      throw invalid;
    evidence.set(key, row);
  }
  const rows = Array.from(register, ([key, entry]) => {
    const report = evidence.get(key);
    return {
      key,
      ...entry,
      observed: report?.observed ?? null,
      issued: report?.issued ?? null,
      expires: report?.expires ?? null,
      status: !report
        ? "Missing"
        : report.expires <= asOf
          ? "Stale"
          : report.observed < entry.expected
            ? "Partial"
            : "Current",
    };
  });
  return {
    rows,
    current: rows.filter((row) => row.status === "Current").length,
  };
}
