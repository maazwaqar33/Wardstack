import { useEffect, useRef, useState } from "react";
import { CalendarClock } from "lucide-react";
import { validAlias, type Scope } from "./grants";
import { interval, reasons, type View } from "./reviewData";
import {
  demoLedger,
  demoPage,
  demoReminder,
  demoReviews,
  demoSave,
  key,
  reasonText,
  zoned,
  type Change,
  type Schedule,
  type Page,
  type Ledger,
  type Reminder,
} from "./privilegeData";

const endpoint = "/v1/privilege-reviews";
const zones = Array.from(
  new Set([
    "UTC",
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(Intl.supportedValuesOf?.("timeZone") ?? []),
  ]),
);
type Save = (choice: Change) => void;
function ScheduleForm({ row, save }: { row?: Schedule; save: Save }) {
  const [custom, choose] = useState(!!row && ![-1, 1, 7].includes(row.days));
  const [error, fail] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const directory = row?.directory ?? String(data.get("directory"));
        const identity = row?.identity ?? String(data.get("identity"));
        const days = String(data.get(custom ? "custom" : "days"));
        if (!validAlias(directory) || !validAlias(identity)) {
          fail("Use positive numeric aliases for both IDs.");
          return;
        }
        fail("");
        save({
          directory,
          identity,
          version: row?.version ?? "0",
          days,
          zone: String(data.get("zone")),
          action: "start",
          reason: "scheduled",
        });
      }}
    >
      {!row && (
        <div className="identity-files">
          <label>
            Directory source ID
            <input
              name="directory"
              required
              inputMode="numeric"
              maxLength={20}
            />
          </label>
          <label>
            Identity alias
            <input
              name="identity"
              required
              inputMode="numeric"
              maxLength={20}
            />
          </label>
        </div>
      )}
      <div className="identity-files">
        <label>
          Repeat
          <select
            name="days"
            defaultValue={custom ? "custom" : (row?.days ?? 7)}
            onChange={(e) => choose(e.target.value === "custom")}
          >
            <option value="1">Daily</option>
            <option value="7">Weekly</option>
            <option value="-1">Monthly</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        <label>
          Time zone
          <select
            name="zone"
            defaultValue={
              row?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
            }
          >
            {(row && !zones.includes(row.zone)
              ? [row.zone, ...zones]
              : zones
            ).map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        </label>
      </div>
      {custom && (
        <label>
          Days between reviews
          <input
            name="custom"
            type="number"
            min="1"
            max="365"
            required
            defaultValue={row && row.days > 0 ? row.days : 14}
          />
        </label>
      )}
      <p className="review-meta">
        First review due now. Future reviews are due at noon in the selected
        zone after each decision.
      </p>
      <label className="identity-consent">
        <input type="checkbox" required />
        I’ve verified that these aliases are approved for stored reviews.
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="review-save">
        {row ? "Restart schedule" : "Start schedule"}
      </button>
    </form>
  );
}

function Actions({ row, save }: { row: Schedule; save: Save }) {
  const [choice, set] = useState("");
  const { directory, identity, version } = row;
  const id = { directory, identity, version };
  if (!row.due_at)
    return (
      <details>
        <summary>Restart schedule</summary>
        <ScheduleForm row={row} save={save} />
      </details>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!choice) return;
        const action =
          choice === "cancelled"
            ? "cancel"
            : choice === "follow_up"
              ? "recheck"
              : choice === "expected"
                ? "confirm"
                : "flag";
        save({ ...id, action, reason: choice });
      }}
    >
      <select
        aria-label={"Action for directory and identity " + key(row)}
        required
        value={choice}
        onChange={(e) => set(e.target.value)}
      >
        <option value="">Choose action</option>
        {row.ready &&
          Object.entries(reasons).map(([value, label]) => (
            <option key={value} value={value}>
              {value === "expected" ? "Confirm" : "Flag"} · {label}
            </option>
          ))}
        {row.flagged && !row.ready && (
          <option value="follow_up">Review again now</option>
        )}
        <option value="cancelled">Cancel schedule</option>
      </select>
      {choice && (
        <button className="review-save">
          {choice === "cancelled"
            ? "Confirm cancellation"
            : choice === "follow_up"
              ? "Start follow-up"
              : "Record decision"}
        </button>
      )}
    </form>
  );
}
function useReminder(
  scope: Scope | undefined,
  pending: boolean,
  revision: number,
  expired?: () => void,
) {
  const [result, setResult] = useState<Reminder | "unavailable" | null>(null);
  const onExpired = useRef(expired);
  useEffect(() => {
    onExpired.current = expired;
  }, [expired]);
  useEffect(() => {
    if (!scope || pending) return;
    let current: AbortController | undefined;
    async function read() {
      current?.abort();
      if (document.hidden) return;
      current = new AbortController();
      const { signal } = current;
      try {
        const response = await fetch(endpoint + "?view=summary", {
          signal,
          cache: "no-store",
        });
        if (signal.aborted) return;
        if (response.status === 403) {
          onExpired.current?.();
          return;
        }
        if (!response.ok) throw Error();
        const body: Reminder = await response.json();
        if (!signal.aborted) setResult(body);
      } catch {
        if (!signal.aborted) setResult("unavailable");
      }
    }
    void read();
    const interval = window.setInterval(read, 300000);
    document.addEventListener("visibilitychange", read);
    return () => {
      current?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", read);
    };
  }, [scope?.workspace, scope?.location, pending, revision]);
  return result;
}

