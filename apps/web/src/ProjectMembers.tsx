import { useRef, useState, type FormEvent } from "react";
import { type CapturePolicy } from "../../../packages/observability";
import {
  localMembership,
  type MembershipEdit,
} from "../../../packages/observability/membership";
import {
  projectRoles,
  type ProjectRole,
  type ProjectMember,
} from "../../../packages/observability/projectAccess";
import "./projectMembers.css";

type Deployment = Pick<
  CapturePolicy,
  "project" | "environment" | "runtime" | "release" | "service"
>;
const aliases = [2, 3, 4, 5, 6];
const rights: Record<ProjectRole, string> = {
  viewer: "Read issue summaries and history.",
  responder: "Read, assign, add notes, resolve and reopen.",
  lead: "All responder actions plus merging issues.",
  steward: "Manage membership only. No issue access.",
};
function sampleDirectory(scope: Deployment) {
  return localMembership(
    {
      policy: {
        ...scope,
        kinds: ["error"],
        samplePercent: 100,
        approved: true,
      },
      revision: 1,
      members: [
        { actor: 1, role: "steward", expiresAt: null },
        { actor: 2, role: "responder", expiresAt: null },
        { actor: 3, role: "viewer", expiresAt: null },
      ],
    },
    () => 1,
    (actor) => aliases.includes(actor),
  );
}
function membership(m: ProjectMember | null) {
  if (!m) return "No access";
  return (
    m.role +
    " · " +
    (m.expiresAt === null
      ? "No expiry"
      : "Until " + new Date(m.expiresAt).toLocaleString())
  );
}

export function ProjectMembers({ deployment }: { deployment: Deployment }) {
  const [directory] = useState(() => sampleDirectory(deployment));
  const [view, refresh] = useState(() => directory.read());
  const [target, pick] = useState(2);
  const [notice, say] = useState("");
  const { roster, history, omitted } = view;
  const current = roster.members.find((m) => m.actor === target);
  const destination = useRef<HTMLSelectElement>(null);
  function commit(edit: MembershipEdit) {
    try {
      const next = directory.change(edit);
      refresh(next);
      say(
        "Sample member " +
          target +
          " · " +
          membership(
            next.roster.members.find((m) => m.actor === target) ?? null,
          ),
      );
      destination.current?.focus();
    } catch {
      say("Change unavailable. Review the role and expiry and try again.");
    }
  }
  return (
    <section
      className="ah-project sample-members"
      aria-label="Sample project membership"
    >
      <div>
        <b>
          Service {deployment.service} · {deployment.runtime} ·{" "}
          {deployment.environment} · v{deployment.release}
        </b>
        <p>
          Sample error policy · You are steward 1. Closing setup resets these
          members. No live access changes.
        </p>
      </div>
      <div className="ah-project-fields">
        <label>
          Sample member
          <select
            ref={destination}
            value={target}
            onChange={(e) => {
              pick(Number(e.target.value));
              say("");
            }}
          >
            {aliases.map((actor) => {
              const m = roster.members.find((m) => m.actor === actor);
              return (
                <option key={actor} value={actor}>
                  Member {actor} · {m?.role ?? "No access"}
                </option>
              );
            })}
          </select>
        </label>
      </div>
      <MemberEdit
        key={target + "-" + roster.revision}
        current={current}
        commit={commit}
        target={target}
        policy={roster.policy}
        revision={roster.revision}
      />
      <p role="status">{notice}</p>
      <details>
        <summary>Change history · {roster.revision - 1}</summary>
        {!history.length && <p>No changes to this sample yet.</p>}
        {history
          .slice()
          .reverse()
          .map((item) => (
            <article key={item.revision}>
              <b>
                Member {item.after?.actor ?? item.before?.actor} · {item.reason}
              </b>
              <p>
                {membership(item.before)} → {membership(item.after)}
              </p>
              <p>
                Steward {item.by} · {new Date(item.at).toLocaleString()} ·
                Revision {item.revision}
              </p>
            </article>
          ))}
        {omitted > 0 && <p>{omitted} earlier changes omitted.</p>}
      </details>
    </section>
  );
}

function MemberEdit({
  target,
  current,
  commit,
  policy,
  revision,
}: {
  target: number;
  current?: ProjectMember;
  commit: (edit: MembershipEdit) => void;
  policy: CapturePolicy;
  revision: number;
}) {
  const [role, choose] = useState<ProjectRole | "remove">(
    current?.role ?? "viewer",
  );
  const [duration, setDuration] = useState(current ? "keep" : "1");
  const remove = role === "remove";
  const unchanged =
    current?.role === role &&
    (duration === "keep" ||
      (duration === "never" && current.expiresAt === null));
  function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get(
      "reason",
    ) as MembershipEdit["reason"];
    if (role === "remove")
      commit({ policy, revision, reason, action: "remove", target });
    else {
      const expiresAt =
        duration === "keep"
          ? (current?.expiresAt ?? null)
          : duration === "never"
            ? null
            : Date.now() + Number(duration) * 86400000;
      commit({
        policy,
        revision,
        reason,
        action: current ? "update" : "add",
        member: { actor: target, role, expiresAt },
      });
    }
  }
  return (
    <form className="ah-project" onSubmit={apply}>
      <p>Current · {membership(current ?? null)}</p>
      <div className="ah-project-fields">
        <label>
          New role
          <select
            value={role}
            onChange={(e) => choose(e.target.value as typeof role)}
          >
            {projectRoles.map((r) => (
              <option key={r} value={r}>
                {r[0].toUpperCase() + r.slice(1)}
              </option>
            ))}
            {current && <option value="remove">Remove access</option>}
          </select>
        </label>
        {!remove && (
          <label>
            Expiry
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            >
              {current && <option value="keep">Keep current</option>}
              <option value="1">In 24 hours</option>
              <option value="7">In 7 days</option>
              <option value="never">No expiry</option>
            </select>
          </label>
        )}
        <label>
          Reason
          <select required key={String(remove)} name="reason" defaultValue="">
            <option value="" disabled>
              Choose reason
            </option>
            <option value="review">Access review</option>
            <option value="rotation">Team rotation</option>
            {remove ? (
              <option value="departure">Departure</option>
            ) : (
              <option value="onboarding">Onboarding</option>
            )}
          </select>
        </label>
      </div>
      <p>
        {role === "remove"
          ? "Member " + target + " will lose access to this sample deployment."
          : rights[role]}
      </p>
      <button
        className="member-apply"
        data-remove={remove}
        disabled={unchanged}
        type="submit"
      >
        {remove
          ? "Remove sample access"
          : current
            ? "Update sample access"
            : "Add sample member"}
      </button>
    </form>
  );
}
