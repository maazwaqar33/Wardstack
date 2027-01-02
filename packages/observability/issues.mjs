import { issueQuery, matchesIssue, issueSelection } from "./issueQuery.mjs";
// Called inside the receiver's write transaction. Keep aggregates separate
// from expiring raw observations. No error messages or free text in history.
import { parseIssueID, issueID } from "./index.ts";
import { createHmac, hkdfSync } from "node:crypto";

const limit = 10000;
const invalid = new Error("Issue unavailable");
const alias = (n) => Number.isSafeInteger(n) && n > 0 && n <= 65535;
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
    if (!parseIssueID(id)) throw invalid;
    const row = db
      .prepare("SELECT token,summary FROM issues WHERE token=?")
      .get(lookup(id));
    return row && unpack(row);
  }
  const write = db.prepare(
    "INSERT INTO issues(token, summary) VALUES (?,?) ON CONFLICT(token) DO UPDATE SET summary=excluded.summary",
  );
  let revision = 0;
  function save(issue) {
    revision++;
    issue.version++;
    const token = lookup(issue.id);
    const summary = seal("issue/" + token, JSON.stringify(issue));
    if (summary.length > 8192) throw invalid;
    write.run(token, summary);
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
  // Both the preview and transaction derive the same changes. Only the
  // transaction appends decisions and advances the two versions.
  function mergePlan(source, target) {
    if (source.id === target.id) throw invalid;
    if (source.state !== "open" || target.state !== "open")
      return { blocked: "not_open" };
    if (source.mergedCount) return { blocked: "has_children" };
    return {
      blocked: null,
      summary: {
        hits: target.hits + source.hits,
        first: Math.min(target.first, source.first),
        last: Math.max(target.last, source.last),
        mergedCount: target.mergedCount + 1,
      },
    };
  }
  function previewMerge(selection) {
    if (!Array.isArray(selection) || selection.length !== 2) throw invalid;
    const [source, target] = selectedGroups(selection, false);
    const plan = mergePlan(source, target);
    function describe(issue) {
      const {
        id,
        version,
        state,
        assignee,
        hits,
        regressions,
        mergedCount,
        omitted,
      } = issue;
      return {
        id,
        version,
        state,
        assignee,
        hits,
        regressions,
        mergedCount,
        omitted,
        retained: issue.history.length,
      };
    }
    return {
      source: describe(source),
      target: describe(target),
      blocked: plan.blocked,
      projected: plan.blocked
        ? null
        : {
            ...plan.summary,
            assignee: target.assignee,
            ownershipChanges: source.assignee !== target.assignee,
            sourceHistoryRollsOver: source.history.length === 32,
            targetHistoryRollsOver: target.history.length === 32,
          },
    };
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
        if (!target || targetVersion !== target.version) throw invalid;
        const plan = mergePlan(issue, target);
        if (plan.blocked) throw invalid;
        Object.assign(target, plan.summary);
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
  // Fetch and check the entire selection inside the journal transaction.
  function selectedGroups(selection, openOnly = true) {
    const rows = issueSelection(selection);
    const tokens = rows.map((row) => lookup(row.id));
    const result = db
      .prepare(
        "SELECT token,summary FROM issues WHERE token IN (" +
          tokens.map(() => "?").join(",") +
          ")",
      )
      .all(...tokens);
    const groups = new Map(
      result.map((row) => {
        const issue = unpack(row);
        return [issue.id, issue];
      }),
    );
    return rows.map(({ id, version }) => {
      const issue = groups.get(id);
      if (
        !issue ||
        (openOnly && issue.state !== "open") ||
        issue.version !== version
      )
        throw invalid;
      return issue;
    });
  }
  function assign(selection, actor, assignee) {
    if (!alias(actor) || (assignee !== null && !alias(assignee))) throw invalid;
    const groups = selectedGroups(selection);
    const previous = [];
    const items = groups.map((issue) => {
      const changed = issue.assignee !== assignee;
      if (changed) {
        previous.push({
          id: issue.id,
          owner: issue.assignee,
          version: issue.version + 1,
        });
        issue.assignee = assignee;
        log(issue, "assign", actor, assignee);
        save(issue);
      }
      return { id: issue.id, version: issue.version, changed };
    });
    return { changed: previous.length, items, previous };
  }

  function list(after) {
    if (!Number.isSafeInteger(after) || after < 0) throw invalid;
    return db
      .prepare("SELECT * FROM issues WHERE seq>? ORDER BY seq LIMIT 50")
      .all(after)
      .map((row) => ({ seq: row.seq, ...unpack(row) }));
  }
  function query(input, actor) {
    if (!alias(actor)) throw invalid;
    const filters = issueQuery(input);
    return scanPage(filters.after, (issue) =>
      matchesIssue(issue, filters, actor),
    );
  }
  function scanPage(after, matches) {
    const items = [];
    let scanned = 0;
    const rows = db
      .prepare(
        "SELECT seq,token,summary FROM issues WHERE seq>? ORDER BY seq LIMIT 201",
      )
      .iterate(after);
    for (const row of rows) {
      if (scanned === 200 || items.length === 25)
        return { items, scanned, next: after };
      const issue = unpack(row);
      after = row.seq;
      scanned++;
      if (matches(issue)) items.push({ seq: row.seq, ...issue });
    }
    return { items, scanned, next: null };
  }
  // Follow at most one hop. A group with merged children can never become
  // a source, even after the history entry describing the merge expires.
  function resolveGroup(id) {
    const requested = get(id);
    if (!requested) return null;
    const primary = requested.mergedInto
      ? get(requested.mergedInto)
      : requested;
    if (
      !primary ||
      primary.mergedInto ||
      primary.state === "merged" ||
      (requested.state === "merged") !== Boolean(requested.mergedInto)
    )
      throw invalid;
    return { requested, primary };
  }
  function issueSnapshot(id) {
    const group = resolveGroup(id);
    if (!group) return null;
    const { primary, requested } = group;
    return {
      primary: primary.id,
      merged: primary !== requested,
      version: primary.version,
      state: primary.state,
      assignee: primary.assignee,
      hits: primary.hits,
      regressions: primary.regressions,
    };
  }
  function group(id, cursor) {
    const resolved = resolveGroup(id);
    if (!resolved) throw invalid;
    const { requested, primary } = resolved;
    if (
      cursor &&
      (cursor.primary !== primary.id || cursor.version !== primary.version)
    )
      throw invalid;
    const page = primary.mergedCount
      ? scanPage(cursor?.after ?? 0, (issue) => issue.mergedInto === primary.id)
      : { items: [], scanned: 0, next: null };
    const sources = page.items.map(
      ({ id, version, hits, first, last, regressions, assignee }) => ({
        id,
        version,
        hits,
        first,
        last,
        regressions,
        assignee,
      }),
    );
    const next =
      page.next === null
        ? null
        : {
            requested: id,
            primary: primary.id,
            version: primary.version,
            after: page.next,
          };
    return {
      primary,
      source: requested === primary ? null : requested,
      sources,
      scanned: page.scanned,
      next,
    };
  }

  // Read at most 200 summaries per worker turn so queued receipts can run
  // between pages. Reject a mixed revision instead of publishing partial totals.
  function workloadPage(after, actor, expected) {
    if (!alias(actor) || !Number.isSafeInteger(after) || after < 0)
      throw invalid;
    const external = () => db.prepare("PRAGMA data_version").get().data_version;
    const version = revision + "/" + external();
    if (expected !== null && version !== expected) throw invalid;
    const counts = {
      open: 0,
      resolved: 0,
      merged: 0,
      openAssigned: 0,
      openMine: 0,
      openUnassigned: 0,
      openRegressed: 0,
      openHits: 0,
    };
    const rows = db
      .prepare(
        "SELECT seq,token,summary FROM issues WHERE seq>? ORDER BY seq LIMIT 201",
      )
      .iterate(after);
    let scanned = 0,
      next = null;
    for (const row of rows) {
      if (scanned === 200) {
        next = after;
        break;
      }
      const issue = unpack(row);
      after = row.seq;
      scanned++;
      if (issue.state === "merged") {
        counts.merged++;
        continue;
      }
      if (issue.state === "resolved") {
        counts.resolved++;
        continue;
      }
      if (issue.state !== "open") throw invalid;
      counts.open++;
      if (issue.assignee === null) counts.openUnassigned++;
      else counts.openAssigned++;
      if (issue.assignee === actor) counts.openMine++;
      if (issue.regressions > 0) counts.openRegressed++;
      counts.openHits += issue.hits;
    }
    if (version !== revision + "/" + external()) throw invalid;
    return { version, next, counts };
  }

  function restoreAssignment(previous, actor, assignee, expires) {
    if (
      !alias(actor) ||
      !Number.isSafeInteger(expires) ||
      Date.now() >= expires
    )
      throw invalid;
    const groups = selectedGroups(
      previous.map(({ id, version }) => ({ id, version })),
    );
    const items = groups.map((issue, i) => {
      const last = issue.history.at(-1);
      const { owner } = previous[i];
      if (
        !last ||
        last.action !== "assign" ||
        last.actor !== actor ||
        issue.assignee !== assignee ||
        last.value !== assignee ||
        owner === assignee ||
        (owner !== null && !alias(owner))
      )
        throw invalid;
      issue.assignee = owner;
      log(issue, "assignment_restored", actor, owner);
      save(issue);
      return { id: issue.id, version: issue.version, changed: true };
    });
    return { changed: items.length, items };
  }

  return {
    observe,
    decide,
    list,
    query,
    workloadPage,
    assign,
    restoreAssignment,
    previewMerge,
    group,
    issueSnapshot,
  };
}
