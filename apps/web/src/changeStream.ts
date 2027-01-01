import {
  alias,
  code,
  inRange,
  numberField,
  readReport,
  reject,
  type ReportScope,
} from "./reviewExport";

function position(value: string) {
  return value === "0" ? 0n : BigInt(alias(value));
}
export function streamScope(value: string) {
  const approved = new Map<string, bigint>();
  for (const entry of value.split(",")) {
    const [table, checkpoint, ...extra] = entry.trim().split(":");
    if (extra.length || approved.has(table) || approved.size >= 16) reject();
    approved.set(alias(table), position(checkpoint));
  }
  return approved;
}
type Change = {
  seq: bigint;
  at: string;
  action: string;
  columns: number;
  schema: string;
  expires: number;
};
type Stream = {
  table: string;
  checkpoint: bigint;
  high: bigint;
  partial: boolean;
  rows: Map<bigint, Change>;
  duplicates: number;
  seen: boolean;
};
export function readChanges(
  files: string[],
  scope: ReportScope,
  approved: Map<string, bigint>,
  retention: string,
  now: number,
) {
  const days = numberField(retention, 3650);
  if (!days || !files.length || files.length > 16) reject();
  const streams = new Map<string, Stream>();
  for (const [table, checkpoint] of approved) {
    streams.set(table, {
      table,
      checkpoint,
      high: 0n,
      partial: false,
      seen: false,
      rows: new Map(),
      duplicates: 0,
    });
  }
  let count = 0;
  for (const file of files) {
    const { fields, lines, ...period } = readReport(file, scope, "WSC1");
    const [table, prior, through, mask, ...extra] = fields;
    const stream = streams.get(table);
    const start = position(prior),
      end = position(through);
    count += lines.length;
    if (
      !stream ||
      extra.length ||
      mask !== "masked" ||
      end < start ||
      count > 10000 ||
      Date.parse(period.to) > now
    )
      reject();
    stream.seen = true;
    stream.high = end > stream.high ? end : stream.high;
    stream.partial ||= period.partial;
    let prev = start;
    for (const line of lines) {
      const [id, time, operation, changed, schema, ...tail] = line.split(",");
      const seq = position(id);
      if (tail.length || seq <= prev || seq > end) reject();
      prev = seq;
      const at = inRange(time, period);
      const expires = Date.parse(at) + days * 86400000;
      const row: Change = {
        seq,
        at,
        expires,
        action: code(operation, ["insert", "update", "delete"]),
        columns: numberField(changed, 4096),
        schema: alias(schema),
      };
      const prior = stream.rows.get(seq);
      if (prior) {
        if (
          prior.at !== at ||
          prior.action !== row.action ||
          prior.columns !== row.columns ||
          prior.schema !== row.schema
        )
          reject();
        stream.duplicates++;
      } else stream.rows.set(seq, row);
    }
  }
  return expireChanges(
    {
      source: scope.source,
      days,
      streams: [...streams.values()].map((stream) => ({
        ...stream,
        expired: 0,
      })),
    },
    now,
  );
}
type Batch = {
  source: string;
  days: number;
  streams: (Stream & { expired: number })[];
};
export function expireChanges(batch: Batch, now: number): Batch {
  return {
    ...batch,
    streams: batch.streams.map((stream) => {
      const rows = new Map(
        [...stream.rows].filter(([, row]) => row.expires > now),
      );
      return {
        ...stream,
        rows,
        expired: stream.expired + stream.rows.size - rows.size,
      };
    }),
  };
}
export function reconcileStream(stream: Stream, now: number) {
  const ordered = [...stream.rows.values()].sort((a, b) =>
    a.seq < b.seq ? -1 : 1,
  );
  const retained = ordered.filter((item) => item.expires > now);
  let next = stream.checkpoint + 1n;
  const gaps: string[] = [];
  let checkpoint = stream.checkpoint;
  function gap(end: bigint) {
    if (next <= end) gaps.push(next === end ? String(next) : next + "–" + end);
  }
  const rows = retained.filter((item) => item.seq > stream.checkpoint);
  let drift = 0;
  let previous: Change | undefined;
  for (const item of rows) {
    gap(item.seq - 1n);
    if (!gaps.length) checkpoint = item.seq;
    if (
      previous &&
      item.seq === previous.seq + 1n &&
      item.schema !== previous.schema
    )
      drift++;
    previous = item;
    next = item.seq + 1n;
  }
  gap(stream.high);
  const held =
    !stream.seen || stream.partial || stream.high < stream.checkpoint;
  return {
    rows,
    gaps,
    drift,
    replayed: retained.length - rows.length,
    expired: ordered.length - retained.length,
    checkpoint: held ? stream.checkpoint : checkpoint,
    held,
  };
}
export function sampleChanges() {
  const now = Date.now();
  const at = (minutes: number) =>
    new Date(now - minutes * 60000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const header = "WSC1,1,1,51," + at(3000) + "," + at(0) + ",";
  return readChanges(
    [
      [
        header + "complete,3,5,100,103,masked",
        "101," + at(50) + ",insert,4,1",
        "102," + at(46) + ",update,2,1",
        "103," + at(44) + ",delete,0,1",
      ].join("\n"),
      [
        header + "complete,2,5,102,105,masked",
        "103," + at(44) + ",delete,0,1",
        "105," + at(30) + ",insert,5,2",
      ].join("\n"),
      [
        header + "partial,3,6,0,3,masked",
        "1," + at(2500) + ",delete,0,1",
        "2," + at(45) + ",update,2,1",
        "3," + at(42) + ",update,1,2",
      ].join("\n"),
    ],
    { workspace: "1", location: "1", source: "51" },
    streamScope("5:100,6:0"),
    "1",
    now,
  );
}
