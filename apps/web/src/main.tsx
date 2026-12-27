import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  ArrowRight,
  Bell,
  CalendarDays,
  ChevronDown,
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
  const [filter, setFilter] = useState("");
  const [period, setPeriod] = useState(0);
  const [panel, setPanel] = useState<Panel>(null);
  const [query, setQuery] = useState("");
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [seen, setSeen] = useState(false);
  const [reviewed, setReviewed] = useState<string[]>([]);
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
    setLoading(true);
    const t = setTimeout(() => setLoading(false), 450);
    return () => clearTimeout(t);
  }, [reload]);
  useEffect(() => {
    document.title = "Wardstack · " + (home ? "Security overview" : page);
  }, [page, home]);
  function show(next: Panel) {
    if (!panel) trigger.current = document.activeElement as HTMLElement;
    setQuery("");
    setStep(0);
    setPanel(next);
  }
  function close() {
    setPanel(null);
    requestAnimationFrame(() => {
      if (trigger.current?.isConnected) trigger.current.focus();
      else heading.current?.focus();
    });
  }
  function go(destination: string, selected = "") {
    setPage(destination);
    setFilter(selected);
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
        if (!panel) show("search");
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [panel]);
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
          <Badge label={item.level} />
          <h2>{item.title}</h2>
          <p>{item.evidence}</p>
          <dl>
            <dt>Source</dt>
            <dd>{item.source}</dd>
            <dt>Detected</dt>
            <dd>{item.age} ago</dd>
            <dt>Mitigation</dt>
            <dd>Monitor only</dd>
          </dl>
          <button
            className="result"
            onClick={() => show(assets.find((a) => a.name === item.asset)!)}
          >
            <Server />
            {item.asset}
            <ChevronRight />
          </button>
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
            toggle={() =>
              setReviewed(
                done
                  ? reviewed.filter((id) => id !== item.id)
                  : [...reviewed, item.id],
              )
            }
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
                {i.title}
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
  return (
    <Tooltip.Provider delayDuration={250}>
      <a className="skip" href="#content">
        Skip to content
      </a>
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
            aria-label="Search workspace"
            onClick={() => show("search")}
          >
            <Search size={16} />
            <span>Search workspace</span>
            <kbd>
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
                    onChange={(e) => setPeriod(+e.target.value)}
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
            <div className="screen" key={page + filter + period}>
              {home ? (
                <>
                  <Metrics data={data} go={go} active={active} />
                  <div className="charts">
                    <Activity data={data} go={() => go("Event explorer")} />
                    <Coverage open={(f) => go("Assets", f)} />
                  </div>
                  <section className="panel queue">
                    <div className="panel-title">
                      <h2>Priority incidents</h2>
                      <span className="count">{active.length}</span>
                      <button
                        className="link end"
                        onClick={() => go("Incidents")}
                      >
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
                      />
                    ) : (
                      <div className="empty">
                        <h2>No active cases</h2>
                        <button
                          className="link"
                          onClick={() => go("Incidents")}
                        >
                          Browse case history
                        </button>
                      </div>
                    )}
                  </section>
                </>
              ) : (
                <Suspense fallback={<Skeleton />}>
                  <Explorer
                    page={page}
                    initial={filter}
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
      {panel && (
        <Modal
          title={title}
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
