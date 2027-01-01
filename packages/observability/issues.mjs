// Called inside the receiver's write transaction. Keep aggregates separate
// from expiring raw observations. No error messages or free text in history.
import { faultNames, issueID } from "./index.ts";
import { createHmac, hkdfSync } from "node:crypto";

const limit = 10000;
const invalid = new Error("Issue unavailable");
const alias = (n) => Number.isSafeInteger(n) && n > 0 && n <= 65535;
const issuePattern = new RegExp(
  "^(browser|node|php)-[1-9][0-9]{0,4}-(" +
    faultNames.join("|") +
    ")-(0|[1-9][0-9]{0,4})$",
);
const validID = (value) => typeof value === "string" && issuePattern.test(value);

export function issueLedger(db, key, scope, seal, unseal) {
  const indexKey = hkdfSync(
    "sha256",
    key,
    Buffer.from(scope),
    "issue lookup",
    32,
  );
  const lookup = (id) =>
    createHmac("sha256", indexKey).update(id).digest("hex");
  db.exec(`CREATE TABLE IF NOT EXISTS issues (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE, summary BLOB NOT NULL
  ) STRICT`);

  function unpack(row) {
    const value = JSON.parse(unseal("issue/" + row.token, row.summary, 8192));
    if (lookup(value.id) !== row.token) throw invalid;
    return value;
  }
  function get(id) {
    if (!validID(id)) throw invalid;
    const row = db
      .prepare("SELECT token,summary FROM issues WHERE token=?")
      .get(lookup(id));
    return row && unpack(row);
  }
  function save(issue) {
    issue.version++;
    const token = lookup(issue.id);
    const summary = seal("issue/" + token, JSON.stringify(issue));
    if (summary.length > 8192) throw invalid;
    db.prepare(
      `INSERT INTO issues(token, summary) VALUES (?,?)
      ON CONFLICT(token) DO UPDATE SET summary=excluded.summary`,
    ).run(token, summary);
    return issue;
  }
  function log(issue, action, actor = 0, value = null) {
    if (issue.history.length === 32) {
      issue.history.shift();
      issue.omitted++;
    }
    issue.history.push({ at: Date.now(), action, actor, value });
  }
  function observe(event) {
    if (event.kind !== "error") return;
    const id = issueID(event);
    let issue = get(id);
    if (!issue) {
      if (db.prepare("SELECT COUNT(*) AS n FROM issues").get().n >= limit)
        throw invalid;
      issue = {
        id,
        version: 0,
        state: "open",
        first: event.at,
        last: event.at,
        hits: 0,
        assignee: null,
        resolvedAt: null,
        mergedInto: null,
        mergedCount: 0,
        regressions: 0,
        history: [],
        omitted: 0,
      };
      log(issue, "opened");
    } else if (issue.mergedInto) {
      issue = get(issue.mergedInto);
      if (!issue || issue.mergedInto) throw invalid;
    }
    // Old buffered events may increase counts but cannot reverse a decision.
    if (issue.state === "resolved" && event.at > issue.resolvedAt) {
      issue.state = "open";
      issue.resolvedAt = null;
      issue.regressions++;
      log(issue, "regressed");
    }
    issue.hits++;
    issue.first = Math.min(issue.first, event.at);
    issue.last = Math.max(issue.last, event.at);
    save(issue);
  }
  function decide({ id, version, actor, action, value, targetVersion }) {
    const issue = get(id);
    if (
      !issue ||
      !alias(actor) ||
      issue.version !== version ||
      issue.mergedInto
    )
      throw invalid;
    switch (action) {
      case "assign":
        if (value !== null && !alias(value)) throw invalid;
        issue.assignee = value;
        break;
      case "note":
        if (
          !["reviewing", "needs_context", "fix_pending", "verified"].includes(
            value,
          )
        )
          throw invalid;
        break;
      case "resolve":
        if (issue.state !== "open" || value !== undefined) throw invalid;
        issue.state = "resolved";
        issue.resolvedAt = Math.max(Date.now(), issue.last);
        break;
      case "reopen":
        if (issue.state !== "resolved" || value !== undefined) throw invalid;
        issue.state = "open";
        issue.resolvedAt = null;
        break;
      case "merge": {
        // Only leaf groups can be merged. The original remains available as
        // a history record. Future hits accrue to one open canonical issue.
        const target = get(value);
        if (
          !target ||
          target.id === id ||
          target.state !== "open" ||
          targetVersion !== target.version ||
          issue.mergedCount ||
          issue.state !== "open"
        )
          throw invalid;
        target.hits += issue.hits;
        target.first = Math.min(target.first, issue.first);
        target.last = Math.max(target.last, issue.last);
        target.mergedCount++;
        log(target, "merged_from", actor, id);
        save(target);
        issue.state = "merged";
        issue.mergedInto = target.id;
        break;
      }
      default:
        throw invalid;
    }
    log(issue, action, actor, value);
    return save(issue);
  }
  function list(after) {
    if (!Number.isSafeInteger(after) || after < 0) throw invalid;
    return db
      .prepare("SELECT * FROM issues WHERE seq>? ORDER BY seq LIMIT 50")
      .all(after)
      .map((row) => ({ seq: row.seq, ...unpack(row) }));
  }
  return { observe, decide, list };
}
