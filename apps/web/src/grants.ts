// The local comparison format deliberately excludes names, paths and key material.
export type Scope = { workspace: string; location: string };
type Account = {
  id: string;
  kind: string;
  status: string;
  admin: string;
  keys: number;
  groups: Set<string>;
};
type Snapshot = Scope & {
  source: string;
  time: string;
  complete: boolean;
  accounts: Map<string, Account>;
};
export type Change = {
  id: string;
  summary: string;
  details: string[];
  elevated: boolean;
  uncertain: boolean;
};
export const maxSize = 1024 * 1024;
const invalid = () => new Error("Invalid snapshot");
const id = (value: string) =>
  /^[1-9][0-9]{0,19}$/.test(value) && BigInt(value) <= 18446744073709551615n;

export { id as validAlias };

export function parseSnapshot(text: string, scope: Scope): Snapshot {
  if (text.length > maxSize || !/^[a-zA-Z0-9,:|.\r\n-]+$/.test(text))
    throw invalid();
  const lines = text.replaceAll("\r\n", "\n").replace(/\n$/, "").split("\n");
  const header = lines.shift()!.split(",");
  const [format, workspace, location, source, time, coverage, count] = header;
  if (
    header.length !== 7 ||
    format !== "WSA1" ||
    ![workspace, location, source].every(id) ||
    workspace !== scope.workspace ||
    location !== scope.location ||
    !/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(time) ||
    !Number.isFinite(Date.parse(time)) ||
    new Date(time).toISOString() !== time.replace("Z", ".000Z") ||
    !["complete", "partial"].includes(coverage) ||
    count !== String(lines.length) ||
    lines.length > 5000
  )
    throw invalid();
  const accounts = new Map<string, Account>();
  for (const line of lines) {
    const fields = line.split(",");
    const [alias, kind, status, admin, keyCount, groupIDs] = fields;
    if (
      fields.length !== 6 ||
      !id(alias) ||
      accounts.has(alias) ||
      !["person", "service"].includes(kind) ||
      !["enabled", "locked", "unknown"].includes(status) ||
      !["yes", "no", "unknown"].includes(admin) ||
      !/^(0|[1-9]\d{0,3})$/.test(keyCount)
    )
      throw invalid();
    const groups = groupIDs === "-" ? [] : groupIDs.split("|");
    if (
      groups.length > 64 ||
      !groups.every(id) ||
      new Set(groups).size !== groups.length
    )
      throw invalid();
    accounts.set(alias, {
      id: alias,
      kind,
      status,
      admin,
      keys: Number(keyCount),
      groups: new Set(groups),
    });
  }
  return {
    workspace,
    location,
    source,
    time,
    complete: coverage === "complete",
    accounts,
  };
}

function membership(before: Set<string>, after: Set<string>) {
  return Array.from(before).filter((group) => !after.has(group));
}

export function compare(before: string, after: string, scope: Scope) {
  return compareSnapshots(
    parseSnapshot(before, scope),
    parseSnapshot(after, scope),
  );
}

export function compareSnapshots(
  a: Snapshot,
  b: Snapshot,
  adminGroups?: Set<string>,
) {
  if (
    a.workspace !== b.workspace ||
    a.location !== b.location ||
    a.source !== b.source ||
    a.time >= b.time
  )
    throw invalid();
  const items: Change[] = [];
  const ids = new Set([...a.accounts.keys(), ...b.accounts.keys()]);
  for (const id of ids) {
    const prev = a.accounts.get(id),
      next = b.accounts.get(id);
    const account = next ?? prev!;
    const details: string[] = [];
    let summary = "Changed";
    let elevated = false;
    let uncertain = account.status === "unknown" || account.admin === "unknown";
    if (!prev || !next) {
      const confirmed = prev ? b.complete : a.complete;
      uncertain ||= !confirmed;
      summary = prev
        ? confirmed
          ? "Removed"
          : "Missing from partial snapshot"
        : confirmed
          ? "Added"
          : "Earlier coverage incomplete";
      elevated = !!next && next.admin === "yes" && confirmed;
      details.push(
        (prev ? "Previous" : "Current") +
          " · " +
          account.kind +
          " · " +
          account.status,
        "Admin · " + account.admin,
        "Key count · " + account.keys,
        "Groups · " + (Array.from(account.groups).join(", ") || "None"),
      );
    } else {
      const added = membership(next.groups, prev.groups);
      const removed = membership(prev.groups, next.groups);
      if (prev.kind !== next.kind)
        details.push("Type · " + prev.kind + " → " + next.kind);
      if (prev.status !== next.status)
        details.push("Status · " + prev.status + " → " + next.status);
      if (prev.admin !== next.admin)
        details.push("Admin · " + prev.admin + " → " + next.admin);
      if (prev.keys !== next.keys)
        details.push("Key count · " + prev.keys + " → " + next.keys);
      if (added.length) details.push("Groups added · " + added.join(", "));
      if (removed.length)
        details.push("Groups removed · " + removed.join(", "));
      if (!details.length) continue;
      elevated = prev.admin === "no" && next.admin === "yes";
      uncertain ||= prev.admin === "unknown" || prev.status === "unknown";
    }
    if (adminGroups) {
      const memberships = (entry?: Account) =>
        entry
          ? [...entry.groups]
              .filter((group) => adminGroups.has(group))
              .sort()
              .join(", ") || "None"
          : "Unobserved";
      const before = memberships(prev),
        after = memberships(next);
      if (
        before !== after &&
        ((before !== "None" && prev) || (after !== "None" && next))
      )
        details.unshift("Administrative groups · " + before + " → " + after);
    }
    items.push({ id, summary, details, elevated, uncertain });
  }
  items.sort(
    (l, r) =>
      Number(r.elevated) - Number(l.elevated) ||
      l.id.length - r.id.length ||
      l.id.localeCompare(r.id),
  );
  return {
    source: b.source,
    from: a.time,
    to: b.time,
    partial: !a.complete || !b.complete,
    unknown: Array.from(b.accounts.values()).filter(
      (v) => v.admin === "unknown" || v.status === "unknown",
    ).length,
    current: b.accounts.size,
    items,
  };
}
