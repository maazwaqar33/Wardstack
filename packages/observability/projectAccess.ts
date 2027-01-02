import { capturePolicy, type CapturePolicy } from "./index.ts";

export const projectRoles = ["viewer", "responder", "lead", "steward"] as const;
export type ProjectRole = (typeof projectRoles)[number];
export type ProjectMember = {
  actor: number;
  role: ProjectRole;
  expiresAt: number | null;
};
export type ProjectRoster = {
  policy: CapturePolicy;
  revision: number;
  members: readonly ProjectMember[];
};

export function exactFields(value: unknown, keys: string[]) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}
export function validActor(actor: unknown): actor is number {
  return (
    typeof actor === "number" &&
    Number.isInteger(actor) &&
    actor > 0 &&
    actor <= 65535
  );
}

export function projectRoster(value: ProjectRoster): ProjectRoster {
  const invalid = new Error("Invalid application membership");
  if (
    !exactFields(value, ["policy", "revision", "members"]) ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    !Array.isArray(value.members) ||
    !value.members.length ||
    value.members.length > 256
  )
    throw invalid;
  const policy = capturePolicy(value.policy);
  if (!policy.kinds.includes("error")) throw invalid;
  const members: ProjectMember[] = [];
  const seen = new Set<number>();
  for (const member of value.members) {
    if (
      !exactFields(member, ["actor", "role", "expiresAt"]) ||
      !validActor(member.actor) ||
      seen.has(member.actor) ||
      !projectRoles.includes(member.role) ||
      (member.expiresAt !== null &&
        (!Number.isSafeInteger(member.expiresAt) ||
          member.expiresAt < 946684800000 ||
          member.expiresAt >= 4102444800000))
    )
      throw invalid;
    seen.add(member.actor);
    members.push({
      actor: member.actor,
      role: member.role,
      expiresAt: member.expiresAt,
    });
  }
  return { policy, revision: value.revision, members };
}

export function matchesDeployment(left: CapturePolicy, right: CapturePolicy) {
  return (
    left.project === right.project &&
    left.service === right.service &&
    left.runtime === right.runtime &&
    left.environment === right.environment &&
    left.release === right.release &&
    left.samplePercent === right.samplePercent &&
    left.approved === true &&
    right.approved === true &&
    left.kinds.length === right.kinds.length &&
    left.kinds.every((k) => right.kinds.includes(k))
  );
}

export function activeRole(roster: ProjectRoster, actor: number, now: number) {
  const member = roster.members.find((m) => m.actor === actor);
  return member && (member.expiresAt === null || now < member.expiresAt)
    ? member.role
    : null;
}
function responds(role: ProjectRole | null) {
  return role === "responder" || role === "lead";
}

// Supply as openInbox's issue callback. Identity and the authoritative,
// current roster come from the authenticated host, never an event or request.
export function projectIssueAccess(
  current: () => { actor: number; roster: ProjectRoster } | null,
) {
  return (
    action: string,
    policy: CapturePolicy,
    assignee?: unknown,
  ): number | null => {
    try {
      const context = current();
      if (!context || !validActor(context.actor)) return null;
      const { actor } = context;
      const roster = projectRoster(context.roster);
      if (!matchesDeployment(roster.policy, capturePolicy(policy))) return null;
      const now = Date.now();
      const role = activeRole(roster, actor, now);
      if (action === "read")
        return role === "viewer" || responds(role) ? actor : null;
      if (!responds(role)) return null;
      switch (action) {
        case "assign":
          return assignee === null ||
            (validActor(assignee) &&
              responds(activeRole(roster, assignee, now)))
            ? actor
            : null;
        case "note":
        case "resolve":
        case "reopen":
          return actor;
        case "merge":
          return role === "lead" ? actor : null;
        default:
          return null;
      }
    } catch {
      return null;
    }
  };
}
