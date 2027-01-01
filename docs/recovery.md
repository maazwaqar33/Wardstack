# Retention, exports and recovery

Use `bin/archive` from a trusted Linux operator account in the isolated installation. Build it with the [other commands](integrations.md#prepare-an-installation). The preview dashboard stays on synthetic data. These operations run only when invoked.

## Single-node capacity review

Build `go build -o bin/capacity ./cmd/capacity`. Run `bin/capacity < "$PRIVATE_SUMMARY"` offline against an approved aggregate report. No database, host collector, benchmark runner or traffic generator is involved. Output is a JSON assessment for one workload on one installation. Keep input and output private. Exit status zero means a report was generated.

Set the workload alias, observation period, minimum offered requests per minute and resource ceilings **before** collecting results. Keep a separate record of the hardware allocation, version, data volume, location mix, operator concurrency, cost, recovery objectives, retention and measurement method. Compare native and Compose only on equivalent workloads. Capture peaks, steady operation, backlog drainage and recovery in separate windows. Include failed attempts in offered counts and latency. Inspect individual minutes rather than averaging percentiles.

Use ordinary decimal integers without signs, whitespace or leading zeros. Supply one header followed by ordered completed minute rows. No column labels or optional fields. The first two fields in the header are literal WCB1 and one of native, compose or kubernetes.

```text
WCB1,method,workload,startUnixSeconds,minutes,minRequests,maxP95Ms,maxCpuBp,maxMemoryMiB,maxQueue,maxGrowthKiB,maxNetworkKiB,maxFailureBp
workload,minuteUnixSeconds,requests,failed,p95Ms,peakCpuBp,peakMemoryMiB,peakQueue,growthKiB,networkKiB
```

Minute starts use UTC epoch seconds divisible by 60. Report 1–44,640 minutes, at most 12 MiB and 12 digits per number. Use a positive workload alias, rate, latency limit, CPU limit and memory limit. CPU is the share of allocated capacity in basis points (10,000 means 100%). Report queue peak in items, nonnegative disk growth and combined network traffic per minute. Failure basis points round up. Omit missing or idle minutes. Do not interpolate. Repeated, unordered, out-of-window or mixed-workload rows invalidate the input. At least one row is required.

- `insufficient_coverage` means missing minutes or inadequate offered load. Review visible breaches separately.
- `review_single_node_pressure` means at least one measured ceiling was exceeded. Inspect the first zero-based minute offset, worst value and breach frequency. Repeat after correcting local bottlenecks.
- `within_reported_targets` covers only the declared window and submitted measurements. It cannot establish workload representativeness or a supported installation size.

Record sustained evidence and a concrete unmet capacity or resilience objective before proposing distribution. Document simpler alternatives and the cost of recovery. A short package trial or a completed report alone cannot authorize a topology change.

## Disconnected delivery reconciliation

Build `go build -o bin/reconcile ./cmd/reconcile`. Run `bin/reconcile < "$PRIVATE_MANIFEST"` on the trusted operator host. Use approved, de-identified queue and receiver manifests for the same observation window. The command cannot access agent storage or issue acknowledgments. Agent status counts alone are insufficient. No automatic manifest publisher or inter-site transport is included.

Use WQR1 with plain unsigned decimal fields and no header labels, quoting, leading zeros or spaces. Choose one workspace and a positive window alias. Declare each stream before its observations. Replace the final line's first field with sent, pending, quarantined or receipt.

```text
WQR1,workspace,window,numberOfStreams
queue,workspace,window,location,source,generation,firstSequence,expectedCount,refusedCount
state,workspace,window,location,source,generation,sequence,eventAlias
```

- Use positive numeric aliases. Change generation after a queue reset or enrollment rotation. Supply the expected contiguous sequence range independently of observed rows. Report refused attempts outside the sequence range. Zero expected items requires at least one refusal.
- For each sequence, provide exactly one final sender state (sent, pending or quarantined) and any observed receiver receipts. Use the same private event-and-revision mapping on both sides across all sites. Never supply credentials, real event identifiers, payloads or hostnames.
- Maximum 8 MiB, 256 streams, 50,000 expected items and 150,256 lines after the header. Invalid structure, undeclared streams, out-of-range sequences and mixed workspace or window values reject the report. Observation order within declared streams is immaterial.

Only sent plus a matching receipt counts as acknowledged. The contiguous count stops at the first unresolved sequence even when newer observations arrived first. Missing evidence, confirmations still pending at the sender, quarantined rows, refused additions and conflicting aliases require review. A reused alias across sequences, duplicate sender states or a receipt for a quarantined item is a conflict. Repeated matching receipts are counted separately and never advance coverage twice. Compare the declared streams with the independent site inventory. A successful exit indicates that the report was produced. Inspect `review_required` before deciding how to investigate. Never delete or resend a sample on this evidence alone.

## Failover recovery objectives

Use the [same reconciliation command](#disconnected-delivery-reconciliation) with WQR2 when an approved drill has a known interruption time and agreed targets. Include the full expected range of **pre-interruption** observations for each affected stream, with independently established continuity up to the first sequence. Keep post-interruption activity separate. Use the [drill worksheet](#record-a-recovery-drill) for approvals, delivery safety and the return to primary.

```text
WQR2,workspace,window,numberOfStreams,interruptedAt,reopenedAt,rtoSeconds,rpoSeconds,clocksConfirmed
queue,workspace,window,location,source,generation,firstSequence,expectedCount,refusedCount
state,workspace,window,location,source,generation,sequence,eventAlias,observedAt
receipt,workspace,window,location,source,generation,sequence,eventAlias
```

Use the WQR1 limits and aliases. Replace state with sent, pending or quarantined. Times are UTC Unix seconds from 2000 onward. Use zero for a missing observation or unverified reopening. Set clocksConfirmed to 1 only if clocks and baseline continuity are confirmed, otherwise 0. Target zero is a real objective.

- Recovery time measures interruption to independently verified reopening. No reopening, clock uncertainty or reversed order leaves it unknown.
- Each recovery point gap measures the end of the acknowledged contiguous prefix to interruption. A missing timestamp within the prefix, uncertain or decreasing times, post-interruption prefix entries, refusals or an empty prefix leave it unknown. Later receipts cannot bridge a gap.
- Unknown and over-target results require review. A target can be met while late, duplicate or unresolved records still require investigation. The report cannot establish that failover was safe, that duplicate effects were suppressed or that every site was included.

During later exercises, preserve evidence from primary and standby, time the isolation and restart, and verify the same manifests after returning to primary. Retain independent evidence of data consistency, duplicate suppression and approvals before closing the drill.

## Deployment cost comparison

Use `bin/capacity compare "$NATIVE" "$COMPOSE"` with two private regular files. Optionally add `"$KUBERNETES"` as the third file if a measured orchestration candidate exists. Each file starts with this additional line followed by its full [WCB1 capacity report](#single-node-capacity-review).

```text
WCC1,currency,infrastructure,storage,network,labor,other,operatorMinutes
```

Use the same three uppercase currency letters and minor unit convention for each run. Supply full-window amounts in integral minor units, each up to 12 digits. Include allocated platform overhead, storage and backup charges, traffic, cost of operator time and other attributable costs such as licensing. Report combined operator minutes separately. Labor already includes their cost. Avoid double counting bundled charges. Zero means a verified zero allocation. If an allocation is missing, defer the comparison. Keep invoices, labor rates, deployment details and cost allocation evidence private.

Use the same positive workload alias, replay schedule, application version, hardware budget, duration, service targets, retention and accounting rules. Capture runs in separate windows if necessary. For a Helm-managed installation use the kubernetes method and record the packaging method separately.

The report rejects differing scopes, durations, targets, methods in the wrong order or mixed currencies. It displays the submitted totals but leaves the signed difference from native null for missing coverage, different minute-by-minute offered loads or exceeded service targets. A negative difference indicates a lower submitted cost for that window only. Independently compare recovery, operator workload and maintenance before making an architecture decision. The command neither estimates costs nor installs infrastructure.

## Enterprise acceptance plan

Use this release review after the [module checks](progress.md#module-testing-order). A build, a synthetic preview and an approved deployment provide different evidence. Keep site records, private manifests, exercise scripts, screenshots containing operational data and approval records outside the repository. Link only the sanitized decision and remaining limitations from the [phase exit review](progress.md#phase-exit-review).

### Evidence for a decision

Record the following once per candidate and repeat affected reviews after a change.

| Record | Required detail |
| --- | --- |
| Candidate | Commit, package and image digests, verified origin, operating systems, migration range, configuration revision, previous working release |
| Scope | Approved test environment, location aliases, included features, disabled integrations, roles, reviewer and service owner |
| Result | Pre-agreed objective, method, workload and duration, observed value with units, missing intervals and independent evidence reference |
| Exceptions | Failed or unverified behavior, impact, mitigation, responsible owner, due date, retest revision and decision authority |
| Decision | Hold or approve the specific scope, record when and by whom, define rollback triggers and name the support contact |

### Release review order

| Area | Evidence needed before sign-off | Hold the release when |
| --- | --- | --- |
| Installation and data | [Migration procedure](integrations.md#prepare-an-installation), matching service versions, isolated upgrade and empty-target recovery with counts and holds reconciled | A schema, grant, backup or recovery mismatch remains |
| Permissions and privacy | [Device and role boundaries](integrations.md#team-roles-and-management-devices), data minimization, deletion, operator separation and [audit continuity](#scoped-audit-checkpoints) | Unapproved data is captured, access persists after revocation, or evidence cannot be reconciled |
| Operator workflows | Complete incident, assignment, delivery and recovery tasks by keyboard, assistive technology and touch. Compare steps, elapsed time, errors, focus return and cancellation against the same baseline | A critical task is inaccessible or loses decisions, scope or required confirmation |
| Performance and cost | [Single-node coverage](#single-node-capacity-review) and [matched deployment results](#deployment-cost-comparison) with CPU, memory, queue, storage, latency, failure and cost targets | Measurements are incomplete, targets are missed or the proposed distribution has no demonstrated need |
| Continuity | [Queue reconciliation](#disconnected-delivery-reconciliation), [recovery objectives](#failover-recovery-objectives), isolated failover, safe return and [delivery checks](notifications.md#recovery-limits) | Unknown source coverage, inconsistent state, duplicate effects or unresolved delivery uncertainty remains |
| Offline change | [Stage review](integrations.md#staged-offline-upgrade-review), verified fallback, trust rotation, interrupted update and restored service | A site lacks an independently verified package, rollback path or prior-stage decision |
| Platform coverage | [Windows validation](integrations.md#windows-agent-packaging) and [mobile device loss](integrations.md#mobile-emergency-access-preview) only for platforms proposed for support | An unsigned candidate or fictional access scenario is the only evidence for a proposed platform |
| Support | Named on-call owner and escalation path, approved diagnostic fields, redaction, known limits, supported versions, license notices and a handover rehearsal with a second operator | The receiving operator cannot identify a failure, escalate or recover without developer-only material |

A hold applies to the proposed release scope. Keep optional capabilities disabled unless separately approved. Before widening a rollout, reconcile the prior site's results with the approved inventory and recheck the recovery plan. An acceptance record alone never enables a data source, mobile access or response execution.

## Restoring duplicate incident groups

From migrations 041–042, backups include scoped links and reciprocal history. Restore with the matching build. Restore checks the group limit of 20 duplicates and rejects nested links, cycles and self-links. Each case retains its own closing date. Expiring either endpoint removes the current link. Expiring a primary leaves surviving members independent. The surviving case keeps its own decision history, including the other ID and reviewed version, until its own expiry. Linking does not copy observations or extend retention.

## Restoring assigned incidents

From migrations 038–040 onward the archive contains assigned operator names, permission generation references and decision history, including the owner's name. Protect this material with the same retention and access controls as other case evidence. The archive omits the directory permission itself. Restored operator accounts are revoked, and restored assignments are inactive. After device enrollment, explicitly allow assigned summaries and review each inactive case before assigning it again. An incident's history expires with its parent case.

## Database access

Use the private TLS settings in the installation guide. Point `WARDSTACK_DB_PASSWORD_FILE` at the credential for the selected operation. Restrict each account to its operator host. Database roles span locations, so give them only to trusted operators. The workspace and location flags select data within that authority.

| Account | Grants in the wardstack schema |
| --- | --- |
| wardstack_retention | SELECT and DELETE on heartbeats, signal_gaps, incidents, review_history, privilege_history, account_snapshots and inventory_decisions. SELECT, INSERT and DELETE on access_audit. SELECT, INSERT and UPDATE on retention_state. |
| wardstack_export | SELECT on workspace_id, location_id, source_id, event_id, received_at and observed_at in heartbeats. SELECT and INSERT on access_audit. |
| wardstack_backup | SELECT on wardstack_schema, sources, heartbeats, signal_clock, signal_gaps, incidents, incident_links, notification_recipients, notification_attempts, notification_escalations, notification_webhooks, incident_steps, review_history, privilege_reviews, privilege_history, account_snapshots, inventory_decisions and retention_state. SELECT on workspace_id, location_id, operator_name, inventory_role, revision and revoked_at in management_operators. SELECT on singleton, revision and protected_record in installation_owner. SELECT and INSERT on access_audit. |
| wardstack_restore | On a fresh recovery target only, SELECT across the schema. INSERT on installation_owner, management_operators, sources, retention_state, signal_clock, heartbeats, signal_gaps, incidents, incident_links, notification_recipients, notification_attempts, notification_escalations, notification_webhooks, incident_steps, review_history, privilege_reviews, privilege_history, account_snapshots, inventory_decisions and access_audit. DELETE on heartbeats, signal_gaps, incidents, review_history, privilege_history, account_snapshots, inventory_decisions and access_audit for expiry during recovery. Remove this account after the drill. |

Backups and restores have installation-wide audit entries at workspace and location zero. Export, hold and deletion entries use the selected location. The audit records an approved archive creation before publication. Keep the successful command receipt as evidence of the completed file.

## Preview retention

In **Manage access**, open **Retention preview & storage**. The owner can see the location hold, policy version, retention periods, cutoff times and eligible counts in a single request. Refresh after any change. The read-only `GET /v1/retention` endpoint takes no parameters. It uses the signed-in owner and configured workspace and location. It returns `policy`, `as_of`, `cutoffs`, `counts`, `more`, `database`, `archive` and `agents`. The panel refreshes every minute while open and visible. The console displays local times. The archive command and API use UTC.

| Category | Default days | Eligibility clock |
| --- | ---: | --- |
| `heartbeats` | 14 | Receipt of a heartbeat and associated inventory |
| `signal_gaps` | 90 | Gap closure |
| `incidents` | 90 | Resolution or dismissal, including dependent decisions, links and delivery rows |
| `review_history` | 180 | Change to an agent review |
| `privilege_history` | 180 | Change to a user privilege review |
| `account_snapshots` | 90 | Capture, including the decision on that snapshot |
| `inventory_decisions` | 180 | Stored expiry, set when each decision is saved |
| `access_audit` | 180 | Location audit operation |

Use the offline retention account to inspect one location. The following examples use workspace 1 and location 1. Confirm the scope before making changes.

```sh
bin/archive -workspace 1 -location 1 retention
```

Only records strictly older than the cutoff qualify. Counts cover the next 500 eligible parent rows per category, including rows currently protected by a hold. The preview checks one extra row. Exactly 500 displays as `500`. The console shows `500+` when at least 501 qualify. In both the API and the offline preview, including a proposed policy, `more` flags these categories and `counts` stays capped at 500. Active cases, open gaps, source registrations and installation-wide audit entries are excluded. A hold blocks physical removal. A preview is a snapshot of eligibility, so time and incoming data can change counts before a batch runs.

### Storage pressure

Deploy matching access, web and archive builds with the [1.34a schema and grants](#upgrade-to-policy-aware-retention). There is no additional migration. Warnings appear in the owner preview. They never change a hold, remove records or initiate a backup.

| Reading | Warning | Critical | Freshness |
| --- | --- | --- | --- |
| Database or approved queue filesystem | Below 10% free | Below 5% free | Five minutes for the database, two for queue disks |
| Archive destination | Below 10% free or at most 512 MiB available | Below 5% free | Five minutes |
| Pending samples per agent | At least 60 | At least 8,064 | Two minutes |

The agent summary is a separate read with a two-second limit. It uses the latest observation for each active source in the configured location up to the preview time. If it fails, `agents` is null and the retention preview remains available. Queue disk readings require explicit collection approval. The panel lists up to three source IDs per problem and flags partial coverage above 10,000 sources, ordered by ID. Check agent delivery and the controller if pending counts grow. Check collection approval and the latest heartbeat for unknown readings. Zero available space is critical. Stale measurements lose their numeric values.

#### Enable host readings

1. Create a dedicated local directory outside the repository and web root for one workspace and location. Set mode 0700 and protect its parents. Set `WARDSTACK_STORAGE_DIR` to its absolute path for access, for example `/etc/wardstack/access/storage` under the read-only Compose mount. Restart access after configuring or replacing the directory. Leave it unset to keep both host readings off.
2. Choose an existing directory on each intended Linux filesystem. Confirm the correct mount is present before each reading. A missing mount can expose the underlying filesystem. The command measures available space on the whole filesystem, including shared usage. It requires no database login, archive key or file contents.
3. For local publication, set the same directory for the trusted publisher with write access. Use your scheduler to run the appropriate command every minute with the correct IDs and directories. The example uses workspace 1 and location 1.

```sh
bin/archive -workspace 1 -location 1 -kind database -volume /srv/mysql -publish storage
bin/archive -workspace 1 -location 1 -kind archive -volume /srv/backups -publish storage
```

For separate hosts, omit `-publish` on each host and transfer only the resulting line through an authenticated private channel. The fields are `WSS1 workspace location kind unix_seconds total_mib available_mib` with single spaces and a final LF. The line contains no host name or path. It carries no signature. Restrict write access to the trusted publisher. Atomically replace `database.wss` or `archive.wss` with a regular mode 0600 file readable by access. Keep database files and backups off the access host.

**Missing** means the expected file is absent. For **Unknown**, check scope, permissions, format and clock synchronization. For **Stale**, check scheduling and delivery. Confirm available space before the next write, especially when the archive destination has less than a full backup plus overhead. Provision space while a hold is active. Review retention separately and follow the manual approval process for any removal.

### Change retention periods

Use one `-set category=days` per category. Omitted periods stay unchanged. Choose whole days from 1 to 3,650, with a minimum of 8 for heartbeats to protect the seven-day replay window. Duplicate categories, unknown names, unchanged proposals and values outside the bounds are rejected.

```sh
bin/archive -workspace 1 -location 1 \
  -set heartbeats=30 -set account_snapshots=120 retention
```

Compare `policy.days`, `counts` and `cutoffs` with the corresponding fields under `proposed`. Both previews share one database snapshot and clock. To save an approved proposal, use the current `policy.version` as `VERSION` and repeat those settings. The proposed version is only a forecast.

```sh
bin/archive -workspace 1 -location 1 \
  -set heartbeats=30 -set account_snapshots=120 -version "$VERSION" -apply retention
```

This saves the policy and records `retention.policy` in one transaction. Keep the receipt with the previous and new settings. No records are deleted. Policy and hold changes advance the location version. A stale version requires a fresh preview. To revert a setting, preview and save its previous value at the new version. Increasing a period cannot recover removed data.

A shorter period can immediately change the account history visible for review and which prior snapshot is available for comparison. Choose a period longer than the capture interval if comparison is required. Other retained evidence can remain available until the removal batch runs. Inventory decisions keep their stored expiry even if their policy changes. Expired decisions leave inventory history even if a hold preserves the rows. Evidence references can outlive heartbeats.

### Hold or remove records

Use a separate command to place a hold. A new hold can be placed without waiting for a preview.

```sh
bin/archive -workspace 1 -location 1 -hold on -apply retention
```

To release an approved hold, preview again and supply the active version with `-hold off -version "$VERSION" -apply retention`. A hold change never deletes records. Release preserves the age of retained data. Review the eligible counts and the new version before considering deletion.

For an approved removal batch only, use the current version from a fresh preview. The policy version checks for intervening policy or hold edits. It does not identify a fixed list of rows or prevent repeats of a deletion command.

```sh
bin/archive -workspace 1 -location 1 -delete -version "$VERSION" -apply retention
```

The command checks the hold under lock. It commits the batch, existing counters and audit entry together. Each invocation can remove another batch. After an uncertain result, reconcile the audit entry and preview again before continuing. There is no background deletion or backup rotation. Manage exported files, backup media and installation audit history separately.

### Upgrade to policy-aware retention

Stop old retention jobs and back up with the installed build. Apply [migrations through 046 and the access grants](integrations.md#prepare-an-installation). Existing settings start at version 1 with the defaults above. Existing holds and counters stay in place. Deploy matching access, web and archive builds together. Retire older archive commands before editing a policy because they use fixed periods. Replace any old `-apply retention` deletion invocation with the explicit reviewed batch workflow above. The previous invocation now fails closed. Restore older backups with their corresponding build first.

Migrations 044–046 add [user privilege schedules](integrations.md#scheduled-privilege-reviews), decision history and a separate history period. Update the archive grants above. Existing periods and holds stay in force. The new period defaults to 180 days. Review the setting before the first removal batch. Backups retain schedules and history, including cancelled schedules and outstanding flags. Only history expires under this category. Reconcile aliases with the approved directory before resuming owner decisions after a restore.

Scheduled account history contains scope, schedule revision, timestamps, cadence, aggregate counts, file fingerprint, outcome and owner decision. The account review queue follows the current snapshot period. Location holds prevent physical deletion during retention and restore. The archive preserves summary history and the schedule revision. Active file intake settings, WSA1 files and alias mappings are excluded. [Reapprove schedules](integrations.md#schedule-linux-account-snapshots) after source enrollment and publisher review.

### Privilege review recovery

Backup, offline verification and restore check the scope and alias numbers, version, approved time zone format, cadence, flag, UTC timestamps and decision fields. Keep the build and time zone database that match the backup. Historical deadlines are preserved as recorded.

Before retention runs, restore checks decisions against the schedule and adjacent retained revisions in the same transaction. It rejects future revisions, conflicting current state, broken due-time links and invalid flag or cadence changes between adjacent decisions. Older records may have expired. An offline verification alone does not establish these relationships. If restore rejects a backup, preserve the original and receipt, check the matching build and recover to a fresh isolated target from a known good copy.

## Set up the archive keys

Use private directories outside the checkout, owned by the operator with mode 0700. Use absolute paths, a local filesystem supporting hard links and mode 0600 for files. Use separate recipients for disaster recovery and for sharing reviewed exports.

On the recovery machine, set `WARDSTACK_ARCHIVE_IDENTITY` to a new private file. Run `bin/archive keygen` with a private umask. Only the public age recipient is printed. Use `bin/archive recipient` to retrieve it again. Store the identity under independent custody. The owner vault key must also be protected separately.

Transfer the verified public recipient to the writer as a one-line file named by `WARDSTACK_ARCHIVE_RECIPIENT`. The writer needs no archive identity. Retain the JSON receipt, including the SHA-256 digest, in a trusted record separate from the encrypted file. Anyone with the public recipient can create ciphertext. A digest supplied alongside an untrusted file cannot establish its origin.

## Export selected history

Choose `events` or `audit`. Use an inclusive start and exclusive end, RFC 3339 timestamps with at most microsecond precision and a range of up to seven days.

```sh
bin/archive -workspace 1 -location 1 -kind events \
  -from "$START" -to "$END" -file "$EXPORT_DIR/events.age" export
```

Decrypt with an age client supporting hybrid identities in a controlled environment. The first JSON line contains the scope and window. Subsequent lines contain the source ID when present and a UTC timestamp. Events include observation time. Audit rows include an allowlisted operation or `other`. Source IDs can identify equipment inside the installation. Review the recipient and scope before sharing.

Exports stop at 100,000 rows. Split larger windows. All archive outputs require a new `.age` filename and are capped at 512 MiB. Commands have a 15-minute deadline. A crash can leave an encrypted `.pending.age.*` file. Never use it as a completed backup.

## Scoped audit checkpoints

Use `bin/archive` with the existing `wardstack_export` role on a trusted operator host. Choose a closed, settled period of up to seven days within retention. Record the purpose, operator, authorized scope and custody of the output. Use successive non-overlapping periods and keep the index and original digests in an independently controlled register. Cover gaps explicitly. No scheduled process is installed.

```sh
bin/archive -workspace "$WORKSPACE" -location "$LOCATION" -from "$START" -to "$END" checkpoint-audit
bin/archive -workspace "$WORKSPACE" -location "$LOCATION" -from "$START" -to "$END" -sha256 "$TRUSTED_DIGEST" compare-audit
```

The v1 SHA-256 input includes the normalized UTC scope and half-open interval, ordered audit IDs, timestamps, exact operations, nullable source and operator values and row count. This includes entries with no source. Each comparison reads a fresh repeatable snapshot limited to 100,000 rows. The tool returns only scope, digest, count and result. Check the count even when zero. Split larger intervals. A database audit write must commit for checkpoint, match or difference. The new entry falls outside the closed interval.

A difference produces a nonzero exit without a replacement digest. Preserve the original reference and investigate scope, delayed commits, retention, holds, clock consistency and unauthorized modifications. A match only covers the retained state at both observations. Changes before checkpointing, changes reverted between reads, gaps between periods and substitution of the independent reference are outside this control. Checkpoints are neither backups nor continuous immutable logging.

## Preserve scoped evidence

Use the matching archive build on the approved private operator host. **Preserve** uses the existing `wardstack_export` role, [archive key setup](#set-up-the-archive-keys) and export limits. A workspace, location, positive source ID, custody register number and closed UTC window are mandatory. Use a separately approved recipient. Record who requested, authorized and performed the export and why. Keep the custody register and original receipt under independent control. This command never changes a retention hold.

```sh
bin/archive -workspace 1 -location 1 -source 12 -custody 41 -kind audit \
  -from "$START" -to "$END" -file "$EXPORT_DIR/case-41.age" preserve
```

Use `audit` for allowlisted source-linked operations or `events` for heartbeat observations. Scope and timestamps follow [selected history](#export-selected-history). Unattributed audit rows and other sources are excluded. The encrypted package contains the window, minimized ordered rows and a final manifest with the custody reference and committed audit ID. The transaction records `preserve.audit` or `preserve.events` for the selected source before publication. An audit entry alone cannot establish successful publication.

Retain the exact one-line JSON output with its SHA-256 digest, count, window and audit reference in a separate private directory, with receipt mode 0400 or 0600. Preserve the original bytes. Record each transfer, recipient, time, approval and verification outcome in the external custody register. Use a trusted copy of the original receipt independent of the package. Keep encrypted evidence and the receipt under the applicable retention and hold policy.

On an authorized isolated verifier with the recipient identity, use the same scope and the original receipt. No database access is required.

```sh
bin/archive -workspace 1 -location 1 -source 12 -custody 41 -kind audit \
  -from "$START" -to "$END" -file "$EXPORT_DIR/case-41.age" \
  -receipt "$TRUSTED_RECEIPT" verify-evidence
```

The [verifier](../cmd/archive/evidence.go) checks the ciphertext digest before parsing and again after authenticated reading, matches both manifests and reconciles row shape, order, source, count and time window. Successful output includes `verification` set to `evidence` and no row contents. A verified zero count means the export was empty. It cannot prove absence of activity. Preserve discrepancies without overwriting the evidence. Check the trusted receipt and source register before any further use. This workflow does not prove source authenticity, seal the live audit table, establish custody by itself or restore a backup.

## Backup receipt reconciliation

Deploy the updated `bin/archive` with the matching migration history. This change adds no database grants, migration or change to backup file format. Existing original backup receipts for the matching schema work with `-receipt`.

Save the JSON output of a successful backup under independent custody. Use a new absolute path for each file. The example uses a private shell environment with `BACKUP` naming a new `.age` file and `TRUSTED_RECEIPT` naming a new `.receipt` file in a separate directory. Both directories must have mode 0700.

```sh
(umask 077 && set -C && bin/archive -file "$BACKUP" backup > "$TRUSTED_RECEIPT")
```

Only keep the receipt as evidence when the command succeeds. A failed command can leave an empty or partial file. Protect the original independently of the backup and recovery identity. A separate directory alone cannot establish provenance. On the recovery host, use the trusted copy with mode 0400 or 0600. Keep the receipt and archive in different private directories outside the checkout.

Run this offline check before preparing the restore target.

```sh
bin/archive -file "$BACKUP" -receipt "$TRUSTED_RECEIPT" verify
```

The reader accepts one regular JSON file up to 16 KiB containing only `sha256` and `rows`. It requires all 18 section counts, including zeroes. It rejects duplicate fields, unknown names and invalid totals. The command checks the digest before reading records, verifies the complete stream and compares measured counts with both the internal trailer and the trusted receipt. The result reports `verification` as `receipt`. Keep verification and restore results separate from the original receipt.

If only the trusted digest survives, `-sha256 "$TRUSTED_DIGEST"` still works for verify and restore. The result reports `digest` and lacks an independent count comparison. When both options are present the digests must agree. Investigate a rejected receipt before proceeding. Never replace the trusted receipt with output derived from the archive.

### Interpret recovery counts

Restore repeats verification and compares imported counts before expiry. It calculates eligible rows at one UTC instant using the captured holds and policies. It then checks the removals, writes the restore audit entry and compares all final counts before commit. The successful output includes the following fields.

| Field | Meaning |
| --- | --- |
| `rows` | Verified counts in the backup, before any recovery changes |
| `expired` | Direct removals in each of the eight retention categories |
| `recovery.expiry_as_of` | UTC time used for all expiry decisions |
| `recovery.cascaded` | Dependent rows removed with incidents, including links, steps and delivery records. A link counts once even if both endpoints expire. |
| `recovery.audit_added` | One new installation-wide restore audit entry |
| `recovery.rows` | Final counts after removal and audit insertion |

For each section, start with `rows`, subtract direct and dependent removals and add the new entry only to `access_audit`. For example, 100 audit rows with four eligible expiries leave 97 rows after restore.

A missing receipt section or count mismatch produces a nonzero exit and JSON on standard error. The `stage` identifies `receipt`, `archive`, `import`, `expiry` or `recovery`. Inspect `missing` or the `expected` and `actual` counts under `differences`. A mismatch stops the operation before commit. Other failures, including an invalid digest or malformed input, use short error messages. Keep the target isolated, preserve the original evidence and check custody, schema version and retention settings. If the connection or output fails around commit, inspect the target before retrying.

## Delivery review after restore

Keep the notification worker stopped. A successful restore includes `recovery.delivery` across the installation. It uses the surviving records after expiry and a fresh database UTC timestamp in `as_of`. If the summary cannot be read, restore stops before commit. Offline archive verification has no restored database to summarize. Deploy the matching archive command with the existing schema and grants.

| Field | How to read it |
| --- | --- |
| `routes` | Counts by email recipient, webhook, escalation and `incident_only`. The last category represents an unclaimed or legacy incident without a separate primary route. A mirrored incident status does not count twice. |
| `pending`, `retrying`, `sending`, `failed`, `accepted` | Current states for active routes. Ordinary routes are active for open, investigating and blocked incidents. Escalations require an open incident and an unstopped timer. |
| `inactive` | Routes on closed cases or inactive escalation timers, regardless of outcome |
| `uncertain` | A subset of active and inactive routes with a send in progress, a retry scheduled, an unavailable or interrupted result, or a failure without a reason |
| `uncertain_attempts` | Retained attempt counts by primary, additional, fallback, escalation and webhook route. Earlier uncertainty remains visible even after acceptance, closure or a manual retry. |
| `overdue_escalations` | Active deadlines reached by `as_of` without recorded acceptance. Includes failed escalations and retries scheduled later. |

Count each route once by state or as inactive. The uncertainty and overdue figures overlap those counts. Attempts are a separate unit. An incident can have multiple recipients. An active route may still be waiting for a lease, backoff or quiet period.

### Inspect individual incidents

Before removing the temporary `wardstack_restore` account, use it on the isolated target for a read-only review. The example selects workspace 1 and location 1. Repeat for each restored location.

```sh
bin/archive -workspace 1 -location 1 delivery-review
```

The command returns up to 50 retained incidents in ascending ID order, including closed cases. When `next` appears, use that exact value with the same workspace and location.

```sh
bin/archive -workspace 1 -location 1 -after "$NEXT" delivery-review
```

Each page is a separate read-only snapshot with its own UTC `as_of`. A deadline can pass between pages. Keep the target isolated and restart the review if its records change. Empty `items` means no incidents remain in that range.

Each incident includes its state and routes with current status, failure code, recipient number and applicable timestamps. The `active`, `uncertain` and `overdue` flags use the summary rules. Uncertain attempts are grouped by recipient, route kind and outcome with first and last start times. The report omits destination addresses, route digests and receiver replies. Keep incident references and results private.

Follow the [independent delivery checks](notifications.md#recovery-limits) before any restart. The review never starts the worker, contacts a destination, changes a queue or approves a retry.

## Recovery timing

Deploy the matching `bin/archive` build. Successful `verify` and `restore` commands include a `timing` object with either receipt or digest verification. The existing command lines, backup file and original receipt stay the same. No migration or new database permission is required.

| Field under `timing` | Interpretation |
| --- | --- |
| `operation` | `verify` for the offline check or `restore` for an import that committed |
| `snapshot_at` | UTC creation time from the verified archive header. |
| `started_at`, `finished_at` | Recovery host UTC times from the start of input handling through verification or successful restore commit |
| `elapsed_ms` | Whole milliseconds from the host monotonic clock. Includes receipt reading when supplied. Excludes command setup, output, service checks and reopening. |
| `snapshot_age_ms` | Backup age at command start using millisecond timestamps, or `null` when a clock warning applies |
| `clock_warnings` | Detected time inconsistencies. An empty list means no discrepancy was detected. |

Restore includes its own verification. Keep each command result with the drill evidence and compare the digest and snapshot time across runs. The writer records the header time during backup preparation, so the reported age is approximate. Use source evidence to establish the last continuously recovered observation.

### Clock warnings

Check clock synchronization on the writer, recovery host and database before a drill. The timing report is advisory. Restore continues to use the database clock for expiry, and warnings appear in the result after commit. If a warning appears, keep the target isolated, check clock records and review the [expiry counts](#interpret-recovery-counts) before reopening. Preserve the original archive for another isolated restore if necessary.

| Warning | What Wardstack observed |
| --- | --- |
| `snapshot_after_start` | The snapshot timestamp is later than the start of this command. |
| `host_clock_changed` | The finish time precedes the start or the wall and monotonic durations differ by more than one second. |
| `database_clock_skew` | The restore expiry timestamp falls outside the time taken to request and receive the database clock reading, allowing one second on each side. |
| `expiry_before_snapshot` | The database expiry timestamp predates the snapshot. |

### Record a recovery drill

Use [Restore evidence](integrations.md#backup-and-restore-evidence) to compare a de-identified worksheet summary with agreed limits. Preserve the original command outputs separately. A summary cannot replace a verified receipt, an isolated restore or the reopening decision.

Use disposable infrastructure and synthetic records. Agree on the recovery point and recovery time objectives before starting. Keep this worksheet in the private drill record, outside the checkout. Use UTC timestamps and evidence references for each step. Mark an incomplete step as pending and record any retry or interruption.

| Checkpoint | Evidence to record |
| --- | --- |
| Incident | Simulated service interruption time, affected scope, objectives and last known source sequence or observation |
| Backup and verification | Trusted receipt reference, verified snapshot time, verification start and finish, elapsed milliseconds and any warnings |
| Database restore | Start and finish, elapsed milliseconds, final counts, expiry and unexpected differences |
| Access and re-enrollment | Owner access confirmed, affected devices reviewed, approved operators and sources re-enrolled, first accepted fresh observations |
| Replay and coverage | Approved replay start and finish, duplicate and gap outcomes, last contiguous recovered point per source and unresolved losses |
| Delivery review | Time the [delivery review](#delivery-review-after-restore) and [receiver checks](notifications.md#recovery-limits) finished, unresolved attempts and acknowledgement or escalation changes |
| Reopening | Time the operator verified usable service and approved reopening, remaining restrictions and decision owner |

Measure **recovery time** from interruption until verified service reopening. Use the recorded endpoints to include waiting, retries and parallel work. Measure the **recovery point gap** from the latest continuously recovered pre-incident evidence to the interruption for each affected source. Record unknown coverage when continuity or clock order cannot be established. Compare both measures with the agreed objectives.

For example, a simulated interruption at 10:00 UTC and reopening at 10:25 give 25 minutes of recovery time. If replay restores continuous evidence through 09:58, the recovery point gap is two minutes for that source. These figures illustrate the worksheet only.

## Back up and recover

1. Avoid concurrent schema changes. Use the backup account and [save the original receipt](#backup-receipt-reconciliation). Keep the matching Wardstack build. The consistent InnoDB snapshot includes the encrypted owner record including installation names and profile, operator names and roles, sources with approved readings, review schedules and pending evidence, review history, inventory decisions, observations, revision clocks, gap history, incidents with duplicate links, recipient numbers, route digests, webhook delivery state and priority, delivery attempts, outcomes and escalation deadlines, owner decisions, audit, retention versions, periods and holds. It excludes operator credentials, device labels, invitation codes, sessions, unredeemed grants, service keys, configuration, agent queues and database accounts. The lab limit is one million rows across all sections.
2. On the recovery machine set the archive identity. Run `bin/archive -file "$BACKUP" -receipt "$TRUSTED_RECEIPT" verify` without database access. Confirm success and `verification` equal to `receipt`. This checks decryption, the schema fingerprint, complete stream and section counts. Rehearse an actual restore to validate database compatibility.
3. Prepare a separate, empty MySQL 8.4 target with strict SQL mode and verified TLS. Run the matching `bin/migrate` first. Keep all services stopped. Check the target address and use its temporary restore account. Review changes to retention periods, holds, owner credentials and deletions since the snapshot. A backup cannot know about later changes. If a newer hold or longer period affects the snapshot, preserve the backup and resolve the difference before proceeding.
4. Run `bin/archive -file "$BACKUP" -receipt "$TRUSTED_RECEIPT" -apply restore`. The command refuses populated tables and checks the migration journal, storage engine, row counts and revision clocks. It reapplies expiry at recovery time using each recovered location policy, stored decision expiries and captured holds. Locations without a policy use defaults. Recovery applies all eligible expiries in the restore transaction, beyond the normal 500-row batch limit, and reports counts separately. Retain the [recovery counts](#interpret-recovery-counts) and [command timings](#recovery-timing) with the drill record.
5. Keep the restored installation isolated. Verify the original vault key, origin and owner scope. Reconcile later credential changes and deletions before reopening access. A restored owner record represents the credentials valid at backup time. Verify sign-in, coverage, gap history and event pagination. All restored operators and agents start revoked. Reconcile operator names and roles with the owner, then issue [new invitations](integrations.md#operators-and-devices) only for approved devices and people. Verify the restored [review schedules](integrations.md#schedule-access-reviews) before re-enrollment. Enabled schedules become due after certificate rotation. Use [certificate rotation](integrations.md#enroll-an-agent) with new certificates and fresh queues after review. Keep old queues protected. Leave the notification worker stopped. [Review delivery state](#delivery-review-after-restore) for each restored location. Compare the restored routes with the original configuration and check both relay and webhook receiver records for deliveries accepted since the snapshot. Confirm the receiver still recognizes prior idempotency keys and restore the webhook client credentials separately. Reconcile acknowledgements made after the snapshot and inspect overdue escalation deadlines before allowing any sends. See [notification recovery limits](notifications.md#recovery-limits).
6. If validation fails, keep the original installation unchanged and investigate on the isolated target. After a connection loss, inspect the target before retrying. Repeat recovery on another fresh database if needed.
