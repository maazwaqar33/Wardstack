export const optionalReadings = [
  {
    key: "cpu",
    bit: 1,
    label: "CPU inventory",
    detail: "Architecture and logical CPU count for configuration comparisons.",
    flag: "-inventory",
  },
  {
    key: "memory",
    bit: 2,
    label: "Memory",
    detail: "Total and available memory for low-capacity warnings.",
    flag: "-memory",
  },
  {
    key: "spool",
    bit: 4,
    label: "Queue disk",
    detail: "Total and available disk space for delivery warnings.",
    flag: "-spool-space",
  },
] as const;

type ReadingKey = (typeof optionalReadings)[number]["key"];
export type Coverage = {
  revision: string;
  freshness: "recent" | "stale" | "clock" | "limited";
} & Record<ReadingKey, "present" | "partial" | "missing" | "invalid">;

export function validCoverage(value: Coverage, latest?: string) {
  return (
    !!value &&
    typeof latest === "string" &&
    /^[1-9]\d{0,19}$/.test(latest) &&
    value.revision === latest &&
    ["recent", "stale", "clock", "limited"].includes(value.freshness) &&
    optionalReadings.every(({ key }) =>
      ["present", "partial", "missing", "invalid"].includes(value[key]),
    )
  );
}

export function approvedReadings(mask: number) {
  return optionalReadings.filter((r) => (mask & r.bit) !== 0);
}

export function readingSummary(mask: number) {
  return [
    "Heartbeat and delivery counters",
    ...approvedReadings(mask).map((r) => r.label),
  ].join(" · ");
}