export function PrivilegeReviews({
  scope,
  expired,
}: {
  scope?: Scope;
  expired?: () => void;
}) {
  const [open, toggle] = useState(false);
  const [demo, update] = useState(demoReviews);
  const [view, choose] = useState<View>("due");
  const [cursors, page] = useState<string[]>([]);
  const [selected, select] = useState("");
  const [versions, setVersions] = useState<string[]>([]);
  const before = versions.at(-1);
  const [ledger, history] = useState<Ledger | null>(null);
  const [result, show] = useState<Page | null>(null);
  const [notice, announce] = useState("");
  const [error, fail] = useState("");
  const [pending, wait] = useState(false);
  const [revision, refresh] = useState(0);
  const [creating, create] = useState(false);
  const posting = useRef<AbortController | null>(null);
  const after = cursors.at(-1);
  const liveReminder = useReminder(scope, pending, revision, expired);
  const reminder = scope ? liveReminder : demoReminder(demo);
  const data = scope ? result : demoPage(demo, view, after);
  const entries = scope ? ledger : demoLedger(demo, selected, before);
  const oldest = entries?.items.at(-1)?.version;
  function visitHistory(stack: string[]) {
    setVersions(stack);
    history(null);
    fail("");
  }
  useEffect(() => () => posting.current?.abort(), []);
  useEffect(() => {
    if (!scope || !open || pending) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const query = new URLSearchParams(
        selected
          ? { history: selected, ...(before ? { before } : {}) }
          : { view, ...(after ? { after } : {}) },
      );
      try {
        const response = await fetch(endpoint + "?" + query, {
          signal,
          cache: "no-store",
        });
        if (signal.aborted) return;
        if (response.status === 403) {
          expired?.();
          return;
        }
        if (!response.ok) throw Error();
        const body = await response.json();
        if (signal.aborted) return;
        if (selected) history(body);
        else show(body);
      } catch {
        if (!signal.aborted)
          fail("Couldn’t read privilege reviews. Refresh to try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [
    open,
    view,
    after,
    before,
    selected,
    revision,
    pending,
    scope?.workspace,
    scope?.location,
  ]);
  function reset(next: View, stack: string[] = []) {
    choose(next);
    page(stack);
    select("");
    visitHistory([]);
    show(null);
    announce("");
    refresh((v) => v + 1);
  }
  async function save(choice: Change) {
    if (posting.current) return;
    fail("");
    announce("");
    const controller = new AbortController();
    posting.current = controller;
    wait(true);
    try {
      if (scope) {
        const response = await fetch(endpoint, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json", "X-Wardstack": "1" },
          body: JSON.stringify(choice),
        });
        if (controller.signal.aborted) return;
        if (response.status === 403) {
          expired?.();
          return;
        }
        if (!response.ok)
          throw Error(response.status === 409 ? "conflict" : "save");
      } else update(demoSave(demo, choice));
      create(false);
      reset(
        choice.action === "start" || choice.action === "recheck"
          ? "due"
          : choice.action === "flag"
            ? "flagged"
            : "all",
      );
      announce(
        "Directory " +
          choice.directory +
          " · Identity " +
          choice.identity +
          " · " +
          reasonText[choice.reason] +
          ".",
      );
    } catch (err) {
      if (!controller.signal.aborted)
        fail(
          err instanceof Error && err.message === "conflict"
            ? "Schedule already exists or has changed. Refresh All and check its history."
            : "Update unconfirmed. Refresh and check history before retrying.",
        );
    } finally {
      posting.current = null;
      if (!controller.signal.aborted) wait(false);
    }
  }
  return (
    <details
      className="grant-review privilege-panel"
      onToggle={(e) => {
        if (e.target === e.currentTarget) {
          toggle(e.currentTarget.open);
          if (e.currentTarget.open) {
            choose(
              reminder &&
                reminder !== "unavailable" &&
                !reminder.due &&
                reminder.flagged
                ? "flagged"
                : "due",
            );
          } else {
            reset(view);
            create(false);
          }
        }
      }}
    >
      <summary>
        <CalendarClock size={16} />
        User privilege reviews
        <span className="privilege-reminder" role="status">
          {!reminder
            ? "Checking…"
            : reminder === "unavailable"
              ? "Counts unavailable"
              : reminder.due || reminder.flagged
                ? `${reminder.due} due · ${reminder.flagged} flagged`
                : "No reviews due"}
        </span>
      </summary>
      {open && (
        <>
          <p className="review-meta">
            {scope
              ? "Owner · Workspace " +
                scope.workspace +
                " · Location " +
                scope.location
              : "Sample data · Changes last until you leave this view"}{" "}
            · Check approved evidence before deciding. Reviews never change
            permissions.
          </p>
          {reminder === "unavailable" ? (
            <p className="review-meta">Refresh to retry the counts.</p>
          ) : (
            reminder && (
              <p className="review-meta">
                {reminder.oldest_due && (
                  <>Oldest due {zoned(reminder.oldest_due, "UTC")} · </>
                )}
                Checked {zoned(reminder.checked_at, "UTC")}
              </p>
            )
          )}
          <fieldset disabled={pending}>
            <button aria-expanded={creating} onClick={() => create(!creating)}>
              {creating ? "Close form" : "New schedule"}
            </button>
            {creating && <ScheduleForm save={save} />}
            <div
              className="review-tabs"
              role="group"
              aria-label="Privilege schedules"
            >
              {(["due", "flagged", "all"] as const).map((tab) => (
                <button
                  key={tab}
                  aria-pressed={view === tab}
                  onClick={() => reset(tab)}
                >
                  {tab === "due"
                    ? "Due"
                    : tab === "flagged"
                      ? "Flagged"
                      : "All"}
                </button>
              ))}
              <button onClick={() => reset(view)}>Refresh</button>
            </div>
            {error && <p role="alert">{error}</p>}
            <div role="status">
              {pending
                ? "Saving…"
                : notice || (!data && !error ? "Loading…" : "")}
            </div>
            {data?.items.length === 0 && (
              <p className="review-meta">No schedules in this view.</p>
            )}
            {data?.items.map((row) => (
              <div className="review-agent" key={key(row) + "/" + row.version}>
                <div className="review-title">
                  <strong>
                    Directory {row.directory} · Identity {row.identity}
                  </strong>
                  <span data-due={row.ready}>
                    {!row.due_at
                      ? "Cancelled"
                      : row.ready
                        ? "Due"
                        : "Scheduled"}
                  </span>
                </div>
                {row.flagged && (
                  <div className="review-flag">Follow-up required</div>
                )}
                <div className="review-meta">
                  {interval(row.days)} ·{" "}
                  {row.due_at ? zoned(row.due_at, row.zone) : row.zone}
                </div>
                <Actions row={row} save={save} />
                <button
                  aria-expanded={selected === key(row)}
                  onClick={() => {
                    visitHistory([]);
                    select(selected === key(row) ? "" : key(row));
                  }}
                >
                  History
                </button>
                {selected === key(row) && (
                  <div className="review-timeline">
                    <div role="status">
                      {!entries ? (
                        !error && "Loading history…"
                      ) : entries.items.length ? (
                        <>
                          Page {versions.length + 1} · Versions{" "}
                          {entries.items[0].version}–{oldest}
                        </>
                      ) : before ? (
                        "No older changes retained."
                      ) : (
                        "No retained changes."
                      )}
                    </div>
                    {(before || entries?.more) && (
                      <div
                        className="review-page"
                        role="group"
                        aria-label="Decision history"
                      >
                        <button
                          disabled={!before}
                          onClick={() => visitHistory(versions.slice(0, -1))}
                        >
                          Newer
                        </button>
                        <button
                          disabled={!entries?.more || !oldest}
                          onClick={() =>
                            oldest && visitHistory([...versions, oldest])
                          }
                        >
                          Older
                        </button>
                      </div>
                    )}
                    {entries?.items.map((entry) => (
                      <p key={entry.version}>
                        <strong>
                          {entry.action === "flag" ? "Flagged · " : ""}
                          {reasonText[entry.reason]}
                        </strong>
                        <br />v{entry.version} ·{" "}
                        {zoned(entry.changed_at, entry.zone)} ·{" "}
                        {interval(entry.days)}
                        {entry.due_at && (
                          <>
                            <br />
                            Due · {zoned(entry.due_at, entry.zone)}
                          </>
                        )}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {(after || data?.next) && (
              <div className="review-page">
                <button
                  disabled={!after}
                  onClick={() => reset(view, cursors.slice(0, -1))}
                >
                  Previous
                </button>
                <button
                  disabled={!data?.next}
                  onClick={() =>
                    data?.next && reset(view, [...cursors, data.next])
                  }
                >
                  Next
                </button>
              </div>
            )}
          </fieldset>
        </>
      )}
    </details>
  );
}
