export type DeliveryCounts = {
  observed_at: string;
  threshold_minutes: number;
  incidents: number;
  unknown_incidents: number;
};

export function validDeliveryCounts(value: unknown): value is DeliveryCounts {
  if (!value || typeof value !== "object") return false;
  const counts = value as Partial<DeliveryCounts>;
  const { observed_at, threshold_minutes, incidents, unknown_incidents } =
    counts;
  return (
    typeof observed_at === "string" &&
    Number.isFinite(Date.parse(observed_at)) &&
    typeof incidents === "number" &&
    Number.isSafeInteger(incidents) &&
    incidents >= 0 &&
    typeof unknown_incidents === "number" &&
    Number.isSafeInteger(unknown_incidents) &&
    unknown_incidents >= 0 &&
    typeof threshold_minutes === "number" &&
    Number.isSafeInteger(threshold_minutes) &&
    threshold_minutes >= 1 &&
    threshold_minutes <= 10080
  );
}

export function persistentLabel(count: number) {
  if (!count) return "No confirmed persistent failures";
  return count === 1
    ? "1 incident with a persistent failure"
    : count + " incidents with persistent failures";
}

export function unknownAgeLabel(count: number) {
  return (
    count + (count === 1 ? " incident" : " incidents") + " with unknown age"
  );
}

export function formatFailureMinutes(minutes: number) {
  if (!minutes) return "<1m";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return [
    days && days + "d",
    hours && hours + "h",
    minutes % 60 && (minutes % 60) + "m",
  ]
    .filter(Boolean)
    .join(" ");
}
