# Local incident notifications

Delivery is optional. The sample dashboard uses a timer and never sends mail. The operator worker connects to a configured private SMTP relay and sends a separate message to each approved recipient of an active incident. By default there is one recipient. The message contains numeric workspace, location, incident and priority values. It omits raw evidence, asset details and links.

## Prepare the worker

1. Stop all notification workers. Follow the [installation guide](integrations.md#prepare-an-installation). Back up with the matching build, then apply migrations through 029. Migration 027 adds recipient state, 028 adds attempt history and 029 adds acknowledgement deadlines. Deploy the matching worker, console, access and archive builds together. Older workers cannot interpret the new queue. Review active cases before resuming mail.
2. Update the [database grants below](#database-grants) and [archive roles](recovery.md#database-access). Use the normal private MySQL connection settings with each account's own password file.
3. Configure one approved local relay route per workspace and location. The relay must accept implicit TLS 1.3 and authorize the worker host without SMTP credentials. Restrict permitted senders, destinations and worker hosts at the relay. The worker does not use STARTTLS, plaintext fallback or SMTP authentication.
4. Start with an isolated test recipient. Check the worker’s workspace, location and current backlog before enabling additional recipients. Never configure a real mailbox for a sample demonstration.

| Worker setting | Required value |
| --- | --- |
| WARDSTACK_SMTP_ADDR | Private or loopback IP and port for the implicit TLS listener |
| WARDSTACK_SMTP_CA | Path to the trusted PEM issuer bundle. The relay certificate must cover the IP address |
| WARDSTACK_SMTP_FROM | One plain ASCII sender address |
| WARDSTACK_SMTP_TO | One approved plain ASCII primary recipient address |

## Database grants

| Account | Required access |
| --- | --- |
| `wardstack_notify` | SELECT on the ID, workspace, location, state, priority and delivery columns of `incidents`. Limit UPDATE to `notify_state`, `notify_attempts`, `notify_error`, `notify_next_at` and `notify_updated_at`. |
| `wardstack_notify` | SELECT and INSERT on `notification_recipients` and `notification_escalations`. Limit UPDATE to `delivery_state`, `attempts`, `failure`, `next_at`, `updated_at` and `lease_version`. |
| `wardstack_notify` | SELECT and INSERT on `notification_attempts`. Limit UPDATE to `outcome`, `failure` and `finished_at`. |
| `wardstack_access` | Keep the [incident grants](incidents.md). Grant SELECT on `notification_attempts` and on `workspace_id`, `location_id`, `incident_id`, `recipient`, `delivery_state`, `attempts`, `failure`, `next_at` and `updated_at` in both recipient and escalation tables. Grant SELECT on `due_at` and `stopped_at` and UPDATE on `stopped_at` in `notification_escalations`. These permissions are needed for incident decisions even if mail is off. |

## Route to multiple recipients

Set `WARDSTACK_SMTP_ADDITIONAL` in the private notification worker environment to a comma-separated list of one to seven approved addresses. Set `WARDSTACK_WORKSPACE` and `WARDSTACK_LOCATION` in that same environment to the decimal IDs passed via `-workspace` and `-location`. Compose users must supply those IDs in the notify service environment file as well. Missing or mismatched scope IDs stop multi-recipient delivery. Empty entries, display names, duplicate addresses ignoring case and reuse of the primary or fallback address are rejected. Use identical settings on all workers for the scope.

At the first claim of an untouched incident the worker assigns the primary to recipient 1 and numbers additional addresses from 2 in list order. This includes queued incidents that predate the upgrade. Each has its own message, lease, attempt counter and retry time. A recipient cannot see other addresses in the message. Existing retries and manually requeued legacy incidents continue with only the primary route. Successful recipients stay accepted.

With multiple recipients or a configured acknowledgement deadline the worker stores an incident-specific digest of each route. It matches additional addresses even if the list is reordered. Keep the original number-to-address mapping in the private deployment record. Changes to the primary address or its fallback policy invalidate that primary route. Removing an address or changing its spelling stops its pending delivery with `route_changed`. Restore the original approved settings before requeuing. Adding an address never adds it to an already claimed incident. Single-recipient jobs without a deadline retain the original behavior and follow the current primary and fallback settings on retry.

## Optional delivery policy

Configure identical settings on all workers for the same location. Defaults preserve the original route and allow claims at all hours. These new options await isolated relay testing.

| Optional setting | Effect |
| --- | --- |
| WARDSTACK_QUIET_UTC | A daily UTC range such as `22:00-06:00`. The start is included and the end excluded. Medium priority items wait without consuming an attempt. High priority items remain eligible. |
| WARDSTACK_SMTP_ESCALATE_TO | One distinct, approved fallback mailbox or list. Allow the address at the private relay first. |
| WARDSTACK_ESCALATE_ATTEMPT | Set together with the fallback address. Use 2 through 5. From this attempt onward retries use only the fallback. |

The retry fallback applies only to recipient 1 and follows the existing retry schedule. It never resends an accepted case, overrides permanent rejection or detects an unread email. A lost relay acknowledgement can cause delivery to both recipients. Reconcile both mailboxes before manual retry. A manual retry of recipient 1 starts at the primary address. Each additional recipient retries its own address.

## Escalate an unacknowledged incident

By default there is no acknowledgement deadline. To enable one, set both `WARDSTACK_UNACK_TO` and `WARDSTACK_UNACK_MINUTES` in the worker environment. Use a separate relay-approved address distinct from all recipients and the retry fallback, and a whole number of minutes from 1 through 1440. The worker requires `WARDSTACK_WORKSPACE` and `WARDSTACK_LOCATION` matching its flags even for a single primary recipient with escalation enabled.

The first normal claim of an untouched open incident schedules one deadline using the database UTC clock. Previously claimed incidents receive no retroactive deadline. The timer runs independently of relay acceptance and normal retries. Changing the delay affects future schedules only. If the original mailbox is removed or changed, the worker records a route change at claim time and withholds delivery.

Choose **Start review** in the delivery list or incident detail to acknowledge the incident and begin investigation. Closing a case also stops pending escalation. The decision and stop time commit together. A message already claimed may still finish. Reopening keeps prior outcomes and never restarts a stopped timer. Reading an email or opening an incident leaves acknowledgement unchanged.

At or after the deadline the worker can claim a separate escalation message while the incident remains open. Quiet hours, priority, the one-minute lease and bounded retries apply. There is no second fallback. After checking the relay logs, use `-retry ID -recipient 9` to requeue a failed escalation for an open, unstopped incident. A plain `-retry ID` affects only regular recipients.

## Run and inspect

`bin/notify -workspace 1 -location 1` attempts up to ten due recipient deliveries and exits. It can send real mail. A nonzero exit may include partial success. Add `-watch` to wait 15 seconds between batches. Use a supervised worker and review its local logs. A queued status alone does not show that the worker is running.

Open **Notification delivery** in the owner console and select **Refresh**. The authenticated `GET /v1/notifications` endpoint returns up to 50 active incidents in the configured scope, failures first. The `more` flag indicates additional rows. Select an incident number to review its evidence and decisions, then return to the refreshed delivery list. The console displays local times. The API uses UTC.

For multiple recipients, expand the accepted count to see the latest outcome, attempt count and timing for each numbered recipient. Failures expand automatically. One failure keeps the incident visible as failed while other recipients can continue. The API returns these outcomes in `recipients` only for multi-recipient incidents. The top-level outcome is the first in order of failed, retrying, sending, pending and accepted. The response omits addresses, route digests and relay replies.

Expand **Delivery history** on a delivery row or a retained incident, including a closed one. Filter by recipient to see each attempt’s route, start and end time, outcome and failure reason. Primary and fallback attempts share recipient 1. The timeline preserves attempts across manual retries. It starts with the upgraded worker. Older summaries cannot reconstruct individual attempts.

The owner-only `GET /v1/notifications/history?incident=42` endpoint lists 20 attempts per page in descending record order. Supply `recipient` from 1 to 9 to filter. Pass the returned `next` value as `before` to continue. No addresses or relay responses appear in the timeline. An entry records the worker claim, which can precede network activity. An expired lease without a recorded result displays **Outcome unknown**. Reconcile with the relay before a manual retry.

| State | Operator action |
| --- | --- |
| Queued | Check that the worker is configured and running for this scope. |
| Sending | Allow the attempt to finish. An interrupted worker leaves a one-minute lease before another attempt becomes eligible. |
| Retry scheduled | Check connectivity, the trusted issuer, the IP certificate and relay availability. The next attempt becomes eligible after 1, 5, 15 or 60 minutes, in that order. |
| Delivery failed | Inspect relay logs for rejection, exhausted retries or an interrupted final attempt. Check for prior acceptance before requeuing. |
| Relay accepted | The relay acknowledged the message. Downstream delivery and reading are outside Wardstack's visibility. |

The worker checks for unresolved final failures after the first batch and every 15 minutes in watch mode. It logs the latest affected active incident ID for local supervision. Use the console for the full status list. These reminders do not depend on another successful SMTP delivery.

A permanent SMTP rejection stops that recipient’s retries. A transient failure allows up to five attempts per recipient. Check for earlier acceptance before retrying. For example, `bin/notify -workspace 1 -location 1 -retry 42 -recipient 2` resets only failed recipient 2. Omit `-recipient` to requeue all failed regular recipients of that active incident. The command resets their attempt counters without sending. A running worker may claim them immediately. The report remains read-only.

Only open and investigating incidents are eligible at claim time. Closing an incident stops further claims. An in-flight delivery may finish. Reopening retains the previous delivery state. New evidence on an accepted incident does not send another notification.

## Recovery limits

The queue stores recipient outcomes, attempt history and escalation deadlines. Incident expiry removes these rows. Worker restarts reuse that state. The message ID stays stable for the incident, recipient number and sender domain. Recipient 1 retains the original ID. Delivery can repeat if a relay accepted mail before a connection loss, database write failure or restore from an earlier backup. Check the relay log before retrying uncertain outcomes. Keep the worker stopped during [restoration](recovery.md#back-up-and-recover) and reconcile each restored recipient against the private routing record and relay logs before reconnecting it.

For lab acceptance, use synthetic cases and a controlled sink. Exercise a temporary refusal followed by acceptance, a permanent rejection, two workers competing for the same case, shutdown during delivery, a closed case and a separate scope. Confirm only the expected messages arrive. Check mixed outcomes, targeted retry, list changes, scope mismatch, closed incidents, concurrent leases and restoration. Check acknowledgement before and after the deadline, concurrent owner decisions, escalation during relay outage, history pagination and retention after closure.
