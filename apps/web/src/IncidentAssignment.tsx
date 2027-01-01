import { useEffect, useRef, useState } from "react";
import { UserRoundPlus, X } from "lucide-react";
import type { Detail } from "./OwnerResponses";

type Case = Detail["incident"];
export type AssignmentChoice =
  | { action: "assign"; reason: "assigned"; assignee: string; grant: string }
  | { action: "unassign"; reason: "cleared" };

export function assignmentStatus(row: Case) {
  if (row.assignment_active === false && row.assignee === undefined)
    return "unassigned";
  if (typeof row.assignee === "string" && row.assignee) {
    if (row.assignment_active === false) return "inactive";
    if (row.assignment_active === true) return "assigned";
  }
  return "unknown";
}

export function AssignmentTrigger({
  row,
  open,
  saving,
  toggle,
}: {
  row: Case;
  open: boolean;
  saving: boolean;
  toggle: () => void;
}) {
  const action = row.assignee ? "Reassign" : "Assign";
  const Icon = open ? X : UserRoundPlus;
  return (
    <button
      type="button"
      id={"assign-" + row.id}
      className="assignment-trigger"
      disabled={saving}
      aria-expanded={open}
      aria-controls={open ? "assignment-" + row.id : undefined}
      aria-label={
        (open ? "Cancel assignment for" : action) + " incident " + row.id
      }
      onClick={toggle}
    >
      <Icon size={15} aria-hidden="true" /> {open ? "Cancel" : action}
    </button>
  );
}

export function Assignment({
  detail,
  saving,
  save,
}: {
  detail: Detail;
  saving: boolean;
  save: (c: Case, choice: AssignmentChoice) => void;
}) {
  const c = detail.incident;
  const current = c.assignment_active ? (c.assignee ?? "") : "";
  const [selected, choose] = useState(current);
  const candidate = detail.candidates.find((v) => v.name === selected);
  return (
    <form
      className="case-assignee"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving) return;
        if (selected && candidate && selected !== current)
          save(c, {
            action: "assign",
            reason: "assigned",
            assignee: selected,
            grant: candidate.grant,
          });
        else if (!selected && c.assignee)
          save(c, { action: "unassign", reason: "cleared" });
      }}
    >
      <label>
        Assigned operator
        <select
          disabled={saving || detail.candidates.length === 0}
          value={selected}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">
            {c.assignee && !c.assignment_active
              ? "No active operator"
              : "Unassigned"}
          </option>
          {detail.candidates.map((entry) => (
            <option key={entry.name} value={entry.name}>
              {entry.name}
            </option>
          ))}
        </select>
      </label>
      {(selected !== current || (c.assignee && !c.assignment_active)) && (
        <button className="primary" disabled={saving} type="submit">
          {!selected ? "Clear assignment" : c.assignee ? "Reassign" : "Assign"}
        </button>
      )}
      {c.assignee && !c.assignment_active && (
        <small>
          Inactive assignment · {c.assignee}. Clear or reassign this case.
        </small>
      )}
      <small>
        {!detail.candidates.length
          ? "No eligible operators. Allow assigned summaries for a registered operator in Operators and devices."
          : "Shares a read-only summary. Review and escalation stay unchanged."}
      </small>
    </form>
  );
}

// Mount only for the selected row. A permission change can invalidate a
// recorded assignment even when the incident version hasn't changed.
export function InlineAssignment({
  row,
  read,
  saving,
  save,
  refreshList,
}: {
  row: Case;
  read: (id: string, signal: AbortSignal) => Promise<Detail | string>;
  saving: boolean;
  save: (c: Case, choice: AssignmentChoice, conflict: () => void) => void;
  refreshList: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [detail, show] = useState<Detail>();
  const [error, fail] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const data = await read(row.id, signal);
        if (signal.aborted) return;
        if (typeof data === "string") return fail(data);
        const c = data.incident;
        if (
          c.version !== row.version ||
          c.state !== row.state ||
          c.assignee !== row.assignee ||
          c.assignment_active !== row.assignment_active ||
          c.id !== row.id ||
          assignmentStatus(c) === "unknown"
        ) {
          fail(
            "This incident or its assignment changed. Refresh the list before assigning.",
          );
          return;
        }
        const names = new Set<string>();
        for (const candidate of data.candidates) {
          if (
            typeof candidate.name !== "string" ||
            !candidate.name ||
            names.has(candidate.name) ||
            typeof candidate.grant !== "string" ||
            !/^[1-9]\d{0,19}$/.test(candidate.grant)
          )
            throw Error();
          names.add(candidate.name);
        }
        if (c.assignment_active && (!c.assignee || !names.has(c.assignee)))
          throw Error();
        show(data);
      } catch {
        if (!signal.aborted)
          fail("Couldn’t load eligible operators. Refresh the list to retry.");
      }
    }
    void load();
    return () => controller.abort();
  }, [read, row]);
  useEffect(() => {
    if (
      (!detail && !error) ||
      document.activeElement?.id !== "assign-" + row.id
    )
      return;
    const field = panel.current?.querySelector<HTMLElement>(
      "select:enabled, button[type=button]:enabled",
    );
    (field ?? panel.current)?.focus();
  }, [detail, error, row.id]);
  return (
    <div
      className="inline-assignment"
      ref={panel}
      tabIndex={-1}
      id={"assignment-" + row.id}
      role="group"
      aria-label={"Assignment for incident " + row.id}
    >
      {error ? (
        <div role="alert">
          {error}{" "}
          <button type="button" disabled={saving} onClick={refreshList}>
            Refresh incidents
          </button>
        </div>
      ) : detail ? (
        <Assignment
          detail={detail}
          saving={saving}
          save={(record, choice) =>
            save(record, choice, () => {
              fail(
                "The incident or operator access changed. Refresh before assigning again.",
              );
              requestAnimationFrame(() =>
                panel.current
                  ?.querySelector<HTMLButtonElement>("button[type=button]")
                  ?.focus(),
              );
            })
          }
        />
      ) : (
        <small role="status">Loading eligible operators…</small>
      )}
    </div>
  );
}
