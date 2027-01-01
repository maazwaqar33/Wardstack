import { useState } from "react";
import {
  compareVitalBudget,
  type VitalReading,
  type webVitals,
} from "../../../packages/observability/diagnostics";
import { validVital } from "../../../packages/observability/browserVitals";

type Metric = VitalReading["metric"];
type Draft = Record<Metric, string> & { minimum: string };
const defaults: Draft = { LCP: "2200", INP: "220", CLS: "0.12", minimum: "5" };
const metrics = ["LCP", "INP", "CLS"] as const;

function display(metric: Metric, value: number) {
  const precision = metric === "CLS" ? 3 : 1;
  const formatted = Number(value.toFixed(precision));
  const unit = metric === "CLS" ? "" : " ms";
  if (value !== 0 && !formatted) return "<" + 10 ** -precision + unit;
  return formatted + unit;
}

export function VitalBudget({
  readings,
  page,
  baseline,
  candidate,
}: {
  readings: ReturnType<typeof webVitals>;
  page: number;
  baseline: string;
  candidate: string;
}) {
  const [drafts, edit] = useState<Record<number, Draft>>({});
  const draft = drafts[page] ?? defaults;
  function update(field: keyof Draft, text: string) {
    edit((previous) => ({
      ...previous,
      [page]: { ...(previous[page] ?? defaults), [field]: text },
    }));
  }
  const minimum = Number(draft.minimum);
  const limits = {
    LCP: Number(draft.LCP),
    INP: Number(draft.INP),
    CLS: Number(draft.CLS),
  };
  const validMinimum =
    Number.isInteger(minimum) && minimum >= 1 && minimum <= 10000;
  const valid = (metric: Metric) =>
    draft[metric] !== "" && validVital(metric, limits[metric]);
  const rows =
    validMinimum && metrics.every(valid)
      ? compareVitalBudget(readings, baseline, candidate, { minimum, limits })
      : null;
  const over = rows?.filter(
    (row) => row.current.status === "Over budget",
  ).length;
  const held = rows?.filter((row) => row.current.value === null).length;
  return (
    <details className="ah-budget">
      <summary>
        Page budgets · v{candidate} ·{" "}
        {rows ? (
          <>
            {over} over · {held} unavailable
          </>
        ) : (
          "Check limits"
        )}
      </summary>
      <p>
        Sample limits · v{baseline} to v{candidate} · Lower is better
      </p>
      <div className="ah-project-fields">
        {metrics.map((metric) => (
          <label key={metric}>
            {metric} limit {metric === "CLS" ? "(score)" : "(ms)"}
            <input
              type="number"
              min="0"
              max={metric === "CLS" ? 1000 : 86400000}
              step="any"
              value={draft[metric]}
              aria-invalid={!valid(metric)}
              onChange={(event) => update(metric, event.target.value)}
            />
          </label>
        ))}
        <label>
          Minimum samples
          <input
            type="number"
            min="1"
            max="10000"
            value={draft.minimum}
            aria-invalid={!validMinimum}
            onChange={(event) => update("minimum", event.target.value)}
          />
        </label>
      </div>
      <div role="status">
        {!rows ? (
          <p>Enter nonnegative limits and 1–10,000 whole samples.</p>
        ) : (
          rows.map(({ metric, current, previous, change }) => (
            <section className="ah-signal" key={metric}>
              <strong>
                {metric} · {current.status}
              </strong>
              <p>
                {[previous, current]
                  .map(
                    (row) =>
                      "v" +
                      row.release +
                      " · " +
                      (row.value === null
                        ? row.status
                        : display(metric, row.value)) +
                      " (" +
                      row.count +
                      ")",
                  )
                  .join(" → ")}
              </p>
              <p>
                {change === null
                  ? "Change unavailable"
                  : change === 0
                    ? "Unchanged"
                    : (change > 0 ? "Increased by " : "Decreased by ") +
                      display(metric, Math.abs(change))}
              </p>
            </section>
          ))
        )}
      </div>
      <button
        type="button"
        className="ah-gap"
        onClick={() => edit((state) => ({ ...state, [page]: defaults }))}
      >
        Reset page limits
      </button>
    </details>
  );
}
