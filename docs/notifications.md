# Local incident notifications

Delivery is optional. For each workspace and location, configure email, a [private webhook](#private-webhook) or both. Each route has its own delivery record. An accepted notification leaves the incident open until someone acts on it. The sample dashboard uses local examples and sends no requests to these destinations.

## Prepare the worker

1. Stop all notification workers. Back up with the installed build. Check the [migration grants](integrations.md#prepare-an-installation), including ALTER on `notification_attempts`, `incident_steps` and `incidents`, then apply migrations through 043. Include the [retention upgrade](recovery.md#upgrade-to-policy-aware-retention). Include the [incident link grants](incidents.md#duplicate-incidents). On an existing 028 or 029 installation, check `SHOW CREATE TABLE notification_attempts` before upgrading. Migration 030 expects the recipient range check created by 028 to be named `notification_attempts_chk_1`. Investigate any schema drift before starting the migration. Migration 030 extends attempt history for webhook delivery and 031 adds the webhook queue. Deploy the matching worker, console, access and archive builds together. Older workers cannot interpret the new queue.
2. Update the [database grants below](#database-grants) and [archive roles](recovery.md#database-access). Use the normal private MySQL connection settings with each account's own password file.
3. Select the approved destinations. Set identical private configuration on every worker serving this scope. Check the workspace, location and current backlog. Untouched incidents already in the queue can use newly configured destinations when first claimed.
4. Start with isolated receivers and synthetic incidents. Keep the worker stopped if no destination is approved.

## Email

For email, configure the settings below. The worker sends a separate message to each approved recipient. Each message contains numeric workspace, location, incident and priority values. It omits raw evidence, asset details and links. The private relay must support implicit TLS 1.3 and authorize the worker host without SMTP credentials. Restrict senders, destinations and worker hosts at the relay. The worker does not use STARTTLS or plaintext fallback.

| Worker setting | Required value |
| --- | --- |
| WARDSTACK_SMTP_ADDR | Private or loopback IP and port for the implicit TLS listener |
| WARDSTACK_SMTP_CA | Path to the trusted PEM issuer bundle. The relay certificate must cover the IP address |
| WARDSTACK_SMTP_FROM | One plain ASCII sender address |
| WARDSTACK_SMTP_TO | One approved plain ASCII primary recipient address |

## Private webhook

The webhook is off by default. Configure one approved receiver in the private notification worker environment. For standalone webhook delivery, omit all SMTP settings, including email fallback and acknowledgement escalation. To use both routes, also configure [email](#email). The worker requires all four webhook settings together.

| Setting | Value |
| --- | --- |
| `WARDSTACK_WORKSPACE`, `WARDSTACK_LOCATION` | Decimal IDs matching the `-workspace` and `-location` flags. Set these in the worker environment even if Compose already passes both flags. |
| `WARDSTACK_WEBHOOK_ADDR` | Private or loopback IP and port, without a scheme or path. Use brackets for IPv6. |
| `WARDSTACK_WEBHOOK_CA` | PEM issuer bundle for the receiver. Its server certificate must cover the configured IP. |
| `WARDSTACK_WEBHOOK_CERT` | PEM client certificate chain for the worker. |
| `WARDSTACK_WEBHOOK_KEY` | Matching PEM private key in a regular, worker-owned file with mode 0600, outside the checkout. |

The worker posts directly to `/v1/wardstack/incidents` over HTTPS with mutual TLS 1.3. Configure the receiver to require and verify the client certificate, then authorize that identity for the workspace and location. If the receiver does not request the certificate, the worker ends the connection before sending the payload. The worker uses a ten-second timeout and bypasses proxy settings. It never follows redirects. Keep response headers below 16 KiB. The worker ignores response bodies.

### Receiver contract

The worker sends `Content-Type: application/json` and an `Idempotency-Key` containing 64 lowercase hexadecimal characters. The three IDs are decimal strings. Priority is a number captured at first claim. The payload excludes evidence, asset details, mailbox addresses and credentials.

```json
{"type":"incident.review_required","workspace":"1","location":"2","incident":"42","priority":1}
```

The key stays stable for the destination, workspace, location and incident, including after client certificate rotation. Record it with the accepted work and return success for duplicates without repeating the action. Keep that record through the retry and backup recovery window. If several Wardstack installations share one receiver, separate their records by authenticated installation identity.

| Receiver result | Worker action |
| --- | --- |
| HTTP 2xx | Mark **Receiver accepted**. Further processing belongs to the receiver. |
| HTTP 408, 425, 429 or 5xx, timeout, network or TLS failure | Retry using the regular delivery schedule and attempt limit. |
| Other responses, including redirects | Stop automatic retries and report rejection. |

### Route changes and retries

The first regular claim of an untouched active incident records the webhook route and priority. Adding a webhook later leaves previously claimed incidents unchanged. Email and webhook outcomes remain independent. The worker checks the original destination before each send. If a running worker can no longer match the approved destination, it marks that delivery failed with `route_changed` at the next claim. With no configured destination, the worker cannot start. Never redirect a pending delivery to a replacement receiver.

Before a manual retry, reconcile uncertain results with the receiver and restore the original approved settings. Use `bin/notify -workspace 1 -location 1 -retry 42 -recipient 10` for a failed webhook on incident 42. Requeuing resets its attempt count and preserves attempt history. The next send reuses the original key. A plain `-retry ID` affects only regular email recipients.

## Database grants

| Account | Required access |
| --- | --- |
| `wardstack_notify` | SELECT on the ID, workspace, location, state, priority and delivery columns of `incidents`. Limit UPDATE to `notify_state`, `notify_attempts`, `notify_error`, `notify_next_at` and `notify_updated_at`. |
| `wardstack_notify` | SELECT and INSERT on `notification_recipients`, `notification_escalations` and `notification_webhooks`. Limit UPDATE to `delivery_state`, `attempts`, `failure`, `next_at`, `updated_at` and `lease_version`. |
| `wardstack_notify` | SELECT and INSERT on `notification_attempts`. Limit UPDATE to `outcome`, `failure` and `finished_at`. |
| `wardstack_notify_reader` | Optional for [monitoring](#provision-the-monitoring-reader). Column-level SELECT on four tables. No queue writes or attempt history. |
| `wardstack_access` | Keep the [incident grants](incidents.md). Grant SELECT on `notification_attempts` and on `workspace_id`, `location_id`, `incident_id`, `recipient`, `delivery_state`, `attempts`, `failure`, `next_at` and `updated_at` in `notification_recipients`, `notification_escalations` and `notification_webhooks`. Grant SELECT on `webhook_only` in `notification_webhooks`. Keep `route_digest` outside the owner service grants. Grant SELECT on `due_at` and `stopped_at` and UPDATE on `stopped_at` in `notification_escalations`. These permissions are needed for incident decisions even when delivery is disabled. |

### Provision the monitoring reader

Only `notify -check` needs this account. Skip this section for delivery-only installations. On upgrade from 1.46a, pause scheduled checks before replacing the binary. Keep normal worker grants and configuration unchanged. No schema migration is needed.

1. After installing the notification tables, have the database administrator [create a MySQL 8.4 account](https://dev.mysql.com/doc/refman/8.4/en/create-user.html) named `wardstack_notify_reader` with a unique password, the specific supervisor host and `REQUIRE SSL`. Replace the example host in every statement below. Apply only these [column grants](https://dev.mysql.com/doc/refman/8.4/en/grant.html). Review effective access including inherited roles. The account can read the listed columns across locations. Scope flags limit each query, so restrict this account to a trusted supervisor.

```sql
GRANT SELECT (workspace_id, location_id, id, state, notify_state)
  ON wardstack.incidents TO 'wardstack_notify_reader'@'10.0.0.25';
GRANT SELECT (workspace_id, location_id, incident_id, recipient, delivery_state, updated_at)
  ON wardstack.notification_recipients TO 'wardstack_notify_reader'@'10.0.0.25';
GRANT SELECT (workspace_id, location_id, incident_id, stopped_at, delivery_state, updated_at)
  ON wardstack.notification_escalations TO 'wardstack_notify_reader'@'10.0.0.25';
GRANT SELECT (workspace_id, location_id, incident_id, webhook_only, delivery_state, updated_at)
  ON wardstack.notification_webhooks TO 'wardstack_notify_reader'@'10.0.0.25';
SHOW GRANTS FOR 'wardstack_notify_reader'@'10.0.0.25';
```

2. Install the updated binary. Create the [isolated supervisor environment](integrations.md#native-services) under `/etc/wardstack/notify-check`. Use the packaged `wardstack-notify-check` user or the dedicated Compose identity. Remove the old supervisor's access to worker files. Keep relay settings, webhook keys and the worker password outside the supervisor directory.
3. Set `WARDSTACK_DB_ADDR` and `WARDSTACK_DB_CA` for the private MySQL endpoint. Set `WARDSTACK_NOTIFY_READER_PASSWORD_FILE` to the absolute path of the reader's single-line password file. Use a regular file owned by the check identity with mode 0600. Pin `WARDSTACK_WORKSPACE` and `WARDSTACK_LOCATION` in this environment to match the approved command arguments. Match `WARDSTACK_DELIVERY_FAILURE_MINUTES` to the worker and owner console (1–10080 minutes, default 60 when unset).
4. Unset `WARDSTACK_DB_PASSWORD_FILE` for checks. Keep `WARDSTACK_NOTIFY_READER_PASSWORD_FILE` unset for delivery and retries. Setting both names, even with one empty, blocks both modes. Missing or rejected reader credentials produce `unavailable` with exit 4. There is no worker fallback.
5. Before resuming the schedule, compare a [check](#read-only-delivery-check) with the owner report for the same scope and threshold. If the upgrade fails, keep checks paused and repair the reader configuration. Leave worker credentials with the worker.

## Route to multiple recipients

These settings apply to email only. Webhook delivery uses a separate route.

Set `WARDSTACK_SMTP_ADDITIONAL` in the private notification worker environment to a comma-separated list of one to seven approved addresses. Set `WARDSTACK_WORKSPACE` and `WARDSTACK_LOCATION` in that same environment to the decimal IDs passed via `-workspace` and `-location`. Compose users must supply those IDs in the notify service environment file as well. Missing or mismatched scope IDs stop multi-recipient delivery. Empty entries, display names, duplicate addresses ignoring case and reuse of the primary or fallback address are rejected. Use identical settings on all workers for the scope.

At the first claim of an untouched incident the worker assigns the primary to recipient 1 and numbers additional addresses from 2 in list order. This includes queued incidents that predate the upgrade. Each has its own message, lease, attempt counter and retry time. A recipient cannot see other addresses in the message. Existing retries and manually requeued legacy incidents continue with only the primary route. Successful recipients stay accepted.

With multiple recipients or a configured acknowledgement deadline the worker stores an incident-specific digest of each route. It matches additional addresses even if the list is reordered. Keep the original number-to-address mapping in the private deployment record. Changes to the primary address or its fallback policy invalidate that primary route. Removing an address or changing its spelling stops its pending delivery with `route_changed`. Restore the original approved settings before requeuing. Adding an address never adds it to an already claimed incident. Single-recipient jobs without a deadline retain the original behavior and follow the current primary and fallback settings on retry.

## Optional delivery policy

Configure identical settings on all workers for the same location. Defaults preserve the original route and allow claims at all hours. Quiet hours also apply to the webhook. Email fallback and escalation require an SMTP route.

| Optional setting | Effect |
| --- | --- |
| WARDSTACK_QUIET_UTC | A daily UTC range such as `22:00-06:00`. The start is included and the end excluded. Medium priority items wait without consuming an attempt. High priority items remain eligible. |
| WARDSTACK_SMTP_ESCALATE_TO | One distinct, approved fallback mailbox or list. Allow the address at the private relay first. |
| WARDSTACK_ESCALATE_ATTEMPT | Set together with the fallback address. Use 2 through 5. From this attempt onward retries use only the fallback. |

The retry fallback applies only to recipient 1 and follows the existing retry schedule. It never resends an accepted case, overrides permanent rejection or detects an unread email. A lost relay acknowledgement can cause delivery to both recipients. Reconcile both mailboxes before manual retry. A manual retry of recipient 1 starts at the primary address. Each additional recipient retries its own address.

## Escalate an unacknowledged incident

By default there is no acknowledgement deadline. To enable one with email, set both `WARDSTACK_UNACK_TO` and `WARDSTACK_UNACK_MINUTES` in the worker environment. Use a separate relay-approved address distinct from all recipients and the retry fallback, and a whole number of minutes from 1 through 1440. The worker requires `WARDSTACK_WORKSPACE` and `WARDSTACK_LOCATION` matching its flags even for a single primary recipient with escalation enabled.

The first normal claim of an untouched open incident schedules one deadline using the database UTC clock. Previously claimed incidents receive no retroactive deadline. The timer runs independently of relay acceptance and normal retries. Changing the delay affects future schedules only. If the original mailbox is removed or changed, the worker records a route change at claim time and withholds delivery.

Choose **Start review** in the delivery list or incident detail to acknowledge the incident and begin investigation. Closing a case also stops pending escalation. The decision and stop time commit together. A message already claimed may still finish. Reopening keeps prior outcomes and never restarts a stopped timer. Reading an email, opening an incident, linking duplicates or changing its assigned operator leaves acknowledgement unchanged. [Blocked reviews](incidents.md#blocked-review) remain acknowledged and visible in active delivery. Normal email and webhook attempts, retries and failure reminders continue. Resuming review keeps the original delivery history and stopped deadline.

At or after the deadline the worker can claim a separate escalation message while the incident remains open. Quiet hours, priority, the one-minute lease and bounded retries apply. There is no second fallback. After checking the relay logs, use `-retry ID -recipient 9` to requeue a failed escalation for an open, unstopped incident. A plain `-retry ID` affects only regular email recipients.

## Run and inspect

`bin/notify -workspace 1 -location 1` attempts up to ten due deliveries and exits. It can send real email and webhook requests. A nonzero exit may include partial success. Add `-watch` to wait 15 seconds between batches. Use a supervised worker and review its local logs. A queued status alone does not show that the worker is running.

Open [Notification delivery](#owner-home-alert) in the owner console and select **Refresh**. The authenticated `GET /v1/notifications` endpoint returns up to 50 active incidents per page in the configured scope, failures first. The `more` flag indicates additional rows. Select an incident number to review its evidence and decisions, then return to a fresh read of the same page. The console displays local times. The API uses UTC.

Look for **Private webhook** to check receiver status. The API includes the `webhook` outcome for incidents with a webhook route. For webhook-only incidents, `webhook_only` is true and the top-level status represents that route. With both channels, the top-level outcome describes email. The response omits addresses, route digests and receiver responses.

For multiple email recipients, expand the accepted count to see the latest outcome, attempt count and timing for each numbered recipient. Failures expand automatically. One failure keeps the incident visible as failed while other recipients can continue. The API returns these outcomes in `recipients` only for multi-recipient incidents. The email outcome is the first in order of failed, retrying, sending, pending and accepted.

Expand **Delivery history** on a delivery row or a retained incident, including a closed one. Filter by recipient to see each attempt’s route, start and end time, outcome and failure reason. Primary and fallback attempts share recipient 1. When multiple destinations have recorded attempts, select **Private webhook** to see the receiver history. The timeline preserves attempts across manual retries. It starts with the upgraded worker. Older summaries cannot reconstruct individual attempts.

The owner-only `GET /v1/notifications/history?incident=42` endpoint lists 20 attempts per page in descending record order. Supply `recipient` from 1 to 8 for regular email, 9 for escalation or 10 for the webhook. Pass the returned `next` value as `before` to continue. No addresses or relay responses appear in the timeline. An entry records the worker claim, which can precede network activity. An expired lease without a recorded result displays **Outcome unknown**. Reconcile with the relay or receiver before a manual retry.

| State | Operator action |
| --- | --- |
| Queued | Check that the worker is configured and running for this scope. |
| Sending | Allow the attempt to finish. An interrupted worker leaves a one-minute lease before another attempt becomes eligible. |
| Retry scheduled | Check connectivity, the trusted issuer, the IP certificate and destination availability. The next attempt becomes eligible after 1, 5, 15 or 60 minutes, in that order. |
| Delivery failed | Inspect relay or receiver logs for rejection, exhausted retries or an interrupted final attempt. Check for prior acceptance before requeuing. |
| Relay accepted | The relay acknowledged the message. Downstream delivery and reading are outside Wardstack's visibility. |
| Receiver accepted | The webhook receiver returned success. Verify downstream processing there if needed. |

### Read-only delivery check

First [provision the monitoring reader](#provision-the-monitoring-reader). Run the following under its dedicated identity and environment. Keep **`-check`** in the command. Omitting it in a worker environment can send real notifications.

```sh
bin/notify -check -workspace 1 -location 1
```

Supply each scope ID once as a positive decimal integer without leading zeros. If set, `WARDSTACK_WORKSPACE` and `WARDSTACK_LOCATION` must each match the corresponding ID. All modes reject repeated scope flags. The check rejects `-check=false`, extra arguments and any use of `-watch`, `-retry` or `-recipient`.

The check uses `wardstack_notify_reader` inside a read-only transaction with a five-second context deadline covering connection and query. It skips relay and webhook configuration, claims no work and sends or requeues nothing. For containers, use the [monitoring profile](integrations.md#compose-services).

Read one JSON line from standard output and check the exit code. A successful read includes `workspace` and `location` as strings, the UTC database time in `observed_at`, `threshold_minutes` and four distinct incident counts. The [reminder fields](#local-failure-reminders) define the counts. One incident can contribute to multiple categories, so use `unresolved_incidents` for the total.

| Exit | `status` | Interpretation |
| --- | --- | --- |
| 0 | `clear` | No active incident in this scope has a failed route. |
| 1 | `recent` | All failures have known ages below the threshold. |
| 2 | `persistent` | At least one failure reached the threshold, even if another age is unknown. |
| 3 | `incomplete` | At least one age is unknown and no persistent failure is confirmed. |
| 4 | `unavailable` | No usable reading. Handle this separately from a clear result. |

An unavailable reading contains only `status` and `reason`. Possible reasons are `invalid_options`, `invalid_scope`, `invalid_threshold`, `read_failed`, `timeout` and `canceled`. Treat missing or malformed output, mismatched scope or status, and stale timestamps as unavailable. Help prints usage without a reading. No incident IDs, addresses, route digests or receiver replies appear in the JSON.

A clear result can also occur for an unused scope or a queue with only pending deliveries and scheduled retries. Monitor worker liveness separately.

### Independent failure alerts

The optional `delivery-alert` command sends one alert when a scope enters `persistent` and one recovery when it returns to `clear`. The first clear reading is silent. A change in incident count alone does not begin another episode. This covers failed routes in the selected scope. Monitor worker liveness, supervisor outages and failed checks separately.

**Disabled by default.** No scheduler is installed. Run the [read-only check](#read-only-delivery-check) as the reader first. A trusted supervisor captures its standard output and actual process exit code together, including nonzero codes. Pass the original JSON on standard input to the [separate sender identity](integrations.md#native-services) and close the pipe promptly. Under the sender identity the invocation is `bin/delivery-alert -send -check-exit "$check_exit"`. See the [Compose example](integrations.md#compose-services) for the complete handoff. Never interpolate JSON into a shell command or accept readings from an unauthenticated caller.

Use an independent private receiver with its own client identity. Keep its configuration, state and credentials inaccessible to the worker and reader. The sender rejects settings beginning with `WARDSTACK_DB_`, `WARDSTACK_NOTIFY_READER_`, `WARDSTACK_WEBHOOK_` or `WARDSTACK_SMTP_`.

| Sender variable | Value |
| --- | --- |
| `WARDSTACK_WORKSPACE`, `WARDSTACK_LOCATION` | Required positive decimal IDs matching the check. |
| `WARDSTACK_DELIVERY_FAILURE_MINUTES` | Same threshold as the reader. Defaults to 60 when absent. |
| `WARDSTACK_ALERT_ADDR` | Private or loopback IP and port for the independent receiver. |
| `WARDSTACK_ALERT_CA`, `WARDSTACK_ALERT_CERT`, `WARDSTACK_ALERT_KEY` | Trusted issuer, client certificate chain and matching private key. Use absolute paths and a private regular key file with mode 0600. The server certificate must cover its IP. |
| `WARDSTACK_ALERT_STATE` | Dedicated absolute path to a persistent local directory owned by the sender with mode 0700. Use one directory per scope, threshold and endpoint. |

Forward the unmodified check output, at most 4 KiB. The sender verifies the JSON shape, count consistency, scope, threshold, status and exit code. Keep clocks aligned. The UTC database time must be newer than the last processed observation, at most two minutes old and at most five seconds ahead. A valid recent or incomplete observation advances the last processed time without authorizing any send. Unavailable readings have no observation time and leave state unchanged.

| Sender exit | Supervisor action |
| --- | --- |
| 0 | No action needed or receiver accepted the transition. Keep checking. |
| 1 | Read the local error. Check state access, allow a pending retry or reconcile a stopped delivery. |
| 2 | Correct malformed input, configuration or usage. Capture stdout separately from diagnostics. |
| 3 | Check unknown failure ages. The existing episode stays open if active. |
| 4 | Investigate an unavailable check or interrupted run. Never infer recovery. |
| 5 | Discard stale, repeated or future readings. Inspect clocks and scheduling. |

#### Receiver and retry behavior

The sender posts JSON to `/v1/wardstack/delivery-alerts` with the [private webhook transport](#private-webhook) and a ten-second timeout. Require mutual TLS and authorize the client for its scope. The payload is the original transition reading with `status` of `persistent` or `clear`, workspace, location, threshold, observation time and the four incident counts. It contains no incident IDs or route details.

Store each `Idempotency-Key` with its authenticated installation and return 2xx for accepted duplicates. Apply only newer observations for each scope. A clear transition can supersede an unacknowledged opening, so accept a clear reading even if no opening arrived. A subsequent persistent reading starts a new episode. The sender cannot guarantee exactly-once delivery if a receiver ignores keys.

The sender records the transition and attempt before sending. A transient [receiver result](#receiver-contract) allows up to two retries, after one minute and then five minutes. Each requires a new, timely reading confirming the same state. Retries preserve the original body, observation time and key. No background retry runs. A permanent rejection or the third failed attempt stops retries for that transition. A new opposite transition supersedes the pending one.

#### Inspect local alert status

Run `bin/delivery-alert -status` under the sender identity or use the [isolated Compose profile](integrations.md#inspect-alert-state-in-compose). Supply the sender's `WARDSTACK_ALERT_STATE`, `WARDSTACK_ALERT_ADDR`, `WARDSTACK_WORKSPACE`, `WARDSTACK_LOCATION` and matching `WARDSTACK_DELIVERY_FAILURE_MINUTES` (60 when absent). The address is used only to verify the saved destination. The command needs no certificates, keys, check output or database credentials.

Use `-status` alone. The command opens the existing [bbolt state read-only](https://github.com/etcd-io/bbolt/blob/v1.5.1/db.go) with a one-second lock timeout. It never schedules a retry, contacts the receiver, creates state or advances the last processed time.

| Exit | JSON `status` | Operator action |
| --- | --- | --- |
| 0 | `current` | Inspect the episode and any pending transition. The last observation is at most two minutes old. |
| 1 | `invalid` | Check permissions, file integrity, scope, threshold, endpoint and clock. An observation over five seconds ahead is invalid. |
| 2 | `invalid_config` or `invalid_options` | Check settings and remove extra arguments, including `-send` and `-check-exit`. |
| 3 | `missing` | Confirm the state path and whether the sender has processed its first observation. |
| 4 | `busy` | Retry inspection after the sender releases its lock. |
| 5 | `stale` | Use the snapshot as history only. Check the schedule and obtain a fresh delivery check. |

Read one JSON line from stdout. Only `current` and `stale` include an `episode`. Treat missing output, malformed JSON and command startup errors as unavailable. A current snapshot can include an active failure or exhausted retries. It describes local processing and cannot confirm receipt.

```json
{"status":"current","episode":{"workspace":"1","location":"2","threshold_minutes":60,"last_observed_at":"2027-01-01T12:00:00Z","active":true,"pending":{"transition":"persistent","observed_at":"2027-01-01T12:00:00Z","state":"waiting","attempts_remaining":2,"retry_at":"2027-01-01T12:01:00Z"}}}
```

- `active` stays true from the first persistent failure until confirmed clear. Recent and incomplete checks can advance `last_observed_at` without changing this flag. Unavailable checks leave it unchanged.
- An absent `pending` means no transition is outstanding locally. Otherwise `persistent` indicates the opening and `clear` indicates recovery. The transition's `observed_at` belongs to the original payload.
- `waiting` and `due` compare the local clock with `retry_at` in UTC. A retry still requires a fresh confirming reading. `exhausted` has zero attempts remaining and omits `retry_at`. A permanent rejection also ends retries. Reconcile before taking any further action.

#### Operational recovery

Keep `delivery-alert.bolt` on a private persistent volume. The sender locks it across the request. Allow one invocation per scope at a time. After a crash, [inspect local status](#inspect-local-alert-status) and supply a fresh reading. The reserved attempt counts even when the acknowledgement is lost. On exhaustion, compare the owner report and receiver records, then notify the operator through an approved fallback. Continue checking for recovery.

Pause the schedule before changing the destination, scope or threshold. Reconcile any open alert first. Preserve the old directory and start a separate directory for the new configuration. A fresh directory loses duplicate suppression and the previous recovery context. Never delete the state file to force a retry. Certificate rotation at the same endpoint preserves the binding. Disable the sender by removing the scheduled handoff. The reader can continue independently.

### Local failure reminders

The worker checks for unresolved delivery failures after its first batch, including after a restart, and every 15 minutes in watch mode. Each worker writes at most one local reminder per check. It stays silent when no active incident has a failed destination. A failed read produces an inspection error. A reminder needs no working mail relay or webhook.

The incident number at the start of the line identifies the affected incident with the most recent incident delivery update. That timestamp can change when a sibling route changes. Use `oldest_persistent_incident` to review the longest confirmed failure in [Notification delivery](#delivery-lookup-by-incident-id).

| Log field | Meaning |
| --- | --- |
| `unresolved_incidents` | Distinct active incidents with a failed destination in this worker's workspace and location. |
| `persistent_incidents` | Incidents with a route that reached or exceeded the configured threshold. |
| `recent_incidents` | Incidents with a known failure age below the threshold. |
| `unknown_age_incidents` | Incidents with at least one failure whose start time cannot be established. |
| `threshold_minutes` | The worker's configured threshold in whole minutes. |
| `oldest_persistent_incident` | Incident ID chosen by the same [oldest route ordering](#persistent-failures-across-pages) as the owner report, or `none`. |

An incident with one recent failure and one persistent failure contributes once to the overall count and once to each applicable category. Do not add category counts together. A recent or unknown failure still triggers a reminder. Scheduled retries, stopped escalations and recovered destinations do not qualify. The reminder omits addresses, destination URLs, route digests and receiver responses.

For 1.45b, deploy matching access and notify binaries and restart watch workers with the same [threshold](#persistent-delivery-failures) as access. The existing [worker grants](#database-grants) cover the incident and route reads. No migration or web update is required. The reminder uses a single scoped query with a three-second deadline. It sends nothing externally and leaves retry policy, quiet periods and escalation schedules unchanged.

### Requeue failed deliveries

A permanent SMTP rejection stops that recipient’s retries. A transient failure allows up to five attempts per recipient. Check for earlier acceptance before retrying. For example, `bin/notify -workspace 1 -location 1 -retry 42 -recipient 2` resets only failed recipient 2. Omit `-recipient` to requeue all failed regular email recipients of that active incident. The command resets their attempt counters without sending. A running worker may claim them immediately. The delivery report supports incident acknowledgement. Requeuing is a worker command.

Ordinary delivery claims cover open, investigating and blocked incidents. Escalations require an open incident with an unstopped deadline. Closing an incident stops further claims. An in-flight delivery may finish. Reopening retains the previous delivery state. New evidence on an accepted incident does not send another notification.

### Owner home alert

On **Manage access**, the **Notification delivery** button shows the number of active incidents with a [persistent failure](#persistent-delivery-failures), the threshold and the local time of the check. An incident with missing timing on another route can also appear in the unknown count. The counts can overlap. Zero confirmed persistent failures still allows recent failures or routes with unknown timing.

Select the button to open **With failures** when either count is positive. That filter includes recent failures too. Use **Oldest** in the [report summary](#persistent-failures-across-pages) for the longest confirmed failure. The report reads current outcomes, so recovery can clear a match between screens. **Back to access** returns keyboard focus to the delivery button and reloads the counts.

The home screen checks once per visit when visible. Use **Refresh delivery summary** to check again. A missing or interrupted reading shows as unavailable. After a rate limit, wait one minute before retrying. The full report remains available through the same button even while the summary is loading or unavailable. This view sends no alerts and changes no delivery state.

The owner-only request `GET /v1/notifications?summary=persistence` returns only `observed_at`, `threshold_minutes`, `incidents` and `unknown_incidents`. It uses the session's workspace and location and omits route details, incident IDs, the oldest match and pagination. Send this parameter alone. Deploy access before web. An older service can reject the summary query while still supporting the report. No migration, grant or worker change is required.

### Review delivery failures

In **Notification delivery**, select **With failures** to find affected incidents across all pages and active states. Choose **All incidents** to clear the filter. Changing the filter requests page one. The selection survives page changes, **Refresh**, direct lookup and returning from incident review.

**This page** counts each incident once. **Failed routes** counts failed destinations on that page. For example, one incident with two failed recipients and a failed webhook adds one incident and three failed routes. Open the incident to see all its routes, including successful ones.

| Count | Included |
| --- | --- |
| Email recipients | Each failed recipient. A single email outcome counts once. The summary for multiple recipients adds no extra failure. |
| Webhooks | One failed webhook per incident, including webhook-only incidents. |
| Escalations | A failed escalation for an open incident. Stopped escalations and future deadlines are excluded. |

**Partial failure** means that at least one delivery failed while another was accepted, queued, sending or waiting to retry. Expand the recipient list or **Delivery history** to inspect attempts. A scheduled retry alone does not count as a failure. The counts describe current outcomes and can change when a retry succeeds or review stops an escalation.

The [owner incident list](incidents.md#delivery-failures-in-the-incident-list) uses the same failure rule as the delivery report. A failed primary status counts when the incident has neither an email recipient record nor a webhook-only route. Otherwise the individual routes determine the result. A failed escalation counts only while the incident is open and the escalation is still active. Earlier failed attempts remain in history after a destination recovers.

The incident list preserves priority order. The delivery report puts affected incidents first. Compare fresh reads when reconciling the two views. Deploy the matching access service and web bundle for 1.42b. An older service omits the indicator. Existing notification grants suffice. No migration or worker change is required.

To narrow failures to one incident state, source, type or priority, use [Incident review → With failures](incidents.md#filter-by-delivery-failure). Both views apply the same current route rule before pagination.

### Persistent delivery failures

In **Notification delivery** or **Current delivery**, check the age beside each failed destination. **Persistent failure** appears when the route reaches the configured threshold. Select **Delivery failed** to inspect that route's history. Use **Refresh** for a new reading. The age is a snapshot and does not advance while the page sits open.

Set `WARDSTACK_DELIVERY_FAILURE_MINUTES` consistently on the access service and every notification worker for the location. Restart the services to apply changes. The default is 60 minutes when unset. Use a decimal integer from 1 through 10080 (seven days) without signs, leading zeroes or spaces. Empty and invalid settings prevent access startup and stop normal or watch runs before the first batch. Manual `-retry` exits after requeueing and does not read this setting. The threshold classifies failures in owner views and [local reminders](#local-failure-reminders). It does not delay reminders or change delivery attempts.

The worker writes each route's `updated_at` when it enters the failed state. The report measures whole minutes against the database UTC clock in the same read. A successful sibling can change the incident timestamp without changing this age. **Failure age unknown** means the route timestamp is missing, unusable, in the future or available only as an incident summary. Attempt history alone cannot establish the start of the current failure.

Requeuing clears the current age. A later terminal failure starts a new interval. Scheduled retries and recovered routes have no failure age. A failed escalation qualifies only while the incident is open and its timer has not stopped. Closing hides the incident. Reopening can reveal a retained email or webhook failure whose age includes the closed interval. A stopped escalation stays stopped.

The owner report and direct lookup include `failure_age` for a failed route with known timing. It contains `minutes`, `threshold_minutes` and `persistent`. Equality qualifies. Read individual recipients for multi-recipient email. The combined email status has no age. A webhook-only incident mirrors the webhook at the top level and counts once. An absent age on a failure means unknown, even for older access services.

Deploy access before web. No migration, additional database grants or worker changes are required. The [local examples](preview.md#review-delivery-failures) use a fixed observation time.

### Persistent failures across pages

In **Notification delivery**, **All pages** shows how many active incidents have at least one persistent failure anywhere in this workspace and location. **This page** still counts the displayed results. Switching between **All incidents** and **With failures** leaves the scope of the summary unchanged. The notice appears when at least one incident has a persistent failure or an unknown failure age.

The summary counts an incident once per category. Two failed recipients past the threshold count as one affected incident. If another destination on that incident has unknown timing, it also counts in the unknown group. These counts can overlap. An unknown age never qualifies a route for the oldest shortcut.

Select **Oldest** to inspect all current routes for the incident with the earliest known persistent failure. Equal timestamps use the lowest incident ID and then the lowest recipient number. The lookup checks the selected destination and failure timestamp again. If the route recovered, was requeued or failed again, review the new outcomes. An incident that closed may no longer appear. **Back to report** reloads the previous page with its filter and returns focus to the shortcut or, if unavailable, to the search field.

Report pages include `persistence` with `observed_at`, `threshold_minutes`, `incidents` and `unknown_incidents`. When a persistent route exists, `oldest` includes the decimal string `incident`, numeric `recipient` (1–8 for email, 9 for escalation, 10 for webhook), `updated_at` and elapsed whole `minutes`. Direct ID lookup omits the summary. The owner service reads one aggregate and one page in a read-only transaction. Both use the same snapshot and database observation time. Refresh to see changes.

Deploy access before web. An older service omits the notice. No new grants, migrations, worker settings or outbound alerts are involved.

### Delivery report pagination

Use **Next** and **Previous** to browse up to 50 matching incidents per page. Longer lists repeat the controls at the bottom. **Refresh** returns to page one and keeps your filter. If no active incident has a failed route, select **All incidents** to see other outcomes.

Each page is a fresh read. Retries, acknowledgements and incident closures can move records between pages. If a page becomes empty, use **Previous** or **Refresh**. Refresh before reconciling changes across pages.

Use `GET /v1/notifications` for all active incidents or `GET /v1/notifications?delivery=failed` for incidents with a current failure. Filtered responses include `failures_only: true` even if `items` is empty. The service checks for a 51st matching incident to set `more` and issue `next`. A route's status never removes its siblings from a matching incident.

Continue with `GET /v1/notifications?cursor=<next>` alone. The cursor carries the filter and sort position for the current owner session, workspace and location. Supply only one of `delivery`, `cursor`, [`summary`](#owner-home-alert) or [`incident`](#delivery-lookup-by-incident-id). Repeated, empty, combined or invalid parameters return HTTP 400. Restart an unavailable page from page one. Sign in again if the session has expired.

The service orders incidents by failure, delivery state, most recent update and descending incident ID. Missing update times come last within a state. All recipients for an incident stay together. The [attempt history](#delivery-history-by-route) has separate page controls.

For 1.43b deploy access before web. An older service rejects the filter. Choose **All incidents** during rollout. A filtered page without confirmation of the filter is treated as a failed read. The [dashboard examples](preview.md#review-delivery-failures) use local data. No new grants, migrations or worker changes are required.

### Delivery lookup by incident ID

In **Notification delivery**, enter an active incident number such as `2047` or `INC-2047` and press Enter or select **Find**. The result shows all configured routes for that incident, including accepted routes when **With failures** was selected. Expand **Delivery history** to inspect individual attempts.

**Refresh** repeats the current lookup. Select the incident number to review evidence and decisions. **Back to delivery** checks the incident again. If it closed during review, the active report returns no match. **Clear** reloads the page you left with its previous filter. Delivery changes can affect which incidents appear there.

The owner endpoint accepts `GET /v1/notifications?incident=2047`. Supply one positive decimal ID without a prefix or leading zeroes. Invalid IDs, repeated parameters and combinations with a cursor return HTTP 400. The response contains zero or one incident, `more: false` and no cursor. Closed, unknown and out-of-scope incidents all return the same empty list.

Deploy the matching access service and web bundle. No new grants, migrations or notification worker changes are needed.

### Current delivery in incident details

The [owner incident view](incidents.md#delivery-status-in-incident-details) reads the same active delivery report by incident ID. It checks the ID, incident version and review state before showing outcomes. A missing result or changed version offers **Reload incident**. An unavailable report can be retried with **Refresh**. Neither action sends a notification.

Worker updates can change delivery status between reads. **Refresh** reads the current outcomes again and leaves the retained history panel in place. Reopen history to fetch newer attempts. Select **Delivery failed** on an email recipient, private webhook or active escalation to inspect only that route. Acceptance confirms handoff to the configured destination.

Deploy the updated web bundle with the access service from 1.41b or later. Closed incidents use history only. The operator view and sample dashboard do not receive owner delivery data. No new database grants, migrations or worker changes are required.

### Delivery history by route

In **Notification delivery**, select **With failures**. Choose **Delivery failed** beside an individual email recipient, the private webhook or an active escalation. The history opens on that incident with the selected route already applied. For a single email route, use the failed status beside the incident number. A **Partial failure** label summarizes the incident. Use the failed status on the individual route below it.

Choose **All recipients** to compare routes. Selecting a different route starts at the newest attempt. Primary and fallback email share recipient 1. Closing the history returns focus to the failed status that opened it. Selecting **Delivery history** directly still opens all recipients.

The existing owner endpoint reads up to 20 attempts at a time. The list filter stays in place. Refreshing the delivery report closes the history and cancels pending reads. A route can have no retained attempts, including when its current outcome predates the history feature. A missing record cannot establish successful delivery.

Deploy the updated web bundle against the existing delivery history API. No worker, database, permission or retry policy changes are required. These controls read history only. The [local preview](preview.md#review-delivery-failures) uses fixed sample attempts.

### Delivery attempt evidence

Expand a finished attempt in **Delivery history** to inspect its event in the same row. This works in the owner delivery report and in incident details. The selected route and page stay in place. **Copy event ID** gives you the reference for the [event timeline](integrations.md#event-timeline). Times in the list are local. The event displays UTC.

| History state | Available evidence |
| --- | --- |
| Finished attempt | The stored result, route, incident, attempt number and finish time. Acceptance confirms handoff only. |
| Interrupted with a finish time | The worker recorded an interruption. The delivery outcome remains unknown. Check the destination logs before retrying. |
| Sending or expired lease without a finish time | No finished event exists yet. Refresh the report after the worker updates the record. |
| Missing or expired record | The older service may lack a reference or retention may have removed the attempt. Refresh history to check what remains. |

For each stored finish, the owner history endpoint returns an optional `event_id` for `notification.finished`. The reference uses the immutable attempt row ID because a manual retry can restart numbering. Expanding a row reads the event and its related records together through the scoped owner endpoint. The view checks the reference, incident, route, attempt number, outcome and timestamp before displaying evidence. **Retry lookup** repeats the read only. Changing pages or routes cancels outstanding reads.

Deploy matching access and web builds. No new schema, permission, worker configuration or retention policy is required. Rolling back the view leaves the original attempt history intact. The [preview](preview.md#review-delivery-failures) uses local sample events.

### Related incident evidence

Expand a finished attempt to see **Incident evidence** below the event record. Each match explains why it belongs to the incident. Expand a match for the original event ID and UTC timestamps. Press Escape inside an expanded match to return to its summary. Press Escape again to close the attempt.

| Link | Confidence | What connects the records |
| --- | --- | --- |
| Reporting gap | High | The source and opening time match the incident. |
| Queue backlog | Medium | A fresh heartbeat from the same source reported at least 60 queued items in the incident window. |
| Access or enrollment denial | Medium | The denial falls within the retained incident interval in the five-minute grouping window. |
| Other delivery attempt | High | A separate finished attempt refers to the same incident ID. |

Confidence describes the relationship. It cannot establish why a delivery failed. **Other delivery attempts** includes every route, even when history is filtered. The lookup can include events recorded after the selected attempt. A notice appears if more than four records match a rule. Use history to page through additional attempts.

An incident can outlive its supporting events. An empty match list means the lookup found no matching retained records. If the service omits relationships or the incident references disagree, the view reports that related evidence is unavailable. The web update uses the existing owner lookup with `related=1` and leaves delivery and retry behavior unchanged.

## Recovery limits

The queue stores email and webhook outcomes, attempt history and escalation deadlines. Incident expiry removes these rows. Worker restarts reuse that state. The email message ID stays stable for the incident, recipient number and sender domain. Recipient 1 retains the original ID. Delivery can repeat if a destination accepted a message before a connection loss, database write failure or restore from an earlier backup. Check the relay or receiver log before retrying uncertain outcomes. Keep the worker stopped during [restoration](recovery.md#back-up-and-recover) and reconcile each restored recipient against the private routing record, relay logs and receiver idempotency records before reconnecting it.

Use the [restore summary and incident pages](recovery.md#delivery-review-after-restore) to locate work by workspace, location, incident and recipient. A zero count cannot establish what happened after the backup. Record each decision in the private drill record.

| Evidence | Independent check before resuming |
| --- | --- |
| Pending, retrying or incident-only | Compare the saved routing configuration with the intended recipients. Look for acceptance since the snapshot, including attempts absent from older backups. |
| Sending, interrupted, unavailable or unexplained failure | Treat the outcome as uncertain. Check the relay or receiver over the recorded time window and through the outage. Check both the original and fallback mailbox for recipient 1. |
| Rejected or route changed | Confirm the approved route and resolve the rejection or configuration difference. Inspect earlier attempts for possible acceptance before considering a retry. |
| Webhook | Compare the receiver record and retained idempotency key history, including timeouts after remote acceptance. |
| Overdue escalation | Check later acknowledgement, closure and escalation delivery with the owner and relay. A passed deadline alone cannot authorize another send. |
| Accepted or inactive | Preserve prior acceptance and stopped timers. Review any older uncertain attempts and downstream processing separately. |

If acceptance remains unclear, keep the worker stopped and refer the decision to the recovery operator. A restart can claim restored work immediately.

For lab acceptance, use synthetic cases and a controlled sink. Exercise a temporary refusal followed by acceptance, a permanent rejection, two workers competing for the same case, shutdown during delivery, a closed case and a separate scope. Confirm only the expected messages arrive. Check mixed outcomes, targeted retry, list changes, scope mismatch, closed incidents, concurrent leases and restoration. Check acknowledgement before and after the deadline, concurrent owner decisions, escalation during relay outage, history pagination and retention after closure.

With a private test receiver, verify webhook-only and combined delivery, incorrect scope, certificate checks, response handling, unchanged keys and priorities across retries, timeout after acceptance, route changes, history filtering and recovery from an earlier backup.
