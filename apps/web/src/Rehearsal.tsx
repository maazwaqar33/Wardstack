import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Playbook } from "./responsePlaybooks";
import {
  active,
  advance,
  begin,
  lifetime,
  protections,
  reviewers,
  type Action,
  type Guard,
  type Observation,
  type Run,
} from "./approvalExercise";

const checkLimit = 10_000;

function Readings({
  phase,
  playbook,
  checking,
  act,
}: {
  phase: "verify" | "rollback";
  playbook: Playbook;
  checking: boolean;
  act: (action: Action) => void;
}) {
  const [values, setValues] = useState<[Observation, Observation]>([
    "unknown",
    "unknown",
  ]);
  const recovery = phase === "rollback";
  const rows = recovery ? playbook.recoveryChecks : playbook.verifyChecks;
  const incomplete = values.includes("unknown");
  const issues = rows.filter((_, i) => values[i] === "unexpected");
  const ready = !incomplete && !issues.length;
  return (
    <fieldset className="exercise-readings" disabled={checking}>
      <legend>Sample observations · {recovery ? "Recovery" : "Outcome"}</legend>
      {rows.map(([label, before, expected, unexpected], i) => (
        <label key={label}>
          {label} · Before <b>{before}</b>
          <select
            value={values[i]}
            aria-label={label + " after simulation"}
            onChange={(event) => {
              const value = event.currentTarget.value as Observation;
              setValues((prev) =>
                i === 0 ? [value, prev[1]] : [prev[0], value],
              );
            }}
          >
            <option value="unknown">No reading</option>
            <option value="expected">{expected}</option>
            <option value="unexpected">{unexpected}</option>
          </select>
        </label>
      ))}
      <div role="status">
        {issues.length > 0 && (
          <div>
            Check {issues.map((row) => row[0].toLowerCase()).join(" and ")}.
          </div>
        )}
        {incomplete
          ? "Missing readings prevent confirmation."
          : ready
            ? "Both sample conditions met."
            : "The sample differs from the expected state."}
      </div>
      <button
        type="button"
        disabled={recovery && !ready}
        onClick={() => act({ kind: "observations", phase, readings: values })}
      >
        {recovery
          ? "Verify simulated rollback"
          : ready
            ? "Confirm sample result"
            : "Rehearse rollback"}
      </button>
    </fieldset>
  );
}

export type OwnerRecheck = {
  check: (
    signal: AbortSignal,
  ) => Promise<"current" | "changed" | "unavailable" | "expired">;
  reload: () => void;
};

