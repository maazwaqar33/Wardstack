import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Link2, Unlink } from "lucide-react";
import type { Detail } from "./OwnerResponses";
import "./duplicateIncidents.css";

type Case = Detail["incident"];
export const linkLabels = {
  add_duplicate: "Added duplicate",
  mark_duplicate: "Marked as duplicate of",
  remove_duplicate: "Removed duplicate",
  unmark_duplicate: "Unlinked from primary",
};
export type LinkChoice = {
  action: keyof typeof linkLabels;
  reason: "duplicate" | "distinct";
  related: string;
  related_version: string;
};

export function groupLabel(c: Case) {
  if (c.duplicate_of) return "Duplicate of #" + c.duplicate_of;
  if (c.duplicate_count)
    return (
      c.duplicate_count +
      (c.duplicate_count === 1 ? " duplicate" : " duplicates")
    );
  return "";
}

function LinkDecision({
  current,
  other,
  busy,
  save,
}: {
  current: Case;
  other: Case;
  busy: boolean;
  save: (choice: LinkChoice) => void;
}) {
  const [primary, setPrimary] = useState(current.id);
  const unlink =
    other.duplicate_of === current.id || current.duplicate_of === other.id;
  if (!unlink) {
    if (current.duplicate_of && current.duplicate_of === other.duplicate_of)
      return (
        <small>
          Both cases belong to #{current.duplicate_of}. Select the primary to
          unlink this case.
        </small>
      );
    if (current.duplicate_of || other.duplicate_of)
      return (
        <small>
          Unlink the existing duplicate before moving it to another group.
        </small>
      );
    if (current.duplicate_count && other.duplicate_count)
      return (
        <small>
          Both cases lead groups. Unlink their duplicates individually before
          regrouping.
        </small>
      );
    if (Math.max(current.duplicate_count, other.duplicate_count) >= 20)
      return <small>This group already has 20 duplicates.</small>;
  }
  let root = primary;
  if (other.duplicate_of === current.id || current.duplicate_count)
    root = current.id;
  else if (current.duplicate_of === other.id || other.duplicate_count)
    root = other.id;
  const here = root === current.id;
  const member = here ? other.id : current.id;
  const action = unlink
    ? here
      ? "remove_duplicate"
      : "unmark_duplicate"
    : here
      ? "add_duplicate"
      : "mark_duplicate";
  return (
    <div className="link-decision">
      {!unlink && !current.duplicate_count && !other.duplicate_count && (
        <label>
          Primary incident
          <select
            value={primary}
            disabled={busy}
            onChange={(e) => setPrimary(e.target.value)}
          >
            <option value={current.id}>#{current.id} · Current</option>
            <option value={other.id}>#{other.id} · Compared</option>
          </select>
        </label>
      )}
      <strong aria-live="polite">
        {unlink
          ? "Unlink #" + member + " from #" + root
          : "Mark #" + member + " as a duplicate of #" + root}
      </strong>
      <small>Review, assignment and notifications stay unchanged.</small>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() =>
          save({
            action,
            reason: unlink ? "distinct" : "duplicate",
            related: other.id,
            related_version: other.version,
          })
        }
      >
        {unlink ? <Unlink size={16} /> : <Link2 size={16} />}{" "}
        {unlink ? "Unlink cases" : "Link cases"}
      </button>
    </div>
  );
}

