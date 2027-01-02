// Private worker for one Node telemetry journal. Never load this in the browser.
import { parentPort, workerData } from "node:worker_threads";
import { DatabaseSync } from "node:sqlite";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, normalize } from "node:path";
import { capturePolicy, decode, permits } from "./index.ts";

import { issueLedger } from "./issues.mjs";
import { receiverQuota, receiverCapacity } from "./receiverQuota.ts";

const { path, project, environment, source, key, role } = workerData;
let scope;
let policy;
let issues;
const capacity = role === "sender" ? 2048 : receiverQuota().records;
let quota;
const invalid = new Error("Unavailable journal");

function checkFile(file, directory) {
  const s = lstatSync(file);
  if (
    (directory ? !s.isDirectory() : !s.isFile() || s.nlink !== 1) ||
    s.uid !== process.getuid() ||
    (s.mode & 0o077) !== 0 ||
    realpathSync(file) !== file
  )
    throw invalid;
}

function seal(id, line) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(scope + "/" + id));
  return Buffer.concat([
    nonce,
    cipher.update(line, "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

function unseal(id, data, limit = 2077) {
  if (data.length < 28 || data.length > limit) throw invalid;
  const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  cipher.setAAD(Buffer.from(scope + "/" + id));
  cipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([
    cipher.update(data.subarray(12, -16)),
    cipher.final(),
  ]).toString("utf8");
}

function validate(line) {
  if (typeof line !== "string" || line.length > 2049 || !line.endsWith("\n"))
    throw invalid;
  const event = decode(JSON.parse(line));
  if (
    JSON.stringify(event) + "\n" !== line ||
    event.project !== project ||
    event.environment !== environment ||
    !permits(policy, event)
  )
    throw invalid;
  return line;
}

let db;
function transaction(work, readOnly = false) {
  db.exec(readOnly ? "BEGIN" : "BEGIN IMMEDIATE");
  try {
    const value = work();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function open() {
  if (
    process.platform !== "linux" ||
    !isAbsolute(path) ||
    normalize(path) !== path ||
    !(key instanceof Uint8Array) ||
    key.length !== 32 ||
    !["sender", "receiver"].includes(role) ||
    !Number.isInteger(source) ||
    source < 1 ||
    source > 65535
  )
    throw invalid;
  decode({
    project,
    environment,
    runtime: "node",
    release: "0.0.0",
    kind: "deploy",
    at: Date.now(),
    operation: 1,
  });
  policy = capturePolicy(workerData.policy);
  if (role === "receiver") quota = receiverQuota(workerData.quota);
  if (
    policy.project !== project ||
    policy.environment !== environment ||
    policy.service !== source
  )
    throw invalid;
  scope = JSON.stringify([
    "wardstack",
    1,
    role,
    project,
    environment,
    source,
    policy,
  ]);
  checkFile(dirname(path), true);
  checkFile(path, false);
  db = new DatabaseSync(path);
  db.exec(`
    PRAGMA trusted_schema=OFF;
    PRAGMA busy_timeout=1000;
    PRAGMA journal_mode=DELETE;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS identity (
      slot INTEGER PRIMARY KEY CHECK(slot=1), marker BLOB NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
      payload BLOB NOT NULL, received INTEGER NOT NULL
    ) STRICT;
  `);
  return transaction(() => {
    const row = db.prepare("SELECT marker FROM identity WHERE slot=1").get();
    const count = db.prepare("SELECT COUNT(*) AS n FROM events").get().n;
    if (row) {
      if (unseal("scope", row.marker) !== scope || count > capacity)
        throw invalid;
    } else {
      if (count) throw invalid;
      db.prepare("INSERT INTO identity VALUES (1,?)").run(seal("scope", scope));
    }
    return count;
  });
}

function retained() {
  const row = db
    .prepare(
      "SELECT COUNT(*) AS records, COALESCE(SUM(length(payload)),0) AS bytes FROM events",
    )
    .get();
  return receiverCapacity(quota, row.records, row.bytes);
}

function unpack({ id, payload, seq }) {
  return { id, line: validate(unseal(id, payload)), seq };
}

function handle({
  op,
  id,
  line,
  after,
  cutoff,
  decision,
  filters,
  actor,
  expected,
  selection,
  assignee,
  expires,
  cursor,
}) {
  if (op === "close") {
    db.close();
    key.fill(0);
    return true;
  }
  if (op === "put") {
    if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id)) throw invalid;
    validate(line);
    return transaction(() => {
      const known = db.prepare("SELECT payload FROM events WHERE id=?").get(id);
      if (known) {
        if (unseal(id, known.payload) !== line) throw invalid;
        return "duplicate";
      }
      // A retry of a committed record still succeeds at capacity. Count the
      // exact stored payload within the same write transaction as insertion.
      let payload;
      if (role === "receiver" && workerData.quota !== undefined) {
        const { records, payloadBytes } = retained();
        if (!records.remaining || !payloadBytes.remaining) return "full";
        payload = seal(id, line);
        if (payload.length > payloadBytes.remaining) return "full";
      } else if (
        db.prepare("SELECT COUNT(*) AS n FROM events").get().n >= capacity
      )
        return "full";
      db.prepare("INSERT INTO events(id,payload,received) VALUES(?,?,?)").run(
        id,
        payload ?? seal(id, line),
        Date.now(),
      );
      if (role === "receiver") issues.observe(JSON.parse(line));
      return "stored";
    });
  }
  if (role === "sender") {
    if (op === "next") {
      const row = db.prepare("SELECT * FROM events ORDER BY seq LIMIT 1").get();
      return row ? unpack(row) : null;
    }
    if (op === "ack")
      return db.prepare("DELETE FROM events WHERE id=?").run(id).changes;
  } else {
    if (op === "capacity") return retained();
    if (op === "issueWorkload")
      return issues.workloadPage(after, actor, expected);
    if (op === "issues") return issues.list(after);
    if (op === "issueSnapshot")
      return transaction(() => issues.issueSnapshot(id), true);
    if (op === "issueGroup")
      return transaction(() => issues.group(id, cursor), true);
    if (op === "queryIssues") return issues.query(filters, actor);
    if (op === "previewMerge") return issues.previewMerge(selection);
    if (op === "assignIssues")
      return transaction(() => issues.assign(selection, actor, assignee));
    if (op === "restoreAssignment")
      return transaction(() =>
        issues.restoreAssignment(selection, actor, assignee, expires),
      );
    if (op === "decide") return transaction(() => issues.decide(decision));
    if (op === "read" && Number.isSafeInteger(after) && after >= 0)
      return db
        .prepare("SELECT * FROM events WHERE seq>? ORDER BY seq LIMIT 100")
        .all(after)
        .map(unpack);
    if (
      op === "expire" &&
      Number.isSafeInteger(cutoff) &&
      cutoff > 0 &&
      cutoff <= Date.now()
    )
      return db
        .prepare(
          `DELETE FROM events WHERE seq IN
        (SELECT seq FROM events WHERE received<? ORDER BY seq LIMIT 100)`,
        )
        .run(cutoff).changes;
  }
  throw invalid;
}

try {
  const count = open();
  if (role === "receiver") issues = issueLedger(db, key, scope, seal, unseal);
  parentPort.on("message", (request) => {
    try {
      parentPort.postMessage({
        ticket: request.ticket,
        value: handle(request),
      });
    } catch {
      parentPort.postMessage({ ticket: request.ticket, failed: true });
    }
    if (request.op === "close") parentPort.close();
  });
  parentPort.postMessage({ ticket: 0, value: count });
} catch {
  db?.close();
  parentPort.postMessage({ ticket: 0, failed: true });
  parentPort.close();
}
