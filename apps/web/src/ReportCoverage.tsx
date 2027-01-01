import {
  reportCoverage,
  type Approval,
  type CoverageReport,
} from "../../../packages/observability/coverage";
import type { Deployment } from "../../../packages/observability/inventory";

const names = { website: "Website", api: "API", container: "Container" };
const register: Approval[] = [
  { kind: "website", asset: 1, source: 6, owner: 11, expected: 4 },
  { kind: "api", asset: 2, source: 6, owner: 11, expected: 5 },
  { kind: "container", asset: 3, source: 7, owner: 12, expected: 3 },
  { kind: "container", asset: 4, source: 7, owner: 12, expected: 3 },
];

export function ReportCoverage({
  scope,
  asOf,
}: {
  scope: Deployment;
  asOf: number;
}) {
  if (
    scope.project !== 1 ||
    scope.service !== 1 ||
    scope.environment !== "production" ||
    !["2.7.3", "2.8.0"].includes(scope.release)
  )
    return <p>No approved register</p>;
  const issued = asOf - 3600000;
  const reports: CoverageReport[] =
    scope.release === "2.8.0"
      ? [
          {
            ...scope,
            kind: "website",
            asset: 1,
            source: 6,
            observed: 4,
            issued,
            expires: asOf + 3600000,
          },
          {
            ...scope,
            kind: "api",
            asset: 2,
            source: 6,
            observed: 3,
            issued,
            expires: asOf + 3600000,
          },
          {
            ...scope,
            kind: "container",
            asset: 3,
            source: 7,
            observed: 3,
            issued,
            expires: asOf - 600000,
          },
        ]
      : [];
  const { rows, current } = reportCoverage(scope, register, reports, asOf);
  return (
    <details>
      <summary>
        Report coverage · {current}/{rows.length} current
      </summary>
      <p>
        Store API · {scope.environment} · v{scope.release}
      </p>
      <p>
        Counts show supplied evidence only. They do not indicate a pass or
        failure.
      </p>
      {rows.map((row) => (
        <div className="ah-signal" key={row.key}>
          <b>
            {names[row.kind]} #{row.asset} · {row.status}
          </b>
          <p>
            Owner {row.owner} · Source {row.source}
          </p>
          <p>
            {row.observed === null
              ? "No report · " + row.expected + " items expected"
              : row.observed + " of " + row.expected + " items reported"}
          </p>
          {row.issued && row.expires && (
            <p>
              Issued {new Date(row.issued).toLocaleString()} ·{" "}
              {row.status === "Stale" ? "Expired" : "Expires"}{" "}
              {new Date(row.expires).toLocaleString()}
            </p>
          )}
        </div>
      ))}
    </details>
  );
}
