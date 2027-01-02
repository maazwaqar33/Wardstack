import { issueQuery, issueSelection } from "./issueQuery.mjs";
// Optional Node adapter. A host-supplied transport decides where records go.
// The app thread never opens a database or waits for a disk operation.
import { Worker } from "node:worker_threads";
import { randomBytes } from "node:crypto";
import { capturePolicy, projectMonitor, parseIssueID } from "./index.ts";
import { deliveryHealth } from "./health.ts";

const unavailable = () => new Error("Telemetry journal unavailable");

async function journal(
  { path, project, environment, source, key, policy, quota },
  role,
) {
  const worker = new Worker(new URL("./journal.mjs", import.meta.url), {
    workerData: {
      path,
      project,
      environment,
      source,
      key,
      policy,
      role,
      quota: role === "receiver" ? quota : undefined,
    },
  });
  const calls = new Map();
  let ticket = 0;
  let stopped = false;
  function stop() {
    stopped = true;
    for (const call of calls.values()) call.reject(unavailable());
    calls.clear();
  }
  worker.on("error", stop);
  worker.on("exit", stop);
  worker.on("message", ({ ticket, failed, value }) => {
    const call = calls.get(ticket);
    if (!call) return;
    calls.delete(ticket);
    if (failed) call.reject(unavailable());
    else call.resolve(value);
  });
  const count = await new Promise((resolve, reject) =>
    calls.set(0, { resolve, reject }),
  );
  function send(op, fields = {}) {
    return new Promise((resolve, reject) => {
      if (stopped || (op !== "close" && calls.size >= 132)) throw unavailable();
      const id = ++ticket;
      calls.set(id, { resolve, reject });
      try {
        worker.postMessage({ ticket: id, op, ...fields });
      } catch {
        calls.delete(id);
        reject(unavailable());
      }
    });
  }
  let closing;
  function close() {
    if (!closing) {
      closing = send("close").finally(() => worker.terminate());
      stopped = true;
    }
    return closing;
  }
  return { count, send, close, available: () => !stopped };
}

const bounded = (line) =>
  typeof line === "string" && line.length <= 2049 && line.endsWith("\n");

function snapshot(config) {
  const policy = capturePolicy(config);
  Object.freeze(policy.kinds);
  return Object.freeze(policy);
}

function grant(decide) {
  try {
    const actor = decide();
    if (Number.isSafeInteger(actor) && actor > 0 && actor <= 65535)
      return actor;
    if (actor instanceof Promise) actor.catch(() => {});
  } catch {
    // Keep host errors and identity details out of journal diagnostics.
  }
  throw unavailable();
}

