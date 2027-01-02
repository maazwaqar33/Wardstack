import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  healthDestinations,
  type HealthDestination,
} from "./healthDestinations";

export type Panel = HealthDestination["target"];
const initialPins: Panel[] = ["issues", "operations", "releases"];
export function HealthShortcuts({
  open,
}: {
  open: (destination: HealthDestination) => void;
}) {
  const [pins, setPins] = useState(initialPins);
  const [editing, edit] = useState(false);
  const changed = pins.join("/") !== initialPins.join("/");
  return (
    <div className="health-shortcuts">
      <nav aria-label="App health shortcuts">
        {pins.map((key) => {
          const item = healthDestinations.find((d) => d.target === key);
          if (!item) return null;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                edit(false);
                open(item);
              }}
            >
              {item.title}
            </button>
          );
        })}
        {!pins.length && <small>No shortcuts pinned</small>}
        <button
          type="button"
          aria-expanded={editing}
          aria-controls="health-edit"
          onClick={() => edit(!editing)}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          {editing ? "Done" : "Customize"}
        </button>
      </nav>
      <div hidden={!editing} id="health-edit">
        <fieldset>
          <legend>Pin shortcuts for this session</legend>
          {healthDestinations.map(({ title, target }) => (
            <label key={target}>
              <input
                type="checkbox"
                checked={pins.includes(target)}
                onChange={(e) => {
                  setPins(
                    e.target.checked
                      ? [...pins, target]
                      : pins.filter((p) => p !== target),
                  );
                }}
              />
              {title}
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          disabled={!changed}
          onClick={() => setPins(initialPins)}
        >
          Reset shortcuts
        </button>
      </div>
    </div>
  );
}
