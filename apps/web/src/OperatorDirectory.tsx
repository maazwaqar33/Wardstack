import { useEffect, useState, type FormEvent } from "react";
import { UserPlus, ShieldOff } from "lucide-react";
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
  const shown = entries.filter((e) =>
    (e.name + " " + e.device)
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  return (
    <div className="operator-directory">
      {entries.length < 100 ? (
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
            <UserPlus size={17} />
            Invite operator
          </button>
        </form>
      ) : (
        <p>
          All 100 places are in use. Revoke an unused account or cancel an
          invitation to add someone.
        </p>
      )}
      <h2>Operators and invitations · {entries.length}</h2>
      {entries.length > 5 && (
        <input
          type="search"
          aria-label="Find operator or device"
          placeholder="Find operator or device"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      {!entries.length ? (
        <small>No active operators or pending invitations.</small>
      ) : !shown.length ? (
        <small>No matching operators.</small>
      ) : null}
      {shown.map((v) => (
        <form key={v.name} className="operator-row" onSubmit={start}>
          <input type="hidden" name="name" value={v.name} />
          <input type="hidden" name="version" value={v.version} />
          <div>
            <strong>{v.name}</strong> · {v.role}
            <small>
              {v.registered_at
                ? "Device · " + v.device
                : "Invitation expires " +
                  new Date(v.expires_at!).toLocaleTimeString()}
            </small>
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
