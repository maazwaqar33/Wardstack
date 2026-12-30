import { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  RefreshCw,
  ChevronDown,
  CircleCheck,
  Flag,
} from "lucide-react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { date, interval } from "./reviewData";
import type { Scope } from "./grants";
import {
  labels,
  outcomes,
  readSample,
  sampleHistory,
  type Choice,
  type Page,
  type Schedule,
  type Snapshot,
  type View,
} from "./accountHistory";

export type Approval = (
  source: string,
  version: string,
  days: number,
) => Promise<void>;
type Owner = { scope: Scope; expired: () => void; approveAccounts: Approval };
const endpoint = "/v1/account-reviews";

function ScheduleControl({
  schedule: s,
  retentionDays,
  configured,
  disabled,
  save,
}: {
  schedule: Schedule;
  retentionDays: number;
  configured: boolean;
  disabled: boolean;
  save: (days: number) => void;
}) {
  const [days, select] = useState(s.days || 7);
  if (!s.active)
    return (
      <div className="review-meta">
        Source {s.source} is revoked. New captures are disabled.
      </div>
    );
  return (
    <div className="review-evidence">
      <strong>
        Source {s.source} · {interval(s.days)}
      </strong>
      {s.suspended ? (
        <div className="review-flag">
          Suspended · Check the export directory before approving again.
        </div>
      ) : (
        s.due_at && <div>Next due · {date(s.due_at)}</div>
      )}
      {configured && (
        <>
          <div className="review-meta">
            Approval starts a new baseline at the next scheduler check. Reads
            prepared WSA1 exports only. Counts and file fingerprints appear in
            history for {retentionDays} {retentionDays === 1 ? "day" : "days"}.
            {days > 0 &&
              days >= retentionDays &&
              " The prior snapshot may expire before the next capture."}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save(days);
            }}
          >
            <select
              value={days}
              aria-label="Account snapshot interval"
              disabled={disabled}
              onChange={(e) => select(Number(e.target.value))}
            >
              {[1, 7, 30].map((d) => (
                <option value={d} key={d}>
                  {interval(d)}
                </option>
              ))}
            </select>
            <button
              className="review-save"
              disabled={disabled || (days === s.days && !s.suspended)}
            >
              Approve schedule
            </button>
          </form>
        </>
      )}
      {s.days > 0 && (
        <button type="button" disabled={disabled} onClick={() => save(0)}>
          Pause schedule
        </button>
      )}
    </div>
  );
}

function Capture({
  item: a,
  selected,
  disabled,
  open,
  decide,
}: {
  item: Snapshot;
  selected: boolean;
  disabled: boolean;
  open: () => void;
  decide: (v: Choice) => void;
}) {
  const compared = a.outcome === "compared";
  return (
    <div className="review-agent">
      <div className="review-title">
        {selected ? (
          <strong>{date(a.captured_at)}</strong>
        ) : (
          <button type="button" disabled={disabled} onClick={open}>
            Source {a.source} · History
          </button>
        )}
        {a.new_admins > 0 && (
          <span data-due="true">
            {a.new_admins} new admin{a.new_admins === 1 ? "" : "s"}
          </span>
        )}
      </div>
      {!selected && <div className="review-meta">{date(a.captured_at)}</div>}
      <div
        className={a.observed_at && a.outcome !== "gap" ? "" : "review-flag"}
      >
        {outcomes[a.outcome]}
      </div>
      {a.observed_at && (
        <div>
          {a.accounts} accounts · {a.admins} admins
          {compared && " · " + a.differences + " differences"}
        </div>
      )}
      {a.incomplete && (
        <div className="review-flag">
          Partial coverage · Missing rows are inconclusive.
        </div>
      )}
      {a.unknowns > 0 && (
        <div className="review-flag">
          {a.unknowns} with unknown status or admin rights
        </div>
      )}
      <details className="account-evidence">
        <summary>Evidence</summary>
        <div className="review-meta">
          Schedule {a.version} · {interval(a.days)} · Due {date(a.due_at)}
        </div>
        {a.prior_at && <div>Previous · {date(a.prior_at)}</div>}
        {a.observed_at && <div>Export · {date(a.observed_at)}</div>}
        {a.digest && (
          <div className="review-meta">WSA1 · SHA-256 · {a.digest}</div>
        )}
      </details>
      {a.decision ? (
        <div className="review-meta">
          {a.decision === "reviewed" ? "Reviewed" : "Flagged for follow-up"} ·{" "}
          {date(a.decided_at)}
        </div>
      ) : (
        <Dropdown.Root>
          <Dropdown.Trigger
            className="review-save"
            disabled={disabled}
            aria-label={
              "Decision for source " +
              a.source +
              " captured " +
              date(a.captured_at)
            }
          >
            Decision <ChevronDown size={15} aria-hidden />
          </Dropdown.Trigger>
          <Dropdown.Portal>
            <Dropdown.Content
              className="account-decision-menu"
              align="start"
              sideOffset={4}
              collisionPadding={10}
            >
              <Dropdown.Item onSelect={() => decide("reviewed")}>
                <CircleCheck size={16} aria-hidden /> Mark reviewed
              </Dropdown.Item>
              <Dropdown.Item onSelect={() => decide("follow_up")}>
                <Flag size={16} aria-hidden /> Flag for follow-up
              </Dropdown.Item>
            </Dropdown.Content>
          </Dropdown.Portal>
        </Dropdown.Root>
      )}
    </div>
  );
}

