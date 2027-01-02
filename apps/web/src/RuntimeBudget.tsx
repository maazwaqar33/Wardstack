import { useState } from "react";
import {
  runtimeBudget,
  runtimeModes,
  type RuntimeLimits,
  type RuntimePair,
} from "../../../packages/observability/runtimeBudget";
import "./runtimeBudget.css";

const scope = {
  project: 1,
  service: 1,
  environment: "production",
  runtime: "node",
  release: "2.8.0",
  workload: 1,
} as const;
const baseline = {
  operations: 2000,
  elapsedUs: 4000000,
  cpuUs: 900000,
  peakKiB: 10240,
};
const defaults = { elapsedUs: 20, cpuUs: 10, peakKiB: 2048, lossBps: 5 };
const dimensions = [
  ["elapsedUs", "Elapsed", "µs/op", [5, 10, 20, 50, 100]],
  ["cpuUs", "CPU", "µs/op", [2, 5, 10, 25, 50]],
  ["peakKiB", "Peak memory", "KiB", [512, 1024, 2048, 4096, 8192]],
  ["lossBps", "Loss", "bp", [0, 1, 5, 10, 25]],
] as const;
const labels = {
  local: "Local",
  unavailable: "Sink unavailable",
  connected: "Connected",
};
const status = {
  within: "Within limits",
  exceeded: "Over budget",
  incomplete: "Incomplete",
  missing: "Missing",
  insufficient: "Too few operations",
};

function sample(settled: boolean): RuntimePair[] {
  return runtimeModes.map((mode, i) => ({
    scope,
    mode,
    baseline,
    enabled: {
      operations: 2000,
      elapsedUs: [4020000, 4050000, 4030000][i],
      cpuUs: [912000, 924000, 918000][i],
      peakKiB: [11264, 13312, 11776][i],
    },
    delivery: {
      expected: 2000,
      received: [2000, settled ? 1996 : 0, 1999][i],
      pending: mode === "unavailable" && !settled ? 2000 : 0,
    },
  }));
}

export function RuntimeBudget() {
  const [limits, setLimits] = useState<RuntimeLimits>(defaults);
  const [settled, setSettled] = useState(false);
  const report = runtimeBudget(
    { scope, minimum: 1000, limits },
    sample(settled),
  );
  return (
    <details className="runtime-budget">
      <summary>Preview runtime budgets · Fictional workload</summary>
      <div className="ah-project">
        <p>
          Sample only · 2,000 operations per run. Compare added elapsed time,
          CPU and peak memory with capture off. Loss uses independent receipts.
          One basis point (bp) is 0.01%.
        </p>
        <div className="ah-project-fields">
          {dimensions.map(([key, label, unit, choices]) => (
            <label key={key}>
              {label} limit
              <select
                value={limits[key]}
                onChange={(e) =>
                  setLimits({ ...limits, [key]: Number(e.target.value) })
                }
              >
                {choices.map((n) => (
                  <option value={n} key={n}>
                    {n.toLocaleString()} {unit}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label>
          <input
            type="checkbox"
            checked={settled}
            onChange={(e) => setSettled(e.target.checked)}
          />
          Simulate queue drain after outage · 1,996 of 2,000 received
        </label>
        <div role="status">
          <b>Sample result · {status[report.status as keyof typeof status]}</b>
          <div className="runtime-modes">
            {report.results.map((row) => (
              <article key={row.mode}>
                <b>{labels[row.mode]}</b>
                <p data-outcome={row.status}>{status[row.status]}</p>
                {row.values && (
                  <dl>
                    {dimensions.map(([key, label, unit]) => {
                      const value = row.values[key];
                      const over = row.exceeded.includes(key);
                      return (
                        <div
                          key={key}
                          data-outcome={over ? "exceeded" : undefined}
                        >
                          <dt>{label}</dt>
                          <dd>
                            {value === null
                              ? "Pending"
                              : value.toLocaleString() + " " + unit}
                            {over ? " · Over" : ""}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                )}
              </article>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setLimits(defaults);
            setSettled(false);
          }}
        >
          Reset example
        </button>
      </div>
    </details>
  );
}
