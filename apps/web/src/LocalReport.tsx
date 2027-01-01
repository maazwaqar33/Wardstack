import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import { maxSize, validAlias, type Scope } from "./grants";
import type { ReportScope } from "./reviewExport";

type Props<T> = {
  scope?: Scope;
  format: string;
  extension: string;
  purpose: string;
  read: (text: string, scope: ReportScope, inputs: FormData) => T;
  fields?: ReactNode;
  fixedSource?: string;
  sample: () => T;
  children: (report: T) => ReactNode;
};
export function LocalReport<T>({
  scope,
  format,
  extension,
  purpose,
  fields,
  fixedSource,
  read,
  sample,
  children,
}: Props<T>) {
  const [result, show] = useState<T | null>(() => (scope ? null : sample()));
  const [status, set] = useState<"idle" | "reading" | "error">("idle");
  const tick = useRef(0);
  const consent = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      tick.current++;
    },
    [],
  );
  function clear() {
    tick.current++;
    show(null);
    set("idle");
  }
  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scope || !consent.current?.checked) return;
    const data = new FormData(event.currentTarget);
    clear();
    const id = tick.current;
    set("reading");
    try {
      const source = fixedSource ?? String(data.get("source")),
        file = data.get("file");
      if (
        !validAlias(source) ||
        !(file instanceof File) ||
        !file.size ||
        file.size > maxSize
      )
        throw Error();
      const text = await file.text();
      if (tick.current !== id) return;
      show(read(text, { ...scope, source }, data));
      set("idle");
    } catch {
      if (tick.current === id) set("error");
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
          <div className="review-meta">
            Workspace {scope.workspace} · Location {scope.location} · {format}{" "}
            up to 1 MiB. Files stay in this tab.
          </div>
          <div className="identity-files">
            <label>
              Source ID
              <input
                required
                name="source"
                value={fixedSource}
                readOnly={fixedSource !== undefined}
                inputMode="numeric"
                maxLength={20}
              />
            </label>
            <label>
              {purpose} export
              <input required name="file" type="file" accept={extension} />
            </label>
          </div>
          {fields}
          <label className="identity-consent">
            <input required type="checkbox" ref={consent} />
            I’ve verified the source, scope and approval for this de-identified
            export.
          </label>
          <button className="review-save" disabled={status === "reading"}>
            {status === "reading" ? "Reading…" : "Review report"}
          </button>
          <button type="reset">Clear file</button>
          {status === "error" && (
            <p role="alert">
              Check the {format} format, size, source, scope, time window and
              record count.
            </p>
          )}
        </form>
      ) : (
        <p className="review-meta">Sample data · No live connection</p>
      )}
      {result !== null && children(result)}
    </>
  );
}

export function ReportPeriod({
  report,
}: {
  report: { source: string; from: string; to: string; partial: boolean };
}) {
  return (
    <>
      <p className="review-meta">
        Source {report.source} · {report.from} to {report.to}
      </p>
      {report.partial && (
        <p className="review-flag">
          Partial coverage · Missing records are inconclusive.
        </p>
      )}
    </>
  );
}
export function ReportRows<T>({
  views,
  children,
}: {
  views: { label: string; rows: T[] }[];
  children: (row: T) => ReactNode;
}) {
  const [index, select] = useState(0);
  const [offset, page] = useState(0);
  const rows = views[index].rows;
  return (
    <>
      <div role="group" aria-label="Filter records">
        {views.map((view, i) => (
          <button
            key={view.label}
            type="button"
            aria-pressed={index === i}
            onClick={() => {
              select(i);
              page(0);
            }}
          >
            {view.label} · {view.rows.length}
          </button>
        ))}
      </div>
      <div role="status" className="review-meta">
        {rows.length
          ? offset +
            1 +
            "–" +
            Math.min(offset + 10, rows.length) +
            " of " +
            rows.length
          : "No matching records"}
      </div>
      {rows.slice(offset, offset + 10).map(children)}
      {rows.length > 10 && (
        <div className="review-page">
          <button disabled={!offset} onClick={() => page(offset - 10)}>
            Previous
          </button>
          <button
            disabled={offset + 10 >= rows.length}
            onClick={() => page(offset + 10)}
          >
            Next
          </button>
        </div>
      )}
    </>
  );
}
