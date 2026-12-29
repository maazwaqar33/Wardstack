# Wardstack delivery tracker

Last updated 29 December 2026. Phase 1 is in progress. Implementation and operational acceptance are tracked separately. The sample dashboard stays independent of the owner installation.

| Phase 1 capability | Available today | Remaining work |
| --- | --- | --- |
| [Owner setup and Linux agent](integrations.md) | Passkey setup, source certificates, buffered heartbeats, event history and gap tracking | Rehearse recovery, enrollment, rotation and offline replay in an isolated installation |
| [Incident review](incidents.md) | Three detection rules, evidence, owner decisions and case history | Exercise concurrent updates and new evidence against MySQL |
| [Dashboard](preview.md) | Sample triage, decision menus, search, filters, keyboard actions and immediate reopening | Observe operators on representative devices and review accessibility with assistive technology |
| [Inventory history](integrations.md#compare-linux-inventory) | Read-only Linux CPU comparisons, missing data indicators and sample change filter | Confirm performance on representative installations |
| [Local notifications](notifications.md) | Opt-in SMTP worker, persistent retry state, owner status report and interactive sample | Verify migration 014, competing workers, recovery and acceptance by an approved lab relay |
| [Retention and recovery](recovery.md) | Manual holds, expiry, exports, encrypted backups and empty-target restore | Rehearse restore with delivery state and reconcile pending mail before resuming |
| [Scheduled access reviews](integrations.md#schedule-access-reviews) | Per-agent recurring schedules, heartbeat evidence, follow-up flags and owner decision history | Verify migrations 015 and 016, scheduler restart, concurrent decisions, rotation and restore on MySQL. OS account and group reviews remain separate |
| [Capacity assessment](integrations.md#compare-linux-inventory) | Independent Linux memory and queue filesystem readings, freshness checks, read-only warnings and sample filter | Rehearse upgrade with existing agents and verify thresholds against representative workloads |
| Response previews | Planned next | Dry runs, impact and protected account checks, cancellation and rollback review |
| Deployment | Planned | Native Linux and Compose packaging, resource budgets, upgrades, rollback and signed offline distribution |

## Latest change

In [Assets](preview.md), choose **Low capacity** to see which sample machines have low memory or disk space. Select an asset to see the available amount, total and observation time. The owner console assesses one enrolled source at a time. Migration 017 adds optional fields. Both readings default to off.

The Linux collector ran in Ubuntu. An isolated MySQL 8.4 instance exercised migrations through 017, duplicate and delayed samples, scoped history and event reads, the 2,048-sample limit and snapshot restore into a fresh schema. The query plan used the source window index. The web build and automated desktop and mobile checks used synthetic examples. A complete deployment and encrypted recovery rehearsal remain open.

## Next milestone

Show a read-only response preview with the proposed scope, expected impact, protected account checks, cancellation and rollback information. Keep execution disabled.

Update this tracker with each milestone. Link the operator guide, identify the evidence checked and keep unresolved acceptance items visible.