export function AccountSnapshots({ owner }: { owner?: Owner }) {
  const [sample, setSample] = useState(sampleHistory);
  const [view, show] = useState<View>("pending");
  const [source, select] = useState("");
  const [input, type] = useState("");
  const [cursor, page] = useState<string[]>([]);
  const [data, setData] = useState<Page>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [notice, announce] = useState("");
  const [revision, refresh] = useState(0);
  const request = useRef<AbortController | null>(null);
  const before = cursor.at(-1);
  const local = !owner;
  function reload(message = "") {
    setData(undefined);
    fail("");
    announce(message);
    refresh((n) => n + 1);
  }
  function navigate(v: View, id = "") {
    page([]);
    show(v);
    type(id);
    select(id);
    reload();
  }
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      try {
        if (!owner) {
          setData(readSample(sample, source, view));
          return;
        }
        const params = new URLSearchParams();
        if (source) params.set("source", source);
        else if (view !== "pending") params.set("view", view);
        if (before) params.set("before", before);
        const res = await fetch(endpoint + (params.size ? "?" + params : ""), {
          cache: "no-store",
          signal,
        });
        if (signal.aborted) return;
        if (res.status === 403) {
          owner.expired();
          return;
        }
        if (res.status === 404)
          throw Error("No matching source in this location.");
        if (!res.ok)
          throw Error("Couldn’t load account reviews. Refresh to retry.");
        const result: Page = await res.json();
        if (
          result.schedule &&
          (!Number.isInteger(result.retention_days) ||
            !result.retention_days ||
            result.retention_days < 1 ||
            result.retention_days > 3650)
        )
          throw Error("Refresh to load the current retention period.");
        if (!signal.aborted) setData(result);
      } catch (e) {
        if (!signal.aborted)
          fail(
            e instanceof Error ? e.message : "Couldn’t load account reviews.",
          );
      }
    }
    void load();
    return () => controller.abort();
  }, [local, source, view, before, revision, sample]);
  useEffect(() => () => request.current?.abort(), []);
  async function save(
    change:
      | { schedule: Schedule; days: number }
      | { snapshot: Snapshot; decision: Choice },
  ) {
    if (busy) return;
    const c = new AbortController();
    request.current = c;
    wait(true);
    fail("");
    announce("");
    try {
      let message: string;
      if ("schedule" in change) {
        const { schedule, days } = change;
        if (owner)
          await owner.approveAccounts(schedule.source, schedule.version, days);
        else
          setSample((old) => ({
            ...old,
            schedules: old.schedules.map((s) =>
              s.source !== schedule.source
                ? s
                : {
                    ...s,
                    days,
                    version: String(Number(s.version) + 1),
                    due_at: days ? new Date().toISOString() : null,
                  },
            ),
          }));
        message = days ? "Schedule approved." : "Schedule paused.";
      } else {
        const { snapshot, decision } = change;
        if (owner) {
          const res = await fetch(endpoint, {
            method: "POST",
            signal: c.signal,
            headers: { "Content-Type": "application/json", "X-Wardstack": "1" },
            body: JSON.stringify({
              id: snapshot.id,
              source: snapshot.source,
              decision,
            }),
          });
          if (c.signal.aborted) return;
          if (res.status === 403) {
            owner.expired();
            return;
          }
          if (!res.ok)
            throw Error(
              res.status === 409
                ? "This review changed. Refresh before deciding."
                : "Couldn’t confirm the decision. Refresh before retrying.",
            );
        } else
          setSample((old) => ({
            ...old,
            items: old.items.map((a) =>
              a.id !== snapshot.id
                ? a
                : { ...a, decision, decided_at: new Date().toISOString() },
            ),
          }));
        message =
          decision === "reviewed"
            ? "Marked reviewed."
            : "Flagged for follow-up.";
      }
      if (!c.signal.aborted) reload(message);
    } catch (e) {
      if (!c.signal.aborted)
        fail(
          e instanceof DOMException
            ? "Approval cancelled."
            : e instanceof Error
              ? e.message
              : "Refresh and try again.",
        );
    } finally {
      if (!c.signal.aborted) wait(false);
    }
  }
  return (
    <details className="grant-review account-panel">
      <summary>
        <CalendarClock size={16} />
        Account snapshots
        {!source && view === "pending" && data?.items?.length
          ? " · " + data.items.length + (data.next ? "+" : "") + " pending"
          : ""}
      </summary>
      <div className="review-meta">
        {owner
          ? "Workspace " +
            owner.scope.workspace +
            " · Location " +
            owner.scope.location +
            " · Schedule changes require your passkey."
          : "Sample data · Changes reset when you leave. No files are read."}
      </div>
      <div className="review-tabs" role="group" aria-label="Account snapshots">
        {(["pending", "follow_up", "scheduled"] as const).map((v) => (
          <button
            type="button"
            key={v}
            disabled={busy}
            aria-pressed={!source && view === v}
            onClick={() => navigate(v)}
          >
            {labels[v]}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => reload()}
          aria-label="Refresh account snapshots"
        >
          <RefreshCw size={15} />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          navigate(view, input);
        }}
      >
        <input
          aria-label="Account source ID"
          value={input}
          onChange={(e) => type(e.target.value)}
          required
          pattern="[1-9][0-9]{0,19}"
          placeholder="Source ID"
          inputMode="numeric"
          disabled={busy}
        />
        <button className="review-save" disabled={busy}>
          Open source
        </button>
      </form>
      {error && <div role="alert">{error}</div>}
      <div role="status">{busy ? "Saving…" : notice}</div>
      {!data && !error && <div role="status">Loading snapshots…</div>}
      {data && !data.configured && (
        <div className="review-meta">
          Scheduled intake is off. Configure the private export directory to
          enable approvals.
        </div>
      )}
      {data?.schedule && (
        <ScheduleControl
          key={source + data.schedule.version}
          schedule={data.schedule}
          retentionDays={data.retention_days!}
          configured={data.configured}
          disabled={busy}
          save={(days) => void save({ schedule: data.schedule!, days })}
        />
      )}
      {data?.schedules?.map((s) => (
        <button
          className="account-source"
          type="button"
          disabled={busy}
          key={s.source}
          onClick={() => navigate(view, s.source)}
        >
          Source {s.source} · {interval(s.days)} ·{" "}
          {s.suspended ? "Suspended" : date(s.due_at)}
        </button>
      ))}
      {data?.items?.map((a) => (
        <Capture
          key={a.id}
          item={a}
          selected={!!source}
          disabled={busy}
          open={() => navigate(view, a.source)}
          decide={(decision) => void save({ snapshot: a, decision })}
        />
      ))}
      {(data?.items?.length === 0 || data?.schedules?.length === 0) && (
        <div className="review-meta">
          {source
            ? "No snapshots in this window."
            : view === "scheduled"
              ? "No approved schedules. Open a source to start."
              : view === "pending"
                ? "No snapshots awaiting review."
                : "No flagged snapshots."}
        </div>
      )}
      <div className="review-page">
        {cursor.length > 0 && (
          <button
            disabled={busy}
            onClick={() => {
              page(cursor.slice(0, -1));
              reload();
            }}
          >
            Previous
          </button>
        )}
        {data?.next && (
          <button
            disabled={busy}
            onClick={() => {
              page([...cursor, data.next!]);
              reload();
            }}
          >
            Next
          </button>
        )}
      </div>
    </details>
  );
}
