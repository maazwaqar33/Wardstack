import { useState, useRef, useId } from "react";
import { UserRoundCheck, UserRoundPlus } from "lucide-react";
import { Tip } from "./Primitives";
import type { report } from "../../../packages/observability";
type Row = ReturnType<typeof report>["issues"][number];

export function IssueRows({
  rows,
  selected,
  reviews,
  operations,
  age,
  impact,
  open,
  assign,
}: {
  rows: Row[];
  selected?: string;
  reviews: Record<string, { assigned?: boolean; regression?: string }>;
  operations: Record<number, string>;
  age: (at: number) => string;
  impact: (id: string) => number | null;
  open: (id: string, button: HTMLButtonElement, keyboard: boolean) => void;
  assign: (rows: Row[], value: boolean, origin: HTMLButtonElement) => void;
}) {
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const help = useId();
  const controls = useRef(new Map<string, HTMLButtonElement>());
  const checked = rows.filter((row) => selection?.has(row.id));
  const mine = checked.filter((row) => reviews[row.id]?.assigned);
  const free = checked.filter((row) => !reviews[row.id]?.assigned);
  function apply(value: boolean) {
    const changed = value ? free : mine;
    if (!changed.length || !toggle.current) return;
    assign(changed, value, toggle.current);
    setSelection(null);
    toggle.current.focus();
  }
  return (
    <>
      {rows.length > 1 && (
        <div className="issue-multi">
          <button
            ref={toggle}
            type="button"
            aria-expanded={!!selection}
            onClick={() => setSelection(selection ? null : new Set())}
          >
            {selection ? "Cancel selection" : "Select multiple"}
          </button>
          {selection && (
            <>
              <button
                type="button"
                onClick={() =>
                  setSelection(
                    checked.length === rows.length
                      ? new Set()
                      : new Set(rows.map((r) => r.id)),
                  )
                }
              >
                {checked.length === rows.length
                  ? "Clear selection"
                  : "Select all " + rows.length}
              </button>
              <div role="group" aria-label="Assignment across releases">
                <small role="status">
                  {checked.length} of {rows.length} selected · All releases
                </small>
                <button
                  type="button"
                  disabled={!free.length}
                  onClick={() => apply(true)}
                >
                  Assign to me ({free.length})
                </button>
                <button
                  type="button"
                  disabled={!mine.length}
                  onClick={() => apply(false)}
                >
                  Unassign ({mine.length})
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <small className="issue-keys" id={help}>
          ↑ ↓ move · Home / End jump · Enter opens evidence
        </small>
      )}
      {rows.map((row, index) => {
        const assigned = !!reviews[row.id]?.assigned;
        const action = assigned ? "Remove my assignment" : "Assign to me";
        const label =
          row.fault + " · " + operations[row.operation] + " · " + row.runtime;
        const sessions = impact(row.id);
        return (
          <div
            key={row.id}
            className="ah-queue-item"
            data-checked={selection?.has(row.id)}
          >
            <button
              type="button"
              className="ah-row"
              ref={(node) => {
                if (node) controls.current.set(row.id, node);
                else controls.current.delete(row.id);
              }}
              aria-describedby={help}
              aria-keyshortcuts="ArrowUp ArrowDown Home End Enter"
              aria-pressed={row.id === selected}
              onClick={(e) => open(row.id, e.currentTarget, e.detail === 0)}
              onKeyDown={(e) => {
                if (
                  e.altKey ||
                  e.metaKey ||
                  e.shiftKey ||
                  e.ctrlKey ||
                  e.defaultPrevented
                )
                  return;
                const next =
                  e.key === "ArrowDown"
                    ? Math.min(rows.length - 1, index + 1)
                    : e.key === "ArrowUp"
                      ? Math.max(0, index - 1)
                      : e.key === "Home"
                        ? 0
                        : e.key === "End"
                          ? rows.length - 1
                          : null;
                if (next === null) return;
                e.preventDefault();
                controls.current.get(rows[next].id)?.focus();
              }}
            >
              <strong>{row.fault}</strong>
              <b>{row.count}</b>
              <small>
                {operations[row.operation]} · {row.runtime}
                {sessions !== null && " · " + sessions + " sessions affected"}
                {assigned && " · Yours"}
                {reviews[row.id]?.regression && " · Regressed"}
              </small>
              <small>{age(row.last)}</small>
            </button>
            {selection ? (
              <label className="ah-assign">
                <input
                  type="checkbox"
                  aria-label={"Select " + label}
                  checked={selection.has(row.id)}
                  onChange={(e) => {
                    const updated = new Set(selection);
                    if (e.target.checked) updated.add(row.id);
                    else updated.delete(row.id);
                    setSelection(updated);
                  }}
                />
              </label>
            ) : (
              <Tip label={action + " · All releases"}>
                <button
                  type="button"
                  className="ah-assign"
                  aria-pressed={assigned}
                  aria-label={action + " · " + label + " · All releases"}
                  onClick={(e) => assign([row], !assigned, e.currentTarget)}
                >
                  {assigned ? (
                    <UserRoundCheck size={18} />
                  ) : (
                    <UserRoundPlus size={18} />
                  )}
                </button>
              </Tip>
            )}
          </div>
        );
      })}
    </>
  );
}
