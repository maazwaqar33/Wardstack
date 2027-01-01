import { useEffect, useRef, useState } from "react";
import { Smartphone, ShieldCheck } from "lucide-react";
import "./emergency.css";

const lifetime = 60000;
type Condition = "registered" | "unregistered" | "offline" | "expired";
const limits: Record<Condition, string> = {
  registered: "Registered duty phone · Private connection · Verified reviewer",
  unregistered: "This phone has no approved enrollment.",
  offline:
    "The private connection is unavailable. Offline viewing is disabled.",
  expired: "The reviewer needs a fresh verification.",
};
export function EmergencyPreview({
  revoked,
  revoke,
  unavailable,
  critical,
  total,
}: {
  revoked: boolean;
  revoke: (value: boolean) => void;
  unavailable: boolean;
  critical: number;
  total: number;
}) {
  const [condition, choose] = useState<Condition>("registered");
  const [started, setStart] = useState<{
    wall: number;
    elapsed: number;
  } | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [message, tell] = useState("");
  const result = useRef<HTMLDivElement>(null);
  const eligible = !revoked && !unavailable && condition === "registered";
  const open = eligible && !!started;
  function stop(reason: string) {
    setStart(null);
    tell(reason);
  }
  function announce() {
    requestAnimationFrame(() => result.current?.focus({ preventScroll: true }));
  }
  useEffect(() => {
    if (!started) return;
    if (!eligible) {
      stop("Preview ended.");
      return;
    }
    function hidden() {
      stop("Preview closed for privacy.");
    }
    function disconnect() {
      choose("offline");
      stop("Preview closed.");
    }
    function check() {
      if (!started) return;
      if (document.hidden) {
        hidden();
        return;
      }
      const wall = Date.now() - started.wall,
        elapsed = performance.now() - started.elapsed;
      const left = lifetime - Math.max(wall, elapsed);
      if (wall < 0 || elapsed < 0 || left <= 0) {
        stop("Time limit reached. Preview closed.");
        return;
      }
      setRemaining(Math.ceil(left / 1000));
    }
    function visibility() {
      if (document.hidden) hidden();
      else check();
    }
    check();
    const timer = window.setInterval(check, 250);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hidden);
    window.addEventListener("offline", disconnect);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hidden);
      window.removeEventListener("offline", disconnect);
    };
  }, [started, eligible]);
  return (
    <details
      className="grant-review emergency-demo"
      onToggle={(e) => {
        if (!e.currentTarget.open) stop("");
      }}
    >
      <summary>
        <Smartphone size={16} />
        Mobile emergency access · Sample
      </summary>
      <div className="review-meta">
        Fictional device only. This preview grants no access.
      </div>
      {!revoked && (
        <label>
          Device scenario
          <select
            value={condition}
            onChange={(e) => {
              stop("");
              choose(e.currentTarget.value as Condition);
            }}
          >
            <option value="registered">Duty phone · Registered</option>
            <option value="unregistered">Unregistered phone</option>
            <option value="offline">Private connection lost</option>
            <option value="expired">Verification expired</option>
          </select>
        </label>
      )}
      <div ref={result} role="status" tabIndex={-1}>
        {revoked
          ? "Duty phone revoked. The sample view is closed."
          : unavailable
            ? "Sample data unavailable."
            : limits[condition]}
        {message && !revoked && <div>{message}</div>}
      </div>
      {open && (
        <div className="emergency-context">
          <b>
            <ShieldCheck size={16} />
            Read only · Sample site 1
          </b>
          <span>Closes in {remaining}s</span>
          <strong>
            {critical} critical · {total} active incidents
          </strong>
          <small>Use the approved console for details and decisions.</small>
        </div>
      )}
      <div className="emergency-actions">
        {revoked ? (
          <button
            type="button"
            onClick={() => {
              revoke(false);
              choose("registered");
              stop("Sample reset.");
              announce();
            }}
          >
            Reset example
          </button>
        ) : (
          <>
            {eligible && (
              <button
                className="review-save"
                type="button"
                onClick={() => {
                  if (open) stop("Preview closed.");
                  else if (!document.hidden) {
                    tell("");
                    setRemaining(60);
                    setStart({ wall: Date.now(), elapsed: performance.now() });
                  }
                  announce();
                }}
              >
                {open ? "Close preview" : "Preview for 60 seconds"}
              </button>
            )}
            {condition !== "unregistered" && (
              <button
                type="button"
                className="revoke-example"
                onClick={() => {
                  stop("");
                  revoke(true);
                  announce();
                }}
              >
                Revoke sample phone
              </button>
            )}
          </>
        )}
      </div>
    </details>
  );
}
