import { CheckCheck, CircleCheck, ChevronRight, Server } from "lucide-react";
import type { Incident } from "./data";
import { statusOf, type CaseLog } from "./CaseActions";
import { Tip } from "./Primitives";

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
}: {
  items: Incident[];
  log: CaseLog;
  open: (item: Incident, items: Incident[]) => void;
  reviewed: string[];
  toggle: (id: string) => void;
}) {
  return (
    <div className="case-list">
      <div className="case-columns" aria-hidden="true">
        <span>Severity</span>
        <span>Incident</span>
        <span className="host-column">Asset</span>
        <span>Status</span>
        <span>Last seen</span>
        <span>Review</span>
      </div>
      <ul aria-label="Incidents">
        {items.map((item) => {
          const state = statusOf(log, item.id);
          const done = reviewed.includes(item.id);
          const action = done ? "Undo review" : "Mark reviewed";
          return (
            <li key={item.id}>
              <button
                className="case-open"
                onClick={(e) => {
                  e.currentTarget.focus({ preventScroll: true });
                  open(item, items);
                }}
                data-case-id={item.id}
                aria-haspopup="dialog"
              >
                <Badge label={item.level} />
                <span className="case-name">
                  <span className="row-title">{item.title}</span>
                  <small>
                    {item.id}
                    <span> · {item.asset}</span>
                  </small>
                </span>
                <span className="host-column">
                  <Server size={14} />
                  {item.asset}
                </span>
                <span className={"state-label " + state}>
                  <i />
                  {state}
                </span>
                <span className="case-age">
                  <span className="sr-only">Last seen </span>
                  {item.age} ago
                </span>
                <ChevronRight className="case-arrow" size={16} />
              </button>
              <Tip label={action}>
                <button
                  className="review-toggle"
                  aria-label={(done ? "Undo review for " : "Review ") + item.id}
                  data-reviewed={done}
                  onClick={() => toggle(item.id)}
                >
                  {done ? <CheckCheck size={19} /> : <CircleCheck size={19} />}
                  <span>{done ? "Undo" : "Review"}</span>
                </button>
              </Tip>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
