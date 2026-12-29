# Integration status

The preview reads bundled examples. It needs no credentials or external permissions. Do not connect it to a production network.

| Planned source | Evidence expected | Permission boundary |
| --- | --- | --- |
| Linux | Inventory, heartbeat and selected audit events | Dedicated read-only agent with explicit enrollment |
| Applications | Sanitized errors, request timings and release markers | Optional project-scoped ingestion, no repository access |
| Identity provider | Users, roles and access changes | Selected directory read permissions |
| Database | Changes to selected tables and separate audit events | Independent read, change-stream and action accounts |
| Mail and network gateway | Approved metadata and delivery status | Explicit policy and source selection |

A change stream alone cannot establish who read a record or which roles an application enforced. Each connector will need verified permissions, field mapping, a test event, rotation and removal instructions. External connectors and application SDKs are still planned.

## Owner console and Linux agent

This is an experimental single-owner installation for an isolated Linux environment. Access management has its own HTTPS listener. The sample dashboard reads no operational data.

### Prepare an installation

Build the web bundle as described in the README. From the repository root, use Go 1.27 to build the commands with `go build -o bin/ ./cmd/...`. Set up an empty MySQL Community 8.4 database named `wardstack` on a private address with verified TLS. Configure private DNS and a trusted certificate covering the owner hostname and enrollment IP. Use a separate trusted issuer for agent certificates.

Each command that uses MySQL takes `WARDSTACK_DB_ADDR` (private IP and port), `WARDSTACK_DB_CA` and its own `WARDSTACK_DB_PASSWORD_FILE`. The database certificate must cover the IP. Keep secrets in restricted files outside the checkout. Use dedicated database accounts restricted to the appropriate host and encrypted transport.

| Command and database account | Required access |
| --- | --- |
| migrate · wardstack_migrate | CREATE and REFERENCES on the schema. Grant CREATE, ALTER and INSERT together on sources, heartbeats, signal_gaps and incidents, including when pre-granting before table creation. SELECT, INSERT and UPDATE on wardstack_schema. |
| access · wardstack_access | SELECT, INSERT, UPDATE on installation_owner. SELECT, INSERT, DELETE on enrollment_grants. SELECT and INSERT on access_audit. SELECT and INSERT on sources with UPDATE limited to cert_sha256, revoked_at, last_seen, review_days, review_version, review_due_at, review_captured_at, review_signal_at and review_outcome. SELECT and INSERT on review_history. SELECT on signal_clock and heartbeats. |
| control-plane · wardstack_ingest | SELECT on sources and UPDATE on last_seen. SELECT and INSERT on heartbeats, signal_clock and signal_gaps. UPDATE on signal_clock.revision and the id, closed_at and resolution columns of signal_gaps. |
| coverage · wardstack_reader | SELECT on workspace_id, location_id, source_id, last_seen and revoked_at in sources. SELECT on id, workspace_id, location_id, source_id, last_seen, opened_at, closed_at, resolution and rule_version in signal_gaps. This account can read all lab locations. |

Run `bin/migrate` before granting application access. Back up before schema changes. Sign in again after upgrading from an earlier session format. A changed or incomplete journal requires inspection and recovery before retrying.

### Start the owner console

Set the following environment variables for the access command. Address values use numeric private or loopback IPs and nonzero ports. Networks use explicit CIDR prefixes. Certificate and key settings are file paths.

| Variable | Meaning |
| --- | --- |
| WARDSTACK_ORIGIN | Exact HTTPS origin with the private DNS name and any nonstandard port. Omit the trailing slash. |
| WARDSTACK_ACCESS_ADDR, WARDSTACK_MANAGEMENT_NETWORK | Console listener and permitted browser network |
| WARDSTACK_ENROLL_ADDR, WARDSTACK_AGENT_NETWORK | Separate enrollment listener and permitted agent network |
| WARDSTACK_WORKSPACE, WARDSTACK_LOCATION | Fixed positive numeric scope IDs |
| WARDSTACK_WEB_DIR | Absolute path to the built apps/web/dist directory |
| WARDSTACK_CERT, WARDSTACK_KEY, WARDSTACK_AGENT_CA | Server certificate, private key and trusted agent CA |
| WARDSTACK_VAULT_KEY, WARDSTACK_BOOTSTRAP_FILE | Separate private files for the encryption key and one-time setup code |

