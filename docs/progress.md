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
| Scheduled access reviews | Planned next | Define authorized evidence, review schedule, findings, owner decisions and audit history |
| Response previews | Planned | Dry runs, impact and protected account checks, cancellation and rollback review |
| Deployment | Planned | Native Linux and Compose packaging, resource budgets, upgrades, rollback and signed offline distribution |

## Latest change

Open **Notifications** in the sample dashboard to try a delayed alert and see it recover. The owner console lists delivery failures first under **Notification delivery**. Starting the separate worker is an explicit operator decision.

The web build, browser checks with synthetic responses, Linux cross-build, Go checks and a loopback TLS relay exercise passed. Queue and report checks used simulated SQL results. Live MySQL and customer relay acceptance remain open. No live action engine is enabled.

## Next milestone

Scheduled access reviews should show when a review is due, which records support a finding and where evidence is missing. Start with a single authorized scope. Keep decisions separate from changes to accounts or permissions.

Update this tracker with each milestone. Link the operator guide, identify the evidence checked and keep unresolved acceptance items visible.
