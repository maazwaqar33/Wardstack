import { ChevronRight, Server, Eye } from "lucide-react";
import { assets, type Incident, type Asset } from "./data";
import { SampleAssignment } from "./SampleAssignment";
import {
  CaseActions,
  activeCase,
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
  update,
}: {
  items: Incident[];
  log: CaseLog;
  open: (item: Incident | Asset, items?: Incident[], preview?: boolean) => void;
  update: Update;
}) {
  return (
    <div className="case-list">
      <div className="case-columns" aria-hidden="true">
        <span>Incident</span>
        <span>Asset</span>
        <span>Last seen</span>
        <span>Decision</span>
      </div>
      <ul aria-label="Incidents">
        {items.map((item) => {
          const history = log[item.id] ?? [];
          const urgent = item.level === "Critical" && activeCase(log, item.id);
          return (
            <li key={item.id} data-case-id={item.id} aria-label={item.id}>
              <button
                className="case-open"
                aria-haspopup="dialog"
                data-case-id={item.id}
                onClick={(e) => {
                  e.currentTarget.focus({ preventScroll: true });
                  open(item, items);
                }}
              >
                <Badge label={item.level} />
                <span className="row-title">{item.title}</span>
                <ChevronRight size={15} />
              </button>
              <button
                className="inline-asset"
                onClick={() => open(assets.find((a) => a.name === item.asset)!)}
              >
                <Server size={14} />
                {item.asset}
              </button>
              <div className="case-age sample-owner-age">
                <span>
                  <span className="sr-only">Last seen </span>
                  {item.age} ago
                </span>
                <SampleAssignment item={item} compact />
              </div>
              {history[0]?.state === "Blocked" ? (
                <p className="next-check">{history[0].reason}</p>
              ) : (
                urgent && (
                  <p className="next-check">
                    <span>
                      {item.evidence} <strong>{item.next}</strong>
                    </span>
                    <button
                      className="preview-link"
                      aria-label={"Preview response for " + item.id}
                      aria-haspopup="dialog"
                      onClick={(e) => {
                        e.currentTarget.focus({ preventScroll: true });
                        open(item, items, true);
                      }}
                    >
                      <Eye size={14} />
                      Preview response
                    </button>
                  </p>
                )
              )}
              <CaseActions
                key={history.length}
                inline
                incident={item}
                history={history}
                update={update}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
