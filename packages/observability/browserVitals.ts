import { decode, type Scope } from "./index.ts";

export type VitalReading = Pick<
  Scope,
  "project" | "environment" | "release"
> & {
  at: number;
  page: number;
  metric: "LCP" | "INP" | "CLS";
  value: number;
};

export function validVital(metric: VitalReading["metric"], value: number) {
  return (
    (metric === "LCP" || metric === "INP" || metric === "CLS") &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= (metric === "CLS" ? 1000 : 86400000)
  );
}

export type VitalPolicy = Pick<Scope, "project" | "environment" | "release"> & {
  runtime: "browser";
  approved: true;
  pages: number[];
  metrics: VitalReading["metric"][];
};

export function vitalPolicy(config: VitalPolicy): VitalPolicy {
  const fields = [
    "project",
    "environment",
    "release",
    "runtime",
    "approved",
    "pages",
    "metrics",
  ];
  if (
    !config ||
    typeof config !== "object" ||
    Array.isArray(config) ||
    Object.keys(config).length !== fields.length ||
    !fields.every((key) => Object.hasOwn(config, key)) ||
    config.runtime !== "browser" ||
    config.approved !== true ||
    !Array.isArray(config.pages) ||
    !config.pages.length ||
    config.pages.length > 64 ||
    !Array.isArray(config.metrics) ||
    !config.metrics.length ||
    config.metrics.length > 3
  )
    throw Error("Invalid performance policy");
  const { project, environment, release, runtime } = config;
  decode({
    project,
    environment,
    release,
    runtime,
    operation: 1,
    kind: "deploy",
    at: Date.now(),
  });
  const pages = Array.from(config.pages),
    metrics = Array.from(config.metrics);
  if (
    !pages.every(
      (page) => Number.isInteger(page) && page >= 1 && page <= 65535,
    ) ||
    new Set(pages).size !== pages.length ||
    !metrics.every((metric) => validVital(metric, 0)) ||
    new Set(metrics).size !== metrics.length
  )
    throw Error("Invalid performance selection");
  return {
    project,
    environment,
    release,
    runtime,
    approved: true,
    pages,
    metrics,
  };
}

// One explicit navigation only. The caller supplies final numeric values.
// No performance entries, page addresses or callbacks are stored in readings.
export function browserVitals(
  config: VitalPolicy,
  page: number,
  consented: () => boolean,
) {
  const { project, environment, release, pages, metrics } = vitalPolicy(config);
  if (!pages.includes(page) || typeof consented !== "function")
    throw Error("Unapproved page");
  const saved = new Map<VitalReading["metric"], VitalReading>();
  const start = Date.now();
  const lifetime = 30 * 60000;
  let closed = false;
  let checking = false;
  const timer = setTimeout(revoke, lifetime);
  function revoke() {
    closed = true;
    clearTimeout(timer);
    saved.clear();
  }
  function allowed() {
    if (closed || checking) return false;
    checking = true;
    try {
      const permitted = consented() === true;
      const elapsed = Date.now() - start;
      if (permitted && !closed && elapsed >= 0 && elapsed < lifetime)
        return true;
    } catch {
      // A failed consent check ends this navigation.
    } finally {
      checking = false;
    }
    revoke();
    return false;
  }
  allowed();
  function record(metric: VitalReading["metric"], value: number) {
    if (
      !allowed() ||
      !metrics.includes(metric) ||
      saved.has(metric) ||
      !validVital(metric, value)
    )
      return false;
    saved.set(metric, {
      project,
      environment,
      release,
      page,
      at: Date.now(),
      metric,
      value,
    });
    return true;
  }
  function finish(): VitalReading[] {
    if (!allowed()) return [];
    const readings = Array.from(saved.values());
    revoke();
    return readings;
  }
  return { record, finish, revoke };
}
