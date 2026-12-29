# Wardstack delivery tracker

Last updated 29 December 2026. Phase 1 is in progress. Implementation and operational acceptance are tracked separately. The sample dashboard stays independent of the owner installation.

| Phase 1 capability | Available today | Remaining work |
| --- | --- | --- |
| [Owner setup and Linux agent](integrations.md) | Passkey setup, source certificates, buffered heartbeats, event history and gap tracking | Rehearse recovery, enrollment, rotation and offline replay in an isolated installation |
| [Incident review](incidents.md) | Three detection rules, evidence, owner decisions and case history | Exercise concurrent updates and new evidence against MySQL |
| [Dashboard](preview.md) | Sample triage, decision menus, search, filters, keyboard actions and immediate reopening | Observe operators on representative devices and review accessibility with assistive technology |
| [Inventory history](integrations.md#compare-linux-inventory) | Read-only Linux CPU comparisons, missing data indicators and sample change filter | Confirm performance on representative installations |
| [Local notifications](notifications.md) | Opt-in SMTP worker, persistent retry state, owner status report and interactive sample | Verify migration 014, competing workers, recovery and acceptance by an approved lab relay |
| [Retention and recovery](recovery.md) | Manual holds, expiry, exports, encrypted backups and empty-target restore | Repeat recovery with owner credentials, holds and delivery history. Reconcile pending mail before resuming |
| [Scheduled access reviews](integrations.md#schedule-access-reviews) | Per-agent recurring schedules, heartbeat evidence, follow-up flags and owner decision history | Verify migrations 015 and 016, scheduler restart, concurrent decisions, rotation and restore on MySQL. OS account and group reviews remain separate |
| [Capacity assessment](integrations.md#compare-linux-inventory) | Independent Linux memory and queue filesystem readings, freshness checks, read-only warnings and sample filter | Rehearse upgrade with existing agents and verify thresholds against representative workloads |
| [Response previews](incidents.md#preview-a-response) | Read-only incident proposals, owner protection, impact and rollback guidance, cancellation and verification | Rehearse with representative operators. Execution remains disabled pending independent review and approval |
| [Deployment](integrations.md#package-and-install-on-linux) | Debian amd64 package, systemd units, Compose profiles, resource limits, detached signature verification and explicit downgrade | Rehearse fresh host provisioning, sustained operation, schema recovery and production key management |

## Latest change

One signed package supplies both native services and the offline container build. The [installation guide](integrations.md#package-and-install-on-linux) covers role configuration, startup, upgrade and rollback. The sample dashboard remains separate.

| Isolated check | Result and limits |
| --- | --- |
| Package lifecycle | Two package versions of the same code installed in a temporary dpkg root. Signature tampering, an unexpected version and implicit downgrade were rejected. Explicit rollback preserved external state. A disposable signing key was used. |
| Native launch | Five units validated. A resource-limited transient systemd process opened the agent queue. The complete set of services has yet to run under systemd. |
| Loopback integration | The packaged migration, HTTPS setup page, web assets, mutual TLS heartbeat into MySQL 8.4 and a detector pass worked. A fixture provided the enrolled certificate. |
| Compose | The local image built from scratch. Six entry points ran under the configured non-root identities and limits with networking disabled. The connected Compose deployment still needs rehearsal. |
| Encrypted recovery | A verified archive restored the synthetic heartbeat into a fresh MySQL target. The restored source was revoked. A second restore refused the populated database. |

## Next milestone

Complete the Phase 1 acceptance rehearsal before expanding collection. Start with owner setup, passkey recovery, agent enrollment, rotation and buffered delivery across an outage. Repeat recovery with representative state and measure sustained resource use. Keep response execution disabled. Application monitoring and SDKs follow in Phase 2.

Update this tracker with each milestone. Link the operator guide, identify the evidence checked and keep unresolved acceptance items visible.
