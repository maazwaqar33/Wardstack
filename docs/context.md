# Wardstack project context

Wardstack is for teams that need to investigate security events and application failures on infrastructure they control. The intended deployment works on private networks without a vendor account. Operators should know what happened, which evidence supports the conclusion, what is missing and which response is permitted.

## Available today

The React and TypeScript preview uses a fixed collection of sample incidents, assets and event counts. It demonstrates how an operator can spot urgent cases, review evidence and identify missing signals. It makes no assessment of your infrastructure. The sample administrator is part of the example.

## Product direction

| Area | Intended operator outcome |
| --- | --- |
| Getting started | Register a named owner, verify recovery, choose an authorized location and review collection scope before enabling a source. |
| Inventory and access | Compare Linux asset and privilege snapshots and schedule access reviews. |
| Detection | Find related events, trace a rule decision to evidence and assign a case. |
| Application health | Investigate grouped errors, releases, traces, latency and job failures using opt-in local instrumentation. |
| Network and mail | Review gateway signals, service pressure and delivery authentication within approved scope. |
| Data and cloud | Review database changes, access records, backup status and permitted cloud configuration. |
| Response and recovery | Preview impact, obtain approval, record an action, verify its effect and restore service when needed. |

The separate owner console supports one named administrator, two passkeys and enrollment of certificate-bearing Linux agents. Agents can buffer encrypted samples locally and optionally report CPU architecture and logical CPU count. Operators can check signal freshness and gap history with a local command. The owner API provides paginated observations and change notifications. The local archive command previews retention, enforces location holds, exports limited event or audit records and restores encrypted installation backups to an empty database. The [incident workflow](incidents.md) supports local detection, prioritized cases and owner decisions. The dashboard remains disconnected from operational data. Later work will extend coverage only where a source supports it.

## Application health · Phase 2 in progress

The [App health preview](application-health.md) uses one synthetic project. It shares error grouping and timing calculations with the offline report. The next steps include a project picker and persistent issue history. Filter by release, time range or status. The issue list groups repeated failures and shows what changed, how often each issue occurred and when it was last seen. Separate new, ongoing and regressed issues.

Opening an issue keeps the list filters in place and shows the first and latest occurrence, a frequency chart with release markers, sanitized exception frames and any available trace or related log. Let an operator assign, resolve and reopen an issue. Mark a recurrence after resolution as a regression. Show affected sessions only when permitted.

Distinguish a connected project with zero errors from a project with no telemetry, missing instrumentation or a delayed feed. For a new project, guide the operator through the allowed fields, connection and a sample event. Prefer existing approved logs where available. Offer optional instrumentation for richer diagnostics. Keep source snippets, credentials, request bodies and cookies out of the default capture. No repository access is required. The [delivery tracker](progress.md) distinguishes implemented features from remaining integrations.

## Principles for contributors

- Keep processing local by default. No mandatory external services, AI runtime, customer source uploads or usage tracking.
- Include only authorized, necessary fields. Keep secrets, raw payloads and customer samples out of the repository.
- Treat missing evidence as unknown. Keep the scope, freshness and confidence of an assessment visible. Distinguish acknowledgment from containment.
- Default to read-only collection. Require explicit scope and operator authorization for changes. Preserve management access and provide a recovery path.
- Keep the UI concise and accessible. Offer keyboard navigation, clear status labels, contextual guidance, loading states, useful empty states and a way back after failures.
- Measure before adding infrastructure. Bound queries and queues, paginate results and test failure paths with synthetic examples. Document what actually works in the same change as the implementation.
