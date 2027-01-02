import { useState } from "react";
import { Bookmark, X } from "lucide-react";
import { severity } from "./data";
import type { CaseState } from "./CaseActions";
import type { SearchState } from "./WorkspaceSearch";
import { Tip } from "./Primitives";

export const groups = ["All", "Incidents", "Assets", "App health"] as const;
export const decisions: CaseState[] = [
  "Open",
  "In review",
  "Blocked",
  "Resolved",
  "Dismissed",
];
const storageKey = "wardstack.sample.searches.v1";
const limit = 8;
export type SavedSearch = Omit<SearchState, "page" | "origin">;

function criteria(state: SavedSearch): SavedSearch {
  const { group, decision, owner, severity } = state;
  const query = state.query.trim().replace(/\s+/g, " ");
  return group === "Incidents"
    ? { query, group, decision, owner, severity }
    : { query, group };
}
export function searchKey(s: SavedSearch) {
  return JSON.stringify([
    s.group,
    s.query.toLowerCase(),
    s.decision,
    s.owner,
    s.severity,
  ]);
}
export function searchTitle(s: SavedSearch) {
  return [
    s.group,
    s.query && "“" + s.query + "”",
    s.decision,
    s.owner,
    s.severity,
  ]
    .filter(Boolean)
    .join(" · ");
}
function useful(s: SavedSearch) {
  return s.group !== "All" || !!s.query;
}
function readSearches() {
  const items: SavedSearch[] = [];
  try {
    const raw = sessionStorage.getItem(storageKey);
    const decoded: unknown = raw && raw.length <= 16384 ? JSON.parse(raw) : [];
    if (Array.isArray(decoded)) {
      for (const row of decoded.slice(0, limit)) {
        if (
          !row ||
          typeof row.query !== "string" ||
          row.query.length > 100 ||
          /[\u0000-\u001f\u007f]/.test(row.query) ||
          !groups.includes(row.group) ||
          (row.decision !== undefined && !decisions.includes(row.decision)) ||
          (row.owner !== undefined &&
            !["Yours", "Unassigned"].includes(row.owner)) ||
          (row.severity !== undefined && !severity.includes(row.severity))
        )
          continue;
        const item = criteria(row);
        if (
          useful(item) &&
          !items.some((s) => searchKey(s) === searchKey(item))
        )
          items.push(item);
      }
    }
    return { items, temporary: false };
  } catch {
    return { items, temporary: true };
  }
}

export function useWorkspaceSearches() {
  const [saved, set] = useState(readSearches);
  function update(items: SavedSearch[]) {
    let temporary = false;
    try {
      if (items.length)
        sessionStorage.setItem(storageKey, JSON.stringify(items));
      else sessionStorage.removeItem(storageKey);
    } catch {
      temporary = true;
    }
    set({ items, temporary });
  }
  return { ...saved, update };
}
export type SearchLibrary = ReturnType<typeof useWorkspaceSearches>;

export function SavedSearches({
  library,
  state,
  restore,
}: {
  library: SearchLibrary;
  state: SearchState;
  restore: (s: SearchState) => void;
}) {
  const { items, temporary, update } = library;
  const current = criteria(state);
  const active = items.some((s) => searchKey(s) === searchKey(current));
  const [notice, announce] = useState("");
  const full = items.length >= limit;
  return (
    <div
      className="ws-saved"
      role="group"
      aria-label="Saved workspace searches"
    >
      <div>
        <button
          type="button"
          disabled={!useful(current) || active || full}
          onClick={() => {
            update([current, ...items]);
            announce("Search saved.");
          }}
        >
          <Bookmark size={15} aria-hidden="true" />
          {active ? "Saved" : "Save search"}
        </button>
        <small>
          {full
            ? "Remove a search to save another."
            : temporary
              ? "In memory only"
              : "This tab only"}
        </small>
      </div>
      {items.length > 0 && (
        <div className="ws-saved-list">
          {items.map((item) => {
            const name = searchTitle(item),
              key = searchKey(item);
            return (
              <span key={key}>
                <Tip label={name}>
                  <button
                    type="button"
                    aria-pressed={searchKey(current) === key}
                    onClick={() => {
                      restore({ ...item, page: 0 });
                      announce("Opened " + name);
                    }}
                  >
                    {name}
                  </button>
                </Tip>
                <button
                  type="button"
                  aria-label={"Remove " + name}
                  onClick={(e) => {
                    const node = e.currentTarget.parentElement;
                    const focus =
                      node?.nextElementSibling ?? node?.previousElementSibling;
                    const target =
                      focus?.querySelector("button") ??
                      node
                        ?.closest("section")
                        ?.querySelector<HTMLInputElement>("input[type=search]");
                    update(items.filter((s) => searchKey(s) !== key));
                    announce("Removed " + name);
                    requestAnimationFrame(() => target?.focus());
                  }}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </span>
            );
          })}
        </div>
      )}
      <span className="ws-announcement" role="status">
        {notice}
      </span>
    </div>
  );
}
