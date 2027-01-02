import {
  Activity as KeepPage,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  ArrowRight,
  HeartPulse,
  ClipboardCheck,
  Lightbulb,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Command,
  Database,
  Menu,
  Moon,
  Radar,
  PanelTopOpen,
  PanelTopClose,
  X,
  CircleCheck,
  CircleX,
  Search,
  Server,
  Settings2,
  ShieldAlert,
  Sun,
  WifiOff,
  Activity as Pulse,
} from "lucide-react";
import { Activity, Coverage, Metrics } from "./Charts";
import { DeliveryExamples, useSampleDelivery } from "./Delivery";
import { AccessReviews } from "./AccessReviews";
import { EmergencyPreview } from "./EmergencyPreview";
import { CaseTimeline } from "./CaseTimeline";
import { EndpointReview } from "./EndpointReview";
import { sampleReviews, matches } from "./reviewData";
import { SampleResponse } from "./ResponsePreview";
import { Inventory } from "./Inventory";
import { Badge } from "./Rows";
import {
  CaseActions,
  activeCase,
  statusOf,
  type CaseLog,
  type Decision,
} from "./CaseActions";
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
import Explorer, { type View } from "./Explorer";
import { useWorkspaceSearches } from "./SavedSearches";
import {
  WorkspaceSearch,
  WorkspaceShortcuts,
  type SearchState,
  initialSearch,
} from "./WorkspaceSearch";
import { SampleOwners, SampleAssignment } from "./SampleAssignment";
import type { HealthDestination } from "./healthDestinations";

const Health = lazy(() => import("./Health"));

