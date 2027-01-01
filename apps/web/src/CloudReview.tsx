import { useState } from "react";
import { Cloud } from "lucide-react";
import { RecoveryReview } from "./RecoveryReview";
import { guidance } from "./cloudGuidance";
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
  const [recovery, reviewRecovery] = useState(false);
  return (
    <details
      className="grant-review"
      onToggle={(e) => {
        if (e.currentTarget === e.target) toggle(e.currentTarget.open);
      }}
    >
      <summary>
        <Cloud size={16} />
        Cloud account evidence
      </summary>
      {open && (
        <>
          <div
            className="review-tabs evidence-tabs"
            role="group"
            aria-label="Cloud evidence type"
          >
            <button
              aria-pressed={!recovery}
              onClick={() => reviewRecovery(false)}
            >
              Account checks
            </button>
            <button
              aria-pressed={recovery}
              onClick={() => reviewRecovery(true)}
            >
              Restore evidence
            </button>
          </div>
          {scope && (
            <p className="review-meta">
              Changing views or closing this panel clears files and results.
            </p>
          )}
          {recovery && <RecoveryReview scope={scope} />}
        </>
      )}
      {open && !recovery && (
        <LocalReport
          scope={scope}
          format="WCL1 or WCL2"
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
                Separate each region, resource and profile with a colon.
                Separate entries with commas. Profiles are network, identity,
                storage and backup. Use aliases only.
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
                    label: "Follow-up",
                    rows: report.rows.filter((row) => row.attention),
                  },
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
                        {row.evidence.review ? (
                          <>
                            <div>
                              Evidence {row.evidence.review.reference} ·
                              Remediation {row.evidence.review.status}{" "}
                              {row.evidence.review.target}
                            </div>
                            {row.evidence.review.overdue && (
                              <div className="review-flag">
                                Remediation overdue
                              </div>
                            )}
                            {row.evidence.review.status === "completed" && (
                              <div
                                className={
                                  row.corroborated
                                    ? "review-meta"
                                    : "review-flag"
                                }
                              >
                                {row.corroborated
                                  ? "Later observation aligned"
                                  : "Fresh aligned evidence needed"}
                              </div>
                            )}
                            {row.evidence.review.waiver && (
                              <div
                                className={
                                  row.evidence.review.waiver.expired
                                    ? "review-flag"
                                    : "review-meta"
                                }
                              >
                                Exception {row.evidence.review.waiver.id} ·
                                Reviewer {row.evidence.review.waiver.approver} ·{" "}
                                {row.evidence.review.waiver.expired
                                  ? "Expired"
                                  : "Reported expiry"}{" "}
                                {row.evidence.review.waiver.expires}
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="review-meta">
                            No remediation or exception details supplied
                          </div>
                        )}
                      </>
                    )}
                    <details>
                      <summary>
                        {guidance[row.check].id} v1 · Review guidance
                      </summary>
                      <div>Evidence · {guidance[row.check].evidence}</div>
                      <p>{guidance[row.check].review}</p>
                    </details>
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
