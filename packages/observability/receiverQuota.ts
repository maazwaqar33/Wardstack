export type ReceiverQuota = { records: number; payloadBytes: number };
const maxRecords = 10000;
const maxBytes = maxRecords * 2077;

export function receiverQuota(value?: ReceiverQuota): ReceiverQuota {
  if (value === undefined)
    return { records: maxRecords, payloadBytes: maxBytes };
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== 2 ||
    !Object.hasOwn(value, "records") ||
    !Object.hasOwn(value, "payloadBytes") ||
    !Number.isSafeInteger(value.records) ||
    value.records < 1 ||
    value.records > maxRecords ||
    !Number.isSafeInteger(value.payloadBytes) ||
    value.payloadBytes < 1 ||
    value.payloadBytes > maxBytes
  )
    throw Error("Invalid receiver quota");
  return { records: value.records, payloadBytes: value.payloadBytes };
}

export function receiverCapacity(
  limits: ReceiverQuota,
  records: number,
  payloadBytes: number,
) {
  const quota = receiverQuota(limits);
  if (
    !Number.isSafeInteger(records) ||
    records < 0 ||
    records > maxRecords ||
    !Number.isSafeInteger(payloadBytes) ||
    payloadBytes < 0 ||
    payloadBytes > maxBytes
  )
    throw Error("Invalid receiver capacity");
  const dimension = (used: number, limit: number) => ({
    used,
    limit,
    remaining: Math.max(0, limit - used),
    over: Math.max(0, used - limit),
    status:
      used >= limit ? "full" : used * 10 >= limit * 9 ? "near" : "available",
  });
  return {
    records: dimension(records, quota.records),
    payloadBytes: dimension(payloadBytes, quota.payloadBytes),
  };
}
