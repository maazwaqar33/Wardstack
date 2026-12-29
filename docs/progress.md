# Wardstack delivery tracker

Last updated 29 December 2026. Phase 1 is in progress. Implementation and operational acceptance are tracked separately. The sample dashboard stays independent of the owner installation.

| Phase 1 capability | Available today | Remaining work |
| --- | --- | --- |
| [Owner setup and Linux agent](integrations.md) | Passkey setup, source certificates, buffered heartbeats, event history and gap tracking | Rehearse recovery, enrollment, rotation and offline replay in an isolated installation |
| [Incident review](incidents.md) | Three detection rules, evidence, owner decisions and case history | Exercise concurrent updates and new evidence against MySQL |
| [Dashboard](preview.md) | Sample triage, decision menus, search, filters, keyboard actions and immediate reopening | Observe operators on representative devices and review accessibility with assistive technology |
| [Inventory history](integrations.md#compare-linux-inventory) | Read-only Linux CPU comparisons, missing data indicators and sample change filter | Check query plans and late events on MySQL. Broader inventory and assessment remain open |
| [Local notifications](notifications.md) | Opt-in SMTP worker, persistent retry state, owner status report and interactive sample | Verify migration 014, competing workers, recovery and acceptance by an approved lab relay |
| [Retention and recovery](recovery.md) | Manual holds, expiry, exports, encrypted backups and empty-target restore | Rehearse restore with delivery state and reconcile pending mail before resuming |
| [Scheduled access reviews](integrations.md#schedule-access-reviews) | Per-agent recurring schedules, heartbeat evidence, follow-up flags and owner decision history | Verify migrations 015 and 016, scheduler restart, concurrent decisions, rotation and restore on MySQL. OS account and group reviews remain separate |
| Expanded inventory and assessment | Planned next | Define additional opt-in inventory fields, coverage indicators and evidence-backed assessments |
| Response previews | Planned | Dry runs, impact and protected account checks, cancellation and rollback review |
| Deployment | Planned | Native Linux and Compose packaging, resource budgets, upgrades, rollback and signed offline distribution |

## Latest change

Open **Access reviews** from the sample workspace or owner console. Review an enrolled agent’s permission to report signals, confirm expected access or flag missing evidence, unknown ownership or unexpected access. The owner service captures due snapshots and stores decisions. The sample uses local examples and resets on reload. Neither workflow changes permissions.

The web build, automated browser checks, Linux cross-build, Go vet, schedule calculations and simulated database checks passed. Live MySQL verification remains open. Earlier notification checks used a loopback TLS relay. Customer relay acceptance remains open.

## Next milestone

Expand the Linux inventory with individually approved fields and show which observations are missing or stale. Start with a read-only assessment based on documented evidence and show the reason for each result. Keep unsupported sources visibly unknown.

Update this tracker with each milestone. Link the operator guide, identify the evidence checked and keep unresolved acceptance items visible.
