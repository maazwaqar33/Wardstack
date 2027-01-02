export const healthDestinations = [
  {
    target: "issues",
    title: "Issue queue",
    terms: "errors exceptions regressions ownership",
  },
  {
    target: "uptime",
    title: "Uptime checks",
    terms: "history schedule availability downtime outages",
  },
  {
    target: "job",
    title: "Receipt worker",
    terms: "job cron history check-ins outages",
  },
  {
    target: "services",
    title: "Service timing",
    terms: "latency p95 traces thresholds alerts",
  },
  {
    target: "operations",
    title: "Operations",
    terms: "coded logs database slow calls adapter budgets",
  },
  {
    target: "log-errors",
    title: "Log errors",
    terms: "coded logs error events filter severity",
  },
  {
    target: "database",
    title: "Database timing",
    terms: "slow calls queries duration latency p95",
  },
  {
    target: "releases",
    title: "Compare releases",
    terms: "versions web vitals cpu profiles sessions",
  },
  {
    target: "crashes",
    title: "Application crashes",
    terms:
      "crash termination fatal exits worker memory watchdog hourly coverage",
  },
  {
    target: "reporting",
    title: "Deployment reporting",
    terms: "receiver capacity setup membership",
  },
] as const;
export type HealthDestination = (typeof healthDestinations)[number];
