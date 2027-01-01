import { useState } from "react";
import { Cloud } from "lucide-react";
import type { Scope } from "./grants";
import { LocalReport, ReportPeriod, ReportRows } from "./LocalReport";
import {
  cloudRules,
  cloudScope,
  readCloud,
  sampleCloud,
} from "./cloudEvidence";

export function CloudReview({ scope }: { scope?: Scope }) {
  const [open, toggle] = useState(false);
  return (
    <details
      className="grant-review"
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary>
        <Cloud size={16} />
        Cloud account evidence
      </summary>
      {open && (
        <LocalReport
          scope={scope}
          format="WCL1"
          extension=".wcl"
          purpose="AWS evidence"
          sample={sampleCloud}
          read={(text, scope, data) =>
            readCloud(
              text,
              scope,
              String(data.get("account")),
              cloudScope(String(data.get("targets"))),
              String(data.get("hours")),
              Date.now(),
            )
          }
          fields={
            <>
              <div className="identity-files">
                <label>
                  Account alias
                  <input
                    name="account"
                    required
                    inputMode="numeric"
                    maxLength={20}
                  />
                </label>
                <label>
                  Maximum age in hours
                  <input
                    name="hours"
                    type="number"
                    required
                    min="1"
                    max="8760"
                  />
                </label>
              </div>
              <label>
                Approved region, resource and profile
                <input
                  name="targets"
                  required
                  maxLength={5400}
                  placeholder="1:5:network, 2:8:backup"
                />
              </label>
              <small>
                Enter region:resource:profile pairs separated by commas.
                Profiles are network, identity, storage and backup. Use aliases
                only.
              </small>
            </>
          }
        >
          {(report) => (
            <>
              <strong>AWS account {report.account}</strong>
              <ReportPeriod report={report} />
              <p className="review-meta">
                Reviewed {report.asOf} · Freshness limit {report.age} hours.
                Reported exceptions do not clear differences.
              </p>
              <ReportRows
                views={[
                  { label: "Expected", rows: report.rows },
                  {
                    label: "Drift",
                    rows: report.rows.filter((row) => row.drift),
                  },
                  {
                    label: "Differences",
                    rows: report.rows.filter((row) => row.difference),
                  },
                  {
                    label: "Evidence gaps",
                    rows: report.rows.filter((row) => row.gaps),
                  },
                  {
                    label: "Exceptions",
                    rows: report.rows.filter((row) => row.evidence?.exception),
                  },
                  {
                    label: "Identity",
                    rows: report.rows.filter(
                      (row) => row.profile === "identity",
                    ),
                  },
                  {
                    label: "Backup",
                    rows: report.rows.filter((row) => row.profile === "backup"),
                  },
                ]}
              >
                {(row) => (
                  <div key={row.id} className="review-agent">
                    <strong>
                      {cloudRules[row.check]} · {row.coverage}
                    </strong>
                    <div>
                      Region {row.region} · {row.profile} {row.resource} · Owner{" "}
                      {row.evidence?.owner ?? "unknown"}
                    </div>
                    {row.evidence && (
                      <>
                        <div className="review-meta">
                          {row.evidence.at} · {row.evidence.previous} →{" "}
                          {row.evidence.value}
                        </div>
                        <div>
                          Exception ·{" "}
                          {row.evidence.exception === null
                            ? "unknown"
                            : row.evidence.exception
                              ? "reported"
                              : "none reported"}
                        </div>
                        {row.stale && (
                          <div className="review-flag">
                            Outside freshness limit
                          </div>
                        )}
                        {row.difference && (
                          <div className="review-flag">
                            {row.drift
                              ? "Changed from aligned"
                              : "Reported difference"}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </ReportRows>
            </>
          )}
        </LocalReport>
      )}
    </details>
  );
}