export function Rehearsal({
  playbook,
  owner,
  version,
  verify,
  rollback,
}: {
  playbook: Playbook;
  owner?: OwnerRecheck;
  version: string;
  verify: string;
  rollback: string;
}) {
  const [run, setRun] = useState<Run | null>(null);
  const [scenario, choose] = useState<Guard>("clear");
  const focus = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const protection = scenario;
  // Invalidate the outstanding read synchronously when leaving this view.
  useLayoutEffect(() => () => pending.current?.abort(), []);
  function stopRead() {
    pending.current?.abort();
    pending.current = null;
    setChecking(false);
  }
  const started = run?.started;
  const running = !!run && active(run);
  useEffect(() => {
    if (!running || started === undefined) {
      stopRead();
      return;
    }
    function check() {
      const now = Date.now();
      setRun((r) =>
        r ? advance(r, { kind: "tick" }, now, version, protection) : r,
      );
    }
    check();
    const timer = window.setTimeout(
      () => {
        const now = Date.now();
        setRun((r) =>
          r && r.started === started
            ? advance(r, { kind: "advance" }, now, version, protection)
            : r,
        );
      },
      Math.max(0, started + lifetime - Date.now()),
    );
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [running, started, version, protection]);

  function apply(action: Action, guard = protection) {
    const now = Date.now();
    setRun((prev) =>
      prev ? advance(prev, action, now, version, guard) : prev,
    );
    requestAnimationFrame(() => focus.current?.focus());
  }
  async function act(action: Action) {
    if (!run) return;
    if (action.kind === "cancel") stopRead();
    if (pending.current) return;
    if (
      !owner ||
      (action.kind === "observations" && action.phase === "rollback") ||
      !["prerequisite", "approve", "simulate", "observations"].includes(
        action.kind,
      )
    ) {
      apply(action);
      return;
    }

    // Check the original deadline on both sides of the read. A response
    // arriving after expiry can never extend the exercise or accept a vote.
    const before = advance(
      run,
      { kind: "tick" },
      Date.now(),
      version,
      protection,
    );
    setRun(before);
    if (!active(before)) {
      requestAnimationFrame(() => focus.current?.focus());
      return;
    }
    const request = new AbortController();
    pending.current = request;
    setChecking(true);
    const deadline = performance.now() + checkLimit;
    const timeout = window.setTimeout(() => {
      if (pending.current !== request || request.signal.aborted) return;
      stopRead();
      apply({ kind: "invalid", reason: "timeout" });
    }, checkLimit);
    request.signal.addEventListener(
      "abort",
      () => window.clearTimeout(timeout),
      { once: true },
    );
    try {
      const result = await owner.check(request.signal);
      if (request.signal.aborted || pending.current !== request) return;
      // A background tab can defer the timeout callback past the reply.
      if (performance.now() >= deadline)
        apply({ kind: "invalid", reason: "timeout" });
      else
        apply(
          result === "current" ? action : { kind: "invalid", reason: result },
        );
    } catch {
      if (!request.signal.aborted && pending.current === request)
        apply({ kind: "invalid", reason: "failed" });
    } finally {
      window.clearTimeout(timeout);
      if (pending.current === request && !request.signal.aborted) {
        pending.current = null;
        setChecking(false);
      }
    }
  }

  function reset() {
    stopRead();
    choose("clear");
    setRun(begin(version, Date.now()));
    requestAnimationFrame(() => focus.current?.focus());
  }
  if (!run)
    return (
      <button type="button" className="rehearse-toggle" onClick={reset}>
        Rehearse approvals · {playbook.title} v{playbook.revision}
      </button>
    );
  const stage = run.stage;
  return (
    <div className="rehearsal" aria-label="Approval exercise" role="group">
      <b>
        {playbook.title} v{playbook.revision} · Fictional reviewers
      </b>
      <div className="rehearse-note">
        {owner
          ? "Each review and simulated result rechecks the case. No changes are applied."
          : "This sample stays in your browser. No changes are applied."}
      </div>
      <div role="status" tabIndex={-1} ref={focus}>
        {checking && <strong>Checking the latest evidence…</strong>}
        {running && (
          <div>
            Five-minute limit · Ends at{" "}
            {new Date(run.started + lifetime).toLocaleTimeString()}
          </div>
        )}
        {stage === "prerequisite" && (
          <div>
            <b>Before review</b>
            <div>{playbook.prerequisite}</div>
          </div>
        )}
        {run.prerequisiteFailed && <strong>{playbook.conflict}</strong>}
        {stage === "review" && <div>{run.approvals.length} of 2 reviews</div>}
        {(stage === "review" || stage === "ready") && (
          <div>{playbook.limit}</div>
        )}
        {stage === "ready" && (
          <div>Two reviewers recorded. Try an outcome.</div>
        )}
        {stage === "verify" && <div>{verify}</div>}
        {stage === "rollback" && (
          <div>
            {rollback} {playbook.recovery}
          </div>
        )}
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
        {stage === "prerequisite" && (
          <>
            <button
              type="button"
              disabled={checking}
              onClick={() => act({ kind: "prerequisite", met: true })}
            >
              Assume met
            </button>
            <button
              type="button"
              disabled={checking}
              onClick={() => act({ kind: "prerequisite", met: false })}
            >
              Simulate conflict
            </button>
          </>
        )}
        {stage === "review" &&
          reviewers.map((who) => (
            <button
              type="button"
              key={who}
              disabled={checking || run.approvals.includes(who)}
              onClick={() => act({ kind: "approve", who })}
            >
              Review as {who}
            </button>
          ))}
        {stage === "ready" && (
          <button
            type="button"
            disabled={checking}
            onClick={() => act({ kind: "simulate" })}
          >
            Simulate outcome
          </button>
        )}
        {(stage === "verify" || stage === "rollback") && (
          <Readings
            key={stage}
            phase={stage}
            playbook={playbook}
            checking={checking}
            act={act}
          />
        )}
        {!running && stage !== "rollback" && (
          <button
            type="button"
            onClick={run.stale && owner ? owner.reload : reset}
          >
            {run.stale && owner ? "Reload case" : "Start again"}
          </button>
        )}
      </div>
      {running && !checking && (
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
                  apply({ kind: "tick" }, key);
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
