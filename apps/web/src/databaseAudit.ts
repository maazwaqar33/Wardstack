import {
  alias,
  optional,
  inRange,
  code,
  readReport,
  reject,
  type ReportScope,
} from "./reviewExport";

const operations = [
  "read",
  "export",
  "write",
  "schema",
  "role",
  "login",
] as const;
export const actionLabels = {
  read: "Read",
  export: "Export",
  write: "Write",
  schema: "Schema change",
  role: "Role change",
  login: "Sign-in",
};
export function readDatabaseAudit(text: string, scope: ReportScope) {
  const { lines, fields, ...period } = readReport(text, scope, "WDB1");
  if (fields.length !== 1) reject();
  const engine = code(fields[0], ["mysql", "postgresql"]);
  const seen = new Set<string>();
  const rows = lines.map((line) => {
    const [
      event,
      time,
      user,
      app,
      object,
      action,
      result,
      effect,
      access,
      policy,
      ...extra
    ] = line.split(",");
    if (extra.length || seen.has(event)) reject();
    const id = alias(event);
    seen.add(id);
    const at = inRange(time, period);
    const actor = optional(user),
      application = optional(app),
      resource = optional(object);
    const operation = code(action, operations);
    const outcome = code(result, ["success", "failure", "unknown"]);
    const change = code(effect, ["confirmed", "none", "unknown"]);
    const privilege = code(access, ["standard", "privileged", "unknown"]);
    const expectation = code(policy, ["expected", "unexpected", "unknown"]);
    if (
      change === "confirmed" &&
      (operation !== "write" || outcome !== "success")
    )
      reject();
    if (operation === "login" && resource) reject();
    const issues: string[] = [];
    if (!actor) issues.push("Actor unknown");
    if (!application) issues.push("Application unknown");
    if (operation !== "login" && !resource) issues.push("Resource unknown");
    if (privilege === "unknown") issues.push("Privilege unknown");
    if (expectation !== "expected")
      issues.push(
        expectation === "unexpected"
          ? "Outside reported policy"
          : "Policy unknown",
      );
    if (outcome !== "success")
      issues.push(
        outcome === "failure" ? "Failed activity" : "Outcome unknown",
      );
    if (change === "unknown") issues.push("Data effect unknown");
    return {
      id,
      at,
      actor,
      application,
      resource,
      operation,
      outcome,
      change,
      privilege,
      expectation,
      issues,
    };
  });
  rows.sort((a, b) => b.at.localeCompare(a.at));
  return { ...period, engine, rows };
}

export function sampleDatabaseAudit() {
  return readDatabaseAudit(
    [
      "WDB1,1,1,41,2026-12-28T09:00:00Z,2026-12-28T10:00:00Z,partial,7,mysql",
      "501,2026-12-28T09:01:00Z,11,21,4,read,success,none,standard,expected",
      "502,2026-12-28T09:10:00Z,12,21,5,write,success,confirmed,standard,expected",
      "503,2026-12-28T09:22:00Z,12,-,6,export,failure,none,privileged,unexpected",
      "504,2026-12-28T09:23:00Z,-,-,-,login,unknown,none,unknown,unknown",
      "505,2026-12-28T09:25:00Z,13,22,6,write,success,unknown,standard,expected",
      "506,2026-12-28T09:38:00Z,11,21,4,schema,success,none,privileged,unexpected",
      "507,2026-12-28T09:45:00Z,13,22,5,role,success,none,privileged,expected",
    ].join("\n"),
    { workspace: "1", location: "1", source: "41" },
  );
}
