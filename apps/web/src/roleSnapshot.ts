import { maxSize, validAlias, type Scope } from "./grants";

export const sources = ["Directory", "Application", "Database"] as const;
type Source = (typeof sources)[number];
export type RoleSources = Record<Source, { id: string; text: string }>;
type Assignment = {
  identity: string;
  target: "Application" | "Database";
  resource: string;
  role: string;
  owner: string;
  via: string;
};
const invalid = () => new Error("Invalid role evidence");

function readRoles(scope: Scope, inputs: RoleSources, source: Source) {
  const { text } = inputs[source];
  if (!text || text.length > maxSize || !/^[a-zA-Z0-9,:.\r\n-]+$/.test(text))
    throw invalid();
  const lines = text.replaceAll("\r\n", "\n").replace(/\n$/, "").split("\n");
  const [
    format,
    workspace,
    location,
    kind,
    directory,
    application,
    database,
    time,
    coverage,
    count,
    ...extra
  ] = lines.shift()!.split(",");
  if (
    format !== "WSR1" ||
    extra.length ||
    ![workspace, location].every(validAlias) ||
    workspace !== scope.workspace ||
    location !== scope.location ||
    kind !== source ||
    directory !== inputs.Directory.id ||
    application !== inputs.Application.id ||
    database !== inputs.Database.id ||
    !/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(time) ||
    !Number.isFinite(Date.parse(time)) ||
    new Date(time).toISOString() !== time.replace("Z", ".000Z") ||
    !["partial", "complete"].includes(coverage) ||
    count !== String(lines.length) ||
    lines.length > 5000
  )
    throw invalid();
  const roles = new Map<string, Assignment>();
  for (const line of lines) {
    const [identity, target, resource, role, owner, via, ...tail] =
      line.split(",");
    const key = [identity, target, resource, role].join("/");
    if (
      tail.length ||
      ![identity, resource, role].every(validAlias) ||
      (target !== "Database" && target !== "Application") ||
      (source !== "Directory" && target !== source) ||
      (owner !== "-" && !validAlias(owner)) ||
      !["direct", "inherited", "unknown"].includes(via) ||
      roles.has(key)
    )
      throw invalid();
    roles.set(key, { identity, target, resource, role, owner, via });
  }
  return {
    roles,
    source,
    time,
    complete: coverage === "complete",
    id: inputs[source].id,
  };
}

export function reconcileRoles(scope: Scope, inputs: RoleSources) {
  const ids = sources.map((s) => inputs[s].id);
  if (!ids.every(validAlias) || new Set(ids).size !== 3) throw invalid();
  const directory = readRoles(scope, inputs, "Directory");
  const application = readRoles(scope, inputs, "Application");
  const database = readRoles(scope, inputs, "Database");
  const reports = [directory, application, database];
  const keys = new Set(reports.flatMap((r) => [...r.roles.keys()]));
  const rows = Array.from(keys, (key) => {
    const expected = directory.roles.get(key);
    const actual = application.roles.get(key) ?? database.roles.get(key);
    const { identity, target, resource, role } = expected ?? actual!;
    const targetSource = target === "Application" ? application : database;
    const issues: string[] = [];
    if (!expected)
      issues.push(
        directory.complete
          ? "No directory assignment"
          : "Directory coverage incomplete",
      );
    if (!actual)
      issues.push(
        targetSource.complete
          ? "No matching " + target.toLowerCase() + " assignment"
          : target + " coverage incomplete",
      );
    if (expected?.owner === "-") issues.push("Directory owner unknown");
    if (actual?.owner === "-") issues.push(target + " owner unknown");
    if (
      expected &&
      actual &&
      expected.owner !== "-" &&
      actual.owner !== "-" &&
      actual.owner !== expected.owner
    )
      issues.push("Owners differ");
    if (expected?.via === "unknown" || actual?.via === "unknown")
      issues.push("Assignment path unknown");
    else if (expected && actual && expected.via !== actual.via)
      issues.push("Assignment paths differ");
    return { key, identity, target, resource, role, expected, actual, issues };
  });
  rows.sort((a, b) => b.issues.length - a.issues.length);
  return {
    reports: reports.map(({ source, time, complete, id, roles }) => ({
      source,
      time,
      complete,
      id,
      count: roles.size,
    })),
    rows,
  };
}
