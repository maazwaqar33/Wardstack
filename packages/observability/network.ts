import type { Deployment } from "./inventory.ts";

const kinds = ["gateway", "firewall", "dns", "vpn", "network"] as const;
export type NetworkSource = { kind: (typeof kinds)[number]; source: number };
export type NetworkScope = Omit<Deployment, "release">;
export type NetworkInterval = NetworkScope &
  NetworkSource & {
    end: number;
    observedMinutes: number;
    total: number;
    failed: number;
  };
export const hour = 3600000;

function exact(value: unknown, fields: string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}

// A missing report, a partial hour and an observed zero have different meanings.
export function networkSummary(
  scope: NetworkScope,
  approved: readonly NetworkSource[],
  input: readonly NetworkInterval[],
  end: number,
  hours: number,
) {
  const invalid = new Error("Invalid network summary");
  if (
    !exact(scope, ["project", "service", "environment"]) ||
    ![scope.project, scope.service].every(
      (n) => Number.isInteger(n) && n > 0 && n <= 65535,
    ) ||
    !["production", "staging", "development"].includes(scope.environment)
  )
    throw invalid;
  if (
    !Number.isInteger(hours) ||
    hours < 1 ||
    hours > 744 ||
    !Number.isSafeInteger(end) ||
    end - hours * hour < 946684800000 ||
    end >= 4102444800000 ||
    !Array.isArray(approved) ||
    approved.length > 32 ||
    !Array.isArray(input) ||
    input.length > approved.length * hours
  )
    throw invalid;
  const sources = new Map<
    number,
    { kind: NetworkSource["kind"]; slots: (NetworkInterval | null)[] }
  >();
  for (const grant of approved) {
    if (
      !exact(grant, ["kind", "source"]) ||
      !kinds.includes(grant.kind) ||
      !Number.isInteger(grant.source) ||
      grant.source < 1 ||
      grant.source > 65535 ||
      sources.has(grant.source)
    )
      throw invalid;
    sources.set(grant.source, {
      kind: grant.kind,
      slots: Array(hours).fill(null),
    });
  }
  for (const row of input) {
    if (
      !exact(row, [
        "project",
        "environment",
        "service",
        "kind",
        "source",
        "end",
        "observedMinutes",
        "total",
        "failed",
      ]) ||
      row.project !== scope.project ||
      row.environment !== scope.environment ||
      row.service !== scope.service ||
      !Number.isSafeInteger(row.end) ||
      !Number.isInteger(row.observedMinutes) ||
      row.observedMinutes < 1 ||
      row.observedMinutes > 60 ||
      !Number.isInteger(row.total) ||
      row.total < 0 ||
      row.total > 1e9 ||
      !Number.isInteger(row.failed) ||
      row.failed < 0 ||
      row.failed > row.total
    )
      throw invalid;
    const source = sources.get(row.source);
    const index = hours - 1 - (end - row.end) / hour;
    if (
      !source ||
      source.kind !== row.kind ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= hours ||
      source.slots[index] !== null
    )
      throw invalid;
    source.slots[index] = {
      ...scope,
      kind: row.kind,
      source: row.source,
      end: row.end,
      observedMinutes: row.observedMinutes,
      total: row.total,
      failed: row.failed,
    };
  }
  return Array.from(sources, ([source, { kind, slots }]) => {
    let total = 0,
      failed = 0,
      minutes = 0,
      missing = 0,
      partial = 0;
    let last: number | null = null;
    for (const slot of slots) {
      if (!slot) {
        missing++;
        continue;
      }
      total += slot.total;
      failed += slot.failed;
      minutes += slot.observedMinutes;
      if (slot.observedMinutes < 60) partial++;
      last = slot.end;
    }
    return {
      source,
      kind,
      slots,
      last,
      missing,
      partial,
      minutes,
      total: last === null ? null : total,
      failed: last === null ? null : failed,
      status:
        last === null
          ? "Unobserved"
          : last < end
            ? "Stale"
            : missing || partial
              ? "Partial"
              : "Complete",
    };
  });
}
