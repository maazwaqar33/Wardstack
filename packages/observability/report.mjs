// One project/environment per invocation. No network, files or long-lived state.
import { decode, report, reliability } from "./index.ts";
import { crashReport } from "./crashReport.ts";
import { traceQuality } from "./traceQuality.ts";
import { diagnostics, vitalReport } from "./diagnostics.ts";
import { profileReport } from "./profileComparison.ts";
import { issueImpact } from "./issueImpact.ts";
import { reportingCoverage } from "./reportingStatus.ts";
import { serviceReport } from "./serviceReport.ts";
import { runtimeBudget } from "./runtimeBudget.ts";

async function readBatch() {
  const scheduled = process.argv[2] === "--reliability";
  const quality = process.argv[2] === "--trace-quality";
  const detailed = process.argv[2] === "--diagnostics";
  const vitals = process.argv[2] === "--vitals";
  const profiles = process.argv[2] === "--profiles";
  const impact = process.argv[2] === "--issue-impact";
  const reporting = process.argv[2] === "--reporting";
  const services = process.argv[2] === "--service-alerts";
  const runtime = process.argv[2] === "--runtime-budget";
  const crashes = process.argv[2] === "--crashes";
  const aggregate =
    crashes || vitals || impact || reporting || services || runtime;
  const configured = quality || scheduled || detailed || profiles || aggregate;
  if (process.argv.length !== (configured ? 3 : 2)) throw Error();
  let policy;
  const limit = () =>
    configured && policy === undefined
      ? detailed || quality || profiles || reporting
        ? 32768
        : 16384
      : 2048;
  const rows = [];
  let pending = "";
  let bytes = 0;
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    bytes += Buffer.byteLength(chunk);
    if (bytes > 4 * 1024 * 1024) throw Error();
    const lines = (pending + chunk).split("\n");
    pending = lines.pop();
    if (pending.length > limit()) throw Error();
    for (const raw of lines) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      if (line.length > limit() || rows.length >= 10000) throw Error();
      const data = JSON.parse(line);
      // Compact encoder output only. This also rejects repeated JSON keys.
      if (JSON.stringify(data) !== line) throw Error();
      if (configured && policy === undefined) policy = data;
      else rows.push(aggregate ? data : decode(data));
    }
  }
  if (pending) throw Error();
  if (crashes) return crashReport(policy, rows);
  if (quality) return traceQuality(policy, rows);
  if (runtime) return runtimeBudget(policy, rows);
  if (services) return serviceReport(policy, rows);
  if (reporting) return reportingCoverage(policy, rows);
  if (impact) return issueImpact(policy, rows);
  if (profiles) return profileReport(policy, rows);
  if (vitals) return vitalReport(policy, rows);
  if (detailed)
    return { ...report(rows), diagnostics: diagnostics(rows, policy) };
  if (scheduled)
    return { ...report(rows), reliability: reliability(rows, policy) };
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
