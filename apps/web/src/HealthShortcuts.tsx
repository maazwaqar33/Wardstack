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
  logs: "Log errors",
  database: "Slow calls",
  frames: "Mapped frames",
};
export type SummaryCard = keyof typeof cardNames;
export const initialCards: SummaryCard[] = [
  "issues",
  "services",
  "uptime",
  "job",
];
type Layout = { name: string; cards: SummaryCard[]; pins: Panel[] };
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
  const [saved, save] = useState<Layout[]>([]);
  const [undo, remember] = useState<Layout[] | null>(null);
  const [name, rename] = useState("");
  const [message, announce] = useState("");
  const label = name.trim().replace(/\s+/g, " ");
  const selected = saved.findIndex(
    (v) => v.name.toLowerCase() === label.toLowerCase(),
  );
  const current = saved[selected];
  const same = (layout: Layout) =>
    layout.cards.join("/") === cards.join("/") &&
    layout.pins.join("/") === pins.join("/");
  const full = saved.length >= 8 && selected < 0;
  function change(next: Layout[], notice: string) {
    remember(saved);
    save(next);
    announce(notice);
  }
  function apply(layout: Layout) {
    setPins(layout.pins);
    arrange(layout.cards);
    rename(layout.name);
    announce("Layout applied.");
  }
  const changed = pins.join("/") !== initialPins.join("/");
  return (
    <div className="health-shortcuts">
      <nav aria-label="App health shortcuts">
        {saved.length > 0 && (
          <select
            aria-label="Dashboard layout"
            value={current && same(current) ? selected : -1}
            onChange={(e) => {
              const i = Number(e.target.value);
              if (i === -2)
                apply({ name: "", pins: initialPins, cards: initialCards });
              else if (saved[i]) apply(saved[i]);
            }}
          >
            <option disabled value={-1}>
              Layouts
            </option>
            <option value={-2}>Default layout</option>
            {saved.map((layout, i) => (
              <option key={layout.name} value={i}>
                {layout.name}
              </option>
            ))}
          </select>
        )}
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
          {(Object.keys(cardNames) as SummaryCard[]).map((id) => {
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
        <form
          autoComplete="off"
          className="layout-save"
          onSubmit={(e) => {
            e.preventDefault();
            if (!label || full || current) return;
            change(
              [...saved, { name: label, cards, pins }],
              "Layout saved for this session.",
            );
            rename(label);
          }}
        >
          <label>
            Layout name
            <input
              value={name}
              maxLength={32}
              placeholder="Release review"
              onChange={(e) => {
                rename(e.target.value);
                announce("");
              }}
            />
          </label>
          {current ? (
            <>
              <button
                type="button"
                disabled={same(current)}
                onClick={() =>
                  change(
                    saved.map((v) =>
                      v === current ? { ...v, cards, pins } : v,
                    ),
                    "Layout updated.",
                  )
                }
              >
                Update {current.name}
              </button>
              <button
                type="button"
                onClick={() => {
                  change(
                    saved.filter((v) => v !== current),
                    "Layout removed. Current display kept.",
                  );
                  rename("");
                }}
              >
                Remove {current.name}
              </button>
            </>
          ) : (
            <button type="submit" disabled={full || !label}>
              Save layout
            </button>
          )}
          {undo && (
            <button
              type="button"
              onClick={() => {
                save(undo);
                remember(null);
                announce("Saved layouts restored.");
              }}
            >
              Undo save or removal
            </button>
          )}
          <small role="status">
            {full
              ? "Eight layouts saved. Choose a layout to update or remove it."
              : message}
          </small>
        </form>
      </div>
    </div>
  );
}
