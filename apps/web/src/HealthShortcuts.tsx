import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  healthDestinations,
  type HealthDestination,
} from "./healthDestinations";

export type Panel = HealthDestination["target"];
const cardNames = {
  issues: "Error events",
  services: "Checkout p95",
  uptime: "Uptime checks",
  job: "Receipt worker",
};
export type SummaryCard = keyof typeof cardNames;
export const initialCards: SummaryCard[] = [
  "issues",
  "services",
  "uptime",
  "job",
];
const initialPins: Panel[] = ["issues", "operations", "releases"];
export function HealthShortcuts({
  open,
  cards,
  arrange,
}: {
  cards: SummaryCard[];
  arrange: (next: SummaryCard[]) => void;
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
        <fieldset>
          <legend>Summary cards</legend>
          {initialCards.map((id) => {
            const index = cards.indexOf(id);
            const name = cardNames[id];
            return (
              <div key={id} className="card-choice">
                <label>
                  <input
                    type="checkbox"
                    checked={index >= 0}
                    onChange={(e) =>
                      arrange(
                        e.target.checked
                          ? [...cards, id]
                          : cards.filter((c) => c !== id),
                      )
                    }
                  />
                  {name}
                </label>
                {index >= 0 && (
                  <select
                    aria-label={name + " position"}
                    value={index}
                    onChange={(e) => {
                      const next = cards.filter((c) => c !== id);
                      next.splice(Number(e.target.value), 0, id);
                      arrange(next);
                    }}
                  >
                    {cards.map((_, i) => (
                      <option key={i} value={i}>
                        {i + 1}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </fieldset>
        <button
          type="button"
          disabled={cards.join("/") === initialCards.join("/")}
          onClick={() => arrange(initialCards)}
        >
          Reset cards
        </button>
        {!cards.length && <small>All summary cards hidden</small>}
      </div>
    </div>
  );
}
