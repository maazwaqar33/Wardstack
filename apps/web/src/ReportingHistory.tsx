import { ChevronDown, RadioTower } from "lucide-react";
import { useState } from "react";
import { Timestamp, duration } from "./CollectorHealth";
import { EventReference, type TimelineEvent } from "./EventTimeline";

const reasons = {
  reporting: "Reporting resumed",
  rotated: "Certificate rotated",
  revoked: "Access revoked",
};

type Gap = {
  opening_event_id?: string;
  closure_event_id?: string;
  last_seen: string;
  opened_at: string;
  closed_at?: string;
  resolution?: keyof typeof reasons;
};

export type ReportingWindow = {
  gaps: Gap[];
  limited: boolean;
};

function validTime(value: string) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function validReferences(gap: Gap) {
  const opening = gap.opening_event_id;
  if (opening === undefined) return gap.closure_event_id === undefined;
  return (
    typeof opening === "string" &&
    /^ws1:[1-9]\d{0,19}:[1-9]\d{0,19}:gap\.opened:[1-9]\d{0,19}$/.test(
      opening,
    ) &&
    (gap.closure_event_id === undefined ||
      (!!gap.closed_at &&
        gap.closure_event_id === opening.replace("gap.opened", "gap.closed")))
  );
}

function validHistory({ gaps, limited }: ReportingWindow) {
  return (
    Array.isArray(gaps) &&
    gaps.length <= 10 &&
    typeof limited === "boolean" &&
    (!limited || gaps.length === 10) &&
    gaps.every(
      (gap, i) =>
        validTime(gap?.last_seen) &&
        validTime(gap.opened_at) &&
        validReferences(gap) &&
        (gap.closed_at === undefined
          ? i === 0 && gap.resolution === undefined
          : validTime(gap.closed_at) &&
            (gap.resolution === undefined ||
              (typeof gap.resolution === "string" &&
                Object.hasOwn(reasons, gap.resolution)))),
    )
  );
}

type Lookup = {
  assessedAt: string;
  source?: string;
  sample: boolean;
  onExpiry?: () => void;
};

function GapTransition({
  gap,
  lookup,
  closed = false,
}: {
  gap: Gap;
  lookup: Lookup;
  closed?: boolean;
}) {
  const { source, sample, onExpiry, assessedAt } = lookup;
  const at = closed ? gap.closed_at : gap.opened_at;
  if (!at) return null;
  const type = closed ? "gap.closed" : "gap.opened";
  const label = closed ? "Gap closed" : "Gap opened";
  const id = closed ? gap.closure_event_id : gap.opening_event_id;
  const summary = (
    <>
      <span>{label}</span>
      <Timestamp iso={at} />
      <ChevronDown size={15} aria-hidden="true" />
    </>
  );
  if (source && id) {
    if (sample) {
      const recovered = gap.resolution === "reporting";
      const event: TimelineEvent = {
        version: 1,
        id,
        type,
        source,
        workspace: "1",
        location: "1",
        recorded_at: at,
        action: closed ? (gap.resolution ?? "unknown") : "missing",
        outcome: !closed ? "attention" : recovered ? "success" : "recorded",
        risk: !closed ? "high" : recovered ? "low" : "unknown",
        evidence: {
          collection: "signal_gaps",
          key: id.slice(id.lastIndexOf(":") + 1),
          rule_version: 1,
          last_seen: closed ? undefined : gap.last_seen,
        },
      };
      return <EventReference sample={event}>{summary}</EventReference>;
    }
    if (onExpiry) {
      const matches = (event: TimelineEvent) =>
        event.type === type &&
        event.source === source &&
        event.recorded_at === at &&
        event.evidence.collection === "signal_gaps" &&
        id ===
          [
            "ws1",
            event.workspace,
            event.location,
            type,
            event.evidence.key,
          ].join(":") &&
        (closed
          ? !gap.resolution || event.action === gap.resolution
          : event.evidence.last_seen === gap.last_seen);
      return (
        <EventReference
          id={id}
          expired={onExpiry}
          matches={matches}
          refreshKey={assessedAt}
        >
          {summary}
        </EventReference>
      );
    }
  }
  return (
    <div className="gap-heading">
      <span>{label}</span>
      <Timestamp iso={at} />
      <span>Record unavailable</span>
    </div>
  );
}

function GapRecord({ gap, lookup }: { gap: Gap; lookup: Lookup }) {
  const open = !gap.closed_at;
  const reason = gap.resolution
    ? reasons[gap.resolution]
    : "Closure reason unavailable";
  const elapsed =
    Date.parse(gap.closed_at ?? lookup.assessedAt) - Date.parse(gap.opened_at);
  const skew =
    Date.parse(gap.last_seen) > Date.parse(gap.opened_at) || elapsed < 0;
  return (
    <div className="gap-record">
      <div className="gap-heading">
        <b data-warning={open}>{open ? "Open gap" : reason}</b>
        {skew ? (
          <span data-warning="true">Check timestamps</span>
        ) : (
          <span>
            Open for {duration(elapsed)}
            {open && " at lookup"}
          </span>
        )}
      </div>
      <dl className="collector-times">
        <dt>Last report before gap</dt>
        <dd>
          <Timestamp iso={gap.last_seen} />
        </dd>
      </dl>
      <GapTransition gap={gap} lookup={lookup} />
      <GapTransition gap={gap} lookup={lookup} closed />
      {!open && gap.resolution !== "reporting" && (
        <p className="inventory-note">
          This closure does not confirm that reporting resumed.
        </p>
      )}
    </div>
  );
}

export function ReportingHistory({
  history,
  ...lookup
}: Lookup & {
  history?: ReportingWindow;
}) {
  const [showOlder, setShowOlder] = useState(false);
  if (!history || !validHistory(history)) {
    return (
      <div className="inventory-note">
        Reporting history unavailable for this lookup.
      </div>
    );
  }
  const [latest, ...older] = history.gaps;
  if (!latest)
    return (
      <div className="inventory-note">
        No open gap or closure recorded in 24 hours. Brief interruptions can go
        undetected.
      </div>
    );
  return (
    <div
      className="collector reporting-history"
      role="group"
      aria-label="Reporting history"
    >
      <div className="collector-heading">
        <RadioTower size={16} aria-hidden="true" />
        Reporting history
      </div>
      <GapRecord
        key={latest.opening_event_id ?? latest.opened_at}
        gap={latest}
        lookup={lookup}
      />
      {older.length > 0 && (
        <details
          open={showOlder}
          onToggle={(e) => setShowOlder(e.currentTarget.open)}
        >
          <summary>
            Earlier gaps ({older.length})<ChevronDown size={16} />
          </summary>
          {showOlder && (
            <ol>
              {older.map((gap) => (
                <li key={gap.opening_event_id ?? gap.opened_at}>
                  <GapRecord gap={gap} lookup={lookup} />
                </li>
              ))}
            </ol>
          )}
        </details>
      )}
      {history.limited && (
        <div className="inventory-note">
          Showing 10 gaps. Earlier closures are omitted.
        </div>
      )}
    </div>
  );
}
