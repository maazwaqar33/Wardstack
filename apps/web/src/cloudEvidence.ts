import {
  alias,
  optional,
  inRange,
  code,
  numberField,
  readReport,
  reject,
  type ReportScope,
} from "./reviewExport";
import { assessment } from "./cloudGuidance";

export const cloudRules = {
  network: "Network configuration",
  audit: "Audit coverage",
  privilege: "Identity scope",
  verification: "Identity verification",
  storage: "Storage access",
  encryption: "Encryption",
  schedule: "Backup schedule",
  retention: "Backup retention",
  copy: "Independent copy",
  recovery: "Recovery key availability",
};
type Check = keyof typeof cloudRules;
const profiles = {
  network: ["network", "audit"],
  identity: ["privilege", "verification", "audit"],
  storage: ["storage", "encryption", "audit"],
  backup: ["schedule", "retention", "copy", "recovery", "encryption"],
} as const satisfies Record<string, readonly Check[]>;
type Profile = keyof typeof profiles;
type Target = { region: string; resource: string; profile: Profile };
const states = ["aligned", "different", "unknown", "unsupported"] as const;
type Observation = {
  at: string;
  value: (typeof states)[number];
  previous: (typeof states)[number];
  owner: string | null;
  exception: boolean | null;
  review?: ReturnType<typeof assessment>;
};
export function cloudScope(value: string) {
  const targets = new Map<string, Target>();
  for (const text of value.split(",")) {
    const [region, resource, profile, ...extra] = text.trim().split(":");
    const id = region + "/" + resource;
    if (
      extra.length ||
      targets.size >= 100 ||
      targets.has(id) ||
      !Object.hasOwn(profiles, profile)
    )
      reject();
    targets.set(id, {
      region: alias(region),
      resource: alias(resource),
      profile: profile as Profile,
    });
  }
  return targets;
}
export function readCloud(
  text: string,
  scope: ReportScope,
  account: string,
  targets: Map<string, Target>,
  hours: string,
  now: number,
) {
  const detailed = text.startsWith("WCL2,");
  const { fields, lines, ...period } = readReport(
    text,
    scope,
    detailed ? "WCL2" : "WCL1",
  );
  const age = numberField(hours, 8760);
  if (
    fields.length !== 2 ||
    fields[0] !== "aws" ||
    alias(fields[1]) !== account ||
    !age ||
    Date.parse(period.to) > now
  )
    reject();
  const expected = new Map<string, Target & { check: Check }>();
  for (const [id, target] of targets) {
    for (const check of profiles[target.profile])
      expected.set(id + "/" + check, { ...target, check });
  }
  const observations = new Map<string, Observation>();
  for (const line of lines) {
    const [
      region,
      resource,
      check,
      at,
      value,
      previous,
      owner,
      exception,
      ...extra
    ] = line.split(",");
    const id = [region, resource, check].join("/");
    if (
      (!detailed && extra.length) ||
      !expected.has(id) ||
      observations.has(id)
    )
      reject();
    const status = code(exception, ["yes", "no", "unknown"]);
    const reported = status === "unknown" ? null : status === "yes";
    const riskOwner = optional(owner);
    observations.set(id, {
      at: inRange(at, period),
      value: code(value, states),
      previous: code(previous, states),
      owner: riskOwner,
      exception: reported,
      review: detailed
        ? assessment(extra, reported, riskOwner, now)
        : undefined,
    });
  }
  const rows = Array.from(expected, ([id, target]) => {
    const evidence = observations.get(id);
    const stale = !!evidence && now - Date.parse(evidence.at) >= age * 3600000;
    const coverage = !evidence
      ? "Missing"
      : evidence.value === "unsupported"
        ? "Unsupported"
        : evidence.value === "unknown"
          ? "Unknown"
          : stale
            ? "Stale"
            : "Current";
    const drift =
      evidence?.value === "different" && evidence.previous === "aligned";
    const difference = evidence?.value === "different";
    const review = evidence?.review;
    const corroborated =
      review?.status === "completed" &&
      coverage === "Current" &&
      evidence?.value === "aligned" &&
      evidence.at > review.target!;
    const gaps =
      coverage !== "Current" ||
      !evidence?.owner ||
      evidence.exception === null ||
      !review ||
      review.status === "unknown";
    const attention =
      !!review?.overdue ||
      !!review?.waiver?.expired ||
      (review?.status === "completed" && !corroborated) ||
      (difference && !review?.waiver && review?.status !== "planned");
    return {
      ...target,
      id,
      evidence,
      stale,
      coverage,
      drift,
      difference,
      gaps,
      attention,
      corroborated,
    };
  });
  rows.sort(
    (a, b) =>
      Number(b.drift) - Number(a.drift) ||
      Number(b.difference) - Number(a.difference) ||
      Number(b.gaps) - Number(a.gaps),
  );
  return { ...period, account, age, asOf: new Date(now).toISOString(), rows };
}
export function sampleCloud() {
  const now = Date.now();
  const at = (hours: number) =>
    new Date(now - hours * 3600000).toISOString().replace(/\.\d{3}Z$/, "Z");
  return readCloud(
    [
      "WCL2,1,1,71," + at(72) + "," + at(0) + ",partial,11,aws,7",
      "1,5,network," +
        at(1) +
        ",different,aligned,24,no,101,planned," +
        at(6) +
        ",-,-,-",
      "1,5,audit," +
        at(1) +
        ",aligned,aligned,24,no,102,completed," +
        at(2) +
        ",-,-,-",
      "1,6,privilege," +
        at(8) +
        ",different,different,23,yes,103,open,-,81,27," +
        at(1),
      "1,6,verification," +
        at(2) +
        ",unknown,aligned,-,unknown,104,unknown,-,-,-,-",
      "1,6,audit," + at(2) + ",aligned,aligned,23,no,105,open,-,-,-,-",
      "2,7,storage," +
        at(36) +
        ",aligned,unknown,24,no,106,completed," +
        at(40) +
        ",-,-,-",
      "2,7,encryption," + at(3) + ",aligned,unknown,24,no,107,open,-,-,-,-",
      "2,8,schedule," + at(2) + ",aligned,aligned,24,no,108,open,-,-,-,-",
      "2,8,retention," + at(2) + ",aligned,aligned,24,no,109,open,-,-,-,-",
      "2,8,copy," +
        at(2) +
        ",different,aligned,24,no,110,completed," +
        at(4) +
        ",-,-,-",
      "2,8,recovery," +
        at(2) +
        ",unsupported,unknown,24,unknown,111,unknown,-,-,-,-",
    ].join("\n"),
    { workspace: "1", location: "1", source: "71" },
    "7",
    cloudScope("1:5:network,1:6:identity,2:7:storage,2:8:backup"),
    "24",
    now,
  );
}
