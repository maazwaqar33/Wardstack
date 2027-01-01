import type { Incident } from "./data";

export const domains = ["Host", "Application", "Network", "Identity"] as const;
export type Domain = (typeof domains)[number];
type Context = {
  workspace: string;
  location: string;
  asset: string;
  incident: string;
  from: number;
  to: number;
};
type Relation = "trigger" | "support" | "conflict" | "context" | "gap";
export type Observation = Omit<Context, "from" | "to"> & {
  domain: Domain;
  source: number;
  event: number;
  at: number;
  received: number;
  relation: Relation;
  entity: string;
  summary: string;
  basis: string;
};
export function correlate(scope: Context, input: Observation[]) {
  if (
    !Number.isSafeInteger(scope.from) ||
    !Number.isSafeInteger(scope.to) ||
    scope.to <= scope.from ||
    scope.to - scope.from > 86400000 ||
    input.length > 5000
  )
    throw Error("Invalid evidence window");
  const ids = new Set<string>();
  const rows: (Observation & { key: string; clockWarning: boolean })[] = [];
  for (const item of input) {
    if (
      item.workspace !== scope.workspace ||
      item.location !== scope.location ||
      item.asset !== scope.asset ||
      item.incident !== scope.incident
    )
      continue;
    if (
      !Number.isSafeInteger(item.at) ||
      !Number.isSafeInteger(item.received) ||
      item.at < 0 ||
      item.received < 0 ||
      !domains.includes(item.domain) ||
      !Number.isSafeInteger(item.source) ||
      item.source < 1 ||
      !Number.isSafeInteger(item.event) ||
      item.event < 1
    )
      throw Error("Invalid evidence");
    if (
      item.at < scope.from ||
      item.at >= scope.to ||
      item.received >= scope.to
    )
      continue;
    const key = item.domain + "/" + item.source + "/" + item.event;
    if (ids.has(key)) throw Error("Duplicate evidence reference");
    ids.add(key);
    rows.push({ ...item, key, clockWarning: item.received < item.at });
  }
  rows.sort(
    (a, b) =>
      a.at - b.at || a.received - b.received || a.key.localeCompare(b.key),
  );
  const contributing = rows.filter(
    (row) =>
      !row.clockWarning &&
      (row.relation === "trigger" || row.relation === "support"),
  );
  const sources = new Set(contributing.map((row) => row.domain));
  const missing = domains.filter(
    (domain) =>
      !rows.some((item) => item.domain === domain && item.relation !== "gap"),
  );
  const conflicts = rows.filter((row) => row.relation === "conflict").length;
  const uncertain = rows.some(
    (row) => row.clockWarning || row.relation === "gap",
  );
  const assessment = conflicts
    ? "Conflicting reports"
    : uncertain
      ? "Evidence incomplete"
      : sources.size > 1
        ? "Multiple supporting sources"
        : sources.size === 1
          ? "One supporting source"
          : "No supporting evidence";
  return { rows, missing, conflicts, assessment, domains: sources.size };
}

