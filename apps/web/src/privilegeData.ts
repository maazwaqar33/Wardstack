import { reasons, type View } from "./reviewData";
export type Key = { directory: string; identity: string; version: string };
export type Schedule = Key & {
  days: number;
  zone: string;
  flagged: boolean;
  due_at: string | null;
  ready: boolean;
};
export type Change = Key & {
  action: "start" | "confirm" | "flag" | "cancel" | "recheck";
  reason: string;
  days?: string;
  zone?: string;
};
export type Entry = Schedule & {
  changed_at: string;
  previous_due_at: string | null;
  reason: string;
  action: string;
};
export type Page = { items: Schedule[]; next: string };
export type Ledger = { items: Entry[]; more: boolean };
export type Reminder = {
  due: number;
  flagged: number;
  oldest_due: string | null;
  checked_at: string;
};
export const key = (v: Key) => v.directory + "/" + v.identity;
export const reasonText: Record<string, string> = {
  ...reasons,
  scheduled: "Schedule started",
  cancelled: "Schedule cancelled",
  follow_up: "Follow-up started",
};
export function zoned(value: string, zone: string) {
  try {
    return (
      new Date(value).toLocaleString(undefined, {
        timeZone: zone,
        dateStyle: "medium",
        timeStyle: "short",
      }) +
      " · " +
      zone
    );
  } catch {
    return new Date(value).toISOString() + " · Zone unavailable";
  }
}
type Demo = { rows: Schedule[]; history: Record<string, Entry[]> };
export function demoReviews(): Demo {
  const due_at = new Date(Date.now() - 3600000).toISOString();
  const row = {
    directory: "8",
    identity: "11",
    version: "1",
    days: 7,
    zone: "UTC",
    due_at,
    flagged: false,
    ready: true,
  };
  return {
    rows: [row],
    history: {
      [key(row)]: [
        {
          ...row,
          changed_at: due_at,
          previous_due_at: null,
          reason: "scheduled",
          action: "start",
        },
      ],
    },
  };
}
export function demoReminder(data: Demo): Reminder {
  const due = data.rows.flatMap((row) =>
    row.ready && row.due_at ? [row.due_at] : [],
  );
  return {
    due: due.length,
    flagged: data.rows.filter((row) => row.flagged).length,
    oldest_due: due.sort()[0] ?? null,
    checked_at: new Date().toISOString(),
  };
}
export function demoLedger(data: Demo, id: string, before?: string): Ledger {
  const changes = data.history[id] ?? [];
  const offset = before
    ? changes.findIndex((entry) => entry.version === before) + 1
    : 0;
  return {
    items: changes.slice(offset, offset + 20),
    more: changes.length > offset + 20,
  };
}
export function demoPage(data: Demo, view: View, after?: string): Page {
  const all = data.rows.filter(
    (item) => view === "all" || (view === "due" ? item.ready : item.flagged),
  );
  const offset = after ? all.findIndex((item) => key(item) === after) + 1 : 0;
  const items = all.slice(offset, offset + 25);
  return { items, next: offset + 25 < all.length ? key(items[24]) : "" };
}
// Simulate the calendar cadence locally for sample records only.
function dueDate(now: Date, days: number, zone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    hourCycle: "h23",
    minute: "numeric",
  });
  function wall(instant: Date) {
    const p = Object.fromEntries(
      formatter
        .formatToParts(instant)
        .map((part) => [part.type, Number(part.value)]),
    );
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  const local = new Date(wall(now));
  local.setUTCHours(12, 0, 0, 0);
  if (days === -1) {
    const day = local.getUTCDate();
    local.setUTCMonth(local.getUTCMonth() + 2, 0);
    local.setUTCDate(Math.min(day, local.getUTCDate()));
  } else local.setUTCDate(local.getUTCDate() + days);
  let next = new Date(local);
  for (let i = 0; i < 3; i++) next = new Date(+next + (+local - wall(next)));
  return next.toISOString();
}
export function demoSave(data: Demo, input: Change): Demo {
  const id = key(input),
    prior = data.rows.find((item) => key(item) === id);
  if ((prior?.version ?? "0") !== input.version) throw Error("conflict");
  const now = new Date();
  const { directory, identity, action, reason } = input;
  const days = Number(input.days ?? prior?.days);
  const zone = input.zone ?? prior!.zone;
  const ready = action === "start" || action === "recheck";
  const due_at = ready
    ? now.toISOString()
    : action === "cancel"
      ? null
      : dueDate(now, days, zone);
  const flagged =
    action === "flag" || (action !== "confirm" && !!prior?.flagged);
  const row = {
    directory,
    identity,
    version: String(Number(input.version) + 1),
    days,
    zone,
    due_at,
    flagged,
    ready,
  };
  const entry = {
    ...row,
    reason,
    action,
    previous_due_at: prior?.due_at ?? null,
    changed_at: now.toISOString(),
  };
  return {
    rows: [row, ...data.rows.filter((item) => key(item) !== id)],
    history: { ...data.history, [id]: [entry, ...(data.history[id] ?? [])] },
  };
}
