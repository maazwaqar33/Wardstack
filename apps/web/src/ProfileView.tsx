import { useState } from "react";
import type { diagnostics } from "../../../packages/observability/diagnostics";
type Diagnostics = ReturnType<typeof diagnostics>;
export function ProfileView({
  profile,
  target,
  initialFrame,
}: {
  profile: Diagnostics["profiles"][number];
  initialFrame?: number;
  target?: React.Ref<HTMLDetailsElement>;
}) {
  const { frames, samples, totalUs, intervalsUs, runtime, release } = profile;
  const [selected, pick] = useState(initialFrame ?? 0);
  const frame = frames[selected] ?? frames[0];
  const percent = (us: number) => ((100 * us) / totalUs).toFixed(1) + "%";
  const name = (entry: typeof frame) => entry.label ?? "Symbol " + entry.symbol;
  const depth = Math.max(...frames.map((f) => f.depth)) + 1;
  return (
    <details
      className="ah-profiler"
      ref={target}
      open={initialFrame !== undefined ? true : undefined}
    >
      <summary>
        CPU profile · {runtime} · {samples} samples
        {profile.request
          ? " · " + profile.request.ms + " ms request"
          : profile.mode === "continuous"
            ? " · Continuous"
            : " · Trace only"}
      </summary>
      <p>
        v{release} · {intervalsUs.join(", ")} µs sampling interval · Estimated
        weight {(totalUs / 1000).toFixed(1)} ms
      </p>
      <div
        aria-label="Flame graph, wider frames indicate greater sample weight"
        role="group"
        className="ah-flame"
        style={{ height: depth * 34 }}
      >
        {frames.map((entry, i) => (
          <button
            type="button"
            key={i}
            title={name(entry) + " · " + percent(entry.inclusiveUs)}
            aria-pressed={i === selected}
            aria-label={name(entry) + " · " + percent(entry.inclusiveUs)}
            onClick={() => pick(i)}
            style={{
              bottom: entry.depth * 34,
              left: (100 * entry.offsetUs) / totalUs + "%",
              width: (100 * entry.inclusiveUs) / totalUs + "%",
            }}
          >
            {name(entry)}
          </button>
        ))}
      </div>
      <div role="status">
        <b>{name(frame)}</b> · {percent(frame.inclusiveUs)} inclusive ·{" "}
        {percent(frame.selfUs)} self · {(frame.selfUs / 1000).toFixed(2)} ms
      </div>
      <details>
        <summary>Call tree</summary>
        {frames.map((entry, i) => (
          <button
            type="button"
            className="ah-call"
            key={i}
            aria-pressed={i === selected}
            onClick={() => pick(i)}
          >
            <code
              style={{ paddingInlineStart: Math.min(60, entry.depth * 10) }}
            >
              {name(entry)}
            </code>
            <span>{(entry.inclusiveUs / 1000).toFixed(1)} ms</span>
          </button>
        ))}
      </details>
    </details>
  );
}