1. Run `bin/access -init-key` once. Back up the resulting key separately from MySQL. The owner record depends on this key, the origin and the configured scope.
2. Run `bin/access -init-setup` and start `bin/access`. The private code expires 15 minutes after creation. The initialization commands refuse to overwrite files.
3. Open the configured origin. In a browser with WebAuthn JSON support, enter the setup code, a named owner and a password of at least 15 characters. Register two distinct passkeys. Keep them on separate authenticators. The service verifies distinct credentials and cannot guarantee physical separation.
4. Remove the setup file and unset WARDSTACK_BOOTSTRAP_FILE after registration. Sign in using the password and either key. A new sign-in replaces the previous session. Each session expires after 15 minutes. Sensitive operations require another passkey verification.

If one key is lost, sign in with the other and use **Replace a passkey**. A forgotten password requires both registered passkeys. Either change ends the session and cancels unused grants. There is no bypass for loss of both keys. Keep recovery materials independently protected.

### Enroll an agent

Use an independently issued client certificate. On the agent, set WARDSTACK_CERT and WARDSTACK_KEY to its own certificate and owner-only private key. Run `bin/enroll -fingerprint`. Compare the displayed fingerprint over a trusted channel before approving the source ID in **Enroll an agent**.

Transfer the five-minute single-use code privately to an owner-only file named by WARDSTACK_ENROLL_TOKEN_FILE. Set WARDSTACK_SERVER_CA and WARDSTACK_ENROLL_ADDR, run `bin/enroll`, then remove the code file. Rotation follows the same procedure with the replacement certificate. Revoking the source cancels pending grants and stops future accepted heartbeats.

Start `bin/control-plane` with the server certificate and key, agent CA, agent network, ingest database settings and a separate WARDSTACK_LISTEN address. Set WARDSTACK_CONTROLLER on the agent to that listener and run `bin/agent` to send one heartbeat. The trusted local reader can use `bin/coverage -workspace 1 -location 1` with the configured IDs. A signal older than two minutes is marked missed. Freshness alone cannot establish host integrity.

### Schedule access reviews

The signed-in owner reviews an enrolled agent’s permission to submit signals in the configured workspace and location. This workflow records assessments only. It never issues, revokes or rotates certificates. Linux user, group and application grants are outside this scope.

Back up with the current build before upgrading. Apply migrations 015 and 016, update the grants above and deploy the matching access service and web bundle. Existing sources start with scheduling off.

1. Open **Access reviews → All agents**. Choose an active source by numeric ID. Choose daily, weekly, monthly or a custom interval of 1–365 days. **Start review** captures the first snapshot immediately.
2. In **Due**, compare the snapshot time and the most recent heartbeat at that point against the expected source. A signal at least two minutes old is delayed. Missing evidence stays unknown. A current heartbeat alone cannot establish ownership or justify access.
3. Choose **Access expected** and record a confirmation, or flag unknown ownership, unexpected access or missing evidence. The owner decision, reason, snapshot and audit entry commit together. Review the evidence again if the source changed before saving.
4. In **Flagged**, use **Review again** to take a new snapshot before the next scheduled check. A confirmation clears the flag. **History** shows the latest 20 entries for that source. A paused schedule must be restarted to resume reviews.
5. To change a future interval or pause it, use **All agents**. Complete a due review first. Changing a future interval starts a new interval at save time. Pausing leaves prior decisions intact.

The access service checks up to 100 due agents at startup and each minute. Overdue entries display **Awaiting snapshot** until captured. Refresh to see newly captured entries. A pending snapshot stays fixed across later heartbeats. After downtime, one overdue review covers the missed interval. The scheduler records when it obtained evidence and does not reconstruct missed snapshots. The next UTC due time is measured from the decision. Monthly scheduling clamps to the last day of a shorter month. Times in the interface use the browser's local zone.

Revoked sources leave the active list. Redeeming a replacement certificate invalidates old review forms, preserves unresolved flags and makes enabled schedules due for a new snapshot. History remains associated with the source ID across rotations. Review history follows the [retention and backup policy](recovery.md).

#### Owner review API

- `GET /v1/reviews?view=due` returns up to 25 active sources ordered by source ID. Other views are `all` and `flagged`. To continue, supply the returned `next` ID as `after` with the same view. Refresh from the first page when the list changes.
- `GET /v1/reviews?source=12` retrieves one active source. `GET /v1/reviews?history=12` returns retained history for the scoped source, newest first. The `more` flag indicates older records. Use either lookup parameter alone.
- `POST /v1/reviews` requires the exact owner origin, active session, JSON content type and `X-Wardstack: 1`. Send four strings, `id`, `version`, `action` and `reason`. Use the current source review version. HTTP 409 means a stale version or an invalid transition. Refresh the source before deciding again.

