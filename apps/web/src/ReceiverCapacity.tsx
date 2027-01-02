import { useState } from "react";
import {
  receiverCapacity,
  receiverQuota,
  type ReceiverQuota,
} from "../../../packages/observability/receiverQuota";

const maximum = receiverQuota();
const examples: Record<string, ReceiverQuota> = {
  "node/1/2.8.0": { records: 3250, payloadBytes: 813225 },
  "browser/2/2.8.0": { records: 3810, payloadBytes: 1005000 },
  "php/3/2.8.0": { records: 3020, payloadBytes: 1048576 },
};
const initial = { records: 4000, payloadBytes: 1048576 };
function preview(records: string, bytes: string, retained: ReceiverQuota) {
  if (!/^\d+$/.test(records) || !/^\d+$/.test(bytes)) return null;
  try {
    return receiverCapacity(
      { records: Number(records), payloadBytes: Number(bytes) },
      retained.records,
      retained.payloadBytes,
    );
  } catch {
    return null;
  }
}

export function ReceiverCapacity({ deployment }: { deployment: string }) {
  const retained = examples[deployment];
  const [records, setRecords] = useState(String(initial.records));
  const [bytes, setBytes] = useState(String(initial.payloadBytes));
  function reset() {
    setRecords(String(initial.records));
    setBytes(String(initial.payloadBytes));
  }
  if (!retained) return <small>Capacity unavailable</small>;
  const current = receiverCapacity(
    initial,
    retained.records,
    retained.payloadBytes,
  );
  const result = preview(records, bytes, retained);
  const tightest =
    current.records.used / current.records.limit >=
    current.payloadBytes.used / current.payloadBytes.limit
      ? current.records
      : current.payloadBytes;
  const percent = Math.floor((100 * tightest.used) / tightest.limit);
  return (
    <details
      className="receiver-capacity"
      onToggle={(e) => {
        if (!e.currentTarget.open) reset();
      }}
    >
      <summary data-usage={tightest.status}>
        Capacity · {percent}%{" "}
        {tightest === current.records ? "records" : "payload"} used
      </summary>
      <div className="ah-project">
        <p>
          Sample journal · Preview limits for this deployment. No records or
          settings will change.
        </p>
        <div className="ah-project-fields">
          <label>
            Record limit
            <input
              type="number"
              min={1}
              max={maximum.records}
              value={records}
              required
              onChange={(e) => setRecords(e.target.value)}
            />
          </label>
          <label>
            Payload limit in bytes
            <input
              type="number"
              min={1}
              max={maximum.payloadBytes}
              value={bytes}
              required
              onChange={(e) => setBytes(e.target.value)}
            />
          </label>
        </div>
        <div role="status">
          {result ? (
            (["records", "payloadBytes"] as const).map((key) => {
              const { used, limit, remaining, over, status } = result[key];
              const label = key === "records" ? "Records" : "Payload bytes";
              return (
                <div key={key} data-usage={status}>
                  <b>
                    {label} · {used.toLocaleString()} of{" "}
                    {limit.toLocaleString()}
                  </b>
                  <meter
                    aria-label={label}
                    max={limit}
                    value={Math.min(limit, used)}
                  />
                  <small>
                    {over
                      ? over.toLocaleString() + " over the proposed limit"
                      : remaining
                        ? remaining.toLocaleString() +
                          " remaining" +
                          (status === "near" ? " · Near limit" : "")
                        : "Full"}
                  </small>
                </div>
              );
            })
          ) : (
            <p>
              Enter whole numbers from 1 to {maximum.records.toLocaleString()}{" "}
              records and 1 to {maximum.payloadBytes.toLocaleString()} bytes.
            </p>
          )}
          {result &&
            (result.records.status === "full" ||
              result.payloadBytes.status === "full") && (
              <p>
                New records would pause. Stored records and matching retries are
                retained.
              </p>
            )}
        </div>
        <button type="button" onClick={reset}>
          Reset preview
        </button>
      </div>
    </details>
  );
}
