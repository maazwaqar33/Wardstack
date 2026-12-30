# Local incident notifications

Delivery is optional. The sample dashboard uses a timer and never sends mail. The operator worker connects to a configured private SMTP relay and sends a notification for an active incident to one approved mailbox or distribution list per attempt. The message contains numeric workspace, location, incident and priority values. It omits raw evidence, asset details and links.

## Prepare the worker

1. Follow the [installation guide](integrations.md#prepare-an-installation). Back up with the matching build before upgrading. Apply migration 014 before starting the new worker, owner console or archive commands. It adds delivery state and indexes to `incidents`. Existing incidents start queued. Review active cases before the first run.
2. Grant `wardstack_notify` SELECT on the ID, workspace, location, state, priority and delivery columns of `incidents`. Limit UPDATE to `notify_state`, `notify_attempts`, `notify_error`, `notify_next_at` and `notify_updated_at`. Use the normal private MySQL connection settings with this account's own password file. The owner service uses its existing incident read grant.
3. Configure one approved local relay route per workspace and location. The relay must accept implicit TLS 1.3 and authorize the worker host without SMTP credentials. Restrict permitted senders, destinations and worker hosts at the relay. The worker does not use STARTTLS, plaintext fallback or SMTP authentication.
4. Start with an isolated test recipient. Check that queued incidents and the configured recipient are intended for the same scope. Changing the route affects all future attempts, including retries.

| Worker setting | Required value |
| --- | --- |
| WARDSTACK_SMTP_ADDR | Private or loopback IP and port for the implicit TLS listener |
| WARDSTACK_SMTP_CA | Path to the trusted PEM issuer bundle. The relay certificate must cover the IP address |
| WARDSTACK_SMTP_FROM | One plain ASCII sender address |
| WARDSTACK_SMTP_TO | One approved plain ASCII recipient address |

## Optional delivery policy

Configure identical settings on all workers for the same location. Defaults preserve the original route and allow claims at all hours. These new options await isolated relay testing.

| Optional setting | Effect |
| --- | --- |
| WARDSTACK_QUIET_UTC | A daily UTC range such as `22:00-06:00`. The start is included and the end excluded. Medium priority items wait without consuming an attempt. High priority items remain eligible. |
| WARDSTACK_SMTP_ESCALATE_TO | One distinct, approved fallback mailbox or list. Allow the address at the private relay first. |
| WARDSTACK_ESCALATE_ATTEMPT | Set together with the fallback address. Use 2 through 5. From this attempt onward retries use only the fallback. |

Escalation follows the existing retry schedule. It never resends an accepted case, overrides permanent rejection or detects an unread email. A lost relay acknowledgement can cause delivery to both recipients. Reconcile both mailboxes before manual retry. A manual retry starts at the primary address.

## Run and inspect

`bin/notify -workspace 1 -location 1` attempts up to ten due items and exits. It can send real mail. A nonzero exit may include partial success. Add `-watch` to wait 15 seconds between batches. Use a supervised worker and review its local logs. A queued status alone does not show that the worker is running.

Open **Notification delivery** in the owner console and select **Refresh**. The authenticated `GET /v1/notifications` endpoint returns up to 50 active incidents in the configured scope, failures first. The `more` flag indicates additional rows. Select an incident number to review its evidence and decisions, then return to the refreshed delivery list. The console displays local times. The API uses UTC.

| State | Operator action |
| --- | --- |
| Queued | Check that the worker is configured and running for this scope. |
| Sending | Allow the attempt to finish. An interrupted worker leaves a one-minute lease before another attempt becomes eligible. |
| Retry scheduled | Check connectivity, the trusted issuer, the IP certificate and relay availability. The next attempt becomes eligible after 1, 5, 15 or 60 minutes, in that order. |
| Delivery failed | Inspect relay logs for rejection, exhausted retries or an interrupted final attempt. Check for prior acceptance before requeuing. |
| Relay accepted | The relay acknowledged the message. Downstream delivery and reading are outside Wardstack's visibility. |

The worker checks for unresolved final failures after the first batch and every 15 minutes in watch mode. It logs the latest affected active incident ID for local supervision. Use the console for the full status list. These reminders do not depend on another successful SMTP delivery.

A permanent SMTP rejection stops retries. A transient failure allows up to five total attempts. After fixing the cause, run `bin/notify -workspace 1 -location 1 -retry 42` with the intended incident ID. This only resets a failed active item and its attempt counter. A running worker may pick it up immediately. The status report is read-only.

Only open and investigating incidents are eligible at claim time. Closing an incident stops further claims. An in-flight delivery may finish. Reopening retains the previous delivery state. New evidence on an accepted incident does not send another notification.

## Recovery limits

The queue stores the latest outcome on the incident. Worker restarts reuse that state. The message ID stays stable for the incident and sender domain. Delivery can repeat if a relay accepted mail before a connection loss, database write failure or restore from an earlier backup. Check the relay log before retrying uncertain outcomes. Keep the worker stopped during [restoration](recovery.md#back-up-and-recover) and review the restored queue before reconnecting it.

For lab acceptance, use synthetic cases and a controlled sink. Exercise a temporary refusal followed by acceptance, a permanent rejection, two workers competing for the same case, shutdown during delivery, a closed case and a separate scope. Confirm only the expected messages arrive. Simultaneous multi-recipient routing, time-based escalation for unacknowledged cases and a per-attempt audit log are future work.
