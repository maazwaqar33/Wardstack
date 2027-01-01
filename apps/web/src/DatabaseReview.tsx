import { useState } from "react";
import { Database } from "lucide-react";
import { TableChanges } from "./TableChanges";
import { ExportReview } from "./ExportReview";
import { LocalReport, ReportPeriod, ReportRows } from "./LocalReport";
import type { Scope } from "./grants";
import {
  actionLabels,
  readDatabaseAudit,
  sampleDatabaseAudit,
} from "./databaseAudit";

function Audit({ scope }: { scope?: Scope }) {
  return (
    <LocalReport
      scope={scope}
      purpose="Database audit"
      format="WDB1"
      extension=".wdb"
      read={readDatabaseAudit}
      sample={sampleDatabaseAudit}
    >
      {(report) => {
        const { rows } = report;
        return (
          <>
            <strong>
              {report.engine === "mysql" ? "MySQL" : "PostgreSQL"} audit
            </strong>
            <ReportPeriod report={report} />
            <p className="review-meta">
              A successful request alone does not confirm a data change. Policy
              and privilege labels come from the report.
            </p>
            <ReportRows
              views={[
                { label: "Activity", rows },
                {
                  label: "Data changes",
                  rows: rows.filter((row) => row.change === "confirmed"),
                },
                {
                  label: "Reads",
                  rows: rows.filter((row) => row.operation === "read"),
                },
                {
                  label: "Exports",
                  rows: rows.filter((row) => row.operation === "export"),
                },
                {
                  label: "Schema or roles",
                  rows: rows.filter((row) =>
                    ["schema", "role"].includes(row.operation),
                  ),
                },
                {
                  label: "Privileged",
                  rows: rows.filter((row) => row.privilege === "privileged"),
                },
                {
                  label: "Needs review",
                  rows: rows.filter((row) => row.issues.length),
                },
              ]}
            >
              {(row) => (
                <div className="review-agent" key={row.id}>
                  <strong>
                    {actionLabels[row.operation]} · {row.outcome} · Event{" "}
                    {row.id}
                  </strong>
                  <div className="review-meta">
                    {row.at} · {row.privilege} · Policy {row.expectation}
                  </div>
                  <div>
                    Actor {row.actor ?? "unknown"} · App{" "}
                    {row.application ?? "unknown"}
                    {row.operation !== "login" &&
                      " · Resource " + (row.resource ?? "unknown")}
                  </div>
                  <div>
                    {row.change === "confirmed"
                      ? "Data change confirmed"
                      : row.change === "none"
                        ? "No data change reported"
                        : "Data change unconfirmed"}
                  </div>
                  {row.issues.length > 0 && (
                    <div className="review-flag">{row.issues.join(" · ")}</div>
                  )}
                </div>
              )}
            </ReportRows>
          </>
        );
      }}
    </LocalReport>
  );
}
export function DatabaseReview({ scope }: { scope?: Scope }) {
  const [open, toggle] = useState(false);
  const [view, choose] = useState("Audit");
  return (
    <details
      className="grant-review"
      onToggle={(event) => toggle(event.currentTarget.open)}
    >
      <summary>
        <Database size={16} />
        Database evidence
      </summary>
      {open && (
        <>
          <div
            className="review-tabs evidence-tabs"
            role="group"
            aria-label="Database evidence type"
          >
            {["Audit", "Table changes", "Exports"].map((label) => (
              <button
                type="button"
                key={label}
                aria-pressed={view === label}
                onClick={() => choose(label)}
              >
                {label}
              </button>
            ))}
          </div>
          {scope && (
            <p className="review-meta">
              Changing views or closing this panel clears selected files and
              results.
            </p>
          )}
          {view === "Audit" ? (
            <Audit scope={scope} />
          ) : view === "Exports" ? (
            <ExportReview scope={scope} />
          ) : (
            <TableChanges scope={scope} />
          )}
        </>
      )}
    </details>
  );
}
