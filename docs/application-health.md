# Application health

The [web preview](../README.md#try-it-locally) and the offline reporting command share the grouping and timing code in [the observability package](../packages/observability/index.ts). The preview uses a fixed synthetic storefront. Running the command does not change the preview or send data to the owner console.

## Review the sample

1. Open **App health**. Select a release or time window. The first open issue shows its latest stack trace and the activity carrying the same trace ID. Frame names and warning labels come from the sample's local codebook.
2. Choose a different issue. **Assign** toggles ownership. **Resolve** moves it to **Resolved**, where **Reopen** returns it to the open list. Decisions stay in memory until the preview reloads.
3. Select **Uptime checks** or **Receipt worker** for the most recent five observations. The percentage is the share of successful checks in the selected window. Unobserved time is unknown.
4. Choose **Staging** for the no-telemetry state. Use **Show production sample** to return. Both environments are examples.

## Instrument an isolated application

Use explicit calls at approved boundaries. The adapters have no default sink, global hooks, storage, background jobs or network transport. Choose a bounded, synchronous, nonblocking destination. Return true only when the destination accepts a line. A false return or thrown sink error increments the dropped counter. Do not use a promise-returning sink. Keep separate streams for different projects and environments.

The TypeScript module works with a browser bundler or Node 24. A local diagnostic buffer might look like this.

```ts
import { monitor } from "./packages/observability/index.ts";

const queue: string[] = [];
const app = monitor(
  { project: 1, environment: "staging", runtime: "node", release: "1.0.0" },
  line => {
    if (queue.length >= 200) return false;
    queue.push(line);
    return true;
  },
);
const stop = app.start(3, "work");
try {
  await runApprovedJob();
} catch (error) {
  app.exception(3, error, [[41, 92]]);
  throw error;
} finally {
  stop();
}
```

The host must drain the buffer. Check `app.counts()` for accepted and dropped records. Use `runtime: "browser"` in the browser. The PHP 8.3 adapter accepts a closure with the same contract.

```php
require_once 'packages/observability/Monitor.php';
$app = new Wardstack\Monitor(1, 'staging', '1.0.0', $acceptLine);
$app->span(3, 'db', 81);
$app->check(3, 'job', true, 160);
```

## Accepted data

Each event contains a numeric project and operation (1–65535), environment (development, staging or production), release (three dot-separated numeric components, up to six digits each), runtime (browser, node or php) and Unix milliseconds. Use stable numeric IDs from a reviewed local codebook. Never encode personal data or secrets into IDs. Where permitted, correlate an operation using a fresh, nonzero, lowercase 32-digit hexadecimal trace ID. Deployment markers do not take a trace ID. Keep the codebook private.

| Kind | Payload | Interpretation |
| --- | --- | --- |
| error | Fault category and up to 12 numeric symbol/line pairs, innermost first | Groups by runtime, operation, category and top symbol across releases. Missing frames reduce precision. Only the latest frames are retained per group. |
| span | Category http, db, render or work and elapsed milliseconds | Nearest-rank p50 and p95 per runtime, operation and category. |
| log | Level info, warn or error and numeric code | No free text. |
| uptime, job | Success boolean and elapsed milliseconds | Counts observed failures and reports the latest state and recovery. The host supplies these observations. |
| deploy | No additional fields | Marks the release at the recorded time. |

Use `app.record(operation, signal, trace?)` for typed events. `exception` reads the exception category and caller-provided frame IDs. It never reads the message or stack string. No URLs, cookies, source text, headers, client identifiers or request bodies belong in these records.

## Generate a report

From the repository root on Linux, use Node 24 with an approved private input stream.

```sh
node packages/observability/report.mjs < "$PRIVATE_BATCH"
```

The reader takes compact JSON lines from the adapters. Each line must end with a newline. It rejects the whole batch on a malformed record, duplicate keys, unexpected fields, mixed scope or exceeded bounds. Limits are 2,048 characters per line, 4 MiB total and 10,000 events. Failures emit a generic diagnostic to standard error and a nonzero exit code. A valid empty stream returns a zero count and null scope. The report goes to standard output and may contain sensitive operational metadata. Restrict its destination and lifetime.

Input order breaks ties between equal timestamps. Each accepted row counts once. Do not concatenate overlapping exports. The report covers only the supplied batch. There is no persisted issue lifecycle, automatic probing, replay capture, profiler, network listener or live dashboard connection. See [progress](progress.md) for remaining work.
