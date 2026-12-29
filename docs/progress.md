# Wardstack delivery tracker

Last updated 29 December 2026. Phase 1 is in operational testing. Phase 2 has an isolated offline implementation and a sample interface. Neither phase has passed release acceptance.

## Progress at a glance

| Scope | At `3707658` | Current evidence | Next decision |
| --- | --- | --- | --- |
| Phase 1 | 10 implemented areas, connected Compose pending | 10 of 10 areas in the original tracker have a working path and some lab evidence. All have remaining acceptance or scope work. | Test installation and recovery on a clean Linux host. |
| Phase 2 | Application monitoring described in the project context | 4 of 10 areas below have partial implementations, 6 are pending. | Verify privacy, isolation and application overhead before persistent intake. |
| Phases 3–5 | Planned | No new phase acceptance | Defer expansion until the earlier checks pass. |

These counts measure coverage of the rows below. They do not estimate remaining engineering time. A partial implementation or one passing lab check cannot close a phase. The dashboard remains on sample data by design.

## Phase 1 implementation and open work

| Phase 1 capability | Available today | Remaining work |
| --- | --- | --- |
| [Owner setup and Linux agent](integrations.md) | Passkey setup, source certificates, buffered heartbeats, event history and gap tracking | Repeat owner setup and recovery with hardware authenticators on a fresh host |
| [Incident review](incidents.md) | Three detection rules, evidence, owner decisions and case history | Confirm rule accuracy, false positives and query time on a representative case backlog. Broader correlation remains open |
| [Dashboard](preview.md) | Sample triage, decision menus, search, filters, keyboard actions and immediate reopening | Observe operators on representative devices, check assistive technology and defer live dashboard data until approved |
| [Inventory history](integrations.md#compare-linux-inventory) | Read-only Linux CPU comparisons, missing data indicators and sample change filter | Confirm performance on representative installations |
| [Local notifications](notifications.md) | Opt-in SMTP worker, persistent retry state, owner status report and interactive sample | Verify delivery through the intended relay and reconcile ambiguous deliveries after restore |
| [Retention and recovery](recovery.md) | Manual holds, expiry, exports, encrypted backups and empty-target restore | Practice a timed recovery with operator-held keys and reconcile pending mail before resuming |
| [Scheduled access reviews](integrations.md#schedule-access-reviews) | Per-agent recurring schedules, heartbeat evidence, follow-up flags and owner decision history | Add separate OS account and group audit coverage. Current reviews cover agent submission rights |
| [Capacity assessment](integrations.md#compare-linux-inventory) | Independent Linux memory and queue filesystem readings, freshness checks, read-only warnings and sample filter | Verify thresholds against representative workloads and test mixed agent versions. Broader host posture coverage remains open |
| [Response previews](incidents.md#preview-a-response) | Read-only incident proposals, owner protection, impact and rollback guidance, cancellation and verification | Rehearse with representative operators. Execution remains disabled pending independent review and approval |
| [Deployment](integrations.md#package-and-install-on-linux) | Debian amd64 package, systemd units, Compose profiles, resource limits, detached signature verification and explicit downgrade | Rehearse fresh host provisioning, sustained operation, schema recovery and production key management |

## Acceptance rehearsal on 29 December 2026

The lab used synthetic records, MySQL 8.4.13 and loopback connections. The [owner guide](integrations.md#schedule-access-reviews) now covers opening the flagged source directly from a decision. Source ID searches wait 250 ms after typing, and the owner console shows a skeleton during loading.

| Area | Observed result |
| --- | --- |
| Upgrade and access | Upgraded a database with migrations 001–013 through 017 and repeated startup. Simulated passkeys exercised registration, recovery and replacement. One-use enrollment, rotation, revocation and offline replay passed. |
| Cases and reviews | Verified incident history, stale decisions and automatic reopening. Two simultaneous decisions on one review produced one success and one conflict. A restart captured an overdue review. |
| [Notifications](notifications.md) | After an outage, two workers delivered four distinct messages to a local TLS receiver. The second workspace stayed untouched. The receiver accepted the data and disconnected at quit. A repeat run skipped accepted messages. No external mail was sent. |
| [Recovery](recovery.md) | Compared retained rows after encrypted restore, including holds, owner data, review snapshots, decisions and incident delivery state. Verified source suspension, credential reset, rollback on truncation and refusal of a populated target. |
| User interface | Checked incident preview, resolution, navigation and flagged review follow-up at 360 and 1280 pixels. Automated accessibility checks found no violations on the incident overview. A simulated console verified one lookup for six quickly typed digits and cancellation on tab change. |
| Package trial | A signed, extracted Debian build committed 240 unique inventory samples in 59.8 seconds. The queue drained. Median and p95 time per invocation were 17.8 and 57.4 ms, including process startup. Peak resident memory was 13,308 KiB for the agent and 14,044 KiB for the controller. This short local run cannot establish sustained capacity. |

## Packaging checks

One signed package supplies both native services and the offline container build. The [installation guide](integrations.md#package-and-install-on-linux) covers role configuration, startup, upgrade and rollback. The sample dashboard remains separate.

| Isolated check | Result and limits |
| --- | --- |
| Package lifecycle | Two package versions of the same code installed in a temporary dpkg root. Signature tampering, an unexpected version and implicit downgrade were rejected. Explicit rollback preserved external state. A disposable signing key was used. |
| Native launch | Five units validated. A packaged agent ran under a transient systemd user unit with resource limits. It started with the controller offline, then delivered two unique samples on the next minute tick and emptied its queue. A follow-up ran all five packaged binaries together under temporary user units with CPU, memory, process and file limits. Owner setup over HTTPS and two heartbeat deliveries across service restarts passed. The full installed units with separate system identities still need a clean-host rehearsal. |
| Loopback integration | The packaged migration, HTTPS setup page, web assets, mutual TLS heartbeat into MySQL 8.4 and a detector pass worked. A fixture provided the enrolled certificate. |
| Compose | The local image built from scratch. Six entry points ran under the configured non-root identities and limits with networking disabled. All six service configurations also resolved in the offline Compose check. Connected rehearsal results follow below. |
| Encrypted recovery | A verified archive restored the synthetic heartbeat into a fresh MySQL target. The restored source was revoked. A second restore refused the populated database. |

## Connected Phase 1 rehearsal

- The signed Debian build was extracted and built locally from scratch. A disposable MySQL 8.4.13 container supplied a loopback-only network namespace. The rehearsal substituted this for host networking and used a pre-registered certificate. No ports were published.
- Migration ran twice. Access, controller, detector, agent and notification services ran with their assigned numeric identities and read-only roots. Starting all profiles simultaneously did not consistently deliver the first heartbeat within six seconds. Starting the core before the agent delivered the first heartbeat. A stopped controller left one sample pending. A flush after restart drained it. Recreating the agent brought the database to three distinct samples. All five running containers reported zero automatic restarts at the final check.
- The review scheduler captured the first 100 of 160 overdue synthetic sources. Restarting the access service captured the remaining 60. Relay acceptance was tested separately with the local receiver.
- The connected exercise leaves host networking, clean-host installation, boot behavior, full service rollback and mail reconciliation open.

### Buffered delivery and clock correction

The first four-minute trial at 10 submissions per second stored 2,398 of 2,400 samples. Two were quarantined. A diagnostic run reproduced a rejection when the agent timestamp was 5.98 seconds ahead. The Linux lab clock repeatedly stepped by about six seconds. The controller now defers otherwise valid buffered samples more than five and at most 30 seconds ahead for retry. The acceptance window stays at five seconds. Boundary checks covered late, malformed and future samples.

The revised package ran for 239.93 seconds on a Linux VM with 12 logical CPUs and about 15.5 GiB of memory. One synthetic source used a new agent process per submission with memory, CPU and spool readings. Concurrent local checks also ran during this trial.

| Measurement | Observed result |
| --- | --- |
| Committed events | 2,400 distinct IDs for 2,400 submissions. Temporary deferrals retried. The queue reported zero pending, quarantined and refused both before and after the final flush. |
| Agent invocation | Median 20.24 ms and p95 53.61 ms including process startup. |
| 100 scoped coverage commands | Median 9.68 ms and p95 15.97 ms including process startup and a TLS connection. These are end-to-end times. |
| Resources | Peak resident memory 16,028 KiB for the controller and 13,316 KiB for the largest command process. Controller CPU time was 6.87 seconds. Agent and coverage commands together used 18.89 CPU seconds. |
| Storage | MySQL reported 507,904 bytes of heartbeat data pages and 983,040 bytes of indexes after analysis. Page allocation varies with workload. |

This verifies the retry scenario at the stated load. A longer multi-source test with network measurements and representative case history remains open.

## Phase 2 scope

| Area | State | Evidence and remaining work |
| --- | --- | --- |
| [Application adapters](application-health.md) | Partial | Opt-in browser, Node and PHP calls with bounded fields, typed log codes and drop counters. Need durable intake, delivery backpressure and deployment guidance for each runtime. |
| Errors and releases | Partial | Offline grouping, numeric frames, first and last occurrence and deployment markers. Sample assignment and resolution. Need persistent decisions, regressions, codebook management and release comparisons. |
| Performance and traces | Partial | Per-operation p50 and p95, linked activity, durations and structured log events. Need parent-child relationships, distributed context, sampling and service views. |
| Uptime and jobs | Partial | Passive results, check history, failures and recovery timestamps. Need scheduling, missed-run handling, maintenance windows and routing. |
| Application administration | Pending | Project grants, retention, approved ingestion, saved queries, dashboards, alerts and integrations. |
| Advanced diagnostics | Pending | Profiling, masked session replay, crash diagnostics and feedback require privacy and resource review. |
| Website and API coverage | Pending | Define approved service inventory, coverage evidence and safe lifecycle checks. |
| Gateway and edge policies | Pending | Monitor-only web gateway and availability policies with explicit scope. |
| Network monitoring | Pending | Authorized passive network evidence and alert review. |
| Mail protection | Pending | Inbound mail authentication and phishing policy review. The Phase 1 SMTP worker only delivers notifications. |

### Phase 2 checks

Browser and Node adapters ran against synthetic events. PHP 8.3 emitted eight approved events, dropped three invalid inputs and contained a throwing sink. The Node 24 reader grouped two PHP errors and recognized recovery. Malformed, extra-field, duplicate-key, over-limit and mixed-project batches failed without partial output. A local microbenchmark measured roughly one microsecond per span in Node with a no-op sink. It excludes storage and transport.

At 360 and 1280 pixels the preview exercised stack navigation, assignment, resolution, reopening, release filters, history, the no-telemetry state and returning from another page. Automated checks found no WCAG A/AA violations in the tested app health states in light and dark themes. Human accessibility testing is still required.

## Operator testing before further phases

1. Try [the sample workflow](application-health.md#review-the-sample) on desktop and a phone. Confirm a first-time reviewer can find the failing operation, read its latest stack, review a failed job and reopen a resolved issue. Report the device, step and expected result.
2. On a disposable Linux installation, validate enrollment, two physical passkeys, recovery, reboot, a queued outage and rollback. Verify restore time and reconcile pending notifications with the relay before enabling delivery.
3. Before application integration, confirm the allowed event fields and verify resource overhead on a synthetic application. Keep production data and live actions disabled.

Update this tracker as checks pass or fail. Record the environment, sample size, result and remaining limits.