| Action | Reason |
| --- | --- |
| schedule | Number of days as a string, or `-1` for a calendar month |
| pause | `paused` |
| confirm | `expected` |
| flag | `unknown_owner`, `unexpected` or `missing_evidence` |
| recheck | `follow_up` for an active flagged schedule |

### Buffer samples on Linux

Use a dedicated unprivileged account. Synchronize the agent, controller and database clocks. Without queue settings or flags, the agent continues to send a single minimal heartbeat with bounded retries.

1. Set WARDSTACK_SPOOL_DIR to an absolute, private directory with mode 0700 on a local filesystem. Set WARDSTACK_SPOOL_KEY to a separate private file path outside that directory. Keep both outside the checkout.
2. Run `bin/agent -init-spool-key` once as the agent account. Preserve the key separately. Losing it makes the queue unreadable.
3. Run `bin/agent -watch` for one sample per minute. Add `-inventory` to include Linux CPU architecture and the logical CPU count available to the process. Omit `-watch` to collect once. Each sample reports the previous pending count and cumulative quarantine and refusal counts.
4. Stop the agent before running `bin/agent -status` to check counts or `bin/agent -flush` to replay up to 64 pending items. Repeat until pending is zero. Drain before planned certificate rotation and use a new directory for the new certificate. Preserve any undrained directory with its original credentials under restricted access.

The queue stores AES-256-GCM encrypted payloads bound to the certificate and sequence number. File metadata, record counts and reason codes remain visible locally. Only one process can open the file. It is capped at 128 MiB and 10,080 pending samples. A full queue counts refusals and continues trying to drain. Disk write failures require operator attention.

Each cycle sends a newly queued sample first, then works through older entries within a 64-attempt, 40-second budget. Acknowledgment follows database commit or confirmation of an identical prior event. Unavailable services, rate limits and authorization failures leave samples pending. Invalid payloads, conflicts and failed payload authentication go to local quarantine. The most recent 128 rejected records are retained. The controller accepts samples up to seven days old with up to five seconds of forward clock skew.

### Review reporting gaps and event history

The controller checks for missing signals every ten seconds in batches of up to 100 openings and 100 closures. A source without a baseline remains unknown. A gap opens when the check finds an active source at least two minutes behind. The recorded opening is the detection time. Brief interruptions between checks may go unrecorded. Fresh observations, rotation and revocation resolve gaps. Use `bin/coverage -workspace 1 -location 1 -gaps` for up to 100 rows and `-after` with the last gap ID to continue.

The following read endpoints use the configured workspace and location. Each requires an active owner session. The preview dashboard does not call them.

- `GET /v1/events` returns events received in the past day, newest first. Optional parameters are `source`, `limit` (1–100, default 50), `from` inclusive and `to` exclusive (RFC 3339, up to seven days). Use `?cursor=` with the returned `next` value alone to continue the same snapshot. Only events committed by the upgraded controller have a revision and appear here. Earlier rows remain in MySQL.
- `GET /v1/stream` sends a server-sent `refresh` event with the latest revision as its ID. Fetch a new first page on refresh. Reconnect with `Last-Event-ID` after disconnect. Streams recheck the session every three seconds, close after one minute and share eight slots.

### Compare Linux inventory

In the owner console, select **Inventory history**, enter the enrolled source ID and choose **View inventory**. The comparison shows the Linux architecture and logical CPU count available to the agent. Expand **Snapshot history** for the first and last observation times, sample count and first supporting event revision. Use **Refresh inventory** to repeat the lookup. The agent needs the optional `-inventory` flag to supply CPU data.

`GET /v1/inventory?source=3` reads retained heartbeats received in the last 24 hours for one positive numeric source ID. The response contains `source`, `versions` and `partial`. The service takes up to 2,048 recent receipts and orders them by observation time, using revision to break ties. Buffered observations can predate the receipt window. Consecutive equal readings form one version. Missing CPU fields form an unavailable interval and break the comparison. A source with no matching receipts returns an empty list. A missing interval or an empty result cannot establish that hardware changed.

The newest 50 versions are available. Either limit sets `partial` when data is omitted. Revisions identify the earliest event in each visible group and can change as the window advances or buffered events arrive. This read-only view uses existing heartbeat grants and retention. It creates no separate archive. Check reporting gaps alongside the history. A change in available CPUs may reflect process limits.

See [local notification delivery](notifications.md) for the optional SMTP worker and owner status report. See [detection and incident review](incidents.md) for detector and owner grants. See [retention, exports and recovery](recovery.md) for dedicated accounts, hold controls and the restore drill. Retention runs on demand. Monitor database growth. Production installation, external identity providers, a distributed session store and tamper-resistant audit evidence remain future work.
