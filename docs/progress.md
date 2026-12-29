# Wardstack delivery tracker

Last updated 29 December 2026. Phase 1 is in progress. Implementation and operational acceptance are tracked separately. The sample dashboard stays independent of the owner installation.

| Phase 1 capability | Available today | Remaining work |
| --- | --- | --- |
| [Owner setup and Linux agent](integrations.md) | Passkey setup, source certificates, buffered heartbeats, event history and gap tracking | Repeat owner setup and recovery with hardware authenticators on a fresh host |
| [Incident review](incidents.md) | Three detection rules, evidence, owner decisions and case history | Measure query time with a representative case backlog |
| [Dashboard](preview.md) | Sample triage, decision menus, search, filters, keyboard actions and immediate reopening | Observe operators on representative devices and review accessibility with assistive technology |
| [Inventory history](integrations.md#compare-linux-inventory) | Read-only Linux CPU comparisons, missing data indicators and sample change filter | Confirm performance on representative installations |
| [Local notifications](notifications.md) | Opt-in SMTP worker, persistent retry state, owner status report and interactive sample | Verify delivery through the intended relay and reconcile ambiguous deliveries after restore |
| [Retention and recovery](recovery.md) | Manual holds, expiry, exports, encrypted backups and empty-target restore | Practice a timed recovery with operator-held keys and reconcile pending mail before resuming |
| [Scheduled access reviews](integrations.md#schedule-access-reviews) | Per-agent recurring schedules, heartbeat evidence, follow-up flags and owner decision history | Exercise schedules with more than 100 due agents. OS account and group reviews remain separate |
| [Capacity assessment](integrations.md#compare-linux-inventory) | Independent Linux memory and queue filesystem readings, freshness checks, read-only warnings and sample filter | Verify thresholds against representative workloads and test mixed agent versions |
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
| Native launch | Five units validated. A packaged agent ran under a transient systemd user unit with resource limits. It started with the controller offline, then delivered two unique samples on the next minute tick and emptied its queue. The complete set of services has yet to run under systemd. |
| Loopback integration | The packaged migration, HTTPS setup page, web assets, mutual TLS heartbeat into MySQL 8.4 and a detector pass worked. A fixture provided the enrolled certificate. |
| Compose | The local image built from scratch. Six entry points ran under the configured non-root identities and limits with networking disabled. All six service configurations also resolved in the offline Compose check. The connected deployment still needs rehearsal. |
| Encrypted recovery | A verified archive restored the synthetic heartbeat into a fresh MySQL target. The restored source was revoked. A second restore refused the populated database. |

## Next milestone

Run the [native services and connected Compose profiles](integrations.md#package-and-install-on-linux) in a disposable Linux installation. Verify restart, upgrade and rollback with persistent queues. Measure CPU, memory, query latency and queue growth under sustained load. Record restore time and reconcile delivery state before enabling mail. Keep response execution disabled. Application monitoring and SDKs follow in Phase 2.

Update this tracker with each milestone. Link the operator guide, identify the evidence checked and keep unresolved acceptance items visible.
