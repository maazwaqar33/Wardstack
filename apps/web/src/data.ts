import type { History, Version } from "./Inventory";
export const severity = ["Critical", "High", "Medium", "Low"] as const;
type Severity = (typeof severity)[number];
export type Incident = {
  id: string;
  title: string;
  asset: string;
  level: Severity;
  age: string;
  source: string;
  evidence: string;
  impact: string;
  next: string;
};
const rows: [
  string,
  string,
  Severity,
  string,
  string,
  string,
  string,
  string,
][] = [
  [
    "Suspicious privilege escalation",
    "prod-api-01",
    "Critical",
    "2 min",
    "Identity",
    "A service account gained admin access outside the change window.",
    "The account can change access and settings on the production API.",
    "Check the approved changes.",
  ],
  [
    "Unusual outbound traffic",
    "edge-gw-02",
    "Critical",
    "8 min",
    "Network",
    "Outbound traffic reached 4× its usual volume.",
    "The spike could slow other transfers or indicate data leaving the network.",
    "Check scheduled transfers.",
  ],
  [
    "Repeated sign-in failures",
    "auth-srv-01",
    "High",
    "14 min",
    "Identity",
    "Multiple rejected sign-ins appeared in a short interval.",
    "Clients may be locked out of the sign-in service.",
    "Check for an expired application credential.",
  ],
  [
    "File integrity change",
    "web-prod-03",
    "High",
    "26 min",
    "Host",
    "The configuration fingerprint changed after the last baseline.",
    "The web server may be running an unapproved configuration.",
    "Check the deployment record.",
  ],
  [
    "Agent heartbeat missed",
    "db-replica-02",
    "High",
    "38 min",
    "Host",
    "Two scheduled heartbeats are missing.",
    "Recent changes on the replica may have gone unobserved.",
    "Confirm connectivity before assessing coverage.",
  ],
  [
    "New administrator account",
    "auth-srv-01",
    "Medium",
    "49 min",
    "Identity",
    "An additional administrator appeared in the latest snapshot.",
    "The new account has elevated access to the sign-in service.",
    "Confirm the owner.",
  ],
  [
    "Unexpected service restart",
    "prod-api-01",
    "Medium",
    "1 hr",
    "Host",
    "A restart was observed outside the service window.",
    "API requests may have failed during the restart.",
    "Review the maintenance schedule.",
  ],
  [
    "Certificate renewal due",
    "edge-gw-02",
    "Medium",
    "2 hr",
    "Network",
    "The certificate expires in seven days.",
    "An expired certificate would interrupt secure connections.",
    "Confirm the renewal job is scheduled.",
  ],
  [
    "Delayed log delivery",
    "queue-04",
    "Medium",
    "3 hr",
    "Host",
    "Delivery is delayed by eleven minutes.",
    "Recent activity may be missing from search and detection.",
    "Check queue capacity.",
  ],
  [
    "Backup check overdue",
    "storage-02",
    "Low",
    "3 hr",
    "Host",
    "The backup check has no recent result.",
    "Recovery from the most recent backup is unverified.",
    "Verify the scheduled job.",
  ],
  [
    "Clock drift detected",
    "web-prod-03",
    "Low",
    "5 hr",
    "Host",
    "The latest event timestamp differs from the collector clock.",
    "Events may appear out of order during an investigation.",
    "Review time synchronization.",
  ],
  [
    "New service observed",
    "queue-04",
    "Low",
    "6 hr",
    "Host",
    "A new service appeared in inventory.",
    "The new service may expose an unexpected network endpoint.",
    "Verify the change request.",
  ],
];
export const incidents: Incident[] = rows.map(
  ([title, asset, level, age, source, evidence, impact, next], i) => ({
    title,
    asset,
    level,
    age,
    source,
    evidence,
    impact,
    next,
    id: "INC-" + (1048 - i),
  }),
);
export const coverage = ["Reporting", "Delayed", "Unknown"] as const;
export type Asset = {
  name: string;
  state: (typeof coverage)[number];
  last: string;
  inventory: History;
};
const previewTime = Date.now();
function sampleHistory(index: number, gap: boolean, age: number): History {
  const at = (seconds: number) =>
    new Date(previewTime - seconds * 1000).toISOString();
  const source = String(index + 1);
  function reporting(): History["reporting"] {
    const opened = (seconds: number) => ({
      last_seen: at(seconds + 120),
      opened_at: at(seconds),
    });
    const closed = (
      seconds: number,
      resolution: "reporting" | "rotated" | "revoked",
    ) => ({
      ...opened(seconds + 480),
      closed_at: at(seconds),
      resolution,
    });
    switch (index) {
      case 1:
        return {
          gaps: [closed(7200, "reporting"), closed(18000, "reporting")],
          limited: false,
        };
      case 2:
        return { gaps: [closed(10800, "rotated")], limited: false };
      case 4:
        return { gaps: [opened(90000)], limited: false };
      case 5:
        return {
          gaps: [opened(age - 120), closed(14400, "reporting")],
          limited: false,
        };
      case 7:
        return {
          gaps: Array.from({ length: 10 }, (_, i) =>
            closed(7200 + i * 3600, "reporting"),
          ),
          limited: true,
        };
      case 125:
        return {
          gaps: [
            { ...opened(90000), closed_at: at(7200), resolution: "revoked" },
          ],
          limited: false,
        };
      case 127:
        return undefined;
      default:
        return { gaps: [], limited: false };
    }
  }
  function snapshot(
    offset: number,
    count: number,
    arch?: string,
    cpus?: number,
  ): Version {
    const first = offset + (count - 1) * 60;
    return {
      revision: String((index + 1) * 10000 - Math.floor(first / 60)),
      latest_revision: String((index + 1) * 10000 - Math.floor(offset / 60)),
      memory_total_mib: arch ? 8192 : undefined,
      memory_available_mib:
        arch && !(index === 6 && offset === age)
          ? offset === age && (index === 0 || index === 5)
            ? 512
            : 3072
          : undefined,
      spool_total_mib: 51200,
      spool_available_mib: index === 1 ? 2048 : 18432,
      first_observed: at(first),
      last_observed: at(offset),
      samples: count,
      linux_arch: arch,
      logical_cpus: cpus,
    };
  }
  const versions: Version[] = [];
  if (!gap) {
    const arch = index % 3 === 2 ? "arm64" : "amd64";
    const cpus = index % 2 === 0 ? 8 : 4;
    if (index === 0 || index === 5) {
      versions.push(
        snapshot(age, 12, arch, cpus),
        snapshot(age + 720, 48, arch, cpus / 2),
      );
    } else if (index === 2) {
      versions.push(
        snapshot(age, 25, arch, cpus),
        snapshot(age + 1500, 35, "amd64", cpus),
      );
    } else if (index === 3) {
      versions.push(snapshot(age, 5), snapshot(age + 300, 55, arch, cpus));
    } else versions.push(snapshot(age, 60, arch, cpus));
  }
  const latest = versions[0];
  const history = reporting();
  history?.gaps.forEach((gap, i) => {
    const key = (index + 1) * 100 + i;
    gap.opening_event_id = "ws1:1:1:gap.opened:" + key;
    if (gap.closed_at) gap.closure_event_id = "ws1:1:1:gap.closed:" + key;
  });
  function queueCounts(previous: boolean) {
    if (index === 3 && !previous) return {};
    if (index === 1)
      return previous
        ? { pending: 61, refused: "2", quarantined: "6" }
        : { pending: 67, refused: "3", quarantined: "8" };
    return {
      pending: age >= 120 ? (previous ? 64 : 85) : 0,
      refused: "0",
      quarantined: index === 2 && previous ? "5" : "0",
    };
  }
  const threshold = 10;
  function assess(total?: number, available?: number) {
    if (!total || available === undefined) return "unknown";
    if (age >= 120) return "stale";
    return available * 100 < total * threshold ? "low" : "ok";
  }
  return {
    versions,
    source,
    reporting: history,
    readings: gap ? undefined : index === 2 ? 0 : 7,
    coverage: latest?.latest_revision
      ? {
          revision: latest.latest_revision,
          freshness: age >= 120 ? "stale" : "recent",
          cpu: latest.linux_arch ? "present" : "missing",
          memory:
            latest.memory_total_mib === undefined
              ? "missing"
              : latest.memory_available_mib === undefined
                ? "partial"
                : "present",
          spool: "present",
        }
      : undefined,
    collector: {
      limited: false,
      samples: latest
        ? [0, 1].map((i) => ({
            revision: String(Number(latest.latest_revision) - i),
            observed_at: at(age + i * 60),
            received_at: at(age >= 120 && i === 0 ? 3 : age + i * 60 - 2),
            ...queueCounts(i === 1),
          }))
        : [],
    },
    prior_capacity: latest
      ? Array.from({ length: Math.min(latest.samples - 1, 10) }, (_, i) => ({
          revision: String(Number(latest.latest_revision) - i - 1),
          observed_at: at(age + (i + 1) * 60),
          memory_total_mib: latest.memory_total_mib,
          memory_available_mib: latest.memory_total_mib
            ? (index === 0 || index === 4) && i >= 2 && i <= 4
              ? 512
              : 3072
            : undefined,
          spool_total_mib: latest.spool_total_mib,
          spool_available_mib: index === 1 && i < 2 ? 2048 : 18432,
        }))
      : [],
    partial: false,
    assessment: {
      assessed_at: at(0),
      threshold_percent: threshold,
      memory: assess(latest?.memory_total_mib, latest?.memory_available_mib),
      spool: assess(latest?.spool_total_mib, latest?.spool_available_mib),
    },
  };
}
const known = [...new Set(incidents.map((i) => i.asset))];
export const assets: Asset[] = Array.from({ length: 128 }, (_, i) => {
  const name =
    known[i] ??
    ["api", "web", "jobs", "cache"][i % 4] +
      "-node-" +
      String(i + 1).padStart(3, "0");
  const gap = name === "db-replica-02" || i >= 125;
  const late = name === "queue-04" || (i >= 118 && i < 125);
  const age = late ? 660 : 10 + (i % 42);
  return {
    name,
    inventory: sampleHistory(i, gap, age),
    state: gap ? "Unknown" : late ? "Delayed" : "Reporting",
    last: gap ? "Unverified" : late ? "11 min ago" : age + " sec ago",
  };
});
export const modes = ["Last 24 hours", "Last 7 days", "Last 30 days"] as const;
export const samples = [
  22, 26, 20, 31, 28, 41, 35, 29, 33, 23, 26, 17, 21, 14, 19, 28, 25, 34, 30,
  46, 39, 49, 65, 50, 57, 41, 36, 43, 33, 29, 35, 24, 32, 27, 36, 46, 41, 57,
  51, 76, 62, 70, 58, 49, 53, 39, 44, 31, 36, 27, 34, 29, 23, 32, 27, 38, 36,
  53, 47, 61, 45, 40, 29, 34, 26, 32, 23, 29, 41, 35, 47, 42, 54,
];
export function series(period: number) {
  const count = [72, 56, 60][period];
  const unit = [20, 180, 720][period];
  return Array.from({ length: count }, (_, i) => {
    const n =
      period === 0
        ? samples[i]
        : samples[(i * 3 + period * 5) % samples.length];
    const eventCount = n * [5, 43, 170][period] + (i % 7);
    const start = new Date(Date.UTC(2026, 5, 1) - (count - i) * unit * 60000);
    return {
      time: start.toISOString().slice(5, 16).replace("T", " "),
      events: eventCount,
      flagged: Math.round(
        eventCount * (0.1 + samples[(i * 2 + 4) % samples.length] / 240),
      ),
    };
  });
}
export type Bucket = ReturnType<typeof series>[number];
export const format = (n: number) => n.toLocaleString("en-US");
