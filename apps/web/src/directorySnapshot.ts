import { maxSize, parseSnapshot, validAlias, type Scope } from "./grants";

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

export function reconcileSources(
  scope: Sources,
  directoryText: string,
  localText: string,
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
    directoryAt: directory.time,
    localAt: local.time,
    directory: scope.directory,
    local: scope.local,
    partial: !directory.complete || !local.complete,
    rows,
  };
}
