# Integration status

The preview reads bundled examples. It needs no credentials or external permissions. Do not connect it to a production network.

| Planned source | Evidence expected | Permission boundary |
| --- | --- | --- |
| Linux | Inventory, heartbeat and selected audit events | Dedicated read-only agent with explicit enrollment |
| [Windows lab package](#windows-agent-packaging) | One heartbeat | Separate lab enrollment and explicit operator invocation |
| Applications | Sanitized errors, request timings and release markers | Optional project-scoped ingestion, no repository access |
| Identity provider | Users, roles and access changes | Selected directory read permissions |
| Database | Changes to selected tables and separate audit events | Independent read, change-stream and action accounts |
| Mail and network gateway | Approved metadata and delivery status | Explicit policy and source selection |

A change stream alone cannot establish who read a record or which roles an application enforced. Each connector will need verified permissions, field mapping, a test event, rotation and removal instructions. External connectors and application SDKs are still planned.

## Windows agent packaging

Build the standalone Windows amd64 candidate from the repository root with Go 1.27 and the locked dependencies. Run `go run ./deploy/windows 0.0.0 OUTPUT_DIRECTORY` with an existing private directory outside the checkout. The builder refuses an existing ZIP, prints its SHA-256 digest and includes a manifest, licenses and operating limits. It never runs the packaged agent. An unsigned archive and a digest from the same channel provide no publisher authentication. Keep this package out of release channels pending independent signing and validation.

| Capability | Windows lab | Linux |
| --- | --- | --- |
| One heartbeat | Explicit `-heartbeat`, 22-second total deadline and three attempts | Same request and retry policy |
| Credentials | Dedicated account and restricted local files | Service-owned files with restrictive Unix permissions |
| Durable queue, replay and inventory | Unsupported | Optional Linux agent settings |
| Installation | No installer, background service, enrollment or updater | Separate native and Compose workflows |

For an isolated exercise, provision a unique lab enrollment outside this package. Use a dedicated non-administrator identity. Protect the local directory chain against modification and redirection. Use absolute paths on a local fixed drive for WARDSTACK_SERVER_CA, WARDSTACK_CERT and WARDSTACK_KEY. Each file must be owned by the current identity with exactly one explicit allow entry for that user, no inherited entries, no reparse point and no other hard links. Each file is limited to 64 KiB. WARDSTACK_CONTROLLER takes the private IP and port covered by the server certificate. Keep queue variables unset. Successful delivery sends a random ID and UTC observation time over mutual TLS. A new invocation uses a new ID.

Before approval, verify permissions, enrollment isolation, rejected connections, expiry, retry deduplication and removal on supported Windows versions. Stop invocations, revoke the enrollment and retire credentials under local policy before removing the extracted directory. The Windows candidate does not replace an installed Linux agent.

## Owner console and Linux agent

This is an experimental single-owner installation for an isolated Linux environment. Access management has its own HTTPS listener. The sample dashboard reads no operational data.

### Prepare an installation

For packaged installations follow [Package and install on Linux](#package-and-install-on-linux). For a source build, prepare the web bundle as described in the README. From the repository root, use Go 1.27 to build the commands with `go build -o bin/ ./cmd/...`. Set up an empty MySQL Community 8.4 database named `wardstack` on a private address with verified TLS. Configure private DNS and a trusted certificate covering the owner hostname and enrollment IP. Use a separate trusted issuer for agent certificates.

Each command that uses MySQL takes `WARDSTACK_DB_ADDR` (private IP and port) and `WARDSTACK_DB_CA`. Use `WARDSTACK_DB_PASSWORD_FILE` for each role except `notify -check`, which requires `WARDSTACK_NOTIFY_READER_PASSWORD_FILE` in a separate environment. The database certificate must cover the IP. Keep secrets in restricted files outside the checkout. Use dedicated database accounts restricted to the appropriate host and encrypted transport.

| Command and database account | Required access |
| --- | --- |
| migrate · wardstack_migrate | CREATE and REFERENCES on the schema. Grant CREATE, ALTER and INSERT together on sources, heartbeats, signal_gaps, incidents, incident_steps, management_operators, access_audit, inventory_decisions, enrollment_grants, account_snapshots and notification_attempts, including when pre-granting before table creation. Grant the same migration permissions on retention_state for 043 and 046. SELECT, INSERT and UPDATE on wardstack_schema. |
| access · wardstack_access | SELECT, INSERT, UPDATE on installation_owner and management_operators. SELECT, INSERT, DELETE on enrollment_grants. SELECT and INSERT on access_audit. SELECT and INSERT on sources with UPDATE limited to cert_sha256, revoked_at, last_seen, review_days, review_version, review_due_at, review_captured_at, review_signal_at, review_outcome, account_version, account_days, account_due_at, account_feed and collection_mask. SELECT and INSERT on account_snapshots with UPDATE limited to decision and decided_at. SELECT and INSERT on review_history, privilege_history and inventory_decisions. SELECT, INSERT and UPDATE on privilege_reviews. SELECT on signal_clock and heartbeats. For [retention preview](recovery.md#preview-retention), grant SELECT on workspace_id, location_id, held, policy_version, heartbeats_days, signal_gaps_days, incidents_days, review_history_days, account_snapshots_days, inventory_decisions_days access_audit_days and privilege_history_days in retention_state. Keep retention changes with the offline role. Grant SELECT, INSERT and DELETE on incident_links for [duplicate grouping](incidents.md#duplicate-incidents). Apply [incident and assignment grants](incidents.md#scoped-assignment) and [delivery and acknowledgement grants](notifications.md#database-grants) even with notification delivery disabled. |
| control-plane · wardstack_ingest | SELECT on sources and UPDATE on last_seen. SELECT and INSERT on heartbeats, signal_clock and signal_gaps. UPDATE on signal_clock.revision and the id, closed_at and resolution columns of signal_gaps. |
| coverage · wardstack_reader | SELECT on workspace_id, location_id, source_id, last_seen and revoked_at in sources. SELECT on id, workspace_id, location_id, source_id, last_seen, opened_at, closed_at, resolution and rule_version in signal_gaps. This account can read all lab locations. |
| notify · wardstack_notify | [Delivery worker grants](notifications.md#database-grants) for batches, watch and retries. |
| notify -check · wardstack_notify_reader | Optional [monitoring reader grants and upgrade order](notifications.md#provision-the-monitoring-reader). |

Run `bin/migrate` before granting application access. Follow the [retention upgrade](recovery.md#upgrade-to-policy-aware-retention) through 046. Back up before schema changes. Sign in again after upgrading from an earlier session format. A changed or incomplete journal requires inspection and recovery before retrying.

### Start the owner console

Set the following environment variables for the access command. Address values use numeric private or loopback IPs and nonzero ports. Networks use explicit CIDR prefixes. Certificate and key settings are file paths.

| Variable | Meaning |
| --- | --- |
| WARDSTACK_ORIGIN | Exact HTTPS origin with the private DNS name and any nonstandard port. Omit the trailing slash. |
| WARDSTACK_ACCESS_ADDR, WARDSTACK_MANAGEMENT_NETWORK | Console listener and permitted browser network |
| WARDSTACK_ENROLL_ADDR, WARDSTACK_AGENT_NETWORK | Separate enrollment listener and permitted agent network |
| WARDSTACK_WORKSPACE, WARDSTACK_LOCATION | Fixed positive numeric scope IDs |
| WARDSTACK_WEB_DIR | Absolute path to the built apps/web/dist directory |
| WARDSTACK_DELIVERY_FAILURE_MINUTES | Optional [persistent failure threshold](notifications.md#persistent-delivery-failures) for the owner console and [local worker reminders](notifications.md#local-failure-reminders). Use the same value for access, notify and notify-check. Default 60 minutes. Accepts 1 through 10080 whole minutes. |
| WARDSTACK_ACCOUNT_DIR | Optional absolute directory for prepared WSA1 exports, private to the access service. Leave unset to disable scheduled reads. |
| WARDSTACK_STORAGE_DIR | Optional private local directory containing [database and archive capacity readings](recovery.md#storage-pressure) for this workspace and location. Give access a read-only mount. Leave unset to disable host readings. |
| WARDSTACK_CERT, WARDSTACK_KEY, WARDSTACK_AGENT_CA | Server certificate, private key and trusted agent CA |
| WARDSTACK_VAULT_KEY, WARDSTACK_BOOTSTRAP_FILE | Separate private files for the encryption key and one-time setup code |

1. Run `bin/access -init-key` once. Back up the resulting key separately from MySQL. The owner record depends on this key, the origin and the configured scope.
2. Run `bin/access -init-setup` and start `bin/access`. The private code expires 15 minutes after creation. The initialization commands refuse to overwrite files.
3. Open the configured HTTPS origin in a browser with WebAuthn JSON support. Name the organization, workspace and location, then select the installed profile. Enter the setup code, a named owner and a password of at least 15 characters. Review the origin, IDs, network ranges, account file setting and recovery plan. Correct unexpected values in the service configuration before continuing. Register two distinct passkeys. Keep them on separate authenticators. The service verifies distinct credentials and cannot guarantee physical separation.
4. Remove the setup file and unset WARDSTACK_BOOTSTRAP_FILE after registration. Sign in using the password and either key. A new sign-in replaces the previous session. Each session expires after 15 minutes. Sensitive operations require another passkey verification.

#### Installation settings

Choose Native Linux, Docker Compose or Source build for guidance. Names are display labels for one configured workspace and location. The profile does not install software or change service settings. The optional tab draft remembers only the names and profile when continuing to the owner step. Reloading restores these fields. The console clears the draft after setup.

The owner record stores the names and profile encrypted with the installation vault key. Existing owners can fill them in after upgrading. Use **Installation settings** to review and edit them with an owner passkey. Changing labels leaves IDs, trusted networks, schedules and grants unchanged. The audit records the operation without the names.

#### Upgrade to scoped readings

Drain agent queues where possible, stop affected services and [back up](recovery.md) with the installed build. Update the migration grants for [blocked review](incidents.md#upgrade-for-blocked-review) and run `bin/migrate` through 046. Update the access grants above and the [notification grants](notifications.md#database-grants). Deploy matching controller, access service, web, notification and archive builds together before restarting agents. Keep older controllers offline. They cannot enforce per-source approvals.

Migrations 024–025 preserve the previous three optional permissions for existing sources and default new sources to heartbeat and delivery counters only. Migration 026 invalidates unused enrollment and rotation codes from older builds. Issue new codes as needed. Review active permissions in Inventory history. Rotate a source certificate to change permissions.

Clients must send `X-Wardstack-Review: 1` on `/begin` and the first `/finish` for setup, installation edits, enrollment and rotation. Setup and edits submit `installation` with organization, workspace, location and profile (`native`, `compose` or `source`). Enrollment and rotation submit an explicit `readings` value from 0 to 7. Add 1 for CPU inventory, 2 for memory and 4 for queue disk. Check the returned review against the intended configuration before passkey confirmation.

If one key is lost, sign in with the other and use **Replace a passkey**. A forgotten password requires both registered passkeys. Either change ends the session and cancels unused grants. There is no bypass for loss of both keys. Keep recovery materials independently protected.

### Team roles and management devices

In **Operators and devices**, confirm the workspace and location above **Team access**. Use the view selector to see registered devices, invitations, inventory reviewers or members with permission to read assigned summaries. Search by name or device label. A pending invitation has no effective access. Registration time identifies the current enrollment, without indicating device health or whether someone is online. Refresh before acting on an old view.

**Recent activity** includes registration, invitation, revocation and assigned-summary permission changes. Search by account name, including revoked accounts. The owner-only `GET /v1/operators/activity` returns up to 50 changes from the latest 500 retained audit entries for this workspace and location. This window can omit older entries and busy periods. Revocations and cancelled invitations share an audit code. A name can span multiple enrollments. The activity view excludes device labels, invitation codes and credential material. It uses the existing audit retention period.

Review the [enrollment and removal steps](#operators-and-devices) before replacing a device or changing a role. Revocation and invitation require separate owner confirmation. Verify the updated scope, recheck incident assignments after re-enrollment and keep the old device retired. This change uses the existing operator and audit tables and requires a matching access service and web bundle.

### Operators and devices

Before upgrading, back up with the installed build. Apply migrations through 046. Migration 019 adds the operator directory, 020 records the operator name on audit events and 021 attributes inventory decisions. Update the access and [archive grants](recovery.md#database-access) before deploying the matching access service, console and archive command.

An installation owner can delegate inventory work within the configured workspace and location. The directory accepts up to 100 active accounts and pending invitations combined. Operators can read every source in that location. Inventory permissions apply to all sources in the location. [Assigned incident summaries](incidents.md#scoped-assignment) require a separate passkey-authorized permission after device registration.

| Account | Read inventory and history | Record assessment decisions | Manage people, agents and other console workflows |
| --- | --- | --- | --- |
| Viewer | Yes | No | No |
| Reviewer | Yes | Yes | No |
| Installation owner | Yes | Yes | Yes |

1. In **Operators and devices**, select **Invite operator**, enter a unique name, choose an inventory role and select **Review invitation**. Review the name, role and scope. Verify the owner passkey. Send the five-minute, single-use code through an approved private channel.
2. On the intended device, open the private console and choose **Accept invitation**. Enter the code, operator name, device label and a new password of at least 15 characters. Use 3–64 letters or digits for names and labels. Periods, underscores and hyphens are allowed after the first character. Operator names are stored in lowercase. Reserve each name for one person.
3. Check the workspace, location and role. Register the built-in authenticator. Enrollment requires WebAuthn user verification, platform attachment and a credential reported as ineligible for backup. Synced passkeys and external security keys are excluded for operators. This policy does not attest hardware identity or device health.
4. Sign in with the password and registered passkey. Operators land in Inventory. Their own session lasts 15 minutes and a new sign-in replaces it. The account and role are checked for each inventory request. The visible console also checks access every 30 seconds and when the tab becomes visible.

To remove access, find the account or device and select **Revoke**. **Cancel** withdraws a pending invitation. Confirm with the owner passkey. If the record changed, review the updated directory before retrying. Revocation clears the credential and session. A role change, forgotten password or device replacement requires revocation and a new invitation. Owner password recovery or key replacement cancels pending operator invitations and ends operator sessions. Restored operators must enroll again.

The owner can use **Allow assigned summaries** or **Remove assigned summaries** on a registered operator. The corresponding passkey actions are `operator.cases.allow` and `operator.cases.remove`. Both require the current directory name and version and terminate the operator session. The directory stores account names, role and active device labels locally. Credential records use the installation vault. A revoked name and role remain in the directory table for re-enrollment. Inventory decisions preserve the operator name. The limited audit export includes operation names and omits operator and device labels.

### Enroll an agent

Use an independently issued client certificate. On the agent, set WARDSTACK_CERT and WARDSTACK_KEY to its own certificate and owner-only private key. Run `bin/enroll -fingerprint`. Compare the displayed fingerprint over a trusted channel before approving the source ID in **Enroll an agent**.

Heartbeat and delivery counters are included. Select only the optional readings this source may send. Confirm the source, fingerprint, networks, readings, packaged resource limits and retention before verifying the passkey. The review shows current heartbeat and audit periods and hold status. A change to the retention version during enrollment or rotation requires a new review. Check the actual cleanup schedule separately. **Edit source and permissions** returns to the completed form. Rotation starts with optional readings off and replaces permissions when the new grant is redeemed.

Match the local agent flags to the reviewed permissions. Use `-inventory` for CPU, `-memory` for memory and `-spool-space` for queue disk. Approval limits what the controller accepts. It does not configure the host, start a collector or erase historical samples. The controller rejects the entire sample with HTTP 422 if it includes extra readings. The updated durable agent quarantines that sample locally. Stop the agent and correct its flags before resuming. Older agents can keep retrying the rejected sample. Drain the queue before reducing permissions. Account export schedules require separate approval.

Transfer the five-minute single-use code privately to an owner-only file named by WARDSTACK_ENROLL_TOKEN_FILE. Set WARDSTACK_SERVER_CA and WARDSTACK_ENROLL_ADDR, run `bin/enroll`, then remove the code file. Rotation follows the same procedure with the replacement certificate. Revoking the source cancels pending grants and stops future accepted heartbeats.

Start `bin/control-plane` with the server certificate and key, agent CA, agent network, ingest database settings and a separate WARDSTACK_LISTEN address. Set WARDSTACK_CONTROLLER on the agent to that listener and run `bin/agent` to send one heartbeat. The trusted local reader can use `bin/coverage -workspace 1 -location 1` with the configured IDs. A signal older than two minutes is marked missed. Freshness alone cannot establish host integrity.

### Schedule access reviews

The signed-in owner reviews an enrolled agent’s permission to submit signals in the configured workspace and location. This workflow records assessments only. It never issues, revokes or rotates certificates. Linux user, group and application grants are outside this scope.

Back up with the current build before upgrading. Apply migrations 015 and 016, update the grants above and deploy the matching access service and web bundle. Existing sources start with scheduling off.

1. Open **Access reviews → All agents**. Choose an active source by numeric ID. Choose daily, weekly, monthly or a custom interval of 1–365 days. **Start review** captures the first snapshot immediately.
2. In **Due**, compare the snapshot time and the most recent heartbeat at that point against the expected source. A signal at least two minutes old is delayed. Missing evidence stays unknown. A current heartbeat alone cannot establish ownership or justify access.
3. Choose **Access expected** and record a confirmation, or flag unknown ownership, unexpected access or missing evidence. The owner decision, reason, snapshot and audit entry commit together. Review the evidence again if the source changed before saving.
4. After flagging a due review, choose **View flagged source** to open that agent directly. To return later, open **Flagged**. Use **Review again** to take a new snapshot before the next scheduled check. A confirmation clears the flag. **History** shows the latest 20 entries for that source. A paused schedule must be restarted to resume reviews.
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

### Read-only identity sources

Open **Access reviews → Directory and local accounts**. The dashboard uses synthetic aliases. In the owner console, choose two approved exports and confirm their source IDs and link authorization. Results stay in the tab. **Needs review** highlights unlinked records, unknown owners, inconsistent account types and uncertain or differing states. A missing record in a partial snapshot is inconclusive. Review both timestamps because the exports may differ in age.

#### Permission and removal checklist

- [ ] Confirm workspace, location, two distinct authorized source IDs, comparison purpose and the permitted identity mapping with the data owner. Use a read-only export role. Do not grant password, key material, mailbox or directory write access.
- [ ] Verify both exports' provenance outside the application. Strip names, email addresses, paths, raw identifiers and authentication data. Keep the private alias map outside Wardstack.
- [ ] Select a directory `.wsd` file and the corresponding local [WSA1 snapshot](#compare-linux-account-snapshots). Approve this pair and choose **Compare accounts**. Changing either file or ID clears the result and approval.
- [ ] After review, select **Clear files** or close the comparison. This invalidates pending reads and discards selections and results. Revoke export permissions and remove retained copies according to the approved retention and hold policy. No scheduled or remote connector is installed.

The [WSD1 reader](../apps/web/src/directorySnapshot.ts) uses the same ASCII, ID, timestamp, completeness and size restrictions as WSA1. Use these comma-separated fields without quoting or spaces.

| Record | Fields in order |
| --- | --- |
| Header | `WSD1`, workspace, location, directory source, local source, UTC timestamp, `complete` or `partial`, exact row count |
| Identity | Identity alias, local account alias or `-` when unlinked, `person` or `service`, `enabled` or `locked` or `unknown`, responsible owner alias or `-` |

Each identity and each supplied local link must be unique. Resolve multi-account relationships outside this one-to-one comparison. Equal numeric aliases alone never establish a link. The file readers validate structure and scope only. They do not authenticate an exporter, store account data on a server, schedule reads or modify access.

### Account history and service ownership

Under **Directory and local accounts**, select **Compare with earlier exports**. Add the preceding WSD1 and WSA1 files and enter 1–64 unique comma-separated group aliases from the approved administrative group list for that local source. Use the same alias mapping and group definitions throughout the interval. Each earlier timestamp must precede its own current export. Confirm all four inputs and mappings together.

Use **Changes** to compare directory owner, local link, type and state alongside local account changes. The two source clocks are independent. A service owner transition describes the directory record only. Administrative group membership and the explicit local admin flag are separate observations. Wardstack never derives effective privileges from group names or membership. A dash means no link or owner was supplied. An unobserved record in partial coverage cannot confirm a removal or addition. Use **Needs review** for current gaps, even if no record changed.

Changing any selection clears results and consent. **Clear files** or closing the panel also discards the earlier selections and group list. The same [permission and removal checklist](#permission-and-removal-checklist) applies to both pairs. No comparison history is retained after clearing.

### Role reconciliation

Open **Access reviews → Application and database roles**. The dashboard uses sample assignments. In the owner console, use three approved and de-identified `.wsr` exports, one per source. Confirm each distinct source ID, review the mapping and choose **Compare roles**. Use **Needs review** for missing records, unknown owners or different assignment paths. Search by exact directory identity alias. Compare timestamps before drawing conclusions.

Use one approved crosswalk to translate people, service identities and responsible owners into stable directory aliases. Translate roles and resources into the corresponding target's namespace before export. Keep the named owner register and source mapping outside Wardstack. Confirm scope, purpose, provenance, simultaneous coverage and removal with the data owners as in the [permission checklist](#permission-and-removal-checklist). Never infer a match from raw numeric IDs in unrelated systems.

| WSR1 record | Comma-separated fields, in order |
| --- | --- |
| Header | `WSR1`, workspace, location, source kind (`Directory`, `Application` or `Database`), directory source ID, application source ID, database source ID, UTC timestamp to seconds, `complete` or `partial`, exact row count |
| Assignment | Directory identity alias, target (`Application` or `Database`), resource alias, role alias, accountable owner alias or `-`, `direct` or `inherited` or `unknown` |

The directory lists expected assignments for both targets. Each target lists its own observed assignments. Provide one row per identity, target, resource and role combination. Resolve duplicate grants before export and use `unknown` for an ambiguous path. Use positive decimal 64-bit unsigned aliases. The [reader](../apps/web/src/roleSnapshot.ts) accepts up to 5,000 rows and 1 MiB per ASCII file. Headers must agree on all source IDs and match the active workspace and location. A missing entry in a partial report is inconclusive. Matching reported assignments cannot establish effective access or policy compliance.

A change to the inputs clears consent and results. **Clear files** or close the panel to discard all inputs and pending results. Comparison runs in the tab without uploads, server history, grant changes or automatic approval.

### Scheduled privilege reviews

Open **Access reviews → User privilege reviews**. The dashboard simulates decisions in memory. The signed-in installation owner can schedule a review of a person's privileges across approved systems. A schedule is keyed by workspace, location, directory source and stable directory identity alias. Confirm permission to retain these aliases separately from the file review. Never enter names or reuse an alias. Wardstack has no server-side directory to verify the alias. Check it against the approved register.

1. Choose **New schedule**. Enter the two IDs, recurrence and time zone. Select daily, weekly, monthly or 1–365 days. The first review is immediately due.
2. In **Due**, compare current evidence using [Role reconciliation](#role-reconciliation) or [Account history](#account-history-and-service-ownership). Confirm expected privileges or flag unexpected access, missing evidence or unknown ownership. The owner assesses evidence separately. No export, name or free text is sent with the decision.
3. **Flagged** retains outstanding follow-up across cancellation and restart. Choose **Review again now** to bring an active flagged schedule forward. Only confirmation clears a flag. **All** includes cancelled schedules. Confirm cancellation before restarting with different settings.
4. **History** opens on the newest retained decisions. Choose **Older** or **Newer** for groups of 20 without changing the schedule list. A page can become empty as older entries expire. The service saves the schedule, prior and next due instants, coded decision and audit event together. Refresh after a conflict or an uncertain save. The schedule never grants or revokes access, fetches evidence or sends external reminders.

**In-app reminders.** The collapsed panel counts all due and flagged schedules for the owner’s location. A due schedule can also have a flag. Cancelled schedules count only if still flagged. Open the panel for the oldest due time and last check. When only flags remain, it opens on **Flagged**. Counts refresh every five minutes while Access reviews is visible, on return and after a save. Use **Refresh** to reload the list. The owner-only request `GET /v1/privilege-reviews?view=summary` accepts no cursor and returns only counts and timestamps.

The server compares UTC instants at read time. Refresh after a due time passes. Future reviews fall at local noon in the selected IANA zone, counted from the decision's local date. Monthly recurrence clamps to the last day of a shorter month. One decision covers a missed interval. The built-in time zone database supports isolated deployments.

**API.** Owner-only `GET /v1/privilege-reviews?view=due` accepts `due`, `flagged` or `all`. Use the returned `next` value as `after` for pages of 25. Supply `history=8/11` for directory 8 and identity 11. When the response has **more**, pass the last returned version string as **before** alongside the same history key. The boundary is exclusive. Do not combine history with view or after. The same path accepts POST with the [owner request requirements](#owner-review-api). Send strings for `directory`, `identity`, `version`, `action` and `reason`. Use version `0` only for creation, otherwise use the current version. Only `start` with reason `scheduled` includes `zone` and `days` (use `-1` for monthly). Other pairs are `cancel/cancelled`, `recheck/follow_up`, `confirm/expected` and `flag` with `unexpected`, `missing_evidence` or `unknown_owner`. Duplicate schedules and stale or invalid transitions return 409.

**Upgrade.** Follow the [retention and backup upgrade](recovery.md#upgrade-to-policy-aware-retention) through migration 046. Privilege history has a separate retention period. Schedule records including cancelled rows persist for version continuity and unresolved follow-up. Approve this storage before enabling the workflow.

### Database audit evidence

Open **Access reviews → Database evidence**. The dashboard uses sample events. The owner console reads approved `.wdb` files in the tab. **Activity** includes attempts and failed operations. **Data changes** includes only successful writes explicitly reported as confirmed by the approved source. A successful query, schema edit, role change or export is never counted as a confirmed row change on its own. Filters overlap. **Needs review** highlights unknown attribution, unconfirmed effects, failures and activity outside the reported policy.

#### Source approval and removal

- [ ] Record the responsible owner, approved workspace, location, source alias, engine, allowed resources, export window and retention period. The reader accepts normalized MySQL and PostgreSQL audit reports. It has no native database driver or network access.
- [ ] Use an approved exporter with a dedicated read-only identity limited to the authorized audit view. Keep it on permitted private networks. Exclude row data, raw queries, credentials, hostnames and personal identifiers. Keep change-stream and administrative access separate.
- [ ] Verify provenance, policy labels, time window and actor, application and resource aliases before opening a report. Preserve unknown attribution. Mark incomplete or filtered coverage as partial when the authorized window has gaps.
- [ ] Select **Clear file** or close the panel. Remove retained copies under the approved policy and any holds. Withdraw exporter access at the source and verify cessation separately. No upload, persistent connection, automatic action or local archive is created.

#### Database audit format

Use ASCII comma-separated fields without quoting. Positive decimal unsigned 64-bit aliases, UTC timestamps to seconds, no more than 5,000 events and 1 MiB per file. The header scope must match the active workspace, location and entered source. The [reader](../apps/web/src/databaseAudit.ts) checks structure and consistency only.

| WDB1 record | Fields in order |
| --- | --- |
| Header | `WDB1`, workspace, location, source, start, end, `complete` or `partial`, row count, `mysql` or `postgresql` |
| Event | Unique event ID, timestamp within the inclusive window, actor, application, resource, operation, outcome, data effect, privilege, policy |

Use `-` for an unknown actor, application or resource and for the resource on sign-in events. Operations are `login`, `read`, `export`, `write`, `schema` and `role`. Outcomes are `success`, `failure` and `unknown`. Report the row data effect as `confirmed`, `none` or `unknown`. Privilege is `standard`, `privileged` or `unknown`. Policy is `expected`, `unexpected` or `unknown`. An empty or partial report cannot establish that no activity occurred.

### Selected table change streams

In **Access reviews → Database evidence → Table changes**, review masked change metadata from an approved source. Keep its export identity, grants and removal separate from the [audit source](#source-approval-and-removal). Provide access only to the approved change feed. No source listener, row values, statement text, credentials or replication controls are part of this review.

Enter the authorized source ID and up to 16 approved table aliases with their last confirmed positions, for example `5:100, 6:0`. Zero means a new stream. Each table requires its own dense, stable sequence for that source. Use a new source alias after a sequence reset. Reconcile up to 16 `.wsc` files in any order, limited to 1 MiB and 5,000 events each, 4 MiB and 10,000 events combined.

| WSC1 record | Comma-separated ASCII fields, in order |
| --- | --- |
| Header | `WSC1`, workspace, location, source, UTC start, UTC end, `complete` or `partial`, row count, table alias, preceding position, last covered position, `masked` |
| Change | Position, UTC timestamp, `insert` or `update` or `delete`, changed column count (0–4,096), schema version alias |

Use UTC timestamps to seconds and unsigned decimal 64-bit positions. Times must fall within the inclusive window ending no later than the browser clock. Events within a batch must increase strictly after the preceding position and stay within the declared end. Only the count of changed columns is accepted. Verify masking upstream.

The [reconciler](../apps/web/src/changeStream.ts) collapses identical overlaps and rejects disagreements. **Ready** stops before the first gap. **Held** includes later events and all new events on a partial stream. Missing, partial or older batches keep the original checkpoint. Schema transitions count adjacent retained positions above the starting checkpoint. Review gaps with the source owner. Supply replacement batches and the same original checkpoint before advancing. Never skip an expired interval without an independently reconciled baseline.

Enter the approved retention period of 1–3,650 days. Expiry uses elapsed 24-hour days from each event. The view discards expired rows on import, at the next expiry and on visibility changes. Keep the clock accurate. This does not delete files on disk. Record confirmed checkpoints in the approved external register for restart. Wardstack does not persist or acknowledge positions at the source. Clear files, change views or close the panel to remove the comparison. Revoke feed permissions and remove copies under the applicable hold and retention policy.

### Sensitive data and export review

Open **Access reviews → Database evidence → Exports**. Review reported classifications, responsible owner aliases and export attempts together. **Alerts** includes source data-loss alerts, completed exports contrary to reported permissions or required protections, and copies reported present at or past their deadline. **Missing evidence** includes unknown attribution, missing policy, unsupported outcomes and incomplete protection or retention evidence. A record can appear in both views.

Use approved `.wdp` metadata only. Follow the [audit source checklist](#source-approval-and-removal) with a separately authorized export of policy and copy status. Keep classifications and owner mappings consistent for the entire window. Split the window when a policy changes. No row values, raw identifiers, destination details or file contents belong in this format. The reader does not inspect data, classify contents, block exports, delete copies or send alerts.

| WDP1 record | Comma-separated ASCII fields, in order |
| --- | --- |
| Header | `WDP1`, workspace, location, source, UTC start, UTC end, `complete` or `partial`, total detail row count |
| Policy | `resource`, resource alias, classification, owner alias or `-`, masking policy, encryption policy, export policy |
| Attempt | `export`, event alias, UTC time, resource alias, actor alias or `-`, outcome, permission, masked, encrypted, UTC copy deadline or `-`, copy status, data-loss result |

Use positive decimal unsigned 64-bit aliases and UTC timestamps to seconds. Each resource policy and event alias must be unique within its record type. Maximum 5,000 detail rows and 1 MiB. An event without a matching policy retains its own evidence. All coded fields accept `unknown` in addition to the values below.

- Classification accepts `public`, `internal`, `sensitive` or `restricted`. Masking and encryption policy accept `required` or `optional`. Export policy accepts `allowed` or `prohibited`.
- Outcome accepts `completed` or `blocked`, permission accepts `approved` or `denied`, and the reported protections accept `yes` or `no`.
- Copy status accepts `present` or `removed`, and data-loss result accepts `alert` or `clear`. A blocked attempt cannot carry a deadline or a present copy. It can still have a source alert.

The [review logic](../apps/web/src/dataProtection.ts) compares the reported copy status to the deadline at the window end. A deadline cannot predate the attempt. Verify current status, holds and exceptions independently before responding. Use **Clear file**, switch views or close the panel to discard results. Apply the approved retention policy to external copies.

### Cloud account evidence

Open **Access reviews → Cloud account evidence**. The dashboard uses synthetic metadata. The owner console reads a normalized AWS report locally. It makes no cloud requests and accepts no provider credentials. A live test account, permissions, connection and removal exercise remain separate work.

1. Confirm the account owner, authorized source, workspace, location, region and resource aliases, baseline version, freshness limit and retention period. Keep the mapping private. Use an approved read-only export limited to the selected configuration, identity and backup metadata. Exclude resource names, customer data, provider identifiers, network addresses and key material.
2. Enter the source and account aliases, maximum evidence age (1–8,760 hours), and a comma-separated list such as `1:5:network, 2:8:backup`. Each entry is an approved region alias, resource alias and profile. Allow up to 100 distinct pairs. A pair has exactly one profile for this review.
3. Review **Expected** for all checks in those profiles. **Drift** means an aligned observation became different under the same baseline. **Differences** also includes changes with unknown history or continuing differences. An exception is a reported claim. Check approval and expiry before relying on it. **Evidence gaps** includes missing or stale coverage, unknown owners or exceptions and unsupported checks. Freshness is evaluated at review time using the browser clock. Reload the file for a new evaluation.
4. Choose **Clear file** or close the panel. Remove external copies according to retention and holds. Withdraw the exporter grant at the source and verify that collection stops. This workflow cannot revoke permissions remotely.

| Profile | Expected checks |
| --- | --- |
| `network` | `network`, `audit` |
| `identity` | `privilege`, `verification`, `audit` |
| `storage` | `storage`, `encryption`, `audit` |
| `backup` | `schedule`, `retention`, `copy`, `recovery`, `encryption` |

Use an ASCII `.wcl` file, up to 1 MiB and 5,000 rows. Use positive unsigned 64-bit decimal aliases and UTC timestamps to seconds. The [reader](../apps/web/src/cloudEvidence.ts) rejects repeated or out-of-scope checks, inconsistent times and future windows. It fills in missing checks from the approved profile. Verify report provenance independently.

| WCL1 record | Comma-separated fields, in order |
| --- | --- |
| Header | `WCL1`, workspace, location, source, UTC start, UTC end, `complete` or `partial`, row count, `aws`, account alias |
| Observation | Region alias, resource alias, check, observation time, current result, previous result, risk owner alias or `-`, reported exception (`yes`, `no` or `unknown`) |

Results are `aligned`, `different`, `unknown` or `unsupported`. Use `unknown` for a previous result if baselines or resources are incomparable. No unreported control, successful restore or effective authorization is inferred.

### Cloud assessment guidance

In **Cloud account evidence**, expand **Review guidance** on any check, including a missing check. The [Wardstack guidance catalog](../apps/web/src/cloudGuidance.ts) pairs stable local IDs with the evidence to request and the responsible review. Version 1 covers network and audit (CLD-01–02), identity (03–04), storage and encryption (05–06), and backup and recovery (07–10). These are internal review prompts. They do not certify compliance or change a resource.

The [cloud reader](#cloud-account-evidence) accepts WCL1 without review details. To include them, use `WCL2` in the header and append six fields to every observation. Keep the same account, region, resource, check and observation time. File and scope limits are unchanged.

| Appended field | Meaning |
| --- | --- |
| Evidence alias | Reference in the approved evidence register |
| Remediation | `open`, `planned`, `completed` or `unknown` |
| Remediation time | UTC deadline for a plan, actual UTC completion time for completed work, otherwise `-` |
| Exception alias, reviewer alias, UTC expiry | Required together for a reported exception. Otherwise use three `-` fields. The reviewer must differ from the named risk owner. |

**Follow-up** shows overdue plans, expired exceptions, differences without a plan or documented exception, and completions without a later fresh aligned observation. Exception expiry and plan deadlines use the review instant. A later aligned observation is supporting evidence only. An exception never changes the source result. Compare the external evidence, owner and approval record before making a decision. The browser cannot authenticate reviewers, establish independence from aliases, close a ticket or approve a waiver. Reopen the export for updated time checks.

### Backup and restore evidence

Open **Access reviews → Cloud account evidence → Restore evidence**. Use a de-identified summary from the [private drill worksheet](recovery.md#record-a-recovery-drill). Enter the report source, a comma-separated list of up to 100 unique expected source aliases and the agreed limits in seconds for backup age, recovery point gap and full service recovery (0–31,536,000). Never select an archive, raw receipt, database dump or key. Verify all source evidence separately.

| WBR1 record | Comma-separated fields, in order |
| --- | --- |
| Header | `WBR1`, workspace, location, report source, UTC start, UTC end, `complete` or `partial`, row count, worksheet reference alias, interruption, committed restore, verified reopening, reliable clock order, isolated target, database consistency, application consistency |
| Source | Expected source alias, copy alias, backup snapshot time, last continuously recovered pre-interruption observation, copy verified, independent copy, encrypted copy |

Use positive decimal unsigned 64-bit aliases, ASCII, at most 1 MiB, UTC times to seconds and `yes`, `no` or `unknown` for checks. Use `-` for unavailable exercise times or a missing copy alias and snapshot time. Keep all observations in the stated window. Choose one pre-interruption copy per source. For a backup-only review, omit the three exercise times and recovered observations with `-` and mark unperformed checks unknown. Missing rows remain visible. Partial coverage, clock warnings, missing copies or incomplete consistency evidence prevent a complete assessment.

The [comparison](../apps/web/src/restoreEvidence.ts) evaluates backup age at interruption or window end. It measures data loss from the last confirmed continuous observation to interruption. Recovery time runs until verified reopening, including service checks and retries. Limits are inclusive. When reliable clock order is unconfirmed, timing results remain unknown. Resolve missing or conflicting evidence with the recovery owner. No automatic verification, restoration or reopening occurs. Clear the file, switch views or close the panel after review. Keep source evidence under the approved custody and retention rules.

### Permission change previews

In **Access reviews → Application and database roles**, select **Preview change** on an observed assignment. Confirm the workspace, location, directory, identity, target, resource, role and owner against the [role comparison](#role-reconciliation). Every preview is local. No permission, account, approval record or history entry changes.

- Compare a hypothetical 15-minute suspension with removal of the selected grant. A separate authorized restoration would be required after removal. Other paths may still provide access.
- A partial directory or target report, future timestamp, unresolved owner or path conflict, unknown owner or indirect grant puts the preview on hold. For a missing directory assignment, check authorization and the exact source version independently.
- Review the external decision for this action, scope, duration and version. Use private register aliases only. The reviewer must differ from the requester, owner and affected identity. The [preview](../apps/web/src/PermissionPreview.tsx) checks the supplied aliases and reported decision. It cannot establish identity, independence, approval validity or effective rights.
- Confirm protection status, another verified administrator, service continuity, current evidence, absence of conflicting changes, and a recovery plan with a verification window. Leave uncertain checks blank. **Check proposal** lists missing safeguards. Never use this result as authorization.
- Changing the action clears the checklist. Editing answers invalidates the result. **Cancel preview**, Escape within the preview, changing the selected records or closing the comparison discards the local review. The preview expires after five minutes. A new review requires rechecking current evidence. Withdraw external proposals separately.

Execution, rollback, last-admin verification, service continuity checks and actual approval separation require independently approved operational work. No change or recovery commands are generated.

## Mobile emergency access preview

Open **Access reviews → Mobile emergency access** on the sample dashboard. A fictional registered duty phone with a verified reviewer and private connection can display the sample site's active and critical incident counts for 60 seconds. The example exposes no evidence, names, tokens, decisions or exports. Changing scenarios, hiding the page, closing the panel, losing connectivity or selecting **Revoke sample phone** closes the view. Local revocation lasts across panel changes until **Reset example** or page reload. The browser timer demonstrates a design choice only.

This component lives in the sample entry point. The owner console has no emergency endpoint. A working device enrollment for ordinary inventory access confers no emergency privileges.

Before production consideration, require the following evidence.

1. A separately approved device and operator with minimal location scope, private connectivity, recent passkey verification, a device-bound key where available, and a short server-enforced deadline. Check authority on every read and fail closed on uncertainty.
2. A server-side revocation path that immediately denies new reads, ends active access and invalidates pending approvals. Record grants, denials, expiry and revocation in the audit history. Exclude sensitive content from caches, notifications and logs.
3. A lost-device exercise with independent revocation, review of recent access, verified removal and fresh enrollment for any replacement. Keep offline access disabled. Confirm retirement of old credentials and privacy of app switching and lock screens on supported devices.
4. Any future consequential request needs a separate signed, scoped approval design and independent review. This preview has no action channel.

### Compare Linux account snapshots

Open **Access reviews → Compare Linux accounts**. The sample dashboard shows a built-in example. The owner console accepts two approved, de-identified files from the same source. Choose the earlier snapshot first, then the later one. Results appear automatically. **New admins** filters to confirmed additions or a change from no admin rights to admin rights. **Clear files** and closing the comparison discard the selected inputs and results.

Files stay in the tab. The comparison never submits decisions, changes grants or writes to history. It trusts the labels in the files and cannot authenticate who exported them. Check provenance separately. The console checks that workspace and location IDs match the active owner scope and that both files name the same source. Agent permission schedules are independent of this comparison.

Use the following compact format only with approved synthetic or anonymized data. Do not provide system account files, names, email addresses, key material, commands or paths. Keep the mapping from stable numeric aliases to accounts and groups separate and private. Never reuse an alias for another account.

| Record | Fields in order |
| --- | --- |
| Header | `WSA1`, workspace ID, location ID, source ID, UTC timestamp to seconds, `complete` or `partial`, exact row count |
| Account | Account alias, `person` or `service`, `enabled` or `locked` or `unknown`, admin rights `yes` or `no` or `unknown`, key count, group aliases separated by `|` or `-` for none |

Use a local `.wsa` file for each snapshot. Fields are comma-separated ASCII without quoting or spaces. Each ID is a positive unsigned 64-bit decimal integer without leading zeros. Timestamps use years 2000–2099. Each file may contain up to 5,000 unique accounts and 1 MiB, with up to 64 distinct groups and a key count of 0–9999 per account. Supply complete group lists and known key counts for included accounts. Omit records with incomplete membership or key counts and mark the snapshot partial.

An earlier example for workspace 1, location 1 and source 12 follows.

```text
WSA1,1,1,12,2026-12-21T09:00:00Z,complete,2
101,person,enabled,no,1,2
202,service,enabled,no,1,8
```

The later file below reports new administrator access for account 101. The missing account 202 has unknown status because the later file is partial.

```text
WSA1,1,1,12,2026-12-28T09:00:00Z,partial,1
101,person,enabled,yes,2,2|9
```

Review the difference against the approved change record. Equal key counts cannot establish whether a key was replaced. Browser comparison remains independent of the scheduled review queue.

### Schedule Linux account snapshots

The owner can schedule reviews of approved, de-identified WSA1 exports. This reads prepared local files. Wardstack does not sign in to hosts, read operating system account databases or generate exports. The owner must verify the publisher and keep account and group aliases stable. A file fingerprint identifies identical bytes and cannot authenticate the publisher.

1. Back up before upgrading. Apply migrations 022 and 023, update the access and [archive grants](recovery.md#database-access) and deploy the matching access, web and archive builds. Existing sources start with scheduling off.
2. Set `WARDSTACK_ACCOUNT_DIR` to a dedicated private directory outside the website and repository. For example, use `/etc/wardstack/access/account-exports` under the existing read-only Compose mount. Use mode 0700 for the directory and 0600 for regular files, readable by the access identity. Protect the parent directory. Publish exports atomically. Do not use links, device files or network mounts.
3. For source 12, publish `12.wsa` in the [format above](#compare-linux-account-snapshots). Match all three scope IDs. The export must be no more than 24 hours old, no later than the database clock and newer than the last accepted export on this schedule.
4. Open **Access reviews → Account snapshots**. Enter the source ID, choose **Open source**, select daily, weekly or every 30 days and choose **Approve schedule**. Verify with the owner passkey. Only an active enrolled source is eligible. Inventory operators have no access to this queue.
5. The next scheduler pass attempts a baseline. Preserve the exact accepted bytes as `12.previous.wsa` before publishing the next `12.wsa`. Keep the last accepted file across failed attempts. The access service never writes to this directory. Manage file expiry separately.
6. Open **Pending** and review **Evidence**. **Decision** records one final owner assessment, either **Mark reviewed** or **Flag for follow-up**. View flags under **Flagged** or select a source for history. A decision leaves Linux accounts and agent permissions unchanged.

The service checks up to ten due sources per minute. It advances from the due time and skips missed intervals after downtime. A missing, invalid or stale export creates a review entry without replacing the baseline. If the previous file is absent or differs from the last accepted bytes, the service records a comparison gap and uses the current export as a new baseline. Partial exports never establish that an omitted account was removed or newly added. Review unknown status and admin counts separately. Run the local comparison with the original pair for individual differences.

**Pause schedule** requires the owner passkey and works with intake disabled. Changing cadence starts a new baseline. Changing the configured directory path suspends matching until the owner approves the new path or restores the original configuration. Certificate rotation, revocation and archive restore disable scheduling. Review the publisher before reapproval.

The owner API lists pending captures at `GET /v1/account-reviews`. Select `view=scheduled`, `view=follow_up` or `source=12` for other lists. Pass the returned `next` as `before` for another page of up to 20. Decisions use `POST /v1/account-reviews` with string `id`, string `source` and `decision` of `reviewed` or `follow_up`. Schedule updates use the passkey ceremony with action `accounts.schedule`, string source and version, and numeric days (0 pauses). Refresh after a conflict.

### Buffer samples on Linux

Use a dedicated unprivileged account. Synchronize the agent, controller and database clocks. Without queue settings or flags, the agent continues to send a single minimal heartbeat with bounded retries.

1. Set WARDSTACK_SPOOL_DIR to an absolute, private directory with mode 0700 on a local filesystem. Set WARDSTACK_SPOOL_KEY to a separate private file path outside that directory. Keep both outside the checkout.
2. Run `bin/agent -init-spool-key` once as the agent account. Preserve the key separately. Losing it makes the queue unreadable.
3. Run `bin/agent -watch` for one sample per minute. Choose any combination of the [inventory flags](#compare-linux-inventory) approved for this agent. Omit `-watch` to collect once. Each sample reports the previous pending count and cumulative quarantine and refusal counts.
4. Stop the agent before running `bin/agent -status` to check counts or `bin/agent -flush` to replay up to 64 pending items. Repeat until pending is zero. Drain before planned certificate rotation and use a new directory for the new certificate. Preserve any undrained directory with its original credentials under restricted access.

The queue stores AES-256-GCM encrypted payloads bound to the certificate and sequence number. File metadata, record counts and reason codes remain visible locally. Only one process can open the file. It is capped at 128 MiB and 10,080 pending samples. A full queue counts refusals and continues trying to drain. Disk write failures require operator attention.

Each cycle sends a newly queued sample first, then works through older entries within a 64-attempt, 40-second budget. Acknowledgment follows database commit or confirmation of an identical prior event. Unavailable services, rate limits and authorization failures leave samples pending. Invalid payloads, conflicts and failed payload authentication go to local quarantine. The most recent 128 rejected records are retained. The controller accepts samples up to seven days old with up to five seconds of forward clock skew. For an otherwise valid buffered sample more than five and at most 30 seconds ahead, the controller returns HTTP 503 and a 30-second retry hint. The agent keeps the sample pending for its next cycle. Beyond 30 seconds the sample enters quarantine. Check clock synchronization on both systems when deferrals recur.

### Review reporting gaps and event history

The controller checks for missing signals every ten seconds in batches of up to 100 openings and 100 closures. A source without a baseline remains unknown. A gap opens when the check finds an active source at least two minutes behind. The recorded opening is the detection time. Brief interruptions between checks may go unrecorded. Fresh observations, rotation and revocation resolve gaps. Use `bin/coverage -workspace 1 -location 1 -gaps` for up to 100 rows and `-after` with the last gap ID to continue.

The following read endpoints use the configured workspace and location. Each requires an active owner session. The preview dashboard does not call them.

- `GET /v1/events` returns events received in the past day, newest first. Optional parameters are `source`, `limit` (1–100, default 50), `from` inclusive and `to` exclusive (RFC 3339, up to seven days). Use `?cursor=` with the returned `next` value alone to continue the same snapshot. Only events committed by the upgraded controller have a revision and appear here. Earlier rows remain in MySQL. Each result includes an `event_id` for lookup in the [normalized timeline](#event-timeline).
- `GET /v1/stream` sends a server-sent `refresh` event with the latest revision as its ID. Fetch a new first page on refresh. Reconnect with `Last-Event-ID` after disconnect. Streams recheck the session every three seconds, close after one minute and share eight slots.

### Event timeline

Open **Event timeline** in the owner console to browse retained activity across the configured workspace and location. Choose a period and combine event type, outcome and review risk. Enter a numeric source and press Enter to narrow the scope. In **Search event summaries**, type a label such as `access denied`. Results refresh after a short pause. Expand a row for the risk explanation, UTC timestamps and evidence. **Clear filters** returns to the last day.

Use **Copy event ID** and paste the reference into **Source or event ID**. Press Enter to open that record and its related evidence directly. **Back to results** restores the previous filters and page. The same records may have expired in the meantime.

Before deployment, [back up](recovery.md) with the installed build and grant migration permissions on `account_snapshots` and `incident_steps` as well as the other tables above. Apply migrations through 046. Migrations 032–035 add indexes for time and source lookups. Allow time and disk space for index creation. Deploy the matching console, access service and archive tool. The timeline uses existing owner-service read grants. Inventory operators have no access.

#### Review risk

Risk describes the urgency of reviewing one observation. Incident priority, acknowledgement, notification routing and relationship confidence remain independent. A successful receipt can still show a high backlog. An individual denial can warrant review before a group reaches the detection threshold.

| Risk | Activity |
| --- | --- |
| High | Reporting gap opening, failed delivery or a fresh queue of at least 8,064 items |
| Medium | Fresh queue of 60–8,063 items, denied access or enrollment, flagged review, follow-up, partial or unsuccessful account snapshot, or delivery scheduled for retry |
| Low | Fresh queue below 60, reporting resumed, successful login or enrollment, complete baseline or comparison, or accepted delivery |
| Unknown | Missing or stale queue reading, future observation, administrative record without a rating, pending authentication, rotation or revocation closing a gap, interrupted delivery or an unknown code |

A fresh queue reading has an observation time at or before receipt and less than 120 seconds old. Low risk only describes this event. Overall service health requires other evidence.

#### Normalized event API

`GET /v1/events/normalized` returns an `events` array and an optional `next` cursor. The endpoint reads existing records in a read-only transaction. It adds no collectors, duplicate event store or separate retention schedule. Each record uses Wardstack schema version 1. The schema is local to Wardstack.

| Type | Evidence and recording time | Interpretation |
| --- | --- | --- |
| `heartbeat` | Heartbeat revision at receipt | Includes the observation time and any pending queue count. Only revisioned heartbeats are included. Receipt does not establish host health. |
| `gap.opened` | Gap ID at detection | Reporting stopped. Check the last signal and rule version. |
| `gap.closed` | Same gap ID at closure | Reporting resumed, the certificate rotated or the source was revoked. Only renewed reporting counts as recovery. |
| `access.audit` | Audit ID at operation time | Includes owner and operator activity, enrollment, access decisions and review actions. Unrecognized operations become `other`. A started authentication is pending. |
| `accounts.snapshot` | Snapshot ID at capture | Shows the capture result and available observation time. Missing, incomplete and invalid inputs are distinct from a successful comparison. |
| `notification.finished` | Attempt ID at recorded finish | Shows the related incident, route kind and attempt. Acceptance confirms handoff only. In-flight attempts remain in delivery history. |

- All records include `version`, `id`, `workspace`, `location`, `type`, `recorded_at`, `action`, `outcome`, `risk` and `evidence`. Identifiers are decimal strings except for the compound event ID. `source` is absent for location-wide activity. `observed_at` appears only when the original observation time is known. The outcome vocabulary is `success`, `failure`, `attention`, `pending`, `recorded` and `unknown`.
- Use `type`, `source`, `from` inclusive, `to` exclusive and `limit` from 1 to 100. Defaults are 24 hours and 50 records. Use RFC 3339 timestamps spanning at most seven days. Time filters use server recording time. Filtering by source excludes events without that source, including delivery attempts.
- Include one optional `outcome` from the vocabulary above and one optional `risk` of `high`, `medium`, `low` or `unknown`. All filters must match. The same [risk rules](#review-risk) apply to lists, exact lookups and related events.
- Use `q` for 1–48 printable ASCII characters with at least one non-space character. Matching ignores case and surrounding spaces. It checks the fixed type code, action code and displayed type and action text. Punctuation is literal. Unknown audit operations appear only as `other`. Search does not inspect raw journal text, account names, destinations, evidence values or unapproved fields. Use public labels only in request URLs.
- A request such as `GET /v1/events/normalized?type=access.audit&risk=medium&outcome=failure&q=access%20denied` finds individual access denials. Results are filtered before each source limit. Each parameter can appear once. Exact IDs and cursors reject additional list filters.
- Pass `cursor` alone to continue. The cursor is bound to the owner session, installation and original filters. Refresh from page one after upgrading to 1.33b because earlier cursors are incompatible. Ordering is newest recording first, then type ascending and numeric evidence key descending. Each page is internally consistent. The window and heartbeat revision ceiling stay fixed between pages. Other records may commit late or expire. Refresh the first page for current results. The heartbeat stream does not cover all timeline changes.
- Use `GET /v1/events/normalized?id=ws1:1:2:gap.opened:315` for a single retained event in workspace 1 and location 2. IDs combine version, scope, type and evidence key. The server validates the configured scope and owner session for every lookup. Invalid requests return 400 and missing or expired evidence returns 404. An event ID grants no access.
- `evidence.collection` and `evidence.key` identify the retained row within the scope. The key is the receipt revision for heartbeats and the row ID for the other types. A gap opening and closure have distinct event IDs. An account capture and its audit operation are separate records. Count incidents separately from events. The timeline omits credentials, certificate digests, account aliases, operator names and notification destinations.

#### Related events

Expand an event to see its evidence and **Related events**. Expand a match to inspect its original record or copy its ID. Related records can fall outside the current search filters, including a different source in the same location. This view never changes a case, sends a notification or starts a response.

Add `&related=1` to an exact ID lookup, for example `GET /v1/events/normalized?id=ws1:1:2:gap.opened:315&related=1`. Lists and cursors omit relationships. The optional `related` object contains `version` (1), `matches` and `limited`. Each match supplies a `rule`, `confidence`, normalized `event` and, for incident links, the decimal string `incident`. The owner service uses the same read transaction, workspace, location and heartbeat revision limit for the selected event and its matches.

| Rule | Confidence | Matching evidence |
| --- | --- | --- |
| `same_gap` | High | Opening and closure share the gap ID and source. A closure can also reflect revocation or rotation. |
| `same_incident` | High | Completed attempts share the incident ID. They can use different delivery routes. |
| `gap_case` | High | An attempt belongs to the version 1 gap incident with that source and exact opening time. |
| `backlog_case` | Medium | A heartbeat matches the delivery’s version 1 backlog incident in the same source and UTC hour, within its first and last hits. The queue has at least 60 items and the observation is newer than 120 seconds before receipt. |
| `denial_case` | Medium | An access or enrollment denial falls within the recorded hits of the delivery’s version 1 five-minute UTC incident bucket. This groups activity across the location. |
| `reporting_resumed` | Medium | The same source's heartbeat arrived up to 10 seconds before a reporting closure. Observation time is at or before receipt and less than 120 seconds before closure. |
| `account_capture` | Medium | The same source logged an account capture within 30 seconds following a snapshot. |
| `nearby_gaps` | Low | Two distinct sources have gap detections at most 60 seconds apart with the same rule version. Delayed processing can group unrelated gaps. |

Confidence describes the strength of a relationship. It gives no probability of an attack or common cause. Incident windows can grow after a delivery. Each rule returns up to four newest matches, with `limited` set when more exist. Results exclude the selected ID and duplicates. Stronger matches appear first, followed by timeline order within each level. Matches are recomputed from retained evidence and can disappear after expiry. An empty array means no retained record met these rules.

### Source reporting history

As an owner, open **Inventory history**, enter a source ID and select **View inventory**. The open reporting gap appears first, even if it began more than 24 hours ago. Otherwise you see the most recent closure from the past 24 hours. Expand **Earlier gaps** for the remaining records. **Refresh inventory** and the existing scheduled rechecks update this view.

The last report is the source baseline captured before the gap. The [controller](#review-reporting-gaps-and-event-history) records the opening when it detects the gap. The displayed duration runs from detection to closure or lookup. It does not measure service downtime. A delayed heartbeat can arrive while a gap remains open.

| Closure | Interpretation |
| --- | --- |
| Reporting resumed | The controller recorded a fresh signal. Check the latest report for current status. |
| Certificate rotated | The old credential stopped identifying this enrollment. Check for a new report. |
| Access revoked | Revocation ended monitoring under that credential. The closure gives no evidence of recovery. |

The owner response to `GET /v1/inventory?source=3` can include `reporting.gaps` and `reporting.limited`. The controller's stored records are scoped by workspace, location and source. Up to ten rows include the open gap first, then closures by descending close time and ID. Each has `last_seen` and `opened_at`. A closed gap adds `closed_at` and its recorded `resolution` (`reporting`, `rotated` or `revoked`). A true `limited` means more closures matched. This limit is independent of receipt and configuration limits.

An empty list cannot establish continuous coverage. A source may lack a baseline, brief interruptions may escape detection and older records can expire. A failed or timed-out gap lookup leaves the rest of inventory available and omits `reporting`. Older access builds also omit it. Operators never receive this field.

Deploy the access service and web bundle together. The lookup uses the existing [incident grants](incidents.md#run-detection-in-an-isolated-installation) for `signal_gaps` and the source indexes from migration 032. No new migration, permission, agent change or retention change is required. Rolling back the view leaves stored gaps untouched.

#### Reporting gap evidence

Select **Gap opened** or **Gap closed** in [Reporting history](#source-reporting-history) to inspect that event without leaving inventory. The opening includes the last report before detection. A closure shows the recorded reason. Use **Copy event ID** to look up the same record in the [event timeline](#event-timeline). An open gap has only an opening record.

The owner inventory response supplies `opening_event_id` and, for closed gaps, `closure_event_id`. Both reference the same retained gap. Expanding a row requests only that event through `GET /v1/events/normalized?id=…`. The service checks the owner session and installation scope on every read. The console checks the source, transition, timestamp and evidence reference before showing the result. No event copy is stored.

Refreshing inventory also refreshes expanded evidence. A gap that closes gains a closure row on the next lookup. Collapsing the record or switching sources cancels the pending read. If retention removed a gap after the inventory lookup, refresh inventory to see the remaining records. A session expiry clears the selection and requires sign-in.

Deploy matching access and web builds. An older service can supply gap times without event references. The console then keeps the timestamps visible and marks the records unavailable. No new migration, grant, collection or retention setting is needed.

### Collector health

In **Inventory history**, choose a source and select **View inventory**. The owner sees **Collector health** alongside capacity readings. Use **Refresh inventory** or the existing minute recheck to update the snapshot. No new polling or agent settings are required. Inventory viewer and reviewer sessions omit the collector fields.

**Observed** is the agent timestamp. **Received** is the controller timestamp for that same observation. **Delivery lag** includes buffering and clock differences. A recently received observation can already be stale. Timestamps that imply negative delay or future readings trigger **Check clocks**. When an older observation arrives later, a separate receipt note explains the sequence.

| Counter | Meaning | What to check |
| --- | --- | --- |
| Pending | Samples waiting immediately before this heartbeat entered the queue | At 60 or more, inspect delivery and queue capacity. A negative change means fewer pending samples. |
| Refused | Cumulative samples the full queue could not accept | A rise indicates missed intake. Check the [agent queue](#buffer-samples-on-linux). |
| Quarantined | Cumulative samples set aside after rejection or failed local validation | Check agent logs, clock synchronization and reading permissions. The count includes entries no longer in local quarantine. |

Changes compare the two newest observations in the receipt window. Tied observation times, incomplete receipt windows, clock inconsistencies and missing fields prevent a reliable comparison. Missing counts appear as a dash with **Missing**. A lower cumulative count is a **Possible reset**. No rate or loss total is inferred. **Recent report** describes freshness at lookup. It cannot establish agent integrity or independent evidence of complete delivery.

The optional owner-only `collector` field on `GET /v1/inventory?source=3` contains `limited`, `samples` and optionally `newer_receipt_at`. The existing query covers up to 2,048 receipts in the preceding 24 hours, ordered for display by observation time then revision. Zero receipts yield an empty array. An exceeded receipt limit returns one candidate observation and marks the window partial. The separate 50-version display limit does not truncate the counter comparison. Each sample includes `revision`, `observed_at` and `received_at`. The optional counters are `pending` as a number and `refused` and `quarantined` as decimal strings to preserve unsigned 64-bit totals. Stale observations are at least two minutes old.

Deploy the access service and console together to show the panel. An older access build omits it. The existing heartbeat grants and retention policy apply. This view adds no database migration, extra collection, alerts or automatic actions.

### Reading coverage

Open **Inventory history**, enter a source ID and select **View inventory**. Owners and operators with inventory access can compare **Approved now** with **Latest report**. This table uses the existing 24-hour lookup. Delivery counters remain owner-only.

| What you see | What to check |
| --- | --- |
| Yes with Missing or Partial | Check the indicated agent flag and the next report. CPU needs both architecture and logical count. Memory and queue disk each need total and available space. Partial means only one value was retained. |
| No with a reading | The source may have reported before approval changed. The current setting cannot establish permission at the time of that observation. |
| Unknown approval or No report | An unavailable source setting differs from an explicit denial. No report means the lookup found no retained heartbeat in the window. |
| Stale, Check clock or Unconfirmed | Check observation time and delivery. A recent receipt can carry an old reading. The receipt limit can leave newer observations outside the comparison. |
| Invalid | Check the reported pair. Zero available space is valid. A zero total or more available space than total is invalid. |

The optional `coverage` object in `GET /v1/inventory?source=3` describes the newest observation in the bounded receipt window. Its decimal string `revision` matches the first version's `latest_revision`. The `cpu`, `memory` and `spool` fields each report `present`, `missing`, `partial` or `invalid`. A complete pair takes its display status from `freshness`. In priority order, `clock` means over five seconds ahead at lookup, `limited` means more than 2,048 receipts, `stale` means at least two minutes old and `recent` covers the rest. The 50-version display limit alone does not affect freshness. The separate `readings` mask describes current approval. Zero disables all three optional readings.

There is no coverage object without a report. An older service can also omit it, in which case the new console shows unknown coverage alongside existing values. Deploy or roll back the console and access service together. No new grants, migration, collection or changes to assessment decisions are required. These readings come from the agent and cannot independently confirm host state.

### Compare Linux inventory

Under **Inventory history**, enter the source ID and open **Assessment**. CPU-01 compares reported architecture and CPU count with a reference. MEM-01 and DISK-01 compare available space against the service threshold. Expand a result for its evidence, affected resource, owner, confidence and verification steps. Partial, missing and stale readings cannot establish recovery.

**Recheck every minute** schedules up to ten additional lookups while the page is visible. It pauses in a hidden tab and stops on error. Changing source or leaving the view clears the CPU reference. Reopening a source rebuilds memory and queue disk comparisons from retained heartbeats. The timer cannot replace unattended collection.

Open **Inventory history** in the owner console, enter a source ID and select **View inventory**. The result shows the latest observation, capacity readings and any CPU change. Expand **Snapshot history** for supporting revisions and timestamps. Use **Refresh inventory** for a new assessment. Results describe the time of lookup.

Before upgrading, [back up](recovery.md) with the installed build. Apply migrations through 046, update the source grants and grant access to `account_snapshots`, `management_operators` and `inventory_decisions` as listed above and in the [recovery guide](recovery.md#database-access), then deploy the matching controller, access service, web bundle and archive tool. Update agents last. Older controllers reject the new fields and can cause samples to enter quarantine. Existing agents can continue sending their original payloads. Existing heartbeat grants and retention cover the new fields.

With the [encrypted queue configured](#buffer-samples-on-linux), each reading is independently optional. For example, `bin/agent -watch -memory -spool-space` reports capacity once per minute with CPU inventory disabled.

| Flag | Reading | Interpretation |
| --- | --- | --- |
| `-inventory` | Linux architecture and logical CPUs available to the process | Process limits can affect the count |
| `-memory` | Total and available memory from Linux MemTotal and MemAvailable | Host readings can differ from container limits |
| `-spool-space` | Total and available space on the filesystem holding the agent queue | Reflects space available to unprivileged processes on that volume. The queue has a separate size limit |

Capacity values are rounded down to whole MiB. Only aggregate values are sent. Paths, mount lists and raw memory records stay local. A disabled or unreadable metric is omitted. Zero available space is a valid reading. If the queue cannot write a sample, check the agent locally and review reporting gaps.

The read-only assessment marks a fresh reading **Low** when less than 10% is available and **OK** otherwise. Check memory or volume use on the indicated agent before taking action. **Stale** means the observation is at least two minutes old. Missing readings and observations more than five seconds ahead of the service clock remain **Unknown**. **Incomplete** means the sample limit prevented confirmation of the latest reading. No result triggers a change or sends a notification.

`GET /v1/inventory?source=3` returns `source`, `versions`, `partial`, `prior_capacity`, `assessment` and `decisions` for one source in the owner’s scope. The service orders up to 2,048 receipts from the last 24 hours by observation time, breaking ties by revision. A buffered observation can predate that window. With no receipts, the version list is empty. Earlier decisions can still appear. Consecutive samples with the same CPU fields and capacity totals form one version. Missing fields break continuity. Changes in availability alone leave the version intact.

Expand **Available memory** or **Queue disk** to see the latest three groups of earlier results, newest first. Each group shows its most recent reading, UTC observation time and revision. **Resolved** means a failure was followed by a pass. **Regressed** means a failure returned after a pass within the available sequence. **Ongoing** means consecutive failures. Missing readings, tied timestamps and intervals of two minutes or more break the comparison.

`prior_capacity` contains up to ten observations before the latest, including those within the same configuration version. Each entry has a string `revision`, `observed_at` and the available capacity fields. The array is empty when the receipt limit is exceeded. Historical results use the current threshold. They expire with the evidence window and can change with delayed delivery. Only an explicit owner decision saves an assessment.

Each version includes the first and last observation times, sample count, first `revision` and `latest_revision`. Capacity figures come from the last observation. Use `/v1/events` for individual readings. Either the sample limit or the 50-version limit sets `partial` when data is omitted. The version limit alone leaves the newest reading intact.

#### Record an inventory decision

As the installation owner or an inventory reviewer, choose **Record decision** on a fresh, complete inventory window. **Mark reviewed** records that you inspected the results. **Flag for follow-up** records that more work is needed. Neither choice changes the source, opens a case or sends mail. Missing metrics remain unknown. The sample dashboard has no save action.

**Decision history** shows up to 20 unexpired decisions per source, newest first. Each preserves the decision, the original CPU, memory and queue disk outcomes, individual rule versions, the capacity threshold, UTC observation and decision times, expiry, the evidence revision and any CPU reference revision. Decisions can outlive the underlying samples. The service keeps references instead of copying raw readings. A later rule change or delayed sample leaves a saved result unchanged.

The owner or reviewer sends `POST /v1/inventory/decisions` with the standard console headers. Include string IDs `source`, `revision` and, for a measured CPU comparison, `reference_revision`. Supply `decision` (`reviewed` or `follow_up`), `threshold_percent` and the displayed `cpu_version`, `memory_version`, `spool_version`, `cpu_result`, `memory_result` and `spool_result`. The service recomputes these values in the configured workspace and location. It accepts one decision per source revision and writes an audit entry in the same transaction.

Refresh inventory after a conflict (HTTP 409) or an uncertain save. Check the latest reading and history before deciding again. An inactive source cannot accept new decisions. [Retention and holds](recovery.md#preview-retention) govern deletion.

See [local notification delivery](notifications.md) for the optional worker, owner status report and [private webhook](notifications.md#private-webhook). See [detection and incident review](incidents.md) for detector and owner grants. See [retention, exports and recovery](recovery.md) for dedicated accounts, hold controls and the restore drill. Retention runs on demand. Monitor database growth. Production installation, external identity providers, a distributed session store and tamper-resistant audit evidence remain future work.

## Package and install on Linux

This experimental amd64 package targets Debian-family systems with systemd or Linux Docker Engine and Compose. It includes ten commands, owner web assets, notices, five service units and a versioned Compose file. MySQL Community 8.4, DNS, certificates, system accounts and private configuration are managed separately. Use an isolated installation. The package contains no customer data, signing key or dashboard entry point. Installation does not initialize MySQL, start services or enable response execution.

### Build and sign

Use a clean build host with Go 1.27, Node 24, npm 11, Bash, binutils, OpenSSL 3, coreutils and dpkg. Build from reviewed source with the pinned dependencies available. The preparation step may need the package registries. Run the following from the checkout and choose a new version for each build.

```sh
version=0.1.1
mkdir -p out
(cd apps/web && npm ci --ignore-scripts && npm run build)
go mod download
node deploy/stage.mjs "out/stage-$version"
bash deploy/package.sh "$version" "out/stage-$version" out
deb="out/wardstack_${version}_amd64.deb"
dpkg-deb --contents "$deb"
```

Review the artifact, notices, source availability obligations and release provenance before signing. Keep the signing key on a separate trusted signing system. The following example uses an externally provisioned P-256 key. Transfer the package and detached signature together. Never take the trusted public key, expected version or verifier from untrusted release media.

```sh
openssl dgst -sha256 -sign "$SIGNING_KEY" -out "$deb.sig" "$deb"
bash deploy/release.sh verify "$version" "$deb" "$TRUSTED_PUBLIC_KEY"
```

Use a reviewed, locally protected copy of `deploy/release.sh` on the offline host. Set `version`, `deb` and `TRUSTED_PUBLIC_KEY` to the approved version, local package and independently provisioned public key. The verifier checks the signature over a private copy before reading package metadata. It also checks the name, architecture and expected version. The signature authenticates the package. Approval of a release version and key rotation remain operator responsibilities. See the [OpenSSL signature reference](https://docs.openssl.org/3.5/man1/openssl-dgst/).

### Native services

Run the following on the authorized target with administrative privileges. Prepare or update the configuration before starting any service.

```sh
bash deploy/release.sh install "$version" "$deb" "$TRUSTED_PUBLIC_KEY"
systemd-sysusers /usr/lib/sysusers.d/wardstack.conf
systemctl daemon-reload
systemd-analyze verify /usr/lib/systemd/system/wardstack-*.service
```

Commands are in `/usr/lib/wardstack/bin`. Each daemon runs as `wardstack-<role>`. Give each role its own `/etc/wardstack/<role>/service.env` and only the files it needs. Keep the directory root-managed with traverse access for that role. Keep credential files regular, owned by the role and mode 0600. Use plain `NAME=value` lines with absolute paths, no inline secrets, shell expansion or quotes. The agent needs a persistent private directory at `/var/lib/wardstack-agent` with mode 0700. Store the spool key separately.

| Role | Profile | Container UID and GID | Memory and CPU ceiling | Configuration |
| --- | --- | --- | --- | --- |
| access | core | 65001 | 512 MiB, 1 CPU | [Owner settings](#start-the-owner-console) and access database role. The web directory is supplied. |
| control-plane | core | 65002 | 256 MiB, 1 CPU | Ingestion database role, listener, server certificate and key, agent CA and approved agent network |
| detect | core | 65003 | 128 MiB, half a CPU | [Detector grants](incidents.md#run-detection-in-an-isolated-installation) and scope IDs |
| notify | mail | 65004 | 128 MiB, half a CPU | [Notification settings and grants](notifications.md), scope IDs and an approved SMTP relay, private webhook receiver or both |
| agent | agent | 65005 | 128 MiB, quarter CPU | [Enrolled agent](#enroll-an-agent), controller address and [queue settings](#buffer-samples-on-linux) |
| migrate | maintenance | 65006 | 128 MiB, half a CPU in Compose | Dedicated migration role. Run explicitly, never as a daemon. |
| notify-check | monitoring | 65007 | 128 MiB, half a CPU in Compose | [Reader settings](notifications.md#provision-the-monitoring-reader), scope IDs and threshold. Runs once. |
| delivery-alert | delivery-alerts | 65008 | 128 MiB, half a CPU in Compose | Optional [alert sender](notifications.md#independent-failure-alerts) with a separate receiver identity and private writable state. Runs once. |
| delivery-alert-status | alert-status | 65008 | 128 MiB, half a CPU in Compose | [Offline inspection](#inspect-alert-state-in-compose) under the sender identity with only a read-only state mount. |

The native package provides the `wardstack-notify-check` system user through the sysusers step above. Configure your supervisor to run [the delivery check](notifications.md#read-only-delivery-check) as that user with only `/etc/wardstack/notify-check/service.env` and its files. Use the installed binary at `/usr/lib/wardstack/bin/notify`. The package installs no schedule for the check. Capture its JSON and exit status together.

For independent alerts, use the separate `wardstack-delivery-alert` system user with its own `/etc/wardstack/delivery-alert/service.env`. Give it a private persistent state directory such as `/var/lib/wardstack-delivery-alert` with mode 0700. Have the trusted supervisor pass the check result to `/usr/lib/wardstack/bin/delivery-alert` under that identity. Keep database credentials, worker files and access to the container runtime out of the sender environment.

Native service units and Compose profiles set a 64-task limit, 1,024 file descriptors and no core dumps per service. These are initial limits for rehearsal. Measure CPU, queue growth, memory pressure, latencies and restart counts before selecting production values. Budget for MySQL separately.

1. Prepare the database and [role grants](#prepare-an-installation). Back up an existing installation before migrating. Run `/usr/lib/wardstack/bin/migrate` with only its dedicated settings.
2. Initialize vault and setup files as the access identity using the [owner procedure](#start-the-owner-console). Set `WARDSTACK_WORKSPACE` and `WARDSTACK_LOCATION` consistently in access, detect and notify environments. Start `systemctl start wardstack-access wardstack-control-plane wardstack-detect` and verify the owner origin and enrollment listener.
3. Enroll the agent and initialize its spool key as the agent identity. Start `systemctl start wardstack-agent`. The default collects a minute heartbeat. Add only approved inventory flags through an agent unit override replacing `ExecStart`. Start `wardstack-notify` separately after a delivery drill with isolated receivers. Enable boot startup only after validation.

### Compose services

For Compose, extract the same verified package into a new directory. Use a private, trusted Docker host. Each service uses a numeric non-root identity, read-only root, dropped capabilities and bounded logs. The agent and alert sender each mount private writable state. Verify that the listed IDs are suitable on the host and adapt ownership to any user namespace mapping. Networked services use host networking to preserve private listener addresses and the source networks used by Wardstack. Restrict host interfaces and egress independently. The alert status profile disables networking. See [Compose service settings](https://docs.docker.com/reference/compose-file/services/).

```sh
bash deploy/release.sh extract "$version" "$deb" "$TRUSTED_PUBLIC_KEY"
cd "wardstack-$version/usr/lib/wardstack"
docker build --pull=false --network=none -t "wardstack:$version" .
export WARDSTACK_WORKSPACE=1 WARDSTACK_LOCATION=2
docker compose --profile core config --quiet
```

Use the approved scope IDs in the invoking environment. Compose uses these for the access service and worker arguments. Each service reads its own `service.env` from the role directory. Compose must support raw env files and non-creating bind mounts. Set `WARDSTACK_CONFIG` and `WARDSTACK_AGENT_STATE` to change the host roots. Paths inside containers stay under `/etc/wardstack/<role>` and `/var/lib/wardstack-agent`. Missing directories must be provisioned before startup. Use the extracted commands under the matching identities for initial key creation, setup and enrollment. Only the selected profiles need credentials.

```sh
docker compose --profile maintenance run --rm --no-deps migrate
docker compose --profile core up -d --pull never
# After enrollment and queue initialization on the agent host
docker compose --profile agent up -d --pull never
```

For an optional [delivery check](notifications.md#read-only-delivery-check), prepare `notify-check/service.env` and the reader files under the configuration root. Set the approved scope IDs in both that file and the invoking environment. Run the following from the extracted application directory. The profile mounts only the reader directory, fixes `-check` in the entrypoint and disables restarts. Preserve the exit status and treat missing JSON as unavailable, including when Compose fails to start.

```sh
docker compose --profile monitoring run --rm --no-deps -T notify-check
```

To opt into [independent alerts](notifications.md#independent-failure-alerts), prepare `delivery-alert/service.env` and the receiver files under the configuration root. Prepare the writable host state directory at `/var/lib/wardstack-delivery-alert` or override the host path with `WARDSTACK_ALERT_STATE`. Inside the container the path stays fixed. Use an isolated receiver for rehearsal. The following example **can send a real alert**. Run it only from an approved supervisor. The default sender command displays help.

```sh
check_exit=0
reading=$(docker compose --profile monitoring run --rm --no-deps -T notify-check) || check_exit=$?
printf '%s\n' "$reading" | docker compose --profile delivery-alerts run --rm --no-deps -T \
  delivery-alert -send -check-exit "$check_exit"
```

Preserve the sender exit status. Give each invocation time to finish before starting another. Neither profile starts the notification worker.

Start the core services first. Verify the owner HTTPS endpoint and check the controller logs before starting the agent. If the controller is unavailable at startup, the agent can keep the first sample pending until its next minute tick. Confirm delivery with the coverage reader or owner inventory. A running container alone does not confirm that the sample arrived.

The `mail` profile runs the notification worker for both SMTP and private webhooks. Use `--profile mail` only with approved destinations. For webhooks, set the matching workspace and location IDs in `notify/service.env` as well as in the Compose environment. Mount the issuer, client certificate and private key under `/etc/wardstack/notify` for the worker. Avoid starting all profiles at once. Build solely from the extracted application directory. The image starts from scratch and contains the packaged output. The repository root is excluded from Docker builds. Protect the local image store and record the built image ID.

#### Inspect alert state in Compose

Use the packaged `alert-status` profile to [inspect the last local episode](notifications.md#inspect-local-alert-status). It runs as the sender UID with networking disabled and only the state directory mounted read-only. It skips the sender's environment file and credential mount.

Set `WARDSTACK_WORKSPACE`, `WARDSTACK_LOCATION` and `WARDSTACK_ALERT_ADDR` in the invoking environment. Match the sender's `WARDSTACK_DELIVERY_FAILURE_MINUTES` if it differs from 60. Use the sender's host path for `WARDSTACK_ALERT_STATE` if it differs from `/var/lib/wardstack-delivery-alert`.

```sh
docker compose --profile alert-status run --rm --no-deps -T delivery-alert-status
```

The host directory must already exist. A failed mount can prevent the command from producing JSON. For native installations, set the same values including the absolute state path and run `/usr/lib/wardstack/bin/delivery-alert -status` as `wardstack-delivery-alert`.

### Staged offline upgrade review

Build `go build -o bin/rollout ./cmd/rollout` on Linux. Use trusted local tools, the matching protected copy of [release.sh](../deploy/release.sh) and independently approved public keys, expected versions and digests. Keep the site plan separate from removable media. Provide absolute paths. The Linux reviewer invokes only **verify-digest**, which reports SHA-256 for the same private copy that passed the signature, identity, version and architecture checks.

```sh
bin/rollout "$VERIFIER" "$version" "$deb" "$TRUSTED_PUBLIC_KEY" \
  "$previous_version" "$previous_deb" "$PREVIOUS_PUBLIC_KEY" < "$PRIVATE_PLAN"
```

Require approval for any trust rotation. Keep both detached signatures beside the corresponding files with the .sig suffix. The candidate version must be newer than the fallback. Use three numeric version components without leading zeros. Keep the trusted verifier and execution environment under operator control. A valid package alone does not authorize installation.

Prepare one WUP1 plan for all affected sites, one row per positive numeric site alias. Use up to 256 sites and 64 KiB in total, with consecutive stages beginning at one. Use lowercase hexadecimal SHA-256 values. No column labels, quoting or spaces.

```text
WUP1,siteCount,currentStage,candidateDigest,fallbackDigest
site,stage,state,backupVerified,queuesReconciled,recoveryVerified,schema
```

Start with a small isolated stage. Earlier sites require verified status, current sites require prepared status and later sites must remain waiting. A failed site blocks progress. Backup, queue and recovery fields accept yes, no or unknown. Earlier and current sites require yes for all three, with evidence kept separately. Mark schema as compatible, restore or unknown. Unknown blocks earlier and current sites. Restore means the prior package requires a matching empty-target recovery and verified backup. A binary downgrade alone is unsafe for that site.

Inspect the blocked site aliases and reasons. Nonzero exit stops review, including a signature or digest mismatch, missing site declaration or invalid stage. A successful review checks only the supplied plan. Reconcile against the inventory and obtain independent authorization. Verify media again during installation. Record service, owner, queue and delivery evidence after each stage, and halt on any discrepancy. Keep the plan and evidence private. This command cannot upgrade, restore or roll back a site.

### Verify, upgrade and roll back

Check service logs for startup failures and repeated restarts. Verify the HTTPS name and certificate with the configured trust root. Confirm access setup or sign-in, the enrolled source ID, a fresh heartbeat and a successful detector pass. Use the [coverage reader](#enroll-an-agent) or owner inventory to confirm receipt. With the agent stopped, verify pending, quarantined and refused counts using `agent -status`. Preserve state across restarts. A running process alone is insufficient evidence of delivery.

Before upgrading, verify both packages and preserve the previous image ID, configuration, encrypted backup, vault key, certificates and queue. Stop affected services, including the optional notification worker, before changing binaries. Drain queues where possible. Use the new package and migrate once with the dedicated account. Start the controller and owner service before newer agents. Repeat the checks above before enabling delivery.

If verification fails, stop the affected services. With a compatible schema, use `bash deploy/release.sh rollback "$previous_version" "$previous_deb" "$TRUSTED_PUBLIC_KEY"`, reload systemd and restore matching configuration. Compose operators can extract and rebuild the previous signed package or select the retained verified image with its matching Compose file. Recreate only the selected services. A package downgrade cannot reverse schema changes. If the schema changed, use the [matching backup and empty-target recovery procedure](recovery.md) before restarting the earlier version. Reconcile pending notifications, queue state and any events since the backup before resuming delivery.
