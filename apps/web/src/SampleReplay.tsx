import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  replayIndex,
  type ReplayStep,
} from "../../../packages/observability/diagnostics";
// Sample-only action history. The preview never records its own visitors.
export function SampleReplay({
  duration,
  delayMs,
  target,
  links,
}: {
  duration: number;
  delayMs: number;
  target: React.Ref<HTMLDetailsElement>;
  links: Partial<
    Record<ReplayStep["action"], { label: string; open: () => void }>
  >;
}) {
  const actions: ReplayStep[] = [
    { action: "view", code: 1, offsetMs: 0 },
    { action: "select", code: 2, offsetMs: 1120 },
    { action: "submit", code: 3, offsetMs: 2400 },
    {
      action: "request",
      code: 1,
      offsetMs: 2400 + delayMs + duration,
      durationMs: duration,
    },
    { action: "warning", code: 17, offsetMs: 2432 + delayMs + duration },
    { action: "fault", code: 11, offsetMs: 2444 + delayMs + duration },
  ];
  const labels = {
    view: "Checkout opened",
    select: "Shipping selected",
    submit: "Order submitted",
    request: "Checkout request",
    warning: "Warning",
    fault: "TypeError",
  };
  const end = actions.length - 1;
  const [index, seek] = useState(end);
  const [playing, play] = useState(false);
  const [speed, setSpeed] = useState(1);
  function pauseAt(position: number) {
    play(false);
    seek(position);
  }
  function togglePlayback() {
    if (index === end) seek(0);
    play(!playing);
  }
  function relative(position: number) {
    const diff = actions[end].offsetMs - actions[position].offsetMs;
    return diff ? diff + " ms before" : "at error";
  }
  const current = actions[index];
  const link = links[current.action];
  const next = actions[index + 1];
  const delay = next
    ? Math.max(500, next.offsetMs - current.offsetMs) / speed
    : 0;
  useEffect(() => {
    function pause() {
      if (document.hidden) play(false);
    }
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, []);
  useEffect(() => {
    if (!playing || !delay) return;
    if (document.hidden) {
      play(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (index + 1 === end) play(false);
      seek(index + 1);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [index, delay, playing, end]);
  return (
    <details
      ref={target}
      className="ah-profiler"
      onToggle={(e) => {
        if (e.target === e.currentTarget && !e.currentTarget.open) play(false);
      }}
    >
      <summary>Session replay · {actions.length} sample actions</summary>
      <div className="ah-replay">
        <div aria-live="polite">
          <b>{labels[current.action]}</b> · +{current.offsetMs} ms ·{" "}
          {relative(index)}
          {current.action === "request" && " · " + current.durationMs + " ms"}
          {current.action === "warning" && " · Code " + current.code}
        </div>
        <input
          aria-label="Replay position"
          type="range"
          min={0}
          max={end}
          value={index}
          aria-valuetext={labels[current.action] + " · " + relative(index)}
          aria-keyshortcuts="Space"
          onKeyDown={(event) => {
            if (
              event.key === " " &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.altKey
            ) {
              event.preventDefault();
              if (!event.repeat) togglePlayback();
            }
          }}
          onChange={(e) => {
            play(false);
            seek(Number(e.target.value));
          }}
        />
        <div className="replay-actions" role="group" aria-label="Playback">
          <button
            type="button"
            aria-label="Previous action"
            disabled={index === 0}
            onClick={() => pauseAt(index - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button type="button" onClick={togglePlayback}>
            {playing ? "Pause" : index === end ? "Play from start" : "Play"}
          </button>
          <button
            type="button"
            aria-label="Next action"
            disabled={index === end}
            onClick={() => pauseAt(index + 1)}
          >
            <ChevronRight size={16} />
          </button>
          <label>
            Speed{" "}
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {[0.5, 1, 1.5, 2].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
        </div>
        <div
          role="group"
          aria-label="Jump to action"
          className="replay-actions"
        >
          {(["request", "warning", "fault"] as const).map((action) => {
            const position = replayIndex(actions, action);
            return position < 0 ? null : (
              <button
                key={action}
                type="button"
                onClick={() => pauseAt(position)}
                aria-pressed={index === position}
              >
                {action === "fault"
                  ? "Error"
                  : action === "warning"
                    ? "Warning"
                    : "Request"}{" "}
                · {relative(position)}
              </button>
            );
          })}
        </div>
        {link && !playing && (
          <button type="button" onClick={link.open}>
            {link.label}
          </button>
        )}
        <small>
          Sample {index + 1} of {actions.length} · No visitor recording. Short
          gaps slowed for readability.
        </small>
      </div>
    </details>
  );
}