// Each grant is synchronous and specific to the current host operation.
// Never accept a policy, service or operator identity from a record.
export async function openInbox(options, authorize, access = {}) {
  const policy = snapshot(options.policy);
  const reviewer = (action) => grant(() => authorize?.(action, policy));
  const db = await journal({ ...options, policy }, "receiver");
  let changing = false,
    lastAssignment = null,
    expiry;
  function forgetAssignment() {
    clearTimeout(expiry);
    lastAssignment = null;
  }
  let summarizing = false;
  let stored = 0,
    duplicates = 0,
    rejected = 0,
    limited = 0;
  const inbox = {
    async receive(record) {
      try {
        const { id, line } = record;
        if (
          typeof id !== "string" ||
          !/^[a-f0-9]{32}$/.test(id) ||
          !bounded(line) ||
          grant(() => access.receive?.(policy)) !== policy.service
        )
          throw unavailable();
        const result = await db.send("put", { id, line });
        if (result === "stored") stored++;
        else if (result === "duplicate") duplicates++;
        else {
          if (result === "full") limited++;
          throw unavailable();
        }
        return id;
      } catch {
        rejected++;
        return null;
      }
    },
    async issueWorkload() {
      if (summarizing) throw unavailable();
      summarizing = true;
      try {
        const actor = reviewer("read");
        let total = null,
          after = 0,
          version = null;
        for (let page = 0; page < 50; page++) {
          const part = await db.send("issueWorkload", {
            after,
            actor,
            expected: version,
          });
          if (reviewer("read") !== actor) throw unavailable();
          if (total === null) total = part.counts;
          else
            for (const key of Object.keys(total))
              total[key] += part.counts[key];
          if (part.next === null) return total;
          version = part.version;
          after = part.next;
        }
        throw unavailable();
      } finally {
        summarizing = false;
      }
    },
    async issueGroup(id, cursor = null) {
      const actor = reviewer("read");
      if (!parseIssueID(id)) throw unavailable();
      let page = null;
      if (cursor !== null) {
        if (
          !cursor ||
          typeof cursor !== "object" ||
          Array.isArray(cursor) ||
          Object.keys(cursor).length !== 4 ||
          !["requested", "primary", "version", "after"].every((k) =>
            Object.hasOwn(cursor, k),
          )
        )
          throw unavailable();
        const { requested, primary, version, after } = cursor;
        if (
          requested !== id ||
          !parseIssueID(primary) ||
          !Number.isSafeInteger(version) ||
          version < 1 ||
          !Number.isSafeInteger(after) ||
          after < 1
        )
          throw unavailable();
        page = { requested, primary, version, after };
      }
      const result = await db.send("issueGroup", { id, cursor: page });
      if (reviewer("read") !== actor) throw unavailable();
      return result;
    },
    async queryIssues(input = {}) {
      const actor = reviewer("read");
      const result = await db.send("queryIssues", {
        filters: issueQuery(input),
        actor,
      });
      if (reviewer("read") !== actor) throw unavailable();
      return result;
    },
    async issues(after = 0) {
      reviewer("read");
      return db.send("issues", { after });
    },
    async previewMerge(source, target) {
      const selection = issueSelection([source, target]);
      const actor = reviewer("read");
      if (reviewer("merge") !== actor) throw unavailable();
      const result = await db.send("previewMerge", { selection });
      if (reviewer("read") !== actor || reviewer("merge") !== actor)
        throw unavailable();
      return result;
    },
    async assignIssues(input, assignee) {
      const selection = issueSelection(input);
      if (
        assignee !== null &&
        (!Number.isSafeInteger(assignee) || assignee < 1 || assignee > 65535)
      )
        throw unavailable();
      if (changing) throw unavailable();
      changing = true;
      try {
        const actor = reviewer("read");
        if (grant(() => authorize?.("assign", policy, assignee)) !== actor)
          throw unavailable();
        const { items, changed, previous } = await db.send("assignIssues", {
          selection,
          actor,
          assignee,
        });
        const receipt = { items, changed };
        if (changed && db.available()) {
          forgetAssignment();
          lastAssignment = {
            actor,
            receipt,
            previous,
            assignee,
            expires: Date.now() + 300000,
          };
          expiry = setTimeout(forgetAssignment, 300000);
          expiry.unref();
        }
        return receipt;
      } finally {
        changing = false;
      }
    },
    async undoAssignment(receipt) {
      const prior = lastAssignment;
      if (
        changing ||
        !prior ||
        prior.receipt !== receipt ||
        Date.now() >= prior.expires
      )
        throw unavailable();
      changing = true;
      try {
        const actor = reviewer("read");
        if (actor !== prior.actor) throw unavailable();
        for (const owner of new Set(prior.previous.map((item) => item.owner))) {
          if (grant(() => authorize?.("assign", policy, owner)) !== actor)
            throw unavailable();
        }
        if (prior !== lastAssignment || Date.now() >= prior.expires)
          throw unavailable();
        forgetAssignment();
        return await db.send("restoreAssignment", {
          actor,
          selection: prior.previous,
          assignee: prior.assignee,
          expires: prior.expires,
        });
      } finally {
        changing = false;
      }
    },
    async decide({ id, version, action, value, targetVersion }) {
      if (
        !["assign", "note", "resolve", "reopen", "merge"].includes(action) ||
        typeof id !== "string" ||
        id.length > 64 ||
        !Number.isSafeInteger(version) ||
        (action === "assign" &&
          value !== null &&
          (!Number.isSafeInteger(value) || value < 1 || value > 65535)) ||
        (targetVersion !== undefined && !Number.isSafeInteger(targetVersion)) ||
        (value != null &&
          !Number.isInteger(value) &&
          !(typeof value === "string" && value.length <= 64))
      )
        throw unavailable();
      // Only assignment needs a target alias for membership checks. Other
      // decisions keep the existing two-argument callback contract.
      const actor =
        action === "assign"
          ? grant(() => authorize?.(action, policy, value))
          : reviewer(action);
      return db.send("decide", {
        decision: { id, version, actor, action, value, targetVersion },
      });
    },
    async read(after = 0) {
      if (!Number.isSafeInteger(after) || after < 0) throw unavailable();
      grant(() => access.read?.(policy));
      return db.send("read", { after });
    },
    async expireBefore(cutoff) {
      if (!Number.isSafeInteger(cutoff) || cutoff <= 0 || cutoff > Date.now())
        throw unavailable();
      grant(() => access.expire?.(policy, cutoff));
      return db.send("expire", { cutoff });
    },
    async capacity() {
      grant(() => access.capacity?.(policy));
      return db.send("capacity");
    },
    counts: () => ({
      stored,
      duplicates,
      rejected,
      limited,
      available: db.available(),
    }),
    close() {
      comparisons.delete(inbox);
      forgetAssignment();
      return db.close();
    },
  };
  comparisons.set(inbox, { policy, reviewer, db });
  return inbox;
}

// Only handles opened here can participate. Never accept a caller-supplied
// deployment description, an actor number or an arbitrary reader function.
const comparisons = new WeakMap();

