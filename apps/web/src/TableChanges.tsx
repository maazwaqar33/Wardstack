import { useState, useEffect, useRef, type FormEvent } from "react";
import { maxSize, validAlias, type Scope } from "./grants";
import { ReportRows } from "./LocalReport";
import {
  expireChanges,
  readChanges,
  reconcileStream,
  sampleChanges,
  streamScope,
} from "./changeStream";

type Batch = ReturnType<typeof readChanges>;
function StreamResults({ batch }: { batch: Batch }) {
  const [selected, pick] = useState(batch.streams[0].table);
  const stream = batch.streams.find((item) => item.table === selected)!;
  const report = reconcileStream(stream, Date.now());
  const { rows, checkpoint, held, gaps } = report;
  return (
    <>
      <p className="review-meta">
        Source {batch.source} · Masked metadata · {batch.days} days retained
      </p>
      <div role="group" aria-label="Selected tables">
        {batch.streams.map((item) => (
          <button
            key={item.table}
            aria-pressed={item === stream}
            onClick={() => pick(item.table)}
          >
            Table {item.table}
          </button>
        ))}
      </div>
      <p>
        <strong>
          Checkpoint {String(stream.checkpoint)} → {String(checkpoint)}
        </strong>{" "}
        · {stream.seen ? "Through " + String(stream.high) : "No batch"}
      </p>
      <div className="review-meta">
        Repeated {stream.duplicates} · Already reviewed {report.replayed} ·
        Expired {stream.expired + report.expired} · Schema transitions{" "}
        {report.drift}
      </div>
      {held && (
        <p className="review-flag">
          {!stream.seen
            ? "Missing batch"
            : stream.high < stream.checkpoint
              ? "Batch predates checkpoint"
              : "Partial coverage"}{" "}
          · Keep the previous checkpoint.
        </p>
      )}
      {gaps.length > 0 && (
        <p className="review-flag">
          Missing or expired positions · {gaps.slice(0, 5).join(", ")}
          {gaps.length > 5 ? " and " + (gaps.length - 5) + " more ranges" : ""}
        </p>
      )}
      <p>
        Resume after {String(checkpoint)}. Confirm this position against the
        source before recording it externally.
      </p>
      <ReportRows
        key={selected + "/" + rows.length}
        views={[
          { label: "Retained", rows },
          { label: "Ready", rows: rows.filter((row) => row.seq <= checkpoint) },
          { label: "Held", rows: rows.filter((row) => row.seq > checkpoint) },
        ]}
      >
        {(row) => (
          <div key={String(row.seq)} className="review-agent">
            <strong>
              Position {String(row.seq)} · {row.action} · Schema {row.schema}
            </strong>
            <div className="review-meta">
              {row.at} · {row.columns} changed columns ·{" "}
              {row.seq <= checkpoint ? "Ready" : "Held"}
            </div>
          </div>
        )}
      </ReportRows>
    </>
  );
}

export function TableChanges({ scope }: { scope?: Scope }) {
  const [batch, show] = useState<Batch | null>(() =>
    scope ? null : sampleChanges(),
  );
  const [status, set] = useState<"ready" | "reading" | "error">("ready");
  const tick = useRef(0);
  const consent = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      tick.current++;
    },
    [],
  );
  useEffect(() => {
    if (!batch) return;
    let next = Infinity;
    for (const stream of batch.streams)
      for (const row of stream.rows.values())
        next = Math.min(next, row.expires);
    if (!Number.isFinite(next)) return;
    const prune = () =>
      show((current) => (current ? expireChanges(current, Date.now()) : null));
    const timer = setTimeout(
      prune,
      Math.max(0, Math.min(2147483647, next - Date.now())),
    );
    document.addEventListener("visibilitychange", prune);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", prune);
    };
  }, [batch]);
  function clear() {
    tick.current++;
    show(null);
    set("ready");
  }
  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scope || !consent.current?.checked) return;
    clear();
    const id = tick.current;
    const data = new FormData(event.currentTarget);
    set("reading");
    try {
      const source = String(data.get("source")),
        approved = streamScope(String(data.get("tables")));
      const files = data.getAll("batches");
      if (!validAlias(source) || !files.length || files.length > 16)
        throw Error();
      let bytes = 0;
      const texts: string[] = [];
      for (const file of files) {
        if (
          !(file instanceof File) ||
          !file.size ||
          file.size > maxSize ||
          (bytes += file.size) > 4 * maxSize
        )
          throw Error();
        texts.push(await file.text());
        if (id !== tick.current) return;
      }
      show(
        readChanges(
          texts,
          { ...scope, source },
          approved,
          String(data.get("retention")),
          Date.now(),
        ),
      );
      set("ready");
    } catch {
      if (id === tick.current) set("error");
    }
  }
  return (
    <>
      {scope ? (
        <form
          onSubmit={load}
          onReset={clear}
          onChange={(event) => {
            clear();
            if (consent.current && consent.current !== event.nativeEvent.target)
              consent.current.checked = false;
          }}
        >
          <p className="review-meta">
            Workspace {scope.workspace} · Location {scope.location} · Up to 16
            WSC1 files, 1 MiB each and 4 MiB total. No row values.
          </p>
          <div className="identity-files">
            <label>
              Source ID
              <input
                name="source"
                inputMode="numeric"
                maxLength={20}
                required
              />
            </label>
            <label>
              Approved table ID and last checkpoint
              <input
                name="tables"
                placeholder="5:100, 6:0"
                maxLength={720}
                required
              />
            </label>
            <label>
              Retention days
              <input
                name="retention"
                type="number"
                required
                min="1"
                max="3650"
              />
            </label>
            <label>
              Masked batches
              <input
                name="batches"
                required
                type="file"
                multiple
                accept=".wsc"
              />
            </label>
          </div>
          <small>
            Separate tables with commas. Start at zero only for a new stream.
          </small>
          <label className="identity-consent">
            <input required type="checkbox" ref={consent} />I verified the
            source, approved tables, checkpoints, masking and retention period.
          </label>
          <button disabled={status === "reading"} className="review-save">
            {status === "reading" ? "Reading…" : "Reconcile batches"}
          </button>
          <button type="reset">Clear files</button>
          {status === "error" && (
            <p role="alert">
              Check scope, table IDs, time window, file limits and ordered WSC1
              positions. Overlapping records must agree.
            </p>
          )}
        </form>
      ) : (
        <p className="review-meta">Sample batches · No live connection</p>
      )}
      {batch && <StreamResults batch={batch} />}
    </>
  );
}
