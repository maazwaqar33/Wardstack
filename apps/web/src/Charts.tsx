import { useState } from "react";
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  CircleHelp,
  ShieldAlert,
  Server,
  TriangleAlert,
} from "lucide-react";
import { assets, coverage, format, type Bucket, type Incident } from "./data";
import { Tip } from "./Primitives";

export const counts = coverage.map(
  (s) => assets.filter((a) => a.state === s).length,
);
const compact = (n: number) =>
  n >= 1000000
    ? (n / 1000000).toFixed(2) + "M"
    : n >= 1000
      ? +(n / 1000).toFixed(1) + "k"
      : String(n);
function Spark({ values }: { values: number[] }) {
  const min = Math.min(...values),
    max = Math.max(...values);
  const points = values
    .map(
      (v, i) =>
        (i * 84) / (values.length - 1) +
        "," +
        (28 - ((v - min) / (max - min || 1)) * 24),
    )
    .join(" ");
  return (
    <svg aria-hidden="true" className="spark" viewBox="0 0 84 34">
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function Metrics({
  active,
  data,
  go,
}: {
  data: Bucket[];
  active: Incident[];
  go: (page: string, filter?: string) => void;
}) {
  const total = data.reduce((s, b) => s + b.events, 0);
  const affected = new Set(active.map((i) => i.asset)).size;
  const metrics = [
    {
      title: "Active incidents",
      icon: ShieldAlert,
      value: active.length,
      note: active.length
        ? "Across " + affected + (affected === 1 ? " asset" : " assets")
        : "Queue clear",
      color: "purple",
      page: "Incidents",
      values: [4, 6, 6, 5, 8, 7, 9, 8, 6, 6, 9, 12, 10, 11, 10, 12],
    },
    {
      title: "Critical incidents",
      icon: TriangleAlert,
      value: active.filter((i) => i.level === "Critical").length,
      note: active.some((i) => i.level === "Critical")
        ? "Needs attention"
        : "None active",
      color: "red",
      page: "Incidents",
      filter: "Critical",
      values: [0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2],
    },
    {
      title: "Total assets",
      icon: Server,
      value: assets.length,
      note: counts[2] + " unverified",
      color: "blue",
      page: "Assets",
      values: [
        100, 102, 105, 103, 110, 110, 112, 110, 115, 120, 118, 122, 123, 123,
        128, 128,
      ],
    },
    {
      title: "Events analyzed",
      icon: ChartNoAxesCombined,
      value: format(total),
      note: "Selected period",
      color: "teal",
      page: "Event explorer",
      values: data.slice(-20).map((b) => b.events),
    },
  ];
  return (
    <div className="panel metrics">
      {metrics.map(
        ({ title, icon: Icon, value, note, color, page, filter, values }) => (
          <button
            key={title}
            className={color}
            onClick={() => go(page, filter)}
          >
            <span className="metric-label">
              <Icon size={17} />
              {title}
            </span>
            <strong>{value}</strong>
            <span className="metric-note">{note}</span>
            <Spark values={values} />
          </button>
        ),
      )}
    </div>
  );
}

export function Activity({ data, go }: { data: Bucket[]; go: () => void }) {
  const [point, setPoint] = useState<number | null>(null);
  const max = Math.ceil(Math.max(...data.map((b) => b.events)) / 400) * 400;
  const x = (i: number) => (i * 720) / (data.length - 1);
  const y = (n: number) => 180 - (n * 180) / max;
  function line(key: "events" | "flagged") {
    return data
      .map((b, i) => {
        if (!i) return "M0 " + y(b[key]);
        const mid = (x(i) + x(i - 1)) / 2;
        return (
          "C" +
          mid +
          " " +
          y(data[i - 1][key]) +
          " " +
          mid +
          " " +
          y(b[key]) +
          " " +
          x(i) +
          " " +
          y(b[key])
        );
      })
      .join(" ");
  }
  const peak = data.reduce((a, b, i) => (b.events > data[a].events ? i : a), 0);
  const i = point ?? peak;
  const item = data[i];
  return (
    <section className="panel activity">
      <div className="panel-title">
        <h2>Event activity</h2>
        <Tip label="Event counts per time interval, in UTC. Flagged events are a subset.">
          <button className="info" aria-label="About event activity">
            <CircleHelp size={15} />
          </button>
        </Tip>
        <div className="legend">
          <span>All events</span>
          <span>Flagged</span>
        </div>
        <Tip label="Explore event counts">
          <button className="icon end" aria-label="Explore events" onClick={go}>
            <ArrowUpRight size={18} />
          </button>
        </Tip>
      </div>

      <div className="plot">
        {[0, 1, 2, 3, 4].map((n) => (
          <div key={n} style={{ top: n * 25 + "%" }} className="gridline">
            <span>{compact((max * (4 - n)) / 4)}</span>
          </div>
        ))}
        <svg
          viewBox="0 0 720 180"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            {["violet", "aqua"].map((c) => (
              <linearGradient key={c} id={c} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={"var(--" + c + ")"}
                  stopOpacity=".27"
                />
                <stop
                  offset="100%"
                  stopColor={"var(--" + c + ")"}
                  stopOpacity=".015"
                />
              </linearGradient>
            ))}
          </defs>
          {(["events", "flagged"] as const).map((key, n) => (
            <g key={key}>
              <path
                fill={n ? "url(#aqua)" : "url(#violet)"}
                d={line(key) + " L720 180H0 Z"}
              />
              <path
                vectorEffect="non-scaling-stroke"
                fill="none"
                stroke={n ? "var(--aqua)" : "var(--violet)"}
                strokeWidth="2.2"
                d={line(key)}
              />
            </g>
          ))}
        </svg>
        <div className="marker" style={{ left: x(i) / 7.2 + "%" }}>
          <b style={{ top: y(item.events) / 1.8 + "%" }} />
          <b style={{ top: y(item.flagged) / 1.8 + "%" }} />
        </div>
        <input
          aria-label="Inspect event interval"
          type="range"
          min={0}
          max={data.length - 1}
          value={i}
          aria-valuetext={
            item.time +
            " UTC, " +
            item.events +
            " events, " +
            item.flagged +
            " flagged"
          }
          onFocus={() => setPoint(i)}
          onChange={(e) => setPoint(+e.target.value)}
          onBlur={() => setPoint(null)}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setPoint(
              Math.max(
                0,
                Math.min(
                  data.length - 1,
                  Math.round(
                    ((e.clientX - box.left) / box.width) * (data.length - 1),
                  ),
                ),
              ),
            );
          }}
          onPointerLeave={(e) => {
            if (e.currentTarget !== document.activeElement) setPoint(null);
          }}
        />
        {point !== null && (
          <div
            className="bubble"
            style={{ left: "clamp(72px, " + x(i) / 7.2 + "%, 100% - 72px)" }}
          >
            {item.time} UTC
            <br />
            {format(item.events)} events
            <br />
            {format(item.flagged)} flagged
          </div>
        )}
        <div className="ticks">
          {[0, 1, 2, 3, 4, 5, 6].map((n) => {
            const t = data[Math.floor((data.length * n) / 6)]?.time;
            return (
              <span key={n}>
                {data.length === 72
                  ? (t?.slice(6) ?? "00:00")
                  : (t?.slice(0, 5) ?? "06-01")}
              </span>
            );
          })}
        </div>
      </div>
    </section>
  );
}
export function Coverage({ open }: { open: (filter?: string) => void }) {
  const reporting = Math.round((100 * counts[0]) / assets.length) + "%";
  let offset = 0;
  return (
    <section className="panel coverage">
      <div className="panel-title">
        <h2>Asset coverage</h2>
        <span className="coverage-rate">{reporting} reporting</span>
        <Tip label="Browse assets">
          <button
            className="icon end"
            aria-label="Browse assets"
            onClick={() => open()}
          >
            <ArrowUpRight size={18} />
          </button>
        </Tip>
      </div>
      <div className="breakdown">
        <button
          className="ring"
          aria-label={reporting + " Reporting, view assets"}
          onClick={() => open("Reporting")}
        >
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {counts.map((n, i) => {
              const len = (n / assets.length) * 100;
              const start = offset;
              offset += len;
              return (
                <circle
                  key={i}
                  cx="60"
                  cy="60"
                  r="52"
                  pathLength="100"
                  fill="none"
                  strokeWidth="11"
                  strokeDasharray={len - 0.72 + " 100"}
                  strokeDashoffset={-start}
                  className={"slice s" + i}
                />
              );
            })}
          </svg>
          <strong>{reporting}</strong>
          <span>Reporting</span>
        </button>
        <div className="coverage-bar" aria-hidden="true">
          {counts.map((n, i) => (
            <span key={i} className={"s" + i} style={{ flex: n }} />
          ))}
        </div>
        <div className="keys">
          {coverage.map((c, i) => (
            <button key={c} onClick={() => open(c)}>
              <i className={"s" + i} />
              {c}
              <b>{counts[i]}</b>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
