import { useEffect, useState } from "react";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  SearchX,
  ArrowRight,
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
export default function Explorer({
  page,
  initial,
  data,
  reviewed,
  select,
}: {
  page: string;
  initial: string;
  data: Bucket[];
  reviewed: string[];
  select: (item: Incident | Asset) => void;
}) {
  const cases = page === "Incidents",
    hosts = page === "Assets";
  const [filter, setFilter] = useState(initial);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(q.trim().toLowerCase());
      setIndex(0);
    }, 180);
    return () => clearTimeout(t);
  }, [q]);
  const list = cases
    ? incidents.filter(
        (i) =>
          (!filter || i.level === filter) &&
          [i.title, i.id, i.asset, i.source]
            .join(" ")
            .toLowerCase()
            .includes(query),
      )
    : hosts
      ? assets.filter(
          (a) => (!filter || a.state === filter) && a.name.includes(query),
        )
      : [...data].reverse().filter((b) => b.time.includes(query));
  const start = index * 10;
  const items = list.slice(start, start + 10);
  function reset() {
    setQ("");
    setFilter("");
    setQuery("");
    setIndex(0);
  }
  return (
    <section className="panel explorer">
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
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        {cases || hosts ? (
          <select
            aria-label={cases ? "Severity" : "Coverage"}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setIndex(0);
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
      </div>
      {!items.length ? (
        <div className="empty">
          <SearchX />
          <h2>No matching results</h2>
          <button className="primary" onClick={reset}>
            Clear filters
          </button>
        </div>
      ) : cases ? (
        <IncidentRows
          items={items as Incident[]}
          open={select}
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
        <Tip label="Previous page">
          <button
            className="icon"
            disabled={!index}
            aria-label="Previous page"
            onClick={() => setIndex(index - 1)}
          >
            <ChevronLeft size={17} />
          </button>
        </Tip>
        <Tip label="Next page">
          <button
            className="icon"
            disabled={start + 10 >= list.length}
            aria-label="Next page"
            onClick={() => setIndex(index + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </Tip>
      </footer>
    </section>
  );
}
