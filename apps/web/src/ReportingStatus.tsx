import { Radio } from "lucide-react";
import {
  reportingCoverage,
  type ReportingPolicy,
  type ReportingState,
  type SourceStatus,
} from "../../../packages/observability/reportingStatus";
import type { Scope } from "../../../packages/observability";
import { ProjectSetup } from "./ProjectSetup";
import { ReceiverCapacity } from "./ReceiverCapacity";
import "./reportingStatus.css";

const guidance: Record<ReportingState, [string, string]> = {
  current: ["Current", "The receiver recorded a recent check-in."],
  delayed: [
    "Delayed",
    "Check the sender queue and the next scheduled check-in.",
  ],
  disconnected: [
    "Disconnected",
    "The latest connection check failed. Review connectivity before resuming.",
  ],
  waiting: [
    "Waiting",
    "The first check-in is still within its expected interval.",
  ],
  unconfigured: [
    "Setup needed",
    "No configuration is recorded for this deployment.",
  ],
  unknown: ["Unknown", "Refresh receiver evidence before deciding."],
};
export function sampleReporting(
  environment: Scope["environment"],
  release: string,
  now: number,
) {
  const minute = 60000;
  const sample = (
    service: number,
    runtime: Scope["runtime"],
    version: string,
    age: number | null,
    connection: SourceStatus["connection"],
    check = 0,
  ): SourceStatus => ({
    project: 1,
    environment,
    runtime,
    release: version,
    service,
    cadenceMs: 5 * minute,
    configuredAt:
      environment === "staging"
        ? null
        : now - (version === "2.8.0" ? 90 : 1700) * minute,
    lastReceiptAt: age === null ? null : now - age * minute,
    connection,
    checkedAt: now - check * minute,
  });
  const sources =
    environment === "staging"
      ? [
          sample(1, "node", "2.7.3", null, "unknown"),
          sample(1, "node", "2.8.0", null, "unknown"),
        ]
      : [
          sample(1, "node", "2.8.0", 1, "connected"),
          sample(2, "browser", "2.8.0", 2, "connected"),
          sample(3, "php", "2.8.0", 8, "connected"),
          sample(1, "node", "2.7.3", 105, "disconnected"),
          sample(2, "browser", "2.7.3", 98, "unknown", 12),
        ];
  const roster: ReportingPolicy["expected"] = [
    { service: 1, runtime: "node", release: "2.8.0", cadenceMs: 5 * minute },
    { service: 1, runtime: "node", release: "2.7.3", cadenceMs: 5 * minute },
    ...(environment === "staging"
      ? []
      : ([
          {
            service: 2,
            runtime: "browser",
            release: "2.8.0",
            cadenceMs: 5 * minute,
          },
          {
            service: 3,
            runtime: "php",
            release: "2.8.0",
            cadenceMs: 5 * minute,
          },
          {
            service: 2,
            runtime: "browser",
            release: "2.7.3",
            cadenceMs: 5 * minute,
          },
          {
            service: 4,
            runtime: "go",
            release: "2.8.0",
            cadenceMs: 5 * minute,
          },
        ] as const)),
  ];
  return reportingCoverage(
    {
      scope: {
        project: 1,
        environment,
        release: release || null,
        asOf: now,
        maxCheckAgeMs: 2 * minute,
      },
      expected: roster.filter((row) => !release || row.release === release),
    },
    sources.filter((row) => !release || row.release === release),
  );
}

export function ReportingStatus({
  report,
  now,
}: {
  report: ReturnType<typeof sampleReporting>;
  now: number;
}) {
  const { counts, rows } = report;
  return (
    <details className="panel reporting-status" data-health="reporting">
      <summary>
        <Radio size={16} /> Reporting · {counts.current} of {rows.length}{" "}
        current
        {(
          [
            "disconnected",
            "delayed",
            "unknown",
            "waiting",
            "unconfigured",
          ] as const
        ).map((state) =>
          counts[state] ? (
            <span data-state={state} key={state}>
              {counts[state]} {guidance[state][0].toLowerCase()}
            </span>
          ) : null,
        )}
      </summary>
      <p>
        Sample receiver checks · Independent of the event period. Historical
        data stays available.
      </p>
      {rows.map((row) => (
        <div
          className="reporting-row"
          key={[row.runtime, row.service, row.release].join("/")}
        >
          <div>
            <b>
              {row.runtime} · Service {row.service} · v{row.release}
            </b>
            <small>
              {row.missing
                ? "No receiver snapshot"
                : row.lastReceiptAt === null
                  ? "No receipt"
                  : "Last receipt " +
                    Math.floor((now - row.lastReceiptAt) / 60000) +
                    " min ago"}
            </small>
          </div>
          <span data-state={row.state}>{guidance[row.state][0]}</span>
          <p>
            {row.missing
              ? "Expected deployment. Request a receiver snapshot to verify status."
              : guidance[row.state][1]}
          </p>
          <ProjectSetup
            preset={{
              project: report.project,
              environment: report.environment,
              runtime: row.runtime,
              release: row.release,
              service: row.service,
            }}
          />
          {row.state === "current" || row.state === "delayed" ? (
            <ReceiverCapacity
              deployment={[row.runtime, row.service, row.release].join("/")}
            />
          ) : (
            <small className="receiver-unavailable">Capacity unavailable</small>
          )}
        </div>
      ))}
    </details>
  );
}
