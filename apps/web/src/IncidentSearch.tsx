import { useRef, type Ref } from "react";
import { Bookmark, BookmarkCheck, X } from "lucide-react";
import { decisionReasons, type Reason } from "./CaseActions";

export const states = {
  open: "Open",
  investigating: "In review",
  blocked: "Blocked",
  resolved: "Resolved",
  dismissed: "Dismissed",
} as const;
export const rules = {
  signal_gap: "Reporting gap",
  queue_backlog: "Queue backlog",
  access_denials: "Access denials",
};
export const clean = {
  state: "open" as keyof typeof states,
  failuresOnly: false,
  assignment: "",
  dismissalReason: "",
  q: "",
  rule: "",
  priority: "",
  source: "",
};
export type IncidentFilter = typeof clean;
export type Shortcuts = {
  filters: IncidentFilter[];
  update: (filters: IncidentFilter[]) => void;
};

const limit = 4;
function key(filter: IncidentFilter) {
  // The owner list trims the search and matches summaries case-insensitively.
  return JSON.stringify({ ...filter, q: filter.q.trim().toLowerCase() });
}

function label(filter: IncidentFilter) {
  return [
    states[filter.state],
    filter.priority && (filter.priority === "1" ? "High" : "Medium"),
    rules[filter.rule as keyof typeof rules],
    filter.source && "Source " + filter.source,
    filter.assignment === "unassigned"
      ? "Unassigned"
      : filter.assignment === "inactive"
        ? "Inactive assignments"
        : filter.assignment,
    filter.dismissalReason && decisionReasons[filter.dismissalReason as Reason],
    filter.failuresOnly && "With failures",
    filter.q && "“" + filter.q + "”",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function IncidentSearch({
  inputRef,
  canNavigate,
  canFocusResult,
  filter,
  shortcuts,
  loaded,
  search,
  apply,
}: {
  inputRef: Ref<HTMLInputElement>;
  canNavigate: boolean;
  canFocusResult: boolean;
  filter: IncidentFilter;
  shortcuts?: Shortcuts;
  loaded: boolean;
  search: (q: string) => void;
  apply: (value: IncidentFilter) => void;
}) {
  const saveButton = useRef<HTMLButtonElement>(null);
  const removeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const saved = shortcuts?.filters ?? [];
  const current = key(filter);
  const active = saved.findIndex((item) => key(item) === current);
  const full = saved.length >= limit;
  const canSave = loaded && active < 0 && !full;
  const modifier = navigator.platform.includes("Mac") ? "⌘" : "Ctrl";
  const searchHint = canNavigate
    ? modifier +
      "+/ focuses search. Enter moves to the first result on this page when ready."
    : undefined;
  const hint =
    active >= 0
      ? "Filter saved for this session"
      : full
        ? limit + " saved. Remove a filter to save another"
        : "Save filter for this session";
  return (
    <div className="incident-search">
      <div className="incident-search-line">
        <div className="incident-search-field">
          <input
            ref={inputRef}
            type="search"
            aria-label="Search incident summaries"
            aria-keyshortcuts={canNavigate ? "Control+/ Meta+/" : undefined}
            aria-description={searchHint}
            title={searchHint}
            placeholder="Search types"
            value={filter.q}
            maxLength={48}
            onChange={(event) => search(event.target.value)}
          />
          {canNavigate && <kbd aria-hidden="true">{modifier} /</kbd>}
          {canFocusResult && (
            <kbd aria-hidden="true" className="first-result-key">
              Enter ↵
            </kbd>
          )}
        </div>
        {shortcuts && (
          <button
            type="button"
            ref={saveButton}
            title={hint}
            aria-label={hint}
            aria-disabled={!canSave}
            onClick={() => {
              if (canSave)
                shortcuts.update([...saved, { ...filter, q: filter.q.trim() }]);
            }}
          >
            {active >= 0 ? (
              <BookmarkCheck size={16} aria-hidden="true" />
            ) : (
              <Bookmark size={16} aria-hidden="true" />
            )}
            {active >= 0 ? "Saved" : full ? limit + " saved" : "Save filter"}
          </button>
        )}
      </div>
      {shortcuts && saved.length > 0 && (
        <div
          className="incident-shortcuts"
          role="group"
          aria-label="Saved filters for this session"
        >
          {saved.map((item, index) => {
            const name = label(item);
            return (
              <div key={key(item)}>
                <button
                  type="button"
                  aria-current={index === active || undefined}
                  title={name}
                  onClick={() => apply(item)}
                >
                  <span>{name}</span>
                </button>
                <button
                  type="button"
                  title="Remove saved filter"
                  ref={(element) => {
                    removeButtons.current[index] = element;
                  }}
                  aria-label={"Remove saved filter " + name}
                  onClick={() => {
                    const next = saved.filter((_, i) => i !== index);
                    shortcuts.update(next);
                    requestAnimationFrame(() => {
                      (
                        removeButtons.current[
                          Math.min(index, next.length - 1)
                        ] ?? saveButton.current
                      )?.focus();
                    });
                  }}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
