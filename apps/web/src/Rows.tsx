import { CheckCheck, Server, ChevronRight } from "lucide-react";
import type { Incident } from "./data";
export function Badge({ label }: { label: string }) {
  return (
    <span className={"badge " + label}>
      <i />
      {label}
    </span>
  );
}
export function IncidentRows({
  items,
  open,
  reviewed,
}: {
  items: Incident[];
  open: (item: Incident) => void;
  reviewed: string[];
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>Incident</th>
          <th>Severity</th>
          <th className="secondary">Asset</th>
          <th className="secondary">Status</th>
          <th>Detected</th>
          <th aria-label="Details" />
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id} onClick={() => open(item)}>
            <td>
              <button
                className="row-title"
                onClick={(e) => {
                  e.stopPropagation();
                  open(item);
                }}
              >
                {item.title}
              </button>
              <small>
                {item.id}
                <span> · {item.asset}</span>
              </small>
            </td>
            <td>
              <Badge label={item.level} />
            </td>
            <td className="secondary">
              <span className="inline">
                <Server size={14} /> {item.asset}
              </span>
            </td>
            <td className="secondary">
              {reviewed.includes(item.id) ? (
                <span className="inline">
                  <CheckCheck size={15} />
                  Reviewed
                </span>
              ) : (
                <span className="inline">
                  <i className="open-dot" />
                  Open
                </span>
              )}
            </td>
            <td>{item.age} ago</td>
            <td>
              <ChevronRight size={16} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
