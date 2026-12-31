import { ChevronDown, RadioTower } from "lucide-react";
import { Timestamp, duration } from "./CollectorHealth";

const reasons = {
  reporting: "Reporting resumed",
  rotated: "Certificate rotated",
  revoked: "Access revoked",
};

type Gap = {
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
        (gap.closed_at === undefined
          ? i === 0 && gap.resolution === undefined
          : validTime(gap.closed_at) &&
            (gap.resolution === undefined ||
              (typeof gap.resolution === "string" &&
                Object.hasOwn(reasons, gap.resolution)))),
    )
  );
}

function GapRecord({ gap, assessedAt }: { gap: Gap; assessedAt: string }) {
  const open = !gap.closed_at;
  const reason = gap.resolution
    ? reasons[gap.resolution]
    : "Closure reason unavailable";
  const elapsed =
    Date.parse(gap.closed_at ?? assessedAt) - Date.parse(gap.opened_at);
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
        <dt>Gap opened</dt>
        <dd>
          <Timestamp iso={gap.opened_at} />
        </dd>
        {gap.closed_at && (
          <>
            <dt>Gap closed</dt>
            <dd>
              <Timestamp iso={gap.closed_at} />
            </dd>
          </>
        )}
      </dl>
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
  assessedAt,
}: {
  history?: ReportingWindow;
  assessedAt: string;
}) {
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
      <GapRecord gap={latest} assessedAt={assessedAt} />
      {older.length > 0 && (
        <details>
          <summary>
            Earlier gaps ({older.length})<ChevronDown size={16} />
          </summary>
          <ol>
            {older.map((gap, i) => (
              <li key={i}>
                <GapRecord gap={gap} assessedAt={assessedAt} />
              </li>
            ))}
          </ol>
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