export async function compareInboxIssue(inboxes, id) {
  const group = parseIssueID(id);
  if (
    !group ||
    !Array.isArray(inboxes) ||
    inboxes.length < 2 ||
    inboxes.length > 8
  )
    throw unavailable();
  const readers = [];
  const versions = new Set();
  const length = inboxes.length;
  for (let index = 0; index < length; index++) {
    const source = comparisons.get(inboxes[index]);
    if (!source) throw unavailable();
    const policy = source.policy;
    const scope = readers[0]?.policy ?? policy;
    if (
      !policy.kinds.includes("error") ||
      policy.runtime !== group.runtime ||
      policy.project !== scope.project ||
      policy.service !== scope.service ||
      policy.environment !== scope.environment ||
      versions.has(policy.release)
    )
      throw unavailable();
    versions.add(policy.release);
    readers.push(source);
  }
  const actor = readers[0].reviewer("read");
  function check() {
    for (const reader of readers) {
      if (!reader.db.available() || reader.reviewer("read") !== actor)
        throw unavailable();
    }
  }
  check();
  const rows = await Promise.all(
    readers.map(async ({ db, policy }) => ({
      release: policy.release,
      issue: await db.send("issueSnapshot", { id }),
    })),
  );
  check();
  const found = rows.filter((row) => row.issue !== null);
  const different = (field) =>
    new Set(found.map((row) => row.issue[field])).size > 1;
  const divergent = found.length > 1 && different("primary");
  const comparable = found.length > 1 && !divergent;
  return {
    rows,
    missing: rows.length - found.length,
    divergent,
    stateDiffers: comparable ? different("state") : null,
    ownerDiffers: comparable ? different("assignee") : null,
  };
}

// One lifecycle for approved Node capture, queued work and delivery retries.
export async function openNodeMonitor(options, authorize, deliver) {
  const policy = snapshot(options.policy);
  if (policy.runtime !== "node" || typeof deliver !== "function")
    throw unavailable();
  let stopped = false;
  const denied = { capture: 0, deliver: 0 };
  function allowed(action) {
    if (stopped) return false;
    try {
      return (
        grant(() => authorize(action, policy)) === policy.service && !stopped
      );
    } catch {
      return false;
    }
  }
  if (!allowed("open")) throw unavailable();
  const outbox = await openOutbox({ ...options, policy }, (record, signal) => {
    if (!allowed("deliver")) {
      denied.deliver++;
      throw unavailable();
    }
    return deliver(record, signal);
  });
  const app = projectMonitor(
    policy,
    (line) => {
      if (!allowed("capture")) {
        denied.capture++;
        return false;
      }
      return outbox.sink(line);
    },
    () => allowed("capture"),
  );
  function close() {
    stopped = true;
    app.revoke();
    return outbox.close();
  }
  return {
    ...app,
    revoke: close,
    close,
    health: () => deliveryHealth(app.counts(), outbox.counts(), denied.capture),
    counts: () => ({
      capture: app.counts(),
      delivery: outbox.counts(),
      denied: { ...denied },
    }),
  };
}

export async function openOutbox(options, deliver) {
  if (typeof deliver !== "function") throw unavailable();
  const db = await journal(options, "sender");
  let queued = db.count,
    writing = 0,
    refused = 0,
    failedWrites = 0,
    uncertainWrites = 0,
    dropped = 0,
    delivered = 0,
    retries = 0;
  let busy = false,
    closed = false,
    delay = 0,
    timer,
    timeout,
    attempt;
  function schedule() {
    if (closed || busy || timer || !queued || !db.available()) return;
    timer = setTimeout(pump, delay);
  }
  async function pump() {
    timer = undefined;
    if (closed) return;
    busy = true;
    try {
      const row = await db.send("next");
      if (!row || closed) return;
      attempt = new AbortController();
      const signal = attempt.signal;
      // Never overlap attempts if a faulty transport ignores cancellation.
      timeout = setTimeout(() => attempt.abort(), 5000);
      const { id, line } = row;
      const receipt = await deliver({ id, line }, signal);
      if (closed || signal.aborted || receipt !== id) throw unavailable();
      const removed = await db.send("ack", { id });
      if (removed !== 1) throw unavailable();
      queued--;
      delivered++;
      delay = 0;
    } catch {
      if (!closed) {
        retries++;
        delay = delay ? Math.min(delay * 2, 60000) : 1000;
      }
    } finally {
      clearTimeout(timeout);
      attempt = undefined;
      busy = false;
      schedule();
    }
  }
  function sink(line) {
    if (
      closed ||
      !db.available() ||
      !bounded(line) ||
      writing >= 128 ||
      queued + writing >= 2048
    ) {
      refused++;
      dropped++;
      return false;
    }
    const id = randomBytes(16).toString("hex");
    writing++;
    db.send("put", { id, line }).then(
      (result) => {
        writing--;
        if (result === "stored") queued++;
        else {
          failedWrites++;
          dropped++;
        }
        schedule();
      },
      () => {
        writing--;
        uncertainWrites++;
        dropped++;
      },
    );
    return true;
  }
  schedule();
  return {
    sink,
    counts: () => ({
      restored: db.count,
      refused,
      failedWrites,
      uncertainWrites,
      writing,
      queued,
      delivered,
      dropped,
      retries,
      retryDelayMs: delay,
      timedOut: attempt?.signal.aborted ?? false,
      available: db.available(),
    }),
    close() {
      closed = true;
      clearTimeout(timer);
      clearTimeout(timeout);
      attempt?.abort();
      // The worker processes already posted writes before closing. Undelivered
      // entries remain in the journal and are retried on the next open.
      return db.close();
    },
  };
}
