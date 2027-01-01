import { useState } from "react";
import type { Deployment } from "../../../packages/observability/inventory";
import {
  reviewedRecords,
  type ReviewReport,
} from "../../../packages/observability/reviews";

const day = 86400000;
const decisions = {
  pending: "Pending review",
  affected: "Reported affected",
  unaffected: "Reported unaffected",
  resolved: "Reported resolved",
};

export function ReviewedRecords({
  scope,
  asOf,
}: {
  scope: Deployment;
  asOf: number;
}) {
  const [updated, apply] = useState(false);
  const available =
    scope.project === 1 &&
    scope.service === 1 &&
    scope.environment === "production" &&
    scope.release === "2.8.0";
  const base: ReviewReport = {
    ...scope,
    source: 6,
    revision: 3,
    issued: asOf - 80 * 60000,
    expires: asOf - 40 * 60000,
    decisions: [{ reference: 27, disposition: "pending", reviewer: 4 }],
  };
  const next: ReviewReport = {
    ...base,
    revision: 4,
    issued: asOf - 1800000,
    expires: asOf + 6 * day,
    decisions: [
      { reference: 27, disposition: "affected", reviewer: 4 },
      { reference: 27, disposition: "affected", reviewer: 4 },
      { reference: 32, disposition: "unaffected", reviewer: 9 },
    ],
  };
  const report = reviewedRecords(
    scope,
    6,
    asOf,
    available ? base : null,
    available && updated ? next : undefined,
  );
  return (
    <details className="ah-review">
      <summary>
        Reviewed advisories ·{" "}
        {report
          ? report.stale
            ? "Stale report"
            : "Current report"
          : "No report"}
      </summary>
      {!report ? (
        <p>No approved report for this deployment. Status unknown.</p>
      ) : (
        <>
          <div className="ah-preview" role="status">
            <strong>
              Source {report.source} · Revision {report.revision}
            </strong>
            <p>
              Issued {new Date(report.issued).toLocaleString()} ·{" "}
              {report.ageMs >= day
                ? Math.floor(report.ageMs / day) + " days old"
                : Math.floor(report.ageMs / 60000) + " min old"}
            </p>
            <p>
              {report.stale ? "Expired" : "Expires"}{" "}
              {new Date(report.expires).toLocaleString()} · {report.duplicates}{" "}
              repeated records grouped
            </p>
          </div>
          {report.records.map((record) => (
            <div key={record.reference} className="ah-signal">
              <b>
                Review #{record.reference} · {decisions[record.disposition]}
              </b>
              <p>
                Reviewer {record.reviewer} · {record.copies}{" "}
                {record.copies === 1 ? "entry" : "entries"}
              </p>
            </div>
          ))}
          <p>
            Synthetic reviewer decisions for this release. Package comparisons
            do not determine these statuses.
          </p>
          {!updated && (
            <button className="ah-setup" onClick={() => apply(true)}>
              Apply sample revision 4
            </button>
          )}
        </>
      )}
    </details>
  );
}
