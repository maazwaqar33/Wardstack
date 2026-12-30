export const optionalReadings = [
  {
    bit: 1,
    label: "CPU inventory",
    detail: "Architecture and logical CPU count for configuration comparisons.",
    flag: "-inventory",
  },
  {
    bit: 2,
    label: "Memory",
    detail: "Total and available memory for low-capacity warnings.",
    flag: "-memory",
  },
  {
    bit: 4,
    label: "Queue disk",
    detail: "Total and available disk space for delivery warnings.",
    flag: "-spool-space",
  },
];

export function approvedReadings(mask: number) {
  return optionalReadings.filter((r) => (mask & r.bit) !== 0);
}

export function readingSummary(mask: number) {
  return [
    "Heartbeat and delivery counters",
    ...approvedReadings(mask).map((r) => r.label),
  ].join(" · ");
}
