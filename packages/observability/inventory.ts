import type { Scope } from "./index.ts";

export type Deployment = Pick<Scope, "project" | "environment" | "release"> & {
  service: number;
};
type Item = {
  ecosystem: "npm" | "composer" | "go";
  name: string;
  version: string | null;
  relationship: "direct" | "indirect" | "unknown";
};
export type Inventory = Deployment & {
  source: "declared" | "deployed";
  at: number;
  items: Item[];
};

function exact(value: unknown, fields: string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((k) => Object.hasOwn(value, k))
  );
}

export function checkDeployment(scope: Deployment) {
  const id = (n: number) => Number.isInteger(n) && n > 0 && n <= 65535;
  if (
    !exact(scope, ["project", "service", "environment", "release"]) ||
    !id(scope.project) ||
    !id(scope.service) ||
    !["development", "staging", "production"].includes(scope.environment) ||
    typeof scope.release !== "string" ||
    !/^[0-9]{1,6}[.][0-9]{1,6}[.][0-9]{1,6}$/.test(scope.release)
  )
    throw Error("Invalid deployment");
}

type PackageGroup = Pick<Item, "ecosystem" | "name"> & {
  declared: Item[];
  deployed: Item[];
};

/** Compare approved snapshots. Do not resolve ranges or fetch package data. */
export function compareInventory(
  scope: Deployment,
  sources: readonly Inventory[],
  asOf: number,
) {
  checkDeployment(scope);
  const invalid = new Error("Invalid inventory");
  if (
    !Number.isSafeInteger(asOf) ||
    asOf < 946684800000 ||
    asOf >= 4102444800000 ||
    !Array.isArray(sources) ||
    sources.length > 2
  )
    throw invalid;
  const dates: Record<Inventory["source"], number | null> = {
    declared: null,
    deployed: null,
  };
  const packages = new Map<string, PackageGroup>();
  for (const input of sources) {
    if (
      !exact(input, [
        "project",
        "service",
        "environment",
        "release",
        "source",
        "at",
        "items",
      ]) ||
      input.project !== scope.project ||
      input.service !== scope.service ||
      input.environment !== scope.environment ||
      input.release !== scope.release ||
      (input.source !== "declared" && input.source !== "deployed") ||
      !Number.isSafeInteger(input.at) ||
      input.at < 946684800000 ||
      input.at > asOf ||
      !Array.isArray(input.items) ||
      input.items.length > 2000
    )
      throw invalid;
    const source: Inventory["source"] = input.source;
    if (dates[source] !== null) throw invalid;
    dates[source] = input.at;
    for (const item of input.items) {
      if (
        !exact(item, ["ecosystem", "name", "version", "relationship"]) ||
        !["npm", "composer", "go"].includes(item.ecosystem) ||
        !["direct", "indirect", "unknown"].includes(item.relationship) ||
        typeof item.name !== "string" ||
        item.name.length > 128 ||
        !/^@?[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/.test(
          item.name,
        ) ||
        (item.version !== null &&
          (typeof item.version !== "string" ||
            !/^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$/.test(item.version)))
      )
        throw invalid;
      const { ecosystem, name, version, relationship } = item;
      const key = ecosystem + "/" + name;
      let group = packages.get(key);
      if (!group) {
        group = { ecosystem, name, declared: [], deployed: [] };
        packages.set(key, group);
      }
      const entries = group[source];
      if (
        entries.some(
          (e) => e.version === version && e.relationship === relationship,
        )
      )
        continue;
      if (entries.length >= 32) throw invalid;
      entries.push({ ecosystem, name, version, relationship });
    }
  }
  const items = Array.from(packages, ([key, group]) => {
    const { declared, deployed } = group;
    const versions = (rows: Item[]) =>
      Array.from(new Set(rows.map((r) => r.version)))
        .sort()
        .join("/");
    const status = !declared.length
      ? "No declaration"
      : !deployed.length
        ? "Deployment unconfirmed"
        : [...declared, ...deployed].some((entry) => entry.version === null)
          ? "Version unknown"
          : versions(declared) === versions(deployed)
            ? "Same versions"
            : "Different versions";
    return { key, ...group, status };
  });
  return { dates, items };
}
