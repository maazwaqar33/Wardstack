import { useState } from "react";
import { History } from "lucide-react";
import { BehaviorSummary } from "./BehaviorSummary";
import { domains, sampleTimeline, type Domain } from "./caseEvidence";
import type { Incident } from "./data";
import "./caseTimeline.css";

const descriptions = {
  trigger: "Incident signal",
  support: "Supporting",
  context: "Context only",
  conflict: "Conflicting",
  gap: "Missing evidence",
};
const utc = (ms: number) => new Date(ms).toISOString().slice(11, 19);
export function CaseTimeline({ item }: { item: Incident }) {
  const [data] = useState(() => sampleTimeline(item));
  const [domain, choose] = useState<Domain | "All">("All");
  const rows = data.rows.filter(
    (row) => domain === "All" || row.domain === domain,
  );
  return (
    <details className="case-evidence">
      <summary>
        <History size={17} aria-hidden="true" />
        Evidence timeline · {data.rows.length}
        <small>
          {data.assessment}
          {data.missing.length > 0
            ? " · " +
              data.missing.length +
              (data.missing.length === 1 ? " coverage gap" : " coverage gaps")
            : ""}
        </small>
      </summary>
      <div className="case-evidence-body">
        <p>
          Sample · {new Date(data.scope.from).toISOString().slice(0, 10)} UTC ·
          From five minutes before the signal until one minute after.
        </p>
        <BehaviorSummary data={data} />
        <label>
          Evidence source
          <select
            value={domain}
            onChange={(e) => choose(e.target.value as Domain | "All")}
          >
            <option value="All">All sources</option>
            {domains.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        {!!data.missing.length && (
          <p>Missing coverage · {data.missing.join(", ")}</p>
        )}
        <ol aria-label="Linked incident evidence">
          {rows.map((row) => (
            <li key={row.key} data-relation={row.relation}>
              <time
                dateTime={new Date(row.at).toISOString()}
                title={new Date(row.at).toISOString()}
              >
                {new Date(row.at).toISOString().slice(0, 10) !==
                  new Date(data.scope.from).toISOString().slice(0, 10) && (
                  <small>Next day</small>
                )}
                {utc(row.at)}
              </time>
              <div>
                <strong>{row.domain}</strong> · {descriptions[row.relation]}
                <p>{row.summary}</p>
                {row.clockWarning && (
                  <strong className="case-caution">
                    Clock mismatch · Order uncertain
                  </strong>
                )}
                <details>
                  <summary>Why linked</summary>
                  <div>
                    {row.entity} · Source {row.source} · Event {row.event}
                  </div>
                  <p>{row.basis}</p>
                  <small>Received {new Date(row.received).toISOString()}</small>
                </details>
              </div>
            </li>
          ))}
        </ol>
        {!rows.length && (
          <p role="status">No linked observations for this source.</p>
        )}
        <small>
          Only explicitly linked records appear. Timing alone cannot establish
          cause.
        </small>
      </div>
    </details>
  );
}
