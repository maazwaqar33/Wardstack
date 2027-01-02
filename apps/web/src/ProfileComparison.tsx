import { useMemo, useState, useRef } from "react";
import {
  compareProfiles,
  matchesProfile,
} from "../../../packages/observability/profileComparison";
import { Modal } from "./Primitives";
import { ProfileView } from "./ProfileView";
import {
  samplingCoverage,
  type ProfileWindow,
} from "../../../packages/observability/profileCoverage";
import type { diagnostics } from "../../../packages/observability/diagnostics";
import "./profileComparison.css";

type Data = ReturnType<typeof diagnostics>;
type Profile = Data["profiles"][number];
const group = (p: Profile) => [p.runtime, p.operation, p.mode].join("/");
function number(value: number, unit: string, signed = false) {
  if (value === 0) return "0 " + unit;
  return (
    (value < 0 ? "−" : signed ? "+" : "") +
    (Math.abs(value) < 0.01 ? "<0.01" : Math.abs(value).toFixed(2)) +
    " " +
    unit
  );
}
type Reading = ReturnType<typeof compareProfiles>["rows"][number]["before"];
function value(reading: Reading) {
  if (!reading) return "—";
  return reading.perTraceUs === null
    ? number(reading.share, "%")
    : number(reading.perTraceUs / 1000, "ms");
}

