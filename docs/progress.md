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
| [Response previews](incidents.md#preview-a-response) | Read-only incident proposals, owner protection, impact and rollback guidance, cancellation and verification | Rehearse with representative operators. Execution remains disabled pending independent review and approval |
| Deployment | Planned next | Native Linux and Compose packaging, resource budgets, upgrades, rollback and signed offline distribution |

## Latest change

Select **Preview response** on a critical row or expand **Response preview** inside an active sample incident. The [owner console](incidents.md#preview-a-response) uses its existing incident read API to check reporting gaps, queue backlogs and access denials. Each preview describes the proposed scope, possible impact, rollback limits and what to verify. Cancelling makes no changes.

An isolated MySQL 8.4 fixture covered scoped incident reads, protected owner access, changed source and evidence conditions, closed cases and unchanged case history. Browser checks used sample data and simulated owner responses. They covered delayed reads, cancellation, keyboard focus, dark mode and mobile layouts. No live action was performed.

## Next milestone

Prepare native Linux and Compose deployment packages for an isolated installation. Document resource limits, startup checks, upgrade and rollback steps, and verification of signed offline releases. Keep deployment rehearsal and operational acceptance separately tracked.

Update this tracker with each milestone. Link the operator guide, identify the evidence checked and keep unresolved acceptance items visible.
