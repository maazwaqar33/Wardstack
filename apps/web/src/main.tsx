import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  ArrowRight,
  Lightbulb,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Command,
  Database,
  LayoutDashboard,
  Menu,
  Moon,
  Radar,
  RefreshCw,
  Search,
  Server,
  Settings2,
  ShieldAlert,
  Sun,
  WifiOff,
  Activity as Pulse,
} from "lucide-react";
import { Activity, Coverage, Metrics } from "./Charts";
import { Badge, IncidentRows } from "./Rows";
import { CaseActions, activeCase, type CaseLog } from "./CaseActions";
import { Modal, Tip, Skeleton } from "./Primitives";
import {
  assets,
  incidents,
  series,
  modes,
  type Incident,
  type Asset,
} from "./data";
import "./style.css";
import "./responsive.css";
import "./review.css";
import type { View } from "./Explorer";

const Explorer = lazy(() => import("./Explorer"));
const nav = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Incidents", icon: ShieldAlert },
  { name: "Event explorer", icon: Pulse },
  { name: "Assets", icon: Server },
];
const steps = [
  [
    "Start with critical incidents",
    "Open a critical case and inspect the signal. Start an investigation to take ownership. You can find closed cases with the status filter.",
    "Incidents",
    "Critical",
  ],
  [
    "Check for blind spots",
    "Unknown means the last signal cannot be verified. Open an asset to check its status and related incidents.",
    "Assets",
    "Unknown",
  ],
  [
    "Read the activity chart",
    "Choose a period and use the arrow keys on the chart. Event explorer lists the same counts in UTC.",
    "Event explorer",
    "",
  ],
];
type Panel =
  | "menu"
  | "search"
  | "tour"
  | "settings"
  | "health"
  | "alerts"
  | Incident
  | Asset
  | null;
