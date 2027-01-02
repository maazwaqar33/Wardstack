import { createContext, useContext } from "react";
import { UserRoundPlus, UserRoundCheck } from "lucide-react";
import { Tip } from "./Primitives";
import type { Incident } from "./data";
type Assignments = {
  mine: ReadonlySet<string>;
  last: Incident | null;
  toggle: (item: Incident, origin: HTMLButtonElement, undo?: boolean) => void;
};
export const SampleOwners = createContext<Assignments | null>(null);
export function AssignmentUndo() {
  const owners = useContext(SampleOwners);
  const item = owners?.last;
  if (!owners || !item) return null;
  return (
    <div className="assignment-undo">
      <span>
        {item.id} ·{" "}
        {owners.mine.has(item.id) ? "Assigned to you" : "Unassigned"}
      </span>
      <button
        type="button"
        aria-label={"Undo assignment change for " + item.id}
        onClick={(e) => owners.toggle(item, e.currentTarget, true)}
      >
        Undo
      </button>
    </div>
  );
}
export function SampleAssignment({
  item,
  compact = false,
}: {
  item: Incident;
  compact?: boolean;
}) {
  const owners = useContext(SampleOwners);
  if (!owners) return null;
  const mine = owners.mine.has(item.id);
  const label = mine ? "Remove my assignment" : "Assign to me";
  const Icon = mine ? UserRoundCheck : UserRoundPlus;
  return (
    <Tip label={label}>
      <button
        type="button"
        className="sample-owner"
        data-incident={item.id}
        data-compact={compact}
        aria-label={label + " · " + item.id + " · " + item.title}
        aria-pressed={mine}
        onClick={(e) => owners.toggle(item, e.currentTarget)}
      >
        <Icon size={16} />
        {!compact && (mine ? "Assigned to me" : "Assign to me")}
      </button>
    </Tip>
  );
}
