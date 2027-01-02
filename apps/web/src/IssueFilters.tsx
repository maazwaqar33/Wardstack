import { useState } from "react";
import type { report } from "../../../packages/observability";

type Row = ReturnType<typeof report>["issues"][number];
type Criteria = {
  query: string;
  owner: "any" | "mine" | "free";
  regression: boolean;
  order: "recent" | "frequent";
};
export type QueueView = Criteria & {
  resolved: boolean;
  release: string;
  environment: string;
};
export const allIssues: Criteria = {
  query: "",
  owner: "any",
  regression: false,
  order: "recent",
};
const owners = { any: "Any owner", mine: "Assigned to me", free: "Unassigned" };

export function filteredIssues(
  rows: readonly Row[],
  criteria: Criteria,
  names: Record<number, string>,
  reviews: Record<string, { assigned?: boolean; regression?: string }>,
) {
  const terms = criteria.query.trim().toLowerCase().split(/\s+/);
  return rows
    .filter((row) => {
      const current = reviews[row.id];
      if (criteria.regression && !current?.regression) return false;
      if (
        criteria.owner !== "any" &&
        (criteria.owner === "mine") !== !!current?.assigned
      )
        return false;
      const text = [row.fault, row.runtime, names[row.operation], row.operation]
        .join(" ")
        .toLowerCase();
      return terms.every((term) => text.includes(term));
    })
    .sort(
      (a, b) =>
        (criteria.order === "frequent" ? b.count - a.count : 0) ||
        b.last - a.last,
    );
}

function name(view: QueueView) {
  return [
    view.resolved ? "Resolved" : "Open",
    owners[view.owner],
    view.regression ? "Regressed" : "",
    view.query.trim(),
    view.release ? "v" + view.release : "All releases",
    view.order === "recent" ? "Latest" : "Most events",
  ]
    .filter(Boolean)
    .join(" · ");
}
function same(a: QueueView, b: QueueView) {
  return (
    a.environment === b.environment &&
    a.resolved === b.resolved &&
    a.release === b.release &&
    a.owner === b.owner &&
    a.regression === b.regression &&
    a.query.trim() === b.query.trim() &&
    a.order === b.order
  );
}
export function IssueFilters({
  view,
  change,
  saved,
  save,
  total,
}: {
  view: QueueView;
  change: (view: QueueView) => void;
  saved: QueueView[];
  save: (views: QueueView[]) => void;
  total: number;
}) {
  const [notice, tell] = useState("");
  const views = saved.filter((v) => v.environment === view.environment);
  const selected = views.findIndex((v) => same(v, view));
  const active = !!(
    view.query ||
    view.owner !== "any" ||
    view.regression ||
    view.order !== "recent"
  );
  function edit(next: QueueView) {
    tell("");
    change(next);
  }
  return (
    <div className="issue-filters">
      <input
        aria-label="Search issues by fault, runtime or operation"
        type="search"
        placeholder="Find issues"
        autoComplete="off"
        value={view.query}
        maxLength={60}
        onChange={(e) => edit({ ...view, query: e.target.value })}
      />
      {views.length > 0 && (
        <select
          aria-label="Saved issue queues"
          value={selected}
          onChange={(e) => {
            const next = views[Number(e.target.value)];
            if (next) {
              edit(next);
              tell("Queue restored for this period.");
            }
          }}
        >
          <option value={-1} disabled>
            Saved queues ({views.length})
          </option>
          {views.map((v, i) => (
            <option key={i} value={i}>
              {name(v)}
            </option>
          ))}
        </select>
      )}
      <details>
        <summary>
          {active
            ? "Filters · " + total + " matches"
            : "Filters and saved queues"}
        </summary>
        <label>
          Owner
          <select
            value={view.owner}
            onChange={(e) =>
              edit({ ...view, owner: e.target.value as Criteria["owner"] })
            }
          >
            {Object.entries(owners).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Order
          <select
            value={view.order}
            onChange={(e) =>
              edit({ ...view, order: e.target.value as Criteria["order"] })
            }
          >
            <option value="recent">Latest first</option>
            <option value="frequent">Most events first</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={view.regression}
            onChange={(e) => edit({ ...view, regression: e.target.checked })}
          />
          Regressions only
        </label>
        <button
          type="button"
          disabled={selected < 0 && views.length >= 8}
          onClick={() => {
            if (selected >= 0) {
              save(saved.filter((v) => v !== views[selected]));
              tell("Saved queue removed.");
            } else {
              save([...saved, view]);
              tell("Saved for this session.");
            }
          }}
        >
          {selected >= 0
            ? "Remove saved queue"
            : views.length >= 8
              ? "Eight queues saved"
              : "Save queue"}
        </button>
      </details>
      {active && (
        <button type="button" onClick={() => edit({ ...view, ...allIssues })}>
          Clear filters
        </button>
      )}
      <small role="status">{notice}</small>
    </div>
  );
}
