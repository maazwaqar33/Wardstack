// One project/environment per invocation. No network, files or long-lived state.
import { decode, report } from "./index.ts";

async function readBatch() {
  const rows = [];
  let pending = "";
  let bytes = 0;
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    bytes += Buffer.byteLength(chunk);
    if (bytes > 4 * 1024 * 1024) throw Error();
    const lines = (pending + chunk).split("\n");
    pending = lines.pop();
    if (pending.length > 2048) throw Error();
    for (const raw of lines) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      if (line.length > 2048 || rows.length >= 10000) throw Error();
      const data = JSON.parse(line);
      // Compact encoder output only. This also rejects repeated JSON keys.
      if (JSON.stringify(data) !== line) throw Error();
      rows.push(decode(data));
    }
  }
  if (pending) throw Error();
  return report(rows);
}

try {
  process.stdout.write(JSON.stringify(await readBatch()) + "\n");
} catch {
  process.stderr.write(
    "Rejected batch. Check event format, scope and size limits.\n",
  );
  process.exitCode = 1;
}
