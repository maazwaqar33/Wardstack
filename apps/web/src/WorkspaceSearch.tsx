import { useEffect, useRef, type ReactNode } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  Search,
  Server,
  ChevronRight,
  HeartPulse,
  Bookmark,
} from "lucide-react";
import {
  healthDestinations,
  type HealthDestination,
} from "./healthDestinations";
import { incidents, assets, severity, type Asset, type Incident } from "./data";
import { statusOf, type CaseLog, type CaseState } from "./CaseActions";
import "./workspaceSearch.css";
import {
  groups,
  decisions,
  SavedSearches,
  type SearchLibrary,
  type SavedSearch,
  searchTitle,
  searchKey,
} from "./SavedSearches";
import { AssignmentUndo } from "./SampleAssignment";

type Item = Incident | Asset | HealthDestination;

export type SearchState = {
  decision?: CaseState;
  owner?: "Yours" | "Unassigned";
  severity?: Incident["level"];
  query: string;
  group: (typeof groups)[number];
  page: number;
  origin?: string;
};
export const initialSearch: SearchState = { query: "", group: "All", page: 0 };
const pageSize = 10;
const id = (row: Item) =>
  "id" in row ? row.id : "target" in row ? row.target : row.name;

function workspaceMatches(
  state: SearchState,
  log: CaseLog,
  mine: ReadonlySet<string>,
) {
  const { query, group } = state;
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = (text: string) =>
    terms.every((t) => text.toLowerCase().includes(t));
  const candidates = incidents.filter((r) =>
    matches(
      [
        r.id,
        r.title,
        r.asset,
        r.source,
        r.level,
        statusOf(log, r.id),
        mine.has(r.id) ? "Yours" : "Unassigned",
      ].join(" "),
    ),
  );
  const ownerOf = (r: Incident) => (mine.has(r.id) ? "Yours" : "Unassigned");
  const base = candidates.filter(
    (r) =>
      (!state.severity || state.severity === r.level) &&
      (!state.owner || state.owner === ownerOf(r)),
  );
  const cases = base.filter(
    (r) => !state.decision || statusOf(log, r.id) === state.decision,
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
    All: candidates.length + machines.length + tools.length,
  };
  return { items, counts, base };
}

function ShortcutItem({
  item,
  log,
  mine,
  choose,
}: {
  item: SavedSearch;
  log: CaseLog;
  mine: ReadonlySet<string>;
  choose: () => void;
}) {
  const title = searchTitle(item);
  const count = workspaceMatches({ ...item, page: 0 }, log, mine).items.length;
  return (
    <Menu.Item onSelect={choose} textValue={title}>
      <span>{title}</span>
      <strong aria-label={count + " matches"}>{count}</strong>
    </Menu.Item>
  );
}

export function WorkspaceShortcuts({
  items,
  log,
  mine,
  open,
}: {
  items: SavedSearch[];
  log: CaseLog;
  mine: ReadonlySet<string>;
  open: (next: SearchState, button: HTMLButtonElement) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const opening = useRef(false);
  if (!items.length) return null;
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className="icon ws-shortcuts"
        ref={trigger}
        aria-label="Open saved searches"
        title="Saved searches"
      >
        <Bookmark size={18} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="ws-shortcut-menu"
          sideOffset={6}
          align="end"
          collisionPadding={12}
          aria-label="Saved searches"
          onCloseAutoFocus={(event) => {
            if (opening.current) {
              event.preventDefault();
              opening.current = false;
            }
          }}
        >
          <Menu.Label>Saved searches · Matches</Menu.Label>
          {items.map((item) => (
            <ShortcutItem
              key={searchKey(item)}
              item={item}
              log={log}
              mine={mine}
              choose={() => {
                if (trigger.current) {
                  opening.current = true;
                  open({ ...item, page: 0 }, trigger.current);
                }
              }}
            />
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function WorkspaceSearch({
  library,
  log,
  mine,
  state,
  change,
  open,
  renderCase,
}: {
  library: SearchLibrary;
  log: CaseLog;
  mine: ReadonlySet<string>;
  state: SearchState;
  change: (s: SearchState) => void;
  open: (row: Item, source: SearchState) => void;
  renderCase: (incident: Incident, activate: () => void) => ReactNode;
}) {
  const field = useRef<HTMLInputElement>(null),
    box = useRef<HTMLDivElement>(null);
  const { query, group } = state;
  const { items, counts, base } = workspaceMatches(state, log, mine);
  function filter(values: Partial<SearchState>) {
    change({ ...state, ...values, page: 0, origin: undefined });
  }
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
    if (next !== page) change({ ...state, page: next, origin: undefined });
    requestAnimationFrame(() => focus(index % pageSize));
  }
  function activate(item: Item) {
    const source = { ...state, page, origin: id(item) };
    change(source);
    open(item, source);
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
          onChange={(e) => filter({ query: e.target.value })}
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
      {state.origin && (
        <button
          type="button"
          className="workspace-reset"
          onClick={() => {
            change(initialSearch);
            field.current?.focus();
          }}
        >
          New search
        </button>
      )}
      <div role="group" aria-label="Result type" className="workspace-groups">
        {groups.map((g) => (
          <button
            type="button"
            key={g}
            aria-pressed={group === g}
            onClick={() => {
              if (group !== g) change({ query, group: g, page: 0 });
            }}
          >
            {g} · {counts[g]}
          </button>
        ))}
      </div>
      {group === "Incidents" && (
        <div className="workspace-filters">
          <label>
            Decision
            <select
              value={state.decision ?? ""}
              onChange={(e) =>
                filter({ decision: (e.target.value as CaseState) || undefined })
              }
            >
              <option value="">Any ({base.length})</option>
              {decisions.map((d) => (
                <option key={d} value={d}>
                  {d} ({base.filter((r) => statusOf(log, r.id) === d).length})
                </option>
              ))}
            </select>
          </label>
          <label>
            Owner
            <select
              value={state.owner ?? ""}
              onChange={(e) =>
                filter({
                  owner: (e.target.value as SearchState["owner"]) || undefined,
                })
              }
            >
              <option value="">Anyone</option>
              <option>Yours</option>
              <option>Unassigned</option>
            </select>
          </label>
          <label>
            Severity
            <select
              value={state.severity ?? ""}
              onChange={(e) =>
                filter({
                  severity: (e.target.value as Incident["level"]) || undefined,
                })
              }
            >
              <option value="">Any</option>
              {severity.map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </label>
          {(state.decision || state.severity || state.owner) && (
            <button
              type="button"
              className="workspace-reset"
              onClick={() => change({ query, group, page: 0 })}
            >
              Reset filters
            </button>
          )}
        </div>
      )}
      <SavedSearches
        state={state}
        library={library}
        restore={(next) => {
          change(next);
          field.current?.focus();
        }}
      />
      {(group === "All" || group === "Incidents") && <AssignmentUndo />}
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
