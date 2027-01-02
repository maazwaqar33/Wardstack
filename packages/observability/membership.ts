import { capturePolicy, type CapturePolicy } from "./index.ts";
import {
  activeRole,
  exactFields,
  matchesDeployment,
  projectIssueAccess,
  projectRoster,
  validActor,
  type ProjectMember,
  type ProjectRoster,
} from "./projectAccess.ts";

export type MembershipEdit = {
  policy: CapturePolicy;
  revision: number;
  reason: "onboarding" | "review" | "rotation" | "departure";
} & (
  | { action: "add" | "update"; member: ProjectMember }
  | { action: "remove"; target: number }
);

type MembershipRecord = {
  revision: number;
  at: number;
  by: number;
  action: MembershipEdit["action"];
  reason: MembershipEdit["reason"];
  before: ProjectMember | null;
  after: ProjectMember | null;
};

// One local authority per deployment. Host-provided identity never comes from
// the edit. A change publishes a new roster only after all checks succeed.
export function localMembership(
  initial: ProjectRoster,
  currentActor: () => number | null,
  eligible: (actor: number, policy: CapturePolicy) => boolean,
) {
  let roster = projectRoster(initial);
  const trail: MembershipRecord[] = [];
  let omitted = 0;
  const denied = () => new Error("Application membership unavailable");
  const permanent = (value: ProjectRoster) =>
    value.members.some((m) => m.role === "steward" && m.expiresAt === null);
  if (!permanent(roster)) throw denied();
  function steward() {
    const actor = currentActor();
    if (
      !validActor(actor) ||
      activeRole(roster, actor, Date.now()) !== "steward"
    )
      throw denied();
    return actor;
  }
  function snapshot() {
    return {
      roster: projectRoster(roster),
      history: structuredClone(trail),
      omitted,
    };
  }
  function read() {
    try {
      steward();
      return snapshot();
    } catch {
      throw denied();
    }
  }
  let editing = false;
  function change(input: MembershipEdit) {
    if (editing) throw denied();
    editing = true;
    try {
      const edit = structuredClone(input);
      const remove = edit.action === "remove";
      if (
        !exactFields(edit, [
          "policy",
          "revision",
          "action",
          "reason",
          remove ? "target" : "member",
        ]) ||
        !["add", "update", "remove"].includes(edit.action) ||
        !["onboarding", "review", "rotation", "departure"].includes(
          edit.reason,
        ) ||
        (edit.reason === "departure" && !remove) ||
        edit.revision !== roster.revision ||
        !matchesDeployment(roster.policy, capturePolicy(edit.policy))
      )
        throw denied();
      const by = steward();
      const target = remove ? edit.target : edit.member.actor;
      if (!validActor(target) || target === by) throw denied();
      const before = roster.members.find((m) => m.actor === target) ?? null;
      if (edit.action === "add" ? before !== null : before === null)
        throw denied();
      const members = roster.members.filter((m) => m.actor !== target);
      if (!remove) {
        const { role, expiresAt } = edit.member;
        if (before && before.role === role && before.expiresAt === expiresAt)
          throw denied();
        members.push(edit.member);
      }
      const next = projectRoster({
        policy: roster.policy,
        revision: roster.revision + 1,
        members,
      });
      if (
        !permanent(next) ||
        (!remove && eligible(target, capturePolicy(next.policy)) !== true)
      )
        throw denied();
      const at = Date.now();
      if (
        activeRole(roster, by, at) !== "steward" ||
        (!remove && !activeRole(next, target, at))
      )
        throw denied();
      trail.push({
        revision: next.revision,
        by,
        at,
        action: edit.action,
        reason: edit.reason,
        before,
        after: next.members.find((m) => m.actor === target) ?? null,
      });
      if (trail.length > 100) {
        trail.shift();
        omitted++;
      }
      roster = next;
      return snapshot();
    } catch {
      throw denied();
    } finally {
      editing = false;
    }
  }
  const authorizeIssue = projectIssueAccess(() => {
    const actor = currentActor();
    return validActor(actor) ? { actor, roster } : null;
  });
  return { read, change, authorizeIssue };
}
