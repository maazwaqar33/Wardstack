import {
  compareSnapshots,
  maxSize,
  parseSnapshot,
  validAlias,
  type Scope,
  type Change,
} from "./grants";

type Sources = Scope & { directory: string; local: string };
type Identity = {
  alias: string;
  account: string;
  kind: string;
  status: string;
  owner: string;
};
const invalid = () => new Error("Invalid identity snapshot");

// Explicit source-specific links only. Equal aliases across systems carry no meaning.
export function readDirectory(text: string, scope: Sources) {
  if (
    !text.length ||
    text.length > maxSize ||
    !/^[a-zA-Z0-9,:.\r\n-]+$/.test(text)
  )
    throw invalid();
  const lines = text.replaceAll("\r\n", "\n").replace(/\n$/, "").split("\n");
  const header = lines.shift()!.split(",");
  const [format, workspace, location, directory, local, time, coverage, count] =
    header;
  if (
    header.length !== 8 ||
    format !== "WSD1" ||
    ![workspace, location, directory, local].every(validAlias) ||
    directory === local ||
    workspace !== scope.workspace ||
    location !== scope.location ||
    directory !== scope.directory ||
    local !== scope.local ||
    !/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(time) ||
    !Number.isFinite(Date.parse(time)) ||
    new Date(time).toISOString() !== time.replace("Z", ".000Z") ||
    !["complete", "partial"].includes(coverage) ||
    count !== String(lines.length) ||
    lines.length > 5000
  )
    throw invalid();
  const identities = new Map<string, Identity>();
  const linked = new Set<string>();
  for (const line of lines) {
    const fields = line.split(",");
    const [alias, account, kind, status, owner] = fields;
    if (
      fields.length !== 5 ||
      !validAlias(alias) ||
      identities.has(alias) ||
      (account !== "-" && (!validAlias(account) || linked.has(account))) ||
      !["person", "service"].includes(kind) ||
      !["enabled", "locked", "unknown"].includes(status) ||
      (owner !== "-" && !validAlias(owner))
    )
      throw invalid();
    if (account !== "-") linked.add(account);
    identities.set(alias, { alias, account, kind, status, owner });
  }
  return { time, complete: coverage === "complete", identities, linked };
}

type Previous = { directory: string; local: string; adminGroups: string };

function compareHistory(
  scope: Sources,
  directory: ReturnType<typeof readDirectory>,
  local: ReturnType<typeof parseSnapshot>,
  previous: Previous,
) {
  const earlier = readDirectory(previous.directory, scope);
  if (earlier.time >= directory.time) throw invalid();
  const aliases = previous.adminGroups.split(",").map((group) => group.trim());
  const groups = new Set(aliases);
  if (
    !aliases.every(validAlias) ||
    aliases.length > 64 ||
    groups.size !== aliases.length
  )
    throw invalid();
  const accounts = compareSnapshots(
    parseSnapshot(previous.local, scope),
    local,
    groups,
  );
  const identities: Change[] = [];
  for (const id of new Set([
    ...earlier.identities.keys(),
    ...directory.identities.keys(),
  ])) {
    const from = earlier.identities.get(id),
      to = directory.identities.get(id);
    const observed = to ?? from!;
    const details: string[] = [];
    let summary = observed.kind + " changed";
    let uncertain = false;
    if (!from || !to) {
      uncertain = from ? !directory.complete : !earlier.complete;
      summary = uncertain
        ? "Incomplete directory coverage"
        : from
          ? "No longer listed"
          : "Newly listed";
      details.push(
        (from ? "Previous" : "Current") +
          " · " +
          observed.kind +
          " · " +
          observed.status +
          " · Local " +
          observed.account +
          " · Owner " +
          observed.owner,
      );
    } else {
      for (const [key, label] of [
        ["owner", "Owner"],
        ["account", "Local link"],
        ["status", "Status"],
        ["kind", "Type"],
      ] as const) {
        if (from[key] !== to[key])
          details.push(label + " · " + from[key] + " → " + to[key]);
      }
      if (!details.length) continue;
    }
    uncertain ||= [from, to].some(
      (item) =>
        item &&
        (item.account === "-" ||
          item.owner === "-" ||
          item.status === "unknown"),
    );
    identities.push({ id, details, summary, uncertain, elevated: false });
  }
  return {
    directoryFrom: earlier.time,
    localFrom: accounts.from,
    adminGroups: aliases,
    partial: accounts.partial || !earlier.complete || !directory.complete,
    rows: [
      ...identities.map((item) => ({ ...item, source: "Directory" })),
      ...accounts.items.map((item) => ({ ...item, source: "Local" })),
    ],
  };
}

export function reconcileSources(
  scope: Sources,
  directoryText: string,
  localText: string,
  previous?: Previous,
) {
  const directory = readDirectory(directoryText, scope);
  const local = parseSnapshot(localText, scope);
  if (local.source !== scope.local) throw invalid();
  const rows = [];
  for (const identity of directory.identities.values()) {
    const account = local.accounts.get(identity.account);
    const notes: string[] = [];
    if (identity.owner === "-") notes.push("Owner unknown");
    if (identity.account === "-") notes.push("No local link supplied");
    else if (!account)
      notes.push(
        local.complete ? "Linked account missing" : "Local coverage incomplete",
      );
    if (account && account.kind !== identity.kind)
      notes.push("Account type differs");
    if (identity.status === "unknown" || account?.status === "unknown")
      notes.push("Status unknown");
    else if (account && account.status !== identity.status)
      notes.push("Status differs");
    rows.push({
      alias: identity.alias,
      account: identity.account,
      owner: identity.owner,
      kind: identity.kind,
      directoryStatus: identity.status,
      localStatus: account?.status,
      notes,
    });
  }
  for (const account of local.accounts.values()) {
    if (directory.linked.has(account.id)) continue;
    rows.push({
      alias: "-",
      account: account.id,
      owner: "-",
      kind: account.kind,
      directoryStatus: undefined,
      localStatus: account.status,
      notes: [
        directory.complete
          ? "No directory link"
          : "Directory coverage incomplete",
      ],
    });
  }
  rows.sort((a, b) => Number(!!b.notes.length) - Number(!!a.notes.length));
  return {
    history: previous
      ? compareHistory(scope, directory, local, previous)
      : undefined,
    directoryAt: directory.time,
    localAt: local.time,
    directory: scope.directory,
    local: scope.local,
    partial: !directory.complete || !local.complete,
    rows,
  };
}