type Selection = {
  report: Data;
  group: string;
  label: string;
  release: string;
};
function Contributors({
  selection,
  scope,
  close,
}: {
  selection: Selection;
  scope: Profile;
  close: () => void;
}) {
  const [index, pick] = useState(0);
  const options = useMemo(() => {
    const list: { profile: Profile; frame: number; selfUs: number }[] = [];
    for (const profile of selection.report.profiles) {
      if (
        profile.release !== selection.release ||
        !matchesProfile(profile, scope)
      )
        continue;
      let frame = -1,
        selfUs = 0;
      for (const [i, f] of profile.frames.entries()) {
        if (f.label !== selection.label || f.ambiguous || !f.selfUs) continue;
        selfUs += f.selfUs;
        if (frame < 0 || f.selfUs > profile.frames[frame].selfUs) frame = i;
      }
      if (frame >= 0) list.push({ profile, frame, selfUs });
    }
    return list.sort((a, b) => b.selfUs - a.selfUs);
  }, [scope, selection]);
  const active = options[index];
  if (!active) return null;
  const { profile, frame, selfUs } = active;
  const trace = selection.report.timelines.find(
    (t) => t.trace === profile.trace,
  );
  return (
    <Modal
      title={selection.label + " · v" + selection.release}
      close={close}
      variant="profile-inspect"
    >
      <div className="app-health">
        {options.length > 1 && (
          <label className="ah-tools">
            Contributing trace
            <select
              value={index}
              onChange={(e) => pick(Number(e.target.value))}
            >
              {options.map((option, i) => (
                <option key={i} value={i}>
                  {i + 1} of {options.length} ·{" "}
                  {number(option.selfUs / 1000, "ms")} self
                </option>
              ))}
            </select>
          </label>
        )}
        <p role="status">
          {number(selfUs / 1000, "ms")} across all calls in this{" "}
          {profile.mode === "transaction" ? "trace" : "profile"}. The largest
          contributing frame opens first.
        </p>
        <ProfileView key={index} profile={profile} initialFrame={frame} />
        {profile.trace && (
          <section>
            <h3>Trace timing</h3>
            {trace ? (
              <>
                <p>
                  {trace.end - trace.start} ms observed · {trace.entries.length}{" "}
                  spans
                </p>
                {trace.entries.slice(0, 25).map((item, i) => (
                  <div className="profile-span" key={i}>
                    <span>+{item.offsetMs} ms</span>
                    <b>
                      {item.runtime} · {item.category}
                    </b>
                    <span>{item.ms} ms</span>
                  </div>
                ))}
                {trace.entries.length > 25 && (
                  <p>Showing the first 25 spans.</p>
                )}
              </>
            ) : (
              <p>No spans supplied for this profile.</p>
            )}
          </section>
        )}
      </div>
    </Modal>
  );
}
export function ProfileComparison({
  windows,
  data,
  names,
  baseline,
  candidate,
}: {
  data: Data;
  windows: ProfileWindow[];
  names: Record<number, string>;
  baseline: string;
  candidate: string;
}) {
  const [key, select] = useState("");
  const [visit, setVisit] = useState<Selection | null>(null);
  const origin = useRef<HTMLButtonElement>(null);
  const [minimum, setMinimum] = useState(100);
  const groups = useMemo(
    () => new Map(data.profiles.map((p) => [group(p), p])),
    [data],
  );
  const selected = groups.get(key) ?? groups.values().next().value;
  const result = useMemo(
    () =>
      selected &&
      compareProfiles(data, {
        runtime: selected.runtime,
        operation: selected.operation,
        mode: selected.mode,
        baseline,
        candidate,
        minimumSamples: minimum,
      }),
    [data, selected, baseline, candidate, minimum],
  );
  if (!selected || !result) return <p>No profiles in this window.</p>;
  const transaction = selected.mode === "transaction";
  const title = (p: Profile) =>
    (names[p.operation] ?? "Operation " + p.operation) +
    " · " +
    p.runtime +
    " · " +
    p.mode;
  const first = result.rows.find((r) => r.deltaShare !== null);
  function cell(reading: Reading, label: string, release: string) {
    if (!reading?.selfUs) return value(reading);
    return (
      <button
        type="button"
        aria-label={
          "Inspect " + label + " in v" + release + ", " + value(reading)
        }
        onClick={(event) => {
          origin.current = event.currentTarget;
          setVisit({ report: data, group: group(selected!), label, release });
        }}
      >
        {value(reading)}
      </button>
    );
  }
  const change = (r: (typeof result.rows)[number]) =>
    r.deltaUs !== null
      ? number(r.deltaUs / 1000, "ms", true)
      : r.deltaShare !== null
        ? number(r.deltaShare, "pp", true)
        : "—";
  return (
    <details className="profile-comparison">
      <summary>
        CPU self time
        {first
          ? " · " +
            first.label +
            " " +
            change(first) +
            (transaction ? " per trace" : "")
          : " · Comparison unavailable"}
      </summary>
      <div className="ah-tools">
        {groups.size > 1 ? (
          <label>
            Operation
            <select
              value={group(selected)}
              onChange={(e) => select(e.target.value)}
            >
              {Array.from(groups, ([id, p]) => (
                <option value={id} key={id}>
                  {title(p)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <strong>{title(selected)}</strong>
        )}
        <label>
          Minimum samples
          <select
            value={minimum}
            onChange={(e) => setMinimum(Number(e.target.value))}
          >
            {[1, 100, 500, 1000].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="profile-counts">
        {[result.baseline, result.candidate].map((s) => {
          const coverage = samplingCoverage(
            data,
            selected,
            s.release,
            s.samples,
            windows,
          );
          return (
            <article key={s.release}>
              <b>v{s.release}</b> · {s.samples} samples
              <small>
                {transaction && s.count + " traces · "}
                {number(s.totalUs / 1000, "ms")} sampled
              </small>
              {!!s.intervalsUs.length && (
                <small>Interval {s.intervalsUs.join(", ")} µs</small>
              )}
              {!!s.unmappedUs && (
                <small>
                  {number(s.unmappedUs / 1000, "ms")} with missing or ambiguous
                  labels
                </small>
              )}
              {!transaction &&
                (coverage ? (
                  <div className="profile-coverage">
                    <b>{number(coverage.coverage * 100, "%")} published</b>
                    <meter
                      aria-label={"Published samples in v" + s.release}
                      min={0}
                      max={coverage.attempts}
                      value={coverage.published}
                    />
                    <small>
                      {coverage.published} of {coverage.attempts} attempts ·{" "}
                      {coverage.omitted} omitted · {coverage.rejected} rejected
                      · {coverage.discarded} discarded
                    </small>
                    <small>
                      {number(coverage.sampleTimeMs, "ms")} helper time ·
                      Simulated
                    </small>
                  </div>
                ) : (
                  <small>Sampling coverage unavailable</small>
                ))}
            </article>
          );
        })}
      </div>
      <p role="status">
        {result.reason === "missing_release"
          ? "One release has no profiles for this operation."
          : result.reason
            ? "Both releases need at least " + minimum + " samples."
            : !first
              ? "No shared function labels."
              : transaction
                ? "Average self time per sampled trace, excluding child calls."
                : "Share of sampled self time. Changes are in percentage points."}
      </p>
      <table>
        <thead>
          <tr>
            <th>Function</th>
            <th>v{baseline}</th>
            <th>v{candidate}</th>
            <th>Change</th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{cell(r.before, r.label, baseline)}</td>
              <td>{cell(r.after, r.label, candidate)}</td>
              <td>{change(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {visit && visit.report === data && visit.group === group(selected) && (
        <Contributors
          selection={visit}
          scope={selected}
          close={() => {
            setVisit(null);
            requestAnimationFrame(() => origin.current?.focus());
          }}
        />
      )}
      <small>
        Full reporting period · A dash means the comparison lacks evidence.
        Sampled time may differ from elapsed time.
      </small>
    </details>
  );
}
