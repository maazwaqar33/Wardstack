import { useEffect, useState, type FormEvent } from "react";
import { UserPlus, ShieldOff, RefreshCw, Laptop, Clock3 } from "lucide-react";
import "./operators.css";

type Operator = {
  assignments: boolean;
  name: string;
  role: "viewer" | "reviewer";
  version: string;
  device: string;
  registered_at: string | null;
  expires_at: string | null;
};

export async function readOperators(signal: AbortSignal, expired: () => void) {
  const res = await fetch("/v1/operators", { cache: "no-store", signal });
  if (signal.aborted) return;
  if (res.status === 403) {
    expired();
    return;
  }
  if (!res.ok) throw Error();
  const list: Operator[] = await res.json();
  if (!Array.isArray(list) || list.length > 100) throw Error();
  return list;
}

const operations: Record<string, string> = {
  "operator.invite.viewer": "Viewer invited",
  "operator.invite.reviewer": "Reviewer invited",
  "operator.activate": "Device registered",
  "operator.revoke": "Access revoked or invitation cancelled",
  "operator.cases.allow": "Assigned summaries allowed",
  "operator.cases.remove": "Assigned summaries removed",
};
type Activity = { name: string; operation: string; at: string };
function timestamp(value: string) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
function RecentActivity({
  expired,
  filter,
}: {
  expired: () => void;
  filter: string;
}) {
  const [items, show] = useState<Activity[]>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const response = await fetch("/v1/operators/activity", {
          signal,
          cache: "no-store",
        });
        if (signal.aborted) return;
        if (response.status === 403) {
          expired();
          return;
        }
        if (!response.ok) throw Error();
        const data: Activity[] = await response.json();
        if (
          !Array.isArray(data) ||
          data.length > 50 ||
          data.some(
            (row) =>
              !Object.hasOwn(operations, row.operation) ||
              typeof row.name !== "string" ||
              !Number.isFinite(Date.parse(row.at)),
          )
        )
          throw Error();
        if (!signal.aborted) show(data);
      } catch {
        if (!signal.aborted) fail(true);
      }
    }
    void load();
    return () => controller.abort();
  }, []);
  if (failed)
    return <p role="alert">Couldn’t load activity. Refresh to try again.</p>;
  if (!items) return <p role="status">Loading recent activity…</p>;
  const shown = items.filter((item) => item.name.includes(filter));
  return (
    <>
      <small>
        Up to 50 team changes from the latest 500 retained audit entries in this
        location. Earlier registrations may be outside this window.
      </small>
      {!shown.length ? (
        <p role="status">No matching changes in this window.</p>
      ) : (
        <ol className="team-activity">
          {shown.map((item, i) => (
            <li key={i}>
              <strong>{item.name}</strong> · {operations[item.operation]}
              <small>
                <time dateTime={item.at}>{timestamp(item.at)}</time>
              </small>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export function OperatorDirectory({
  busy,
  start,
  expired,
}: {
  busy: boolean;
  start: (event: FormEvent<HTMLFormElement>) => void;
  expired: () => void;
}) {
  const [entries, setEntries] = useState<Operator[]>();
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [role, setRole] = useState("viewer");
  const [filter, setFilter] = useState("");
  const [view, choose] = useState("all");
  const [inviting, invite] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const list = await readOperators(controller.signal, expired);
        if (list && !controller.signal.aborted) setEntries(list);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [reload]);
  if (failed)
    return (
      <>
        <p role="alert">Couldn’t load operators.</p>
        <button
          className="primary"
          onClick={() => {
            setFailed(false);
            setReload((n) => n + 1);
          }}
        >
          Try again
        </button>
      </>
    );
  if (!entries)
    return (
      <div role="status" aria-label="Loading operators" className="skeleton" />
    );
  const query = filter.trim().toLowerCase();
  const registered = entries.filter((entry) => entry.registered_at);
  const views = [
    { label: "All members", id: "all", items: entries },
    { label: "Registered devices", id: "devices", items: registered },
    {
      label: "Invitations",
      id: "pending",
      items: entries.filter((e) => !e.registered_at),
    },
    {
      label: "Inventory reviewers",
      id: "reviewers",
      items: registered.filter((e) => e.role === "reviewer"),
    },
    {
      label: "Assigned summaries",
      id: "assigned",
      items: registered.filter((e) => e.assignments),
    },
  ];
  const shown =
    views
      .find((v) => v.id === view)
      ?.items.filter((e) =>
        (e.name + " " + e.device).toLowerCase().includes(query),
      ) ?? [];
  const activity = view === "activity";
  return (
    <div className="operator-directory">
      <div className="team-heading">
        <h2>Team access</h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setEntries(undefined);
            setReload((n) => n + 1);
          }}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>
      <small>
        {registered.length} registered · {entries.length - registered.length}{" "}
        invited · {100 - entries.length} places available
      </small>
      <p>
        Inventory roles cover all sources in this location. Assigned incident
        summaries require separate permission.
      </p>
      {entries.length < 100 ? (
        <>
          <button
            type="button"
            className="team-invite"
            disabled={busy}
            aria-expanded={inviting}
            onClick={() => invite(!inviting)}
          >
            <UserPlus size={16} />
            {inviting ? "Close invitation" : "Invite operator"}
          </button>
          {inviting && (
            <form onSubmit={start}>
              <input type="hidden" name="action" value="operator.invite" />
              <label>
                Operator name
                <input
                  name="name"
                  required
                  minLength={3}
                  maxLength={64}
                  pattern="[A-Za-z0-9][A-Za-z0-9._\-]*"
                  placeholder="e.g. sam.lee"
                  autoComplete="off"
                />
              </label>
              <label>
                Inventory role
                <select
                  name="role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                >
                  <option value="viewer">Viewer</option>
                  <option value="reviewer">Reviewer</option>
                </select>
              </label>
              <small>
                {role === "viewer"
                  ? "Read inventory and decision history."
                  : "Read inventory and history, and record assessment decisions."}{" "}
                One registered device per operator.
              </small>
              <button className="primary" disabled={busy}>
                Review invitation
              </button>
            </form>
          )}
        </>
      ) : (
        <p>
          All 100 places are in use. Revoke an unused account or cancel an
          invitation to add someone.
        </p>
      )}
      <div className="team-filter">
        <select
          aria-label="Team view"
          value={view}
          onChange={(e) => {
            choose(e.target.value);
            setFilter("");
          }}
        >
          {views.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label} · {v.items.length}
            </option>
          ))}
          <option value="activity">Recent activity</option>
        </select>
        <input
          type="search"
          aria-label={activity ? "Find operator" : "Find operator or device"}
          placeholder={activity ? "Find operator" : "Find operator or device"}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      {activity ? (
        <RecentActivity expired={expired} filter={query} />
      ) : !entries.length ? (
        <small>No active operators or pending invitations.</small>
      ) : !shown.length ? (
        <small role="status">No matching operators.</small>
      ) : null}
      {shown.map((v) => (
        <form key={v.name} className="operator-row" onSubmit={start}>
          <input type="hidden" name="name" value={v.name} />
          <input type="hidden" name="version" value={v.version} />
          <div>
            <strong>{v.name}</strong> · {v.role}
            {v.registered_at ? (
              <>
                <small className="team-status">
                  <Laptop aria-hidden="true" size={16} />
                  {v.device} · Registered {timestamp(v.registered_at)}
                </small>
                <small>
                  {v.role === "reviewer"
                    ? "Read and assess inventory"
                    : "Read inventory"}{" "}
                  ·{" "}
                  {v.assignments
                    ? "Assigned summaries allowed"
                    : "No incident access"}
                </small>
              </>
            ) : (
              <small className="team-status pending">
                <Clock3 aria-hidden="true" size={16} />
                No access · Invitation expires {timestamp(v.expires_at!)}
              </small>
            )}
          </div>
          <button
            name="action"
            value="operator.revoke"
            disabled={busy}
            aria-label={
              (v.registered_at
                ? "Revoke access for "
                : "Cancel invitation for ") + v.name
            }
          >
            <ShieldOff size={16} />
            {v.registered_at ? "Revoke" : "Cancel"}
          </button>
          {v.registered_at && (
            <button
              className="assignment-access"
              name="action"
              value={
                v.assignments ? "operator.cases.remove" : "operator.cases.allow"
              }
              disabled={busy}
              aria-label={
                (v.assignments
                  ? "Remove assigned summaries for "
                  : "Allow assigned summaries for ") + v.name
              }
            >
              {v.assignments
                ? "Remove assigned summaries"
                : "Allow assigned summaries"}
            </button>
          )}
        </form>
      ))}
    </div>
  );
}
