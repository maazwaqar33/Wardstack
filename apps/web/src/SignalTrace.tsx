import { useRef, useState } from "react";
import type { diagnostics } from "../../../packages/observability/diagnostics";
import type { Event } from "../../../packages/observability";
import { Modal } from "./Primitives";
import { ProfileView } from "./ProfileView";
import "./signalTrace.css";

type Report = ReturnType<typeof diagnostics>;
type Target = Pick<
  Event,
  "at" | "operation" | "runtime" | "release" | "trace"
> & { ms?: number; span?: string; category?: string };
type Link = {
  title: string;
  label: string;
  targets: readonly Target[];
  report: Report;
};

export function SignalTrace({ title, label, targets, report }: Link) {
  const [index, select] = useState<number | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!targets.length) return null;
  const target = index === null ? null : targets[index];
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="ah-gap trace-open"
        aria-label={label + " · " + title}
        onClick={() => select(0)}
      >
        {label}
      </button>
      {target && (
        <Modal
          title={title}
          variant="profile-inspect"
          close={() => {
            select(null);
            requestAnimationFrame(() => trigger.current?.focus());
          }}
        >
          <div className="app-health signal-trace">
            {targets.length > 1 && (
              <label className="ah-tools">
                Observation
                <select
                  value={index ?? 0}
                  onChange={(e) => select(Number(e.target.value))}
                >
                  {targets.map((row, i) => (
                    <option key={i} value={i}>
                      {i + 1} of {targets.length} · v{row.release} ·{" "}
                      {row.ms !== undefined ? row.ms + " ms · " : ""}
                      {new Date(row.at).toLocaleString()}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Timing key={index} target={target} report={report} />
          </div>
        </Modal>
      )}
    </>
  );
}

function Timing({ target, report }: { target: Target; report: Report }) {
  const timeline = target.trace
    ? report.timelines.find((t) => t.trace === target.trace)
    : null;
  const spans =
    timeline?.entries.filter((s) => s.release === target.release) ?? [];
  const start = Math.min(...spans.map((s) => s.at - s.ms));
  const end = Math.max(...spans.map((s) => s.at));
  const profile = target.trace
    ? report.profiles.find(
        (p) =>
          p.mode === "transaction" &&
          p.trace === target.trace &&
          p.release === target.release &&
          p.operation === target.operation &&
          p.runtime === target.runtime,
      )
    : null;
  const [limit, show] = useState(25);
  const logs = target.trace
    ? report.logs.filter(
        (row) => row.trace === target.trace && row.release === target.release,
      )
    : [];
  const matches = (s: (typeof spans)[number]) =>
    target.category !== undefined &&
    target.at === s.at &&
    target.ms === s.ms &&
    target.category === s.category &&
    target.operation === s.operation &&
    target.runtime === s.runtime &&
    target.span === s.span;
  const matched = spans.filter(matches);
  const selected = matched.length === 1 ? matched[0] : null;
  const visible = spans.slice(0, limit);
  return (
    <>
      <p role="status">
        {target.runtime} · v{target.release} ·{" "}
        {new Date(target.at).toLocaleString()} ·{" "}
        {spans.length
          ? spans.length + " spans · " + (end - start) + " ms observed"
          : "No linked timing in this release and period."}
      </p>
      {selected && !visible.includes(selected) && (
        <p>
          Selected span · +{selected.at - selected.ms - start} ms ·{" "}
          {selected.ms} ms
        </p>
      )}
      {matched.length > 1 && (
        <p>
          Several spans match this observation. No individual span selected.
        </p>
      )}
      {visible.map((s, i) => (
        <div key={i} className="trace-duration" data-selected={s === selected}>
          <span>+{s.at - s.ms - start} ms</span>
          <b>
            {s === selected ? "Selected · " : ""}
            {s.runtime} · {s.category} · Op {s.operation}
          </b>
          <span>{s.ms} ms</span>
          <div aria-hidden="true">
            <i
              style={{
                marginLeft:
                  (100 * (s.at - s.ms - start)) / Math.max(1, end - start) +
                  "%",
                width: (100 * s.ms) / Math.max(1, end - start) + "%",
              }}
            />
          </div>
        </div>
      ))}
      {spans.length > limit && (
        <button
          className="ah-setup"
          type="button"
          onClick={() => show(limit + 25)}
        >
          Show more spans · {spans.length - limit} left
        </button>
      )}
      {!!logs.length && (
        <details className="ah-review">
          <summary>Coded logs · {logs.length}</summary>
          {logs.slice(0, 50).map((row, i) => (
            <p key={i}>
              {row.at - target.at > 0 ? "+" : ""}
              {row.at - target.at} ms · {row.level} ·{" "}
              {row.label ?? "Code " + row.code} · {row.runtime}
            </p>
          ))}
          <small>
            Offsets from the selected observation.
            {logs.length > 50 ? " Showing the first 50 logs." : ""}
          </small>
        </details>
      )}
      {profile && (
        <details className="ah-review">
          <summary>CPU profile</summary>
          <ProfileView profile={profile} />
        </details>
      )}
    </>
  );
}
