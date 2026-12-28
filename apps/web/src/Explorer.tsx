import {
  Search,
  ChevronLeft,
  ChevronRight,
  SearchX,
  ArrowRight,
  Bookmark,
  CheckCheck,
  Undo2,
  X,
  SlidersHorizontal,
} from "lucide-react";
import {
  coverage,
  assets,
  format,
  incidents,
  severity,
  type Asset,
  type Incident,
  type Bucket,
} from "./data";
import { Tip } from "./Primitives";
import { Badge, IncidentRows } from "./Rows";
import { useState, type ReactNode } from "react";
import {
  activeCase,
  statusOf,
  self,
  type Update,
  type CaseLog,
} from "./CaseActions";
export type View = { filter: string; status: string; q: string; index: number };
const statuses = [
  "Active",
  "Mine",
  "Open",
  "Investigating",
  "Resolved",
  "Dismissed",
  "All",
];
export default function Explorer({
  log,
  decide,
  feedback,
  page,
  view,
  change,
  toggle,
  reviewPage,
  batchCount,
  undoBatch,
  saved,
  save,
  data,
  reviewed,
  select,
}: {
  page: string;
  log: CaseLog;
  decide: Update;
  feedback: ReactNode;
  view: View;
  change: (view: View) => void;
  saved: View[];
  save: (views: View[]) => void;
  toggle: (id: string) => void;
  reviewPage: (ids: string[]) => void;
  batchCount: number;
  undoBatch: () => void;
  data: Bucket[];
  reviewed: string[];
  select: (item: Incident | Asset, items?: Incident[]) => void;
}) {
  const cases = page === "Incidents",
    hosts = page === "Assets";
  const [more, setMore] = useState(false);
  const { filter, status, q, index } = view;
  const query = q.trim().toLowerCase();
  function update(values: Partial<View>) {
    change({ ...view, index: 0, ...values });
  }
  const matches = incidents.filter(
    (i) =>
      (!filter || i.level === filter) &&
      [i.title, i.id, i.asset, i.source, log[i.id]?.[0]?.owner]
        .join(" ")
        .toLowerCase()
        .includes(query),
  );
  const byStatus = (state: string) =>
    matches.filter(
      (i) =>
        state === "All" ||
        (state === "Mine" &&
          activeCase(log, i.id) &&
          log[i.id]?.[0]?.owner === self) ||
        (state === "Active"
          ? activeCase(log, i.id)
          : statusOf(log, i.id) === state),
    );
  const list = cases
    ? byStatus(status)
    : hosts
      ? assets.filter(
          (a) => (!filter || a.state === filter) && a.name.includes(query),
        )
      : [...data].reverse().filter((b) => b.time.includes(query));
  const pageSize = cases ? 6 : 10;
  const current = Math.min(
    index,
    Math.max(0, Math.ceil(list.length / pageSize) - 1),
  );
  const start = current * pageSize;
  const items = list.slice(start, start + pageSize);
  const unreviewed = cases
    ? (items as Incident[])
        .map((i) => i.id)
        .filter((id) => !reviewed.includes(id))
    : [];
  function reset() {
    update({ status: "Active", q: "", filter: "" });
  }
  function label(v: View) {
    return [v.status, v.filter, v.q.trim() && "“" + v.q.trim() + "”"]
      .filter(Boolean)
      .join(" · ");
  }
  const currentSaved = saved.some((v) => label(v) === label(view));
  return (
    <section
      className={"panel explorer" + (cases ? " queue" : "")}
      aria-label={page + " results"}
      id={cases ? "cases" : "records"}
      tabIndex={-1}
    >
      {cases && (
        <div className="queue-head">
          <h2>Incidents</h2>
          <div className="case-filters" role="group" aria-label="Case status">
            {statuses.map((state) => (
              <button
                key={state}
                aria-pressed={status === state}
                onClick={() => update({ status: state })}
              >
                {state}
                <span>{byStatus(state).length}</span>
              </button>
            ))}
          </div>
          <select
            aria-label="Case status"
            className="status-select"
            value={status}
            onChange={(e) => update({ status: e.target.value })}
          >
            {statuses.map((state) => (
              <option key={state} value={state}>
                {state} ({byStatus(state).length})
              </option>
            ))}
          </select>
          <button
            className={"filter-tools" + (q || filter || more ? " on" : "")}
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            <SlidersHorizontal size={16} />
            {!more && filter ? filter : "Filters"}
            {q ? " •" : ""}
          </button>
          {!more && (filter || q) && (
            <button
              className="remove-filter icon"
              aria-label="Clear filters"
              onClick={reset}
            >
              <X size={16} />
            </button>
          )}
        </div>
      )}
      <div className={"toolbar" + (!cases || more ? "" : " compact-tools")}>
        <label className="field">
          <Search size={17} />
          <input
            aria-label={"Filter " + page}
            placeholder={
              cases
                ? "Find a case, asset or assignee"
                : hosts
                  ? "Search by hostname"
                  : "Find an interval, e.g. 05-31"
            }
            value={q}
            type="search"
            aria-keyshortcuts="Control+/ Meta+/"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (cases || hosts) && items.length)
                select(
                  items[0] as Asset | Incident,
                  cases ? (items as Incident[]) : undefined,
                );
            }}
            onChange={(e) => update({ q: e.target.value })}
          />
          <kbd aria-hidden="true">
            {navigator.platform.includes("Mac") ? "⌘" : "Ctrl"} /
          </kbd>
        </label>
        {cases || hosts ? (
          <select
            aria-label={cases ? "Severity" : "Coverage"}
            value={filter}
            onChange={(e) => {
              update({ filter: e.target.value });
            }}
          >
            <option value="">{cases ? "All severities" : "All states"}</option>
            {(cases ? severity : coverage).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        ) : (
          <span>Bucket start · UTC</span>
        )}
        {cases && (
          <button
            className="save-filter"
            disabled={currentSaved}
            onClick={() => save([...saved, { ...view, index: 0 }])}
          >
            <Bookmark size={16} />
            {currentSaved ? "Saved" : "Save filter"}
          </button>
        )}
        {(filter || q) && (
          <button className="link clear-filter" onClick={reset}>
            Clear filters
          </button>
        )}
      </div>
      {cases && saved.length > 0 && (
        <div className="saved" role="group" aria-label="Saved filters">
          {saved.map((v, i) => (
            <div key={label(v)}>
              <button
                aria-pressed={label(v) === label(view)}
                onClick={() => change(v)}
              >
                {label(v)}
              </button>
              <button
                aria-label={"Remove filter " + label(v)}
                onClick={() => save(saved.filter((_, n) => n !== i))}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
      {cases && feedback}
      {!items.length ? (
        <div className="empty">
          <SearchX />
          <h2>No matching results</h2>
          <button
            className="primary"
            onClick={() => update({ status: "All", q: "", filter: "" })}
          >
            {cases ? "Show all cases" : "Clear filters"}
          </button>
        </div>
      ) : cases ? (
        <IncidentRows
          log={log}
          items={items as Incident[]}
          open={select}
          toggle={toggle}
          update={decide}
          reviewed={reviewed}
        />
      ) : hosts ? (
        <table>
          <thead>
            <tr>
              <th>Asset</th>
              <th>Coverage</th>
              <th>Last signal</th>
              <th aria-label="Details" />
            </tr>
          </thead>
          <tbody>
            {(items as Asset[]).map((a) => (
              <tr
                key={a.name}
                onClick={(e) => {
                  e.currentTarget
                    .querySelector("button")
                    ?.focus({ preventScroll: true });
                  select(a);
                }}
              >
                <td>
                  <button
                    className="row-title"
                    onClick={(e) => {
                      e.stopPropagation();
                      select(a);
                    }}
                  >
                    {a.name}
                  </button>
                </td>
                <td>
                  <Badge label={a.state} />
                </td>
                <td>{a.last}</td>
                <td>
                  <ArrowRight size={15} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Interval</th>
              <th>All events</th>
              <th>Flagged</th>
            </tr>
          </thead>
          <tbody>
            {(items as Bucket[]).map((b) => (
              <tr key={b.time}>
                <td>{b.time}</td>
                <td>{format(b.events)}</td>
                <td>{format(b.flagged)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <footer>
        <span aria-live="polite">
          {list.length ? start + 1 : 0}–{start + items.length} of {list.length}
        </span>
        {cases && batchCount > 0 && (
          <button className="link review-page" onClick={undoBatch}>
            <Undo2 size={16} />
            Undo {batchCount} {batchCount === 1 ? "review" : "reviews"}
          </button>
        )}
        {cases && unreviewed.length > 0 && (
          <button
            className="link review-page"
            onClick={() => reviewPage(unreviewed)}
          >
            <CheckCheck size={16} />
            Mark page reviewed ({unreviewed.length})
          </button>
        )}
        <Tip label="Previous page">
          <button
            className="icon"
            disabled={!current}
            aria-label="Previous page"
            onClick={(e) => {
              update({ index: current - 1 });
              e.currentTarget
                .closest("section")
                ?.scrollIntoView({ block: "start" });
            }}
          >
            <ChevronLeft size={17} />
          </button>
        </Tip>
        <Tip label="Next page">
          <button
            className="icon"
            disabled={start + pageSize >= list.length}
            aria-label="Next page"
            onClick={(e) => {
              update({ index: current + 1 });
              e.currentTarget
                .closest("section")
                ?.scrollIntoView({ block: "start" });
            }}
          >
            <ChevronRight size={17} />
          </button>
        </Tip>
      </footer>
    </section>
  );
}
