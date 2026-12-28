import { ChevronRight, Server } from "lucide-react";
import type { Incident, Asset } from "./data";
import { assets } from "./data";
import {
  CaseActions,
  statusOf,
  type CaseLog,
  type Update,
} from "./CaseActions";
export function Badge({ label }: { label: string }) {
  return (
    <span className={"badge " + label}>
      <i />
      {label}
    </span>
  );
}

export function IncidentRows({
  log,
  items,
  open,
  reviewed,
  toggle,
  update,
}: {
  items: Incident[];
  log: CaseLog;
  open: (item: Incident | Asset, items?: Incident[]) => void;
  reviewed: string[];
  toggle: (id: string) => void;
  update: Update;
}) {
  return (
    <div className="case-list">
      <div className="case-columns" aria-hidden="true">
        <span>Incident</span>
        <span>Status</span>
        <span>Assignee</span>
        <span>Decision</span>
        <span>Review</span>
      </div>
      <ul aria-label="Incidents">
        {items.map((item) => {
          const state = statusOf(log, item.id);
          const history = log[item.id] ?? [];
          const urgent =
            item.level === "Critical" &&
            (state === "Open" || state === "Investigating");
          return (
            <li
              key={item.id}
              data-case-id={item.id}
              className={urgent ? "urgent" : undefined}
              aria-label={item.id}
            >
              <div className="case-identity">
                <button
                  className="case-open"
                  aria-haspopup="dialog"
                  data-case-id={item.id}
                  onClick={(e) => {
                    e.currentTarget.focus({ preventScroll: true });
                    open(item, items);
                  }}
                >
                  <span className="row-title">{item.title}</span>
                  <ChevronRight size={15} />
                </button>
                <div className="case-context">
                  <Badge label={item.level} />
                  <span className="mobile-state">{state}</span>
                  <span className="case-id">{item.id}</span>
                  <button
                    className="inline-asset"
                    onClick={() =>
                      open(assets.find((a) => a.name === item.asset)!)
                    }
                  >
                    <Server size={13} />
                    {item.asset}
                  </button>
                  <span>
                    <span className="sr-only">Last seen </span>
                    {item.age} ago
                  </span>
                </div>
                {urgent && (
                  <p className="next-check">
                    {item.evidence} {item.next}
                  </p>
                )}
              </div>
              <span className={"state-label " + state}>
                <i />
                {state}
              </span>
              <CaseActions
                key={history.length}
                inline
                id={item.id}
                history={history}
                update={update}
                reviewed={reviewed.includes(item.id)}
                toggle={() => toggle(item.id)}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
