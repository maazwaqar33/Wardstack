import { useEffect, useRef, useState } from "react";
import {
  active,
  advance,
  begin,
  lifetime,
  protections,
  reviewers,
  type Action,
  type Guard,
  type Run,
} from "./approvalExercise";

export function Rehearsal({
  version,
  verify,
  rollback,
}: {
  version: string;
  verify: string;
  rollback: string;
}) {
  const [run, setRun] = useState<Run | null>(null);
  const [scenario, choose] = useState<Guard>("clear");
  const focus = useRef<HTMLDivElement>(null);
  const protection = scenario;
  const started = run?.started;
  const running = !!run && active(run);
  useEffect(() => {
    if (!running || started === undefined) return;
    function check() {
      const now = Date.now();
      setRun((r) =>
        r ? advance(r, { kind: "tick" }, now, version, protection) : r,
      );
    }
    check();
    const timer = window.setTimeout(
      check,
      Math.max(0, started + lifetime - Date.now()) + 5,
    );
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [running, started, version, protection]);

  function act(action: Action) {
    const now = Date.now();
    setRun((prev) =>
      prev ? advance(prev, action, now, version, protection) : prev,
    );
    requestAnimationFrame(() => focus.current?.focus());
  }
  function reset() {
    choose("clear");
    setRun(begin(version, Date.now()));
    requestAnimationFrame(() => focus.current?.focus());
  }
  if (!run)
    return (
      <button type="button" className="rehearse-toggle" onClick={reset}>
        Rehearse approvals
      </button>
    );
  const stage = run.stage;
  return (
    <div className="rehearsal" aria-label="Approval exercise" role="group">
      <b>Practice only · Fictional reviewers</b>
      <div className="rehearse-note">
        No permission, request or account change will be created.
      </div>
      <div role="status" tabIndex={-1} ref={focus}>
        {stage === "review" && (
          <div>{run.approvals.length} of 2 reviews · Five-minute limit</div>
        )}
        {stage === "ready" && (
          <div>Two reviewers recorded. Try an outcome.</div>
        )}
        {stage === "verify" && <div>{verify}</div>}
        {stage === "rollback" && <div>{rollback}</div>}
        {run.notes.length > 0 && (
          <ol>
            {run.notes.map((note, i) => (
              <li key={i}>{note}</li>
            ))}
          </ol>
        )}
        {protection !== "clear" && <strong>{protections[protection]}</strong>}
      </div>
      <div className="rehearse-buttons">
        {stage === "review" &&
          reviewers.map((who) => (
            <button
              type="button"
              key={who}
              disabled={run.approvals.includes(who)}
              onClick={() => act({ kind: "approve", who })}
            >
              Review as {who}
            </button>
          ))}
        {stage === "ready" && (
          <button type="button" onClick={() => act({ kind: "simulate" })}>
            Simulate outcome
          </button>
        )}
        {stage === "verify" && (
          <>
            <button type="button" onClick={() => act({ kind: "pass" })}>
              Check passed
            </button>
            <button type="button" onClick={() => act({ kind: "fail" })}>
              Check failed
            </button>
          </>
        )}
        {stage === "rollback" && (
          <button type="button" onClick={() => act({ kind: "restore" })}>
            Verify simulated rollback
          </button>
        )}
        {!running && stage !== "rollback" && (
          <button type="button" onClick={reset}>
            Start again
          </button>
        )}
      </div>
      {running && (
        <details>
          <summary>Test safety checks</summary>
          <div className="rehearse-buttons">
            <button type="button" onClick={() => act({ kind: "advance" })}>
              Advance five minutes
            </button>
            <button type="button" onClick={() => act({ kind: "change" })}>
              Change evidence
            </button>
            {(
              ["last-admin", "dependency", "emergency", "unknown"] as const
            ).map((key) => (
              <button
                type="button"
                key={key}
                onClick={() => {
                  choose(key);
                  const now = Date.now();
                  setRun((prev) =>
                    prev
                      ? advance(prev, { kind: "tick" }, now, version, key)
                      : prev,
                  );
                  requestAnimationFrame(() => focus.current?.focus());
                }}
              >
                {
                  {
                    "last-admin": "Last administrator",
                    dependency: "Service dependency",
                    emergency: "Emergency access",
                    unknown: "Incomplete evidence",
                  }[key]
                }
              </button>
            ))}
          </div>
        </details>
      )}
      {running && (
        <button
          type="button"
          className="rehearse-toggle"
          onClick={() => act({ kind: "cancel" })}
        >
          Cancel exercise
        </button>
      )}
    </div>
  );
}
