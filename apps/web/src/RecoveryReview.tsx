import type { Scope } from "./grants";
import { LocalReport, ReportPeriod, ReportRows } from "./LocalReport";
import { recoveryReport, sampleRecovery } from "./restoreEvidence";

function Measure({
  label,
  value,
}: {
  label: string;
  value: ReturnType<typeof recoveryReport>["duration"];
}) {
  return (
    <div className={value.status === "Over target" ? "review-flag" : ""}>
      {label} ·{" "}
      {value.seconds === null
        ? "Unknown"
        : value.seconds + " s / " + value.limit + " s · " + value.status}
    </div>
  );
}
export function RecoveryReview({ scope }: { scope?: Scope }) {
  return (
    <LocalReport
      scope={scope}
      purpose="Recovery metadata"
      format="WBR1"
      extension=".wbr"
      sample={sampleRecovery}
      read={(text, scope, data) =>
        recoveryReport(
          text,
          scope,
          {
            sources: String(data.get("sources")),
            age: String(data.get("age")),
            point: String(data.get("point")),
            time: String(data.get("time")),
          },
          Date.now(),
        )
      }
      fields={
        <>
          <label>
            Expected source aliases
            <input
              required
              name="sources"
              placeholder="5, 6, 7"
              maxLength={2200}
            />
          </label>
          <p className="review-meta">
            Enter the agreed limits in seconds. Select only a de-identified
            worksheet summary. Never select an archive or original receipt.
          </p>
          <div className="identity-files">
            {[
              ["age", "Backup age"],
              ["point", "Recovery point gap"],
              ["time", "Service recovery time"],
            ].map(([name, label]) => (
              <label key={name}>
                {label}
                <input
                  required
                  type="number"
                  name={name}
                  min={0}
                  max={31536000}
                />
              </label>
            ))}
          </div>
        </>
      }
    >
      {(report) => (
        <>
          <strong>Recovery record {report.receipt}</strong>
          <ReportPeriod report={report} />
          {report.issues && (
            <div className="review-flag">
              Target missed or a reported check failed
            </div>
          )}
          {report.incomplete && (
            <div className="review-flag">
              Incomplete evidence · Review outstanding checks
            </div>
          )}
          <Measure label="Service recovery time" value={report.duration} />
          <div className="review-meta">
            Interrupted {report.interruption ?? "unknown"} · Database restored{" "}
            {report.commit ?? "unknown"} · Service reopened{" "}
            {report.usable ?? "unknown"}
          </div>
          <p>
            {report.conditions
              .map((c) => c.label + " · " + c.status)
              .join(" / ")}
          </p>
          <p className="review-meta">
            Reported evidence only. Backup age is measured at interruption or
            window end. A restore timestamp alone cannot establish service
            recovery.
          </p>
          <ReportRows
            views={[
              { label: "Expected", rows: report.rows },
              {
                label: "Missed checks",
                rows: report.rows.filter((row) => row.failed),
              },
              {
                label: "Incomplete",
                rows: report.rows.filter((row) => row.gaps),
              },
            ]}
          >
            {(row) => (
              <div key={row.source} className="review-agent">
                <strong>
                  Source {row.source} ·{" "}
                  {row.item?.copy
                    ? "Copy " + row.item.copy
                    : "No copy reported"}
                </strong>
                <Measure label="Backup age" value={row.freshness} />
                <Measure label="Recovery point gap" value={row.loss} />
                {row.item && (
                  <>
                    <div className="review-meta">
                      Backup {row.item.backup ?? "unknown"} · Continuous through{" "}
                      {row.item.continuous ?? "unknown"}
                    </div>
                    <div>
                      Verified {row.item.verified} · Independent{" "}
                      {row.item.independent} · Encrypted {row.item.encrypted}
                    </div>
                  </>
                )}
              </div>
            )}
          </ReportRows>
        </>
      )}
    </LocalReport>
  );
}
