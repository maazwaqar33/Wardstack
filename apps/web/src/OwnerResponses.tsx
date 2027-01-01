import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ArrowLeft,
} from "lucide-react";
import {
  Assignment,
  AssignmentTrigger,
  InlineAssignment,
  assignmentStatus,
  type AssignmentChoice,
} from "./IncidentAssignment";
import { PreviewCard } from "./ResponsePreview";
import { useAssignmentCounts } from "./useAssignmentCounts";
import { IncidentNumber } from "./IncidentNumber";
import {
  IncidentSearch,
  clean,
  incidentNumber,
  rules,
  states,
  type IncidentFilter as Filter,
  type Shortcuts,
} from "./IncidentSearch";
import { ownerPlaybook } from "./responsePlaybooks";
import {
  rehearsalVersion,
  statusLabels,
  validOwnerPlan,
  type OwnerPlan,
} from "./responseSafeguards";
import { BulkDecisions, ResultSummary, type BulkResult } from "./BulkDecisions";
import { DeliveryHistory } from "./DeliveryHistory";
import { IncidentDelivery } from "./IncidentDelivery";
import {
  DecisionMenu,
  decisionReasons,
  ownerAction,
  reasons as reasonsByState,
  type Reason,
} from "./CaseActions";
import { EventReference } from "./EventTimeline";
import {
  DuplicateIncidents,
  groupLabel,
  linkLabels,
  type LinkChoice,
} from "./DuplicateIncidents";

type State = keyof typeof states;
function isActive(state: State) {
  return state === "open" || state === "investigating" || state === "blocked";
}
type Candidate = { name: string; grant: string };
type Case = {
  duplicate_of?: string;
  duplicate_count: number;
  assignee?: string;
  assignment_active: boolean;
  id: string;
  version: string;
  source?: string;
  rule: keyof typeof rules;
  priority: number;
  state: State;
  blocked_reason?: Reason;
  dismissal_reason?: (typeof reasonsByState.Dismissed)[number];
  last_at: string;
  rule_version: number;
  hits: number;
};
type Page = {
  incidents: (Case & { delivery_failed?: boolean })[];
  next?: string;
};
export type Detail = {
  group: Case[];
  suggestions: Case[];
  candidates: Candidate[];
  incident: Case;
  response_preview?: OwnerPlan;
  evidence_partial: boolean;
  history_partial: boolean;
  evidence: {
    event_id?: string;
    at: string;
    kind: string;
    pending?: number;
    revision?: string;
    last_seen?: string;
    closed_at?: string;
    resolution?: string;
  }[];
  history: {
    related_id?: string;
    related_version?: string;
    previous_operator?: string;
    next_operator?: string;
    actor?: string;
    version: string;
    at: string;
    action: string;
    reason: string;
    hits: number;
  }[];
};
function caseSource(c: Case) {
  return c.source ? "Source " + c.source : "Entire location";
}

class PreviewError extends Error {
  name = "PreviewError";
}

async function readCases<T>(
  query: string,
  signal: AbortSignal,
  expired: () => void,
): Promise<T> {
  const res = await fetch("/v1/incidents?" + query, {
    cache: "no-store",
    signal,
  });
  if (res.status === 403 && !signal.aborted) expired();
  if (!res.ok)
    throw new PreviewError(
      res.status === 429
        ? "Wait one minute and refresh."
        : res.status === 404
          ? "This incident is unavailable. Check the number or refresh the list."
          : "Couldn’t load incidents. Try again.",
    );
  return res.json();
}

async function readDetail(
  id: string,
  signal: AbortSignal,
  expired: () => void,
) {
  const data = await readCases<Detail>(
    "id=" + encodeURIComponent(id),
    signal,
    expired,
  );
  if (
    data.incident?.id !== id ||
    !data.incident.version ||
    !Array.isArray(data.group) ||
    !Array.isArray(data.suggestions) ||
    !Array.isArray(data.evidence) ||
    !Array.isArray(data.history) ||
    !Array.isArray(data.candidates)
  )
    throw Error();

  if (!validOwnerPlan(data)) return { ...data, response_preview: undefined };
  return data;
}

const reasons: Record<string, string> = {
  ...decisionReasons,
  assigned: "Assigned",
  cleared: "Assignment cleared",
};
const outcomes: Record<string, State> = {
  investigate: "investigating",
  block: "blocked",
  resume: "investigating",
  resolve: "resolved",
  dismiss: "dismissed",
  reopen: "open",
};
const stamp = (v: string) =>
  new Date(v).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
function matchingQuery(filter: Filter) {
  const params = new URLSearchParams({ state: filter.state });
  for (const key of ["priority", "rule", "source", "q"] as const) {
    if (filter[key].trim()) params.set(key, filter[key].trim());
  }
  if (filter.failuresOnly) params.set("delivery", "failed");
  return params.toString();
}

// Keep operator names like "inactive" distinct from the built-in filters.
function selectedOperator(assignment: string) {
  return assignment.startsWith("@") ? assignment.slice(1) : "";
}