type Note = [Domain, number, number, Relation, string, string, string];
const context: Record<string, Note[]> = {
  "INC-1048": [
    [
      "Application",
      21,
      -210,
      "context",
      "Release 2.8.0",
      "Deployment completed for the API.",
      "The release register links this deployment to the asset. The record does not authorize a role change.",
    ],
    [
      "Network",
      33,
      -70,
      "context",
      "Gateway 33",
      "API traffic remained within the reported range.",
      "The gateway record names this application. Traffic volume cannot establish account permissions.",
    ],
    [
      "Host",
      12,
      18,
      "support",
      "Service account 12",
      "The local snapshot lists an administrative membership.",
      "An approved alias links the local service account to the directory identity.",
    ],
    [
      "Identity",
      9,
      29,
      "conflict",
      "Change record 41",
      "A separate change record lists a different maintenance window.",
      "The two reports disagree on the window. Confirm the effective time with the owner.",
    ],
  ],
  "INC-1047": [
    [
      "Application",
      23,
      -180,
      "context",
      "Transfer job 5",
      "A scheduled transfer started.",
      "The job is registered to this gateway. Its byte count is unavailable.",
    ],
    [
      "Host",
      15,
      -12,
      "support",
      "Network interface 2",
      "The host also reported higher outbound volume.",
      "An approved interface mapping ties the counter to this gateway.",
    ],
    [
      "Identity",
      8,
      13,
      "gap",
      "Transfer owner",
      "No corresponding operator record was provided.",
      "The transfer owner remains unconfirmed.",
    ],
  ],
  "INC-1046": [
    [
      "Application",
      25,
      -50,
      "support",
      "Sign-in service",
      "The application reported rejected sign-ins.",
      "The service record links these attempts to the same request group.",
    ],
    [
      "Network",
      33,
      -19,
      "context",
      "Gateway 33",
      "The service remained reachable.",
      "A reachability check cannot identify the reason for a rejected sign-in.",
    ],
  ],
  "INC-1045": [
    [
      "Application",
      21,
      -130,
      "context",
      "Deployment 31",
      "A deployment preceded the configuration change.",
      "The manifest references this host. Verify the changed configuration separately.",
    ],
  ],
  "INC-1044": [
    [
      "Network",
      33,
      -22,
      "gap",
      "Replica route",
      "No current route observation was supplied.",
      "Missing coverage prevents a reachability conclusion.",
    ],
  ],
  "INC-1043": [
    [
      "Host",
      12,
      -55,
      "support",
      "Local account 22",
      "The linked local account appears in the administrator group.",
      "The approved account mapping references this identity.",
    ],
  ],
  "INC-1042": [
    [
      "Application",
      21,
      20,
      "support",
      "API service",
      "The application reported a new process start.",
      "The service-to-host mapping matches this deployment.",
    ],
  ],
  "INC-1041": [
    [
      "Application",
      23,
      -32,
      "context",
      "Gateway service",
      "The scheduled renewal has no completion record.",
      "The service inventory references this certificate alias.",
    ],
  ],
  "INC-1040": [
    [
      "Application",
      25,
      -20,
      "support",
      "Queue worker",
      "The application reports a delivery backlog.",
      "The worker registry identifies the same queue.",
    ],
  ],
  "INC-1039": [
    [
      "Application",
      26,
      -95,
      "gap",
      "Backup job",
      "The job result is missing.",
      "The backup register links the expected run to this storage asset.",
    ],
  ],
  "INC-1038": [
    [
      "Application",
      21,
      15,
      "context",
      "Clock sample",
      "The collector received a timestamp ahead of its clock.",
      "Compare clocks before relying on event order.",
    ],
  ],
  "INC-1037": [
    [
      "Identity",
      8,
      -65,
      "gap",
      "Service owner",
      "No responsible owner accompanied the new service.",
      "The service register lacks a current owner alias.",
    ],
  ],
};

const anchor = Date.now();
export function sampleTimeline(item: Incident) {
  const triggered =
    anchor -
    Number.parseInt(item.age, 10) * (item.age.endsWith("hr") ? 3600000 : 60000);
  const scope = {
    workspace: "1",
    location: "1",
    incident: item.id,
    asset: item.asset,
    from: triggered - 300000,
    to: triggered + 60000,
  };
  const source = (
    { Host: 12, Identity: 8, Network: 33 } as Record<string, number>
  )[item.source];
  const notes: Note[] = [
    [
      item.source as Domain,
      source,
      0,
      "trigger",
      item.asset,
      item.evidence,
      "The original incident record references this asset and source.",
    ],
    ...(context[item.id] ?? []),
  ];
  const rows = notes.map(
    ([domain, source, offset, relation, entity, summary, basis], i) => {
      const at = triggered + offset * 1000;
      return {
        ...scope,
        domain,
        source,
        event: Number(item.id.slice(4)) * 10 + i,
        at,
        received: at + (item.id === "INC-1038" && i === 1 ? -12000 : 2000),
        entity,
        relation,
        summary,
        basis,
      };
    },
  );
  return { ...correlate(scope, rows), scope, triggered };
}
