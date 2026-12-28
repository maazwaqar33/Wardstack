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
import { activeCase, statusOf, type CaseLog } from "./CaseActions";
export type View = { filter: string; status: string; q: string; index: number };
const statuses = [
  "Active",
  "Open",
  "Investigating",
  "Resolved",
  "Dismissed",
  "All",
];
export default function Explorer({
  log,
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
  const { filter, status, q, index } = view;
  const query = q.trim().toLowerCase();
  function update(values: Partial<View>) {
    change({ ...view, index: 0, ...values });
  }
  const matches = incidents.filter(
    (i) =>
      (!filter || i.level === filter) &&
      [i.title, i.id, i.asset, i.source]
        .join(" ")
        .toLowerCase()
        .includes(query),
  );
  const byStatus = (state: string) =>
    matches.filter(
      (i) =>
        state === "All" ||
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
  const current = Math.min(index, Math.max(0, Math.ceil(list.length / 10) - 1));
  const start = current * 10;
  const items = list.slice(start, start + 10);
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
    <section className="panel explorer" aria-label={page + " results"}>
      {cases && (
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
      )}
      <div className="toolbar">
        <label className="field">
          <Search size={17} />
          <input
            aria-label={"Filter " + page}
            placeholder={
              cases
                ? "Search by title, ID or asset"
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
        {items.length > 0 && (filter || q) && (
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
              <tr key={a.name} onClick={() => select(a)}>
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
            onClick={() => update({ index: current - 1 })}
          >
            <ChevronLeft size={17} />
          </button>
        </Tip>
        <Tip label="Next page">
          <button
            className="icon"
            disabled={start + 10 >= list.length}
            aria-label="Next page"
            onClick={() => update({ index: current + 1 })}
          >
            <ChevronRight size={17} />
          </button>
        </Tip>
      </footer>
    </section>
  );
}
