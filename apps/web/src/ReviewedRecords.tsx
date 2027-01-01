import { useState } from "react";
import type { Deployment } from "../../../packages/observability/inventory";
import {
  remediationEvidence,
  reviewedRecords,
  type ReviewReport,
} from "../../../packages/observability/reviews";

const day = 86400000;
const states = {
  planned: "Change planned",
  changed: "Change recorded · Awaiting verification",
  verified: "Verified by independent reviewer",
  recheck: "Verification failed · Follow-up needed",
  stale: "Expired report · Reassessment needed",
};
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
  const [stage, preview] = useState(0);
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
  const changedAt = asOf - 10 * 60000;
  const evidence =
    updated && available
      ? remediationEvidence(scope, 6, asOf, next, [
          {
            ...scope,
            source: 6,
            revision: 4,
            reference: 27,
            owner: 11,
            planned: asOf - 20 * 60000,
            change:
              stage > 0
                ? {
                    at: changedAt,
                    operator: 12,
                    before: "1.4.0",
                    after: "1.4.1",
                  }
                : null,
            verification:
              stage > 1
                ? {
                    at: asOf - 5 * 60000,
                    reviewer: 14,
                    changeAt: changedAt,
                    version: "1.4.1",
                    confirmed: stage === 2,
                  }
                : null,
          },
        ])
      : null;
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
          {report.records.map((record) => {
            const item = evidence?.get(record.reference);
            return (
              <div key={record.reference} className="ah-signal">
                <b>
                  Review #{record.reference} · {decisions[record.disposition]}
                </b>
                <p>
                  Reviewer {record.reviewer} · {record.copies}{" "}
                  {record.copies === 1 ? "entry" : "entries"}
                </p>
                {item ? (
                  <section
                    className="ah-preview"
                    aria-label="Remediation evidence"
                  >
                    <strong role="status">{states[item.status]}</strong>
                    <p>
                      Release {scope.release} · Owner {item.owner} · Planned{" "}
                      {new Date(item.planned).toLocaleString()}
                    </p>
                    {item.change && (
                      <p>
                        Operator {item.change.operator} · {item.change.before} →{" "}
                        {item.change.after} ·{" "}
                        {new Date(item.change.at).toLocaleString()}
                      </p>
                    )}
                    {item.verification && (
                      <p>
                        Reviewer {item.verification.reviewer} · Checked{" "}
                        {item.verification.version} ·{" "}
                        {new Date(item.verification.at).toLocaleString()}
                      </p>
                    )}
                    <label className="ah-project-fields">
                      Sample evidence
                      <select
                        value={stage}
                        onChange={(event) =>
                          preview(Number(event.target.value))
                        }
                      >
                        <option value="0">Plan only</option>
                        <option value="1">Operator change</option>
                        <option value="2">Independent confirmation</option>
                        <option value="3">Failed verification</option>
                      </select>
                    </label>
                    <p>
                      Later evidence leaves the earlier inventory snapshot
                      unchanged.
                    </p>
                  </section>
                ) : (
                  (record.disposition === "affected" ||
                    record.disposition === "resolved") && (
                    <p>No remediation evidence provided.</p>
                  )
                )}
              </div>
            );
          })}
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
