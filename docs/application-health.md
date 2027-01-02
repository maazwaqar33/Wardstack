# Application health

The [web preview](../README.md#try-it-locally) and the offline reporting command share the grouping and timing code in [the observability package](../packages/observability/index.ts). The preview uses a fixed synthetic storefront. Running the command does not change the preview or send data to the owner console.

See the [monitoring coverage checklist](#application-monitoring-coverage) for runtime boundaries, open workflows and pending acceptance checks.

## Review the sample

1. Open **App health**. Select a release or time window. The first open issue shows its latest stack trace and the activity carrying the same trace ID. Frame names and warning labels come from the sample's local codebook.
2. Select an occurrence to see the corresponding release, stack and timeline. **CPU profile** opens the sample flame graph and call tree. Select a frame to compare inclusive and self time. **Session replay** starts at the checkout error. Play the example from the beginning or move between actions. The preview never records visitors.
3. Choose a different issue. **Assign** toggles ownership. **Resolve** moves it to **Resolved**, where **Reopen** returns it to the open list. Decisions stay in memory until the preview reloads.
4. Select **Uptime checks** or **Receipt worker** to [filter or page through observations](#check-history-and-failure-filters). The percentage is the share of successful checks in the selected window. Unobserved time is unknown.
5. Choose **Staging** for the no-telemetry state. Use **Show production sample** to return. Both environments are examples.

## Configure the project

**Project setup** creates a local policy for a browser, Node, PHP or [Go](#go-application-adapter) adapter. Use one project ID for the application and one service ID for the source within it. The service travels in the journal configuration, outside the event. Select the environment, runtime and three-part numeric release. Choose the sampling percentage and at least one signal. Review the common fields, selected signal details, trace rules and deployment summary before approving. Any edit clears approval and the generated output. Copy the policy into the private deployment configuration before closing. The form stores nothing, connects to no service and does not start capture.

Call `projectMonitor(policy, sink)` from the TypeScript module to enforce these choices. Its `record`, `exception` and `start` methods follow the example below. A random trace ID gives consistent sampling across calls within a trace. Unlinked observations are sampled independently. Enabled deployments, jobs and uptime checks bypass random sampling. Clear their checkboxes to omit them. Inspect `counts()` for suppressed and sampled-out records, both included in dropped totals. Calling `revoke()` stops that instance from admitting more events. It does not erase queued evidence or revoke a network credential.

## Instrument an isolated application

Use explicit calls at approved boundaries. The browser, Node and PHP capture calls have no default sink, global hooks, storage, background jobs or network transport. Choose a bounded, synchronous, nonblocking destination. Return true only when the destination accepts a line. A false return or thrown sink error increments the dropped counter. Do not use a promise-returning sink. Keep separate streams for different projects and environments.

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

## PHP capture policy

Choose **PHP** in project setup and use [Monitor::fromPolicy](../packages/observability/Monitor.php) on PHP 8.3. Provide an approved policy from private configuration and a separate deployment array from the host. Never derive the expected deployment from the policy being checked. Keep the service ID with the destination configuration.

```php
$deployment = [
    'project' => 1, 'service' => 2, 'runtime' => 'php',
    'environment' => 'staging', 'release' => '1.0.0',
];
$app = Wardstack\Monitor::fromPolicy($policy, $deployment, $acceptLine);
$app->span(3, 'db', 81);
$app->check(4, 'job', true, 160);
```

Invalid or mismatched configuration throws before capture. Leave capture disabled on setup failure. The low-level constructor above remains available for isolated examples and applies no policy. Use a synchronous, nonblocking closure that immediately returns false when full or unavailable. The adapter does no transport, queueing or retry.

Errors, spans and coded logs use the policy sample rate. Supplying the same trace ID yields the same decision as the TypeScript adapter. Selected jobs, uptime checks and deployments always bypass sampling. Profiles, parent links and individual span IDs are unsupported. Call `$app->revoke()` to disable the instance. In `$app->counts()`, suppressed and sampled-out events are included in drops. Recreate only after renewed approval. Offline overhead and compatibility checks remain pending.

## Browser and React capture

Use the [browser adapter](../packages/observability/browser.ts) in an approved client application. Obtain a browser policy with **Errors** enabled and a bounded synchronous sink. Upgrade the receiving decoder and issue ledger before using the new request categories. Older receivers reject them.

```tsx
import { browserMonitor } from "./packages/observability/browser.ts";
import { MonitoringBoundary } from "./apps/web/src/MonitoringBoundary";

const app = browserMonitor(policy, acceptLine);
const load = () => app.request(12, sendApprovedRequest);

function Panel() {
  return (
    <MonitoringBoundary monitor={app} operation={13}
      fallback={<p role="alert">Panel unavailable.</p>}>
      <Summary />
    </MonitoringBoundary>
  );
}
```

- Wrap only the approved request function. It runs once. The caller receives the same response or rejection reason. HTTP 400–499 and 500–599 produce `Http4xx` and `Http5xx` respectively. Thrown or rejected requests, including cancellations, produce `RequestFailed`. A status of zero is unclassified. No request arguments, exact status, response body or rejection details enter these events.
- Use the [React boundary](../apps/web/src/MonitoringBoundary.tsx) for rendering failures. It reports only a fault category with an empty frame list and renders the supplied fallback. Remount with a new key to retry. Handle event handlers and asynchronous work separately with `app.exception(operation, error)`. Avoid reporting a wrapped request twice.
- Supply an approved trace to `request` as its third argument or to the boundary via `trace`. Project sampling and revocation apply when reporting, including after a pending request settles. Call `app.revoke()` to stop future capture and inspect `app.counts()` for drops. The adapter installs no global hooks. The sample dashboard does not activate it.

## Accepted data

Each event contains a numeric project and operation (1–65535), environment (development, staging or production), release (three dot-separated numeric components, up to six digits each), runtime (browser, node or php) and Unix milliseconds. Use stable numeric IDs from a reviewed local codebook. Never encode personal data or secrets into IDs. Where permitted, correlate an operation using a fresh, nonzero, lowercase 32-digit hexadecimal trace ID. Deployment markers do not take a trace ID. Keep the codebook private.

| Kind | Payload | Interpretation |
| --- | --- | --- |
| error | Fault category and up to 12 numeric symbol/line pairs, innermost first | Groups by runtime, operation, category and top symbol across releases. Missing frames reduce precision. The basic summary keeps the latest frames. Diagnostics keeps each supplied occurrence. |
| span | Category http, db, render or work and elapsed milliseconds | Nearest-rank p50 and p95 per runtime, operation and category. |
| profile | Transaction or continuous mode, numeric stack, sample count and interval in microseconds | The host supplies already minimized stack counts. No runtime sampler starts automatically. |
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

Input order breaks ties between equal timestamps. Each accepted row counts once. Do not concatenate overlapping exports. The report covers only the supplied batch. The reader has no persisted issue lifecycle, automatic probing, runtime sampler, network listener or live dashboard connection. See [progress](progress.md) for remaining work.

## Uptime and job schedule controls

With **All releases** selected, open **Uptime checks** or **Receipt worker** and choose **Edit schedule**. Change the interval, grace, timeout, notification destination, escalation delay and backup destination. Grace must be shorter than the interval. The two destinations must differ.

Optionally pause notices for one maintenance window relative to the sample clock. Review the displayed start and end in local time and the recalculated status, outages, missed reports and notice counts. Maintenance preserves the recorded observations. Recovery notices follow the recipients of eligible alerts.

**Apply to sample** confirms this schedule only. **Reset draft** restores defaults for review before applying. Cancel or close to discard. Changes last while the sample is mounted. The check cards continue to show recorded results. The schedule evaluates them against the chosen deadlines. No probes, job execution, background services or outbound messages are started.

## Evaluate passive schedules

Open **Uptime checks** or **Receipt worker** with **All releases** selected to inspect missed check-ins, maintenance, outages and routing decisions. A release filter hides schedule analysis because filtering out another release can create artificial gaps.

For a private offline batch, prepend one compact JSON policy line, then run `node packages/observability/report.mjs --reliability < "$PRIVATE_BATCH"`. The policy sets the project, environment and evaluation instant in Unix milliseconds. The following example monitors operation 5 hourly with five minutes of grace and a ten-second duration limit.

```json
{"project":1,"environment":"staging","asOf":1798502400000,"monitors":[{"kind":"job","operation":5,"intervalMs":3600000,"graceMs":300000,"timeoutMs":10000,"route":1,"escalateMs":1800000,"escalateRoute":2,"maintenance":[]}]}
```

- Configure 1–32 distinct kind and operation pairs. Use `job` or `uptime` and two different numeric route aliases (1–65535). Keep the policy within 16,384 characters and the complete stream within 4 MiB.
- Intervals range from one second to 31 days. Grace is nonnegative and shorter than the interval. The timeout and escalation delay are positive, up to one day and 31 days respectively. All durations use integer milliseconds.
- Each observation starts a new interval. A check exactly at the grace deadline is on time. A never-seen monitor remains unknown. A failed or over-time result opens an outage. Missed deadlines indicate reporting gaps. The next timely-duration success closes the episode. Equal timestamps with conflicting results, mixed scopes and observations after `asOf` invalidate the batch.
- Supply up to 16 sorted, non-overlapping maintenance pairs `[start,end]` in Unix milliseconds. Windows include the start and exclude the end. They defer notices and preserve evidence. An outage that clears before notification stays silent. An unresolved outage escalates once after the first eligible notice. Recovery goes to previously notified routes.

The optional `reliability` result includes the current state, missed counts, outage history and deterministic notice IDs. Evaluation uses only the supplied batch. Keep the full episode and the same policy when comparing repeated runs. Nothing is sent, scheduled in the background or persisted across invocations.

## Coded application feedback

Choose **Add feedback** alongside the release buttons in an issue. Select a category, review the retention notice and explicitly agree before saving. Changing the category clears consent. Closing an unsaved draft discards it. Choose the saved category to review the expiry or **Remove feedback** to withdraw it.

The sample keeps one category per project, environment and issue group across releases, plus its expiry time. Up to 20 entries remain in memory for 15 minutes or until App health unmounts. Expired entries are excluded from view and removed on the expiry timer or when the page resumes. No free text, uploads, contact details, persistent storage or external delivery are involved. A shared workflow would still need access checks, deletion records and retention enforcement.

## Issue review across releases

In **App health**, select the browser **Checkout** error. Its sample history contains a resolution followed by a new occurrence in v2.8.0. Open **Review history** to see both. A later observation of the same group reopens it in the example. Manually resolving and reopening records a reviewer decision instead. Assignment leaves the regression indicator in place.

Select a version under the issue title to filter the application and keep that issue selected. Counts beside the versions reflect this period across all releases. Choose **All releases** to clear the release filter. Assignment, resolution and the latest 32 review entries apply to the whole group across releases. Changing a filter never creates a decision.

This is an in-memory example with a fixed set of observations. Reloading resets edits. The [Node issue ledger](#triage-a-local-inbox) operates within one deployment. Persistent cross-deployment review and shared assignment remain open.

## Occurrence causes and breadcrumbs

In **App health**, select **Checkout** and the newest browser TypeError. **Reported causes** shows the explicitly linked server error with its numeric frame or approved label. **Before the error** lists up to eight earlier coded logs from the same release and trace in timestamp order. Other same-release trace logs remain under related activity. Switch occurrences to see how the evidence changes.

The optional third argument to [diagnostics](../packages/observability/diagnostics.ts) is a local map from each error object to its immediate cause in the input batch. Supply only reviewed links. Each cause must be an earlier error on the same trace and release. Up to four links are allowed, nearest first. A filtered endpoint ends the chain. The batch must match one project, environment and time window. Each error counts as its own observation. Timing and log order alone never establish cause. No extra fields are sent by adapters.

## Remediation evidence and owner status

In **Reviewed advisories** for v2.8.0, apply sample revision 4. Under review 27 choose a **Sample evidence** scenario. Compare the plan, an operator change, independent confirmation and failed verification. These are synthetic prior attestations. Changes leave the original reported disposition and inventory snapshot intact. No software is upgraded or assessed by this control.

The [local evidence reader](../packages/observability/reviews.ts) requires the same deployment, source, report revision and review reference. At most one entry can accompany each affected or resolved decision. A plan requires an owner and timestamp. Changes record the operator and distinct before and after version tokens. Verification must follow that change and identify the same change time and resulting version. The reviewer must differ from both the operator and the owner.

The report validity window bounds all evidence timestamps. Expired reports require reassessment even with prior confirmation. A missing attestation leaves verification unknown. Authentication, durable operator records and real deployment verification remain host responsibilities.

## Reviewed advisory records

In **Compare releases**, open **Dependencies** on v2.8.0 and expand **Reviewed advisories**. An expired sample report remains visible with its source, revision, age and expiry. Choose **Apply sample revision 4** to preview a replacement and inspect repeated entries. Closing the dialog ends this rehearsal. Release 2.7.3 has no approved report. Missing or stale reports leave the current status uncertain.

The [offline report reader](../packages/observability/reviews.ts) accepts up to 1,000 prior reviewer decisions from one approved source in one project, service, environment and release. Pass trusted scope, source alias, evaluation time, previous report or null, and optionally a complete replacement. Each decision has a numeric reference, a reviewer alias and a disposition. Identical references with matching reviewer and disposition are grouped. Conflicts invalidate the report.

A replacement requires a higher revision, an issue time at least as recent as the previous report and an unexpired validity period. The operation returns a new summary only after validation. The host must authenticate the source, approve records and retain the last accepted report independently. No network feed, package matching or automatic applicability decision is involved.

## Monitor-only network summaries

In **App health**, open **Network reports**. Select **Gaps only** to narrow the list, then expand a source for hourly observations. The selected period applies to the service across all releases. Only the latest 24 hours have synthetic input. Longer periods show the unobserved hours.

The [local summary](../packages/observability/network.ts) accepts an approved project, environment and service, up to 32 distinct source aliases, and up to 744 hourly intervals per source. A gateway, firewall, DNS, VPN or network report must match its authorized alias and end on an hour boundary relative to the supplied evaluation time. Each interval has 1–60 observed minutes, an event count from zero to one billion and a failure count bounded by that total. Extra fields, repeated slots, out-of-scope rows and unexpected sources invalidate the batch.

No report means unknown. A report with zero events still contributes its observed minutes. Missing the last interval makes a previously reporting source stale. Other gaps and short intervals show partial coverage. Totals stay separate because different sources can count the same activity. No addresses, names, query content or individual activity are accepted. Live ingestion, authentication, notifications and traffic controls are outside this sample.

## Traffic and availability review

In **Network reports**, select an hour ending in the latest day. The newest synthetic hour is an approved busy period with failed checks. Four hours earlier, an unplanned peak illustrates the difference. The preview compares observations and never changes a policy.

The [traffic comparison](../packages/observability/network.ts) uses one validated gateway series and the host-selected uptime operation for that service. Each hour includes its ending timestamp and excludes its start. The sample needs at least four complete hours outside scheduled peaks from the six preceding hours. It compares a full hour to their median and flags a peak only when both conditions hold.

- The count is at least twice the median.
- The increase is at least 100 events.

These are example thresholds. Missing or partial input stays unclassified. An expected busy hour retains its check failures and timeouts. Counts come from the same project, environment and period across releases. Identical simultaneous check-ins count once and conflicting results are rejected. An hour with no checks has unknown availability. A correlation does not establish cause. No traffic controls or external notices are enabled.

## Mail authentication and reports

Open **Mail review** in the App health toolbar. The sample uses one approved production gateway across releases. Review separate pass, fail and unknown counts for SPF, DKIM and DMARC. Filter by **Held** or **Reported**. To flag an item choose a reason and select **Report**. **Withdraw report** removes the local reason. Reports last while this environment stays mounted. They do not change the gateway outcome.

The [metadata reader](../packages/observability/mail.ts) accepts independently authorized project, environment and gateway aliases, a time window up to 31 days, and up to 2,000 item records and 2,000 coded reports. The start is inclusive and the end exclusive. References are numeric and scoped to this source. Each item has a positive evidence revision, timestamp, three normalized authentication results, a gateway warning category and its held, delivered or rejected outcome. Matching duplicates count once. Conflicts and reports without matching evidence invalidate the batch.

Statuses are supplied by the gateway. A user report and an impersonation warning are separate signals. Neither authorizes delivery. No sender or recipient address, message, subject, header, attachment, URL or mailbox credential enters the sample. Live gateway authorization, normalization, audit and retention controls remain separate work.

## Quarantine review and exception previews

Under **Mail review → Held**, expand **Review quarantine** on an item. Select a review action and a reason, then choose **Preview decision**. Keeping an item held, requesting a single-item release review and requesting a one-time policy exception are separate choices. An unresolved report keeps the item held. Any release or exception would require independent approval.

The [preview](../packages/observability/mail.ts) binds to a single gateway, deployment, item reference, positive evidence revision, timestamp and reported results. Discarding it or closing the review clears the draft. Changing the report or evidence invalidates prior review, and the preview expires after 15 minutes. Older local producers must include the item revision before supplying observations.

This is a sample only. There is no release command, allowlist, write to a gateway or actual approval. A connected workflow still needs source authentication, separate operator permissions, fresh evidence, audit, retention and independent review.

## Adapter health and measurement readiness

Open **Operations → Node adapter** with all releases or v2.8.0 selected. The numbers illustrate one sender since startup. They are synthetic lifetime counters, independent of the chart period. No benchmark results are bundled.

For an approved Node deployment call `app.health()` on the [Node adapter](#node-adapter-lifecycle). Last attempt and admission times are UTC milliseconds. Capture drops include policy suppression, sampling, host denial, queue refusal and other rejected attempts. An admitted record can still fail during asynchronous storage. Never add overlapping drop counters or treat each retry as another lost event.

The balance starts with restored records plus new admissions. Subtract acknowledged deliveries, queued records, writes in progress, explicit storage failures and unconfirmed writes. A nonzero difference needs investigation. Reconcile unconfirmed writes against the journal after restart. Even a zero balance cannot prove receiver retention or rule out loss across a crash.

The [aggregate measurement helper](../packages/observability/health.ts) accepts one runtime and mode per observation. Use null for missing measurement families.

- For overhead, supply equal operation counts and total elapsed microseconds for the baseline and instrumented runs. Compare local, unavailable and connected sinks separately.
- For redaction, supply the expected, checked and exposed case counts. A coverage percentage alone says nothing about failures.
- For navigation, supply attempts, completions, total actions and total elapsed milliseconds for completed paths. Means stay unknown without a completion.

Retain the approved build, environment, hardware, workload and scope alongside results outside the repository. Reconcile independent receipts, profile resource usage and exercise redaction and navigation in the deferred acceptance pass. No payloads or visitor activity are required by this summary.

## Release health comparison

Open **App health → Compare releases**. Choose the first 30, 60 or 120 minutes after deployment. The comparison respects project, environment and the selected reporting period. It includes both releases even if the issue list is filtered to one. Use seven days for the sample comparison. The one-day view excludes the older deployment marker. The two-hour window deliberately includes incomplete evidence. Errors, uptime, jobs and Web Vitals retain their full-period definitions.

The [release health helper](../packages/observability/diagnostics.ts) accepts up to 256 aggregate 15-minute buckets. Each names the project, environment, browser release, deployment timestamp in milliseconds, offset in minutes and three integer counts for healthy, crashed and unknown session outcomes. Use one disjoint terminal outcome per session, counted once at the source. Exclude identifiers and event payloads. Each bucket must belong to the latest in-window deployment marker for that release and end within the period. Duplicate offsets are rejected. A reported zero differs from a missing interval.

The crash-free percentage is healthy divided by healthy plus crashed. Unknown outcomes are shown separately. With no known outcomes, the percentage stays unknown. A percentage-point change compares the two latest deployment windows only when they do not overlap, every interval is present, all outcomes are known and both denominators are positive. A change describes the supplied population and cannot establish release causation. The dashboard uses synthetic counts. It does not track visitors or estimate session totals from errors.

## Go application adapter

The [Go adapter](../packages/observability/gomonitor/monitor.go) targets the repository's Go 1.27 backend. It uses only the standard library. No Wardstack service starts recording automatically. In **App health → Project setup**, choose **Go**, enter the service scope, select allowed signals and review the fields before generating a policy. Store the approved policy outside the checkout. The adapter validates exact policy keys, rejects duplicate fields and accepts up to 2,048 bytes.

Import `github.com/maazwaqar33/Wardstack/packages/observability/gomonitor` from the matching checkout. Pass the reviewed JSON bytes and a queue capacity of 1–4,096. For an example with coded timing and deployment enabled, use the following calls in a host function that returns an error.

```go
monitor, err := gomonitor.New(approvedPolicy, 128)
if err != nil {
    return err
}
defer monitor.Revoke()
monitor.Deploy(1)
started := time.Now()
runApprovedWork()
monitor.Span(3, "work", time.Since(started), "")
for {
    line, available := monitor.TryRead()
    if !available {
        break
    }
    acceptPrivateLine(line)
}
return nil
```

The work and destination in this example are host functions. Collect attempts at approved boundaries. Use a dedicated queue per service. The service ID belongs to the policy, outside the event. Keep permission checks, shutdown, retention, loss handling and any delivery retries in the host. An accepted line is in memory until drained or the process exits. The adapter waits for no network or disk operations. Concurrent calls serialize briefly and a full queue rejects new lines.

- **Fault** accepts a shared fault code and up to 12 numeric symbol and line pairs. **Log** accepts a coded level and numeric alias. **Span** accepts a category and elapsed time up to one day. These calls accept a random nonzero lowercase 32-digit hexadecimal trace or an empty string. Never pass raw errors, request details, source or user identifiers.
- **Check** records an explicitly supplied job or uptime result. **Deploy** records a release marker. Enabled checks and deployments bypass percentage sampling. Trace-linked signals share the TypeScript sampling decision. Profiles, automatic hooks, parent spans, durable queues and transport are outside this adapter.
- **TryRead** transfers one newline-terminated JSON line for the [offline reader](#inspect-traces-and-profiles). Use runtime `go` in matching codebooks. **Counts** tracks accepted, drained and pending lines plus losses by suppression, sampling, invalid input and full queue. Monitor downstream losses separately. **Revoke** stops new admissions and preserves queued lines for explicit handling. Do not start a replacement instance without current approval.

Validate policy boundaries, cross-runtime decoding, concurrent shutdown, queue saturation, memory, CPU and loss before enabling capture. Other language adapters require a target workload and measured budget.

## Bounded request profiling

Use [requestProfile](../packages/observability/requestProfile.ts) only for an independently approved request. Supply scope, numeric operation, random trace, up to 256 approved numeric symbols, a synchronous permission check and a local monitor sink. The application must select requests and supply real 1 ms samples from an approved sampler. This helper never reads runtime stacks or schedules sample collection. Call `sample([41,42])` with root-first aliases. A false result means the observation was omitted. Call `finish()` before the HTTP span ends to emit aggregate stacks once, or `clear()` to discard. Compare submitted and accepted stack counts. Already accepted rows remain under the sink's retention policy.

One instance admits at most 512 observations in five seconds, 16 frames each, 64 distinct stacks and one observation per millisecond. Permission loss at sampling or submission discards remaining data. This budget applies to the helper. The general import format below also accepts pre-aggregated data. Keep request selection and concurrent overhead limits in the host. Do not enable continuous sampling by default.

**CPU profile** shows a duration only when exactly one HTTP span on that trace matches runtime, release and operation and contains every aggregate timestamp. Ambiguous and absent matches stay trace-only. Select a frame from the flame graph or call tree to compare inclusive and self time. Aggregated timestamps describe submission, so even an exact match is contextual evidence.

## Restricted action replay

The local [interactionHistory](../packages/observability/diagnostics.ts) helper now **requires a fifth argument**. Migrate any external prototype from bulk reads to individual frames. For example, pass `{actions: [["view",1],["request",2]], lifetimeMs:60000, maxSteps:40}` after the two permission callbacks. The copied allowlist permits up to 128 distinct action and numeric code pairs. Approve aliases for the exact project, environment, release and trace before constructing the buffer. Use stable operation aliases only. Never encode people, input values or content in a number.

Both callbacks receive the fixed scope and trace. Consent is required at creation, on each mark and during review. The host must independently authorize playback on every frame. Use `review(0)` and then `review(index)` for zero-based seeks. Each returns one step plus index, total and scope. On null, stop playback and remove the displayed data. A denied reviewer cannot inspect the buffer. Grant withdrawal, page exit and logout require the host to clear its own rendered state and copies immediately. No callback can recall an already returned value.

Capture is manual and excludes content by construction. Limit each buffer to 1–256 actions and 1–300,000 ms. Both elapsed and wall clocks constrain access even when timers are delayed. Failed consent, expiry and page hide clear the buffer. Call `clear()` directly on sign-out or withdrawal. The example player uses fictional actions only and pauses in a hidden tab. Real recording remains disabled pending independent privacy and access review.

## Interaction timing and diagnostic links

Select a checkout occurrence to compare desktop and mobile web examples. The timing bar runs from input to paint. Its three durations cover input to send, send to receive, and receive to paint. The error offset is relative to input. **CPU profile** and **Sample replay** beside the occurrence selector expand the relevant view and move keyboard focus to its summary. Other occurrences can lack a match.

[interactionTiming](../packages/observability/interactionTiming.ts) accepts a diagnostic report, selected occurrence and up to 10,000 local readings. Each contains project, environment, release, trace, numeric operation, device (desktop or mobile) and five ordered millisecond timestamps within the report window. Use a shared clock for inputAt, sentAt, receivedAt, faultAt and paintedAt, at most five minutes apart overall. Duplicate matches are ambiguous. A linked profile requires a unique matching HTTP span contained in the request interval and a matching runtime profile. Multiple spans or clock skew can leave the link unavailable.

The sample player models the selected checkout timeline. No timing match grants access to [restricted action replay](#restricted-action-replay). Synthetic timing is separate from field metrics, native device measurements and task usability benchmarks. No client instrumentation runs on preview visitors.

## Approved report coverage

In **Compare releases**, expand **Report coverage** for the selected release. The synthetic Store API register covers a website, an API and two containers. Each resource shows its numeric owner, expected source, item count and available report dates. The header counts only unexpired reports with all expected items.

| State | Interpretation |
| --- | --- |
| Current | All expected items were reported and the report has not expired. |
| Partial | The report is valid but includes fewer items than expected, including a reported zero. |
| Stale | The report expired at or before the evaluation time. Its historical count is still visible. |
| Missing | No approved report was supplied for the resource. The observed count is unknown. |

The [coverage reader](../packages/observability/coverage.ts) accepts a deployment, an independent register of up to 256 approved resources, one metadata record per resource at most and an evaluation time. Register entries carry type, asset alias, owner, authorized source and expected count. Reports must match the deployment, asset type, alias and source. Duplicate, unexpected, future or out-of-range data invalidates the batch.

Coverage describes completeness and freshness only. A full report can still contain issues. The sample reads no websites, APIs, containers or external reports. A connected host must enforce access, authenticate sources and maintain the authorized register separately.

## Application dependency inventory

Open **Compare releases** and choose **Dependencies** on a release. Search by package name or ecosystem. Filter for differences and gaps, or choose a relationship seen in either source. The synthetic Store API examples cover an exact version match, a difference, a missing declaration, an unknown version and a declaration without deployment evidence. Version 2.7.3 has no deployment snapshot. Snapshot times belong to the release and can precede the chart period.

The [local comparison](../packages/observability/inventory.ts) accepts one declared and one deployed snapshot at most per project, environment, service and release. Supply an independent scope and evaluation time. Only pass approved, normalized evidence. Each snapshot carries its own source, UTC millisecond timestamp and up to 2,000 items. Each item contains ecosystem (npm, Composer or Go), package name, exact version token or null, and direct, indirect or unknown relationship. Use null for unresolved ranges. Never include paths, repository locations or credentials.

The comparison retains up to 32 distinct version and relationship pairs per package per source. It folds identical pairs and compares exact version sets independently of relationship. Missing evidence does not establish absence. There is no filesystem discovery, package resolution, registry access or deployment change. Source authorization, normalization and persistent imports remain host responsibilities.

## Web Vitals by release

Expand **Compare releases**, then select **Checkout** or **Product search**. Each release shows its deployment marker when available, error totals, check results and Web Vitals for the chosen page. The comparison uses all releases in the current environment and period even when the issue list is filtered to one version.

The [webVitals helper](../packages/observability/diagnostics.ts) accepts up to 10,000 local final readings with exactly project, environment, release, timestamp (`at`), numeric page code, metric and value. Require a matching browser release codebook and an approved numeric page alias. LCP (Largest Contentful Paint) and INP (Interaction to Next Paint) are milliseconds up to one day. CLS (Cumulative Layout Shift) is unitless up to 1,000. All values must be finite and nonnegative. These bounds validate inputs and do not grade performance.

Each metric uses its own sample count and nearest-rank 75th percentile. Product search on v2.7.3 deliberately lacks INP. Missing values stay unknown. The small synthetic sample cannot establish a deployment effect. No performance observer, automatic capture, visitor IDs or URLs are involved.

## Operational signals

Open **Operations** in App health. The active release, environment and period apply to all three columns. Filter logs by level without leaving the issue list. The [local projection](../packages/observability/operations.ts) derives three metric families from decoded events without accepting arbitrary names, dimensions or free text.

- Counters group log observations by runtime, release, operation, level and numeric code. Approved labels come from the release codebook.
- Database distributions use elapsed milliseconds by runtime, release and operation. Durations of **200 ms or more** count as slow in this sample. Read the count, maximum and nearest-rank p50 and p95 together. No query text or parameter values enter the report.
- The last check-in per runtime, release and operation supplies the job duration gauge and result. Linked span counts require the same release and trace in this window. A missing trace and an empty trace have distinct labels. Use unique trace IDs per run.

Each family retains up to 128 series in observation order from a diagnostic batch of up to 10,000 events. Additional observations for untracked series count as omitted. This view does not store measurements, export them or start a collector.

## Saved service views and alert previews

Open **Checkout p95**. Choose a destination service and operation in the timing panel. **Alert preview** sets inclusive p95 latency and failure thresholds plus a minimum sample count. The initial example uses 500 ms, 5% failures and five samples. A path with too few durations stays unevaluated. With enough durations but too few known outcomes, only latency can trigger. This preview sends no notifications.

**Save view** keeps the current filters, thresholds and release selection for this environment. Choose a saved view to restore them using the current time period. Each view reruns against the current observations. **Reset filters** restores the panel defaults and leaves the release filter unchanged. Select a saved view to remove it. Up to eight unique views per environment last while App health is mounted. Shared storage, user permissions and delivery remain open.

## Service relationships and latency

Select **Checkout p95** to open service timing for the active period, environment and release filter. The card measures Checkout HTTP spans. The panel compares mapped traced spans across operations, slowest p95 first. The occurrence timeline uses the same service names and observed outcomes. The sample represents selected traces and cannot estimate site-wide availability.

Pass an optional fourth argument to `diagnostics`, a local map from span objects to `{ service, ok }`. Use approved service aliases from 1 to 65,535 and true, false or null for the observed outcome. Derive those values from trusted local context. No new fields enter the capture format.

Each row groups one caller, service, operation and category. A caller requires an explicit parent span in the same trace. Missing or unmapped parents remain unknown. Spans without a parent ID form a separate group. Untraced spans are outside this analysis. Unmapped traced spans are counted separately. Nearest-rank p50 and p95 use all durations in the group. The failure rate divides failed spans by known outcomes only. An unknown outcome never implies success.

## Inspect traces and profiles

Run `node packages/observability/report.mjs --diagnostics < "$PRIVATE_BATCH"` with one compact policy line before the events. Use the same project and environment as the stream. For example, this policy names two symbols and a log code for one release.

```json
{"project":1,"environment":"staging","from":1798416000000,"to":1798502400000,"books":[{"runtime":"node","release":"1.0.0","symbols":[[41,"runJob"],[42,"priceOrder"]],"logs":[[9,"jobDelayed"]]}]}
```

- Use a window of one minute to 31 days, inclusive at the start and exclusive at the end. The policy line may contain up to 32,768 characters and 32 release/runtime codebooks. Each book supports up to 256 symbols and 256 log aliases. Use operator-approved identifiers of at most 40 letters, digits or underscores beginning with a letter. Unmapped IDs stay numeric.
- Inspect 24 equal frequency intervals, individual occurrences, deployment markers, and failure ratios for observed checks per release. Empty intervals indicate missing observations. The report cannot infer user adoption or the fraction of affected sessions.
- Supply a shared trace and optional `{ span, parent }` as the fourth argument of `start`. Use a distinct nonzero 16-digit lowercase hexadecimal span ID. Omit the parent at the root. Span timestamps represent completion. Diagnostics rejects cycles, duplicate IDs and ancestry deeper than 64 edges. A missing parent stays visible. Clock differences between hosts can distort the timeline.
- For a transaction pass `{ kind: "profile", mode: "transaction", stack: [41,42], samples: 15, intervalUs: 1000 }` as the signal to `record` with its trace. For continuous aggregates omit the trace and use `continuous`. Stacks are root first, up to 32 numeric symbols each and 50,000 symbols per diagnostic batch. Sample counts range from 1 to 65,535 and intervals from 1 to 1,000,000 microseconds. Width shows sample weight. Concurrent work and sampling bias can separate this estimate from elapsed time.

## Review a short action history

The optional browser helper `interactionHistory(scope, trace, consent, mayReview, policy)` in `diagnostics.ts` accepts project, environment and release, plus one trace ID. Provide separate permission callbacks and a [restricted replay policy](#restricted-action-replay). Call `mark(action, code, durationMs?)` only for approved numeric codes. Allowed actions are view, select, submit, request, warning and fault. Only request accepts a duration and requires one. No DOM, text fields, URL, screenshot, console content or automatic event capture is involved.

Use the [per-frame playback contract](#restricted-action-replay). The helper has no remote viewer, playback service or durable storage.

## Queue approved Node events locally

The optional Linux Node 24 module `delivery.mjs` uses separate SQLite workers. This path awaits module testing. Use only isolated data. Neither journal opens a listener. The host must authenticate the sender, authorize the service and enforce transport limits before accepting an event.

1. Prepare different empty files for sender and receiver outside the repository. Each requires an absolute canonical path, an owner-only directory and an owner-only regular file, for example modes 0700 and 0600. Use one running instance per file.
2. Pass each side its own `{ path, project, environment, source, key, policy }`. Use the approved service ID as `source` and a separate random 32-byte Uint8Array key for each side, kept outside the journal. Supply a locally approved policy at both boundaries. The role, scope and policy are bound to the encrypted records. Drain before changing the policy or release and start new files. Preserve old keys for retained files.
3. Await `openInbox(receiverOptions, authorizeIssue, access)`. Supply the [host permissions](#authorize-the-local-inbox) below. For isolated local use, pass `record => inbox.receive(record)` as the second argument of `openOutbox(senderOptions, deliver)`. Await opening and pass `outbox.sink` to `projectMonitor`. A custom transport must honor the second argument, an AbortSignal, and return the exact ID only after durable acceptance.
4. Read `outbox.counts()` alongside the adapter counters. A successful sink call reserves a memory slot. Up to 128 writes can await commit and a process crash can lose them. The sender holds up to 2,048 events. Disk errors and full buffers increment drops. Retries reuse the ID and back off from one second to one minute. The five-second abort requests cancellation. A transport that ignores cancellation can stall delivery.
5. The inbox keeps up to 10,000 records and acknowledges identical duplicates. A conflicting ID fails. Page through `await inbox.read(after)` in sequence order, starting at zero and continuing from the last returned `seq`. Each page returns up to 100 records. Avoid logging lines or keys. Await `close()` on both sides, sender first. A later sender instance resumes committed unacknowledged records.

Payloads use AES-256-GCM. File sizes, IDs, sequence and receipt times remain visible locally. Use `inbox.expireBefore(utcMilliseconds)` only for an approved deletion after checking holds and outstanding retries. It deletes up to 100 older receipts per call, including their duplicate protection. Automated holds, key rotation, backup reconciliation and integration with the owner database remain open.

## Node adapter lifecycle

For a Node application, use `openNodeMonitor` from [delivery.mjs](../packages/observability/delivery.mjs) with the Linux journal requirements above. It owns the outbox. Do not also open a sender on the same file.

```js
const app = await openNodeMonitor(senderOptions, authorizeSender, deliver);
try {
  await runApprovedWork(app);
} finally {
  await app.close();
}
```

- Provide a Node policy matching the sender and a synchronous `authorizeSender(action, policy)`. Return the approved service ID for that deployment or null to deny. Verify the current host identity and authorization for each action. The snapshot contains no journal key or file path.
- `open` runs before the journal starts. `capture` guards each eligible event before queue admission. `deliver` guards every attempt including restored records and retries. Denied capture drops the event. Denied delivery keeps the record and backs off without invoking the transport. Permission changes affect subsequent calls. For permanent revocation, stop the instance.
- Use the same `record`, `start` and `exception` calls as the project monitor. Inspect `counts().capture` for admission and sampling, `counts().delivery` for pending writes, committed queue depth, drops, retries and deliveries, and `counts().denied` for permission failures. Denials overlap drops or retries. Avoid adding these counters together.
- Both `await app.revoke()` and `await app.close()` stop capture, cancel retries, request cancellation of the current attempt and close the journal. Repeated calls share the close promise. Shutdown waits for the worker to process posted writes. It does not wait for delivery or erase committed records. A transport could already have delivered a record. Honor cancellation and deduplicate receipts. Resume only after renewed approval with the original journal settings.

## Authorize the local inbox

**Migration for Node hosts.** Pass a third argument to `openInbox` before resuming receipt, raw reads or expiry. These operations now deny access by default, including for hosts with issue review enabled. An omitted receipt grant causes the sender to retry. Keep the handle and its operational counters inside the trusted host.

Implement each needed callback separately. Resolve identity from the current authenticated host context. Check permission against the complete, read-only policy snapshot for this journal including project, service, release, environment, runtime and permitted signals. A matching number alone cannot establish identity. Use synchronous callbacks and return null to deny.

| Callback | Required grant |
| --- | --- |
| `access.receive(policy)` | Return the currently authorized sender's numeric service ID. It must equal the approved service. Check retries as well as first deliveries. |
| `access.read(policy)` | Return the operator alias authorized to see raw events on this page. |
| `access.capacity(policy)` | Return the operator alias allowed to inspect [receiver capacity](#receiver-capacity-limits). |
| `access.expire(policy, cutoff)` | Return the operator alias authorized to delete receipts older than the given UTC millisecond cutoff after checking holds, retention and outstanding deliveries. |
| `authorizeIssue(action, policy, assignee?)` | Return the operator alias for this issue action. Use `read` for summaries and the decision names below for edits. See [application roles](#application-issue-permissions). |

Aliases range from 1 to 65,535. Missing, invalid, asynchronous or throwing grants deny the request. Denied receipts increment `rejected` and return null without an acknowledgement. Other denied calls reject with a generic error. Grants apply at admission. Revocation blocks later calls when the host withdraws the grant. Already admitted worker operations can finish. For a hard cutover, stop admitting calls, drain in-flight work and close the inbox. Changing policy requires a new journal.

## Triage a local inbox

The Node receiver maintains a separate encrypted issue summary for each error group in this deployment. Receipt and grouping commit together. Retried IDs count once while their receipts exist. New observations after resolution reopen the issue and increment its regression count. Older buffered observations increase the count without reopening it. Compare clocks before interpreting a regression.

Use the [issue grant](#authorize-the-local-inbox) for summaries and decisions. Grant raw access and deletion independently.

Use `await inbox.issues(after)` with zero or the previous page's final sequence number. It returns up to 50 summaries. Supply the current `id` and `version` with every `inbox.decide` call. Reload on a conflict. Actor zero denotes a system event.

| Action | Input and effect |
| --- | --- |
| assign | Set `value` to an approved operator alias or null to clear it. |
| note | Choose `reviewing`, `needs_context`, `fix_pending` or `verified`. Free-form content is excluded. |
| resolve, reopen | Omit `value`. Only an open case can be resolved and only a resolved case can reopen. |
| merge | Set `value` to the destination ID and supply `targetVersion`. Both groups must be open. Only a group with no prior merged children can be merged. This is a permanent local decision. Future occurrences update the destination. Exclude merged rows from aggregate totals. |

The journal holds up to 10,000 groups and 32 history entries per group with an omitted count. Raw event expiry leaves issue summaries in place. At capacity new groups require a new approved journal. Preserve both journals according to retention and hold rules. Cross-deployment reconciliation, operator directories and the owner-facing issue service are separate work.

## Private release frame mapping

In **App health → Checkout**, the sample stack shows approved artifact aliases and original lines alongside the reported lines. The first frame of a linked cause uses its own runtime. The issue grouping key, frame order and event payload stay unchanged.

To resolve frames in [local diagnostics](#inspect-traces-and-profiles), include an optional `locations` array in a release and runtime book. Each entry contains the numeric symbol, reported line, reviewed artifact alias and original line in that order.

```json
{"runtime":"browser","release":"1.0.0","symbols":[[41,"runJob"]],"logs":[],"locations":[[41,19,"Worker",63]]}
```

Use up to 256 unique symbol and reported-line pairs per book. Symbols must be declared in the same book. Lines range from 1 to 10,000,000. Artifact aliases use the symbol label rules. Keep a mapping only when the project, environment, runtime and release identify one immutable build and the reported position is unambiguous. Omit uncertain entries. Unknown positions keep the reported line. Never include source, file paths, URLs or raw source maps. Treat the local policy and report as private.

## Frame coverage by release

Open **App health → Compare releases**. Under **Stack coverage**, each runtime shows exact original positions, labels with no line mapping, and unknown symbols. Counts include each reported frame, including repetitions. An event with no frames contributes to a separate missing-stack count. An embedded cause link never adds another copy of a frame.

Select **Review gap** to open the affected release and issue at its latest incomplete stack. This works for resolved issues without reopening them. The local diagnostics report exposes the same breakdown in each release’s `frameCoverage` list. Coverage describes the submitted errors only. A release with no errors has no stack coverage estimate.

## Browser release adoption

Open **App health → Compare releases → Session share**. Select the latest 30, 60 or 120 minutes. The display compares each release’s share of browser session starts with the preceding equal interval. The two-hour sample has unknown releases. The deployment-relative crash-free window is independent.

[releaseAdoption](../packages/observability/diagnostics.ts) accepts a diagnostic window, up to 256 aggregate 15-minute intervals and the duration in minutes. Each interval has project, environment, start time in milliseconds, an independent total, an unknown count and one [release, count] pair per browser book. Send explicit zeros. Count each session once at its start and exclude identifiers. Align intervals to the end of the diagnostic window.

Shares require positive traffic, complete reporting, known releases and agreement with the total in every interval. Change in percentage points requires both periods to qualify. Missing intervals and unknown releases never count as zero traffic.

## Crash-free regression preview

In **App health → Compare releases**, use the seven-day sample and choose **Regression preview**. Adjust the minimum known sessions per release and the percentage-point drop in the crash-free rate. Both deployment windows must be complete, disjoint and large enough. Missing markers, unreported intervals, unknown outcomes or inadequate traffic hold the decision. The shorter sample period intentionally lacks an older marker.

The local `releaseRegression` helper takes the result of [release health](#release-health-comparison), a minimum of 1 to 1,000,000,000 sessions per release and a threshold of 1 to 10,000 basis points. A drop equal to the threshold qualifies. The comparison uses integer counts before display rounding. Review the release and its evidence before acting. The rule does not infer a cause, notify anyone or alter a deployment.

## Consented browser readings

Use [browserVitals](../packages/observability/browserVitals.ts) only after separate approval for the browser deployment, page aliases and metrics. Supply final values from an approved measurement provider. Never forward a provider object. The regular capture policy grants no permission for this helper.

```ts
import { browserVitals } from "./packages/observability/browserVitals.ts";

const navigation = browserVitals({
  project: 1, environment: "staging", release: "1.0.0", runtime: "browser",
  approved: true, pages: [1, 2], metrics: ["LCP", "INP", "CLS"],
}, 1, hasCurrentPerformanceConsent);
navigation.record("LCP", finalPaintMilliseconds);
navigation.record("CLS", finalLayoutShift);
const readings = navigation.finish();
```

Use a fresh instance per navigation. The page must be one of up to 64 unique aliases from 1 to 65535. Each selected metric accepts one final value under the [Web Vitals bounds](#web-vitals-by-release). A rejected or duplicate reading returns false. Missing metrics stay absent. The synchronous consent callback runs at creation, recording and finish. A denial or exception clears and closes the instance. Call `revoke()` immediately on withdrawal. Discard the instance after 30 minutes or earlier when the page changes.

`finish()` consumes the local readings once. Pass them only to an approved local reviewer and apply deletion rules there as well. Revoking this instance cannot recall copies already released. There are no global hooks, network calls, visitor IDs or persistent storage.

## Web Vitals policy setup

Select **App health → Project setup → Web Vitals**. Enter the browser deployment, comma-separated numeric page IDs and the permitted metrics. Review the scope and included fields before approving. Choose **Generate policy** and copy the selected JSON into the approved local configuration for [browserVitals](#consented-browser-readings). Any edit to that policy clears the result and approval. Close Project setup to discard both drafts.

The Events and Web Vitals forms are independent. No policy is saved or applied by the dashboard. Operator approval alone cannot replace consent for each navigation.

## Offline Web Vitals report

Use `node packages/observability/report.mjs --vitals < "$PRIVATE_BATCH"` in the [local reporting environment](#generate-a-report). Supply the first line yourself from the approved [Web Vitals policy](#web-vitals-policy-setup). Never accept the review settings from the sender. Use compact JSON with a newline after every record. For example, a review header has this shape.

```json
{"policy":{"project":1,"environment":"staging","release":"1.0.0","runtime":"browser","approved":true,"pages":[1,2],"metrics":["LCP","CLS"]},"from":1798416000000,"to":1798502400000,"minimum":20}
```

Append one approved final reading per line from `finish()`. Use one deployment and a window of one minute to 31 days in milliseconds, inclusive at the start and exclusive at the end. The minimum per page and metric is an integer from 1 to 10,000. Unapproved fields, page codes, metrics, releases or times reject the batch. The reader accepts a header of up to 16,384 characters and applies the ordinary report limits to the readings.

Each selected page and metric has a count and status. Missing and insufficient samples produce a null p75. The local report contains no individual readings. Counts are still visible. Choose an appropriate minimum for interpretation and restrict access to the report. Never combine overlapping batches. The reader has no navigation identifiers for deduplication.

## Page performance budgets

In **App health → Compare releases**, choose a page under **Web Vitals** and expand **Page budgets**. The sample compares v2.7.3 with v2.8.0 over the selected reporting period. Set maximum LCP and INP in milliseconds and maximum CLS as a score. Minimum samples applies separately to every metric in each release. Numbers in parentheses are sample counts. Switch pages to keep independent limits, or choose **Reset page limits** for the current page. Leaving App health discards edits.

The [compareVitalBudget helper](../packages/observability/diagnostics.ts) takes one page summary from [webVitals](#web-vitals-by-release), two distinct release labels, and a rule containing minimum and limits. Equal values pass. Comparisons use unrounded p75 values. The current release can be evaluated when the baseline has no readings, but a change requires adequate data on both sides. Product search shows this case for INP. The defaults are examples. This preview does not block a deployment or send a notification.

## CPU self time by release

Open **App health → Compare releases → CPU self time**. The overview highlights the largest absolute change. The sample uses checkout on Node in v2.7.3 and v2.8.0 for the full selected period. Review the trace counts, sample counts and sampling intervals before interpreting a difference. The sample includes baseline traces without an associated error. Increasing the minimum to 500 over the last day demonstrates insufficient coverage.

[compareProfiles](../packages/observability/profileComparison.ts) takes a single validated diagnostic report and two distinct releases, runtime, operation, mode and minimum sample count. Compare one project and environment at a time. Use stable, reviewed function aliases with the same meaning across releases. Unmapped frames and aliases repeated within a release codebook remain in the total weight but outside the comparison. A missing function has no inferred zero. A dash means the comparison lacks sufficient evidence.

Self time counts the leaf of each sampled stack once, including recursion and shared functions under multiple callers. Weight equals count times interval in microseconds. Transaction mode divides each function's weight by all sampled traces for that operation and release. Continuous mode compares its share of total sampled time in percentage points. Sample counts alone cannot establish equivalent workloads, CPU overhead or causation. No report changes a deployment or sends an alert.

## Contributing profile traces

In **Compare releases → CPU self time**, select an underlined value for either release. The dialog opens the trace with the most self time for that function and selects its largest contributing frame. Choose another trace to compare the flame graph, call tree and observed spans. The function total includes all of its call paths in that trace. The highlighted frame represents just one path. A trace with no spans still has a profile. Only a unique matching request gets a request duration.

The list uses the selected operation, runtime, mode, release and reviewed alias. The dialog shows up to 25 spans in time order. Missing and zero contributions have no link. A continuous profile has no linked trace. Closing the dialog returns focus to the originating value. This sample navigation makes no request and changes no issue state.

## Offline profile comparison

Run `node packages/observability/report.mjs --profiles < "$PRIVATE_BATCH"` on the trusted operator host with Node 24. Input starts with a compact policy line and continues with compact profile events, one per line with a final newline. For example, these two release books align a reviewed function whose numeric identifier changed.

```json
{"window":{"project":1,"environment":"staging","from":1798416000000,"to":1798502400000,"books":[{"runtime":"node","release":"1.0.0","symbols":[[41,"priceOrder"]],"logs":[]},{"runtime":"node","release":"1.1.0","symbols":[[73,"priceOrder"]],"logs":[]}]},"comparison":{"baseline":"1.0.0","candidate":"1.1.0","runtime":"node","mode":"transaction","operation":1,"minimumSamples":100}}
```

Supply exactly one book per release, empty log lists and no source locations. Use 1 to 1,000,000 as the minimum sample count for each release. The selected runtime, operation, mode, scope, window and two releases apply to every row. The reader rejects mixed batches, extra policy fields and repeated JSON keys. Limits are 4 MiB total, 32,768 policy characters, 2,048 characters per event, 10,000 events and 50,000 frame references. Keep inputs and reports private.

Output includes [self time by release](#cpu-self-time-by-release), sample counts, sampling intervals, unmapped weights and the number of comparable functions. Unavailable comparisons have null differences. Function aliases and deployment scope remain visible. Raw stacks, trace identifiers, individual events and span details are excluded. Review sampling coverage before interpreting a change.

## Continuous profile windows

The optional [continuousProfile helper](../packages/observability/requestProfile.ts) accepts a validated deployment capture policy with **Profiles** enabled, window options, a synchronous permission check and a local sink. It makes a single sample-percent decision for the window. A null return means the window was sampled out. Obtain separate profiling approval and check current authority for the selected deployment, service and operation. Keep collection disabled by default.

Set `operation`, `symbols`, `intervalMs`, `durationMs` and `maxSamples`. Use 1–256 approved numeric aliases, a 1–1,000 ms interval shorter than the window, 1–60 seconds of duration and 1–4,096 samples. The buffer also caps stacks at 16 frames and 64 distinct paths. Supply actual, evenly sampled numeric stacks through `sample()`. The helper never captures the runtime stack itself. Each window must be explicitly opened. Bound concurrency and total profiling time at the host.

Call `finish()` before expiry. It emits one continuous aggregate per stack without any trace ID and returns submitted and accepted **stack** counts. Use `clear()` on withdrawal. Expiry, denied permission and backwards clock readings relative to startup discard remaining data. The sink owns already accepted rows.

Both request and continuous helpers expose `counts()`. Sampled observations equal published, rejected, discarded and buffered observations combined. Omitted counters cover interval, capacity, invalid input and permission checks while active. Closed and reentrant calls are ignored. Sample time measures local helper work including approval checks. It excludes runtime sampling and final sink work. Measure end-to-end overhead and sampling bias separately before enabling collection.

## Sampling coverage by release

In **Compare releases → CPU self time**, use **Product search · node · continuous** to compare two synthetic continuous windows. The release cards show published samples as a fraction of attempts. The denominator includes samples that the helper omitted, discarded or submitted unsuccessfully. The helper time is simulated and excludes runtime collection and sink work. It is not an overhead benchmark.

Supply [samplingCoverage](../packages/observability/profileCoverage.ts) with a single diagnostic report, selected continuous scope, release, profile sample count and up to 1,024 final window summaries. Use a distinct completion time in milliseconds for each window in the same scope. Summaries include the project, environment, release, runtime, operation and the final [counter snapshot](#continuous-profile-windows). A duplicate time, open window, inconsistent totals, absent attempts or mismatch with published samples leaves coverage unavailable. The helper cannot account for observations outside the supplied windows. An unselected window contributes no attempts.

## Affected sessions by issue

Select the checkout TypeError in **App health**. Its issue row and detail show how many sessions encountered the issue at least once. Compare the session count with reported occurrences. Set a release to narrow both views. The sample includes seven days of aggregate counts, so the 30-day selection leaves the rate unavailable. A missing report is never treated as zero impact.

The [issueImpact helper](../packages/observability/issueImpact.ts) accepts a separately approved project, environment, browser issue key, one to eight distinct releases, a minimum session total and a window of 1–744 complete hours. Use exactly one aggregate per release and hour, aligned to the start of that window. Each row includes project, environment, release, issue, start in Unix milliseconds, total, affected and unknown. Counts are nonnegative integers up to one billion. Affected and unknown are disjoint subsets of total.

Count each completed session once at the source. Use a single release and completion hour even if the session had multiple occurrences. Supply explicit zero rows for confirmed empty periods. Obtain permission before deriving these counts. No session or user identifiers enter this workflow. Do not sum across issues. The denominator is all eligible sessions for this issue scope. Incomplete, unknown, empty or undersized populations have no rate. A suppressed small release also suppresses the combined figure. The sample minimum of 100 is illustrative.

## Shared session hours

In the checkout TypeError, select **All releases** and expand the change in affected sessions. The comparison uses only hours where both releases had reported traffic. Each side shows its own affected count, denominator and percentage. The change is candidate minus baseline in percentage points. The full-period figure above it includes hours with traffic on only one version.

Run `node packages/observability/report.mjs --issue-impact < "$PRIVATE_BATCH"` for the same [aggregate calculations](#affected-sessions-by-issue) offline. Start with a compact approved policy line. Each subsequent line is an aggregate with exactly project, environment, release, issue, start, total, affected and unknown. End each line with a newline. The command accepts at most 4 MiB, a 16,384-character policy and 2,048 characters per aggregate. Supply no raw events or individual identifiers.

```json
{"project":1,"environment":"staging","from":1798416000000,"to":1798502400000,"issue":"browser-1-TypeError-11","releases":["1.0.0","1.1.0"],"minimum":100,"approved":true}
```

A two-release policy lists the baseline first. Missing hours or unknown outcomes withhold the comparison. Each shared population and any nonempty remainder must independently meet the minimum to avoid disclosing a small group by subtraction. Other release counts return full-period summaries only. A matching hour does not control for differences in workload or adoption.

## Application reporting status

Expand **Reporting** in App health to see the sample receiver state by service, runtime and release. Switching releases filters this list. Changing the chart period leaves receiver status unchanged. Production includes recent, late, disconnected and outdated checks. Staging has an explicit record that configuration is absent. A blank chart alone cannot establish why data is missing.

[reportingStatus](../packages/observability/reportingStatus.ts) takes a project, environment, optional release (null for all), an evaluation time and a maximum check age. Provide up to 256 unique service, runtime and release records from a trusted receiver. Use UTC Unix milliseconds for configuration, last receipt and check times. Use a reporting cadence and maximum check age of 1 second to 24 hours. This requires scheduled check-ins. Do not derive last receipt from error frequency.

A stale check leaves status unknown. A current inventory record with no configuration shows **Setup needed**. Only explicit disconnection evidence shows **Disconnected**. The first receipt can be pending until its deadline. At the deadline, a sufficiently recent check covering the deadline shows **Delayed**. A check before the deadline cannot establish whether a receipt was missed. **Current** describes receipt freshness only. This example neither polls a collector nor changes a deployment.

## Deployment setup shortcuts

In Application health, expand **Reporting** and choose **Set up** beside a deployment. The local draft starts with the sample project, environment, service, runtime and release. Check every value against the intended deployment. Browser rows also offer Web Vitals. Server rows open the event policy directly.

Use **Project setup** in the toolbar to start from the current project and filters without selecting a service. All releases leaves the release field empty. Choose signals and review approval separately. Closing the dialog discards changes and returns focus to its trigger. Neither entry point changes reporting status, saves a policy or starts collection.

## Deployment reporting coverage

Use `node packages/observability/report.mjs --reporting < "$PRIVATE_BATCH"` in the [local reporting environment](#generate-a-report). Supply a compact JSON policy line with an independently approved deployment roster and zero or more [receiver records](#application-reporting-status), one per line. End every line with a newline. This example leaves service 4 unknown because only service 1 supplied evidence.

```jsonl
{"scope":{"project":1,"environment":"production","release":"2.8.0","asOf":1798880400000,"maxCheckAgeMs":120000},"expected":[{"service":1,"runtime":"node","release":"2.8.0","cadenceMs":300000},{"service":4,"runtime":"go","release":"2.8.0","cadenceMs":300000}]}
{"project":1,"environment":"production","service":1,"runtime":"node","release":"2.8.0","cadenceMs":300000,"configuredAt":1798876800000,"checkedAt":1798880400000,"lastReceiptAt":1798880340000,"connection":"connected"}
```

List 1–256 deployments. Reject duplicate entries, unexpected sources, conflicting cadences and scope mismatches. Limits are 32,768 characters for the policy, 2,048 for each observation and 4 MiB overall. Output follows roster order. The missing count is part of unknown. A missing snapshot has no check, receipt or deadline. A stale snapshot keeps its timing evidence. The sample Reporting panel uses the same calculation.

## Service alert history

In [Service timing](#saved-service-views-and-alert-previews), expand **Alert history** on a path to compare the full-period threshold result with sustained changes. The preview replays the selected time range, release filter and rule from an initially closed state. The history shows the latest eight changes in local time and the total change count. An open alert can outlast a brief improvement.

[Service diagnostics](../packages/observability/diagnostics.ts) groups spans by completion time into complete 30-minute intervals ending at the exclusive report boundary. A partial first interval is omitted from alert history. [Rule evaluation](../packages/observability/serviceAlerts.ts) checks nearest-rank p95 and failures independently. Each needs two consecutive qualifying windows at or above the threshold to open, then two below it to recover. Missing intervals or too few samples break that metric’s streak and leave its state unchanged. Only known outcomes count toward failures. No state persists or triggers delivery.

## Service delivery rehearsal

Expand **Simulate delivery** under a path’s [alert history](#service-alert-history). Replay the current changes against one fictional route. Route 1 accepts each notice immediately. Route 2 accepts the second attempt. Route 3 fails both attempts. An opening must succeed before its corresponding recovery can be delivered. A failed opening withholds that recovery without attempting it.

Select **Replay the same changes twice** to see how duplicate openings and recoveries are counted without additional delivery attempts. **Use example cycle** supplies two slow and two healthy windows to illustrate a complete episode. It runs automatically when the selected path has no changes and is labelled separately from the path data.

The [preview](../packages/observability/serviceDelivery.ts) starts from scratch for each route and rule. It keeps only timing, metric, action and simulated outcomes for this view. It has no external recipients, queue, persistent delivery IDs or access to incident notifications.

## Offline service alert report

Use `node packages/observability/report.mjs --service-alerts < "$PRIVATE_BATCH"` in the [local reporting environment](#generate-a-report). Supply an approved path and rule, followed by chronological 30-minute aggregates for the same path. Each compact JSON line ends with a newline. This example opens a latency alert at the second boundary and simulates a retry.

```jsonl
{"path":{"project":1,"environment":"production","release":"2.8.0","service":1,"parent":"root","operation":1,"category":"http"},"from":1798876800000,"to":1798880400000,"rule":{"latency":500,"failure":5,"minimum":5},"simulation":"retry"}
{"path":{"project":1,"environment":"production","release":"2.8.0","service":1,"parent":"root","operation":1,"category":"http"},"end":1798878600000,"count":10,"known":9,"failed":0,"p95":720}
{"path":{"project":1,"environment":"production","release":"2.8.0","service":1,"parent":"root","operation":1,"category":"http"},"end":1798880400000,"count":10,"known":10,"failed":0,"p95":630}
```

Use UTC Unix milliseconds. Select up to 30 days in whole half hours. Parent is a service alias, `root` or `unknown`. Each span belongs to the window ending strictly after its completion. Count at most ten million spans per window. Omit empty windows. No trace identifiers, URLs, samples or messages are accepted. Mixed paths, repeated boundaries, misaligned windows and inconsistent counts reject the batch.

The report counts missing windows and windows meeting the minimum separately for durations and known outcomes. It includes [alert history](#service-alert-history) and [simulated delivery](#service-delivery-rehearsal) for `available`, `retry` or `offline`. No delivery takes place. The input limit is 4 MiB with 16,384 characters for the policy and 2,048 per aggregate.

## Application issue permissions

A Node host can pass `projectIssueAccess(current)` from [projectAccess.ts](../packages/observability/projectAccess.ts) as the second argument to [openInbox](#authorize-the-local-inbox). Implement `current()` synchronously using the authenticated host operator and authoritative membership for the deployment. Return null if either cannot be established. Never use an actor or roster from the event, browser or decision request.

The callback reads `{ actor, roster }` for every admission. The roster contains a positive integer revision, the full approved capture policy including errors, and 1–256 unique members. Each member contains an actor alias from 1 to 65,535, a role and an exclusive UTC Unix millisecond expiry or null. Project, environment, service, release, runtime, sampling percentage and signal set must match the inbox. A malformed roster denies access.

| Role | Issue permissions |
| --- | --- |
| viewer | Read issue summaries and history |
| responder | Viewer actions, assign or clear, note, resolve and reopen |
| lead | Responder actions and merge |
| steward | Membership administration only, with no issue access |

Assign only to a current responder or lead. The inbox passes the target alias or null as a third callback argument only for assignment. Existing two-argument callbacks can ignore this argument. Other host grants remain separate. A role grants no raw data, expiry or receipt permissions. Revocation affects subsequent admissions. Drain pending work for a hard cutover. The host owns identity, roster freshness and storage.

## Local project membership

Use [localMembership](../packages/observability/membership.ts) for an isolated deployment with an approved initial [roster](#application-issue-permissions). Supply two synchronous host callbacks. `currentActor()` resolves the authenticated alias or null for each operation. `eligible(actor, policy)` confirms that an alias belongs to the approved directory for this deployment. Only explicit true permits a grant. Removal remains available after a directory departure.

- Pass `membership.authorizeIssue` to the inbox. Later admissions use the current roster.
- A current steward can call `membership.read()` for a copy of the roster and recent history.
- Call `membership.change(edit)` with the exact policy, current revision, action and coded reason. Add and update take a complete member. Remove takes the target alias. Reasons are onboarding, review, rotation and departure. Departure requires removal.
- A successful edit increments the revision once. Refresh before retrying a stale edit. An operator cannot edit their own membership. Keep at least one steward without an expiry. New expiry times must be in the future.

History keeps the latest 100 successful changes with the operator, time, revision, reason and before and after membership. The omitted count tracks older changes. Each handle holds one in-memory roster. A restart loses changes. Do not use this as a durable directory or audit store. A shared deployment needs authoritative storage, coordinated revisions, revocation on restart and retained audit records.

## Sample membership editor

In **App health → Reporting**, choose **Set up** on one row and then **Members**. This example uses a separate fictional error policy for the original deployment. Editing the Events draft leaves membership unchanged. The toolbar’s generic setup has no deployment roster.

Select a numbered member to review current access. Choose a role, an expiry and a reason, then apply the sample change. To remove access choose **Remove access** in the same role list. An unassigned alias starts with a 24-hour viewer proposal. **Change history** lists the before and after values, steward, reason and revision.

Switching setup sections keeps the rehearsal open. Closing the dialog clears it. This [local roster](#local-project-membership) does not grant access to the dashboard, change a host directory or enable event collection.

## Receiver capacity limits

A Linux Node host can supply `quota: { records: 4000, payloadBytes: 4194304 }` in the options to [openInbox](#authorize-the-local-inbox). Both limits are positive integers. The maximum and default limits per journal are 10,000 records and 20,770,000 stored payload bytes. Payload bytes include the sealed record overhead. Indexes, issue history, database pages and temporary files need additional disk space. A quota applies to one deployment journal. Use one writer configuration and reapply the limits on every open.

Implement `access.capacity(policy)` separately. Return the current permitted operator alias or null to deny. Call `await inbox.capacity()` for retained record and payload totals, limits, remaining capacity and any overage. Each dimension reports available, near at 90%, or full at the limit. A positive byte balance may be smaller than the next record. No raw-read permission is implied.

A matching retry is acknowledged even at capacity. A new record exceeding either limit gets no acknowledgement and increments both rejected and limited in `inbox.counts()`. A lower limit leaves existing records intact. Review retention and holds before authorized expiry. No automatic deletion occurs. Explicit limits sum retained payload lengths inside the admission transaction. Measure that cost with a full journal before enabling it at volume.

## Receiver capacity preview

In **App health → Reporting**, expand **Capacity** on a sample deployment with measurements. The summary uses whichever current limit has the higher percentage in use. The sample includes a journal near its record limit and another at its payload limit. Unavailable evidence has no usage estimate.

Adjust either limit in the preview to compare the same retained records against a proposed quota. Read remaining capacity and any excess separately. A zero balance blocks new records. Payload bytes refer to the stored payload only. **Reset preview** or close the capacity section to discard the proposal. The preview uses the [receiver calculation](#receiver-capacity-limits) locally and cannot apply a limit or delete records.

## Runtime overhead budgets

Use `node packages/observability/report.mjs --runtime-budget < "$PRIVATE_BATCH"` with an approved aggregate policy followed by up to three paired measurements, one per sink mode. Keep the runtime, service, build, workload and environment identical. A workload alias represents a specific approved workload and host configuration. Use compact JSON with a newline after each line. The following fictional example leaves two modes missing.

```jsonl
{"scope":{"project":1,"environment":"staging","release":"2.8.0","runtime":"node","service":1,"workload":2},"minimum":1000,"limits":{"elapsedUs":20,"cpuUs":10,"peakKiB":2048,"lossBps":5}}
{"scope":{"project":1,"environment":"staging","release":"2.8.0","runtime":"node","service":1,"workload":2},"mode":"local","baseline":{"operations":2000,"elapsedUs":4000000,"cpuUs":900000,"peakKiB":10240},"enabled":{"operations":2000,"elapsedUs":4020000,"cpuUs":912000,"peakKiB":11264},"delivery":{"expected":2000,"received":2000,"pending":0}}
```

Measure the same number of operations with capture off and enabled. Supply total elapsed and CPU microseconds plus peak memory in KiB. CPU and peak memory may be null. Compare elapsed and CPU deltas per operation and the absolute change in peak KiB to whole-number limits. Negative changes indicate lower measured use. Equality is within budget.

For loss, count expected unique deliveries after policy and sampling, independent receipts and still-pending records. Use null when no reconciliation is available. Up to ten billion expected deliveries are supported. Pending deliveries or an expected count below the minimum leave loss unknown. A basis point is 0.01 percentage points. The overall result requires sufficient evidence for local, unavailable and connected modes. A known excess takes priority over gaps. The report collects no measurements itself and provides no release approval.

## Runtime budget rehearsal

Open **Operations → Node adapter → Preview runtime budgets** for the sample Store API deployment. Set elapsed and CPU limits per operation, peak memory growth and loss in basis points. Each mode shows its own figures. **Over** marks a specific limit that was exceeded. A pending queue leaves loss unknown even if other measurements exceed their limits.

Select **Simulate queue drain after outage** to compare 1,996 receipts with 2,000 expected deliveries. Four missing receipts produce 20 basis points of loss. **Reset example** restores the original limits and pending queue. These fictional run pairs are independent of the lifetime counters and chart period. Use the [offline report](#runtime-overhead-budgets) for approved measurements.

## Trace timing from operations

In **Operations → Database timing**, choose **Review slow calls** to inspect calls taking at least 200 ms. The slowest observation opens first. Switch observations in the dialog. **Latest job runs → Open job trace** opens timing for a uniquely matched check-in with linked spans. Close the dialog to return to the originating control.

Each view retains the current project, environment, period and release. Timing starts at the earliest included span and shows 25 spans at a time. A unique matching database span is labelled **Selected**. The dialog reports missing or ambiguous timing and offers a CPU profile only when the trace, release, runtime and operation match. No query text, parameters or raw trace identifiers appear in the dialog.

## Coded log and service traces

In **Operations → Coded logs**, combine a level with search terms for the approved label, code, operation, runtime or release. All terms must match the same series. **Review occurrences** opens its latest observation. Switch observations to inspect linked spans without moving the dashboard. **Clear log filters** restores all levels and series in this scope.

In **Service timing**, choose **Inspect timing** to review a path’s slowest observation first. The path uses the same parent, destination, operation and category as the summary. The observation selector identifies each release. **Coded logs** in the [timing dialog](#trace-timing-from-operations) shows up to 50 same-release entries on the selected trace with millisecond offsets from the observation. No free-text messages are collected. The search is local to the current view.

## Linked issue occurrences

From a timing dialog in **Operations** or **Service timing**, select **Open** beside the related fault. The issue list switches to Open or Resolved as appropriate, keeps the active dashboard filters and focuses the exact occurrence. No issue decision is changed.

Only errors with the same nonempty trace and release in the current diagnostic window appear. If several match, use **Related occurrence** to choose one. The closest timestamp appears first. The relationship is shared trace context and does not establish cause. Closing the timing dialog without opening an issue returns to its trigger.

## Inline issue assignment

Choose the person icon beside a sample issue to assign it to yourself without opening or changing the current evidence. A check and **Yours** identify the assignment. Choose the icon again to remove it. The evidence header offers the same action. Assignment applies to the whole group across releases.

Use **Undo** above the issue rows to restore the previous assignment. Both actions remain in the [review history](#issue-review-across-releases). Undo covers the latest assignment until another decision or a change of deployment scope or time period. A regression marker survives assignment. These changes exist only in the sample view.

## Saved issue queues

In App health, use **Find issues** to match a fault, runtime or operation. Combine terms with **Filters and saved queues** to show unassigned issues, your assignments or regressions. Order by the latest occurrence or most events. Open and Resolved counts reflect the matching groups. Assignment updates the results immediately.

**Save queue** stores up to eight views per environment in this page’s memory. Restoring a queue reapplies its status, release, search and filters to the current period. Remove the selected queue from the same menu. **Clear filters** keeps status and release. Leaving the page clears these saved views.

A [linked occurrence](#linked-issue-occurrences) outside the active filters still opens. **Back to matches** dismisses that exception without changing the filters. Assignment remains reversible through [Undo](#inline-issue-assignment).

## Multi issue assignment

In a [filtered issue queue](#saved-issue-queues) with at least two results, choose **Select multiple**. Check individual issues or select every visible match. The issue title still opens evidence without changing the checkboxes. Hidden results and linked exceptions are excluded. Changing the filters, status, period, deployment or visible set clears the selection.

**Assign to me** counts only unassigned matches. **Unassign** counts only your assignments. Both actions apply across releases for the selected groups. A single **Undo** restores the changed rows together. Review history records each change and its reversal. Bulk actions leave resolution and regression state alone.

## Issue decision confirmation

Select **Resolve** or **Reopen** in the issue header. The dialog identifies the operation, fault, runtime, environment and all-release scope. Choose a reason, then confirm. Resolution offers **Fix verified** and **Service recovered**. Reopening offers **Issue recurred** and **Further review needed**. No reason is preselected. Cancel or press Escape to return to the original control without changing the issue.

Confirmation records the reason in [Review history](#issue-review-across-releases) and leaves ownership unchanged. Focus moves to the next matching issue or the previous one at the end of the list. When the last match changes status, the new status opens unless a regression filter excludes it. Empty results return focus to the queue. Decisions affect sample state only.

## Issue queue keyboard navigation

In **App health**, focus an issue title. Up and Down move through the current results. Home and End jump to the first and last titles. Enter or Space opens the focused issue. Moving focus alone leaves the selection and assignment unchanged.

Use **Back to issues** or Escape in the evidence area to return to the selected issue. The page restores its previous screen position when the original row is still available. For an issue outside the filters, the return action restores the matching queue. Empty queues focus search. Inputs, menus and dialogs keep their own Escape behavior.

## Issue evidence shortcuts

Use the links under **Occurrence** in App health. **Stack** focuses the reported frames. The top frame uses a mapped location when available and labels the reported line otherwise. **Sample replay** and **CPU profile** expand the matching evidence and focus its summary. A shortcut appears only when there is a target.

**Related activity** opens the position of the request timeline or additional coded logs. Each timeline starts at the earliest span in the matching release and trace. Switching occurrences refreshes the available links. Use **Back to issues** to return to the filtered queue.

## Check history and failure filters

Open **Uptime checks** or **Receipt worker** in App health. **Result** narrows the observations to failed, timed out or passed. A reported failure counts once as failed. A reported success longer than the current schedule limit counts as timed out. Equality is within the limit. The uptime percentage on the summary card uses the original reported successes.

Browse five rows at a time or select a page directly. Each observation shows its release and runtime. **Open trace** requires linked timing in the same release and period. The result filter changes only the list. Use **All releases** for schedule gaps. A missed check-in has no recorded observation.

## Outage evidence and recovery history

With **All releases** selected, open **Uptime checks** or **Receipt worker**. The latest outage appears first. Choose another outage by time and opening cause. The duration runs until recovery or the sample clock. The list shows eight entries at a time. A gap records the previous check, the first overdue instant and the last overdue instant when multiple deadlines passed. Each observed failure, timeout and recovery records the time, duration and release.

**Open trace** appears for a unique check-in with matching timing. The result filter on observations leaves outage calculations intact. Routing is a preview. The [offline reliability report](#evaluate-passive-schedules) now includes an `evidence` array per outage with the same sequence, without raw trace identifiers.

## Schedule impact comparison

Choose **Edit schedule** for uptime or the receipt worker. Compare **Current** and **Draft** against the same recorded observations. The table shows the next deadline based on the last observed check, missed checks, timeouts, outage and notification counts, routes and maintenance at sample time. Counts can stay the same even when individual timestamps change. These are simulated decisions.

Apply a changed, valid draft to the sample. **Undo schedule change** restores the previous settings once for that monitor. Editing the other monitor preserves this option. Closing the editor without applying leaves the current schedule intact. Reloading resets both schedules.

## Explicit trace handoff

Use `linkedSpan` on an approved browser or Node project monitor with timing enabled. Start a root without an incoming link. For a child, pass the value from the open parent’s `link()`. The browser adapter can also wrap an explicit request. It runs the supplied callback once and records its HTTP timing and any permitted error against the same trace.

```ts
const response = await browser.tracedRequest(12, link => sendApprovedRequest(link));

// Within the approved receiving operation
const work = incoming ? server.linkedSpan(18, "work", incoming) : null;
try {
  await handleOrder();
} finally {
  work?.finish();
}
```

The caller provides the approved channel and both applications apply their own authorization and capture policy. Accept links only from a trusted instrumentation boundary. Never use a link to establish identity or permission. A link contains only project, environment, trace ID, parent span ID and parent depth. Cross-project and cross-environment links, invalid identifiers and chains deeper than 64 edges are refused. A child may belong to a different release. Use matching sampling settings across participants.

A null link means continue the application operation without forwarding context. Link creation stops on completion, revocation or a sampling exclusion. Completion is one-shot. No headers are read or set. Do not put the link into logs, URLs or the dashboard. Existing local diagnostics reconstruct the timeline from emitted events.

## Trace coverage and parent timing

Open **Related activity** on an issue or open timing from an observation. Expand **Observed** to inspect gaps and parent links. The sample Checkout error’s second occurrence has a missing parent. Its third has a child ending outside its parent interval. The dashboard limits each timeline to the chosen release.

The [local diagnostic report](#inspect-traces-and-profiles) includes `coverage` for each trace. Elapsed time runs from the earliest reported start to the last completion. Covered time is the union of the supplied intervals. The summary counts gaps, the longest gap and total unobserved milliseconds. A missing immediate parent counts once per child. An unresolved ancestor, another release and absent identifiers are distinguished on individual rows. Clocks, asynchronous work, sampling and incomplete evidence can all affect interpretation.

## Direct child timing

Expand **Observed** on a request or an observation. **Direct child timing** lists up to five parent spans with the longest uninterrupted intervals outside their direct children. Each entry shows operation, parent duration, child count, time covered, time remaining and the start of the longest remaining interval relative to its parent. Parents with no visible children are omitted.

The diagnostic report’s `childTiming` array points to zero-based positions in the trace’s ordered entries. Child intervals are clipped to the parent, merged across overlaps and counted once. A clipped count indicates work extending beyond that parent. The remaining time can include waiting, sampling gaps or other work. Use a CPU profile to investigate execution time.

## Offline trace quality

Use `node packages/observability/report.mjs --trace-quality < "$PRIVATE_BATCH"` with the same compact input as [local diagnostics](#inspect-traces-and-profiles). This mode emits only aggregate counts and ratios. All ordinary input, scope and trace validation still apply. Protect the report, particularly for small batches.

Each trace with timing counts once. Affected traces have a missing parent, a child outside the parent’s recorded interval, uncovered time between spans, a missing span ID or multiple explicitly identified roots. These flags overlap. Mixed runtime and release counts are informational. Timing coverage divides summed covered milliseconds by summed elapsed milliseconds across traces. A zero denominator yields null.

Spans with no trace are counted separately. Errors are split into no trace, no matching timing and matching timing anywhere in the scoped trace. Correlation alone cannot establish a cause.

## Trace quality review

In **App health → Service timing**, expand **Trace quality**. Choose a quality flag or show all traces. Five traces appear per page. Choose **Inspect** to open an affected observation, then use the observation selector to follow other timings on that trace. The detail view follows the selected observation’s release.

The summary uses the [offline trace quality](#offline-trace-quality) definitions. It follows the environment, period and release selection. Service and operation filters apply to the route list separately so that missing service mappings stay visible here. No raw trace IDs appear in the list.

## Shared issue identifiers

An approved [Go adapter](#go-application-adapter) fault can now reach the [local issue ledger](#triage-a-local-inbox) through the same explicit host handoff as other approved events. The caller supplies the current deployment policy and receipt grant, a stable delivery ID and the original compact line including its final newline. No transport starts automatically.

Group IDs contain the runtime, numeric operation, fault category and top symbol. For example, `go-12-Timeout-0` has no reported frame. The shared parser accepts browser, Node, PHP and Go runtime codes, operation IDs from 1 to 65535 and symbols from 0 to 65535. Numeric fields use canonical decimal notation. Grouping and stored IDs remain unchanged. Session impact accepts only browser groups. If a prior Go delivery was rejected, reconcile its original receipt before retrying.

## Filtered inbox pages

With an authorized [local inbox](#triage-a-local-inbox), call `await inbox.queryIssues({state:"open",owner:"mine",regression:"ever"})`. The current reviewer comes from the host grant. The reader checks that the same actor can still read before returning results. This call needs no raw-event permission.

- **state** defaults to `open`. Other values are `resolved`, `merged`, `primary` for all unmerged groups, and `all`.
- **owner** supports `any`, `mine`, `assigned` and `unassigned`. **regression** supports `any`, `ever` and `never` for the recorded regression count on that group.
- Optionally select an exact numeric **operation** and supported **fault** code. Unknown fields are rejected.

Each call examines up to 200 groups in insertion order and returns up to 25 matching summaries in `items`. Pass the returned `next` as `after` with the same criteria, even on an empty page. Stop at null. Restart from zero after changing criteria. Each page reflects the current journal, so refresh before making decisions.

## Local inbox workload

Call `await inbox.issueWorkload()` under the [issue read grant](#authorize-the-local-inbox). It returns counts only. Open and resolved groups exclude merged rows. The separate merged count describes retained source groups. **openHits** uses only current open groups, including hits transferred to them. **openAssigned** and **openUnassigned** partition the open groups. **openMine** and **openRegressed** overlap other counts. A regression refers to that group's own recorded history.

One summary may run per inbox handle. The worker reads up to 200 records per turn and returns no issue IDs, individual aliases or notes. A change to issue summaries during a multi-page review, a detected external write or a change to the authorized reviewer invalidates the result. Retry after the journal settles. Treat a rejected request as unavailable.

## Batch inbox assignment

From a [filtered page](#filtered-inbox-pages), select 1–25 distinct open groups. Pass only each ID and current version to `await inbox.assignIssues(selection, assignee)`. Use an approved operator alias or null to release the selection. The host checks read access and the assignment grant for the requested target under the same actor and deployment.

The journal checks every group in a single transaction. A missing, resolved, merged or stale group rejects the batch. A successful result includes **changed** and **items** in selection order with ID, resulting version and a change flag. Unchanged groups keep their version. Every changed group records the acting reviewer and the new owner. If the result is uncertain, refresh the list and inspect history before making another decision.

## Undo inbox assignment

Keep the result object from [batch assignment](#batch-inbox-assignment) in the trusted host. To reverse it, pass that exact object to `await inbox.undoAssignment(receipt)` on the same open inbox. Do not serialize it or send it to a client. A new batch that changes ownership supersedes the previous undo. Closing the inbox, using undo or waiting five minutes ends the opportunity.

The host stores the previous assignments separately from the result object. Undo checks current read access, the original actor, assignment permission for each prior owner including unassigned, and each affected group's resulting version and latest decision. An intervening observation or decision on any changed group blocks the entire restore. Successful undo appends `assignment_restored` and advances versions. After an uncertain result, re-read the affected groups before acting again.

## Inbox merge preview

Call `await inbox.previewMerge(source, target)` with two distinct objects containing only **id** and **version** from the current [inbox](#triage-a-local-inbox). The same reviewer needs current issue read and merge grants. A stale or missing group rejects the request. A closed group or a source with merged children returns a blocked reason and no projection.

Review the destination owner, combined hits and occurrence range, source and destination regression counts, and any history rollover. Each side keeps its own coded history and regression count. A merge adds one record on each side, dropping the oldest retained entry when full. The source remains a historical group and later hits flow to the destination.

A preview writes nothing and reserves neither version. If approved, submit the original source ID and version with action `merge`, the target ID as `value` and its version as `targetVersion`. The receiver checks permission and both versions again. A committed merge is permanent.

## Merged issue navigation

Call `await inbox.issueGroup(id)` with an issue ID from the current deployment. **primary** gives the current destination summary and retained history. **source** gives the requested historical group if it was merged, otherwise null. **sources** lists compact summaries of merged groups. These records remain discoverable after older merge entries have left the 32-entry history. Occurrence totals already include transferred hits.

Pass **next** unchanged as the second argument with the original ID. As with [filtered inbox pages](#filtered-inbox-pages), continue past empty pages until next is null. Each page examines up to 200 groups and returns up to 25 sources. The reader checks the current issue grant before and after each request. Restart from the original ID if the primary version changes. Keep cursors private to that reviewer and inbox.

## Issue comparison across releases

Import `compareInboxIssue` from [delivery.mjs](../packages/observability/delivery.mjs). Pass two to eight open receiver handles and a stable [issue ID](#shared-issue-identifiers). For example, use `await compareInboxIssue([priorInbox, currentInbox], issueID)` inside the authorized Node host.

Choose different releases of one project, service, environment and runtime. Each approved policy must include errors. The same reviewer needs read access to every inbox before and after the lookup. Use a common reviewer and assignee alias register across those deployments. A denied or closed inbox rejects the whole request.

Rows follow input order. A missing group returns null and contributes to **missing**. A merged source resolves to its current primary. Conflicting primary IDs set **divergent**. Ownership and state differences compare observed groups only and remain null with fewer than two observations or divergent destinations. The independent snapshots do not form a shared transaction. Recheck each version before acting. No histories, raw events or changes are exchanged between deployments.

## Application termination reports

Use `node packages/observability/report.mjs --crashes < "$PRIVATE_BATCH"` under the [local reporting limits](#generate-a-report). Supply the policy from the approved reviewer, followed by one compact JSON line per release and hour. For example, this one-hour batch contains one confirmed crash.

```json
{"project":1,"service":2,"environment":"staging","runtime":"node","from":1798416000000,"to":1798419600000,"releases":["2.8.0"],"minimum":20,"approved":true}
{"project":1,"service":2,"environment":"staging","runtime":"node","release":"2.8.0","start":1798416000000,"total":25,"normal":24,"fatal":1,"memory":0,"watchdog":0,"unknown":0}
```

Use 1–8 distinct releases, a 1–744 hour period in epoch milliseconds and a minimum of 1–1,000,000,000 reported terminations per release. Intervals start at **from** and end before **to**. Explicitly report zeros. Each provider must count each termination once and reconcile mutually exclusive categories with its total. Use fatal for other confirmed fatal exits, memory for confirmed memory exhaustion, watchdog for confirmed watchdog termination, normal for expected exits and unknown for unclassified outcomes. Do not infer a crash from an exception or a missed check.

The reported fraction is confirmed crashes divided by observed terminations. Missing hours, unknown outcomes, no terminations or insufficient volume leave it null. This population is independent of crash-free sessions. No dump, stack, message, process or session identifier is accepted.

## Crash evidence by hour

Search for **Application crashes** or expand that panel in **App health**. The example uses a separate synthetic Node export worker fleet. Choose a release to see up to six hours per page, newest first. Use **Missing or unknown** in the seven-day view to see a reporting gap in v2.7.3 and an unclassified outcome in v2.8.0.

The panel follows the release and period filters. Each row shows the start of the hour in local time. Counts describe [reported terminations](#application-termination-reports). An incomplete period still shows observed counts. Its rate stays unavailable.

## Shared termination hours

Under **Application crashes**, choose **All releases** in the application toolbar and expand **Shared hours**. The panel compares v2.8.0 with v2.7.3. The seven-day sample excludes two hours. Each release card still describes its full observation period.

The [offline report](#application-termination-reports) treats the first release in the policy as the baseline. Each subsequent release gets its own comparison. The reader excludes an hour once if either side lacks a report, contains unknown outcomes or has no terminations, in that order. It divides confirmed crashes by observed terminations across retained hours on each side. The percentage-point change is candidate minus baseline and requires both totals to meet the minimum. Partial coverage can bias this comparison.

## Crash regression preview

In **Application crashes → Shared hours**, expand **Regression preview**. Set required coverage, minimum exits per release, minimum confirmed candidate crashes and the minimum increase in percentage points. The example starts at full coverage. Try the seven-day view to see the hold reason. Reset restores the sample values.

The local `crashDecision` helper accepts a comparison from [shared termination hours](#shared-termination-hours) and a rule with **coveragePercent**, **minimumExits**, **minimumCrashes** and **increaseBasisPoints**. The first ranges from 1 to 100, both counts from 1 to one billion and the increase from 1 to 10,000 basis points. The original report minimum still applies. Coverage or volume gaps hold the decision. Reaching both impact and increase thresholds flags the release for review. Decisions use exact counts before display rounding. This preview neither establishes cause nor changes deployments.

## Replay action navigation

In the Checkout issue's **Sample replay**, select **Request**, **Warning** or **Error**. Each button pauses playback on that action. Request duration and warning codes come from the fictional history.

With a [restricted action history](#restricted-action-replay), call `history.seek("fault")` for the latest fault. To inspect the preceding request with operation code 1, call `history.seek("request", "previous", fault.index, 1)` after a successful lookup. Use `"next"` to search forward. The anchor is exclusive. Without an anchor, a forward search starts at the first step and a backward search at the last. Matching follows recording order, including when offsets are equal.

The helper releases only one step per authorized lookup. Invalid anchors, missing matches, denied access and expired histories all return null. Stop playback and clear the displayed step on null. Temporal proximity does not establish causation.

## Replay playback controls

In **Sample replay**, the position slider supports arrows, Home and End. Space toggles playback while the slider has focus. The previous and next buttons move one action at a time and pause. Choose 0.5× to 2× speed. Short intervals are stretched for readability. Displayed offsets always use the original event timing.

Markers show the time before the fault. Closing the player or hiding the tab pauses playback. This player shows only fictional actions for the selected Checkout occurrence.

## Replay evidence links

Choose **Request**, **Warning** or **Error** in a Checkout replay, then open the linked evidence. Press Escape on the focused evidence to return to the player. The position is preserved.

Links require a unique matching request, a matching browser warning or supplied stack frames respectively. Missing or ambiguous warnings have no link. No recording is started.

## Replay policy preview

Under **Project setup → Replay**, enter allowed codes for each browser action. Blank actions are excluded. Use up to 128 distinct action and code pairs, a whole number of seconds up to 300 and at most 256 steps. Review the limits before generating local JSON. Changing inputs clears approval and output.

The policy carries no deployment or permissions. Bind it to a single approved trace in `interactionHistory` with separate consent and reviewer callbacks. The setup page never creates a history or grants access.

## Permission checked playback

For an approved local history, `const stop = history.play(0, render, 1)` starts at the first action, with speeds of 0.5, 1, 1.5 or 2. Supply a synchronous renderer that erases its view on `null`. Start with a blank view. Closed or hidden histories cannot start playback. Only steps present at start are played, with at least 100 ms per step and a one-second hold on the last one.

Starting another playback, hiding the tab, calling `stop()` or losing permission on a frame ends the current review. Call `stop()` immediately on a viewer access change. On consent withdrawal or logout, call `history.clear()` and discard all host copies. The SDK cannot observe a change to external permissions between frames.

## Log event explorer

In **App health → Operations → Coded logs**, switch from **Series** to **Events** to review the latest matching observations, five at a time. Search and level filters carry across views. For a unique issue match on the same release and trace, **Open** goes straight to that occurrence. Use **Trace details** to review other candidates. The event view includes individual report rows even when the aggregate series limit is reached.

## Log filters by deployment and issue

Use **Log runtime**, **Log release** and **Log issue link** in Operations. Filters narrow the current App health scope. **With issue** includes traces matching one or more occurrences in the same release. **No issue match** includes only traces without a matching occurrence. **No trace** isolates observations without a trace ID. Series counts and trace choices reflect these filters. **Clear log filters** restores all rows in scope.

## Saved log views

Choose **Save log view** to keep the current search, level, runtime, release, linkage and view mode in memory. The saved views list changes with the project, environment, release filter and selected period. Choosing a saved view returns to page one. **Remove saved view** keeps the current filters. Each scope holds up to eight views. Reloading the app clears them.

## Log volume timeline

The six bars above the results count individual matching observations from oldest to newest. Hover or focus a bar to see local times. Select it to narrow the results, including the events available in trace review. Select the same bar again or choose **Show full period** to restore all six intervals. Saved views remember the interval position within the chosen period. A zero means no matching events were supplied.

## Log count preview

Expand **Count preview** to enter a minimum number of events per interval and a required run length. With two consecutive intervals required, the second and later qualifying intervals in a continuous run are marked with a diamond. A lower count resets the run. **Next qualifying interval** cycles through marked intervals. Saved views include both settings.

The preview uses all six intervals even when results are focused on one. Missing observations can break a run. This sample cannot establish recovery or send notifications.

## Custom dashboard shortcuts

Use the shortcuts below the deployment filters to go directly to the issue queue, operations or release comparison. Choose **Customize** to pin other destinations or hide a shortcut. New choices are added at the end. **Reset shortcuts** restores the default three. Shortcuts stay in memory for the current dashboard session. Removing one leaves the panel and workspace search available.

## Dashboard summary layout

Under **Customize → Summary cards**, select the cards to show and change their position with the numbered selectors. Changes apply immediately. **Reset cards** restores all four. Hiding a card leaves workspace search and pinned shortcuts intact. Select **Error events** to open the issue queue.

## Named dashboard layouts

In **Customize**, give the current shortcuts and summary cards a name and choose **Save layout**. Switch layouts next to the shortcuts. Names ignore case and surrounding spaces. Select an existing name to update or remove its layout. Undo restores the previous list of saved layouts. The current display stays in place until you select another layout.

Up to eight layouts are kept in memory. Switching layouts leaves the deployment, time range and issue selection alone. Reloading clears the saved list.

## Operational summary cards

Under **Customize → Summary cards** add **Log errors**, **Slow calls** or **Mapped frames**. Log errors count error-level coded logs. Slow calls count database observations meeting the displayed duration threshold. When series limits apply, review the omissions under Operations.

Mapped coverage divides mapped frames by all supplied frames across the filtered releases, rounded down to a whole percent. Missing stacks are listed separately. **Unknown** means the card has no supplied observations for its denominator.

## Direct operational navigation

Open **Log errors** from a summary card, a pinned shortcut or workspace search to see error-level events in the current App health scope. **Restore log view** returns to the previous query and page. Saved views are unchanged. **Database timing** opens the database section inside Operations. Both destinations also work with their summary cards hidden.

## Slow database call explorer

In **Database timing**, choose **Review slow calls** on a series or switch to **Slow calls** to review all represented series. Both views show up to five results per page. Calls are ordered by duration, then by most recent observation. Select **Open call trace** to inspect the supplied trace. Rows without trace IDs still contribute to timing.

The index includes only series admitted to the current report and uses its displayed duration threshold. No database connection or query text is required.

## Database release comparison

With **All releases** selected, choose **Database timing → Compare releases**. Select a baseline, comparison release and operation. Selecting the same release in the other control swaps the pair. The newest version number is selected for comparison by default.

The changes show comparison minus baseline for p95 in milliseconds and slow share in percentage points (pp). Both sides use the same report threshold. Missing observations suppress the changes. Inspect each side's counts before drawing conclusions. Different workload mixes and observation counts can affect the result. **Slow calls** opens evidence for that specific series.

## Application monitoring coverage

Reviewed 1 January 2027 against this guide and the current observability package. This is a development checklist. Release acceptance is still open.

**Local** means an explicit call or offline batch runs without a managed service. **Sample** means the web preview uses synthetic records. **Open** means the end-to-end capability is missing. Each last-column check uses isolated synthetic inputs and remains pending. Keep production capture off until the data, authorization and retention rules for that workflow have been reviewed.

### Capture and operations

| ID and workflow | Minimum input and boundary | Current evidence and remaining work | Acceptance check |
| --- | --- | --- | --- |
| A01 · Project setup | Numeric project and service, runtime, environment, release, kinds and sampling. Require explicit consent. | Local [policy form](../apps/web/src/ProjectSetup.tsx). Lists fields, sampling rules and scope before approval. Edits invalidate approval and output. | Change the environment and confirm old consent and output are cleared. |
| A02 · Intake and revocation | Bind each authenticated sender to a source and policy. Reject extra fields before storage. | Local [decoder](../packages/observability/index.ts) and [per-call host grants](#authorize-the-local-inbox). Managed identity, transport limits and cancellation of admitted work remain open. | Submit valid, wrong-scope, oversized and revoked records. Count losses without retaining rejected content. |
| A03 · Queue and receipt | Bounded records with opaque receipt ID, separate sender and receiver storage. | [Node capture and delivery](#node-adapter-lifecycle) and [journal](../packages/observability/journal.mjs). Host integration, continuity and capacity checks remain. | Interrupt delivery and restart. Check duplicate handling, conflicting receipts, backoff and overflow counts. |
| A04 · Data lifecycle | Project-scoped access decisions, expiry, holds and deletion records. Keep key material outside data files. | Local expiry with a separate host grant. Integrate holds, export and restore across events and derived data. | Hold a record, expire its neighbors and restore into an isolated workspace. Reconcile issue counts. |
| A05 · Runtime overhead | Accepted, dropped and pending counts, duration, CPU and memory. Collect no request content. | Local counters and [paired budgets](#runtime-overhead-budgets). Host measurements and connected health reporting remain open. | Compare capture off, on and sink unavailable for every supported runtime. |

### Investigation

| ID and workflow | Minimum input and boundary | Current evidence and remaining work | Acceptance check |
| --- | --- | --- | --- |
| B01 · Error grouping | Fault category, operation, runtime and numeric frames. Exclude messages, source and locals. | Local [grouping](../packages/observability/index.ts) and [explicit local causes](#occurrence-causes-and-breadcrumbs). [Local frame mapping](#private-release-frame-mapping) accepts approved aliases. Managed artifact storage remains open. | Repeat a fault across builds. Verify group identity, unknown symbols and frame order. |
| B02 · Issue ownership | Group, version, approved actor alias, state and coded note. Check permission per action. | Local [issue history](../packages/observability/issues.mjs) and [sample cross-release review](#issue-review-across-releases). Local merges are supported. [Read-only comparisons](#issue-comparison-across-releases) span authorized releases. Shared decisions remain open. | Resolve then receive a later occurrence. Verify reopening, history and stale edit rejection. |
| B03 · Impact and releases | Deployment markers, release, time and outcome counts. User and session counts need separate permission. | Local diagnostics and [release health comparison](#release-health-comparison) with synthetic denominators. [Session share](#browser-release-adoption) uses local counts. Approved live aggregates remain open. | Compare two releases with different traffic and missing intervals. Do not imply a rate without a denominator. |
| B04 · Traces and slow calls | Random trace reference, numeric operation, category and elapsed time. Exclude query values and arguments. | Local [diagnostics](../packages/observability/diagnostics.ts) and [service timing](#service-relationships-and-latency) from explicit parents. See [slow database calls](#operational-signals). | Correlate a render, request, database call and fault. Keep unrelated traces separate. |
| B05 · Logs and metrics | Log level and code. Limit metric dimensions to an approved set. | Local [log counters, job gauges and database distributions](#operational-signals). Shared search and storage remain open. | Reject unknown dimensions and raw messages. Compare aggregate counts to supplied samples. |
| B06 · Profiling | Numeric stacks, sample weights, interval and mode. Require separate sampling approval. | [Bounded request sampling](#bounded-request-profiling), flame graph and linked call tree. [Continuous windows](#continuous-profile-windows) and [release comparison](#cpu-self-time-by-release) are local. Runtime samplers and measured overhead are open. | Compare self and inclusive time, recursion and unknown frames against a known stack. |
| B07 · Interaction context | Explicit consent, trace, numeric action and timing. Separate capture and review permission. | Local [action history](#review-a-short-action-history) and sample playback. Real session recording remains disabled. | Withdraw consent mid-session. Check deletion, expiry and denial of unauthorized review. |
| B08 · Frontend performance | Approved page code, paint, interaction and layout measurements. Exclude URLs, selectors and text. | Local [Web Vitals comparison](#web-vitals-by-release). [Explicit final readings](#consented-browser-readings) accept approved provider values. Automatic measurement remains disabled. | Use a slow synthetic route and verify missing readings stay unknown. |
| B09 · User feedback | Optional issue reference and coded feedback. Require consent and retention limits. | Local [feedback with removal and expiry](#coded-application-feedback). Shared storage and governance remain open. | Decline consent, then submit a coded report and exercise deletion. |

### Reliability and administration

| ID and workflow | Minimum input and boundary | Current evidence and remaining work | Acceptance check |
| --- | --- | --- | --- |
| C01 · Uptime and jobs | Approved operation, schedule, grace, duration, outcome and maintenance intervals. | Local [schedule editor](#uptime-and-job-schedule-controls) and [passive monitor evaluation](#evaluate-passive-schedules). Managed schedules and notification handoff remain open. | Simulate a missed check, planned maintenance, escalation and recovery. Distinguish unknown coverage. |
| C02 · Search and dashboards | Scoped aggregates and validated filter definitions. Recheck access before each query. | Local [saved filters](#saved-service-views-and-alert-previews). Shared dashboards, query storage and export controls are open. | Switch deployments and confirm old data, cached counts and shortcuts disappear. |
| C03 · Alerts and integrations | Bounded rule, approved destination alias and delivery result. No raw telemetry in notifications. | [Sustained thresholds](#service-alert-history) and [delivery rehearsal](#service-delivery-rehearsal). Phase 1 incident delivery is separate. Application delivery and integrations are open. | Deduplicate repeated failures, simulate a failed route and verify one recovery alert. |
| C04 · Administration | Membership, roles, scope, quotas and audit metadata. Restrict administrative changes to approved actors. | Optional [local issue roles](#application-issue-permissions). [Local membership](#local-project-membership) and [receiver limits](#receiver-capacity-limits). Shared administration remains open. Installation roles alone do not grant app data access. | Revoke one project, verify other scopes remain independent and review audit entries. |
| C05 · Instrumentation health | Last accepted and attempted times, loss counters and explicit project status. | [Node delivery accounting](#adapter-health-and-measurement-readiness) and [deployment coverage](#deployment-reporting-coverage). Connected health reporting remains open. | Stop an adapter during normal traffic. Show missing signals independently of reported errors. |

### Compatibility and review gates

- **Browser and React.** [Explicit request and render boundaries](#browser-and-react-capture) are available. Automatic browser performance capture and tested version ranges remain open.
- **Node.** The optional Linux Node 24 [lifecycle adapter](#node-adapter-lifecycle) requires a trusted host. A local receipt does not establish authenticated network delivery.
- **PHP.** The [PHP 8.3 policy adapter](#php-capture-policy) accepts a host sink. Verify overhead with capture off, enabled and the sink unavailable.
- **Go.** The [Go 1.27 adapter](#go-application-adapter) has a bounded memory queue and explicit coded calls. Confirm host integration and loss budgets separately.
- **Other runtimes.** Mobile, native, desktop, game and additional server adapters are outside the current implementation. Do not claim support through a shared event format alone.

Revisit this list at each release review. Record the build, platform, consent settings, negative cases and missing evidence in the [shared tracker](progress.md). Treat external source uploads, hosted processing, visual recording, generative analysis and outbound integrations as separate decisions. Offline operation must remain possible without those services.
