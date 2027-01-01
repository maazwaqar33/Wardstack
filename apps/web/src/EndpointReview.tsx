import { useState } from "react";
import { MonitorCheck } from "lucide-react";
import { LocalReport, ReportPeriod, ReportRows } from "./LocalReport";
import { endpointReport, endpointSample } from "./endpointEvidence";
import type { Scope } from "./grants";
import type { Asset } from "./data";
import "./reviews.css";

export function EndpointReview(
  props: { asset: Asset } | { scope: Scope; source: string },
) {
  const [open, toggle] = useState(false);
  const scope = "scope" in props ? props.scope : undefined;
  const source =
    "source" in props ? props.source : props.asset.inventory.source;
  return (
    <div className="access-reviews">
      <details
        className="grant-review"
        onToggle={(e) => toggle(e.currentTarget.open)}
      >
        <summary>
          <MonitorCheck size={16} />
          Endpoint health and changes
        </summary>
        {open && (
          <LocalReport
            format="WEP1"
            purpose="Endpoint"
            extension=".wep"
            scope={scope}
            fixedSource={source}
            sample={() => {
              if ("asset" in props) return endpointSample(props.asset);
              throw Error();
            }}
            read={(text, scope, data) =>
              endpointReport(
                text,
                scope,
                String(data.get("targets")),
                String(data.get("age")),
                Date.now(),
              )
            }
            fields={
              <>
                <label>
                  Approved items
                  <input
                    name="targets"
                    placeholder="file:1, service:2, collector:3, recovery:4"
                    maxLength={3300}
                    required
                  />
                </label>
                <label>
                  Maximum age in minutes
                  <input
                    name="age"
                    type="number"
                    min="1"
                    max="43200"
                    required
                  />
                </label>
                <small>
                  Use numeric aliases only. No file names, paths, contents or
                  service commands.
                </small>
              </>
            }
          >
            {(report) => (
              <>
                <ReportPeriod report={report} />
                <p className="review-meta">
                  Reviewed {report.asOf} · {report.age} min freshness limit. A
                  change reference alone does not establish approval.
                </p>
                <ReportRows
                  views={[
                    { label: "Expected", rows: report.rows },
                    {
                      label: "Attention",
                      rows: report.rows.filter((r) => r.concern),
                    },
                    {
                      label: "Changed",
                      rows: report.rows.filter((r) => r.changed),
                    },
                    {
                      label: "Evidence gaps",
                      rows: report.rows.filter((r) => r.gaps),
                    },
                    {
                      label: "Resilience",
                      rows: report.rows.filter((r) =>
                        ["collector", "recovery"].includes(r.kind),
                      ),
                    },
                  ]}
                >
                  {(row) => (
                    <div className="review-agent" key={row.key}>
                      <strong>
                        {row.kind} {row.id} ·{" "}
                        {row.observation?.condition ?? "Unobserved"}
                      </strong>
                      {row.observation && (
                        <>
                          {["file", "service"].includes(row.kind) && (
                            <div>
                              {row.status} ·{" "}
                              {row.observation.before ?? "unknown"} →{" "}
                              {row.observation.after ?? "unknown"}
                            </div>
                          )}
                          <div className="review-meta">
                            {row.observation.at} · Reference{" "}
                            {row.observation.reference ?? "unavailable"}
                          </div>
                        </>
                      )}
                      {row.stale && (
                        <div className="review-flag">Stale observation</div>
                      )}
                      {row.concern && (
                        <div className="review-flag">
                          {row.changed
                            ? "Check the approved change record"
                            : "Confirm with the responsible owner"}
                        </div>
                      )}
                    </div>
                  )}
                </ReportRows>
              </>
            )}
          </LocalReport>
        )}
      </details>
    </div>
  );
}
