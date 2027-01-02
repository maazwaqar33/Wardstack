import { useEffect, useRef, type ReactNode } from "react";
import { Search, Server, ChevronRight, HeartPulse } from "lucide-react";
import {
  healthDestinations,
  type HealthDestination,
} from "./healthDestinations";
import { incidents, assets, type Asset, type Incident } from "./data";
import "./workspaceSearch.css";

type Item = Incident | Asset | HealthDestination;
const groups = ["All", "Incidents", "Assets", "App health"] as const;
export type SearchState = {
  query: string;
  group: (typeof groups)[number];
  page: number;
  origin?: string;
};
export const initialSearch: SearchState = { query: "", group: "All", page: 0 };
const pageSize = 10;
const id = (row: Item) =>
  "id" in row ? row.id : "target" in row ? row.target : row.name;

export function WorkspaceSearch({
  state,
  change,
  open,
  renderCase,
}: {
  state: SearchState;
  change: (s: SearchState) => void;
  open: (row: Item) => void;
  renderCase: (incident: Incident, activate: () => void) => ReactNode;
}) {
  const field = useRef<HTMLInputElement>(null),
    box = useRef<HTMLDivElement>(null);
  const { query, group } = state;
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = (text: string) =>
    terms.every((t) => text.toLowerCase().includes(t));
  const cases = incidents.filter((r) =>
    matches([r.id, r.title, r.asset, r.source, r.level].join(" ")),
  );
  const machines = assets.filter((r) => matches([r.name, r.state].join(" ")));
  const tools = healthDestinations.filter((r) =>
    matches("App health " + r.title + " " + r.terms),
  );
  const items: Item[] =
    group === "App health"
      ? tools
      : group === "Incidents"
        ? cases
        : group === "Assets"
          ? machines
          : query.trim()
            ? [...cases, ...tools, ...machines]
            : [...cases, ...machines, ...tools];
  const counts = {
    Incidents: cases.length,
    Assets: machines.length,
    "App health": tools.length,
    All: cases.length + machines.length + tools.length,
  };
  const totalPages = Math.ceil(items.length / pageSize);
  const page = Math.min(state.page, Math.max(0, totalPages - 1));
  const start = page * pageSize;
  const displayed = items.slice(start, start + pageSize);

  function buttons() {
    return box.current?.querySelectorAll<HTMLButtonElement>("button.result");
  }
  function focus(i: number) {
    const button = buttons()?.[i];
    if (button) {
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: "nearest" });
    } else field.current?.focus();
  }
  const origin = useRef(state.origin);
  useEffect(() => {
    if (!origin.current) return;
    const i = displayed.findIndex((item) => id(item) === origin.current);
    const frame = requestAnimationFrame(() => focus(i));
    return () => cancelAnimationFrame(frame);
  }, []);
  function move(index: number) {
    if (index < 0) {
      field.current?.focus();
      return;
    }
    if (index >= items.length) return;
    const next = Math.floor(index / pageSize);
    if (next !== page) change({ query, group, page: next });
    requestAnimationFrame(() => focus(index % pageSize));
  }
  function activate(item: Item) {
    change({ query, group, page, origin: id(item) });
    open(item);
  }
  return (
    <section className="workspace-results" aria-label="Workspace matches">
      <label className="field">
        <Search size={18} />
        <input
          ref={field}
          autoFocus
          aria-label="Search workspace"
          type="search"
          placeholder="Incidents, assets or App health…"
          value={query}
          maxLength={100}
          onChange={(e) => change({ query: e.target.value, group, page: 0 })}
          onKeyDown={(e) => {
            if (
              e.nativeEvent.isComposing ||
              e.metaKey ||
              e.ctrlKey ||
              e.shiftKey ||
              e.altKey ||
              !displayed.length
            )
              return;
            if (e.key === "Enter") {
              e.preventDefault();
              activate(displayed[0]);
            }
            if (e.key === "ArrowDown") {
              e.preventDefault();
              focus(0);
            }
          }}
        />
      </label>
      <div role="group" aria-label="Result type" className="workspace-groups">
        {groups.map((g) => (
          <button
            type="button"
            key={g}
            aria-pressed={group === g}
            onClick={() => change({ query, group: g, page: 0 })}
          >
            {g} · {counts[g]}
          </button>
        ))}
      </div>
      <p role="status">
        {items.length
          ? start +
            1 +
            "–" +
            (start + displayed.length) +
            " of " +
            items.length +
            " matches"
          : "No matches in this view."}
      </p>
      {!items.length && (
        <button
          type="button"
          className="workspace-reset"
          onClick={() => {
            change(initialSearch);
            field.current?.focus();
          }}
        >
          Clear search and filters
        </button>
      )}
      <div
        ref={box}
        onKeyDown={(e) => {
          if (
            e.defaultPrevented ||
            e.ctrlKey ||
            e.altKey ||
            e.metaKey ||
            e.shiftKey ||
            !(e.target instanceof HTMLButtonElement) ||
            !e.target.matches(".result")
          )
            return;
          const i = Array.from(buttons() ?? []).indexOf(e.target);
          if (i < 0) return;
          const next =
            e.key === "ArrowDown"
              ? start + i + 1
              : e.key === "ArrowUp"
                ? start + i - 1
                : e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? items.length - 1
                    : null;
          if (next !== null) {
            e.preventDefault();
            move(next);
          }
        }}
      >
        {displayed.map((row) =>
          "target" in row ? (
            <button
              key={row.target}
              className="result"
              onClick={() => activate(row)}
            >
              <HeartPulse />
              <span>
                {row.title}
                <small>App health · Current filters</small>
              </span>
              <ChevronRight />
            </button>
          ) : "id" in row ? (
            renderCase(row, () => activate(row))
          ) : (
            <button
              className="result"
              key={row.name}
              onClick={() => activate(row)}
            >
              <Server />
              <span>
                {row.name}
                <small>
                  {row.state} · {row.last}
                </small>
              </span>
              <ChevronRight />
            </button>
          ),
        )}
      </div>
      {totalPages > 1 && (
        <div
          role="navigation"
          aria-label="Workspace result pages"
          className="workspace-pages"
        >
          <button
            type="button"
            disabled={!page}
            onClick={() => move(start - pageSize)}
          >
            Previous
          </button>
          <select
            aria-label="Search page"
            value={page}
            onChange={(e) => move(Number(e.target.value) * pageSize)}
          >
            {Array.from({ length: totalPages }, (_, i) => (
              <option value={i} key={i}>
                Page {i + 1}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={page === totalPages - 1}
            onClick={() => move(start + pageSize)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
