import {
  Search,
  ChevronLeft,
  ChevronRight,
  SearchX,
  ArrowRight,
  Bookmark,
  X,
  SlidersHorizontal,
  TriangleAlert,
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
import { changeLabel, lowCapacity } from "./Inventory";
import { Badge, IncidentRows } from "./Rows";
import { useContext, useState } from "react";
import { AssignmentUndo, SampleOwners } from "./SampleAssignment";
import { EventTimeline } from "./EventTimeline";
import { timelineExamples } from "./timelineExamples";
import { activeCase, statusOf, type Update, type CaseLog } from "./CaseActions";
export type View = {
  filter: string;
  status: string;
  q: string;
  index: number;
  owner?: "Yours" | "Unassigned";
};
const primaryViews = ["Active", "In review", "Blocked", "Closed"];
const assetViews = ["All", "Low capacity", ...coverage, "CPU changes"];
const warnings = new Map(
  assets.map((asset) => [asset, lowCapacity(asset.inventory)]),
);
const changes = new Map(
  assets.map((asset) => [asset, changeLabel(asset.inventory.versions)]),
);
const eventViews = ["Latest", "Most flagged", "Most events"];
const statuses = [...primaryViews, "Open", "Resolved", "Dismissed", "All"];
export default function Explorer({
  log,
  decide,
  page,
  view,
  change,
  saved,
  save,
  data,
  select,
}: {
  page: string;
  log: CaseLog;
  decide: Update;
  view: View;
  change: (view: View) => void;
  saved: View[];
  save: (views: View[]) => void;
  data: Bucket[];
  select: (
    item: Incident | Asset,
    items?: Incident[],
    preview?: boolean,
  ) => void;
}) {
  const cases = page === "Incidents",
    hosts = page === "Assets";
  const [more, setMore] = useState(false);
  const [timeline, setTimeline] = useState(false);
  const owners = useContext(SampleOwners);
  const { filter, status, q, index, owner } = view;
  const specific = cases && !primaryViews.includes(status);
  const query = q.trim().toLowerCase();
  function update(values: Partial<View>) {
    change({ ...view, index: 0, ...values });
  }
  const matches = incidents.filter(
    (i) =>
      (!filter || i.level === filter) &&
      (!owner || owners?.mine.has(i.id) === (owner === "Yours")) &&
      [i.title, i.id, i.asset, i.source]
        .join(" ")
        .toLowerCase()
        .includes(query),
  );
  const byStatus = (state: string) =>
    matches.filter(
      (i) =>
        state === "All" ||
        (state === "Closed" && !activeCase(log, i.id)) ||
        (state === "Active"
          ? activeCase(log, i.id)
          : statusOf(log, i.id) === state),
    );
  const matchingAssets = assets.filter((a) => a.name.includes(query));
  const byInventory = (value: string) =>
    matchingAssets.filter((a) =>
      value === "Low capacity"
        ? warnings.get(a)
        : value === "CPU changes"
          ? changes.get(a)
          : value === "All" || a.state === value,
    );
  const intervals = [...data].reverse().filter((b) => b.time.includes(query));
  if (status === "Most flagged")
    intervals.sort((a, b) => b.flagged - a.flagged);
  if (status === "Most events") intervals.sort((a, b) => b.events - a.events);
  const list = cases
    ? byStatus(status)
    : hosts
      ? byInventory(filter || "All")
      : intervals;
  const tabs = cases ? primaryViews : hosts ? assetViews : eventViews;
  const tabLabel = cases
    ? "Case status"
    : hosts
      ? "Inventory filter"
      : "Sort intervals";
  const selected = cases
    ? status
    : hosts
      ? filter || "All"
      : eventViews.includes(status)
        ? status
        : "Latest";
  const count = (value: string) =>
    cases
      ? byStatus(value).length
      : hosts
        ? byInventory(value).length
        : undefined;
  const choose = (value: string) =>
    update(
      hosts ? { filter: value === "All" ? "" : value } : { status: value },
    );
  const hasFilters = Boolean((cases && (filter || owner)) || specific);
  const filterLabel = [specific && status, filter, owner]
    .filter(Boolean)
    .join(" · ");
  const emptyMessage =
    !cases || query || filter || owner
      ? "No matching results"
      : status === "In review"
        ? "No incidents in review"
        : "No " + status.toLowerCase() + " incidents";
  const pageSize = cases ? 6 : 10;
  const current = Math.min(
    index,
    Math.max(0, Math.ceil(list.length / pageSize) - 1),
  );
  const start = current * pageSize;
  const items = list.slice(start, start + pageSize);
  function reset() {
    update({ status: "Active", q: "", filter: "", owner: undefined });
  }
  function label(v: View) {
    return [v.status, v.filter, v.owner, v.q.trim() && "“" + v.q.trim() + "”"]
      .filter(Boolean)
      .join(" · ");
  }
  const currentSaved = saved.some((v) => label(v) === label(view));
  const viewSwitch = !cases && !hosts && (
    <div className="event-layout" role="group" aria-label="Event view">
      <button
        type="button"
        aria-pressed={!timeline}
        onClick={() => setTimeline(false)}
      >
        Intervals
      </button>
      <button
        type="button"
        aria-pressed={timeline}
        onClick={() => setTimeline(true)}
      >
        Event timeline
      </button>
    </div>
  );
  if (viewSwitch && timeline)
    return (
      <section
        className="panel explorer"
        id="records"
        aria-label="Event explorer results"
        tabIndex={-1}
      >
        {viewSwitch}
        <EventTimeline sample={timelineExamples} />
      </section>
    );
  return (
    <section
      className={"panel explorer" + (cases ? " queue" : hosts ? " assets" : "")}
      aria-label={page + " results"}
      id={cases ? "cases" : "records"}
      tabIndex={-1}
    >
      {viewSwitch}
      <div className="queue-head">
        <h2>{cases ? page : hosts ? "Inventory" : "Intervals"}</h2>
        <div className="case-filters" role="group" aria-label={tabLabel}>
          {tabs.map((state) => (
            <button
              key={state}
              aria-pressed={selected === state}
              onClick={() => choose(state)}
            >
              {state}
              {!!count(state) && <span>{count(state)}</span>}
            </button>
          ))}
        </div>
        <select
          aria-label={tabLabel}
          className="status-select"
          value={selected}
          onChange={(e) => choose(e.target.value)}
        >
          {(cases ? statuses : tabs).map((state) => (
            <option key={state} value={state}>
              {state}
              {count(state) !== undefined ? " (" + count(state) + ")" : ""}
            </option>
          ))}
        </select>
        <label className="field list-search">
          <Search size={17} />
          <input
            aria-label={"Filter " + page}
            placeholder={
              cases
                ? "Search incidents"
                : hosts
                  ? "Search assets"
                  : "Search intervals"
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
          {!q && (
            <kbd aria-hidden="true">
              {navigator.platform.includes("Mac") ? "⌘" : "Ctrl"} /
            </kbd>
          )}
        </label>
        {cases && (
          <button
            aria-label={
              hasFilters && !more ? "Filters · " + filterLabel : "Filters"
            }
            className={"filter-tools" + (hasFilters || more ? " on" : "")}
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            <SlidersHorizontal size={16} />
            {!more && specific && (
              <span className="exact-status">{status}</span>
            )}
            <span className={!more && specific ? "mobile-filter" : undefined}>
              {more
                ? "Filters"
                : filter && owner
                  ? "2 filters"
                  : filter || owner || "Filters"}
            </span>
          </button>
        )}
        {!more && hasFilters && (
          <button
            className="remove-filter icon"
            aria-label="Clear filters"
            onClick={reset}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {cases && more && (
        <div className="toolbar">
          <select
            aria-label="Filter by decision"
            className="decision-filter"
            value={status}
            onChange={(e) => update({ status: e.target.value })}
          >
            {statuses.map((state) => (
              <option key={state}>{state}</option>
            ))}
          </select>
          <select
            aria-label="Severity"
            value={filter}
            onChange={(e) => {
              update({ filter: e.target.value });
            }}
          >
            <option value="">All severities</option>
            {severity.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {owners && (
            <select
              aria-label="Filter by owner"
              value={owner ?? ""}
              onChange={(e) =>
                update({
                  owner: (e.target.value as View["owner"]) || undefined,
                })
              }
            >
              <option value="">All owners</option>
              <option>Yours</option>
              <option>Unassigned</option>
            </select>
          )}
          <button
            className="save-filter"
            disabled={currentSaved}
            onClick={() => save([...saved, { ...view, index: 0 }])}
          >
            <Bookmark size={16} />
            {currentSaved ? "Saved" : "Save filter"}
          </button>
          {(hasFilters || q || status !== "Active") && (
            <button className="link clear-filter" onClick={reset}>
              Clear filters
            </button>
          )}
        </div>
      )}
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
      {cases && <AssignmentUndo />}
      {!items.length ? (
        <div className="empty">
          <SearchX />
          <h2>{emptyMessage}</h2>
          <button
            className="primary"
            onClick={() =>
              update({ status: "All", q: "", filter: "", owner: undefined })
            }
          >
            {cases ? "Show all cases" : "Clear filters"}
          </button>
        </div>
      ) : cases ? (
        <IncidentRows
          log={log}
          items={items as Incident[]}
          open={select}
          update={decide}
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
                  {warnings.get(a) && (
                    <small className="inventory-indicator capacity-low">
                      <TriangleAlert aria-hidden="true" size={13} />{" "}
                      {warnings.get(a)} low
                    </small>
                  )}
                  {changes.get(a) && (
                    <small className="inventory-indicator">
                      {changes.get(a)}
                    </small>
                  )}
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
        <table className="intervals">
          <thead>
            <tr>
              <th>Start · UTC</th>
              <th>All events</th>
              <th>Flagged</th>
              <th>Share</th>
            </tr>
          </thead>
          <tbody>
            {(items as Bucket[]).map((b) => (
              <tr key={b.time}>
                <td>{b.time}</td>
                <td>{format(b.events)}</td>
                <td>{format(b.flagged)}</td>
                <td>
                  <div className="flag-share">
                    <span className="share-track">
                      <i
                        style={{ width: (100 * b.flagged) / b.events + "%" }}
                      />
                    </span>
                    {Math.round((100 * b.flagged) / b.events)}%
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <footer>
        <span aria-live="polite">
          {list.length ? start + 1 : 0}–{start + items.length} of {list.length}
        </span>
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
