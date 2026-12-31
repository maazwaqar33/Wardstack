import { useEffect, useRef, useState, type Ref } from "react";
import { AlertCircle, Bell, ChevronRight, RefreshCw } from "lucide-react";
import {
  formatFailureMinutes,
  persistentLabel,
  unknownAgeLabel,
  validDeliveryCounts,
  type DeliveryCounts,
} from "./deliveryCounts";

type Reading = DeliveryCounts | "loading" | "limited" | "unavailable";

export function DeliveryHome({
  buttonRef,
  busy,
  open,
  expired,
}: {
  buttonRef: Ref<HTMLButtonElement>;
  busy: boolean;
  open: (withFailures: boolean) => void;
  expired: () => void;
}) {
  const [reading, show] = useState<Reading>("loading");
  const [revision, refresh] = useState(0);
  const onExpiry = useRef(expired);
  useEffect(() => {
    onExpiry.current = expired;
  }, [expired]);

  // One read per visit or explicit refresh. A hidden tab waits for its
  // first visible frame and does not poll on subsequent tab switches.
  useEffect(() => {
    const request = new AbortController();
    let active = true;
    let timeout: number | undefined;
    async function load() {
      if (document.hidden || !active) return;
      document.removeEventListener("visibilitychange", load);
      timeout = window.setTimeout(() => request.abort(), 8000);
      try {
        const res = await fetch("/v1/notifications?summary=persistence", {
          cache: "no-store",
          signal: request.signal,
        });
        if (!active) return;
        if (res.status === 403) {
          show("unavailable");
          onExpiry.current();
          return;
        }
        if (res.status === 429) return show("limited");
        if (!res.ok) throw Error();
        const data: unknown = await res.json();
        if (!validDeliveryCounts(data)) throw Error();
        if (active) show(data);
      } catch {
        if (active) show("unavailable");
      } finally {
        window.clearTimeout(timeout);
      }
    }
    if (document.hidden) document.addEventListener("visibilitychange", load);
    else void load();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", load);
      request.abort();
    };
  }, [revision]);

  const counts = typeof reading === "object" ? reading : undefined;
  const affected = !!counts?.incidents;
  const needsReview = affected || !!counts?.unknown_incidents;
  const loading = reading === "loading";
  const Icon = needsReview ? AlertCircle : Bell;
  const observed = counts && new Date(counts.observed_at);
  return (
    <div className="delivery-home" data-alert={affected}>
      <button
        type="button"
        ref={buttonRef}
        disabled={busy}
        onClick={() => open(needsReview)}
        className="delivery-home-open"
        title={
          needsReview
            ? "Review incidents with delivery failures"
            : "Open notification delivery"
        }
      >
        <Icon size={19} aria-hidden="true" />
        <span>
          Notification delivery
          <small role="status" aria-atomic="true">
            {counts ? (
              <>
                <span>{persistentLabel(counts.incidents)}</span>
                {counts.unknown_incidents > 0 && (
                  <span>{unknownAgeLabel(counts.unknown_incidents)}</span>
                )}
                <span title={observed?.toLocaleString()}>
                  Threshold {formatFailureMinutes(counts.threshold_minutes)} ·
                  Checked{" "}
                  {observed?.toLocaleTimeString(undefined, {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </>
            ) : loading ? (
              <span
                className="skeleton"
                aria-label="Checking delivery failures"
                role="img"
              />
            ) : reading === "limited" ? (
              "Wait a minute before refreshing."
            ) : (
              "Failure summary unavailable. Refresh to retry."
            )}
          </small>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="delivery-home-refresh"
        aria-label="Refresh delivery summary"
        title="Refresh delivery summary"
        aria-disabled={loading}
        disabled={busy}
        onClick={() => {
          if (loading) return;
          show("loading");
          refresh((n) => n + 1);
        }}
      >
        <RefreshCw size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