async function readPage(
  filter: Filter,
  after: string | undefined,
  signal: AbortSignal,
  expired: () => void,
) {
  const assignee = selectedOperator(filter.assignment);
  const params = new URLSearchParams(matchingQuery(filter));
  params.set("limit", "10");
  if (assignee) params.set("assignee", assignee);
  else if (filter.assignment) params.set("assignment", filter.assignment);
  if (filter.dismissalReason)
    params.set("dismissal_reason", filter.dismissalReason);
  const data = await readCases<Page>(
    after ? "cursor=" + encodeURIComponent(after) : params.toString(),
    signal,
    expired,
  );
  signal.throwIfAborted();
  if (
    !Array.isArray(data.incidents) ||
    data.incidents.length > 10 ||
    data.incidents.some(
      (row) =>
        row.state !== filter.state ||
        !row.id ||
        typeof row.version !== "string" ||
        !row.version ||
        incidentNumber("#" + row.id) !== row.id,
    ) ||
    (data.next !== undefined &&
      (typeof data.next !== "string" || !data.next || data.next === after))
  )
    throw Error();
  if (
    filter.assignment &&
    data.incidents.some((row) =>
      assignee
        ? assignmentStatus(row) !== "assigned" || row.assignee !== assignee
        : assignmentStatus(row) !== filter.assignment,
    )
  )
    throw new PreviewError(
      "Couldn’t verify assignments. Refresh or choose All assignments.",
    );
  if (
    filter.dismissalReason &&
    data.incidents.some(
      (row) =>
        row.state !== "dismissed" ||
        row.dismissal_reason !== filter.dismissalReason,
    )
  )
    throw new PreviewError(
      "Couldn’t verify dismissal reasons. Refresh or choose All reasons.",
    );
  if (
    filter.failuresOnly &&
    data.incidents.some(
      (row) => row.delivery_failed !== true || row.state !== filter.state,
    )
  )
    throw new PreviewError(
      "Couldn’t verify delivery failures. Refresh the list or clear the filter.",
    );
  return data;
}

function caseLinks(page: Page): CaseLink[] {
  return page.incidents.map(({ id, state, version }) => ({
    id,
    state,
    version,
  }));
}

function AssignmentLabel({ row }: { row: Case }) {
  if (!isActive(row.state)) return null;
  switch (assignmentStatus(row)) {
    case "unassigned":
      return <small>Unassigned</small>;
    case "inactive":
      return (
        <small className="case-assignment-inactive">
          Inactive assignment · {row.assignee}
        </small>
      );
    case "assigned":
      return <small>Assigned · {row.assignee}</small>;
    default:
      return <small>Assignment unavailable</small>;
  }
}

function emptyListMessage(filter: Filter, laterPage: boolean) {
  if (filter.assignment) {
    if (laterPage) return "No more matching incidents. Go back or refresh.";
    if (selectedOperator(filter.assignment))
      return "No matching incidents are currently assigned to this operator.";
    return filter.assignment === "inactive"
      ? "No inactive assignments match these filters."
      : "No unassigned incidents match these filters.";
  }
  if (filter.dismissalReason)
    return laterPage
      ? "No more dismissals match this reason. Go back or refresh."
      : "No matching dismissals. Choose All reasons to widen the search.";
  if (filter.failuresOnly)
    return laterPage
      ? "No more matching delivery failures. Go back or refresh."
      : "No delivery failures match these filters.";
  return "No matching incidents.";
}

type Choice =
  LinkChoice | { action: string; reason: Reason } | AssignmentChoice;

function CaseDecision({
  c,
  busy,
  save,
}: {
  c: Case;
  busy: boolean;
  save: (c: Case, choice: Choice) => void;
}) {
  return (
    <DecisionMenu
      owner
      busy={busy}
      state={states[c.state]}
      incident={{
        id: "Incident " + c.id,
        title: rules[c.rule],
        asset: c.source ? "Source " + c.source : "Entire location",
      }}
      decide={(next, reason) =>
        save(c, { action: ownerAction(states[c.state], next), reason })
      }
    />
  );
}
function CaseReason({ c }: { c: Case }) {
  if (c.state === "dismissed") {
    const reason = reasonsByState.Dismissed.find(
      (code) => code === c.dismissal_reason,
    );
    if (!reason) {
      return (
        <small title="Check Owner history for retained decisions">
          Dismissal reason unavailable
        </small>
      );
    }
    return (
      <small
        className="dismissal-reason"
        title={
          reason === "duplicate"
            ? "Dismissing a duplicate does not link the incidents"
            : "Reason recorded when the owner dismissed this incident"
        }
      >
        Reason · <strong>{decisionReasons[reason]}</strong>
      </small>
    );
  }
  if (c.state !== "blocked") return null;
  return (
    <small className="block-reason">
      Blocked ·{" "}
      {c.blocked_reason ? reasons[c.blocked_reason] : "Check owner history"}
    </small>
  );
}