const nav = [
  { name: "Incidents", hash: "#incidents", icon: ShieldAlert },
  { name: "Event explorer", hash: "#events", icon: Pulse },
  { name: "Assets", hash: "#assets", icon: Server },
  { name: "App health", hash: "#health", icon: HeartPulse },
];
function currentPage() {
  return (
    nav.find(({ hash }) => hash === window.location.hash)?.name ?? "Incidents"
  );
}
const steps = [
  [
    "Start with critical incidents",
    "Use the decision menu on a row to review or dismiss a case. Select the title for evidence and history.",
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
  | "reviews"
  | "alerts"
  | Incident
  | Asset
  | null;
function App() {
  const [dark, setDark] = useState(
    () => localStorage.getItem("theme") === "dark",
  );
  const [page, setPage] = useState(currentPage);
  const overview = page === "Incidents";
  const appHealth = page === "App health";
  const [healthVisited, visitHealth] = useState(appHealth);
  const [destination, openTool] = useState<HealthDestination | null>(null);
  useEffect(() => {
    if (appHealth) visitHealth(true);
    else openTool(null);
  }, [appHealth]);
  const positions = useRef<Record<string, number>>({});
  useEffect(() => {
    function restore() {
      if (location.hash === "#content") return;
      setPanel(location.hash === "#delivery" ? "alerts" : null);
      setPage(currentPage());
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const [saved, save] = useState<View[]>(() => {
    try {
      const filters = JSON.parse(
        sessionStorage.getItem("savedIncidentFilters") ?? "[]",
      );
      return Array.isArray(filters)
        ? filters
            .filter(
              (v) =>
                v &&
                typeof v.q === "string" &&
                typeof v.status === "string" &&
                typeof v.filter === "string" &&
                v.index === 0,
            )
            .map((v) => ({
              ...v,
              owner:
                v.owner === "Yours" || v.owner === "Unassigned"
                  ? v.owner
                  : undefined,
              status:
                v.status === "Investigating"
                  ? "In review"
                  : v.status === "Mine"
                    ? "Active"
                    : v.status,
            }))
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
  const [charts, setCharts] = useState(() => {
    try {
      return sessionStorage.getItem("chartsHidden") !== "yes";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem("chartsHidden", charts ? "no" : "yes");
    } catch {
      /* Still usable without storage. */
    }
  }, [charts]);
  const [period, setPeriod] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewButton = useRef<HTMLButtonElement>(null);
  function togglePreview() {
    if (previewOpen) previewButton.current?.focus();
    setPreviewOpen(!previewOpen);
  }
  const [panel, setPanel] = useState<Panel>(() =>
    location.hash === "#delivery" ? "alerts" : null,
  );
  const library = useWorkspaceSearches();
  const [search, setSearch] = useState(initialSearch);
  const [searchReturn, rememberSearch] = useState<SearchState | null>(null);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [reviews, setReviews] = useState(sampleReviews);
  const dueReviews = reviews.agents.filter((a) => matches(a, "due")).length;
  const [seen, setSeen] = useState(false);
  const [trail, setTrail] = useState<Panel[]>([]);
  const [closed, setClosed] = useState<{
    id: string;
    state: "Resolved" | "Dismissed";
  } | null>(null);
  const [paused, pause] = useState(false);
  useEffect(() => {
    if (!closed || paused) return;
    const timer = window.setTimeout(() => setClosed(null), 10000);
    return () => window.clearTimeout(timer);
  }, [closed, paused]);
  useEffect(() => {
    setClosed(null);
  }, [page, panel]);
  const [announcement, announce] = useState("");
  const [log, setLog] = useState<CaseLog>({});
  const [mine, setMine] = useState<ReadonlySet<string>>(new Set());
  const [lastAssignment, setLastAssignment] = useState<Incident | null>(null);
  function toggleAssignment(
    item: Incident,
    origin: HTMLButtonElement,
    undo = false,
  ) {
    const region = origin.closest(".workspace-results, #cases");
    const next = new Set(mine);
    if (next.has(item.id)) next.delete(item.id);
    else next.add(item.id);
    setMine(next);
    setLastAssignment(undo ? null : item);
    announce(
      item.id + (next.has(item.id) ? " assigned to you" : " unassigned"),
    );
    requestAnimationFrame(() => {
      if (!origin.isConnected && region?.isConnected) {
        const target = region.querySelector<HTMLButtonElement>(
          undo
            ? `.sample-owner[data-incident="${CSS.escape(item.id)}"]`
            : ".assignment-undo button",
        );
        (target ?? region.querySelector<HTMLInputElement>("input"))?.focus();
      }
    });
  }
  const delivery = useSampleDelivery(
    panel === "alerts" || panel === "health",
    activeCase(log, incidents[0].id),
    statusOf(log, incidents[0].id) !== "Open",
    Boolean(log[incidents[0].id]?.length),
    () =>
      decide(incidents[0].id, { state: "In review", reason: "Review started" }),
  );
  const active = incidents.filter((i) => activeCase(log, i.id));
  const [empty, setEmpty] = useState(false);
  const [disconnected, setDisconnected] = useState(false);
  const [revokedPhone, revokePhone] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const data = series(period);
  function decide(id: string, decision: Decision) {
    setPreviewOpen(false);
    const inList = !panel;
    pause(false);
    setClosed(
      inList &&
        (decision.state === "Resolved" || decision.state === "Dismissed")
        ? { id, state: decision.state }
        : null,
    );
    const row = document.querySelector<HTMLElement>(
      'li[data-case-id="' + id + '"]',
    );
    const before = Array.from(
      document.querySelectorAll(".case-list li"),
    ).findIndex((el) => el === row);
    setLog((prev) => ({ ...prev, [id]: [decision, ...(prev[id] ?? [])] }));
    announce(id + " · " + decision.state + " · " + decision.reason);
    requestAnimationFrame(() => {
      if (!inList) {
        const control = document.querySelector<HTMLElement>(
          '.modal [data-decision-id="' + id + '"]',
        );
        (
          control ??
          document.querySelector<HTMLInputElement>(".workspace-results input")
        )?.focus();
        return;
      }
      const buttons = document.querySelectorAll<HTMLElement>(".case-open");
      const next = !row
        ? document.querySelector<HTMLElement>(
            'li[data-case-id="' + id + '"] .decision-trigger',
          )
        : row.isConnected
          ? row.querySelector<HTMLElement>(".decision-trigger")
          : buttons[Math.min(before, buttons.length - 1)];
      const focusTarget =
        next ??
        document.querySelector<HTMLElement>(
          "#cases .empty button, #cases .case-open",
        ) ??
        document.getElementById("cases");
      focusTarget?.focus({ preventScroll: true });
      focusTarget?.scrollIntoView({ block: "nearest" });
    });
  }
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
    document.title = "Wardstack · " + (overview ? "Security overview" : page);
  }, [overview, page]);
  const rowIndex = useRef(-1);
  const returnFocus = useRef(0);
  const [sequence, setSequence] = useState<Incident[]>([]);
  function show(next: Panel, visible: Incident[] = [], preview = false) {
    setPreviewOpen(preview);
    // A new panel can open before the previous one has returned focus.
    cancelAnimationFrame(returnFocus.current);
    if (!panel) {
      setSequence(visible);
      trigger.current = document.activeElement as HTMLElement;
      rowIndex.current = Array.from(
        document.querySelectorAll(".case-open"),
      ).indexOf(trigger.current);
      setSearch(initialSearch);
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
    setPreviewOpen(false);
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
    if (location.hash === "#delivery")
      history.replaceState(null, "", "#incidents");
    setPanel(null);
    returnFocus.current = requestAnimationFrame(() => {
      const rows = document.querySelectorAll<HTMLButtonElement>(".case-open");
      const fallback =
        rows[Math.min(rowIndex.current, rows.length - 1)] ??
        document.querySelector<HTMLElement>(
          matchMedia("(max-width: 900px)").matches
            ? ".status-select"
            : ".case-filters [aria-pressed=true]",
        ) ??
        heading.current;
      if (trigger.current?.isConnected && trigger.current !== document.body) {
        trigger.current.focus({ preventScroll: true });
        trigger.current.scrollIntoView({ block: "nearest" });
      } else fallback?.focus();
    });
  }
  function go(destination: string, selected?: string, jumpToList = false) {
    if (destination !== page) {
      positions.current[page] = window.scrollY;
      const hash = nav.find((item) => item.name === destination)?.hash;
      if (hash) window.history.pushState(null, "", hash);
    }
    setPage(destination);
    if (selected !== undefined) {
      setViews((prev) => ({
        ...prev,
        [destination]: { filter: selected, status: "Active", q: "", index: 0 },
      }));
    }
    setPanel(null);
    requestAnimationFrame(() => {
      const target =
        document.getElementById(
          destination === "Incidents"
            ? "cases"
            : destination === "App health"
              ? "app-health"
              : "records",
        ) ?? heading.current;
      target?.focus({ preventScroll: true });
      if (jumpToList || selected !== undefined || destination === page) {
        target?.scrollIntoView({ block: "start" });
      } else {
        window.scrollTo(0, positions.current[destination] ?? 0);
      }
    });
  }
  useEffect(() => {
    if (!appHealth || empty || disconnected) rememberSearch(null);
  }, [appHealth, empty, disconnected]);
  function openSearch(next: SearchState | null = searchReturn) {
    show("search");
    if (next) setSearch(next);
    rememberSearch(null);
    openTool(null);
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (document.querySelector(".decision-popup,[role=menu],[role=dialog]"))
        return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!panel && !empty && !disconnected) openSearch();
      } else if (!panel && (e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        const root = document.getElementById(
          page === "Incidents"
            ? "cases"
            : page === "App health"
              ? "app-health"
              : "records",
        );
        const field = root?.querySelector<HTMLInputElement>(
          ".list-search input, .event-controls input, .issue-filters input[type=search]",
        );
        field?.focus();
        field?.select();
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [panel, empty, disconnected, page, searchReturn]);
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
        <button onClick={() => show("reviews")}>
          <ClipboardCheck />
          Access reviews
          {!!dueReviews && <span className="nav-count">{dueReviews}</span>}
        </button>
        <h3>System</h3>
        <button onClick={() => show("health")}>
          <Radar />
          System health
          {delivery.delayed && <i className="health-dot" />}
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
          reviews: "Access reviews",
          alerts: "Notifications",
          settings: "Preview settings",
          search: "Search workspace",
        }[panel ?? "menu"];
  function linkedCase(item: Incident, activate?: () => void) {
    const history = log[item.id] ?? [];
    return (
      <div className="linked-case" key={item.id}>
        <button className="result" onClick={activate ?? (() => show(item))}>
          <span>
            {item.title}
            <small>
              {activate && item.id + " · "}
              {item.asset} · {item.age} ago
            </small>
          </span>
          <ChevronRight />
        </button>
        <SampleAssignment item={item} />
        <CaseActions
          inline
          key={history.length}
          incident={item}
          history={history}
          update={decide}
        />
      </div>
    );
  }
  function details(item: Incident | Asset) {
    if ("title" in item) {
      return (
        <>
          <div className="case-summary">
            <div className="signal-meta">
              <Badge label={item.level} />
              {item.source} · Last seen {item.age} ago
            </div>
            <h2>{item.title}</h2>
            <SampleAssignment item={item} />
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
          <CaseTimeline key={item.id} item={item} />
          {activeCase(log, item.id) && statusOf(log, item.id) !== "Blocked" && (
            <SampleResponse
              item={item}
              open={previewOpen}
              toggle={togglePreview}
              trigger={previewButton}
            />
          )}
          <CaseActions
            incident={item}
            key={item.id + (log[item.id]?.length ?? 0)}
            history={log[item.id] ?? []}
            update={decide}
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
        <EndpointReview key={"endpoint/" + item.name} asset={item} />
        <Inventory key={item.name} history={item.inventory} sample />
        <h3>Related incidents</h3>
        {related.length ? (
          related.map((item) => linkedCase(item))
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
          <WorkspaceSearch
            library={library}
            log={log}
            mine={mine}
            state={search}
            change={setSearch}
            open={(item, source) => {
              if ("target" in item) {
                rememberSearch(source);
                openTool(item);
                go("App health");
              } else show(item);
            }}
            renderCase={(item, activate) => linkedCase(item, activate)}
          />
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
      case "reviews":
        return (
          <AccessReviews
            sample={reviews}
            change={setReviews}
            emergency={
              <EmergencyPreview
                revoked={revokedPhone}
                revoke={revokePhone}
                unavailable={empty || disconnected}
                total={active.length}
                critical={
                  active.filter((item) => item.level === "Critical").length
                }
              />
            }
          />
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
              <dd>{delivery.summary}</dd>
              <dt>Response</dt>
              <dd>Monitor only</dd>
            </dl>
            {delivery.card}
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
            {location.hash === "#delivery" && <DeliveryExamples preview />}
            {delivery.card}
            {location.hash !== "#delivery" && <DeliveryExamples />}
            {incidents.slice(0, 2).map((item) => linkedCase(item))}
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
  function explorer(list: string) {
    return (
      <Explorer
        key={list}
        page={list}
        decide={decide}
        saved={saved}
        save={save}
        view={
          views[list] ?? {
            filter: "",
            q: "",
            index: 0,
            status: "Active",
          }
        }
        change={(view) => {
          setClosed(null);
          setViews((prev) => ({ ...prev, [list]: view }));
        }}
        data={data}
        log={log}
        select={show}
      />
    );
  }
  const pageTitle = (
    <div>
      <h1 ref={heading} tabIndex={-1}>
        {overview
          ? compact
            ? "Overview"
            : "Security overview"
          : page === "Event explorer" && compact
            ? "Events"
            : page}
      </h1>
      <div className="sub">
        <span>Sample data</span>
        <i />
        Monitor only
      </div>
    </div>
  );
  const controls = (
    <div className="controls">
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
                status: prev["Event explorer"]?.status ?? "Latest",
                index: 0,
              },
            }));
          }}
          aria-label="Event time range"
        >
          {modes.map((m, i) => (
            <option key={m} value={i}>
              {compact ? ["24h", "7d", "30d"][i] : m}
            </option>
          ))}
        </select>
        <ChevronDown size={14} />
      </label>

      {!appHealth && (
        <Tip label={charts ? "Hide charts" : "Show charts"}>
          <button
            className="chart-switch"
            aria-label={charts ? "Hide charts" : "Show charts"}
            aria-expanded={charts}
            onClick={() => {
              setCharts(!charts);
              positions.current = {};
            }}
            disabled={empty || disconnected}
          >
            {charts ? <PanelTopClose size={17} /> : <PanelTopOpen size={17} />}
            <span>{charts ? "Hide charts" : "Show charts"}</span>
          </button>
        </Tip>
      )}
    </div>
  );
  return (
    <SampleOwners.Provider
      value={{ mine, last: lastAssignment, toggle: toggleAssignment }}
    >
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
          {compact ? (
            <span className="small-brand">
              <img src="/mark.svg" alt="" width="21" />
              Wardstack
            </span>
          ) : (
            pageTitle
          )}
          <button
            className="search"
            aria-keyshortcuts="Control+k Meta+k"
            disabled={empty || disconnected}
            onClick={() => openSearch()}
          >
            <Search size={16} />
            <span>{searchReturn ? "Back to results" : "Search workspace"}</span>
            <kbd aria-hidden="true">
              {navigator.platform.includes("Mac") ? (
                <Command size={12} />
              ) : (
                "Ctrl"
              )}{" "}
              K
            </kbd>
          </button>
          {!empty && !disconnected && (
            <WorkspaceShortcuts
              items={library.items}
              log={log}
              mine={mine}
              open={(next, button) => {
                openSearch(next);
                trigger.current = button;
              }}
            />
          )}
          {!compact && controls}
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
          {compact && (
            <div className="titlebar">
              {pageTitle}
              {controls}
            </div>
          )}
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
          ) : appHealth ? null : (
            <div className="screen">
              <Metrics
                data={data}
                go={(name, value) => go(name, value ?? "")}
                active={active}
              />
              {charts && (
                <div className="charts">
                  <Activity
                    key={period}
                    data={data}
                    go={() => go("Event explorer", undefined, true)}
                  />
                  <Coverage open={(f) => go("Assets", f ?? "")} />
                </div>
              )}
              {explorer(page)}
            </div>
          )}
          {(healthVisited || appHealth) && (
            <KeepPage
              mode={
                appHealth && !loading && !empty && !disconnected
                  ? "visible"
                  : "hidden"
              }
            >
              <Suspense fallback={<Skeleton />}>
                <Health
                  period={period}
                  destinationRequest={destination}
                  completeRequest={openTool}
                />
              </Suspense>
            </KeepPage>
          )}
        </main>
      </div>
      {closed && !panel && (
        <div
          className="closure-notice"
          data-status={closed.state}
          onPointerEnter={() => pause(true)}
          onPointerLeave={() => pause(false)}
          onFocus={() => pause(true)}
          onBlur={() => pause(false)}
        >
          {closed.state === "Resolved" ? (
            <CircleCheck size={18} />
          ) : (
            <CircleX size={18} />
          )}
          <span>
            {closed.id} {closed.state.toLowerCase()}
          </span>
          <button
            onClick={() =>
              decide(closed.id, { state: "Open", reason: "Reopened" })
            }
          >
            Reopen
          </button>
          <button
            className="icon"
            aria-label="Close message"
            onClick={() => setClosed(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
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
          escape={previewOpen ? togglePreview : undefined}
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
                  setPreviewOpen(false);
                  setPanel(trail[trail.length - 1]);
                  setTrail(trail.slice(0, -1));
                }
              : undefined
          }
          close={close}
          variant={panel === "menu" ? "drawer" : "detail"}
        >
          {content()}
        </Modal>
      )}
    </SampleOwners.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <Tooltip.Provider delayDuration={250}>
    <App />
  </Tooltip.Provider>,
);