export function DuplicateIncidents({
  detail,
  busy,
  save,
  read,
  describe,
  evidence,
}: {
  detail: Detail;
  busy: boolean;
  save: (choice: LinkChoice) => void;
  read: (id: string, signal: AbortSignal) => Promise<Detail>;
  describe: (c: Case) => ReactNode;
  evidence: (data: Detail) => ReactNode;
}) {
  const current = detail.incident;
  const [input, enter] = useState("");
  const [other, show] = useState<Detail | null>(null);
  const [error, fail] = useState("");
  const [loading, wait] = useState(false);
  const request = useRef<AbortController | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function clear() {
    request.current?.abort();
    show(null);
    fail("");
    wait(false);
  }
  async function compare(id: string) {
    if (busy) return;
    clear();
    origin.current = document.activeElement as HTMLElement | null;
    const controller = new AbortController();
    request.current = controller;
    wait(true);
    try {
      const data = await read(id, controller.signal);
      if (!controller.signal.aborted) show(data);
    } catch (err) {
      if (!controller.signal.aborted)
        fail(
          err instanceof Error && err.name === "PreviewError"
            ? err.message
            : "Couldn’t load this incident. Check its ID and try again.",
        );
    } finally {
      if (!controller.signal.aborted) {
        wait(false);
        requestAnimationFrame(() => {
          if (!controller.signal.aborted) result.current?.focus();
        });
      }
    }
  }
  const canAdd = !current.duplicate_of && current.duplicate_count < 20;
  function row(c: Case) {
    return (
      <button
        key={c.id}
        type="button"
        className="duplicate-row"
        disabled={busy}
        onClick={() => compare(c.id)}
        title={"Compare evidence for #" + c.id}
      >
        <span>
          {c.id === current.duplicate_of
            ? "Primary · "
            : c.duplicate_of
              ? "Duplicate · "
              : ""}
          {describe(c)}
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    );
  }
  const active = loading || !!error || !!other;
  function close() {
    clear();
    origin.current?.focus();
  }
  return (
    <details
      className="duplicate-cases"
      open={detail.group.length > 0}
      onToggle={(e) => {
        if (!e.currentTarget.open) clear();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && active) {
          e.preventDefault();
          if (!busy) close();
        }
      }}
    >
      <summary>{groupLabel(current) || "Link duplicate incidents"}</summary>
      {detail.group.length > 0 && (
        <div className="duplicate-rows" aria-label="Linked incidents">
          {detail.group.map(row)}
        </div>
      )}
      {active && (
        <div className="duplicate-comparison" ref={result} tabIndex={-1}>
          <div className="compare-heading">
            <strong>Compare incidents</strong>
            <button type="button" onClick={close} disabled={busy}>
              Close
            </button>
          </div>
          {loading && (
            <div
              role="status"
              aria-label="Loading linked incident"
              className="skeleton"
            />
          )}
          {error && <div role="alert">{error}</div>}
          {other && (
            <>
              {[current, other.incident].map((c) => (
                <div className="compared-case" key={c.id}>
                  {describe(c)}
                  <small>
                    v{c.version} · {c.hits} {c.hits === 1 ? "match" : "matches"}{" "}
                    ·{" "}
                    {c.assignee
                      ? (c.assignment_active
                          ? "Assigned to "
                          : "Inactive assignment · ") + c.assignee
                      : "Unassigned"}
                  </small>
                </div>
              ))}
              {evidence(other)}
              <LinkDecision
                current={current}
                other={other.incident}
                busy={busy}
                save={save}
              />
            </>
          )}
        </div>
      )}
      {canAdd && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (input && input !== current.id) void compare(input);
            }}
          >
            <input
              value={input}
              inputMode="numeric"
              maxLength={20}
              aria-label="Incident ID to compare"
              placeholder="Incident ID"
              disabled={busy}
              onChange={(e) => {
                if (/^([1-9][0-9]*)?$/.test(e.target.value)) {
                  enter(e.target.value);
                  clear();
                }
              }}
            />
            <button
              type="submit"
              disabled={busy || !input || input === current.id}
            >
              Compare
            </button>
          </form>
          {input === current.id && (
            <small>Enter a different incident ID.</small>
          )}
          {detail.suggestions.length > 0 ? (
            <>
              <small>Recent cases · Same rule and source</small>
              <div className="duplicate-rows">
                {detail.suggestions.map(row)}
              </div>
            </>
          ) : (
            <small>No recent matches. Compare another incident by ID.</small>
          )}
        </>
      )}
      {current.duplicate_count >= 20 && (
        <small>Group full · Select a duplicate to review or unlink it.</small>
      )}
    </details>
  );
}
