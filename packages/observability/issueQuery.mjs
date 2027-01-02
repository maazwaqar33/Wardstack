import { faultNames, parseIssueID } from "./index.ts";

const keys = ["after", "state", "owner", "regression", "operation", "fault"];

// Copy only approved scalar criteria into worker messages. No actor or
// deployment selection comes from the host's caller.
export function issueQuery(value) {
  const invalid = new Error("Invalid issue filters");
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    throw invalid;
  const {
    after = 0,
    state = "open",
    owner = "any",
    regression = "any",
    operation,
    fault,
  } = value;
  if (
    !Number.isSafeInteger(after) ||
    after < 0 ||
    !["open", "resolved", "merged", "primary", "all"].includes(state) ||
    !["any", "mine", "assigned", "unassigned"].includes(owner) ||
    !["any", "ever", "never"].includes(regression) ||
    (operation !== undefined &&
      (!Number.isSafeInteger(operation) ||
        operation < 1 ||
        operation > 65535)) ||
    (fault !== undefined && !faultNames.includes(fault))
  )
    throw invalid;
  return { after, state, owner, regression, operation, fault };
}

export function matchesIssue(issue, query, actor) {
  const key = parseIssueID(issue.id);
  if (!key) throw Error("Invalid stored group");
  return (
    (query.state === "all" ||
      (query.state === "primary"
        ? issue.state !== "merged"
        : issue.state === query.state)) &&
    (query.owner === "any" ||
      (query.owner === "mine" && issue.assignee === actor) ||
      (query.owner === "assigned" && issue.assignee !== null) ||
      (query.owner === "unassigned" && issue.assignee === null)) &&
    (query.regression === "any" ||
      (query.regression === "ever"
        ? issue.regressions > 0
        : issue.regressions === 0)) &&
    (query.operation === undefined || key.operation === query.operation) &&
    (query.fault === undefined || key.fault === query.fault)
  );
}

// Materialize a small immutable-by-copy selection before authorizing a write.
export function issueSelection(input) {
  const invalid = new Error("Invalid issue selection");
  if (!Array.isArray(input) || !input.length || input.length > 25)
    throw invalid;
  const seen = new Set();
  const rows = [];
  const length = input.length;
  for (let i = 0; i < length; i++) {
    const row = input[i];
    if (
      !row ||
      typeof row !== "object" ||
      Array.isArray(row) ||
      Object.keys(row).length !== 2 ||
      !Object.hasOwn(row, "id") ||
      !Object.hasOwn(row, "version")
    )
      throw invalid;
    const { id, version } = row;
    if (
      !parseIssueID(id) ||
      seen.has(id) ||
      !Number.isSafeInteger(version) ||
      version < 1
    )
      throw invalid;
    seen.add(id);
    rows.push({ id, version });
  }
  return rows;
}
