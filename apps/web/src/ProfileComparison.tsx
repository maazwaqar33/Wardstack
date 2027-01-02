import { useMemo, useState } from "react";
import { compareProfiles } from "../../../packages/observability/profileComparison";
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
export function ProfileComparison({
  data,
  names,
  baseline,
  candidate,
}: {
  data: Data;
  names: Record<number, string>;
  baseline: string;
  candidate: string;
}) {
  const [key, select] = useState("");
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
        {[result.baseline, result.candidate].map((s) => (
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
          </article>
        ))}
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
              <td>{value(r.before)}</td>
              <td>{value(r.after)}</td>
              <td>{change(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        Full reporting period · A dash means the comparison lacks evidence.
        Sampled time may differ from elapsed time.
      </small>
    </details>
  );
}
