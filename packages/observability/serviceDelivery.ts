import type { ServiceChange } from "./serviceAlerts.ts";

// A preview represents a single project, environment, release selection,
// path and rule. Never reuse its local episode keys as delivery IDs.
export type SampleRoute = "available" | "retry" | "offline";
export function previewDelivery(
  changes: readonly ServiceChange[],
  route: SampleRoute,
) {
  if (
    !["available", "retry", "offline"].includes(route) ||
    changes.length > 20000
  )
    throw Error("Invalid delivery preview");
  const seen = new Map<string, number>();
  const open = new Map<string, boolean>();
  let duplicate = 0,
    delivered = 0,
    failed = 0,
    suppressed = 0,
    attempts = 0,
    last = -1;
  const receipts = [];
  for (const { metric, action, at, openedAt } of changes) {
    if (
      !["latency", "failure"].includes(metric) ||
      !["open", "recover"].includes(action) ||
      !Number.isSafeInteger(at) ||
      !Number.isSafeInteger(openedAt) ||
      openedAt < 0 ||
      (action === "open" ? at !== openedAt : at <= openedAt)
    )
      throw Error("Invalid alert change");
    const episode = metric + "/" + openedAt;
    const key = episode + "/" + action;
    if (seen.has(key)) {
      if (seen.get(key) !== at) throw Error("Conflicting alert replay");
      duplicate++;
      continue;
    }
    if (at < last) throw Error("Unordered alert changes");
    last = at;
    seen.set(key, at);
    const eligible = action === "open" || open.get(episode) === true;
    const tries = !eligible ? 0 : route === "available" ? 1 : 2;
    const accepted = eligible && route !== "offline";
    if (action === "open") open.set(episode, accepted);
    else open.delete(episode);
    attempts += tries;
    if (!eligible) suppressed++;
    else if (accepted) delivered++;
    else failed++;
    receipts.push({
      metric,
      action,
      at,
      attempts: tries,
      result: !eligible ? "suppressed" : accepted ? "delivered" : "failed",
    });
  }
  return { attempts, delivered, failed, suppressed, duplicate, receipts };
}
