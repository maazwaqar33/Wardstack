import { LocalReport, ReportPeriod, ReportRows } from "./LocalReport";
import { reviewProtection, sampleProtection } from "./dataProtection";
import type { Scope } from "./grants";

export function ExportReview({ scope }: { scope?: Scope }) {
  return (
    <LocalReport
      scope={scope}
      purpose="Data protection"
      format="WDP1"
      extension=".wdp"
      read={reviewProtection}
      sample={sampleProtection}
    >
      {(report) => (
        <>
          <strong>Data protection</strong>
          <ReportPeriod report={report} />
          <p className="review-meta">
            Results use the reported policy and copy status at the end of this
            window. A blocked attempt does not establish data loss.
          </p>
          <ReportRows
            views={[
              { label: "All", rows: report.rows },
              {
                label: "Alerts",
                rows: report.rows.filter((row) => row.alerts.length),
              },
              {
                label: "Missing evidence",
                rows: report.rows.filter((row) => row.gaps.length),
              },
              { label: "Resources", rows: report.resources },
              { label: "Exports", rows: report.exports },
              {
                label: "Blocked",
                rows: report.exports.filter(
                  (row) => row.event?.outcome === "blocked",
                ),
              },
            ]}
          >
            {({ id, resource, event, policy, alerts, gaps }) => (
              <div className="review-agent" key={id}>
                <strong>
                  {event
                    ? "Export " + event.id + " · " + event.outcome
                    : "Resource " + resource}{" "}
                  · {policy?.classification ?? "Unknown classification"}
                </strong>
                <div>
                  {event && "Resource " + resource + " · "}Owner{" "}
                  {policy?.owner ?? "unknown"}
                </div>
                {policy && (
                  <div className="review-meta">
                    Exports {policy.access} · Masking {policy.masking} ·
                    Encryption {policy.encryption}
                  </div>
                )}
                {event && (
                  <>
                    <div>
                      {event.at} · Actor {event.actor ?? "unknown"} · Permission{" "}
                      {event.permission}
                    </div>
                    <div className="review-meta">
                      Data-loss check · {event.dlp}
                    </div>
                    {event.outcome !== "blocked" && (
                      <div className="review-meta">
                        Masked {event.masked} · Encrypted {event.encrypted} ·
                        Copy {event.copy} · Deadline{" "}
                        {event.expires ?? "unknown"}
                      </div>
                    )}
                  </>
                )}
                {!!alerts.length && (
                  <div className="review-flag">
                    Alert · {alerts.join(" · ")}
                  </div>
                )}
                {!!gaps.length && (
                  <div>Missing evidence · {gaps.join(" · ")}</div>
                )}
              </div>
            )}
          </ReportRows>
        </>
      )}
    </LocalReport>
  );
}
