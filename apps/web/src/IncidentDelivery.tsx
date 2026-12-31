import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  Acknowledgement,
  DeliveryOutcomes,
  readDeliveryReport,
  type Delivery,
} from "./Delivery";
import type { CaseLink } from "./OwnerResponses";

const messages = {
  changed: "The incident changed. Reload it to see current delivery status.",
  missing: "No active delivery record was found. The incident may have closed.",
  limited: "Too many requests. Wait a minute before refreshing delivery.",
  failed: "Couldn’t load current delivery status. You can still check history.",
};

// This read is independent of the incident decision and retained history.
// A worker can update route outcomes without advancing the case version.
export function IncidentDelivery({
  record: { id, version, state },
  expired,
  reload,
  busy,
}: {
  record: CaseLink;
  expired: () => void;
  reload: () => void;
  busy: boolean;
}) {
  const [result, show] = useState<Delivery | keyof typeof messages>();
  const [revision, refresh] = useState(0);
  const onExpiry = useRef(expired);
  useEffect(() => {
    onExpiry.current = expired;
  }, [expired]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        if (!id || !version) return show("failed");
        const data = await readDeliveryReport(signal, id);
        if (signal.aborted) return;
        if (data === 403) return onExpiry.current();
        if (data === 429) return show("limited");
        if (data === 400) return show("failed");
        const item = data.items[0];
        if (!item) return show("missing");
        if (
          item.incident !== id ||
          item.version !== version ||
          item.state !== state
        )
          return show("changed");
        show(item);
      } catch {
        if (!signal.aborted) show("failed");
      }
    }
    void load();
    return () => controller.abort();
  }, [id, version, state, revision]);

  const stale = result === "changed" || result === "missing";
  return (
    <div
      className="delivery-report incident-delivery"
      role="group"
      aria-label="Current delivery"
    >
      <div className="delivery-tools">
        <strong>Current delivery</strong>
        <button
          type="button"
          disabled={busy}
          aria-disabled={!result}
          aria-label={stale ? "Reload incident" : "Refresh delivery status"}
          onClick={() => {
            if (!result) return;
            if (stale) return reload();
            show(undefined);
            refresh((n) => n + 1);
          }}
        >
          <RefreshCw size={15} aria-hidden="true" />
          {stale ? "Reload incident" : "Refresh"}
        </button>
      </div>
      {!result ? (
        <small role="status">Checking delivery status…</small>
      ) : typeof result === "string" ? (
        <small role="status">{messages[result]}</small>
      ) : (
        <>
          <DeliveryOutcomes item={result} showEmail />
          {result.escalation && <Acknowledgement item={result} busy={busy} />}
        </>
      )}
    </div>
  );
}