function App() {
  const [dark, setDark] = useState(
    () => localStorage.getItem("theme") === "dark",
  );
  const [page, setPage] = useState("Overview");
  const [saved, save] = useState<View[]>(() => {
    try {
      const filters = JSON.parse(
        sessionStorage.getItem("savedIncidentFilters") ?? "[]",
      );
      return Array.isArray(filters)
        ? filters.filter(
            (v) =>
              v &&
              typeof v.q === "string" &&
              typeof v.status === "string" &&
              typeof v.filter === "string" &&
              v.index === 0,
          )
        : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem("savedIncidentFilters", JSON.stringify(saved));
    } catch {
      /* Keep filters in memory when browser storage is unavailable. */
    }
  }, [saved]);
  const [views, setViews] = useState<Record<string, View>>({});
  const [compact, setCompact] = useState(
    () => matchMedia("(max-width: 710px)").matches,
  );
  useEffect(() => {
    const media = matchMedia("(max-width: 710px)");
    const change = () => setCompact(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const [period, setPeriod] = useState(0);
  const [panel, setPanel] = useState<Panel>(null);
  const [query, setQuery] = useState("");
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [seen, setSeen] = useState(false);
  const [reviewed, setReviewed] = useState<string[]>([]);
  const [trail, setTrail] = useState<Panel[]>([]);
  const [batch, setBatch] = useState<string[]>([]);
  const [announcement, announce] = useState("");
  function toggle(id: string) {
    const done = reviewed.includes(id);
    setReviewed(
      done ? reviewed.filter((key) => key !== id) : [...reviewed, id],
    );
    setBatch((prev) => prev.filter((key) => key !== id));
    announce(id + (done ? " review removed" : " marked reviewed"));
  }
  function reviewPage(ids: string[]) {
    setBatch(ids);
    setReviewed([...reviewed, ...ids]);
    announce(ids.length + " marked reviewed. Case statuses unchanged.");
  }
  const [log, setLog] = useState<CaseLog>({});
  const active = incidents.filter((i) => activeCase(log, i.id));
  const [empty, setEmpty] = useState(false);
  const [disconnected, setDisconnected] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const data = series(period);
  const home = page === "Overview";
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    if (!reload) return;
    setLoading(true);
    const t = setTimeout(() => setLoading(false), 450);
    return () => clearTimeout(t);
  }, [reload]);
  useEffect(() => {
    document.title = "Wardstack · " + (home ? "Security overview" : page);
  }, [page, home]);
  const rowIndex = useRef(-1);
  const [sequence, setSequence] = useState<Incident[]>([]);
  function show(next: Panel, visible: Incident[] = []) {
    if (!panel) {
      setSequence(visible);
      trigger.current = document.activeElement as HTMLElement;
      rowIndex.current = Array.from(
        document.querySelectorAll(".case-open"),
      ).indexOf(trigger.current);
      setQuery("");
      setTrail([]);
    } else {
      const index = trail.indexOf(next);
      setTrail(index < 0 ? [...trail, panel] : trail.slice(0, index));
    }
    setStep(0);
    setPanel(next);
  }
  const position =
    panel && typeof panel === "object" && "title" in panel && trail.length === 0
      ? sequence.indexOf(panel)
      : -1;
  function stepCase(offset: number) {
    const next = sequence[position + offset];
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>(".case-open"),
    );
    const index = rows.findIndex((row) => row.dataset.caseId === next.id);
    if (index >= 0) rowIndex.current = index;
    trigger.current = rows[index] ?? null;
    setPanel(next);
  }
  function close() {
    setPanel(null);
    requestAnimationFrame(() => {
      const rows = document.querySelectorAll<HTMLButtonElement>(".case-open");
      const fallback =
        rows[Math.min(rowIndex.current, rows.length - 1)] ??
        document.querySelector<HTMLElement>(
          ".case-filters [aria-pressed=true]",
        ) ??
        heading.current;
      if (trigger.current?.isConnected && trigger.current !== document.body) {
        trigger.current.focus({ preventScroll: true });
        trigger.current.scrollIntoView({ block: "nearest" });
      } else fallback?.focus();
    });
  }
  function go(destination: string, selected?: string) {
    setPage(destination);
    if (selected !== undefined) {
      setViews((prev) => ({
        ...prev,
        [destination]: { filter: selected, status: "Active", q: "", index: 0 },
      }));
    }
    setPanel(null);
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!panel && !empty && !disconnected) show("search");
      } else if (!panel && (e.ctrlKey || e.metaKey) && e.key === "/") {
        const field =
          document.querySelector<HTMLInputElement>(".toolbar input");
        if (field) {
          e.preventDefault();
          field.focus();
          field.select();
        }
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [panel, empty, disconnected]);
  const results = [...incidents, ...assets]
    .filter((v) =>
      ("title" in v ? [v.id, v.title, v.asset].join(" ") : v.name)
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
    )
    .slice(0, 7);
  const sidebar = (
    <>
      <div className="brand">
        <img src="/mark.svg" width="30" height="34" alt="" />
        Wardstack
      </div>
      <nav aria-label="Workspace">
        <h3>Workspace</h3>
        {nav.map(({ name, icon: Icon }) => (
          <button
            key={name}
            onClick={() => go(name)}
            aria-current={page === name ? "page" : undefined}
          >
            <Icon />
            {name}
            {name === "Incidents" && (
              <span className="nav-count">{active.length}</span>
            )}
          </button>
        ))}
        <h3>System</h3>
        <button onClick={() => show("health")}>
          <Radar />
          System health
          <i className="health-dot" />
        </button>
        <button onClick={() => show("alerts")}>
          <Bell />
          Notifications
        </button>
        <button onClick={() => show("settings")}>
          <Settings2 />
          Settings
        </button>
      </nav>
      <div className="nav-bottom">
        <button onClick={() => show("tour")}>
          <CircleHelp />
          Guided tour
        </button>
        <div className="profile">
          <span>JD</span>
          <div>
            Jordan Davis<small>Administrator</small>
          </div>
        </div>
      </div>
    </>
  );
  const title =
    panel && typeof panel === "object"
      ? "title" in panel
        ? panel.id
        : "Asset details"
      : {
          menu: "Navigation",
          tour: "Guided tour",
          health: "System health",
          alerts: "Notifications",
          settings: "Preview settings",
          search: "Search workspace",
        }[panel ?? "menu"];
  function details(item: Incident | Asset) {
    if ("title" in item) {
      const done = reviewed.includes(item.id);
      return (
        <>
          <div className="case-summary">
            <div className="signal-meta">
              <Badge label={item.level} />
              {item.source} · Last seen {item.age} ago
            </div>
            <h2>{item.title}</h2>
            <button
              className="asset-jump"
              onClick={() => show(assets.find((a) => a.name === item.asset)!)}
            >
              <Server size={15} />
              {item.asset}
              <ChevronRight size={15} />
            </button>
            <h3>Evidence</h3>
            <p>{item.evidence}</p>
            <h3>Potential impact</h3>
            <p>{item.impact}</p>
            <div className="next-step">
              <Lightbulb size={18} />
              <div>
                <h3>Next step</h3>
                <p>{item.next}</p>
              </div>
            </div>
          </div>
          <CaseActions
            key={item.id}
            history={log[item.id] ?? []}
            reviewed={done}
            update={(entry) =>
              setLog((prev) => ({
                ...prev,
                [item.id]: [entry, ...(prev[item.id] ?? [])],
              }))
            }
            toggle={() => toggle(item.id)}
          />
        </>
      );
    }
    const related = incidents.filter((i) => i.asset === item.name);
    return (
      <>
        <Badge label={item.state} />
        <h2>{item.name}</h2>
        <p>Last signal · {item.last}</p>
        {item.state !== "Reporting" && (
          <p>
            Check agent connectivity and confirm the last collection time before
            relying on these results.
          </p>
        )}
        <h3>Related incidents</h3>
        {related.length ? (
          related.map((item) => (
            <button className="result" key={item.id} onClick={() => show(item)}>
              {item.title}
              <ChevronRight />
            </button>
          ))
        ) : (
          <p>No linked incidents in this sample.</p>
        )}
      </>
    );
  }
  function content() {
    if (!panel) return null;
    if (typeof panel === "object") return details(panel);
    switch (panel) {
      case "menu":
        return sidebar;
      case "search":
        return (
          <>
            <label className="field">
              <Search size={18} />
              <input
                autoFocus
                aria-label="Search workspace"
                placeholder="Find an incident or asset…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && results.length) show(results[0]);
                }}
              />
            </label>
            {results.map((r) => (
              <button
                className="result"
                key={"id" in r ? r.id : r.name}
                onClick={() => show(r)}
              >
                {"id" in r ? <ShieldAlert /> : <Server />}
                {"title" in r ? r.title : r.name}
                <ChevronRight />
              </button>
            ))}
            {!results.length && (
              <p role="status">No matching incidents or assets.</p>
            )}
          </>
        );
      case "settings":
        return (
          <>
            <p>Explore interface states with sample data.</p>
            <label className="setting">
              Dark theme
              <input
                type="checkbox"
                checked={dark}
                onChange={() => setDark(!dark)}
              />
            </label>
            <label className="setting">
              Data state
              <select
                value={
                  disconnected
                    ? "Disconnected"
                    : empty
                      ? "Empty"
                      : "Sample data"
                }
                onChange={(e) => {
                  setEmpty(e.target.value === "Empty");
                  setDisconnected(e.target.value === "Disconnected");
                }}
              >
                <option>Sample data</option>
                <option>Empty</option>
                <option>Disconnected</option>
              </select>
            </label>
            <button className="primary" onClick={close}>
              Done
            </button>
          </>
        );
      case "health":
        return (
          <>
            <p>Sample workspace · monitoring only</p>
            <dl>
              <dt>Agent signals</dt>
              <dd>116 current</dd>
              <dt>Detection rules</dt>
              <dd>12 enabled</dd>
              <dt>Delivery</dt>
              <dd>1 delayed</dd>
              <dt>Response</dt>
              <dd>Monitor only</dd>
            </dl>
            <button className="primary" onClick={() => go("Assets", "Unknown")}>
              Check gaps
              <ArrowRight size={16} />
            </button>
          </>
        );
      case "alerts":
        return (
          <>
            <p>{seen ? "All caught up" : "3 unread"} · Sample data</p>
            {incidents.slice(0, 2).map((i) => (
              <button className="result" key={i.id} onClick={() => show(i)}>
                <ShieldAlert />
                <span>
                  {i.title}
                  <small>
                    {i.asset} · {i.age} ago
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
            <button className="result" onClick={() => show("health")}>
              <Bell />
              Email delivery delayed
              <ChevronRight />
            </button>
            <button className="primary" onClick={() => setSeen(!seen)}>
              {seen ? "Mark unread" : "Mark all read"}
            </button>
          </>
        );
      case "tour":
        return (
          <>
            <div className="tour-progress">
              {steps.map((s, i) => (
                <i key={s[0]} className={i <= step ? "filled" : ""} />
              ))}
            </div>
            <small>
              Step {step + 1} of {steps.length}
            </small>
            <h2>{steps[step][0]}</h2>
            <p>{steps[step][1]}</p>
            <button
              className="link"
              onClick={() => go(steps[step][2], steps[step][3])}
            >
              Open {steps[step][2]}
              <ArrowRight size={15} />
            </button>
            <div className="actions">
              {step > 0 && (
                <button onClick={() => setStep(step - 1)}>Back</button>
              )}
              <button
                className="primary"
                onClick={() =>
                  step === steps.length - 1 ? close() : setStep(step + 1)
                }
              >
                {step === steps.length - 1 ? "Finish" : "Next"}
              </button>
            </div>
          </>
        );
    }
  }
  const priority = (
    <section className="panel queue">
      <div className="panel-title">
        <h2>Priority incidents</h2>
        <span className="count">{active.length}</span>
        <button className="link end" onClick={() => go("Incidents", "")}>
          View all
          <ArrowRight size={16} />
        </button>
      </div>
      {active.length ? (
        <IncidentRows
          log={log}
          items={active.slice(0, 5)}
          reviewed={reviewed}
          open={show}
          toggle={toggle}
        />
      ) : (
        <div className="empty">
          <h2>No active cases</h2>
          <button
            className="link"
            onClick={() => {
              setViews((prev) => ({
                ...prev,
                Incidents: { filter: "", status: "All", q: "", index: 0 },
              }));
              go("Incidents");
            }}
          >
            Browse case history
          </button>
        </div>
      )}
    </section>
  );
  return (
    <Tooltip.Provider delayDuration={250}>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <div className="sr-only" role="status">
        {announcement}
      </div>
      <aside>{sidebar}</aside>
      <div className="workspace">
        <header>
          <button
            className="icon mobile"
            aria-label="Navigation"
            onClick={() => show("menu")}
          >
            <Menu size={21} />
          </button>
          <div className="crumb">
            <span className="workspace-icon">
              <Database size={16} />
            </span>
            <span className="desktop-name">Demo workspace</span>
            <span className="small-brand">
              <img src="/mark.svg" alt="" width="21" />
              Wardstack
            </span>
            <ChevronRight size={15} />
            <b>{page}</b>
          </div>
          <button
            className="search"
            aria-label={compact ? "Search workspace" : undefined}
            aria-keyshortcuts="Control+k Meta+k"
            disabled={empty || disconnected}
            onClick={() => show("search")}
          >
            <Search size={16} />
            <span>Search workspace</span>
            <kbd aria-hidden="true">
              {navigator.platform.includes("Mac") ? (
                <Command size={12} />
              ) : (
                "Ctrl"
              )}{" "}
              K
            </kbd>
          </button>
          <Tip label={dark ? "Light theme" : "Dark theme"}>
            <button
              className="icon"
              aria-label="Switch theme"
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </Tip>
          <Tip label="Notifications">
            <button
              className="icon"
              aria-label="Open notifications"
              onClick={() => show("alerts")}
            >
              <Bell size={19} />
              {!seen && <i className="new" />}
            </button>
          </Tip>
        </header>
        <main id="content">
          <div className="titlebar">
            <div>
              <h1 ref={heading} tabIndex={-1}>
                {home ? "Security overview" : page}
              </h1>
              <div className="sub">
                <span>Sample data</span>
                <i />
                Monitor only
              </div>
            </div>
            <div className="controls">
              {(home || page === "Event explorer") && (
                <label className="time">
                  <CalendarDays size={16} />
                  <select
                    value={period}
                    onChange={(e) => {
                      setPeriod(+e.target.value);
                      setViews((prev) => ({
                        ...prev,
                        "Event explorer": {
                          q: prev["Event explorer"]?.q ?? "",
                          filter: "",
                          status: "All",
                          index: 0,
                        },
                      }));
                    }}
                    aria-label="Event time range"
                  >
                    {modes.map((m, i) => (
                      <option key={m} value={i}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} />
                </label>
              )}
              <Tip label="Reload sample data">
                <button
                  className="icon refresh"
                  disabled={loading}
                  aria-label="Reload sample data"
                  onClick={() => setReload(reload + 1)}
                >
                  <RefreshCw size={16} />
                </button>
              </Tip>
            </div>
          </div>
          {loading ? (
            <Skeleton />
          ) : empty || disconnected ? (
            <section className="panel empty">
              {disconnected ? <WifiOff /> : <Database />}
              <h2>{disconnected ? "Source disconnected" : "No data yet"}</h2>
              <p>
                {disconnected
                  ? "Coverage is unknown while the source is unavailable."
                  : "Load the sample workspace to explore Wardstack."}
              </p>
              <button
                className="primary"
                onClick={() => {
                  setEmpty(false);
                  setDisconnected(false);
                  setReload(reload + 1);
                }}
              >
                Load sample data
              </button>
            </section>
          ) : (
            <div className="screen" key={page}>
              {home ? (
                <>
                  <Metrics
                    data={data}
                    go={(name, value) => go(name, value ?? "")}
                    active={active}
                  />
                  {compact && priority}
                  <div className="charts">
                    <Activity data={data} go={() => go("Event explorer")} />
                    <Coverage open={(f) => go("Assets", f ?? "")} />
                  </div>
                  {!compact && priority}
                </>
              ) : (
                <Suspense fallback={<Skeleton />}>
                  <Explorer
                    page={page}
                    saved={saved}
                    save={save}
                    view={
                      views[page] ?? {
                        filter: "",
                        q: "",
                        index: 0,
                        status: active.length ? "Active" : "All",
                      }
                    }
                    change={(view) =>
                      setViews((prev) => ({ ...prev, [page]: view }))
                    }
                    toggle={toggle}
                    reviewPage={reviewPage}
                    batchCount={batch.length}
                    undoBatch={() => {
                      setReviewed(reviewed.filter((id) => !batch.includes(id)));
                      setBatch([]);
                      announce("Page review undone");
                    }}
                    data={data}
                    log={log}
                    reviewed={reviewed}
                    select={show}
                  />
                </Suspense>
              )}
            </div>
          )}
        </main>
      </div>
      {compact && (
        <nav className="quick-nav" aria-label="Quick access">
          {nav.map(({ name, icon: Icon }) => (
            <button
              key={name}
              aria-current={page === name ? "page" : undefined}
              onClick={() => go(name)}
            >
              <Icon size={19} />
              {name === "Event explorer" ? "Events" : name}
            </button>
          ))}
        </nav>
      )}
      {panel && (
        <Modal
          title={title}
          controls={
            position >= 0 &&
            sequence.length > 1 && (
              <div className="step-cases">
                <span>
                  {position + 1} of {sequence.length}
                </span>
                <Tip label="Previous incident">
                  <button
                    className="icon"
                    aria-label="Previous incident"
                    disabled={position === 0}
                    onClick={() => stepCase(-1)}
                  >
                    <ChevronLeft size={18} />
                  </button>
                </Tip>
                <Tip label="Next incident">
                  <button
                    className="icon"
                    aria-label="Next incident"
                    disabled={position === sequence.length - 1}
                    onClick={() => stepCase(1)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </Tip>
              </div>
            )
          }
          back={
            trail.length
              ? () => {
                  setPanel(trail[trail.length - 1]);
                  setTrail(trail.slice(0, -1));
                }
              : undefined
          }
          close={close}
          variant={
            panel === "menu"
              ? "drawer"
              : typeof panel === "object"
                ? "detail"
                : ""
          }
        >
          {content()}
        </Modal>
      )}
    </Tooltip.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