function CaseEvidence({
  comparing = false,
  detail,
  expired,
}: {
  comparing?: boolean;
  detail: Detail;
  expired: () => void;
}) {
  return (
    <>
      <details className="owner-case-evidence" open={comparing}>
        <summary>
          Evidence {comparing && "for #" + detail.incident.id + " "}·{" "}
          {detail.evidence.length}
          {detail.evidence_partial ? " shown" : ""}
        </summary>
        {detail.evidence_partial && (
          <small>
            Partial evidence. Some records expired or exceed the display limit.
          </small>
        )}
        {!detail.evidence.length && <small>No retained observations.</small>}
        {detail.evidence.map((v, i) => (
          <div key={i}>
            <b>
              {v.kind === "signal_gap"
                ? "Reporting gap"
                : v.kind === "queue_backlog"
                  ? v.pending + " pending"
                  : v.kind === "access.denied"
                    ? "Access denied"
                    : "Enrollment denied"}
            </b>
            <small>
              {stamp(v.at)}
              {v.last_seen ? " · Last seen " + stamp(v.last_seen) : ""}
              {v.closed_at ? " · Closed " + stamp(v.closed_at) : ""}
            </small>
            {v.event_id && (
              <EventReference
                key={v.event_id}
                id={v.event_id}
                expired={expired}
              />
            )}
          </div>
        ))}
      </details>
      <details className="owner-case-evidence">
        <summary>
          Owner history {comparing && "for #" + detail.incident.id + " "}·{" "}
          {detail.history.length}
          {detail.history_partial ? " shown" : ""}
        </summary>
        {detail.history_partial && (
          <small>Only the most recent 50 decisions are shown.</small>
        )}
        {!detail.history.length && <small>No decisions recorded.</small>}
        {detail.history.map((step) => (
          <div key={step.version}>
            <b>
              {step.action === "block" && "Blocked · "}
              {step.related_id
                ? (linkLabels[step.action as LinkChoice["action"]] ??
                    step.action) +
                  " #" +
                  step.related_id +
                  " · v" +
                  step.related_version
                : (reasons[step.reason] ?? step.action)}
              {step.next_operator && " to " + step.next_operator}
              {step.previous_operator &&
                " · Previously " + step.previous_operator}
            </b>
            <small>
              {step.actor && step.actor + " · "}
              {stamp(step.at)} · v{step.version} · {step.hits} matches
            </small>
          </div>
        ))}
      </details>
    </>
  );
}

export type CaseLink = Pick<Case, "id" | "state" | "version">;
type CaseTarget = (
  CaseLink | { id: string; version?: undefined; state?: undefined }
) & {
  fromSearch?: boolean;
  siblings?: CaseLink[];
  nextPage?: string;
};
export function OwnerResponses({
  expired,
  linked,
  shortcuts,
}: {
  expired: () => void;
  linked?: { target: CaseLink; back: () => void };
  shortcuts?: Shortcuts;
}) {
  const [selected, select] = useState<string[]>([]);
  const [assigning, editAssignment] = useState("");
  const [bulk, openBulk] = useState(false);
  const [results, report] = useState<BulkResult[]>([]);
  const bulkButton = useRef<HTMLButtonElement>(null);
  const [filter, setFilter] = useState(clean);
  const [lookup, setLookup] = useState("");
  const lookupID = incidentNumber(lookup);
  const [countsRevision, refreshCounts] = useState(0);
  const [cursor, setCursor] = useState<string[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  // Result links explicitly fetch the latest case. Decisions from this view
  // always use the version returned by that fresh read.
  const [target, pick] = useState<CaseTarget | null>(linked?.target ?? null);
  const [detail, show] = useState<Detail | null>(null);
  const [error, fail] = useState("");
  const [notice, announce] = useState("");
  const [saving, busy] = useState(false);
  const [revision, update] = useState(0);
  const sending = useRef<AbortController | null>(null);
  const pageRequest = useRef<AbortController | null>(null);
  const [changingPage, setChangingPage] = useState(false);
  const [pageNotice, setPageNotice] = useState("");
  const expiredRef = useRef(expired);
  const heading = useRef<HTMLDivElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const firstResult = useRef<HTMLButtonElement>(null);
  const failureFilter = useRef<HTMLInputElement>(null);
  const dismissalFilter = useRef<HTMLSelectElement>(null);
  const assignmentFilter = useRef<HTMLSelectElement>(null);
  const restore = useRef("");
  const delay = useRef(false);
  const after = cursor.at(-1);
  const assignee = selectedOperator(filter.assignment);
  const showAssignments = !target && isActive(filter.state);
  const matching = matchingQuery(filter);
  useEffect(() => {
    expiredRef.current = expired;
  }, [expired]);
  const onExpired = useCallback(() => expiredRef.current(), []);
  const { names: operatorNames, counts } = useAssignmentCounts(
    showAssignments ? matching : "",
    countsRevision,
    onExpired,
  );
  function assignmentLabel(value: string, label: string) {
    const count = counts?.get(value);
    return count === undefined
      ? label
      : label + " (" + count.toLocaleString() + ")";
  }
  useEffect(
    () => () => {
      sending.current?.abort();
      pageRequest.current?.abort();
    },
    [],
  );
  const readAssignment = useCallback(
    async (id: string, signal: AbortSignal) => {
      try {
        return await readDetail(id, signal, expiredRef.current);
      } catch (err) {
        if (err instanceof PreviewError) return err.message;
        throw err;
      }
    },
    [],
  );
  function refresh() {
    setLookup("");
    editAssignment("");
    select([]);
    openBulk(false);
    setPage(null);
    show(null);
    fail("");
    announce("");
    update((n) => n + 1);
  }
  function openCase(link: CaseTarget, moving = false) {
    setPageNotice("");
    setLookup("");
    editAssignment("");
    select([]);
    pick({
      fromSearch: target?.fromSearch,
      siblings: target?.siblings,
      nextPage: target?.nextPage,
      ...link,
    });
    show(null);
    fail("");
    announce("");
    setPage(null);
    if (!moving) requestAnimationFrame(() => heading.current?.focus());
  }
  function openRow(index: number) {
    // Keep the order of this page, but never navigate using cached case data.
    if (!page) return;
    const siblings = caseLinks(page);
    openCase({ ...siblings[index], siblings, nextPage: page.next });
  }
  function finishBulk(items: BulkResult[]) {
    report(items);
    setCursor([]);
    refreshCounts((n) => n + 1);
    refresh();
    requestAnimationFrame(() => heading.current?.focus());
  }
  function change(patch: Partial<Filter>, typing = false) {
    restore.current = "";
    delay.current = typing;
    setCursor([]);
    const next = { ...filter, ...patch };
    if (!isActive(next.state)) {
      next.failuresOnly = false;
      next.assignment = "";
    }
    if (next.state !== "dismissed") next.dismissalReason = "";
    setFilter(next);
    refresh();
  }
  function search(q: string) {
    // A number is a temporary navigation request, never a summary filter.
    // Leave the current query, counts and page cursor untouched while typing.
    if (q.trimStart().startsWith("#")) {
      restore.current = "";
      setLookup(q);
    } else if (lookup && !q) {
      setLookup("");
    } else {
      change({ q }, true);
    }
  }
  function back() {
    if (!target || saving) return;
    if (linked) return linked.back();
    pageRequest.current?.abort();
    pageRequest.current = null;
    setChangingPage(false);
    setPageNotice("");
    restore.current = target.fromSearch ? "search" : target.id;
    pick(null);
    show(null);
    fail("");
    announce("");
  }
  useEffect(() => {
    if (!target && restore.current === "search") {
      restore.current = "";
      searchField.current?.focus();
      searchField.current?.select();
      return;
    }
    if (target || (!page && !error) || !restore.current) return;
    const element =
      document.getElementById("owner-incident-" + restore.current) ??
      (filter.assignment ? assignmentFilter.current : null) ??
      dismissalFilter.current ??
      (filter.failuresOnly ? failureFilter.current : null) ??
      searchField.current ??
      heading.current;
    restore.current = "";
    element?.focus();
  }, [target, page, error, filter.assignment, filter.failuresOnly]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const pause = delay.current;
    delay.current = false;
    async function load() {
      try {
        if (target) {
          const data = await readDetail(target.id, signal, expiredRef.current);
          if (signal.aborted) return;
          if (
            target.version !== undefined &&
            (data.incident.version !== target.version ||
              data.incident.state !== target.state)
          )
            throw new PreviewError(
              "This incident changed. Return to the previous view for the latest version.",
            );
          show(data);
        } else {
          const data = await readPage(
            filter,
            after,
            signal,
            expiredRef.current,
          );
          if (!signal.aborted) setPage(data);
        }
      } catch (err) {
        if (!signal.aborted)
          fail(
            err instanceof PreviewError
              ? err.message
              : "Couldn’t load the incident data. Refresh to retry.",
          );
      }
    }
    const t = window.setTimeout(load, pause ? 250 : 0);
    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [target, filter, after, revision]);

  async function save(record: Case, choice: Choice, onConflict?: () => void) {
    if (
      sending.current ||
      pageRequest.current ||
      error ||
      selected.length ||
      bulk
    )
      return;
    const inline =
      !target && (choice.action === "assign" || choice.action === "unassign");
    if (inline && assigning !== record.id) return;
    if (!inline) editAssignment("");
    let focusHeading = true;
    const controller = new AbortController();
    sending.current = controller;
    busy(true);
    fail("");
    announce("");
    try {
      const response = await fetch("/v1/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Wardstack": "1" },
        signal: controller.signal,
        body: JSON.stringify({
          id: record.id,
          version: record.version,
          ...choice,
        }),
      });
      if (controller.signal.aborted) return;
      if (response.status === 403) {
        expiredRef.current();
        return;
      }
      if (response.status === 409 || response.status === 404) {
        if (inline && onConflict) {
          focusHeading = false;
          onConflict();
          return;
        }
        fail(
          "related" in choice
            ? "One of the cases changed or is unavailable. Go back and reload both cases."
            : target
              ? "The incident or operator access changed. Go back and reload."
              : "The incident changed. Refresh the list before deciding again.",
        );
        return;
      }
      if (!response.ok) throw Error();
      const saved = await response.json();
      if (controller.signal.aborted) return;
      if (
        saved.id !== record.id ||
        saved.state !==
          ("related" in choice ||
          choice.action === "assign" ||
          choice.action === "unassign"
            ? record.state
            : outcomes[choice.action]) ||
        !/^\d+$/.test(saved.version) ||
        (inline &&
          (typeof saved.version !== "string" ||
            BigInt(saved.version) !== BigInt(record.version) + 1n))
      )
        throw Error();
      setPage(null);
      if (inline) {
        // Re-read the same filtered page. The case may have left the list.
        editAssignment("");
        restore.current = record.id;
        focusHeading = false;
      } else if (!target?.fromSearch && !target?.siblings) setCursor([]);
      show(null);
      if (target) {
        const latest = {
          id: target.id,
          version: saved.version,
          state: saved.state,
        };
        pick({
          ...target,
          ...latest,
          siblings: target.siblings?.map((item) =>
            item.id === target.id ? latest : item,
          ),
        });
      } else {
        refreshCounts((n) => n + 1);
        update((n) => n + 1);
      }
      announce(
        "Incident " +
          record.id +
          " · " +
          (choice.action === "block" ? "Blocked · " : "") +
          ("related" in choice
            ? linkLabels[choice.action] + " #" + choice.related
            : reasons[choice.reason]) +
          ("assignee" in choice ? " to " + choice.assignee : ""),
      );
    } catch {
      if (!controller.signal.aborted) {
        editAssignment("");
        fail(
          "Couldn’t verify the change. Refresh and check owner history before trying again.",
        );
      }
    } finally {
      sending.current = null;
      busy(false);
      if (!controller.signal.aborted && focusHeading)
        requestAnimationFrame(() => heading.current?.focus());
    }
  }

  const rows = page?.incidents ?? [];
  const siblings = target?.siblings ?? [];
  const position = siblings.findIndex((item) => item.id === target?.id);
  const navigationBusy = saving || changingPage || (!detail && !error);
  const canGoBack = position > 0 || !!after;
  const canGoForward = position < siblings.length - 1 || !!target?.nextPage;
  async function move(offset: -1 | 1) {
    if (
      !target ||
      position < 0 ||
      navigationBusy ||
      sending.current ||
      pageRequest.current
    )
      return;
    const adjacent = siblings[position + offset];
    if (adjacent) return openCase(adjacent, true);
    if (offset === 1 ? !target.nextPage : !after) return;
    const trail =
      offset === 1 && target.nextPage
        ? [...cursor, target.nextPage]
        : cursor.slice(0, -1);
    const controller = new AbortController();
    pageRequest.current = controller;
    setChangingPage(true);
    setPageNotice("");
    try {
      const next = await readPage(
        filter,
        trail.at(-1),
        controller.signal,
        expiredRef.current,
      );
      if (controller.signal.aborted) return;
      const links = caseLinks(next);
      const destination = links.at(offset === 1 ? 0 : -1);
      if (!destination || destination.id === target.id) {
        setPageNotice(
          "The matching list changed. Return to the list and refresh.",
        );
        return;
      }
      setCursor(trail);
      openCase({ ...destination, siblings: links, nextPage: next.next }, true);
    } catch (err) {
      if (!controller.signal.aborted)
        setPageNotice(
          err instanceof PreviewError
            ? err.message
            : "Couldn’t load that page. Try again.",
        );
    } finally {
      if (pageRequest.current === controller) {
        pageRequest.current = null;
        setChangingPage(false);
      }
    }
  }
  const canNavigate = !target && !saving && !assigning && !bulk;
  const canFocusResult =
    canNavigate && (lookup ? !!lookupID : !error && rows.length > 0);
  const chosen = rows.filter((row) => selected.includes(row.id));
  const all = rows.length > 0 && chosen.length === rows.length;
  const c = detail?.incident;
  const p = detail?.response_preview;
  const rehearsal = detail && p ? rehearsalVersion(detail) : null;
  return (
    <div
      className="response-list"
      onKeyDown={(e) => {
        // React events from portaled menus and dialogs also bubble to this list.
        if (
          !["/", "Enter", "Escape"].includes(e.key) ||
          e.defaultPrevented ||
          e.nativeEvent.isComposing ||
          e.nativeEvent.keyCode === 229 ||
          !(e.target instanceof HTMLElement) ||
          !e.currentTarget.contains(e.target) ||
          document.querySelector("[role=dialog],[role=menu]")
        )
          return;
        if (
          canNavigate &&
          e.key === "/" &&
          e.ctrlKey !== e.metaKey &&
          !e.altKey &&
          !e.shiftKey &&
          !e.repeat &&
          searchField.current &&
          !e.target.isContentEditable &&
          (e.target === searchField.current ||
            !e.target.closest('textarea, select, input:not([type="checkbox"])'))
        ) {
          e.preventDefault();
          restore.current = "";
          searchField.current.focus();
          searchField.current.select();
          return;
        }
        if (
          canNavigate &&
          e.key === "Enter" &&
          !e.altKey &&
          !e.shiftKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          (e.target === searchField.current ||
            (e.repeat && e.target === firstResult.current))
        ) {
          // Holding Enter after the focus change must not activate the row.
          e.preventDefault();
          if (!e.repeat && canFocusResult) firstResult.current?.focus();
          return;
        }
        if (e.key !== "Escape") return;
        if (
          lookup &&
          (e.target === searchField.current || e.target === firstResult.current)
        ) {
          e.preventDefault();
          setLookup("");
          searchField.current?.focus();
          return;
        }
        if (assigning) {
          e.preventDefault();
          if (!saving) {
            document.getElementById("assign-" + assigning)?.focus();
            editAssignment("");
          }
          return;
        }
        if (!bulk && !target && selected.length) {
          select([]);
          return;
        }
        if (target) {
          e.preventDefault();
          back();
        }
      }}
    >
      <div tabIndex={-1} ref={heading} className="owner-case-heading">
        {target && (
          <div className="incident-navigation">
            <button
              type="button"
              className="back"
              disabled={saving}
              onClick={back}
            >
              <ArrowLeft size={15} />
              Back to{" "}
              {linked
                ? "delivery"
                : target.fromSearch
                  ? "search"
                  : states[filter.state].toLowerCase()}
            </button>
            {position >= 0 && (canGoBack || canGoForward) && (
              <div role="group" aria-label="Matching incidents">
                <button
                  type="button"
                  title={
                    position === 0 && after
                      ? "Last incident on previous page"
                      : "Previous incident"
                  }
                  aria-label={
                    position === 0 && after
                      ? "Last incident on previous page"
                      : "Previous incident"
                  }
                  aria-disabled={navigationBusy || !canGoBack}
                  onClick={() => move(-1)}
                >
                  <ChevronLeft size={17} aria-hidden="true" />
                </button>
                <span role="status" aria-atomic="true">
                  Page {cursor.length + 1} · {position + 1} of {siblings.length}
                </span>
                <button
                  type="button"
                  title={
                    position === siblings.length - 1 && target.nextPage
                      ? "First incident on next page"
                      : "Next incident"
                  }
                  aria-label={
                    position === siblings.length - 1 && target.nextPage
                      ? "First incident on next page"
                      : "Next incident"
                  }
                  aria-disabled={navigationBusy || !canGoForward}
                  onClick={() => move(1)}
                >
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
        {changingPage && <div role="status">Loading matching incidents…</div>}
        {pageNotice && <div role="alert">{pageNotice}</div>}
        {notice && (
          <div role="status" className="success">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert">
            {target?.fromSearch && !detail && (
              <strong>Incident #{target.id} · </strong>
            )}
            {error}
          </div>
        )}
        {!target && results.length > 0 && (
          <ResultSummary
            results={results}
            clear={() => report([])}
            inspect={(id) => openCase({ id })}
            busy={saving}
          />
        )}
      </div>
      {!target && (
        <>
          <fieldset className="owner-list-tools" disabled={saving}>
            <div className="owner-case-filters">
              <select
                value={filter.state}
                aria-label="Incident state"
                onChange={(e) => change({ state: e.target.value as State })}
              >
                {Object.entries(states).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                value={filter.priority}
                aria-label="Incident priority"
                onChange={(e) => change({ priority: e.target.value })}
              >
                <option value="">All priorities</option>
                <option value="1">High</option>
                <option value="2">Medium</option>
              </select>
              <button
                type="button"
                aria-label="Refresh incidents"
                title="Refresh incidents"
                onClick={() => {
                  refreshCounts((n) => n + 1);
                  change({});
                }}
              >
                <RefreshCw size={16} />
              </button>
              <select
                value={filter.rule}
                aria-label="Incident type"
                onChange={(e) => change({ rule: e.target.value })}
              >
                <option value="">All types</option>
                {Object.entries(rules).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <input
                aria-label="Incident source"
                inputMode="numeric"
                value={filter.source}
                placeholder="Source ID"
                maxLength={20}
                onChange={(e) => {
                  if (/^([1-9][0-9]*)?$/.test(e.target.value))
                    change({ source: e.target.value }, true);
                }}
              />
            </div>
            <div className="owner-case-search">
              <IncidentSearch
                inputRef={searchField}
                canNavigate={canNavigate}
                canFocusResult={canFocusResult}
                filter={filter}
                shortcuts={shortcuts}
                loaded={!!page && !error}
                search={search}
                lookup={
                  lookup
                    ? {
                        draft: lookup,
                        id: lookupID,
                        actionRef: firstResult,
                        open: () => {
                          if (lookupID && !saving && !bulk)
                            openCase({ id: lookupID, fromSearch: true });
                        },
                      }
                    : undefined
                }
                apply={(saved) => {
                  refreshCounts((n) => n + 1);
                  change(saved);
                }}
              />
              {isActive(filter.state) && (
                <select
                  ref={assignmentFilter}
                  className="assignment-filter"
                  aria-label="Incident assignment"
                  title={assignmentLabel(
                    filter.assignment,
                    assignee
                      ? "Assigned to " + assignee
                      : "Matching incidents across all pages",
                  )}
                  aria-busy={counts === undefined}
                  value={filter.assignment}
                  onChange={(e) => change({ assignment: e.target.value })}
                >
                  <option value="">
                    {assignmentLabel("", "All assignments")}
                  </option>
                  <option value="unassigned">
                    {assignmentLabel("unassigned", "Unassigned")}
                  </option>
                  <option value="inactive">
                    {assignmentLabel("inactive", "Inactive assignments")}
                  </option>
                  <optgroup label="Assigned to">
                    {assignee && !operatorNames?.includes(assignee) && (
                      <option disabled value={filter.assignment}>
                        {filter.assignment}
                        {operatorNames ? " (unavailable)" : ""}
                      </option>
                    )}
                    {operatorNames?.map((name) => (
                      <option key={name} value={"@" + name}>
                        {assignmentLabel("@" + name, "@" + name)}
                      </option>
                    ))}
                    {!operatorNames?.length && (
                      <option disabled value="none">
                        {operatorNames === undefined
                          ? "Loading operators…"
                          : operatorNames === null
                            ? "Operators unavailable"
                            : "No eligible operators"}
                      </option>
                    )}
                  </optgroup>
                </select>
              )}
              {isActive(filter.state) && (
                <label title="Show incidents with failed notification deliveries across all pages">
                  <input
                    ref={failureFilter}
                    type="checkbox"
                    aria-label="With failures in notification delivery"
                    checked={filter.failuresOnly}
                    onChange={(e) => change({ failuresOnly: e.target.checked })}
                  />
                  With failures
                </label>
              )}
              {filter.state === "dismissed" && (
                <select
                  ref={dismissalFilter}
                  aria-label="Dismissal reason"
                  title="Filter dismissed incidents by reason across all pages"
                  value={filter.dismissalReason}
                  onChange={(e) => change({ dismissalReason: e.target.value })}
                >
                  <option value="">All reasons</option>
                  {reasonsByState.Dismissed.map((reason) => (
                    <option key={reason} value={reason}>
                      {decisionReasons[reason]}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </fieldset>
          {showAssignments && counts === null && (
            <div className="response-hint" role="status">
              {operatorNames === null
                ? "Operator names and counts are unavailable."
                : "Assignment counts are unavailable."}{" "}
              Use Refresh incidents to try again.
            </div>
          )}
          <div className="response-hint">
            Review changes affect case records only.
          </div>
          {rows.length > 0 && !error && (
            <div className="bulk-tools">
              <label>
                <input
                  type="checkbox"
                  checked={all}
                  disabled={saving}
                  ref={(field) => {
                    if (field) field.indeterminate = chosen.length > 0 && !all;
                  }}
                  onChange={() => {
                    editAssignment("");
                    select(all ? [] : rows.map((row) => row.id));
                  }}
                />
                {all ? "Clear page" : "Select page"}
              </label>
              {chosen.length > 0 && (
                <>
                  {!all && (
                    <button type="button" onClick={() => select([])}>
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    className="primary"
                    ref={bulkButton}
                    disabled={saving}
                    onClick={() => openBulk(true)}
                  >
                    Decide · {chosen.length}
                  </button>
                </>
              )}
            </div>
          )}
          {bulk && chosen.length > 0 && (
            <BulkDecisions
              rows={chosen.map((row) => ({
                id: row.id,
                version: row.version,
                title: rules[row.rule],
                context:
                  (row.source ? "Source " + row.source : "Entire location") +
                  " · " +
                  (row.priority === 1 ? "High" : "Medium"),
                assignee: row.assignee,
              }))}
              state={states[filter.state]}
              expired={expired}
              done={finishBulk}
              cancel={() => {
                openBulk(false);
                requestAnimationFrame(() => bulkButton.current?.focus());
              }}
            />
          )}
          {rows.map((row, index) => (
            <div
              className="owner-incident-row"
              key={row.id}
              data-selected={error ? undefined : selected.includes(row.id)}
            >
              {!error && (
                <label className="bulk-check">
                  <input
                    type="checkbox"
                    aria-label={
                      "Select incident " + row.id + " · " + rules[row.rule]
                    }
                    checked={selected.includes(row.id)}
                    disabled={saving}
                    onChange={() => {
                      editAssignment("");
                      select((ids) =>
                        ids.includes(row.id)
                          ? ids.filter((id) => id !== row.id)
                          : [...ids, row.id],
                      );
                    }}
                  />
                </label>
              )}
              <div className="owner-case-summary">
                <button
                  ref={index === 0 && !lookup ? firstResult : undefined}
                  disabled={saving}
                  type="button"
                  id={"owner-incident-" + row.id}
                  aria-describedby={"incident-reference-" + row.id}
                  className="response-case"
                  onClick={() => openRow(index)}
                >
                  <span>
                    {rules[row.rule]}
                    {row.delivery_failed === true && isActive(row.state) && (
                      <small
                        className="case-delivery-failed"
                        title="Open the incident to check current delivery and attempt history"
                      >
                        <AlertCircle size={14} aria-hidden="true" />
                        Delivery failed
                      </small>
                    )}
                    <AssignmentLabel row={row} />
                    {groupLabel(row) && (
                      <small className="case-group">{groupLabel(row)}</small>
                    )}
                    <CaseReason c={row} />
                  </span>
                  <span className={"response-priority p" + row.priority}>
                    {row.priority === 1 ? "High" : "Medium"}
                  </span>
                  <ChevronRight size={16} />
                </button>
                <IncidentNumber id={row.id}>
                  {caseSource(row)} · {stamp(row.last_at)}
                </IncidentNumber>
              </div>
              {!error && !selected.length && (
                <div className="owner-row-actions">
                  <CaseDecision c={row} busy={saving} save={save} />
                  {isActive(row.state) && (
                    <AssignmentTrigger
                      row={row}
                      open={assigning === row.id}
                      saving={saving}
                      toggle={() =>
                        editAssignment(assigning === row.id ? "" : row.id)
                      }
                    />
                  )}
                </div>
              )}
              {!error &&
                !selected.length &&
                assigning === row.id &&
                isActive(row.state) && (
                  <InlineAssignment
                    row={row}
                    read={readAssignment}
                    saving={saving}
                    save={save}
                    refreshList={() => {
                      restore.current = row.id;
                      refreshCounts((n) => n + 1);
                      refresh();
                    }}
                  />
                )}
            </div>
          ))}
          {page?.incidents.length === 0 && (
            <div role="status">{emptyListMessage(filter, !!after)}</div>
          )}
          {(!page?.incidents.length ||
            filter.state !== clean.state ||
            filter.failuresOnly ||
            filter.assignment ||
            filter.dismissalReason ||
            filter.q ||
            filter.source ||
            filter.rule ||
            filter.priority) && (
            <button
              type="button"
              className="back"
              disabled={saving}
              onClick={() => change(clean)}
            >
              Reset filters
            </button>
          )}
          <div className="owner-case-actions">
            {after && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setCursor(cursor.slice(0, -1));
                  refresh();
                }}
              >
                Previous
              </button>
            )}
            {page?.next && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setCursor([...cursor, page.next!]);
                  refresh();
                }}
              >
                Next
              </button>
            )}
          </div>
        </>
      )}
      {!error && !page && !detail && (
        <div
          className="skeleton"
          role="status"
          aria-label="Loading incident data"
        />
      )}
      {!changingPage && detail && c && (
        <>
          <h2>
            {rules[c.rule]} · {states[c.state]}
          </h2>
          <IncidentNumber key={c.id} id={c.id}>
            {caseSource(c)} · {c.priority === 1 ? "High" : "Medium"} priority ·{" "}
            {stamp(c.last_at)}
          </IncidentNumber>
          <CaseReason c={c} />
          {!error && (
            <div className="owner-decision-line">
              <strong>Decision</strong>
              <CaseDecision key={c.version} c={c} busy={saving} save={save} />
            </div>
          )}
          {!error && isActive(c.state) && (
            <Assignment
              key={c.version}
              detail={detail}
              saving={saving}
              save={save}
            />
          )}
          <DeliveryHistory key={"delivery:" + c.id} id={c.id} expired={expired}>
            {!error && isActive(c.state) && (
              <IncidentDelivery
                key={c.id + ":" + c.version + ":" + c.state}
                record={c}
                expired={expired}
                busy={saving}
                reload={() => openCase({ id: c.id })}
              />
            )}
          </DeliveryHistory>
          {!error &&
            !saving &&
            (p ? (
              <details
                key={c.id + ":" + c.version}
                className="owner-case-preview"
              >
                <summary>
                  Response preview · {statusLabels[p.status]}
                  {p.safeguards.evidence === "partial"
                    ? " · Incomplete evidence"
                    : p.safeguards.evidence === "missing"
                      ? " · Missing evidence"
                      : ""}
                </summary>
                <PreviewCard
                  playbook={ownerPlaybook(c.rule)}
                  plan={p}
                  version={rehearsal}
                  owner={{
                    async check(signal) {
                      let expired = false;
                      try {
                        const current = await readDetail(c.id, signal, () => {
                          expired = true;
                          expiredRef.current();
                        });
                        const latest = rehearsalVersion(current);
                        if (!latest) return "unavailable";
                        return latest === rehearsal ? "current" : "changed";
                      } catch (error) {
                        if (expired) return "expired";
                        throw error;
                      }
                    },
                    reload: () => openCase({ id: c.id }),
                  }}
                  scope={
                    "Incident " +
                    c.id +
                    " · " +
                    caseSource(c) +
                    " · Case v" +
                    c.version +
                    " · Policy v" +
                    p.policy_version +
                    " · " +
                    detail.evidence.length +
                    " of " +
                    c.hits +
                    " records"
                  }
                  cancel={back}
                />
                <small>
                  Checked {stamp(p.checked_at)} · Execution disabled
                </small>
              </details>
            ) : (
              <div className="response-hint">
                <span role="status">Response preview unavailable.</span>{" "}
                <button
                  className="rehearse-toggle"
                  type="button"
                  title="Read the latest case and response policy"
                  onClick={() => {
                    openCase({ id: c.id });
                  }}
                >
                  Reload case
                </button>
              </div>
            ))}
          <CaseEvidence detail={detail} expired={expired} />
          {!error && (
            <DuplicateIncidents
              key={c.id + ":" + c.version}
              detail={detail}
              busy={saving}
              read={(id, signal) => readDetail(id, signal, expiredRef.current)}
              save={(choice) => save(c, choice)}
              describe={(peer) => (
                <>
                  <strong>
                    #{peer.id} · {rules[peer.rule]}
                  </strong>
                  <small>
                    {states[peer.state]} ·{" "}
                    {peer.source ? "Source " + peer.source : "Entire location"}{" "}
                    · {stamp(peer.last_at)}
                  </small>
                </>
              )}
              evidence={(peer) => (
                <CaseEvidence comparing detail={peer} expired={expired} />
              )}
            />
          )}
        </>
      )}
    </div>
  );
}
