# Wardstack development checklist

Last reviewed 2 January 2027. **Phases 1 and 2 are in development. Phases 3–5 have isolated implementations, offline tools and previews.** Module testing is deferred by owner request. Release decisions remain in phase order.

## Contributor handoff

See the [integration history](#integration-history) for incoming changes and follow-up work. The latest implementation is on `main`.

**Current handoff · [2.41b, Database release comparison](#database-release-comparison--2-january-2027).** Next development item is 2.41c, a local duration threshold preview for database calls with matching evidence. Resume [1.32d, owner workflow acceptance](#pick-up-132d) when testing resumes. No phase is signed off. The dashboard uses samples. Live integration requires separate approval.

| Milestone | Status | What changed or remains |
| --- | --- | --- |
| 1.23a–c · Delivery | Implemented, acceptance pending | Recipient routing, acknowledgement, delivery history and private webhooks. Run isolated delivery and recovery exercises under 1.23d. |
| 1.24a–b · Event evidence | Implemented, acceptance pending | Six event types and eight relationship rules. Measure accuracy and scope isolation under 1.24c. |
| 1.30–31 · Dashboard | Deferred | Measure keyboard, touch and assistive technology workflows. Live dashboard integration requires explicit approval. |
| 1.32a · [Blocked review](incidents.md#blocked-review) | Implemented, rollout pending | Owners can block with a reason, see it in the list and resume review. Both decisions enter history and audit. Apply migrations 036–037 before deployment. |
| 1.32b · [Scoped assignment](incidents.md#scoped-assignment) | Implemented, rollout pending | Owners manage assignment separately from review. Operators can read assigned summaries with an explicit grant. Apply 038–040 and the incident grants. |
| 1.32c · [Bulk decisions](incidents.md#bulk-decisions) | Implemented, acceptance pending | Preview up to ten owner decisions, confirm eligible cases and review individual outcomes. Deploy matching web and access builds with the current schema. |
| 1.32d · [Owner workflow acceptance](#pick-up-132d) | Next when testing resumes | Verify scope and permissions, concurrent edits, blocked delivery retries, escalation, history, keyboard and mobile access, retention and restore. |
| 1.33a · [Duplicate incidents](incidents.md#duplicate-incidents) | Implemented, rollout pending | Compare evidence and link or unlink cases. Apply 041–042 and update the access and archive grants. |
| 1.33b · [Event search](integrations.md#event-timeline) | Implemented, acceptance pending | Filter by outcome, review risk and approved summaries before pagination. Deploy matching access and web builds on the current schema. |
| 1.34a · [Retention policy](recovery.md#preview-retention) | Implemented, rollout pending | Apply 043, update the access grants, deploy the matching archive and console, and replace old deletion commands. |
| 1.34b · [Storage pressure](recovery.md#storage-pressure) | Implemented, acceptance pending | Database and archive capacity, agent backlog and disk warnings, missing and stale readings, and retention batch overflow. Host measurements require a publisher. |
| 1.34c · [Backup receipt reconciliation](recovery.md#backup-receipt-reconciliation) | Implemented, acceptance pending | Verify the trusted receipt and account for expiry, dependent records and the new audit entry before restore commits. |
| 1.34d · [Recovery timing](recovery.md#recovery-timing) | Implemented, acceptance pending | Report verified snapshot time, age, elapsed command time and clock warnings. Record the full service recovery during a drill. |
| 1.34e · [Delivery review after restore](recovery.md#delivery-review-after-restore) | Implemented, acceptance pending | Summarize routes, uncertain attempts and overdue escalations after expiry. Inspect a location in read-only pages before restarting the worker. |
| 1.35a · [Response preview safeguards](incidents.md#response-safeguards) | Implemented, acceptance pending | Show the three access and service checks alongside evidence quality. Deploy matching access and web builds for policy v2. |
| 1.35b · [Approval rehearsal](incidents.md#approval-rehearsal) | Implemented, acceptance pending | The owner console rechecks the case before each simulated decision. Votes remain local. No migration or permission change. |
| 1.35c · Rehearsal acceptance | Deferred | Verify the [failure and timing cases](#approval-rehearsal--31-december-2026) and confirm that the exercise never writes to the installation. |
| 1.36a · [Collector health](integrations.md#collector-health) | Implemented, acceptance pending | Owner inventory shows observed and received times, delay, queue counters and possible resets. Deploy matching access and web builds. |
| 1.36b · [Reading coverage](integrations.md#reading-coverage) | Implemented, acceptance pending | Compare current approval with CPU, memory and queue disk readings in the existing inventory view. Deploy matching access and web builds. |
| 1.36c · Inventory acceptance | Deferred | Verify [counter and evidence boundaries](#collector-health--31-december-2026), role isolation, late receipts, [reading permission changes](#reading-coverage--31-december-2026) and mobile use. |
| 1.37a · [Source reporting history](integrations.md#source-reporting-history) | Implemented, acceptance pending | Owners can review an open gap and recent closures in inventory. Deploy matching access and web builds. |
| 1.37b · [Reporting gap evidence](integrations.md#reporting-gap-evidence) | Implemented, acceptance pending | Open the retained detection or closure record directly in owner inventory. Deploy matching access and web builds. |
| 1.37c · Reporting history acceptance | Deferred | Exercise [window limits and access](#source-reporting-history--31-december-2026), [expired events](#reporting-gap-evidence--31-december-2026) and keyboard navigation. |
| 1.38a · [Notification delivery failures](notifications.md#review-delivery-failures) | Implemented, acceptance pending | Owners can filter affected incidents and compare failed recipients, webhooks and active escalations. Deploy the web bundle with the existing API. |
| 1.38b · [Delivery history by route](notifications.md#delivery-history-by-route) | Implemented, acceptance pending | Owners can inspect a failed recipient, webhook or escalation directly from the outcome. Deploy the web bundle with the existing history API. |
| 1.38c · Delivery view acceptance | Deferred | Verify [failure counts and scope](#notification-delivery-failures--31-december-2026), [history filters](#delivery-history-by-route--31-december-2026), focus and narrow screens. Keep worker exercises under 1.23d. |
| 1.39a · [Delivery attempt evidence](notifications.md#delivery-attempt-evidence) | Implemented, acceptance pending | Inspect the finished event in the attempt row. Deploy matching access and web builds. |
| 1.39b · [Related incident evidence](notifications.md#related-incident-evidence) | Implemented, acceptance pending | Inspect the matching rule and confidence for incident events and compare other attempts across routes. Deploy the web bundle with the existing normalized lookup. |
| 1.39c · Delivery evidence acceptance | Deferred | Verify [event identity and expiry](#delivery-attempt-evidence--31-december-2026), [related evidence](#related-incident-evidence--31-december-2026), owner scope and sample isolation. |
| 1.41a · [Delivery report pagination](notifications.md#delivery-report-pagination) | Implemented, acceptance pending | Browse 50 active incidents at a time with page counts and a persistent failure filter. Deploy matching access and web builds. |
| 1.41b · [Delivery lookup by incident ID](notifications.md#delivery-lookup-by-incident-id) | Implemented, acceptance pending | Find one active incident across pages and view all routes. Clear the lookup to restore the page and filter. Deploy matching access and web builds. |
| 1.41c · Delivery report acceptance | Deferred | Verify [paging and changes between reads](#delivery-report-pagination--31-december-2026), [scoped lookup](#delivery-lookup-by-incident-id--31-december-2026), navigation and sample isolation. |
| 1.42a · [Current delivery in incident details](incidents.md#delivery-status-in-incident-details) | Implemented, acceptance pending | Inspect current routes and open failed attempts beside the existing owner controls. Deploy the web bundle with the 1.41b access service. |
| 1.42b · [Delivery failures in the incident list](incidents.md#delivery-failures-in-the-incident-list) | Implemented, acceptance pending | The owner list flags current failures in the existing page read. Deploy matching access and web builds. |
| 1.42c · Incident delivery acceptance | Deferred | Verify [current outcomes and history](#current-delivery-in-incident-details--31-december-2026), [list indicators](#delivery-failures-in-the-incident-list--31-december-2026), role isolation and keyboard focus. |
| 1.43a · [Owner incident failure filter](incidents.md#filter-by-delivery-failure) | Implemented, acceptance pending | Filter the selected active state before pagination. Update access before web. |
| 1.43b · [Delivery report failure filter](notifications.md#delivery-report-pagination) | Implemented, acceptance pending | Filter across active states before pagination. Counts describe the current page. Update access before web. |
| 1.43c · Failure filter acceptance | Deferred | Verify both lists across page boundaries, recovery, lookup, cursor isolation and keyboard return. |
| 1.44a · [Persistent delivery failures](notifications.md#persistent-delivery-failures) | Implemented, acceptance pending | Show each failed route's age when known. Flag persistent failures at the configured threshold. Update access before web. |
| 1.44b · [Persistent failure summary](notifications.md#persistent-failures-across-pages) | Implemented, acceptance pending | Count incidents across pages and open the oldest known persistent route's incident. Update access before web. |
| 1.44c · Persistence acceptance | Deferred | Check age boundaries, counts, scope, lookup after recovery, keyboard return and query cost. |
| 1.45a · [Owner home alert](notifications.md#owner-home-alert) | Implemented, acceptance pending | Show persistent and unknown counts on Manage access. Open the filtered report in one step. Update access before web. |
| 1.45b · [Local failure reminders](notifications.md#local-failure-reminders) | Implemented, acceptance pending | Worker logs use shared counts, threshold and oldest persistent incident. Deploy matching access and notify binaries. |
| 1.45c · Alert acceptance | Deferred | Compare owner and worker readings in the same scope, including absent timestamps, restart and recovery. |
| 1.46a · [Read-only delivery check](notifications.md#read-only-delivery-check) | Implemented, acceptance pending | A supervisor can read scoped JSON counts and five exit states without running a batch. Upgrade credentials under 1.46b. |
| 1.46b · [Dedicated monitoring reader](notifications.md#provision-the-monitoring-reader) | Implemented, rollout pending | Provision the reader and separate password file before resuming checks. Native and Compose identities are separate from the worker. |
| 1.46c · Monitoring acceptance | Deferred | Verify [status and scope](#read-only-delivery-check--1-january-2027), [reader grants and deployment isolation](#dedicated-monitoring-reader--1-january-2027) and unchanged delivery behavior. |
| 1.47a · [Independent failure alerts](notifications.md#independent-failure-alerts) | Implemented, acceptance pending | Optional sender reads one check and exit code, records transitions and retries with a stable key. No delivery schedule is enabled. |
| 1.47b · [Local alert status](notifications.md#inspect-local-alert-status) | Implemented, acceptance pending | Read the active episode, observation time, pending opening or recovery and retry budget offline. The Compose profile mounts only read-only state. |
| 1.47c · Independent alert acceptance | Deferred | Verify [sender behavior](#independent-failure-alerts--1-january-2027) and [offline status](#local-alert-status--1-january-2027) across failures, recovery, restart and lock contention. |
| 1.48a · [Dismissal reasons](incidents.md#dismissal-reasons) | Implemented, acceptance pending | Owners see the current dismissal reason or an explicit unavailable label in the list and detail. Deploy access before web. |
| 1.48b · [Dismissal reason filter](incidents.md#filter-by-dismissal-reason) | Implemented, acceptance pending | Filter dismissed cases by their current reason across pages. Deploy access before web. |
| 1.48c · Dismissal review acceptance | Deferred | Verify [reason labels](#dismissal-reasons--1-january-2027) and [filtering](#dismissal-reason-filter--1-january-2027) across reopening, pagination, retention and restore. |
| 1.49a · [Assignment review](incidents.md#filter-by-assignment) | Implemented, acceptance pending | Filter unassigned and inactive assignments separately across active incident pages. Deploy access before web. |
| 1.49b · [Assign from the incident list](incidents.md#assign-from-the-incident-list) | Implemented, acceptance pending | Assign, reassign or clear an operator in an active row. Deploy the web bundle with the 1.49a access service. |
| 1.49c · Assignment review acceptance | Deferred | Verify [filtering and permission changes](#assignment-review--1-january-2027), [inline assignment](#inline-assignment--1-january-2027), page boundaries, operator isolation and keyboard return. |
| 1.50a · [Filter by assigned operator](incidents.md#filter-by-assignment) | Implemented, acceptance pending | Select one operator’s current assignments across pages. Deploy access before web. |
| 1.50b · [Assignment counts](incidents.md#assignment-counts) | Implemented, acceptance pending | Compare totals across matching pages before choosing an operator. Deploy access before web. |
| 1.50c · Assignment filter acceptance | Deferred | Verify current grants, counts, search combinations, page changes and keyboard return after reassignment. |
| 1.51a · [Saved incident filters](incidents.md#saved-incident-filters) | Implemented, acceptance pending | Save up to four searches in memory for the current owner session. Deploy access before web. |
| 1.51b · [Keyboard navigation for incident search](incidents.md#keyboard-navigation-for-incident-search) | Implemented, acceptance pending | Focus search from the list and move to the first match with Enter. Deploy the web bundle. |
| 1.51c · Incident search acceptance | Deferred | Verify session isolation, saved filters, current results, keyboard focus and narrow layouts. |
| 1.52a · [Find an incident by number](incidents.md#find-an-incident-by-number) | Implemented, acceptance pending | Open a known incident from owner search and return to the same filtered page. Deploy the web bundle. |
| 1.52b · [Copy an incident number](incidents.md#copy-an-incident-number) | Implemented, acceptance pending | Copy a reference from a row or case details, with a manual fallback. |
| 1.52c · Incident number acceptance | Deferred | Verify lookup, copying, scope, precision, cancellation, keyboard return and filtered pages. |
| 1.53a · [Navigate incidents in detail](incidents.md#navigate-incidents-in-detail) | Implemented, acceptance pending | Move between cases on one filtered page and return to the last viewed row. |
| 1.53b · [Cross-page incident navigation](incidents.md#cross-page-incident-navigation) | Implemented, acceptance pending | Review the first or last matching case on the adjacent page without returning to the list. |
| 1.53c · Navigation acceptance | Deferred | Verify fresh reads, filtered cursors, conflicts, cancellations and keyboard return across pages. |
| 2.01 · [Application monitoring comparison](application-health.md#application-monitoring-coverage) | Coverage review complete | Map 19 workflows to implementation evidence, privacy boundaries and acceptance checks. |
| 2.02 · [Project onboarding and permissions](application-health.md#configure-the-project) | Implemented, acceptance pending | Review the deployment, fields and sampling before approval. Edits discard consent and output. |
| 2.03e · [Local inbox permissions](application-health.md#authorize-the-local-inbox) | Implemented, acceptance pending | Require separate host grants on each receipt, raw read and expiry request. Keep issue permissions independent. |
| 2.04a · [Browser and React capture](application-health.md#browser-and-react-capture) | Implemented, acceptance pending | Report failed requests and React rendering errors using a browser policy and an explicit local sink. |
| 2.05a · [Node adapter lifecycle](application-health.md#node-adapter-lifecycle) | Implemented, acceptance pending | Bind approved Node capture to a bounded sender with delivery grants, queue counters and repeatable shutdown. |
| 2.06a · [PHP capture policy](application-health.md#php-capture-policy) | Implemented, acceptance pending | Generate a PHP policy and check the approved signals, sampling and deployment against host settings. |
| 2.07a · [Occurrence causes and breadcrumbs](application-health.md#occurrence-causes-and-breadcrumbs) | Implemented, acceptance pending | Inspect explicit causes and earlier coded activity beside the selected stack trace. |
| 2.08a · [Issue review across releases](application-health.md#issue-review-across-releases) | Implemented, acceptance pending | Keep the selected group across release jumps and distinguish regression from manual reopen in sample history. |
| 2.09a · [Service relationships and latency](application-health.md#service-relationships-and-latency) | Implemented, acceptance pending | Compare traced service paths by p50, p95 and known failure outcomes from the Checkout p95 card. |
| 2.10a · [Operational signals](application-health.md#operational-signals) | Implemented, acceptance pending | Filter coded log counts and inspect database distributions and the latest linked job runs. |
| 2.11a · [Web Vitals by release](application-health.md#web-vitals-by-release) | Implemented, acceptance pending | Compare p75 browser measurements and sample counts for the same page across releases. |
| 2.12a · [Uptime and job schedule controls](application-health.md#uptime-and-job-schedule-controls) | Implemented, acceptance pending | Preview and apply separate uptime and job schedules, maintenance windows, escalation and recovery decisions. |
| 2.13a · [Saved service views and alert previews](application-health.md#saved-service-views-and-alert-previews) | Implemented, acceptance pending | Save service and operation filters per environment and preview alert thresholds with independent sample minimums. |
| 2.13b · [Coded application feedback](application-health.md#coded-application-feedback) | Implemented, acceptance pending | Attach optional coded feedback to one issue with explicit consent, expiry and immediate removal. |
| 2.14a · [Application dependency inventory](application-health.md#application-dependency-inventory) | Implemented, acceptance pending | Compare scoped declaration and deployment snapshots by release, version and dependency relationship. |
| 2.15a · [Reviewed advisory records](application-health.md#reviewed-advisory-records) | Implemented, acceptance pending | Review scoped report revisions, repeated entries, source and expiry without inferring status from inventory. |
| 2.16a · [Remediation evidence and owner status](application-health.md#remediation-evidence-and-owner-status) | Implemented, acceptance pending | Inspect owner, release, reported change and independent verification evidence for reviewed records. |
| 2.17a · [Approved report coverage](application-health.md#approved-report-coverage) | Implemented, acceptance pending | Review website, API and container coverage by release, owner, approved source and evidence freshness. |
| 2.18a · [Monitor-only network summaries](application-health.md#monitor-only-network-summaries) | Implemented, acceptance pending | Inspect hourly gateway, firewall, DNS, VPN and network totals with independent coverage and a gaps filter. |
| 2.19a · [Traffic and availability review](application-health.md#traffic-and-availability-review) | Implemented, acceptance pending | Review expected and unexpected gateway peaks alongside hourly service check outcomes. |
| 2.20a · [Mail authentication and reports](application-health.md#mail-authentication-and-reports) | Implemented, acceptance pending | Review SPF, DKIM and DMARC counts, gateway warnings and reversible user reports without message content. |
| 2.20b · [Quarantine review and exception previews](application-health.md#quarantine-review-and-exception-previews) | Implemented, acceptance pending | Preview a held item decision with a reason, revision, expiry and independent review requirements. |
| 2.21a · [Adapter health and measurement readiness](application-health.md#adapter-health-and-measurement-readiness) | Implemented, acceptance pending | Reconcile sender counters and summarize optional aggregate SDK overhead, redaction and navigation measurements. |
| 2.21b · Runtime measurements | Deferred | Benchmark SDK overhead, redaction, loss and interaction cost after implementation. |
| 2.22a · [Private release frame mapping](application-health.md#private-release-frame-mapping) | Implemented, acceptance pending | Match error and cause positions to reviewed release aliases and original lines in local diagnostics. |
| 2.22b · [Frame coverage by release](application-health.md#frame-coverage-by-release) | Implemented, acceptance pending | Separate exact matches, label-only frames, unknown symbols and missing stacks by runtime with a direct link to an affected issue. |
| 2.23a · [Browser release adoption](application-health.md#browser-release-adoption) | Implemented, acceptance pending | Compare aggregate session shares across releases using the same reporting intervals. |
| 2.23b · [Crash-free regression preview](application-health.md#crash-free-regression-preview) | Implemented, acceptance pending | Evaluate deployment windows against a minimum session count and an exact crash-free drop threshold. |
| 2.24a · [Consented browser readings](application-health.md#consented-browser-readings) | Implemented, acceptance pending | Collect final Web Vitals for one approved navigation with consent checks, revocation and a short in-memory lifetime. |
| 2.24b · [Web Vitals policy setup](application-health.md#web-vitals-policy-setup) | Implemented, acceptance pending | Build a separate local policy for approved pages and metrics, with a preview and reapproval on edits. |
| 2.24c · [Offline Web Vitals report](application-health.md#offline-web-vitals-report) | Implemented, acceptance pending | Validate a local batch against the approved deployment, page and metric selections and report p75 only with enough readings. |
| 2.24d · [Page performance budgets](application-health.md#page-performance-budgets) | Implemented, acceptance pending | Compare page p75 values across releases, with separate limits per metric and a minimum sample size. |
| 2.25a · [CPU self time by release](application-health.md#cpu-self-time-by-release) | Implemented, acceptance pending | Compare sampled function self time by operation, runtime and mode across two releases. |
| 2.25b · [Contributing profile traces](application-health.md#contributing-profile-traces) | Implemented, acceptance pending | Open the contributing trace, flame graph and selected call path from a release value. |
| 2.25c · [Offline profile comparison](application-health.md#offline-profile-comparison) | Implemented, acceptance pending | Compare two release codebooks in a local profile-only batch and emit aggregate self time, sample coverage and differences. |
| 2.25d · [Continuous profile windows](application-health.md#continuous-profile-windows) | Implemented, acceptance pending | Limit continuous stack aggregation and distinguish skipped, discarded, published and rejected samples. |
| 2.25e · [Sampling coverage by release](application-health.md#sampling-coverage-by-release) | Implemented, acceptance pending | Review the share of published samples, omitted observations and simulated helper time beside continuous self time. |
| 2.26a · [Affected sessions by issue](application-health.md#affected-sessions-by-issue) | Implemented, acceptance pending | Show aggregate session impact in the issue list and detail, with explicit gaps and minimum cohort handling. |
| 2.26b · [Shared session hours](application-health.md#shared-session-hours) | Implemented, acceptance pending | Compare affected-session rates over hours with traffic on both releases and provide an aggregate-only report command. |
| 2.27a · [Application reporting status](application-health.md#application-reporting-status) | Implemented, acceptance pending | Show per-deployment receipt freshness, pending setup, delay, explicit disconnection and unknown coverage. |
| 2.27b · [Deployment setup shortcuts](application-health.md#deployment-setup-shortcuts) | Implemented, acceptance pending | Open a local policy draft directly from the selected deployment without granting consent or enabling capture. |
| 2.27c · [Deployment reporting coverage](application-health.md#deployment-reporting-coverage) | Implemented, acceptance pending | Keep missing deployments visible in Reporting and the offline roster report. Reject unexpected deployments and conflicting check intervals. |
| 2.28a · [Service alert history](application-health.md#service-alert-history) | Implemented, acceptance pending | Review sustained latency and failure alerts on each path with independent sample minimums and recovery history. |
| 2.28b · [Service delivery rehearsal](application-health.md#service-delivery-rehearsal) | Implemented, acceptance pending | Simulate delivery attempts, retry outcomes and duplicate suppression in each path’s alert history. |
| 2.28c · [Offline service alert report](application-health.md#offline-service-alert-report) | Implemented, acceptance pending | Apply the same service thresholds and delivery rehearsal to one approved path of offline half-hour aggregates. |
| 2.29a · [Application issue permissions](application-health.md#application-issue-permissions) | Implemented, acceptance pending | Offer a local inbox callback for deployment-specific issue access, role expiry and eligible assignees. |
| 2.29b · [Local project membership](application-health.md#local-project-membership) | Implemented, acceptance pending | Manage deployment members in memory with revision checks, directory eligibility and a bounded history of accepted changes. |
| 2.29c · [Sample membership editor](application-health.md#sample-membership-editor) | Implemented, acceptance pending | Change sample roles, expiry and membership in the selected deployment’s setup dialog and review recent decisions in place. |
| 2.29d · [Receiver capacity limits](application-health.md#receiver-capacity-limits) | Implemented, acceptance pending | Apply optional record and payload limits during receiver admission and report retained capacity through a separate grant. |
| 2.29e · [Receiver capacity preview](application-health.md#receiver-capacity-preview) | Implemented, acceptance pending | Compare sample retained records and payload bytes with proposed limits directly in Reporting. |
| 2.30a · [Runtime overhead budgets](application-health.md#runtime-overhead-budgets) | Implemented, acceptance pending | Compare elapsed time, CPU, peak memory and settled delivery loss by workload and sink mode in an offline report. |
| 2.30b · [Runtime budget rehearsal](application-health.md#runtime-budget-rehearsal) | Implemented, acceptance pending | Explore fictional runtime costs and delivery loss across three sink modes with editable limits and queue recovery. |
| 2.31a · [Trace timing from operations](application-health.md#trace-timing-from-operations) | Implemented, acceptance pending | Inspect slow calls and uniquely linked job timing in place, with a matching CPU profile when available. |
| 2.31b · [Coded log and service traces](application-health.md#coded-log-and-service-traces) | Implemented, acceptance pending | Find coded log series, open their observations and inspect path timing with same-release log context. |
| 2.31c · [Linked issue occurrences](application-health.md#linked-issue-occurrences) | Implemented, acceptance pending | Open an exact fault occurrence from the selected trace, preserving the dashboard scope and selecting the correct issue status. |
| 2.32a · [Inline issue assignment](application-health.md#inline-issue-assignment) | Implemented, acceptance pending | Assign or release a sample issue from its row without switching evidence and restore the last assignment with Undo. |
| 2.32b · [Saved issue queues](application-health.md#saved-issue-queues) | Implemented, acceptance pending | Search and sort issues, narrow by ownership or regression and restore up to eight in-memory queues per environment. |
| 2.32c · [Multi issue assignment](application-health.md#multi-issue-assignment) | Implemented, acceptance pending | Select visible issue groups, review eligible counts and reverse exactly the assignments changed in the last batch. |
| 2.32d · [Issue decision confirmation](application-health.md#issue-decision-confirmation) | Implemented, acceptance pending | Review the full issue scope and record a required reason in a resolution or reopening dialog. |
| 2.32e · [Issue queue keyboard navigation](application-health.md#issue-queue-keyboard-navigation) | Implemented, acceptance pending | Move between visible issue titles and return from evidence without changing the current filters or checked rows. |
| 2.32f · [Issue evidence shortcuts](application-health.md#issue-evidence-shortcuts) | Implemented, acceptance pending | Inspect the top frame and jump directly to available evidence for the selected issue occurrence. |
| 2.33a · [Check history and failure filters](application-health.md#check-history-and-failure-filters) | Implemented, acceptance pending | Browse all recorded check-ins, filter failed or timed-out observations and open linked traces from the same release. |
| 2.33b · [Outage evidence and recovery history](application-health.md#outage-evidence-and-recovery-history) | Implemented, acceptance pending | Browse all outages for a schedule and inspect missed deadlines, observed failures, recovery and routing decisions. |
| 2.33c · [Schedule impact comparison](application-health.md#schedule-impact-comparison) | Implemented, acceptance pending | Compare current and proposed check deadlines, outage counts and route decisions, with independent undo for each sample schedule. |
| 2.34a · [Workspace search navigation](preview.md#workspace-search-navigation) | Implemented, acceptance pending | Search all sample incidents and assets, switch result types and navigate across pages without losing inline decisions. |
| 2.34b · [App health search shortcuts](preview.md#app-health-search-shortcuts) | Implemented, acceptance pending | Jump from workspace search to the issue queue, uptime, jobs, services, operations, release comparison or reporting. |
| 2.34c · [Workspace incident filters](preview.md#workspace-incident-filters) | Implemented, acceptance pending | Assign sample incidents to yourself and narrow workspace results by decision, ownership and severity with updated counts. |
| 2.34d · [Overview ownership filters and assignment undo](preview.md#overview-ownership-filters-and-assignment-undo) | Implemented, acceptance pending | The sample incident overview supports saved owner filters and shares one assignment undo with workspace search. |
| 2.34e · [Saved workspace searches](preview.md#saved-workspace-searches) | Implemented, acceptance pending | Save and reopen search terms, result type and incident filters in the current sample tab. |
| 2.34f · [Workspace search shortcuts](preview.md#workspace-search-shortcuts) | Implemented, acceptance pending | Open saved workspace searches directly from the header with current sample match counts. |
| 2.34g · [Return to workspace results](preview.md#return-to-workspace-results) | Implemented, acceptance pending | Return from an App health tool to the search terms, page and selected shortcut in one step. |
| 2.35a · [Explicit trace handoff](application-health.md#explicit-trace-handoff) | Implemented, acceptance pending | Link timed browser and Node operations with an approved, scoped parent reference. |
| 2.35b · [Trace coverage and parent timing](application-health.md#trace-coverage-and-parent-timing) | Implemented, acceptance pending | Explain missing parents, overlapping spans and unobserved time in local diagnostics and both timing views. |
| 2.35c · [Direct child timing](application-health.md#direct-child-timing) | Implemented, acceptance pending | Rank parent spans by the largest interval without a recorded child and show coverage without double-counting concurrent work. |
| 2.35d · [Offline trace quality](application-health.md#offline-trace-quality) | Implemented, acceptance pending | Summarize timing coverage, unresolved links, mixed runtimes and error correlation without exporting individual observations. |
| 2.35e · [Trace quality review](application-health.md#trace-quality-review) | Implemented, acceptance pending | Filter current traces by timing and link quality and inspect a contributing observation from Service timing. |
| 2.36a · [Shared issue identifiers](application-health.md#shared-issue-identifiers) | Implemented, acceptance pending | Accept Go fault groups in the local receiver and reuse the event contract for all issue identifiers. |
| 2.36b · [Filtered inbox pages](application-health.md#filtered-inbox-pages) | Implemented, acceptance pending | Filter local issue groups by decision, owner, regression history, operation and fault using bounded reads. |
| 2.36c · [Local inbox workload](application-health.md#local-inbox-workload) | Implemented, acceptance pending | Count ownership, regressions and hits across active inbox groups without exposing histories or double-counting merged groups. |
| 2.36d · [Batch inbox assignment](application-health.md#batch-inbox-assignment) | Implemented, acceptance pending | Assign or release up to 25 selected open issues in one transaction with version checks and per-group history. |
| 2.36e · [Undo inbox assignment](application-health.md#undo-inbox-assignment) | Implemented, acceptance pending | Restore the latest changed batch for the same reviewer with fresh grants, version checks and an audit entry. |
| 2.36f · [Inbox merge preview](application-health.md#inbox-merge-preview) | Implemented, acceptance pending | Preview group eligibility, combined hits, destination ownership and retained history before a permanent local merge. |
| 2.36g · [Merged issue navigation](application-health.md#merged-issue-navigation) | Implemented, acceptance pending | Resolve a historical source to its primary issue and page through the primary group’s merged sources under the existing read grant. |
| 2.36h · [Issue comparison across releases](application-health.md#issue-comparison-across-releases) | Implemented, acceptance pending | Compare current local issue status, ownership and merge destinations across authorized releases of one service. |
| 2.37a · [Application termination reports](application-health.md#application-termination-reports) | Implemented, acceptance pending | Summarize approved hourly termination counts by release and withhold crash rates when reporting is incomplete. |
| 2.37b · [Crash evidence by hour](application-health.md#crash-evidence-by-hour) | Implemented, acceptance pending | Show sample termination categories and release coverage with filters for confirmed crashes and gaps. |
| 2.37c · [Shared termination hours](application-health.md#shared-termination-hours) | Implemented, acceptance pending | Compare crash rates over the same reported hours and count missing, unknown and zero-traffic exclusions separately. |
| 2.37d · [Crash regression preview](application-health.md#crash-regression-preview) | Implemented, acceptance pending | Evaluate shared coverage, release volumes and candidate crashes before comparing unrounded termination rates. |
| 2.38a · [Replay action navigation](application-health.md#replay-action-navigation) | Implemented, acceptance pending | Seek directly to a fault, warning or request in an authorized action history and jump between those steps in the sample player. |
| 2.38b · [Replay playback controls](application-health.md#replay-playback-controls) | Implemented, acceptance pending | Step through a sample replay, vary playback speed and see event timing relative to the error. |
| 2.38c · [Replay evidence links](application-health.md#replay-evidence-links) | Implemented, acceptance pending | Jump from a paused replay marker to its HTTP span, warning or error stack and return at the same position. |
| 2.38d · [Replay policy preview](application-health.md#replay-policy-preview) | Implemented, acceptance pending | Generate local browser action rules in Project setup using the same code and lifetime limits as the SDK. |
| 2.38e · [Permission checked playback](application-health.md#permission-checked-playback) | Implemented, acceptance pending | Play a bounded action history one authorized frame at a time and clear the viewer on cancellation. |
| 2.39a · [Log event explorer](application-health.md#log-event-explorer) | Implemented, acceptance pending | Switch from coded log series to individual events and open the unique issue occurrence directly. |
| 2.39b · [Log filters by deployment and issue](application-health.md#log-filters-by-deployment-and-issue) | Implemented, acceptance pending | Narrow log events and series by runtime, release and trace linkage, including records without a trace. |
| 2.39c · [Saved log views](application-health.md#saved-log-views) | Implemented, acceptance pending | Save and reapply up to eight log queries per deployment and time range in the current App health session. |
| 2.39d · [Log volume timeline](application-health.md#log-volume-timeline) | Implemented, acceptance pending | Inspect log volume across six intervals and focus the results and trace links on one interval. |
| 2.39e · [Log count preview](application-health.md#log-count-preview) | Implemented, acceptance pending | Preview a log count threshold across consecutive intervals and jump to each qualifying interval. |
| 2.40a · [Custom dashboard shortcuts](application-health.md#custom-dashboard-shortcuts) | Implemented, acceptance pending | Pin frequently used App health panels and open them directly with the current deployment filters. |
| 2.40b · [Dashboard summary layout](application-health.md#dashboard-summary-layout) | Implemented, acceptance pending | Choose and reorder summary cards, including a direct shortcut from the error count to the issue queue. |
| 2.40c · [Named dashboard layouts](application-health.md#named-dashboard-layouts) | Implemented, acceptance pending | Switch between eight session layouts and undo the most recent change to a saved layout. |
| 2.40d · [Operational summary cards](application-health.md#operational-summary-cards) | Implemented, acceptance pending | Add optional counts for error logs and slow database calls and a mapped frame percentage for the selected scope. |
| 2.40e · [Direct operational navigation](application-health.md#direct-operational-navigation) | Implemented, acceptance pending | Open error events or database timing directly from dashboard cards, shortcuts and workspace search. |
| 2.41a · [Slow database call explorer](application-health.md#slow-database-call-explorer) | Implemented, acceptance pending | Index slow database spans once per report and page through series or individual calls, longest first. |
| 2.41b · [Database release comparison](application-health.md#database-release-comparison) | Implemented, acceptance pending | Compare p95 duration and slow call share for a matching operation and runtime across two releases. |
| 3.01a · [Read-only identity sources](integrations.md#read-only-identity-sources) | Implemented, acceptance pending | Compare approved directory and local account exports using explicit links, with a permission and removal checklist. |
| 3.02a · [Account history and service ownership](integrations.md#account-history-and-service-ownership) | Implemented, acceptance pending | Compare administrative groups, account states and service owners across two approved pairs of exports. |
| 3.03a · [Role reconciliation](integrations.md#role-reconciliation) | Implemented, acceptance pending | Compare reported application, directory and database assignments, owner aliases and direct or inherited access paths. |
| 3.04a · [Scheduled privilege reviews](integrations.md#scheduled-privilege-reviews) | Implemented, acceptance pending | Schedule user privilege checks by directory alias and time zone. Record owner decisions, cancellation and follow-up. |
| 3.04b · [Privilege review reminders](integrations.md#scheduled-privilege-reviews) | Implemented, acceptance pending | Show due and flagged counts across all pages and the oldest due time in Access reviews. |
| 3.04c · [Retained privilege history](integrations.md#scheduled-privilege-reviews) | Implemented, acceptance pending | Page through older decisions from the selected schedule without losing the list position. |
| 3.04d · [Privilege recovery checks](recovery.md#privilege-review-recovery) | Implemented, acceptance pending | Validate schedules and decision fields offline and reconcile retained revisions before restore commits. |
| 3.05a · [Team roles and management devices](integrations.md#team-roles-and-management-devices) | Implemented, acceptance pending | Filter named members by device, inventory role or assigned-summary access. Review recent changes within the owner scope. |
| 3.06a · [Database audit evidence](integrations.md#database-audit-evidence) | Implemented, acceptance pending | Review approved database activity, attribution gaps and explicit evidence of changes to stored data. |
| 3.07a · [Selected table change streams](integrations.md#selected-table-change-streams) | Implemented, acceptance pending | Reconcile masked batches for approved tables, identify gaps and expiry, and calculate resume positions for external confirmation. |
| 3.08a · [Sensitive data and export review](integrations.md#sensitive-data-and-export-review) | Implemented, acceptance pending | Correlate approved resource classifications with export attempts, protection requirements, deadlines and reported alerts. |
| 3.09a · [Cloud account evidence](integrations.md#cloud-account-evidence) | Implemented, acceptance pending | Compare approved cloud metadata against account, region, resource and expected check boundaries. |
| 3.10a · [Cloud assessment guidance](integrations.md#cloud-assessment-guidance) | Implemented, acceptance pending | Review ten original checks with evidence requirements, risk ownership, remediation and exception expiry. |
| 3.11a · [Backup and restore evidence](integrations.md#backup-and-restore-evidence) | Evidence comparison implemented, drill pending | Compare reported backup age, recovered coverage and service reopening with explicit targets. No restore executed. |
| 3.12a · [Permission change previews](integrations.md#permission-change-previews) | Implemented, acceptance pending | Review temporary suspension or removal in a single assignment row. Require reported independent review, continuity and recovery checks. |
| 3.13a · [Release health comparison](application-health.md#release-health-comparison) | Implemented, acceptance pending | Compare crash-free session aggregates, interval coverage and unknown outcomes over equal deployment windows. |
| 3.13b · [Go application adapter](application-health.md#go-application-adapter) | Implemented, acceptance pending | Generate a Go capture policy and admit coded events to a bounded in-memory queue for offline processing. |
| 4.01a · [Cross-source incident timeline](incidents.md#cross-source-incident-timeline) | Sample implemented, acceptance pending | Inspect linked host, application, network and identity evidence, conflicts and missing coverage in sample incidents. |
| 4.02a · [Behavior and reviewed context](incidents.md#behavior-and-reviewed-context) | Sample implemented, acceptance pending | Compare synthetic activity with separate routine and planned-work medians and show review expiry. |
| 4.03a · [Endpoint evidence review](incidents.md#endpoint-evidence-review) | Implemented, acceptance pending | Compare scoped file and service revisions and display collector and recovery evidence alongside asset details. |
| 4.04a · [Evidence preservation and custody](incidents.md#evidence-preservation-and-custody) | Export and manual checkpoints implemented, continuous sealing pending | Preserve source-scoped encrypted event or audit exports. Verify them offline against independent custody receipts. |
| 4.04b · [Scoped audit checkpoints](recovery.md#scoped-audit-checkpoints) | Manual comparison implemented, acceptance pending | Detect changes to retained audit windows against independent digests, including entries without source attribution. |
| 4.05a · [Versioned response playbooks](incidents.md#versioned-response-playbooks) | Dry run implemented, approval and acceptance pending | Model a heartbeat, queue or watch scenario with prerequisites, conflict handling and two fictional reviews. |
| 4.06a · [Recovery verification criteria](incidents.md#recovery-verification-criteria) | Simulation implemented, recovery exercises pending | Compare paired synthetic readings before confirming an outcome or restored state. |
| 4.07a · [Bounded request profiling](application-health.md#bounded-request-profiling) | Local helper and sample implemented, acceptance pending | Bound approved numeric samples, label unique HTTP matches and select frames in either profile view. |
| 4.08a · [Restricted action replay](application-health.md#restricted-action-replay) | Local helper and sample implemented, acceptance pending | Require scoped consent, preapproved action aliases and per-frame authorization. Bound memory and retention. |
| 4.09a · [Interaction timing and diagnostic links](application-health.md#interaction-timing-and-diagnostic-links) | Local helper and sample implemented, acceptance pending | Show scoped desktop and mobile web timings with shortcuts to the matched profile and sample replay. |
| 4.10a · [Windows agent packaging](integrations.md#windows-agent-packaging) | Unsigned lab package built, platform validation pending | Build a separate unsigned Windows amd64 heartbeat package with local file checks and no background service. |
| 5.01a · [Single-node capacity review](recovery.md#single-node-capacity-review) | Offline report implemented, benchmark pending | Review minute-level capacity targets, workload coverage and pressure without running a benchmark. |
| 5.02a · [Disconnected delivery reconciliation](recovery.md#disconnected-delivery-reconciliation) | Offline review implemented, exercises pending | Track contiguous acknowledgments and discrepancies per location, source and queue generation. |
| 5.03a · [Failover recovery objectives](recovery.md#failover-recovery-objectives) | Offline review implemented, exercises pending | Evaluate reopening and recovery point targets per drill while retaining unresolved delivery evidence. |
| 5.04a · [Deployment cost comparison](recovery.md#deployment-cost-comparison) | Offline review implemented, exercises pending | Compare full-window cost and effort for matched native, Compose and optional Kubernetes runs. |
| 5.05a · [Staged offline upgrade review](integrations.md#staged-offline-upgrade-review) | Offline review implemented, exercises pending | Compare both verified package digests and check stage order, backup, queue, recovery and schema declarations. |
| 5.06a · [Mobile emergency access preview](integrations.md#mobile-emergency-access-preview) | Sample implemented, production access pending | Show fictional registered-phone eligibility, short expiry and local revocation with aggregate counts only. |
| 5.07a · [Enterprise acceptance plan](recovery.md#enterprise-acceptance-plan) | Plan recorded, acceptance deferred | Define release evidence and hold criteria across operator, service, platform and support workflows. |

### Where to continue

When testing resumes, complete 1.32d against the [owner API](incidents.md#owner-api), [batch handlers](../internal/access/bulk_decisions.go) and [decision UI](../apps/web/src/BulkDecisions.tsx). Include [grouping and recovery checks](#duplicate-incidents--30-december-2026) in that run.

### Pick up 1.32d

1. Prepare an isolated environment with the matching migration, grant, web, access and archive builds. Establish Phase 1 owner and device prerequisites first.
2. Use synthetic owner and operator data to review assignment, grouping, concurrent decisions and role boundaries. Check keyboard and mobile operation.
3. Reconcile history, delivery, escalation, expiry and restore results. Record limitations before advancing through the module order.
4. Keep 1.31 live dashboard integration pending explicit approval. Keep 5.01b and active multi-site services pending sustained measurements.

| Area | Entry point |
| --- | --- |
| Independent alerts | [Sender and state](../cmd/delivery-alert/state.go), [local status](../cmd/delivery-alert/status.go) and [recovery guide](notifications.md#operational-recovery) |
| Storage and owner decisions | [Schema migrations](../db/migrations), [incident handlers](../internal/access/incidents.go) and [audit operations](../internal/events/audit.go) |
| Owner list and decisions | [Owner console](../apps/web/src/OwnerResponses.tsx), [assignment editor](../apps/web/src/IncidentAssignment.tsx) and [shared decision menu](../apps/web/src/CaseActions.tsx) |
| Duplicate groups | [Link transactions](../internal/access/duplicates.go) and [comparison panel](../apps/web/src/DuplicateIncidents.tsx) |
| Event search | [Filter rules](../internal/events/search.go), [feed](../internal/events/feed.go) and [timeline](../apps/web/src/EventTimeline.tsx) |
| Retention | [Policy and counts](../internal/store/retention.go), [archive workflow](../cmd/archive/retention.go), [owner preview](../apps/web/src/RetentionPreview.tsx) and [restore reconciliation](../cmd/archive/recovery.go) |
| Backup receipts | [Receipt reader](../cmd/archive/receipt.go), [verification](../cmd/archive/files.go) and [recovery counts](recovery.md#interpret-recovery-counts) |
| Recovery timing | [Command timings](../cmd/archive/timing.go), [snapshot header](../cmd/archive/snapshot.go) and [drill worksheet](recovery.md#record-a-recovery-drill) |
| Storage pressure | [Host readings](../cmd/archive/storage.go), [owner summary](../internal/access/storage.go) and [warning panel](../apps/web/src/StoragePressure.tsx) |
| Delivery and recovery | [Worker](../cmd/notify/queue.go), [reminder query](../internal/notification/reminder.go), [delivery report](../internal/access/notifications.go), [incident lookup](../apps/web/src/DeliveryLookup.tsx), [incident delivery](../apps/web/src/IncidentDelivery.tsx), [failure filter](../apps/web/src/DeliveryList.tsx), [attempt history](../apps/web/src/DeliveryHistory.tsx), [event lookup](../internal/access/normalized.go), [restore summary](../cmd/archive/delivery.go) and [incident pages](../cmd/archive/delivery_page.go) |
| Response preview | [Server policy](../internal/access/response.go), [client checks](../apps/web/src/responseSafeguards.ts), [shared preview](../apps/web/src/ResponsePreview.tsx) and [owner workflow](incidents.md#preview-a-response) |
| Source inventory | [Inventory query](../internal/access/inventory.go), [reading permissions](../apps/web/src/readingPermissions.ts), [coverage table](../apps/web/src/Inventory.tsx) and [owner counters](../apps/web/src/CollectorHealth.tsx) |
| Reporting history | [Gap reconciliation](../internal/store/gaps.go), [heartbeat recovery](../internal/store/heartbeat.go), [owner query](../internal/access/reporting.go), [gap list](../apps/web/src/ReportingHistory.tsx) and [event lookup](../internal/access/normalized.go) |

With each milestone push, update this handoff and the relevant module guide in the same commit. Record the next task, migration and permission changes, remaining checks and any rollout limits. Add verification evidence to the phase checklist only after the checks run. Keep local working notes and private fixtures out of Git.

## Integration history

| Date | Source | Base → tip | Integrated changes | Outstanding work |
| --- | --- | --- | --- | --- |
| 31 December 2026 | `ui/accessible-incident-review` | [`23764c1`](https://github.com/maazwaqar33/Wardstack/commit/23764c1a9f16e272f00954645fc09ab4fa506eee) → [`076b1fd`](https://github.com/maazwaqar33/Wardstack/commit/076b1fd4fe4905036d7b1f0b8b1b452e54a4f350) | Fast-forwarded [12 commits](https://github.com/maazwaqar33/Wardstack/compare/23764c1a9f16e272f00954645fc09ab4fa506eee...076b1fd4fe4905036d7b1f0b8b1b452e54a4f350). Owner rehearsal rechecks (1.35b), collector health and permissions (1.36a–b), reporting gaps and evidence (1.37a–b), delivery failures and route history (1.38a–b), attempt and incident evidence (1.39a–b), pagination and lookup (1.41a–b), incident delivery details (1.42a). | Module acceptance deferred. Keep the original commits for review. |
| 31 December 2026 | `main` | [`076b1fd`](https://github.com/maazwaqar33/Wardstack/commit/076b1fd4fe4905036d7b1f0b8b1b452e54a4f350) → [`c28670e`](https://github.com/maazwaqar33/Wardstack/commit/c28670e96cda310137631eace7b8774744b7533e) | [1.42b](#delivery-failures-in-the-incident-list--31-december-2026) adds the owner list indicator and aligns report ordering with current route outcomes. | Deploy access and web together. Acceptance deferred under 1.42c. Follow-up in [1.43a](#owner-incident-failure-filter--31-december-2026). |
| 31 December 2026 | `main` | [`0116da1`](https://github.com/maazwaqar33/Wardstack/commit/0116da12e19a4e443982c0bab3906d5156703e91) → [`2d54ab4`](https://github.com/maazwaqar33/Wardstack/commit/2d54ab425de17a39a6675eb239bb9ace5a7daa9f) | [1.43a](#owner-incident-failure-filter--31-december-2026) filters the owner incident list across pages. No additional incoming commits since the previous handoff. | Update access before web. Acceptance deferred. Follow-up in [1.43b](#delivery-report-failure-filter--31-december-2026). |
| 31 December 2026 | `main` | [`e924356`](https://github.com/maazwaqar33/Wardstack/commit/e924356279a40500c540d4e59c78a8e2b3e5b33f) → [`25a66b8`](https://github.com/maazwaqar33/Wardstack/commit/25a66b8856f4683f7b5997101b853a90a7d4f339) | [1.43b](#delivery-report-failure-filter--31-december-2026) filters the delivery report across pages and keeps direct lookup independent. No incoming branch changes. | Update access before web. Acceptance deferred under 1.43c. Follow-up in [1.44a](#persistent-delivery-failures--31-december-2026). |
| 31 December 2026 | `main` | [`d4457db`](https://github.com/maazwaqar33/Wardstack/commit/d4457db4d38eae55ab31b1b586d6773e7135afe5) → [`d6fc42a`](https://github.com/maazwaqar33/Wardstack/commit/d6fc42a8a149c7b5ee231db59ba5030ab44daed6) | [1.44a](#persistent-delivery-failures--31-december-2026) adds per-route failure ages and a configurable persistence threshold. No incoming branch changes. | Update access before web. Acceptance deferred. Follow-up in [1.44b](#persistent-failure-summary--1-january-2027). |
| 1 January 2027 | `main` | [`dacdbfd`](https://github.com/maazwaqar33/Wardstack/commit/dacdbfdc7bcc6056c4cf050d7dad90993a550691) → [`56977a9`](https://github.com/maazwaqar33/Wardstack/commit/56977a9dd75abe44530062ea5e79be610705b8eb) | [1.44b](#persistent-failure-summary--1-january-2027) adds report-wide counts and a shortcut to the oldest persistent failure. No incoming branch changes. | Update access before web. Acceptance deferred under 1.44c. Follow-up in [1.45a](#owner-home-alert--1-january-2027). |
| 1 January 2027 | `main` | [`3a340a7`](https://github.com/maazwaqar33/Wardstack/commit/3a340a75bd9f6f9c6f07126317a08b5a06b5f254) → [`10ebcc1`](https://github.com/maazwaqar33/Wardstack/commit/10ebcc11b95f15bd82ead125c81962f475f0f947) | [1.45a](#owner-home-alert--1-january-2027) adds a counts-only owner read and a direct path from Manage access to filtered delivery review. No incoming branch changes. | Update access before web. Acceptance deferred. Follow-up in [1.45b](#local-failure-reminders--1-january-2027). |
| 1 January 2027 | `main` | [`1893ea1`](https://github.com/maazwaqar33/Wardstack/commit/1893ea18cc7de9e81476dc816dec7c7d55a93033) → [`bcb6064`](https://github.com/maazwaqar33/Wardstack/commit/bcb6064f53645edd1c4e71d5d3de76c593e3281f) | [1.45b](#local-failure-reminders--1-january-2027) aligns worker reminders with owner failure counts and the oldest persistent incident. No incoming branch changes. | Deploy access and notify with the same threshold. Acceptance deferred under 1.45c. Follow-up in [1.46a](#read-only-delivery-check--1-january-2027). |
| 1 January 2027 | `main` | [`0e8735a`](https://github.com/maazwaqar33/Wardstack/commit/0e8735a65aea46c505fa8f3e562f40674573ca92) → [`d289408`](https://github.com/maazwaqar33/Wardstack/commit/d289408b2a09bd77ebdca2abe888e3ab6075ba73) | [1.46a](#read-only-delivery-check--1-january-2027) adds scoped delivery failure counts and exit codes for local supervisors. No incoming branch changes. | Acceptance deferred. Follow-up in [1.46b](#dedicated-monitoring-reader--1-january-2027). |
| 1 January 2027 | `main` | [`7a3a058`](https://github.com/maazwaqar33/Wardstack/commit/7a3a05818a793be8e07e1a80ad3e6ddc99088083) → [`6277c58`](https://github.com/maazwaqar33/Wardstack/commit/6277c585996979ee9e3f10291d587d5e8793059c) | [1.46b](#dedicated-monitoring-reader--1-january-2027) separates monitoring credentials and adds dedicated Linux and Compose identities. No incoming branch changes. | [Provision the reader](notifications.md#provision-the-monitoring-reader) before resuming checks. Acceptance deferred under 1.46c. Follow-up in [1.47a](#independent-failure-alerts--1-january-2027). |
| 1 January 2027 | `main` | [`1d42176`](https://github.com/maazwaqar33/Wardstack/commit/1d421763fbcc33f907d01ff79ddbf3c24b75c3f5) → [`f2085a0`](https://github.com/maazwaqar33/Wardstack/commit/f2085a015307c36d7872839e2fcb1a380b0353b6) | [1.47a](#independent-failure-alerts--1-january-2027) adds optional persistent failure and recovery alerts with separate credentials and durable retry state. No incoming branch changes. | Leave the sender disabled until [receiver setup and reconciliation](notifications.md#independent-failure-alerts) are approved. Acceptance deferred. Follow-up in [1.47b](#local-alert-status--1-january-2027). |
| 1 January 2027 | `main` | [`ebb9cf9`](https://github.com/maazwaqar33/Wardstack/commit/ebb9cf9f8f9ea96f73557842b421a6a09dc29e3c) → [`50c145a`](https://github.com/maazwaqar33/Wardstack/commit/50c145aa88a22371741c97de232aaf89b77c6798) | [1.47b](#local-alert-status--1-january-2027) adds read-only episode and retry inspection with an offline Compose profile. No incoming branch changes. | Update the sender binary and Compose file together. No migration or grants required. Acceptance deferred under 1.47c. Follow-up in [1.48a](#dismissal-reasons--1-january-2027). |
| 1 January 2027 | `main` | [`8dd5bdd`](https://github.com/maazwaqar33/Wardstack/commit/8dd5bddbb66c682fa4a3b515d00b6bb7547de48f) → [`f7909af`](https://github.com/maazwaqar33/Wardstack/commit/f7909afd49a71b9899fcabf17b521f6dc214750e) | [1.48a](#dismissal-reasons--1-january-2027) shows the current dismissal reason in the owner list and detail. No incoming branch changes. | Deploy access before web. No migration or grant changes. Acceptance deferred. Follow-up in [1.48b](#dismissal-reason-filter--1-january-2027). |
| 1 January 2027 | `main` | [`974d7c3`](https://github.com/maazwaqar33/Wardstack/commit/974d7c37da590a377bd8de0b9f503f7296e47f2e) → [`5129159`](https://github.com/maazwaqar33/Wardstack/commit/51291596c16c3882f2a2acba62b689cac5bfd0b1) | [1.48b](#dismissal-reason-filter--1-january-2027) filters dismissed incidents by their current reason across all matching pages. No incoming branch changes. | Deploy access before web. No migration or grant changes. Acceptance deferred under 1.48c. Follow-up in [1.49a](#assignment-review--1-january-2027). |
| 1 January 2027 | `origin/main` → `ui/accessible-incident-review` | [`076b1fd`](https://github.com/maazwaqar33/Wardstack/commit/076b1fd4fe4905036d7b1f0b8b1b452e54a4f350) → [`8c2ba61`](https://github.com/maazwaqar33/Wardstack/commit/8c2ba61eda45f00e3d308e759927a690bcfce65d) | Fast-forwarded [26 commits](https://github.com/maazwaqar33/Wardstack/compare/076b1fd4fe4905036d7b1f0b8b1b452e54a4f350...8c2ba61eda45f00e3d308e759927a690bcfce65d) through 1.48b, including delivery failure filters, monitoring, local alerts and dismissal review. | Existing rollout and acceptance steps remain open. |
| 1 January 2027 | `ui/accessible-incident-review` | [`8c2ba61`](https://github.com/maazwaqar33/Wardstack/commit/8c2ba61eda45f00e3d308e759927a690bcfce65d) → [`661f462`](https://github.com/maazwaqar33/Wardstack/commit/661f462234c6d115bfa748f03a3d345131f61e9b) | [1.49a](#assignment-review--1-january-2027) adds assignment filters for active owner incidents. | Deploy access before web. Acceptance under 1.49c. Follow-up in [1.49b](#inline-assignment--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`c95b60c`](https://github.com/maazwaqar33/Wardstack/commit/c95b60c061920a12c5292bb8283f3dd2adf5c287) → [`f4eb59a`](https://github.com/maazwaqar33/Wardstack/commit/f4eb59ab55906ef9fc50b1cd8b77f6a94f7704d1) | [1.49b](#inline-assignment--1-january-2027) adds inline assignment to active owner incident rows. No incoming branch changes. | Deploy web with 1.49a access. Acceptance under 1.49c. Follow-up in [1.50a](#filter-by-assigned-operator--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`bf59848`](https://github.com/maazwaqar33/Wardstack/commit/bf59848773b5c91c9e52810978336b564d98dad2) → [`6b43228`](https://github.com/maazwaqar33/Wardstack/commit/6b432281de85f2512d95bd6bdaa96c76884f2d51) | [1.50a](#filter-by-assigned-operator--1-january-2027) filters active incidents by assigned operator. No incoming branch changes. | Deploy access before web. Acceptance under 1.50c. Follow-up in [1.50b](#assignment-counts--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`5b98a72`](https://github.com/maazwaqar33/Wardstack/commit/5b98a72264a06464ea8c95d5cdb98bf802ab213d) → [`88383da`](https://github.com/maazwaqar33/Wardstack/commit/88383da178ae76e383b77a231c13a9513a5195d8) | [1.50b](#assignment-counts--1-january-2027) adds totals to the owner assignment filter. No incoming branch changes. | Deploy access before web. Acceptance under 1.50c. Follow-up in [1.51a](#saved-incident-filters--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`ed89c2b`](https://github.com/maazwaqar33/Wardstack/commit/ed89c2b4d4a189f489480712e347ccdaa0e75ddd) → [`5d37ae2`](https://github.com/maazwaqar33/Wardstack/commit/5d37ae28e78cbeb7a414acd70586723e9779be25) | [1.51a](#saved-incident-filters--1-january-2027) adds owner session shortcuts for incident filters. No incoming branch changes. | Deploy access before web. Acceptance under 1.51c. Follow-up in [1.51b](#keyboard-navigation-for-incident-search--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`65f4835`](https://github.com/maazwaqar33/Wardstack/commit/65f48353b9814d8c9376a397d61fd35051666dba) → [`bdf8c3d`](https://github.com/maazwaqar33/Wardstack/commit/bdf8c3dbb1d0481ca7f5e40f82e25ae3d70ceb04) | [1.51b](#keyboard-navigation-for-incident-search--1-january-2027) adds keyboard navigation in the owner list. No incoming branch changes. | Web bundle only. Acceptance under 1.51c. Follow-up in [1.52a](#find-an-incident-by-number--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`51ad256`](https://github.com/maazwaqar33/Wardstack/commit/51ad256b68672373c644b4013e73fd8f1ce97df2) → [`179f8b5`](https://github.com/maazwaqar33/Wardstack/commit/179f8b58748834764c115163790088484e02177d) | [1.52a](#find-an-incident-by-number--1-january-2027) opens an incident directly from owner search. No incoming branch changes. | Web bundle only. Acceptance under 1.52c. Follow-up in [1.52b](#copy-an-incident-number--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`332eae6`](https://github.com/maazwaqar33/Wardstack/commit/332eae659f2091ebceb833597d141b8469e00e86) → [`da287e0`](https://github.com/maazwaqar33/Wardstack/commit/da287e0635fba1779f40f3329e3f41f83699e279) | [1.52b](#copy-an-incident-number--1-january-2027) adds copyable incident numbers. No incoming branch changes. | Web bundle only. Acceptance under 1.52c. Follow-up in [1.53a](#navigate-incidents-in-detail--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`242a9a2`](https://github.com/maazwaqar33/Wardstack/commit/242a9a286676f9f1accb61fd5c0d41369f8a6057) → [`55c674a`](https://github.com/maazwaqar33/Wardstack/commit/55c674ae1086e8aa153860ec2074ae60c8c263ef) | [1.53a](#navigate-incidents-in-detail--1-january-2027) adds previous and next incident controls. No incoming branch changes. | Web bundle only. Acceptance under 1.53c. Follow-up in [1.53b](#cross-page-incident-navigation--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`9c2b22a`](https://github.com/maazwaqar33/Wardstack/commit/9c2b22a2ee3c8761d3b3a09b8cf1d4b6b866bfa8) → [`d61b76c`](https://github.com/maazwaqar33/Wardstack/commit/d61b76c567628d4d04c6e6ffc2278f2dd910377f) | [1.53b](#cross-page-incident-navigation--1-january-2027) extends navigation across filtered pages. No incoming branch changes. | Web bundle only. Acceptance under 1.53c. Follow-up in [2.01](#application-monitoring-comparison--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`c86978a`](https://github.com/maazwaqar33/Wardstack/commit/c86978ad9781536fdabf7cc46900452fa1770ff1) → [`d18b897`](https://github.com/maazwaqar33/Wardstack/commit/d18b8976207de0a30f652df5bd3cc6a9f199809c) | [2.01](#application-monitoring-comparison--1-january-2027) documents application monitoring coverage. No incoming branch changes. | Documentation only. Checks under Phase 2 module review. Follow-up in [2.02](#project-onboarding-and-permissions--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`184ab6d`](https://github.com/maazwaqar33/Wardstack/commit/184ab6d70efea7795df4bedc75324962387cd20c) → [`9468e8d`](https://github.com/maazwaqar33/Wardstack/commit/9468e8dce1656f4855a3323fdaf567b96ad26474) | [2.02](#project-onboarding-and-permissions--1-january-2027) adds a local deployment and field preview with approval tied to current settings. No incoming branch changes. | Web bundle only. Checks under Phase 2 module review. Follow-up in [2.03e](#local-inbox-permissions--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`3866fc3`](https://github.com/maazwaqar33/Wardstack/commit/3866fc392d06727378c3de7f6d5f956a6be3d7f7) → [`a0b771a`](https://github.com/maazwaqar33/Wardstack/commit/a0b771abd07db80cda991a6b4d0094e22b4d36f6) | [2.03e](#local-inbox-permissions--1-january-2027) binds local inbox permissions to the approved deployment and expiry cutoff. No incoming branch changes. | Node host migration required. No new listener. Checks under Phase 2 module review. Follow-up in [2.04a](#browser-and-react-capture--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`3055bbb`](https://github.com/maazwaqar33/Wardstack/commit/3055bbbcbf53ff687385f476dd63ee9f680d85a8) → [`25b383b`](https://github.com/maazwaqar33/Wardstack/commit/25b383b561c72dc20b92a30e4f08a2820be836b2) | [2.04a](#browser-and-react-capture--1-january-2027) adds request failure categories and an opt-in React boundary. No incoming branch changes. | Update receivers first. Checks under Phase 2 module review. Follow-up in [2.05a](#node-adapter-lifecycle--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`efee4ce`](https://github.com/maazwaqar33/Wardstack/commit/efee4ce959fae848547e9d601c102b1888abeee4) → [`8b264ad`](https://github.com/maazwaqar33/Wardstack/commit/8b264ad9d0755970a4a6b6a6cce88ab0f0e0be1e) | [2.05a](#node-adapter-lifecycle--1-january-2027) connects Node capture and outbox delivery under one policy. No incoming branch changes. | Optional Linux Node adapter. Checks under Phase 2 module review. Follow-up in [2.06a](#php-capture-policy--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`8827c52`](https://github.com/maazwaqar33/Wardstack/commit/8827c52f1d47412c556acf947911696d6c0dfe39) → [`03b7189`](https://github.com/maazwaqar33/Wardstack/commit/03b7189d45e17683fb66cd79f3dbd110b30779e6) | [2.06a](#php-capture-policy--1-january-2027) adds PHP policy generation, deployment validation, sampling and revocation. No incoming branch changes. | Optional PHP adapter and web form. Checks under Phase 2 module review. Follow-up in [2.07a](#occurrence-causes-and-breadcrumbs--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`4106432`](https://github.com/maazwaqar33/Wardstack/commit/41064323cf8a18535d82faa55b22e6ab60f52d2e) → [`3fa3fd5`](https://github.com/maazwaqar33/Wardstack/commit/3fa3fd54dcd86211c4ef5fa3f673f938d6db7af9) | [2.07a](#occurrence-causes-and-breadcrumbs--1-january-2027) adds scoped local cause chains and log context to sample investigations. No incoming branch changes. | Sample application view and local diagnostics. Checks under Phase 2 module review. Follow-up in [2.08a](#issue-review-across-releases--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`3cc517b`](https://github.com/maazwaqar33/Wardstack/commit/3cc517be53f89ad102609cac7911325670f5d81e) → [`7d4c339`](https://github.com/maazwaqar33/Wardstack/commit/7d4c33999665e3af8456654b677e086f666ce50c) | [2.08a](#issue-review-across-releases--1-january-2027) links affected releases and keeps review history with the sample group. No incoming branch changes. | Sample application view only. Checks under Phase 2 module review. Follow-up in [2.09a](#service-relationships-and-latency--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`9cfb961`](https://github.com/maazwaqar33/Wardstack/commit/9cfb96154c1febce88d6deb5a0d4a4d94b568104) → [`490b86b`](https://github.com/maazwaqar33/Wardstack/commit/490b86bff548719dcc3dab2de56ecdb9ced0c89b) | [2.09a](#service-relationships-and-latency--1-january-2027) adds parent-linked service timing with explicit failure denominators. No incoming branch changes. | Sample view and local diagnostics. Checks under Phase 2 module review. Follow-up in [2.10a](#operational-signals--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`b9eedad`](https://github.com/maazwaqar33/Wardstack/commit/b9eedad062bce437f78fa29418d702062ac33a90) → [`fe797ba`](https://github.com/maazwaqar33/Wardstack/commit/fe797ba43bc7183c99fc5ce43493e66368c8670e) | [2.10a](#operational-signals--1-january-2027) derives bounded log, job and database metrics in the current scope. No incoming branch changes. | Sample view and local diagnostics. Checks under Phase 2 module review. Follow-up in [2.11a](#web-vitals-by-release--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`15e3100`](https://github.com/maazwaqar33/Wardstack/commit/15e31004ad1a887d2cce24561a9bdcc7a915fe41) → [`ef1195c`](https://github.com/maazwaqar33/Wardstack/commit/ef1195cd6850980c90aa9915bb3618cdafeb11c2) | [2.11a](#web-vitals-by-release--1-january-2027) adds local Web Vitals comparisons and explicit missing samples. No incoming branch changes. | Sample view and local diagnostics. Checks under Phase 2 module review. Follow-up in [2.12a](#uptime-and-job-schedule-controls--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`b9e4eae`](https://github.com/maazwaqar33/Wardstack/commit/b9e4eaeeb2e0d126f9f40f1f5543a3e34378824a) → [`addb033`](https://github.com/maazwaqar33/Wardstack/commit/addb033c14ebe45102d8352ae9f42b4b9ec3e2e4) | [2.12a](#uptime-and-job-schedule-controls--1-january-2027) adds inline access to the passive schedule editor. No incoming branch changes. | Sample web view. Checks under Phase 2 module review. Follow-up in [2.13a](#saved-service-views-and-alert-previews--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`80d6231`](https://github.com/maazwaqar33/Wardstack/commit/80d62315b9ebcf89c23cf4ef2717aed894b32728) → [`fba7045`](https://github.com/maazwaqar33/Wardstack/commit/fba70456406978a0d6e5b3817b9050d83d1f6fa6) | [2.13a](#saved-service-views-and-alert-previews--1-january-2027) adds scoped service views and latency and failure previews. No incoming branch changes. | Sample application view. Checks under Phase 2 module review. Follow-up in [2.13b](#coded-application-feedback--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`4cb40e8`](https://github.com/maazwaqar33/Wardstack/commit/4cb40e88417bae97b56f656161c89a23853b45d5) → [`e936e11`](https://github.com/maazwaqar33/Wardstack/commit/e936e1174c1bcb0d0d1773bb3b94d811500496ff) | [2.13b](#coded-application-feedback--1-january-2027) adds short-lived sample feedback with withdrawal. No incoming branch changes. | Sample application view. Checks under Phase 2 module review. Follow-up in [2.14a](#application-dependency-inventory--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`a8de904`](https://github.com/maazwaqar33/Wardstack/commit/a8de90410ba019604838191b1776caddbfd25a7a) → [`d4723a8`](https://github.com/maazwaqar33/Wardstack/commit/d4723a8062e92e65634f72a255af26c88be5cfc0) | [2.14a](#application-dependency-inventory--1-january-2027) adds a local comparison of approved package snapshots to release review. No incoming branch changes. | Sample application view and local reader. Checks under Phase 2 module review. Follow-up in [2.15a](#reviewed-advisory-records--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`0b8bcc7`](https://github.com/maazwaqar33/Wardstack/commit/0b8bcc7a941835aece07123cc95b4a404d77df19) → [`b8ffb42`](https://github.com/maazwaqar33/Wardstack/commit/b8ffb4229575e1b58c7783bcfaa3bfc5a849f69a) | [2.15a](#reviewed-advisory-records--1-january-2027) adds bounded offline reviewer records and a sample revision preview. No incoming branch changes. | Local report reader and sample web view. Checks under Phase 2 module review. Follow-up in [2.16a](#remediation-evidence-and-owner-status--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`cd598ec`](https://github.com/maazwaqar33/Wardstack/commit/cd598ec5026bde890cd80b72e30ba01ce82d03ce) → [`10828a9`](https://github.com/maazwaqar33/Wardstack/commit/10828a9f65493297c5fa756762323aa881c569a4) | [2.16a](#remediation-evidence-and-owner-status--1-january-2027) adds revision-bound remediation evidence to local report review. No incoming branch changes. | Local reader and synthetic examples. Checks under Phase 2 module review. Follow-up in [2.17a](#approved-report-coverage--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`ff3bb2c`](https://github.com/maazwaqar33/Wardstack/commit/ff3bb2ce672cc7b779eef93a8014b82d1a8ee4f4) → [`800f774`](https://github.com/maazwaqar33/Wardstack/commit/800f774165beb4a7496d5949712f1ae400054e17) | [2.17a](#approved-report-coverage--1-january-2027) shows approved report coverage and evidence gaps in Compare releases. No incoming branch changes. | Local reader and sample release panel. Checks under Phase 2 module review. Follow-up in [2.18a](#monitor-only-network-summaries--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`e25a4e0`](https://github.com/maazwaqar33/Wardstack/commit/e25a4e0879c3909cbb598a48952bbe6198220311) → [`45f066f`](https://github.com/maazwaqar33/Wardstack/commit/45f066f0830013e6fb4821a97f34455dbc88fffe) | [2.18a](#monitor-only-network-summaries--1-january-2027) adds service-level network summaries to App health. No incoming branch changes. | Sample web view and local aggregation. Checks under Phase 2 module review. Follow-up in [2.19a](#traffic-and-availability-review--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`e1e8ee0`](https://github.com/maazwaqar33/Wardstack/commit/e1e8ee08bd173198aa677c5e3a4801f8f7534f77) → [`d88d6fa`](https://github.com/maazwaqar33/Wardstack/commit/d88d6fa2a137d992b45ccb4e90612d9455ea4e08) | [2.19a](#traffic-and-availability-review--1-january-2027) adds read-only gateway peak and uptime comparison. No incoming branch changes. | Sample web view and local aggregation. Checks under Phase 2 module review. Follow-up in [2.20a](#mail-authentication-and-reports--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`0ca73eb`](https://github.com/maazwaqar33/Wardstack/commit/0ca73eb005d12f9529957023f4bd5639486c14cc) → [`8f09ea3`](https://github.com/maazwaqar33/Wardstack/commit/8f09ea3480f3b23c002b8dca992807500824fb2b) | [2.20a](#mail-authentication-and-reports--1-january-2027) adds scoped sample mail reports and authentication summaries. No incoming branch changes. | Sample web view and local metadata reader. Checks under Phase 2 module review. Follow-up in [2.20b](#quarantine-review-and-exception-previews--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`23f8cf5`](https://github.com/maazwaqar33/Wardstack/commit/23f8cf57765f5214d32d84c101bc444654277c92) → [`36ecf27`](https://github.com/maazwaqar33/Wardstack/commit/36ecf274adcfaabde526359bf9ec7895ce395437) | [2.20b](#quarantine-review-and-exception-previews--1-january-2027) adds item-specific quarantine previews in Mail review. No incoming branch changes. | Sample UI and local metadata contract. Include the item revision. Checks under Phase 2 module review. Follow-up in [2.21a](#adapter-health-and-measurement-readiness--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`2c4edf7`](https://github.com/maazwaqar33/Wardstack/commit/2c4edf76942acf632bf4168d27a3c7d7ea5ad373) → [`f37c7b6`](https://github.com/maazwaqar33/Wardstack/commit/f37c7b631ddac9bd3515413a112f15cd2d397cef) | [2.21a](#adapter-health-and-measurement-readiness--1-january-2027) adds sender health accounting and a local measurement summary. No incoming branch changes. | Optional Node sender counters, local summaries and web view. Checks under Phase 2 module review. Follow-up in [3.01a](#read-only-identity-sources--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`0d77646`](https://github.com/maazwaqar33/Wardstack/commit/0d776468b4214ebed576dd53dda1c0f7e2f1ddaf) → [`7196031`](https://github.com/maazwaqar33/Wardstack/commit/71960310cd033ea8ccdea761d7c872a03e79224d) | [3.01a](#read-only-identity-sources--1-january-2027) adds a read-only directory and account comparison. No incoming branch changes. | Web view only. No server or schema changes. Checks under Phase 3 module review. Follow-up in [3.02a](#account-history-and-service-ownership--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`beb3154`](https://github.com/maazwaqar33/Wardstack/commit/beb31540a0df34f1a44ae51019234e07d39cab7c) → [`76c8b1f`](https://github.com/maazwaqar33/Wardstack/commit/76c8b1f675fa718207a6170687a595eef18b44a1) | [3.02a](#account-history-and-service-ownership--1-january-2027) adds directory and local history with explicit administrative group labels. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.03a](#role-reconciliation--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`da6ebf1`](https://github.com/maazwaqar33/Wardstack/commit/da6ebf1277bbd0dd66d204dc8bf1e73c8b5d818d) → [`f0501c5`](https://github.com/maazwaqar33/Wardstack/commit/f0501c5da3c67d4de66515246c54fd15f5a4f7b7) | [3.03a](#role-reconciliation--1-january-2027) adds owner-aware role comparisons across three approved exports. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.04a](#scheduled-privilege-reviews--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`00c5b04`](https://github.com/maazwaqar33/Wardstack/commit/00c5b043ac0fa16fbe258b9a17014f4dd74d2e2d) → [`badb2e5`](https://github.com/maazwaqar33/Wardstack/commit/badb2e51b622b33a516b57fde90d64b71f6ab5d7) | [3.04a](#scheduled-privilege-reviews--1-january-2027) adds recurring owner privilege reviews and retention-aware history. No incoming branch changes. | Back up first. Apply migrations 044–046, update access and archive grants and deploy matching binaries and web bundle. Checks under Phase 3 module review. Follow-up in [3.05a](#team-roles-and-management-devices--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`c5bf5ea`](https://github.com/maazwaqar33/Wardstack/commit/c5bf5ea0864042638c6225f82041e5f66d80a745) → [`d3a8128`](https://github.com/maazwaqar33/Wardstack/commit/d3a8128b247da9446135fd679d1ec18aa7c069e1) | [3.05a](#team-roles-and-management-devices--1-january-2027) adds member access filters, registration status and bounded directory activity. No incoming branch changes. | Deploy the matching access and web builds. Checks under Phase 3 module review. Follow-up in [3.06a](#database-audit-evidence--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`ef52cf3`](https://github.com/maazwaqar33/Wardstack/commit/ef52cf35e13cd2c027f3654ca7a706b7f1433e48) → [`4613c89`](https://github.com/maazwaqar33/Wardstack/commit/4613c89f78882a8b735d3ccda5fdbf52b6265896) | [3.06a](#database-audit-evidence--1-january-2027) adds scoped file-based database audit review. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.07a](#selected-table-change-streams--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`6406a86`](https://github.com/maazwaqar33/Wardstack/commit/6406a86440835126a7ddc5a58ae7c879c3e54af4) → [`c7e271e`](https://github.com/maazwaqar33/Wardstack/commit/c7e271eda816b3cdff380a1973cabcfa13d39cd5) | [3.07a](#selected-table-change-streams--1-january-2027) adds bounded table change review and checkpoint reconciliation. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.08a](#sensitive-data-and-export-review--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`eeb17e4`](https://github.com/maazwaqar33/Wardstack/commit/eeb17e4ea8a4b0b20f27502abcf8ac2edfa9c581) → [`ee7e60b`](https://github.com/maazwaqar33/Wardstack/commit/ee7e60be9c2a51b909c995aa6714a91ca6426168) | [3.08a](#sensitive-data-and-export-review--1-january-2027) adds resource and export policy review with separate alert and evidence filters. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.09a](#cloud-account-evidence--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`91a2a5d`](https://github.com/maazwaqar33/Wardstack/commit/91a2a5d55d904ef8bc86c466bf63c3261dde07db) → [`3fbdc21`](https://github.com/maazwaqar33/Wardstack/commit/3fbdc21b9cd6232dbc61a5c66cd44e0259d5a034) | [3.09a](#cloud-account-evidence--1-january-2027) adds scoped cloud configuration, identity and backup report review. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.10a](#cloud-assessment-guidance--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`bd18e33`](https://github.com/maazwaqar33/Wardstack/commit/bd18e33e16b4d788dd844d969b40b161ee5a0205) → [`4934bf3`](https://github.com/maazwaqar33/Wardstack/commit/4934bf3620955931802d06206f7f40b2f3400878) | [3.10a](#cloud-assessment-guidance--1-january-2027) adds versioned guidance and follow-up for cloud evidence. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.11a](#backup-and-restore-evidence--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`42fc18d`](https://github.com/maazwaqar33/Wardstack/commit/42fc18d83c74e5dd3cc43ea786fefe0b1727bd5b) → [`85a6764`](https://github.com/maazwaqar33/Wardstack/commit/85a67647bc488c1a3416710deeb2ba70e6c14561) | [3.11a](#backup-and-restore-evidence--1-january-2027) adds recovery evidence comparison with explicit targets. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.12a](#permission-change-previews--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`2373c92`](https://github.com/maazwaqar33/Wardstack/commit/2373c9263ef2296b5422bece3c60c41e8ef486c2) → [`e170169`](https://github.com/maazwaqar33/Wardstack/commit/e170169aae9054db547402943b8a86ffd0f8ef60) | [3.12a](#permission-change-previews--1-january-2027) adds local, expiring permission previews with execution disabled. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.13a](#release-health-comparison--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`cff0599`](https://github.com/maazwaqar33/Wardstack/commit/cff059963dfcb3bda5b2e904b456b9ced45daec8) → [`3c6d42e`](https://github.com/maazwaqar33/Wardstack/commit/3c6d42e8126c8ce2998e851976650acbe568442d) | [3.13a](#release-health-comparison--1-january-2027) adds release health summaries with explicit denominators. No incoming branch changes. | Web bundle only. Checks under Phase 3 module review. Follow-up in [3.13b](#go-application-adapter--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`6810bfa`](https://github.com/maazwaqar33/Wardstack/commit/6810bfa5994a97bbc9d15376bdb8772e4345a517) → [`ad26111`](https://github.com/maazwaqar33/Wardstack/commit/ad26111df5e7261b3e18626d06b96867188fbf77) | [3.13b](#go-application-adapter--1-january-2027) adds opt-in Go application monitoring for the existing backend language. No incoming branch changes. | Deploy the web bundle and offline reader together. The optional Go package requires explicit host integration. Checks under Phase 3 module review. Follow-up in [4.01a](#cross-source-incident-timeline--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`5633714`](https://github.com/maazwaqar33/Wardstack/commit/5633714383b22d5b1497ed9565c43ac5eac12eda) → [`e9573a5`](https://github.com/maazwaqar33/Wardstack/commit/e9573a56204305b1d32e7ce08781563b5241b235) | [4.01a](#cross-source-incident-timeline--1-january-2027) adds a synthetic cross-source timeline with explicit case links. No incoming branch changes. | Web preview only. Checks under Phase 4 module review. Follow-up in [4.02a](#behavior-and-reviewed-context--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`ddb2e3e`](https://github.com/maazwaqar33/Wardstack/commit/ddb2e3ed4b8b72288a4a4a9fc6260bb428f8ba1c) → [`2ae314e`](https://github.com/maazwaqar33/Wardstack/commit/2ae314ebb2c1cb43eb6e9b1c8d3da99e474a4741) | [4.02a](#behavior-and-reviewed-context--1-january-2027) adds scoped activity comparisons and reviewed context to sample timelines. No incoming branch changes. | Web preview only. Checks under Phase 4 module review. Follow-up in [4.03a](#endpoint-evidence-review--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`91895f5`](https://github.com/maazwaqar33/Wardstack/commit/91895f5033e72ca4cb9ca00cff5bc008acbb46d4) → [`95bdcae`](https://github.com/maazwaqar33/Wardstack/commit/95bdcaed3bc4cf71aa03eeabd83506f7644ffe56) | [4.03a](#endpoint-evidence-review--1-january-2027) adds sample endpoint indicators and optional local metadata review for the selected owner inventory source. No incoming branch changes. | Web bundle only. Checks under Phase 4 module review. Follow-up in [4.04a](#evidence-preservation-and-custody--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`e0b6604`](https://github.com/maazwaqar33/Wardstack/commit/e0b6604b98acf915969c231c3b136f43bf6e4751) → [`ff76af6`](https://github.com/maazwaqar33/Wardstack/commit/ff76af61be8e9651f73874e4275249962d152999) | [4.04a](#evidence-preservation-and-custody--1-january-2027) adds encrypted source preservation and offline verification with custody and audit references. No incoming branch changes. | Rebuild archive and deploy matching audit labels. No migration. Checks under Phase 4 module review. Follow-up in [4.05a](#versioned-response-playbooks--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`0db0653`](https://github.com/maazwaqar33/Wardstack/commit/0db065388f8b55cc7039e7838f16cf331a4a07ec) → [`b65b782`](https://github.com/maazwaqar33/Wardstack/commit/b65b782a06e0a7e2a43946c4bed28f196cd8ce01) | [4.05a](#versioned-response-playbooks--1-january-2027) binds playbook versions and prerequisites to the existing review deadline. No incoming branch changes. | Web bundle only. Keep response policy v2. Checks under Phase 4 module review. Follow-up in [4.06a](#recovery-verification-criteria--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`b910aaa`](https://github.com/maazwaqar33/Wardstack/commit/b910aaa40f6c11fde480c9de5221e70cb58566dc) → [`a7a749c`](https://github.com/maazwaqar33/Wardstack/commit/a7a749c49945e196811a2a406b59df13efa693bd) | [4.06a](#recovery-verification-criteria--1-january-2027) requires modeled recovery observations and records the isolated exercise requirements. No incoming branch changes. | Web bundle only. Checks under Phase 4 module review. Follow-up in [4.07a](#bounded-request-profiling--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`4fdb494`](https://github.com/maazwaqar33/Wardstack/commit/4fdb4946e7a95cbd93b020619b1557b1b9668610) → [`7fd66cc`](https://github.com/maazwaqar33/Wardstack/commit/7fd66cc8284a243a17d559479534832036edbb0e) | [4.07a](#bounded-request-profiling--1-january-2027) adds a bounded local profile helper, linked request context and keyboard-selectable call trees. No incoming branch changes. | Web and optional local SDK only. Checks under Phase 4 module review. Follow-up in [4.08a](#restricted-action-replay--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`5818f06`](https://github.com/maazwaqar33/Wardstack/commit/5818f06e66e8283019fcb4eacaca643e55f0cca2) → [`f73a281`](https://github.com/maazwaqar33/Wardstack/commit/f73a281b997045cc718e857235cdce1c4f70f9de) | [4.08a](#restricted-action-replay--1-january-2027) limits opt-in action history and reviews to preapproved aliases and individual frames. No incoming branch changes. | Update any external helper consumers with the new policy and review index. Keep recording disabled. Checks under Phase 4 module review. Follow-up in [4.09a](#interaction-timing-and-diagnostic-links--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`ff43bfb`](https://github.com/maazwaqar33/Wardstack/commit/ff43bfb76f29e0c120898e92ce3c70ef96582075) → [`2288375`](https://github.com/maazwaqar33/Wardstack/commit/228837579240d52f5a93e4b0413a2de433920824) | [4.09a](#interaction-timing-and-diagnostic-links--1-january-2027) links scoped interaction timing to the selected issue and sample diagnostics. No incoming branch changes. | Web and offline diagnostics helper only. Checks under Phase 4 module review. Follow-up in [4.10a](#windows-agent-packaging--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`1dbb253`](https://github.com/maazwaqar33/Wardstack/commit/1dbb25311e43928f1fed6756298408e5b93e0c82) → [`ad20e5f`](https://github.com/maazwaqar33/Wardstack/commit/ad20e5fcff19c8846ec59b6a23612af8e55e0ae9) | [4.10a](#windows-agent-packaging--1-january-2027) adds a separate Windows heartbeat build and shared bounded delivery. No incoming branch changes. | Build separately for the isolated lab only. No installation or migration. Checks under Phase 4 module review. Follow-up in [5.01a](#single-node-capacity-review--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`b76f1b2`](https://github.com/maazwaqar33/Wardstack/commit/b76f1b22d13771f4498562276386ae4788f090f0) → [`e97a55a`](https://github.com/maazwaqar33/Wardstack/commit/e97a55a149990fe3e086db3b5bb65c91fa5faac3) | [5.01a](#single-node-capacity-review--1-january-2027) adds an offline reviewer for single-node measurements, with no deployment changes. No incoming branch changes. | Optional offline capacity command only. Checks under Phase 5 module review. Follow-up in [4.04b](#scoped-audit-checkpoints--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`b5925f2`](https://github.com/maazwaqar33/Wardstack/commit/b5925f27d4ab9a615a62e803ef976353a236cfed) → [`777b852`](https://github.com/maazwaqar33/Wardstack/commit/777b852540a402ed14a7ba8268d75e84b23eea0f) | [4.04b](#scoped-audit-checkpoints--1-january-2027) adds closed-window audit checkpoint and comparison commands. No incoming branch changes. | Rebuild archive and audit labels. No schema or grant change. Checks under Phase 4 module review. Follow-up in [5.02a](#disconnected-delivery-reconciliation--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`ec26021`](https://github.com/maazwaqar33/Wardstack/commit/ec260219298c7af2887347e0a80ebcc7f6e15222) → [`08b3265`](https://github.com/maazwaqar33/Wardstack/commit/08b32659e2c4d4583889961a7bf83452b185ece7) | [5.02a](#disconnected-delivery-reconciliation--1-january-2027) adds site-scoped reconciliation for private queue and receiver manifests. No incoming branch changes. | Optional offline command only. Checks under Phase 5 module review. Follow-up in [5.03a](#failover-recovery-objectives--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`0458c11`](https://github.com/maazwaqar33/Wardstack/commit/0458c11eeff57c35733b957108692bcd6599237a) → [`c9753c7`](https://github.com/maazwaqar33/Wardstack/commit/c9753c7e4a6312ce7dd8d708b8438e390ae0a771) | [5.03a](#failover-recovery-objectives--1-january-2027) adds optional drill timing to queue reconciliation. No incoming branch changes. | Rebuild optional reconciliation command only. Checks under Phase 5 module review. Follow-up in [5.04a](#deployment-cost-comparison--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`d54c055`](https://github.com/maazwaqar33/Wardstack/commit/d54c0554124a81fe3ce6db3041f5cc3b83763440) → [`1a7a905`](https://github.com/maazwaqar33/Wardstack/commit/1a7a905060cebc6ebf985171fa86fa36a49623e5) | [5.04a](#deployment-cost-comparison--1-january-2027) compares measured costs for deployments meeting the same service targets. No incoming branch changes. | Rebuild optional capacity command only. Checks under Phase 5 module review. Follow-up in [5.05a](#staged-offline-upgrade-review--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`1bb49d3`](https://github.com/maazwaqar33/Wardstack/commit/1bb49d37cb74e42e09efeaf277549bbb5d4f42ea) → [`1f1f986`](https://github.com/maazwaqar33/Wardstack/commit/1f1f98686e414045f8bf78879a2cf5a2d84aa66c) | [5.05a](#staged-offline-upgrade-review--1-january-2027) adds a Linux review command for signed candidate and fallback packages. No incoming branch changes. | Build the Linux reviewer with the matching trusted verifier. No installer change is required. Checks under Phase 5 module review. Follow-up in [5.06a](#mobile-emergency-access-preview--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`ee79601`](https://github.com/maazwaqar33/Wardstack/commit/ee7960119c22cee258a272b365a95099e8c0777b) → [`bbceb44`](https://github.com/maazwaqar33/Wardstack/commit/bbceb44e49d96d3db50913649bc3248c88574e72) | [5.06a](#mobile-emergency-access-preview--1-january-2027) adds a sample-only mobile emergency summary and revocation workflow. No incoming branch changes. | Sample web entry only. No owner permission changes. Checks under Phase 5 module review. Follow-up in [5.07a](#enterprise-acceptance-plan--1-january-2027). |
| 1 January 2027 | `ui/accessible-incident-review` | [`9924d3b`](https://github.com/maazwaqar33/Wardstack/commit/9924d3bd843905a9b1e27e6a10bdd1d5fccbbc3a) → [`20378b3`](https://github.com/maazwaqar33/Wardstack/commit/20378b3f07ff6c643d6e80f868d3ed61d9f02fce) | [5.07a](#enterprise-acceptance-plan--1-january-2027) documents the enterprise acceptance sequence and leaves all operational sign-offs open. No incoming branch changes. | Documentation only. Checks under Phase 5 module review. Next proposal is [owner workflow acceptance](#pick-up-132d). |
| 2 January 2027 | `ui/accessible-incident-review` → `main` | [`8c2ba61`](https://github.com/maazwaqar33/Wardstack/commit/8c2ba61eda45f00e3d308e759927a690bcfce65d) → [`bf84950`](https://github.com/maazwaqar33/Wardstack/commit/bf849507ae16131d0a2bd538adda3a192430e7f1) | Fast-forwarded 131 commits through [5.07a](#enterprise-acceptance-plan--1-january-2027), covering incident assignment, application monitoring, privilege schedules, evidence review and enterprise planning. | Apply migrations 044–046 and matching grants before rollout. Acceptance starts with [1.32d](#pick-up-132d). |
| 2 January 2027 | `main` | [`bf84950`](https://github.com/maazwaqar33/Wardstack/commit/bf849507ae16131d0a2bd538adda3a192430e7f1) → [`a306146`](https://github.com/maazwaqar33/Wardstack/commit/a306146f85b44f79dc35b6363b4a61064000c76c) | [3.04b](#privilege-review-reminders--2-january-2027) Show due and flagged counts across all pages and the oldest due time in Access reviews. | Acceptance deferred. Next development item is 3.04c, paging through retained privilege decisions. |
| 2 January 2027 | `main` | [`32d5b0a`](https://github.com/maazwaqar33/Wardstack/commit/32d5b0ab9644290302e013d839f2a28693818dcf) → [`17de88a`](https://github.com/maazwaqar33/Wardstack/commit/17de88a3cffa68c2332815af517459cee855ad7a) | [3.04c](#retained-privilege-history--2-january-2027) Page through older decisions from the selected schedule without losing the list position. | Acceptance deferred. Next development item is 3.04d, checking privilege schedules against retained decisions during recovery. |
| 2 January 2027 | `main` | [`3f49c98`](https://github.com/maazwaqar33/Wardstack/commit/3f49c9882a023e9f3da4d0914a58e47b2aaff3ce) → [`85e1bf2`](https://github.com/maazwaqar33/Wardstack/commit/85e1bf280bc29f3f4c018a56025de3552fbf2ccb) | [3.04d](#privilege-recovery-checks--2-january-2027) Validate schedules and decision fields offline and reconcile retained revisions before restore commits. | Acceptance deferred. Next development item is 2.22a, private release frame mapping for application errors. |
| 2 January 2027 | `main` | [`6b88d48`](https://github.com/maazwaqar33/Wardstack/commit/6b88d4878831b74a02c559aed00f1b9d43242c30) → [`686a204`](https://github.com/maazwaqar33/Wardstack/commit/686a20418fede9cfdd198fd2ae57b7ae7cc83038) | [2.22a](#private-release-frame-mapping--2-january-2027) Match error and cause positions to reviewed release aliases and original lines in local diagnostics. | Acceptance deferred. Next development item is 2.22b, summarizing mapping gaps by release and runtime. |
| 2 January 2027 | `main` | [`6f2730f`](https://github.com/maazwaqar33/Wardstack/commit/6f2730f6e4888c9eefb446e78e7c2d78531076ab) → [`16e31ca`](https://github.com/maazwaqar33/Wardstack/commit/16e31ca7d5d669bef7fe8b6ec9cb3a181b87762c) | [2.22b](#frame-coverage-by-release--2-january-2027) Separate exact matches, label-only frames, unknown symbols and missing stacks by runtime with a direct link to an affected issue. | Acceptance deferred. Next development item is 2.23a, release adoption from approved aggregate counts over a shared observation window. |
| 2 January 2027 | `main` | [`1a75374`](https://github.com/maazwaqar33/Wardstack/commit/1a753747ba57689597f7ac4be896c0c651ea3bec) → [`1e712dd`](https://github.com/maazwaqar33/Wardstack/commit/1e712dd19e053e19fcc6c5179b211d7b4eda5383) | [2.23a](#browser-release-adoption--2-january-2027) Compare aggregate session shares across releases using the same reporting intervals. | Acceptance deferred. Next development item is 2.23b, previewing crash-free regression rules with evidence thresholds. |
| 2 January 2027 | `main` | [`c4a1081`](https://github.com/maazwaqar33/Wardstack/commit/c4a10817c19c9feee4aa2642ae17bfae28775f7f) → [`44bcedd`](https://github.com/maazwaqar33/Wardstack/commit/44bceddef34c7f93c5648ad397cc52851217e80d) | [2.23b](#crash-free-regression-preview--2-january-2027) Evaluate deployment windows against a minimum session count and an exact crash-free drop threshold. | Acceptance deferred. Next development item is 2.24a, an opt-in bridge for final browser performance readings. |
| 2 January 2027 | `main` | [`6110950`](https://github.com/maazwaqar33/Wardstack/commit/611095048367dca5e6909b13bd804045002a8e56) → [`8ed414d`](https://github.com/maazwaqar33/Wardstack/commit/8ed414dc7f1111b2b7856e0f98e84c692a1afae2) | [2.24a](#consented-browser-readings--2-january-2027) Collect final Web Vitals for one approved navigation with consent checks, revocation and a short in-memory lifetime. | Acceptance deferred. Next development item is 2.24b, a separate Web Vitals policy builder in Project setup. |
| 2 January 2027 | `main` | [`77d498f`](https://github.com/maazwaqar33/Wardstack/commit/77d498f6ac06ced42180a8d296eaaed44763ab7c) → [`2678f5f`](https://github.com/maazwaqar33/Wardstack/commit/2678f5fc14a33cc5e1c005c1832894e5914db46e) | [2.24b](#web-vitals-policy-setup--2-january-2027) Build a separate local policy for approved pages and metrics, with a preview and reapproval on edits. | Acceptance deferred. Next development item is 2.24c, a bounded offline report for approved final Web Vitals. |
| 2 January 2027 | `main` | [`ce13dc6`](https://github.com/maazwaqar33/Wardstack/commit/ce13dc67b43dbf34d08897d45e07f90257291a1a) → [`7a5c7f9`](https://github.com/maazwaqar33/Wardstack/commit/7a5c7f94b804521cedf6b7ea815d9f012feb79da) | [2.24c](#offline-web-vitals-report--2-january-2027) Validate a local batch against the approved deployment, page and metric selections and report p75 only with enough readings. | Acceptance deferred. Next development item is 2.24d, comparing approved Web Vitals across releases against page budgets. |
| 2 January 2027 | `main` | [`daf982c`](https://github.com/maazwaqar33/Wardstack/commit/daf982caa88ad2bb00081df9794952285dbde775) → [`3f4355c`](https://github.com/maazwaqar33/Wardstack/commit/3f4355cd8ac2dcfed9e73e14829bed4029db7ccc) | [2.24d](#page-performance-budgets--2-january-2027) Compare page p75 values across releases, with separate limits per metric and a minimum sample size. | Acceptance deferred. Next development item is 2.25a, comparing profile self time across releases for the same operation. |
| 2 January 2027 | `ui/accessible-incident-review` | [`352067e`](https://github.com/maazwaqar33/Wardstack/commit/352067eddf268d9a9b8f0ac58c85189842cb47b2) → [`3b953b7`](https://github.com/maazwaqar33/Wardstack/commit/3b953b7d513803766f9b4a766f8c87205e7b957d) | Fast-forwarded [`bf84950`](https://github.com/maazwaqar33/Wardstack/commit/bf849507ae16131d0a2bd538adda3a192430e7f1) to [`352067e`](https://github.com/maazwaqar33/Wardstack/commit/352067eddf268d9a9b8f0ac58c85189842cb47b2) from main. [2.25a](#cpu-self-time-by-release--2-january-2027) Compare sampled function self time by operation, runtime and mode across two releases. | Local diagnostics and sample web build only. Acceptance deferred. Next development item is 2.25b, opening a contributing trace and frame directly from the comparison. |
| 2 January 2027 | `ui/accessible-incident-review` | [`78150a7`](https://github.com/maazwaqar33/Wardstack/commit/78150a7a6a07774d44f51ba57d229536eab14e7c) → [`1c0c63b`](https://github.com/maazwaqar33/Wardstack/commit/1c0c63b7893c7a4d55304afffd8ae51f7a2dddc9) | [2.25b](#contributing-profile-traces--2-january-2027) Open the contributing trace, flame graph and selected call path from a release value. | Web bundle only. Acceptance deferred. Next development item is 2.25c, providing a bounded offline comparison that omits raw stacks and trace identifiers. |
| 2 January 2027 | `ui/accessible-incident-review` | [`c2116b2`](https://github.com/maazwaqar33/Wardstack/commit/c2116b2379c7e48cb0e06fb899dc8663f70b8912) → [`b345c1c`](https://github.com/maazwaqar33/Wardstack/commit/b345c1ccc96136fea89190342259e48bf97071d0) | [2.25c](#offline-profile-comparison--2-january-2027) Compare two release codebooks in a local profile-only batch and emit aggregate self time, sample coverage and differences. | Optional Node report only. Acceptance deferred. Next development item is 2.25d, bounding opted-in continuous profile windows and reporting omitted samples. |
| 2 January 2027 | `ui/accessible-incident-review` | [`d35667d`](https://github.com/maazwaqar33/Wardstack/commit/d35667d599decca31c0066ce2fbc88da15485b38) → [`080248a`](https://github.com/maazwaqar33/Wardstack/commit/080248ae52a02c582ca2a237fe3014203f7fb805) | [2.25d](#continuous-profile-windows--2-january-2027) Limit continuous stack aggregation and distinguish skipped, discarded, published and rejected samples. | Optional TypeScript adapter only. Acceptance deferred. Next development item is 2.25e, showing continuous profile coverage and sampling losses beside the comparison. |
| 2 January 2027 | `ui/accessible-incident-review` | [`13888ce`](https://github.com/maazwaqar33/Wardstack/commit/13888ce015f7f69f5e214375a8a70edeabcab2d0) → [`89c7373`](https://github.com/maazwaqar33/Wardstack/commit/89c7373c304dffbb2d33ce2b780a7deb068d6a5d) | [2.25e](#sampling-coverage-by-release--2-january-2027) Review the share of published samples, omitted observations and simulated helper time beside continuous self time. | Local diagnostics and sample web build only. Acceptance deferred. Next development item is 2.26a, estimating issue impact from approved aggregate affected-session counts without visitor identifiers. |
| 2 January 2027 | `ui/accessible-incident-review` | [`c056c82`](https://github.com/maazwaqar33/Wardstack/commit/c056c82d4e3e9d8f14ad36c6af04a4ab71a3f71a) → [`180533f`](https://github.com/maazwaqar33/Wardstack/commit/180533f871e06b5c5a4cc9a3bdf7e16d3e57d96e) | [2.26a](#affected-sessions-by-issue--2-january-2027) Show aggregate session impact in the issue list and detail, with explicit gaps and minimum cohort handling. | Local diagnostics and sample web build only. Acceptance deferred. Next development item is 2.26b, comparing issue impact over shared active hours and reporting it offline. |
| 2 January 2027 | `ui/accessible-incident-review` | [`1988f8d`](https://github.com/maazwaqar33/Wardstack/commit/1988f8d4537f74a16d677495ece4e6afa71451d7) → [`74a2a92`](https://github.com/maazwaqar33/Wardstack/commit/74a2a92b6c570fe0d93e596289cac5dd8ecd3f2c) | [2.26b](#shared-session-hours--2-january-2027) Compare affected-session rates over hours with traffic on both releases and provide an aggregate-only report command. | Local diagnostics and sample web build only. Acceptance deferred. Next development item is 2.27a, distinguishing current, delayed, disconnected and never-configured application telemetry. |
| 2 January 2027 | `ui/accessible-incident-review` | [`a90e5ba`](https://github.com/maazwaqar33/Wardstack/commit/a90e5bac3770bd558f00f77072807ac7365d0c76) → [`bd315b9`](https://github.com/maazwaqar33/Wardstack/commit/bd315b9321ccfe16c33a6c59c307af131127a7b1) | [2.27a](#application-reporting-status--2-january-2027) Show per-deployment receipt freshness, pending setup, delay, explicit disconnection and unknown coverage. | Local diagnostics and sample web build only. Acceptance deferred. Next development item is 2.27b, opening project setup from a reporting row with its deployment fields prefilled. |
| 2 January 2027 | `ui/accessible-incident-review` | [`5ff73f1`](https://github.com/maazwaqar33/Wardstack/commit/5ff73f11cd901a91703c9bf2cee1af4d5e546401) → [`1766706`](https://github.com/maazwaqar33/Wardstack/commit/1766706e046c22c2c297f3d132c2804133431910) | [2.27b](#deployment-setup-shortcuts--2-january-2027) Open a local policy draft directly from the selected deployment without granting consent or enabling capture. | Web bundle only. Acceptance deferred. Next development item is 2.27c, reviewing local reporting snapshots against an independent deployment roster. |
| 2 January 2027 | `ui/accessible-incident-review` | [`c1bebd3`](https://github.com/maazwaqar33/Wardstack/commit/c1bebd3fe886011b5bd89dfa3616956fb06c39d1) → [`4b2394e`](https://github.com/maazwaqar33/Wardstack/commit/4b2394e191af243601424eec4f478bcd6a14c13d) | [2.27c](#deployment-reporting-coverage--2-january-2027) Keep missing deployments visible in Reporting and the offline roster report. Reject unexpected deployments and conflicting check intervals. | Web bundle and local Node report only. Acceptance deferred. Next development item is 2.28a, tracking service threshold breaches and recoveries across consecutive windows. |
| 2 January 2027 | `ui/accessible-incident-review` | [`4aa7763`](https://github.com/maazwaqar33/Wardstack/commit/4aa776346fb621307774427a3f6ff23694c828a1) → [`44ad856`](https://github.com/maazwaqar33/Wardstack/commit/44ad8564772dbfcd914f400f837ae62b3f1c7d54) | [2.28a](#service-alert-history--2-january-2027) Review sustained latency and failure alerts on each path with independent sample minimums and recovery history. | Diagnostic aggregates and sample web bundle only. Acceptance deferred. Next development item is 2.28b, rehearsing notification delivery with deduplication, failures and recovery handling. |
| 2 January 2027 | `ui/accessible-incident-review` | [`f0d8521`](https://github.com/maazwaqar33/Wardstack/commit/f0d852176c1dc4f44a08587e8c18d3d4368b6251) → [`a739e0d`](https://github.com/maazwaqar33/Wardstack/commit/a739e0dbd8991b972d853a924fbf67577b7855e0) | [2.28b](#service-delivery-rehearsal--2-january-2027) Simulate delivery attempts, retry outcomes and duplicate suppression in each path’s alert history. | Fictional routes in the web bundle only. Acceptance deferred. Next development item is 2.28c, producing an offline service alert report from approved aggregate windows. |
| 2 January 2027 | `ui/accessible-incident-review` | [`9382248`](https://github.com/maazwaqar33/Wardstack/commit/9382248f9a31128816ed17ffe09c618974008f88) → [`d25131a`](https://github.com/maazwaqar33/Wardstack/commit/d25131aeb793851027ea9907495e4f95abe7025a) | [2.28c](#offline-service-alert-report--2-january-2027) Apply the same service thresholds and delivery rehearsal to one approved path of offline half-hour aggregates. | Local Node report only. Acceptance deferred. Next development item is 2.29a, binding local issue permissions to current application project membership and deployment scope. |
| 2 January 2027 | `ui/accessible-incident-review` | [`60a7c38`](https://github.com/maazwaqar33/Wardstack/commit/60a7c382bd7fac6f7d241b23503f1d165e6c58a4) → [`319b653`](https://github.com/maazwaqar33/Wardstack/commit/319b6536a984a4ee62f84a336d761a447068d667) | [2.29a](#application-issue-permissions--2-january-2027) Offer a local inbox callback for deployment-specific issue access, role expiry and eligible assignees. | Optional local Node host callback only. Acceptance deferred. Next development item is 2.29b, managing local membership changes with revision checks and bounded audit history. |
| 2 January 2027 | `ui/accessible-incident-review` | [`1888030`](https://github.com/maazwaqar33/Wardstack/commit/18880308d1c16097189f9783bad52239183f20c9) → [`aa213f1`](https://github.com/maazwaqar33/Wardstack/commit/aa213f1b63cd6fa90e0d68e5355d3811c008e0c8) | [2.29b](#local-project-membership--2-january-2027) Manage deployment members in memory with revision checks, directory eligibility and a bounded history of accepted changes. | In-memory host helper only. Acceptance deferred. Next development item is 2.29c, reviewing and changing sample membership directly from deployment setup. |
| 2 January 2027 | `ui/accessible-incident-review` | [`69375b3`](https://github.com/maazwaqar33/Wardstack/commit/69375b3c14f2813b06c186cbd7a8faba381b5a09) → [`0e9ffd8`](https://github.com/maazwaqar33/Wardstack/commit/0e9ffd8a9633c07137cf5a3ce8af69e06f82dd86) | [2.29c](#sample-membership-editor--2-january-2027) Change sample roles, expiry and membership in the selected deployment’s setup dialog and review recent decisions in place. | Sample web bundle only. Acceptance deferred. Next development item is 2.29d, limiting retained receiver records and payload bytes per deployment with explicit capacity reporting. |
| 2 January 2027 | `ui/accessible-incident-review` | [`5e06409`](https://github.com/maazwaqar33/Wardstack/commit/5e064091bce139b24588b9628e804db17ac29b5b) → [`66fc2ae`](https://github.com/maazwaqar33/Wardstack/commit/66fc2aeed27be1f8cdeb257ee57c92d927403feb) | [2.29d](#receiver-capacity-limits--2-january-2027) Apply optional record and payload limits during receiver admission and report retained capacity through a separate grant. | Linux Node receiver only. No schema change. Acceptance deferred. Next development item is 2.29e, previewing receiver capacity and proposed limits in the reporting panel. |
| 2 January 2027 | `ui/accessible-incident-review` | [`7175f40`](https://github.com/maazwaqar33/Wardstack/commit/7175f402054fae2ecb9fdc169635f5bca3757f9a) → [`ebec152`](https://github.com/maazwaqar33/Wardstack/commit/ebec15278cc7e8dafdd29955ce39269a404c1f70) | [2.29e](#receiver-capacity-preview--2-january-2027) Compare sample retained records and payload bytes with proposed limits directly in Reporting. | Sample web bundle only. Acceptance deferred. Next development item is 2.30a, evaluating runtime overhead budgets from paired host measurement summaries. |
| 2 January 2027 | `ui/accessible-incident-review` | [`3e9d35d`](https://github.com/maazwaqar33/Wardstack/commit/3e9d35dd4494f7a4cb1649e46dad50e875a41e6c) → [`48f4fa3`](https://github.com/maazwaqar33/Wardstack/commit/48f4fa3ef4c11f86b3f190052a87d0787f9b39fd) | [2.30a](#runtime-overhead-budgets--2-january-2027) Compare elapsed time, CPU, peak memory and settled delivery loss by workload and sink mode in an offline report. | Aggregate Node report only. Acceptance deferred. Next development item is 2.30b, showing an editable runtime budget rehearsal beside the Node adapter counters. |
| 2 January 2027 | `ui/accessible-incident-review` | [`b1adb11`](https://github.com/maazwaqar33/Wardstack/commit/b1adb114fdf91ae8afd5ca9e6141381f69da3bd3) → [`546a2d4`](https://github.com/maazwaqar33/Wardstack/commit/546a2d4adf895ff2e435b140d0fe612887f051bc) | [2.30b](#runtime-budget-rehearsal--2-january-2027) Explore fictional runtime costs and delivery loss across three sink modes with editable limits and queue recovery. | Sample web bundle only. Acceptance deferred. Next development item is 2.31a, opening scoped trace timing from slow database calls and latest job runs. |
| 2 January 2027 | `ui/accessible-incident-review` | [`838bb98`](https://github.com/maazwaqar33/Wardstack/commit/838bb98080a54d6bf5a92fa1d4930bb661bfff8b) → [`707c471`](https://github.com/maazwaqar33/Wardstack/commit/707c471c5ca652f86ff18e79683a4685ee761d65) | [2.31a](#trace-timing-from-operations--2-january-2027) Inspect slow calls and uniquely linked job timing in place, with a matching CPU profile when available. | Sample web bundle only. Acceptance deferred. Next development item is 2.31b, connecting coded log search and service paths to the same trace inspector. |
| 2 January 2027 | `ui/accessible-incident-review` | [`2b7b5df`](https://github.com/maazwaqar33/Wardstack/commit/2b7b5df84cc63cc35599de2b798ae8dc748c2dc7) → [`fe82484`](https://github.com/maazwaqar33/Wardstack/commit/fe82484139ee64b84918a8b5766b3f9ab20f6653) | [2.31b](#coded-log-and-service-traces--2-january-2027) Find coded log series, open their observations and inspect path timing with same-release log context. | Local diagnostics and sample web bundle only. Acceptance deferred. Next development item is 2.31c, jumping from trace evidence to the exact related issue occurrence in the active period. |
| 2 January 2027 | `ui/accessible-incident-review` | [`0bc2c3a`](https://github.com/maazwaqar33/Wardstack/commit/0bc2c3a7fbb55f8805d55030e0af3c4b80163032) → [`b20cc70`](https://github.com/maazwaqar33/Wardstack/commit/b20cc70cbb3eea71b99293492d0920afc3843368) | [2.31c](#linked-issue-occurrences--2-january-2027) Open an exact fault occurrence from the selected trace, preserving the dashboard scope and selecting the correct issue status. | Sample web bundle only. Acceptance deferred. Next development item is 2.32a, adding inline issue assignment with reversible changes and a clear activity record. |
| 2 January 2027 | `ui/accessible-incident-review` | [`0a3c46a`](https://github.com/maazwaqar33/Wardstack/commit/0a3c46a409d39ff80fbc7f4554d92ad4ea267eae) → [`a802ec1`](https://github.com/maazwaqar33/Wardstack/commit/a802ec17e141209972ec648fed05316d4e622771) | [2.32a](#inline-issue-assignment--2-january-2027) Assign or release a sample issue from its row without switching evidence and restore the last assignment with Undo. | Sample web bundle only. Acceptance deferred. Next development item is 2.32b, filtering and saving issue queues by ownership, regression and search terms. |
| 2 January 2027 | `ui/accessible-incident-review` | [`19b1a81`](https://github.com/maazwaqar33/Wardstack/commit/19b1a812a84a50cf62525cc56f2edace8ebd3b27) → [`cf96799`](https://github.com/maazwaqar33/Wardstack/commit/cf96799647057af2f1e46752a543fcbae4247ddc) | [2.32b](#saved-issue-queues--2-january-2027) Search and sort issues, narrow by ownership or regression and restore up to eight in-memory queues per environment. | Sample web bundle only. Acceptance deferred. Next development item is 2.32c, supporting scoped multi-issue assignment and a single undo for the changed rows. |
| 2 January 2027 | `ui/accessible-incident-review` | [`ed8b137`](https://github.com/maazwaqar33/Wardstack/commit/ed8b137706cad87e5f370350408fea4e08dcfd3e) → [`a8a82c3`](https://github.com/maazwaqar33/Wardstack/commit/a8a82c3a4449e3cb72d495258f30f93ada5897df) | [2.32c](#multi-issue-assignment--2-january-2027) Select visible issue groups, review eligible counts and reverse exactly the assignments changed in the last batch. | Sample web bundle only. Acceptance deferred. Next development item is 2.32d, confirming issue resolution and reopening with coded reasons and focus restoration. |
| 2 January 2027 | `ui/accessible-incident-review` | [`233a3d3`](https://github.com/maazwaqar33/Wardstack/commit/233a3d37e91b26e7adde481cc646b389df1334ba) → [`d2f90e1`](https://github.com/maazwaqar33/Wardstack/commit/d2f90e1b9ebcfda8247980cd1c19bd320abdb879) | [2.32d](#issue-decision-confirmation--2-january-2027) Review the full issue scope and record a required reason in a resolution or reopening dialog. | Sample web bundle only. Acceptance deferred. Next development item is 2.32e, adding keyboard navigation and a return path from issue evidence to the filtered queue. |
| 2 January 2027 | `ui/accessible-incident-review` | [`1f0ed3f`](https://github.com/maazwaqar33/Wardstack/commit/1f0ed3fd57dc6cdebbe6a24d49d74555b6745cd2) → [`162995a`](https://github.com/maazwaqar33/Wardstack/commit/162995a4bb7d6606022f08318074c92d9fef7b19) | [2.32e](#issue-queue-keyboard-navigation--2-january-2027) Move between visible issue titles and return from evidence without changing the current filters or checked rows. | Sample web bundle only. Acceptance deferred. Next development item is 2.32f, adding direct access to stack, replay and CPU evidence from issue review. |
| 2 January 2027 | `ui/accessible-incident-review` | [`12d5864`](https://github.com/maazwaqar33/Wardstack/commit/12d5864c1fb570763778dca0cb5bde7e53f3994f) → [`32f937f`](https://github.com/maazwaqar33/Wardstack/commit/32f937fb7be4df020b531c8e43349a74c69bbc25) | [2.32f](#issue-evidence-shortcuts--2-january-2027) Inspect the top frame and jump directly to available evidence for the selected issue occurrence. | Sample web bundle only. Acceptance deferred. Next development item is 2.33a, opening failed uptime and scheduled job observations beyond the latest five checks. |
| 2 January 2027 | `ui/accessible-incident-review` | [`19270d4`](https://github.com/maazwaqar33/Wardstack/commit/19270d49f64347eb87dacb68ef89f3bfa27621c5) → [`7d4ff0a`](https://github.com/maazwaqar33/Wardstack/commit/7d4ff0aedeb3ea61b4d13289fcdf1963c5109d09) | [2.33a](#check-history-and-failure-filters--2-january-2027) Browse all recorded check-ins, filter failed or timed-out observations and open linked traces from the same release. | Sample web bundle only. Acceptance deferred. Next development item is 2.33b, linking each scheduled outage to its checks, recovery and missed deadlines. |
| 2 January 2027 | `ui/accessible-incident-review` | [`903e301`](https://github.com/maazwaqar33/Wardstack/commit/903e301f9acf067feecceaca54be9ce02d1290c0) → [`0f8ad96`](https://github.com/maazwaqar33/Wardstack/commit/0f8ad9626f37bbbcdd31f31f4d9f5c5389465bc3) | [2.33b](#outage-evidence-and-recovery-history--2-january-2027) Browse all outages for a schedule and inspect missed deadlines, observed failures, recovery and routing decisions. | Local reliability report and sample web bundle only. Acceptance deferred. Next development item is 2.33c, comparing a proposed schedule with current outages and route decisions before applying it. |
| 2 January 2027 | `ui/accessible-incident-review` | [`8f51063`](https://github.com/maazwaqar33/Wardstack/commit/8f5106381fdf4f08e5819ab2e904089806656c7e) → [`04c2a08`](https://github.com/maazwaqar33/Wardstack/commit/04c2a08f0c0cd8473b0cb483ae42e51bee7f48ca) | [2.33c](#schedule-impact-comparison--2-january-2027) Compare current and proposed check deadlines, outage counts and route decisions, with independent undo for each sample schedule. | Sample web bundle only. Acceptance deferred. Next development item is 2.34a, making workspace search keyboard navigable and removing the seven-result cutoff. |
| 2 January 2027 | `ui/accessible-incident-review` | [`aaed3ec`](https://github.com/maazwaqar33/Wardstack/commit/aaed3ec2ac60b979d4c4d767fb1f7ec881eb9df2) → [`827311a`](https://github.com/maazwaqar33/Wardstack/commit/827311a3f8a2c4f40808c7eaf0cf7401318ce4e9) | [2.34a](#workspace-search-navigation--2-january-2027) Search all sample incidents and assets, switch result types and navigate across pages without losing inline decisions. | Sample web bundle only. Acceptance deferred. Next development item is 2.34b, opening App health tools directly from workspace search with the active deployment scope. |
| 2 January 2027 | `ui/accessible-incident-review` | [`6ec6fd4`](https://github.com/maazwaqar33/Wardstack/commit/6ec6fd4ca5e9869afd56938b30cf495f0ee8a139) → [`63b0f94`](https://github.com/maazwaqar33/Wardstack/commit/63b0f943232986753073ced0c5593224ead4e1f2) | [2.34b](#app-health-search-shortcuts--2-january-2027) Jump from workspace search to the issue queue, uptime, jobs, services, operations, release comparison or reporting. | Sample web bundle only. Acceptance deferred. Next development item is 2.34c, finding incidents by current decision, assignment and severity while retaining inline review. |
| 2 January 2027 | `ui/accessible-incident-review` | [`3da52b9`](https://github.com/maazwaqar33/Wardstack/commit/3da52b945548a982ec950c028626ebe0493258bb) → [`f47e264`](https://github.com/maazwaqar33/Wardstack/commit/f47e264dea6446bef48588548252d61f24d3765c) | [2.34c](#workspace-incident-filters--2-january-2027) Assign sample incidents to yourself and narrow workspace results by decision, ownership and severity with updated counts. | Sample web bundle only. Acceptance deferred. Next development item is 2.34d, including assignment in the incident overview filters, saved views and undo workflow. |
| 2 January 2027 | `ui/accessible-incident-review` | [`061631a`](https://github.com/maazwaqar33/Wardstack/commit/061631a1de5265308d810912437dc0eee49b4669) → [`c080a6c`](https://github.com/maazwaqar33/Wardstack/commit/c080a6c45d70be029f59022ffe32840859a89c2e) | [2.34d](#overview-ownership-filters-and-assignment-undo--2-january-2027) The sample incident overview supports saved owner filters and shares one assignment undo with workspace search. | Sample web bundle only. Acceptance deferred. Next development item is 2.34e, saving and reopening workspace searches with their result type and incident filters in the current tab. |
| 2 January 2027 | `ui/accessible-incident-review` → `main` | [`352067e`](https://github.com/maazwaqar33/Wardstack/commit/352067eddf268d9a9b8f0ac58c85189842cb47b2) → [`76b8e1e`](https://github.com/maazwaqar33/Wardstack/commit/76b8e1eb9149849310fd2c7fe0799ebde9773125) | Fast-forwarded 72 commits through [2.34d](#overview-ownership-filters-and-assignment-undo--2-january-2027), covering profiling, release impact, reporting, membership, quotas, schedules and workspace navigation. | Both local Phase 1 implementations were already represented on main. No additional migration. Continue with 2.34e. |
| 2 January 2027 | `main` | [`76b8e1e`](https://github.com/maazwaqar33/Wardstack/commit/76b8e1eb9149849310fd2c7fe0799ebde9773125) → [`f26e66b`](https://github.com/maazwaqar33/Wardstack/commit/f26e66b749a2a3a9a4fb9397db7f0fe25f2b6a7a) | [2.34e](#saved-workspace-searches--2-january-2027) Save and reopen search terms, result type and incident filters in the current sample tab. | Acceptance deferred. Next development item is 2.34f, opening a saved search from the workspace header with current match counts. |
| 2 January 2027 | `main` | [`05ca760`](https://github.com/maazwaqar33/Wardstack/commit/05ca7605f9b26f7384abfa4378e7765b303fcf1f) → [`a8f3264`](https://github.com/maazwaqar33/Wardstack/commit/a8f3264f790c509298d8d07a0801d9fd740b4a94) | [2.34f](#workspace-search-shortcuts--2-january-2027) Open saved workspace searches directly from the header with current sample match counts. | Acceptance deferred. Next development item is 2.34g, returning from an App health shortcut to the originating workspace search. |
| 2 January 2027 | `main` | [`a92edf7`](https://github.com/maazwaqar33/Wardstack/commit/a92edf7f2e733e8ebcf2b7d9f5992bdb0b5e3bd1) → [`d57a54f`](https://github.com/maazwaqar33/Wardstack/commit/d57a54f8f95f06cfdd54fcd5244e85a05ed19d49) | [2.34g](#return-to-workspace-results--2-january-2027) Return from an App health tool to the search terms, page and selected shortcut in one step. | Acceptance deferred. Next development item is 2.35a, carrying an explicit trace and parent span between approved browser and Node operations. |
| 2 January 2027 | `main` | [`3145fe2`](https://github.com/maazwaqar33/Wardstack/commit/3145fe28ecc54670022bbe628951e4cd9942d38e) → [`b565b6a`](https://github.com/maazwaqar33/Wardstack/commit/b565b6ad7f0293b80d08efa72e108f9e097d6f51) | [2.35a](#explicit-trace-handoff--2-january-2027) Link timed browser and Node operations with an approved, scoped parent reference. | Acceptance deferred. Next development item is 2.35b, showing incomplete parent links and timing gaps on trace timelines. |
| 2 January 2027 | `main` | [`4d85e6f`](https://github.com/maazwaqar33/Wardstack/commit/4d85e6fafef515927321aa3344abf8e2feab52db) → [`1ecbc5d`](https://github.com/maazwaqar33/Wardstack/commit/1ecbc5db0a28313a6cd4c488fa6f61e4143f5a81) | [2.35b](#trace-coverage-and-parent-timing--2-january-2027) Explain missing parents, overlapping spans and unobserved time in local diagnostics and both timing views. | Acceptance deferred. Next development item is 2.35c, attributing observed time to direct child spans and finding the largest remaining intervals. |
| 2 January 2027 | `main` | [`205f954`](https://github.com/maazwaqar33/Wardstack/commit/205f954b8d339eaeadf85a76982c2cb5360e305c) → [`17fb21c`](https://github.com/maazwaqar33/Wardstack/commit/17fb21cc1cc26dc817bc6bff79999952cb9f8254) | [2.35c](#direct-child-timing--2-january-2027) Rank parent spans by the largest interval without a recorded child and show coverage without double-counting concurrent work. | Acceptance deferred. Next development item is 2.35d, an offline trace quality summary without individual identifiers or timestamps. |
| 2 January 2027 | `main` | [`229b597`](https://github.com/maazwaqar33/Wardstack/commit/229b59768563ee9b915ba2de213283f1a3c76d08) → [`d3cccb3`](https://github.com/maazwaqar33/Wardstack/commit/d3cccb33cff2468ebacd60d6d085b1fb64eeaef7) | [2.35d](#offline-trace-quality--2-january-2027) Summarize timing coverage, unresolved links, mixed runtimes and error correlation without exporting individual observations. | Acceptance deferred. Next development item is 2.35e, filtering sample traces by quality and opening affected observations from Service timing. |
| 2 January 2027 | `main` | [`ed2927c`](https://github.com/maazwaqar33/Wardstack/commit/ed2927c9a533a49b4724a9148a9675acaf479719) → [`b1c8fa5`](https://github.com/maazwaqar33/Wardstack/commit/b1c8fa5a1c90a68881842e0cd8f7b5ee9a9c6fd5) | [2.35e](#trace-quality-review--2-january-2027) Filter current traces by timing and link quality and inspect a contributing observation from Service timing. | Acceptance deferred. Next development item is 2.36a, aligning the local issue inbox with the Go adapter's supported fault groups. |
| 2 January 2027 | `main` | [`cf60139`](https://github.com/maazwaqar33/Wardstack/commit/cf60139e096403b2a6d7dff8140b582af493cdc2) → [`9ef9ad1`](https://github.com/maazwaqar33/Wardstack/commit/9ef9ad1ae73403e9124337459b81e827e6dcbcd2) | [2.36a](#shared-issue-identifiers--2-january-2027) Accept Go fault groups in the local receiver and reuse the event contract for all issue identifiers. | Acceptance deferred. Next development item is 2.36b, bounded inbox filtering by state, ownership and regression history. |
| 2 January 2027 | `main` | [`bedea93`](https://github.com/maazwaqar33/Wardstack/commit/bedea930ec05f273353538d4c18b81fe844954c1) → [`f3e87f0`](https://github.com/maazwaqar33/Wardstack/commit/f3e87f0176c4c7089cda8f2088228d925c0f3580) | [2.36b](#filtered-inbox-pages--2-january-2027) Filter local issue groups by decision, owner, regression history, operation and fault using bounded reads. | Acceptance deferred. Next development item is 2.36c, summarizing active issue workloads and ownership without returning individual issue histories. |
| 2 January 2027 | `main` | [`d11ee48`](https://github.com/maazwaqar33/Wardstack/commit/d11ee483bde3ddc06e332625acdc2ab5d88d8310) → [`7f92357`](https://github.com/maazwaqar33/Wardstack/commit/7f92357fe0c5656a1489a707a3f275535be63ae4) | [2.36c](#local-inbox-workload--2-january-2027) Count ownership, regressions and hits across active inbox groups without exposing histories or double-counting merged groups. | Acceptance deferred. Next development item is 2.36d, assigning a reviewed selection of local issues atomically with per-group version checks. |
| 2 January 2027 | `main` | [`c54ec48`](https://github.com/maazwaqar33/Wardstack/commit/c54ec4805281a86e5bbcd2df4433c4754d4356ef) → [`86a9aef`](https://github.com/maazwaqar33/Wardstack/commit/86a9aefb0d48e6605e1aed3e7c7c9fbf82ced1eb) | [2.36d](#batch-inbox-assignment--2-january-2027) Assign or release up to 25 selected open issues in one transaction with version checks and per-group history. | Acceptance deferred. Next development item is 2.36e, undoing the last local assignment batch with fresh permissions and versions. |
| 2 January 2027 | `main` | [`cb98acf`](https://github.com/maazwaqar33/Wardstack/commit/cb98acfd9e0d67103a4de13b231cbaeb74d8f12c) → [`f5ebbc0`](https://github.com/maazwaqar33/Wardstack/commit/f5ebbc00fa275cb4aca76610a38113200131671b) | [2.36e](#undo-inbox-assignment--2-january-2027) Restore the latest changed batch for the same reviewer with fresh grants, version checks and an audit entry. | Acceptance deferred. Next development item is 2.36f, previewing issue merges and the ownership and evidence retained on each side. |
| 2 January 2027 | `main` | [`91b8337`](https://github.com/maazwaqar33/Wardstack/commit/91b83376d4c3d3a2f0be419b2a524b7285609a40) → [`f1b3c5f`](https://github.com/maazwaqar33/Wardstack/commit/f1b3c5fd6d145067e4a2a7845812324075dfebd9) | [2.36f](#inbox-merge-preview--2-january-2027) Preview group eligibility, combined hits, destination ownership and retained history before a permanent local merge. | Acceptance deferred. Next development item is 2.36g, following a merged source to its current destination and paging through source groups. |
| 2 January 2027 | `main` | [`3799206`](https://github.com/maazwaqar33/Wardstack/commit/3799206c95796583f0177966e0217cd4945a663d) → [`36baa04`](https://github.com/maazwaqar33/Wardstack/commit/36baa0415ddb1d6d6f82d42e07deceb5f193e727) | [2.36g](#merged-issue-navigation--2-january-2027) Resolve a historical source to its primary issue and page through the primary group's merged sources under the existing read grant. | Acceptance deferred. Next development item is 2.36h, comparing local issue status and ownership across approved releases of the same application service. |
| 2 January 2027 | `main` | [`c626d35`](https://github.com/maazwaqar33/Wardstack/commit/c626d352915b918d575ed03e82ad1ef0fdfbf8ab) → [`70d66ce`](https://github.com/maazwaqar33/Wardstack/commit/70d66ceca66481aed61d67d8bbfe9dfd4e13e6f3) | [2.36h](#issue-comparison-across-releases--2-january-2027) Compare current local issue status, ownership and merge destinations across authorized releases of one service. | Acceptance deferred. Next development item is 2.37a, a local crash summary from approved aggregate application termination reports. |
| 2 January 2027 | `main` | [`b237366`](https://github.com/maazwaqar33/Wardstack/commit/b2373661044dc7455247b28493429964872770a9) → [`02e1c28`](https://github.com/maazwaqar33/Wardstack/commit/02e1c2816cdb982d04502608b405a3e59ebabbd4) | [2.37a](#application-termination-reports--2-january-2027) Summarize approved hourly termination counts by release and withhold crash rates when reporting is incomplete. | Acceptance deferred. Next development item is 2.37b, a release crash breakdown with hourly evidence in App health. |
| 2 January 2027 | `main` | [`4b6c6b9`](https://github.com/maazwaqar33/Wardstack/commit/4b6c6b9c78ec2938c00897f146a508e6e0b8a7b1) → [`e40d22a`](https://github.com/maazwaqar33/Wardstack/commit/e40d22ac81dbe5f207d58184840dd3cedea83428) | [2.37b](#crash-evidence-by-hour--2-january-2027) Show sample termination categories and release coverage with filters for confirmed crashes and gaps. | Acceptance deferred. Next development item is 2.37c, comparing termination rates between releases over fully reported hours. |
| 2 January 2027 | `main` | [`3e78a7a`](https://github.com/maazwaqar33/Wardstack/commit/3e78a7a0f6b3b64b1a864cb43a3b770e540a77b1) → [`2970c98`](https://github.com/maazwaqar33/Wardstack/commit/2970c98aec768350e29175b02f8eb11c38d7e7d9) | [2.37c](#shared-termination-hours--2-january-2027) Compare crash rates over the same reported hours and count missing, unknown and zero-traffic exclusions separately. | Acceptance deferred. Next development item is 2.37d, a crash regression preview with adjustable coverage, impact and sample requirements. |
| 2 January 2027 | `main` | [`f497329`](https://github.com/maazwaqar33/Wardstack/commit/f497329be20ebfe8c56951303995118ff4a08b14) → [`e0d96f5`](https://github.com/maazwaqar33/Wardstack/commit/e0d96f5d6c19757d80e4ea36cebc5548534bc5a4) | [2.37d](#crash-regression-preview--2-january-2027) Evaluate shared coverage, release volumes and candidate crashes before comparing unrounded termination rates. | Acceptance deferred. Next development item is 2.38a, seeking directly to the fault and related requests in consented action histories. |
| 2 January 2027 | `main` | [`203787e`](https://github.com/maazwaqar33/Wardstack/commit/203787e7ab902dd3ef3d38db3dc9b1b629d74751) → [`da8fe3b`](https://github.com/maazwaqar33/Wardstack/commit/da8fe3bc79b9e977f444ce1a84224942e14e220c) | [2.38a](#replay-action-navigation--2-january-2027) Seek directly to a fault, warning or request in an authorized action history and jump between those steps in the sample player. | Acceptance deferred. Next development item is 2.38b, improving sample replay playback speed, keyboard control and timing context. |
| 2 January 2027 | `main` | [`31ce4d4`](https://github.com/maazwaqar33/Wardstack/commit/31ce4d4eb9c20d8be9b791be6bfa9f3669a6a768) → [`18d6dfa`](https://github.com/maazwaqar33/Wardstack/commit/18d6dfa47a7e13fc7a58316c7daa4dd70b3556d4) | [2.38b](#replay-playback-controls--2-january-2027) Step through a sample replay, vary playback speed and see event timing relative to the error. | Acceptance deferred. Next development item is 2.38c, linking coded replay markers to matching evidence in the issue view. |
| 2 January 2027 | `main` | [`19ebb73`](https://github.com/maazwaqar33/Wardstack/commit/19ebb73a3649df8203a195b2b39d1f7f545e9d6b) → [`d377b3e`](https://github.com/maazwaqar33/Wardstack/commit/d377b3e21c21c2ef0368bd2c3755ccf3bd611135) | [2.38c](#replay-evidence-links--2-january-2027) Jump from a paused replay marker to its HTTP span, warning or error stack and return at the same position. | Acceptance deferred. Next development item is 2.38d, a project setup preview for allowed replay actions and retention limits. |
| 2 January 2027 | `main` | [`c132fdf`](https://github.com/maazwaqar33/Wardstack/commit/c132fdfc5b76cfa10bad6547773595a1854cb05f) → [`e0051b2`](https://github.com/maazwaqar33/Wardstack/commit/e0051b2d268f992d45455a5cacfcc200dc77b407) | [2.38d](#replay-policy-preview--2-january-2027) Generate local browser action rules in Project setup using the same code and lifetime limits as the SDK. | Acceptance deferred. Next development item is 2.38e, timed SDK playback with permission checks and immediate cancellation. |
| 2 January 2027 | `main` | [`66a051a`](https://github.com/maazwaqar33/Wardstack/commit/66a051a14ddf77c38aeb93fefeded2b6eec6f286) → [`687fcb0`](https://github.com/maazwaqar33/Wardstack/commit/687fcb0a7fb64f3ffe25b87077dfda766f425c05) | [2.38e](#permission-checked-playback--2-january-2027) Play a bounded action history one authorized frame at a time and clear the viewer on cancellation. | Acceptance deferred. Next development item is 2.39a, a filterable sample log explorer with direct issue navigation. |
| 2 January 2027 | `main` | [`5f4dd4a`](https://github.com/maazwaqar33/Wardstack/commit/5f4dd4a3492f44e298e000998855b91bb680da39) → [`5a33ba5`](https://github.com/maazwaqar33/Wardstack/commit/5a33ba5d7265a9cebef574d61cd96998788fc874) | [2.39a](#log-event-explorer--2-january-2027) Switch from coded log series to individual events and open the unique issue occurrence directly. | Acceptance deferred. Next development item is 2.39b, narrowing sample log results by runtime, release and issue linkage. |
| 2 January 2027 | `main` | [`045f28d`](https://github.com/maazwaqar33/Wardstack/commit/045f28d53fa538f2886ad75423b2a6007c3a2714) → [`bca8b1b`](https://github.com/maazwaqar33/Wardstack/commit/bca8b1b332d77a9f84092f76c68140d17162cfb8) | [2.39b](#log-filters-by-deployment-and-issue--2-january-2027) Narrow log events and series by runtime, release and trace linkage, including records without a trace. | Acceptance deferred. Next development item is 2.39c, saved sample log views for repeat investigations. |
| 2 January 2027 | `main` | [`23a95d5`](https://github.com/maazwaqar33/Wardstack/commit/23a95d5511641038f60b628e1c873fd2dce645a2) → [`cabb5f4`](https://github.com/maazwaqar33/Wardstack/commit/cabb5f4d47c2df644b6d6b8a7d33315de9847e66) | [2.39c](#saved-log-views--2-january-2027) Save and reapply up to eight log queries per deployment and time range in the current App health session. | Acceptance deferred. Next development item is 2.39d, an interactive timeline of matching log events with time window drill down. |
| 2 January 2027 | `main` | [`58cf8c3`](https://github.com/maazwaqar33/Wardstack/commit/58cf8c3948e51d6f7bb632320b58a038902e2f8f) → [`0b0d660`](https://github.com/maazwaqar33/Wardstack/commit/0b0d6601935084e0c4d60ecac79ebeb98b58b62e) | [2.39d](#log-volume-timeline--2-january-2027) Inspect log volume across six intervals and focus the results and trace links on one interval. | Acceptance deferred. Next development item is 2.39e, a sample count threshold preview for matching log intervals. |
| 2 January 2027 | `main` | [`0a183b7`](https://github.com/maazwaqar33/Wardstack/commit/0a183b75071b96ba9e9f158873d2a27f4ac5a44f) → [`0af6b1a`](https://github.com/maazwaqar33/Wardstack/commit/0af6b1a2334873d6717caa3b7dc9ebffdb4d090e) | [2.39e](#log-count-preview--2-january-2027) Preview a log count threshold across consecutive intervals and jump to each qualifying interval. | Acceptance deferred. Next development item is 2.40a, a customizable App health shortcut bar for frequently reviewed panels. |
| 2 January 2027 | `main` | [`75e9959`](https://github.com/maazwaqar33/Wardstack/commit/75e99593e53e258b42c80be6eb261959bf7cc1ba) → [`ea534ba`](https://github.com/maazwaqar33/Wardstack/commit/ea534bad2fbb9a18238dde98c7271d120212d405) | [2.40a](#custom-dashboard-shortcuts--2-january-2027) Pin frequently used App health panels and open them directly with the current deployment filters. | Acceptance deferred. Next development item is 2.40b, selecting and arranging App health summary cards. |
| 2 January 2027 | `main` | [`99a9792`](https://github.com/maazwaqar33/Wardstack/commit/99a979204f5d66618b28e7b8cab3b6b7c0f13077) → [`ede3eb2`](https://github.com/maazwaqar33/Wardstack/commit/ede3eb2aa122d5834c26303a06c0ce6aec3a64dd) | [2.40b](#dashboard-summary-layout--2-january-2027) Choose and reorder summary cards, including a direct shortcut from the error count to the issue queue. | Acceptance deferred. Next development item is 2.40c, named dashboard layouts and quick switching within the App health session. |
| 2 January 2027 | `main` | [`8302966`](https://github.com/maazwaqar33/Wardstack/commit/830296603ca7d391467ea206142eb1a8aaea3d30) → [`d305e4b`](https://github.com/maazwaqar33/Wardstack/commit/d305e4bd2d5fe9c36e68e72be9a81fc9ca72381d) | [2.40c](#named-dashboard-layouts--2-january-2027) Switch between eight session layouts and undo the most recent change to a saved layout. | Acceptance deferred. Next development item is 2.40d, additional summary cards for log errors, slow database calls and release coverage. |
| 2 January 2027 | `main` | [`ac788fd`](https://github.com/maazwaqar33/Wardstack/commit/ac788fdfc2236984c4841fbf973ed599e981aa4f) → [`10af4f1`](https://github.com/maazwaqar33/Wardstack/commit/10af4f1c167cc764d992fba68a38bfd1c084647c) | [2.40d](#operational-summary-cards--2-january-2027) Add optional counts for error logs and slow database calls and a mapped frame percentage for the selected scope. | Acceptance deferred. Next development item is 2.40e, direct navigation to error logs and database timing from dashboard cards and search. |
| 2 January 2027 | `main` | [`8253930`](https://github.com/maazwaqar33/Wardstack/commit/8253930532e56627c582f412e344ae6cb0615077) → [`f0d04b1`](https://github.com/maazwaqar33/Wardstack/commit/f0d04b14192df6d97f33a1cadd0964c6b740c5c6) | [2.40e](#direct-operational-navigation--2-january-2027) Open error events or database timing directly from dashboard cards, shortcuts and workspace search. | Acceptance deferred. Next development item is 2.41a, an indexed slow database call explorer with bounded paging. |
| 2 January 2027 | `main` | [`a4c74f2`](https://github.com/maazwaqar33/Wardstack/commit/a4c74f2e855783ffee2f8a8eecb746e660be6473) → [`915e1dc`](https://github.com/maazwaqar33/Wardstack/commit/915e1dc1b96b48132d0e19fc94eaa28cfb8fb0a0) | [2.41a](#slow-database-call-explorer--2-january-2027) Index slow database spans once per report and page through series or individual calls, longest first. | Acceptance deferred. Next development item is 2.41b, comparing database duration and slow call rates across two releases. |
| 2 January 2027 | `main` | [`fbb386c`](https://github.com/maazwaqar33/Wardstack/commit/fbb386cfc71320d111d6c2f0f63be296dc5a8b13) → [`f8556d6`](https://github.com/maazwaqar33/Wardstack/commit/f8556d682500b5d4ba95690c12bcccf9dc731a00) | [2.41b](#database-release-comparison--2-january-2027) Compare p95 duration and slow call share for a matching operation and runtime across two releases. | Acceptance deferred. Next development item is 2.41c, a local duration threshold preview for database calls with matching evidence. |

Before starting shared work, fetch the remote branches and compare your branch with the latest `main`. When integrating changes, append a dated row for each source branch and a separate row for follow-up work. Link the base and tip commits, summarize the changes and name the next task or pending checks. Use the linked Git history for authorship and commit times.

## How to read this tracker

A check means the specific result described was demonstrated. An unchecked box means work or verification remains, even if code exists. Each row counts once. Counts describe checklist progress, not engineering hours or production readiness. No phase can close on a percentage alone.

| Phase | Verified checks | Open checks | Decision |
| --- | ---: | ---: | --- |
| Phase 1 — Core platform | 49 | 36 | In development |
| Phase 2 — Application monitoring and network protection | 9 | 39 | In development |
| Phase 3 — Database, identity, cloud and data protection | 0 | 22 | Isolated development |
| Phase 4 — Advanced detection, investigation and response | 0 | 13 | Isolated tools and samples |
| Phase 5 — Enterprise infrastructure and mobility | 0 | 11 | Offline tools and previews |
| Final integration and handover | 0 | 5 | Waiting |
| **All checks** | **58** | **126** | **0 of 5 phases accepted** |

**Why Phase 1 is open.** Scheduled reviews previously covered the right of an agent to report. Linux account grants are separate. The dashboard is still a demonstration, response actions are previews, and the package has not completed a full clean-host recovery drill. The earlier tracker counted whole areas as soon as any part worked.

## What to do first

1. **Developers** review the [release and support requirements](recovery.md#enterprise-acceptance-plan) before the [deferred owner workflow checks](#pick-up-132d). Keep unapproved integrations disabled. Evaluate actual distribution only after representative measurements establish a need.
2. **After implementation**, run the module sequence below with synthetic data. Record the build, results and failures per module. Repeat affected modules after repairs, then run the combined workflow. The owner can review the [sample workflows](preview.md) without credentials.
3. **Before the release rehearsal**, choose a disposable Linux host, two physical authenticators, an approved test mailbox or internal mail sink, an isolated webhook receiver, a recovery operator, retention periods and recovery objectives. Keep keys and credentials on that host. Confirm supported Linux versions and the channels for release signing and private disclosure.
4. **At each phase boundary**, attach the evidence, limitations and owner decision here. Continue isolated work in the active phase while hardware or approvals are pending. Do not mark a manual check complete based on a simulation.

**Proposed lab targets.** Revisit the budgets with the owner on representative hardware. Measure 30 minutes of idle agent operation against 1% of one CPU core, 64 MiB RSS and 2 KiB/s. Then exercise ten synthetic agents at 100 events per second in aggregate for 30 minutes and a one-minute burst at 500 per second. Reconcile acknowledged IDs, deferrals and duplicates. Measure p95 time to a case against five seconds and missed heartbeat notification against two reporting intervals plus 15 seconds. Use a safe resource limit and stop on disk or memory pressure. These are targets, not capacity claims.

**Deferred integration.** The owner requested sample dashboard data during development. Use isolated synthetic data for acceptance. Live dashboard connection stays on the final integration checklist. No permission to read real systems or execute response actions is implied.

## Module testing order

Every entry below awaits a run against the updated build. Earlier demonstrations remain recorded as historical evidence. Each row points to the corresponding checklist and adds no extra checks to the totals.

| Order | Module | Work in the tree | Next acceptance work |
| --- | --- | --- | --- |
| 1 | 1A · Owner and operator access | Guided setup, source permissions, operator invitations, device registration, inventory roles and scheduled account review | Verify scope and role limits, recovery, expiry, source permissions, revocation, account export approvals, evidence gaps and re-enrollment after restore |
| 2 | 1B · Inventory | Three versioned Linux assessments, visible-tab scheduling, collector health, reading coverage, reporting history, comparison and saved owner decisions | Exercise missed samples, changes, partial coverage, source isolation and memory pressure. Verify saved decisions, expiry and holds |
| 3 | 1C · Incidents | Normalized timeline with risk, outcome and summary filters, related evidence and confidence, indexed change hints, optional faster polling, saved owner filters, keyboard search navigation, incident number lookup and copying, detail navigation across filtered pages, owner decisions, dismissal reasons and filtering, blocking, resuming review, inline assignment, assignment filters and counts by operator, bulk decisions and reversible duplicate groups | Measure latency and query plans under skew. Verify matching accuracy, pagination, blocked history, version conflicts and permissions |
| 4 | 1D · Delivery and response | Paginated reports, exact incident lookup, incident list failure indicators, current delivery in incident details, route history, attempt and incident evidence, failed route counts and incident filter, isolated monitoring reader, independent failure alerts and local status, targeted retries, quiet periods, fallback mailbox, acknowledgement escalation, private webhooks, response safeguards and owner evidence rechecks | Use isolated receivers. Verify monitoring grants and exit codes, scope, duplicate handling, acknowledgement races, retry boundaries, rollback, protected cases and ambiguous delivery |
| 5 | 1D–1E · Recovery and deployment | Versioned retention policies, storage pressure, receipt comparison, restore counts, timing, delivery review, package and Compose paths | Verify policy changes, holds, expiry, receipt custody and recovery differences. Run restoration, upgrade, rollback and sustained-load drills on disposable infrastructure |
| 6 | 2A · Adapter and intake | [Go adapter](application-health.md#go-application-adapter), [monitoring coverage](application-health.md#application-monitoring-coverage), [policy preview, browser and React capture, PHP policies and Node journals](application-health.md) with per-operation grants, bounded writes, retry, duplicate handling and [health accounting](application-health.md#adapter-health-and-measurement-readiness) | Verify consent, mixed scope rejection, disk pressure, restart, receipt loss, deletion and service revocation |
| 7 | 2B–2C · Diagnostics | Local encrypted issue summaries, sample cross-release review and [release health](application-health.md#release-health-comparison), release codebooks, Web Vitals, occurrence trends, reported causes, breadcrumbs, service timing, operational metrics, timelines, flame graphs and an action-only replay example | Review merge conflicts, regressions, missing spans, sampling bias, denied viewers and expiry. Automated CPU sampling and cross-release issue management remain open |
| 8 | 2D · Reliability | Passive deadlines, schedule editor, saved service views, feedback expiry, threshold and routing previews | Verify conflicts, repeated reports and delivery handoff before connecting a route |
| 9 | 2E · Approved integrations | [Release inventory](application-health.md#application-dependency-inventory), [reviewed reports](application-health.md#reviewed-advisory-records), [remediation evidence](application-health.md#remediation-evidence-and-owner-status), [report coverage](application-health.md#approved-report-coverage), [network summaries](application-health.md#monitor-only-network-summaries), [peak review](application-health.md#traffic-and-availability-review), [mail review](application-health.md#mail-authentication-and-reports) and [quarantine previews](application-health.md#quarantine-review-and-exception-previews) | Implement and review authorized inputs separately before combined acceptance |
| 10 | 3B · Identity and access | [Directory comparison](integrations.md#read-only-identity-sources), [ownership history](integrations.md#account-history-and-service-ownership), [role reconciliation](integrations.md#role-reconciliation), [scheduled reviews](integrations.md#scheduled-privilege-reviews), [team and device access](integrations.md#team-roles-and-management-devices) and [permission previews](integrations.md#permission-change-previews) | Verify source approvals, membership history, removal, partial coverage, owner changes and scoped decisions |
| 11 | 3A · Database and information protection | [Database audit](integrations.md#database-audit-evidence), [table changes](integrations.md#selected-table-change-streams) and [export protection](integrations.md#sensitive-data-and-export-review) | Verify source approvals, attribution, masking, checkpoint continuity and removal |
| 12 | 3C · Cloud and recovery | [Cloud reports](integrations.md#cloud-account-evidence), [assessment guidance](integrations.md#cloud-assessment-guidance) and [recovery evidence](integrations.md#backup-and-restore-evidence) | Verify scope, freshness, exception handling, backup coverage and recovery exercises |
| 13 | 4 · Investigation and resilience | [Case evidence and playbooks](incidents.md#cross-source-incident-timeline), [audit checkpoints](recovery.md#scoped-audit-checkpoints), [profiles and replay](application-health.md#bounded-request-profiling), [Windows package](integrations.md#windows-agent-packaging) | Verify missing and conflicting evidence, independent approvals, recovery, privacy and platform behavior |
| 14 | 5 · Capacity and release planning | [Baseline and cost](recovery.md#single-node-capacity-review), [delivery continuity](recovery.md#disconnected-delivery-reconciliation), [upgrade review](integrations.md#staged-offline-upgrade-review), [mobile preview](integrations.md#mobile-emergency-access-preview) | Require measured need before distributing services. Follow the [enterprise plan](recovery.md#enterprise-acceptance-plan) before sign-off |

### Evidence recorded before testing was deferred

- Setup and enrollment screens used synthetic browser credentials at 320, 360 and 1280 pixels. Separate startup checks rejected missing, public and mismatched listener settings. Password boundaries, two lockout intervals, recovery, session replacement and logout used synthetic credentials. Physical devices and end-to-end installation remain open.
- CPU-01, MEM-01 and DISK-01 covered the five result states, evidence and follow-up comparisons. Browser exercises included hidden-tab pause, malformed responses and source changes. These results concern in-view comparisons only.
- For each of the three version 1 detection rules, eight synthetic examples produced four true positives, three true negatives and one unknown. Precision and recall were 100% on the seven labeled examples per rule. The unknown share was 12.5%. The sample is too small for deployment predictions. All 12 expected cases were visible by 28.916 seconds on the regular schedule. A buffered delivery case took 28.189 seconds after receipt. The five-second target remains unmet. The new optional polling mode has no timing result.
- Earlier passive schedules exercised timeouts, gaps, maintenance, recovery, decision IDs and report limits. No live probes or escalation messages were sent. The later diagnostics, policy and journal work still needs its first module run.

## Phase 1 — Core platform

### 1A · Installation, scope and owner access

- [x] Maintain private development exclusions, public documentation and a restricted Docker build context.
- [x] Pin application dependencies, build a local web bundle and include third-party notices.
- [x] Require a private listener, trusted HTTPS and an approved management network.
- [x] Bootstrap a named owner with a one-use setup secret and register primary and recovery passkeys.
- [x] Exercise password plus passkey login, origin checks, session expiry controls, logout, throttling and audit events in the lab.
- [x] Replace a simulated authenticator, deny the old one and recover with two distinct credentials.
- [ ] Verify guided installation, labels, profile, trusted networks, HTTPS, recovery, source approvals and rotation on a fresh installation and an upgrade.
- [x] Show the permissions, expected overhead, retention and coverage of every enabled source before approval. The current enrollment covers the Linux agent.
- [ ] Verify [named operator accounts](integrations.md#operators-and-devices), viewer and reviewer roles, device registration and revocation. The inventory workflow is implemented and awaits device and integration testing.
- [ ] Require renewed authentication for privileged changes and verify least privilege across operators and locations.
- [x] Exercise password policy, credential rotation, session termination and owner recovery under repeated lockouts.
- [x] Confirm safe first-run defaults and denial of public management access on each installation profile.
- [ ] Complete the physical authenticator and lost-device recovery drill with the owner.

### 1B · Linux agent, inventory and assessments

- [x] Enroll one Linux source with a certificate-bound one-use grant. Verify rotation and revocation.
- [x] Require mutual TLS and reject unrelated identities and wrong scopes.
- [x] Persist minimized samples in a bounded encrypted spool across restart.
- [x] Verify duplicate delivery, conflicting IDs, stale replay, rejection counters and reporting gap recovery.
- [x] Preserve samples across a short clock correction and keep the original acceptance window.
- [x] Compare versioned CPU snapshots and distinguish missing, stale and incomplete inventory.
- [x] Collect memory and spool filesystem readings independently and display low-capacity warnings.
- [x] Schedule daily, weekly, monthly and custom agent access reviews. Record evidence, owner decisions and follow-up.
- [x] Test scheduler restart with 160 overdue sources and concurrent owner decisions.
- [x] Compare two scoped, de-identified [Linux account snapshots](integrations.md#compare-linux-account-snapshots) locally. Display account, status, admin, group and key-count differences.
- [x] Test partial coverage, invalid inputs, new-admin filtering, paging, clearing and isolation from agent decisions.
- [ ] Verify [scheduled account snapshots](integrations.md#schedule-linux-account-snapshots) from approved WSA1 exports. Confirm stable aliases, publisher provenance, file scope, freshness, minimization and revoked schedules. Direct OS collection remains outside this workflow.
- [ ] Track account status, privileged group and delegated grants, key changes and recent login evidence over time.
- [ ] Verify the scoped account queue, aggregate history, owner decisions, audit, expiry, holds and disabled schedules after restore. Individual account comparisons remain local.
- [ ] Record approved OS, software, service and configuration baselines. Distinguish changed, missing and unsupported evidence.
- [ ] Add scoped authentication, process and service change events and file integrity evidence.
- [ ] Report collector integrity, unsupported platforms, suppressed signals and independent evidence gaps. Verify the [1.36a queue evidence](#collector-health--31-december-2026) and [1.36b reading coverage](#reading-coverage--31-december-2026). Integrity and independent corroboration remain open.
- [x] Add a versioned assessment catalog with applicability, rule references, severity, confidence and ownership.
- [x] Support pass, fail, partial, unknown and not-applicable findings with evidence and remediation verification.
- [x] Schedule bounded assessments and compare new findings, regressions and resolved findings against the prior baseline. The CPU reference lasts for the open view.
- [x] Rebuild [memory and queue disk comparisons](integrations.md#compare-linux-inventory) from retained readings across lookups, including changes within one configuration version.
- [ ] Verify [saved inventory decisions](integrations.md#record-an-inventory-decision) after policy changes, late receipts and retention runs. Migration 018 and the owner workflow are implemented. Check conflicting writes, rule versions, threshold, references, expiry, location holds and archive restore during module acceptance.
- [ ] Test mixed agent versions and verify thresholds under realistic memory, disk and queue pressure.

### 1C · Storage, event search and cases

- [x] Apply versioned MySQL migrations over TLS and verify repeat startup, interrupted journals and checksum drift.
- [x] Separate migration, ingest, owner, reader, detector, notification, retention and archive database permissions.
- [x] Provide server-scoped time and source filters, cursor pagination and resumable update notifications.
- [x] Test the 24-hour history path on one million synthetic events with ten concurrent authenticated readers.
- [x] Measure query counts and verify indexed access for 10-row and 100-row event pages.
- [x] Detect reporting gaps, repeated access denials and growing queues using versioned rules.
- [x] Verify priority, evidence, case history, ownership, dismissal, resolution and automatic reopening.
- [x] Exercise concurrent detection and stale decisions against MySQL.
- [ ] Verify normalized activity, evidence lookups and related events against labeled cases. Measure missed and incorrect links at each confidence level.
- [ ] Verify [structured event filters](integrations.md#normalized-event-api) for type, time, source, risk, outcome and bounded summaries, including pagination, unknown values, authorization and search limits. Implementation is in 1.33b.
- [ ] Measure incident and inventory query plans under skew, deep pagination and concurrent updates.
- [x] Record per-rule precision, recall, unknown rate and alert latency with labeled synthetic fixtures.
- [ ] Support cross-operator assignment, escalation, duplicate grouping and audited false-positive review. Verify blocked reviews, resume transitions, bulk decision permissions and [duplicate links](incidents.md#duplicate-incidents) across retention and restore. Verify [dismissal reasons](#dismissal-reasons--1-january-2027) and [filtering across pages](#dismissal-reason-filter--1-january-2027) under 1.48c.

### 1D · Notifications, response and recovery

- [x] Deliver scoped queued notifications through a local TLS receiver with competing workers and bounded retries.
- [x] Verify outage recovery, accepted-message suppression and delivery status reporting.
- [ ] Configure approved recipients, escalation schedules, quiet periods and persistent failure alerts. Verify the [incident list indicator](incidents.md#delivery-failures-in-the-incident-list) under 1.42c and cross-page filtering in [Incident review](#owner-incident-failure-filter--31-december-2026) and [Notification delivery](#delivery-report-failure-filter--31-december-2026) under 1.43c. Verify [route ages](#persistent-delivery-failures--31-december-2026) and the [report summary](#persistent-failure-summary--1-january-2027) under 1.44c. Compare the [owner home alert](#owner-home-alert--1-january-2027) and [local reminders](#local-failure-reminders--1-january-2027) under 1.45c. Verify the [read-only delivery check](#read-only-delivery-check--1-january-2027) and [dedicated monitoring reader](#dedicated-monitoring-reader--1-january-2027) under 1.46c. Verify [independent failure and recovery alerts](#independent-failure-alerts--1-january-2027) and [offline alert status](#local-alert-status--1-january-2027) under 1.47c with an isolated receiver.
- [ ] Verify the relay and private webhook and document ambiguous deliveries and post-restore reconciliation. Include the [1.34e delivery checks](#delivery-review-after-restore--31-december-2026).
- [x] Preview case responses with protected-owner checks, impact, cancellation and rollback guidance.
- [ ] Validate policy restrictions for the last administrator, service dependencies and emergency access. Include the [1.35a evidence checks](#response-preview-safeguards--31-december-2026).
- [ ] Simulate two distinct approvers, expiry, conflict, cancellation, rollback and post-action verification without executing changes. Include the [1.35b rechecks](#approval-rehearsal--31-december-2026).
- [x] Exercise scoped retention preview, holds, bounded expiry and encrypted event and audit exports.
- [x] Restore an encrypted backup into an empty database and compare ownership, holds, cases, review and delivery state.
- [x] Refuse corrupted archives and occupied targets and roll back interrupted imports.
- [ ] Verify [per-signal retention](recovery.md#preview-retention), disk-pressure handling, key rotation, deletion and reapplication of holds after restore. Policy implementation is in 1.34a. Include the [1.34b storage checks](#storage-pressure--31-december-2026).
- [ ] Verify independent audit continuity and separate receipt custody through a recovery drill. Include the [1.34c reconciliation checks](#backup-receipt-reconciliation--31-december-2026).
- [x] Time the encrypted restore command separately and verify the restored synthetic records.
- [ ] Measure recovery point and recovery time, including replay, re-enrollment and pending notification reconciliation. Use the [1.34d drill worksheet](recovery.md#record-a-recovery-drill).

### 1E · Operator experience and deployment

- [x] Provide a responsive sample dashboard, guided tour, search, filters, contextual decisions and immediate reopening.
- [x] Exercise skeletons, offline and empty states, accessible menus, keyboard navigation and light and dark themes.
- [x] Provide a separate authenticated owner console for sources, reviews, inventory, delivery reports and previews.
- [x] Build static assets with lazy loading, local fonts, license notices and verified Brotli output.
- [ ] Exercise owner onboarding through case resolution in an isolated installation using synthetic records.
- [ ] Compare clicks, completion time and errors on desktop and mobile. Verify return focus, filter persistence and safe undo.
- [ ] Review WCAG 2.2 AA with a screen reader, reduced motion, keyboard-only use, alternate browsers and a low-power phone.
- [x] Verify the sample dashboard's initial compressed JavaScript total stays below the proposed 150 KiB limit.
- [ ] Verify page transitions and long-list performance. Add caching only for measured bottlenecks.
- [x] Build and verify signed Debian packages. Reject tampering and implicit downgrade in a temporary installation root.
- [x] Run five temporary systemd user units and verify HTTPS and delivery across restart.
- [x] Exercise isolated Compose services, persistent queue, controller outage, agent recreation and repeat migration.
- [x] Reconcile 2,400 synthetic sample deliveries and an empty queue in the short load trial.
- [ ] Rehearse clean-host system installation with dedicated identities, hardening, reboot and full uninstall guidance.
- [ ] Rehearse connected host-network Compose and check allowed egress and service isolation.
- [ ] Test upgrade, real version rollback, matching schema restoration and an offline signed update with persistent state.
- [ ] Measure 30-minute idle agent CPU, RSS and traffic, then measure inventory churn and backlog growth.
- [ ] Measure transport and storage growth for data, indexes, redo, retained evidence, exports and backups.
- [ ] Exercise multi-agent sustained ingestion, burst backpressure, outage replay, full disk and retention growth.
- [ ] Verify offline rule updates, downgrade prevention and rollback after key rotation.
- [ ] Verify production key custody, reproducible build notes, SBOM, package provenance, license inventory and disclosure procedures.
- [ ] Complete independent security and licensing review, owner testing and the [phase exit review](#phase-exit-review).

## Phase 2 — Application monitoring and network protection

Development proceeds alongside Phase 1. Release acceptance follows Phase 1. Keep each integration disabled until its own data and permissions have been reviewed.

### 2A · Projects, intake and privacy

- [x] Run opt-in [browser, Node and PHP adapters](application-health.md) with synthetic data and a local sink.
- [x] Bound offline batches by count, line length and size. Reject unexpected fields, duplicate keys and mixed scope.
- [x] Record accepted and dropped events and contain a failing sink in the tested adapters.
- [ ] Add project onboarding for service, environment, deployment, data fields, permissions and sampling. The local policy form awaits verification.
- [ ] Isolate authenticated intake by project and environment with per-source limits and credential revocation.
- [ ] Add asynchronous bounded queues, encrypted spooling, retry backoff, idempotent receipt and visible losses.
- [ ] Minimize before capture and again at intake. Verify exclusion of secrets, personal identifiers, bodies, cookies, query values, SQL parameters and source.
- [ ] Persist approved events with scoped access, retention, deletion, export, holds and backup coverage.
- [ ] Validate ingestion of approved structured logs and evaluate standard telemetry formats.
- [ ] Test collector failure, disk pressure and sustained overhead in browser, Node and PHP. Document compatibility for additional runtimes.

### 2B · Errors, releases and triage

- [x] Group offline errors by runtime, operation, error category and top symbol across releases.
- [x] Show sample occurrence counts, first and last observation, numeric frames, activity and release filters.
- [x] Exercise sample assignment, resolution, reopening, no-telemetry guidance and returning to the selected issue.
- [ ] Persist issue history, assignment, comments, status, duplicate merging and regression detection. The local Node inbox has bounded history and coded notes for a single deployment. Integration and testing remain open.
- [ ] Map approved frame identifiers, linked causes and breadcrumbs to private release artifacts. Exclude source by default.
- [ ] Add frequency trends, occurrence drill-down, affected sessions where permitted, crash diagnostics and user feedback.
- [ ] Compare releases using deployment markers, adoption, failure rates and regression alerts.
- [ ] Distinguish healthy, delayed, disconnected and never-instrumented projects.

### 2C · Performance, profiles and replay

- [x] Report elapsed spans, p50 and p95 by operation, structured log codes and shared trace IDs in local batches.
- [ ] Define a compatibility matrix for React, browser, Node and PHP integrations and prioritize additional runtimes by demand.
- [ ] Support trace propagation, parent and child spans, service dependencies and request timelines.
- [ ] Correlate logs, metrics, slow queries, background work, runtime health and browser performance.
- [ ] Provide transaction and continuous profiling where supported. Measure overhead and sampling bias.
- [ ] Link slow operations to call trees, flame graphs, related traces and release changes.
- [ ] Gate replay behind consent, capture-time masking, access checks, short retention and deletion.
- [ ] Test replay leakage with synthetic sensitive input and denied viewers before enabling playback.
- [ ] Jump from a failure to the relevant replay point, interactions, network timing and approved console events.

### 2D · Reliability and administration

- [x] Aggregate passive job and availability checks with failure counts and recovery timestamps.
- [x] Exercise sample uptime and worker history with filters, latest results and empty states.
- [ ] Configure approved service checks and scheduled job expectations with timeouts, missed check-ins and outage history. Offline schedules exist. Operational configuration remains open.
- [ ] Add maintenance windows, alert routing, deduplication, escalation and recovery notices.
- [ ] Provide saved queries, custom dashboards, issue links, notification preferences and project administration.
- [ ] Test direct navigation and measure interactions, completion time and errors for common investigations.
- [ ] Review feature and platform gaps against the agreed observability requirements. Record privacy exceptions and release evidence.

### 2E · Application inventory and edge protection

- [ ] Register authorized websites, services, APIs, ownership, transport settings and evidence boundaries.
- [ ] Review approved deployment manifests and software inventories, including release attribution, direct and transitive dependencies and unknown versions.
- [ ] Track vendor advisory status, affected deployments, remediation owner and verification evidence from approved reports.
- [ ] Accept service health and configuration findings with provenance, confidence and explicit gaps.
- [ ] Integrate read-only web gateway events and evaluate application and API policies using synthetic requests.
- [ ] Define integration requirements for owner-provided website and API assessment reports with bounded access and no source transfer.
- [ ] Add monitor-only firewall, VPN, DNS and passive network integrations. Document encrypted and unobserved traffic.
- [ ] Track network inventory, segmentation evidence, certificate expiry and unsupported devices.
- [ ] Baseline service rates, errors, bandwidth and resource pressure. Simulate overload alerts and upstream escalation.
- [ ] Validate edge change previews, exceptions, expiry, false-positive review and rollback before enforcement.
- [ ] Assess mail authentication results, impersonation warnings and approved gateway link and attachment verdicts.
- [ ] Support user reports, policy exceptions, quarantine review and safe release through an approved mail integration.
- [ ] Rehearse local offline feed updates and prove message content and private metadata stay within authorized boundaries.
- [ ] Complete synthetic application, network and mail acceptance and the [phase exit review](#phase-exit-review).

## Phase 3 — Database, identity, cloud and data protection

### 3A · Database and information protection

- [ ] Document engine support, dedicated read-only identities, allowed networks, grants, revocation and retention.
- [ ] Separate database audit, selected change streams and remediation credentials.
- [ ] Record approved schema and table changes, checkpoint progress, resume after interruption and detect missing intervals.
- [ ] Add supported read and export audit evidence, with application attribution where available. Preserve unknown attribution.
- [ ] Detect schema drift, role changes, unexpected activity and privileged access using synthetic audit records.
- [ ] Classify approved data categories with minimal content exposure. Test masking and data-loss prevention policies.
- [ ] Review encryption posture, access to sensitive exports and retention compliance.
- [ ] Test removal of grants and verify collection stops cleanly without losing retained audit history.

### 3B · Identity and access center

- [ ] Reconcile people, service identities, devices, administrative roles and application accounts across approved sources.
- [ ] Map database users, roles, inherited permissions and effective grants with source and confidence.
- [ ] Define read-only contracts for identity providers, application roles, API accounts and audit feeds.
- [ ] Compare privileges over time and schedule owner attestations with overdue reminders and exceptions.
- [ ] Track privileged access, dormant accounts, credential rotation and identity risk changes.
- [ ] Model scoped suspension, grant removal and revocation as previews with expiry and recovery impact.
- [ ] Verify approval separation, last-admin protection, service continuity, cancellation and rollback in a disposable environment.

### 3C · Cloud and recovery

- [ ] Connect a read-only AWS test account with resource, region, account and permission boundaries.
- [ ] Assess approved network configuration, identity, storage, encryption, audit coverage and backup settings.
- [ ] Report configuration drift, unsupported checks, evidence freshness and risk ownership.
- [ ] Verify backup schedules, retention, independent copies and encryption key availability.
- [ ] Restore an isolated application and database. Measure data loss, restoration time and application consistency.
- [ ] Reconcile access, change-stream checkpoints and retention policy after recovery.
- [ ] Verify connector removal and complete the [phase exit review](#phase-exit-review).

## Phase 4 — Advanced detection, investigation and response

- [ ] Establish a common entity and time model for assets, accounts, applications, networks and cloud records.
- [ ] Correlate evidence across domains and show contributing rules, confidence, gaps and conflicting sources.
- [ ] Add explainable activity baselines and measure behavioral alert precision and drift.
- [ ] Import approved intelligence with provenance, expiry and offline verification.
- [ ] Detect synthetic endpoint integrity changes, ransomware indicators and interruption of monitoring.
- [ ] Expand endpoint support beyond Linux with a capability and permission matrix for each platform.
- [ ] Review container, orchestration and other supported asset evidence without implying complete coverage.
- [ ] Preserve case evidence with restricted access, integrity receipts, chain of custody, holds and audit history.
- [ ] Reconstruct cross-source timelines and export a minimized investigation package.
- [ ] Add deterministic playbooks with prerequisites, impact, approval, time limits and recovery instructions.
- [ ] Exercise partial failures, stale approvals, cancellation, emergency stop, verification and rollback.
- [ ] Require independent authorization before enabling any live response. Verify every enabled action has its own safety evidence.
- [ ] Run a multi-source synthetic incident and recovery exercise and complete the [phase exit review](#phase-exit-review).

## Phase 5 — Enterprise infrastructure and mobility

- [ ] Define supported installation sizes, availability targets, cost ceilings and recovery objectives.
- [ ] Measure a single-node baseline against multi-site workloads before adding distributed services.
- [ ] Reconcile sites, isolated queues, disconnected operation, ordering, duplicate events and delayed delivery.
- [ ] Test database backup, replication, controller failover, split connectivity and return to the primary site.
- [ ] Validate large deployments for memory, CPU, network, disk growth, retention, latency and operating cost.
- [ ] Compare optional orchestration and caching against simpler deployments. Record the measured reason for each choice.
- [ ] Exercise signed staged updates, compatibility, rollback and key rotation across offline sites.
- [ ] Provide registered mobile access over approved private connectivity with device verification and revocation.
- [ ] Verify emergency access, session expiry, lost-device recovery and restricted offline behavior.
- [ ] Test enterprise operator separation, delegated administration, quotas, evidence isolation and audit export.
- [ ] Complete disaster recovery, long-duration capacity and operating cost exercises and the [phase exit review](#phase-exit-review).

## Final integration and handover

- [ ] Confirm owner approval and data boundaries before switching the dashboard from examples to authorized operational data.
- [ ] Connect read-only scoped queries, live updates and reconnect behavior. Never substitute sample metrics on an operational screen.
- [ ] Reconcile dashboard counts with source evidence and test permission changes, stale feeds and unavailable modules.
- [ ] Repeat the full workflow on supported desktop and mobile devices. Record accessibility and performance results.
- [ ] Deliver the signed release, operator guides, support limits, recovery instructions, known gaps and owner acceptance record.

## Phase exit review

For **each phase**, record the release revision, environment, approvals, test data, expected outcome, measurements, failures and fixes. Verify privacy, access boundaries, failure recovery, rollback, performance and user workflows. Update licenses, notices, runbooks and residual risks. Record any scope change explicitly. An unchecked requirement stays open unless the owner approves a documented scope change.

| Phase | Synthetic evidence | Owner review | Release decision |
| --- | --- | --- | --- |
| 1 | See results below. Operational drills remain. | Hardware, workflow and recovery checks pending | Open |
| 2 | Earlier offline adapter, scheduling and sample UI evidence. New modules await testing. | Pending | Open |
| 3 | Isolated implementation covering identity, database reports, cloud evidence and release monitoring. Exercises pending. | Pending | Waiting for Phase 2 |
| 4 | Incident and diagnostic samples, archive tools and an unsigned Windows lab package. Operational exercises pending. | Pending | Waiting for Phase 3 |
| 5 | Offline analysis, package review and a fictional mobile preview. No sustained benchmark, active multi-site synchronization, HA exercise or production emergency access. | Pending | Waiting for Phase 4 |

## Database release comparison · 2 January 2027

Milestone 2.41b · Compare p95 duration and slow call share for a matching operation and runtime across two releases. Show counts and omit deltas if either side is missing. Check reversed comparisons, release filtering, unequal sample sizes and trace navigation during acceptance.

Next development item is 2.41c, a local duration threshold preview for database calls with matching evidence.

## Slow database call explorer · 2 January 2027

Milestone 2.41a · Index slow database spans once per report and page through series or individual calls, longest first. Restrict calls to represented series in the active deployment and window. Check threshold equality, paging, missing traces and release changes during acceptance.

Next development item is 2.41b, comparing database duration and slow call rates across two releases.

## Direct operational navigation · 2 January 2027

Milestone 2.40e · Open error events or database timing directly from dashboard cards, shortcuts and workspace search. Keep saved log views unchanged and offer a return to the prior filters and page. Check focus in closed panels, repeated navigation and unavailable targets during acceptance.

Next development item is 2.41a, an indexed slow database call explorer with bounded paging.

## Operational summary cards · 2 January 2027

Milestone 2.40d · Add optional counts for error logs and slow database calls and a mapped frame percentage for the selected scope. Keep missing stacks separate from supplied frames. Verify absent data, limited series, release filters and seven-card layouts during acceptance.

Next development item is 2.40e, direct navigation to error logs and database timing from dashboard cards and search.

## Named dashboard layouts · 2 January 2027

Milestone 2.40c · Switch between eight session layouts and undo the most recent change to a saved layout. Keep deployment filters independent of display preferences. Check name collisions, updates, removal, undo and a page reload during acceptance.

Next development item is 2.40d, additional summary cards for log errors, slow database calls and release coverage.

## Dashboard summary layout · 2 January 2027

Milestone 2.40b · Choose and reorder summary cards, including a direct shortcut from the error count to the issue queue. Use the same order for display and keyboard navigation. Check each position, reset, mobile widths and access with all cards hidden during acceptance.

Next development item is 2.40c, named dashboard layouts and quick switching within the App health session.

## Custom dashboard shortcuts · 2 January 2027

Milestone 2.40a · Pin frequently used App health panels and open them directly with the current deployment filters. Use the existing workspace navigation and unavailable states. Check empty pins, reset, keyboard navigation and deployment changes during acceptance.

Next development item is 2.40b, selecting and arranging App health summary cards.

## Log count preview · 2 January 2027

Milestone 2.39e · Preview a log count threshold across consecutive intervals and jump to each qualifying interval. Calculate runs from all six filtered intervals without dispatching notifications. Check exact thresholds, interruptions, invalid input and saved settings during acceptance.

Next development item is 2.40a, a customizable App health shortcut bar for frequently reviewed panels.

## Log volume timeline · 2 January 2027

Milestone 2.39d · Inspect log volume across six intervals and focus the results and trace links on one interval. Use half-open intervals and retain the interval position in saved views. Verify boundaries, empty intervals, switching modes and full-period reset during acceptance.

Next development item is 2.39e, a sample count threshold preview for matching log intervals.

## Saved log views · 2 January 2027

Milestone 2.39c · Save and reapply up to eight log queries per deployment and time range in the current App health session. Keep filters in component memory only. Check duplicate suppression, scope changes, removal and page reset during acceptance.

Next development item is 2.39d, an interactive timeline of matching log events with time window drill down.

## Log filters by deployment and issue · 2 January 2027

Milestone 2.39b · Narrow log events and series by runtime, release and trace linkage, including records without a trace. Compute counts and trace choices from the same filtered rows. Verify nested release filters, empty results, missing traces and resets during acceptance.

Next development item is 2.39c, saved sample log views for repeat investigations.

## Log event explorer · 2 January 2027

Milestone 2.39a · Switch from coded log series to individual events and open the unique issue occurrence directly. Index events by series and occurrence links by release and trace. Check pagination, missing traces, ambiguous matches and retained filters during acceptance.

Next development item is 2.39b, narrowing sample log results by runtime, release and issue linkage.

## Permission checked playback · 2 January 2027

Milestone 2.38e · Play a bounded action history one authorized frame at a time and clear the viewer on cancellation. Keep the sample player isolated. Verify denials, expiry, replacement, callback failures, background tabs and withdrawal with synthetic inputs before integrating.

Next development item is 2.39a, a filterable sample log explorer with direct issue navigation.

## Replay policy preview · 2 January 2027

Milestone 2.38d · Generate local browser action rules in Project setup using the same code and lifetime limits as the SDK. Invalidate approval on edits. Check duplicate pairs, invalid bounds, browser visibility and the generated JSON during acceptance.

Next development item is 2.38e, timed SDK playback with permission checks and immediate cancellation.

## Replay evidence links · 2 January 2027

Milestone 2.38c · Jump from a paused replay marker to its HTTP span, warning or error stack and return at the same position. Limit links to the selected occurrence. Check absent and duplicate warnings, keyboard focus and return navigation during acceptance.

Next development item is 2.38d, a project setup preview for allowed replay actions and retention limits.

## Replay playback controls · 2 January 2027

Milestone 2.38b · Step through a sample replay, vary playback speed and see event timing relative to the error. Pause playback when the player closes or leaves the active page. Check keyboard and touch controls, changing occurrences and hidden tabs during acceptance.

Next development item is 2.38c, linking coded replay markers to matching evidence in the issue view.

## Replay action navigation · 2 January 2027

Milestone 2.38a · Seek directly to a fault, warning or request in an authorized action history and jump between those steps in the sample player. Every lookup checks consent and review access before selecting one step. Acceptance should include revoked access, repeated markers, absent codes and expired history.

Next development item is 2.38b, improving sample replay playback speed, keyboard control and timing context.

## Crash regression preview · 2 January 2027

Milestone 2.37d · Evaluate shared coverage, release volumes and candidate crashes before comparing unrounded termination rates. The preview sends no alerts. During acceptance check equal thresholds, partial windows, large counts and changing release filters.

Next development item is 2.38a, seeking directly to the fault and related requests in consented action histories.

## Shared termination hours · 2 January 2027

Milestone 2.37c · Compare crash rates over the same reported hours and count missing, unknown and zero-traffic exclusions separately. The first release is the baseline for each following release. During acceptance compare different traffic volumes, disjoint hours and partial coverage.

Next development item is 2.37d, a crash regression preview with adjustable coverage, impact and sample requirements.

## Crash evidence by hour · 2 January 2027

Milestone 2.37b · Show sample termination categories and release coverage with filters for confirmed crashes and gaps. Reuse the offline validation rules in the App health sample. During acceptance check narrow screens, the seven-day gap example, keyboard access and returning to workspace results.

Next development item is 2.37c, comparing termination rates between releases over fully reported hours.

## Application termination reports · 2 January 2027

Milestone 2.37a · Summarize approved hourly termination counts by release and withhold crash rates when reporting is incomplete. The offline reader rejects mixed scopes, repeated hours and inconsistent totals. Verify missing hours, unknown outcomes, zero traffic and sample limits during acceptance.

Next development item is 2.37b, a release crash breakdown with hourly evidence in App health.

## Issue comparison across releases · 2 January 2027

Milestone 2.36h · Compare current local issue status, ownership and merge destinations across authorized releases of one service. Independent reads return compact summaries only. Check distinct deployments, partial evidence, conflicting merge destinations and permission changes during acceptance. Live integration and shared decisions remain deferred.

Next development item is 2.37a, a local crash summary from approved aggregate application termination reports.

## Merged issue navigation · 2 January 2027

Milestone 2.36g · Resolve a historical source to its primary issue and page through the primary group’s merged sources under the existing read grant. Read each page in one journal snapshot. The cursor binds the request to the current primary ID and version. During acceptance check long histories, sparse pages, changed destinations and denied readers.

Next development item is 2.36h, comparing local issue status and ownership across approved releases of the same application service.

## Inbox merge preview · 2 January 2027

Milestone 2.36f · Preview group eligibility, combined hits, destination ownership and retained history before a permanent local merge. Preview and decision share the same projection logic. During acceptance check reversed inputs, stale versions, capped histories, inactive reviewers and groups that already contain children.

Next development item is 2.36g, following a merged source to its current destination and paging through source groups.

## Undo inbox assignment · 2 January 2027

Milestone 2.36e · Restore the latest changed batch for the same reviewer with fresh grants, version checks and an audit entry. Use only the original in-memory receipt on its inbox handle within five minutes. Verify expiry, modified receipt contents, stale groups, inactive prior owners and rollback during acceptance.

Next development item is 2.36f, previewing issue merges and the ownership and evidence retained on each side.

## Batch inbox assignment · 2 January 2027

Milestone 2.36d · Assign or release up to 25 selected open issues in one transaction with version checks and per-group history. The local receiver checks the complete selection before writing and skips unchanged assignments. Review stale groups, mixed states, duplicate keys, role expiry, rollback and retry behavior during acceptance.

Next development item is 2.36e, undoing the last local assignment batch with fresh permissions and versions.

## Local inbox workload · 2 January 2027

Milestone 2.36c · Count ownership, regressions and hits across active inbox groups without exposing histories or double-counting merged groups. Use bounded worker pages and discard partial totals after a journal change or permission loss. Verify empty inboxes, concurrent writes, expired roles and merged children during acceptance.

Next development item is 2.36d, assigning a reviewed selection of local issues atomically with per-group version checks.

## Filtered inbox pages · 2 January 2027

Milestone 2.36b · Filter local issue groups by decision, owner, regression history, operation and fault using bounded reads. The existing issues method retains its original result shape. During acceptance check sparse matches, empty continuation pages, revoked grants, mixed states and operator switches.

Next development item is 2.36c, summarizing active issue workloads and ownership without returning individual issue histories.

## Shared issue identifiers · 2 January 2027

Milestone 2.36a · Accept Go fault groups in the local receiver and reuse the event contract for all issue identifiers. Browser session impact remains browser-only. No schema or ID format changes. During acceptance include all four runtimes, numeric boundaries, missing frames and retried records.

Next development item is 2.36b, bounded inbox filtering by state, ownership and regression history.

## Trace quality review · 2 January 2027

Milestone 2.35e · Filter current traces by timing and link quality and inspect a contributing observation from Service timing. Page through five traces at a time. Acceptance should compare counts with the offline report and check release changes, keyboard navigation and return focus.

Next development item is 2.36a, aligning the local issue inbox with the Go adapter’s supported fault groups.

## Offline trace quality · 2 January 2027

Milestone 2.35d · Summarize timing coverage, unresolved links, mixed runtimes and error correlation without exporting individual observations. Use the same scoped diagnostic window for both reports. Reconcile empty or zero-duration traces, overlapping warning categories and excluded timing during acceptance.

Next development item is 2.35e, filtering sample traces by quality and opening affected observations from Service timing.

## Direct child timing · 2 January 2027

Milestone 2.35c · Rank parent spans by the largest interval without a recorded child and show coverage without double-counting concurrent work. Trace panels show the five longest intervals for the selected release. The full report includes each parent with recorded children. Check out-of-range, zero-duration, nested and parallel work during acceptance.

Next development item is 2.35d, an offline trace quality summary without individual identifiers or timestamps.

## Trace coverage and parent timing · 2 January 2027

Milestone 2.35b · Explain missing parents, overlapping spans and unobserved time in local diagnostics and both timing views. The CLI measures all spans in a trace. The issue and observation panels use the visible release. Reconcile nested work, gaps, missing links and mixed releases during acceptance.

Next development item is 2.35c, attributing observed time to direct child spans and finding the largest remaining intervals.

## Explicit trace handoff · 2 January 2027

Milestone 2.35a · Link timed browser and Node operations with an approved, scoped parent reference. The local API preserves the existing event format and leaves transport under application control. During acceptance check mismatched projects, sampling, missing context, repeated completion and revocation. No automatic request interception or network connection.

Next development item is 2.35b, showing incomplete parent links and timing gaps on trace timelines.

## Return to workspace results · 2 January 2027

Milestone 2.34g · Return from an App health tool to the search terms, page and selected shortcut in one step. Keep the return point in memory only. Check keyboard focus, unavailable tools, page changes, new saved searches and disconnects during acceptance.

Next development item is 2.35a, carrying an explicit trace and parent span between approved browser and Node operations.

## Workspace search shortcuts · 2 January 2027

Milestone 2.34f · Open saved workspace searches directly from the header with current sample match counts. Results and shortcuts share the same filter logic. Check narrow layouts, keyboard navigation, empty or disconnected states and focus return during acceptance.

Next development item is 2.34g, returning from an App health shortcut to the originating workspace search.

## Saved workspace searches · 2 January 2027

Milestone 2.34e · Save and reopen search terms, result type and incident filters in the current sample tab. Review duplicate criteria, session storage denial, keyboard removal, empty results and assignment changes during module acceptance. The current result page and incident decisions remain independent.

Next development item is 2.34f, opening a saved search from the workspace header with current match counts.

## Overview ownership filters and assignment undo · 2 January 2027

Milestone 2.34d · The sample incident overview supports saved owner filters and shares one assignment undo with workspace search. Filter criteria survive a reload in the tab when storage is available. Sample owners and undo reset on reload. During acceptance, check combined filters, older saved views, last-row removal, keyboard focus after undo and narrow layouts.

Next development item is 2.34e, saving and reopening workspace searches with their result type and incident filters in the current tab.

## Workspace incident filters · 2 January 2027

Milestone 2.34c · Assign sample incidents to yourself and narrow workspace results by decision, ownership and severity with updated counts. Assignment is shared across sample incident views, resets on reload and leaves decision state untouched. During acceptance, verify ownership and decision combinations, inline review, result removal, focus recovery and mobile hit targets.

Next development item is 2.34d, including assignment in the incident overview filters, saved views and undo workflow.

## App health search shortcuts · 2 January 2027

Milestone 2.34b · Jump from workspace search to the issue queue, uptime, jobs, services, operations, release comparison or reporting. The destination opens with current filters. An unavailable tool leaves the selected deployment intact and explains the gap. During acceptance, verify first load and repeat visits, scope retention, staging, narrow layouts and focus after navigation.

Next development item is 2.34c, finding incidents by current decision, assignment and severity while retaining inline review.

## Workspace search navigation · 2 January 2027

Milestone 2.34a · Search all sample incidents and assets, switch result types and navigate across pages without losing inline decisions. Returning from a result restores the query, group, page and focused title. The list shortcut now targets App health issue search. During acceptance, verify keyboard paging, mobile layout, inline decisions, the final asset, empty matches and panel return.

Next development item is 2.34b, opening App health tools directly from workspace search with the active deployment scope.

## Schedule impact comparison · 2 January 2027

Milestone 2.33c · Compare current and proposed check deadlines, outage counts and route decisions, with independent undo for each sample schedule. Unchanged or invalid drafts cannot be applied. The preview uses the same scoped check-ins and sample clock. During acceptance, verify changed grace and timeout, maintenance, equal routes, independent undo and keyboard return.

Next development item is 2.34a, making workspace search keyboard navigable and removing the seven-result cutoff.

## Outage evidence and recovery history · 2 January 2027

Milestone 2.33b · Browse all outages for a schedule and inspect missed deadlines, observed failures, recovery and routing decisions. Only unique observations with same-release timing provide a trace link. Long gaps retain a bounded count and range. During acceptance, verify grace boundaries, long gaps, recovery after failure, repeated timestamps and maintenance suppression.

Next development item is 2.33c, comparing a proposed schedule with current outages and route decisions before applying it.

## Check history and failure filters · 2 January 2027

Milestone 2.33a · Browse all recorded check-ins, filter failed or timed-out observations and open linked traces from the same release. Recorded failures take priority over duration. The summary percentage still reflects reported outcomes. During acceptance, check multi-page history, timeout equality, scope changes, missing traces and keyboard controls.

Next development item is 2.33b, linking each scheduled outage to its checks, recovery and missed deadlines.

## Issue evidence shortcuts · 2 January 2027

Milestone 2.32f · Inspect the top frame and jump directly to available evidence for the selected issue occurrence. Logs and timing stay within the selected trace and release. A profile shortcut requires a matched request or a single trace profile. During acceptance, check missing frames, multiple profiles, trace reuse across releases, keyboard focus and mobile scrolling.

Next development item is 2.33a, opening failed uptime and scheduled job observations beyond the latest five checks.

## Issue queue keyboard navigation · 2 January 2027

Milestone 2.32e · Move between visible issue titles and return from evidence without changing the current filters or checked rows. Arrow keys only move focus. Activation opens the evidence. A linked exception falls back to the current matches. During acceptance, check keyboard and touch return, empty results, dialog dismissal and saved filters.

Next development item is 2.32f, adding direct access to stack, replay and CPU evidence from issue review.

## Issue decision confirmation · 2 January 2027

Milestone 2.32d · Review the full issue scope and record a required reason in a resolution or reopening dialog. Cancelling preserves the current issue. Confirmation keeps ownership and directs focus to the next matching evidence or queue. During acceptance, exercise cancellation, reason reset, regression filters, review history and focus when the final matching issue moves.

Next development item is 2.32e, adding keyboard navigation and a return path from issue evidence to the filtered queue.

## Multi issue assignment · 2 January 2027

Milestone 2.32c · Select visible issue groups, review eligible counts and reverse exactly the assignments changed in the last batch. Changes of scope, filters or visible groups clear selection. Linked exceptions stay outside the batch. During acceptance, verify mixed ownership, select all, filter changes, focus after rows disappear and per-group history on undo.

Next development item is 2.32d, confirming issue resolution and reopening with coded reasons and focus restoration.

## Saved issue queues · 2 January 2027

Milestone 2.32b · Search and sort issues, narrow by ownership or regression and restore up to eight in-memory queues per environment. Linked issues outside the filters remain accessible without changing search terms. Restoring a queue uses the current time period. During acceptance, verify counts, saved queue removal, filtered assignment, empty states, linked exceptions and environment separation.

Next development item is 2.32c, supporting scoped multi-issue assignment and a single undo for the changed rows.

## Inline issue assignment · 2 January 2027

Milestone 2.32a · Assign or release a sample issue from its row without switching evidence and restore the last assignment with Undo. Assignment and reversal both appear in history. Neither clears a regression marker. During acceptance, verify focus return, cross-release scope, undo invalidation, narrow rows and regression history.

Next development item is 2.32b, filtering and saving issue queues by ownership, regression and search terms.

## Linked issue occurrences · 2 January 2027

Milestone 2.31c · Open an exact fault occurrence from the selected trace, preserving the dashboard scope and selecting the correct issue status. Multiple matches are ordered by time distance. The jump leaves decisions unchanged. During acceptance, check open and resolved matches, multiple faults, missing links, focus transfer and scope changes.

Next development item is 2.32a, adding inline issue assignment with reversible changes and a clear activity record.

## Coded log and service traces · 2 January 2027

Milestone 2.31b · Find coded log series, open their observations and inspect path timing with same-release log context. Service paths reuse the diagnostic grouping key. Search terms stay in the current view. During acceptance, verify multiple terms, reset, release boundaries, missing timing and the selected service path.

Next development item is 2.31c, jumping from trace evidence to the exact related issue occurrence in the active period.

## Trace timing from operations · 2 January 2027

Milestone 2.31a · Inspect slow calls and uniquely linked job timing in place, with a matching CPU profile when available. The dialog keeps the selected release and period and conceals trace identifiers. During acceptance, verify missing spans, ambiguous jobs, release boundaries, long traces, keyboard return and narrow layouts.

Next development item is 2.31b, connecting coded log search and service paths to the same trace inspector.

## Runtime budget rehearsal · 2 January 2027

Milestone 2.30b · Explore fictional runtime costs and delivery loss across three sink modes with editable limits and queue recovery. The example uses independent aggregate inputs. Host measurements remain pending. During acceptance, verify inclusive limits, missing receipts, queue drain, reset and narrow screen layout.

Next development item is 2.31a, opening scoped trace timing from slow database calls and latest job runs.

## Runtime overhead budgets · 2 January 2027

Milestone 2.30a · Compare elapsed time, CPU, peak memory and settled delivery loss by workload and sink mode in an offline report. Absent measurements and pending deliveries remain explicit. No host benchmark has been performed. During acceptance, compare equal-count runs and verify minimums, missing modes, pending receipts and inclusive limits.

Next development item is 2.30b, showing an editable runtime budget rehearsal beside the Node adapter counters.

## Receiver capacity preview · 2 January 2027

Milestone 2.29e · Compare sample retained records and payload bytes with proposed limits directly in Reporting. The summary prioritizes the tighter current limit. The preview applies no settings. Missing and stale evidence stays unavailable. During acceptance, verify full and near limits, invalid input, reset, missing snapshots and release changes.

Next development item is 2.30a, evaluating runtime overhead budgets from paired host measurement summaries.

## Receiver capacity limits · 2 January 2027

Milestone 2.29d · Apply optional record and payload limits during receiver admission and report retained capacity through a separate grant. Existing receipts remain readable after a limit reduction. Identical retries do not consume capacity. Hosts must reapply limits on open. During acceptance, exercise full journals, retry acknowledgement, smaller limits, permission changes, expiry and transaction cost on Linux.

Next development item is 2.29e, previewing receiver capacity and proposed limits in the reporting panel.

## Sample membership editor · 2 January 2027

Milestone 2.29c · Change sample roles, expiry and membership in the selected deployment’s setup dialog and review recent decisions in place. A separate fictional roster resets on close. Policy drafts and actual operator permissions remain independent. During acceptance, review role changes, removal, revision history, keyboard focus, narrow layouts and reset on close.

Next development item is 2.29d, limiting retained receiver records and payload bytes per deployment with explicit capacity reporting.

## Local project membership · 2 January 2027

Milestone 2.29b · Manage deployment members in memory with revision checks, directory eligibility and a bounded history of accepted changes. The current steward cannot edit their own entry. The inbox can use the same live roster. Changes are lost on restart. During acceptance, exercise stale revisions, denied grants, role expiry, removal, history rollover and subsequent inbox reads.

Next development item is 2.29c, reviewing and changing sample membership directly from deployment setup.

## Application issue permissions · 2 January 2027

Milestone 2.29a · Offer a local inbox callback for deployment-specific issue access, role expiry and eligible assignees. The authenticated host supplies current membership. Raw reads, expiry and receipt keep separate grants. During acceptance, verify role boundaries, expiry, target removal, differing deployment policies and in-flight work.

Next development item is 2.29b, managing local membership changes with revision checks and bounded audit history.

## Offline service alert report · 2 January 2027

Milestone 2.28c · Apply the same service thresholds and delivery rehearsal to one approved path of offline half-hour aggregates. The local reader rejects mixed scopes and reports missing evidence separately for each sample minimum. During acceptance, review boundary alignment, partial outcomes, duplicate rows, empty batches and matching UI scenarios.

Next development item is 2.29a, binding local issue permissions to current application project membership and deployment scope.

## Service delivery rehearsal · 2 January 2027

Milestone 2.28b · Simulate delivery attempts, retry outcomes and duplicate suppression in each path’s alert history. A failed opening withholds its recovery. A labelled example cycle is available even on a quiet path. During acceptance, compare the three routes, replay duplicate events and switch scopes during the preview.

Next development item is 2.28c, producing an offline service alert report from approved aggregate windows.

## Service alert history · 2 January 2027

Milestone 2.28a · Review sustained latency and failure alerts on each path with independent sample minimums and recovery history. Changes are local to the current period and rule. A gap cannot close an open alert. During acceptance, check exact boundaries, partial first windows, missing outcomes, independent recovery and filter changes.

Next development item is 2.28b, rehearsing notification delivery with deduplication, failures and recovery handling.

## Deployment reporting coverage · 2 January 2027

Milestone 2.27c · Keep missing deployments visible in Reporting and the offline roster report. Reject unexpected deployments and conflicting check intervals. A missing snapshot contributes to unknown coverage. The independent sample roster includes one such service. During acceptance, verify empty, stale, duplicate and mismatched snapshots, release filters and roster ordering.

Next development item is 2.28a, tracking service threshold breaches and recoveries across consecutive windows.

## Deployment setup shortcuts · 2 January 2027

Milestone 2.27b · Open a local policy draft directly from the selected deployment without granting consent or enabling capture. The toolbar carries the project and active filters. Closing either form discards its draft. During acceptance, check environment and runtime changes, approval reset, focus return and mobile layout.

Next development item is 2.27c, reviewing local reporting snapshots against an independent deployment roster.

## Application reporting status · 2 January 2027

Milestone 2.27a · Show per-deployment receipt freshness, pending setup, delay, explicit disconnection and unknown coverage. The status example uses a fixed receiver clock and ignores historical chart filters. During acceptance, cover stale evidence, duplicate services, first-report deadlines, clock boundaries and release filtering.

Next development item is 2.27b, opening project setup from a reporting row with its deployment fields prefilled.

## Shared session hours · 2 January 2027

Milestone 2.26b · Compare affected-session rates over hours with traffic on both releases and provide an aggregate-only report command. Small shared cohorts and small nonempty remainders suppress the comparison. During acceptance, cover partial windows, zero traffic, denominator changes, privacy thresholds, invalid fields and mixed scopes.

Next development item is 2.27a, distinguishing current, delayed, disconnected and never-configured application telemetry.

## Affected sessions by issue · 2 January 2027

Milestone 2.26a · Show aggregate session impact in the issue list and detail, with explicit gaps and minimum cohort handling. Only the checkout example uses synthetic counts. Session and visitor identifiers are excluded. During acceptance, verify release scoping, absent hours, disjoint counts, suppression, duplicate buckets and mobile navigation.

Next development item is 2.26b, comparing issue impact over shared active hours and reporting it offline.

## Sampling coverage by release · 2 January 2027

Milestone 2.25e · Review the share of published samples, omitted observations and simulated helper time beside continuous self time. The product search example uses final counter snapshots. Inconsistent counters leave coverage unavailable. During acceptance, cover duplicate windows, unknown counts, mismatch with published profiles, narrow layouts and switching operations.

Next development item is 2.26a, estimating issue impact from approved aggregate affected-session counts without visitor identifiers.

## Continuous profile windows · 2 January 2027

Milestone 2.25d · Limit continuous stack aggregation and distinguish skipped, discarded, published and rejected samples. Collection remains opt-in and requires a host sampler. Local helper time excludes runtime collection and delivery. During acceptance, cover permission loss, clock rollback, timer delay, repeated submission, sink refusal, sampling bias and end-to-end overhead.

Next development item is 2.25e, showing continuous profile coverage and sampling losses beside the comparison.

## Offline profile comparison · 2 January 2027

Milestone 2.25c · Compare two release codebooks in a local profile-only batch and emit aggregate self time, sample coverage and differences. The command excludes trace identifiers, raw frames and source locations. During acceptance, cover mixed scopes, compact input limits, repeated keys, recursive frames, missing releases and ambiguous aliases.

Next development item is 2.25d, bounding opted-in continuous profile windows and reporting omitted samples.

## Contributing profile traces · 2 January 2027

Milestone 2.25b · Open the contributing trace, flame graph and selected call path from a release value. Function totals include repeated paths. Missing spans leave trace timing unavailable. During acceptance, check focus return, recursive paths, keyboard selection, missing spans and changes of environment.

Next development item is 2.25c, providing a bounded offline comparison that omits raw stacks and trace identifiers.

## CPU self time by release · 2 January 2027

Milestone 2.25a · Compare sampled function self time by operation, runtime and mode across two releases. Unmapped weight and sampling intervals remain visible. The sample uses the full selected period. During acceptance, cover recursion, stable aliases with changed IDs, ambiguous labels, unequal counts, missing profiles and changing reporting windows.

Next development item is 2.25b, opening a contributing trace and frame directly from the comparison.

## Page performance budgets · 2 January 2027

Milestone 2.24d adds per-page budget controls and a release comparison to App health. During module acceptance cover exact limits, insufficient samples, missing baseline values and switching pages. Sample settings stay local and never affect releases.

Next development item is 2.25a, comparing profile self time across releases for the same operation.

## Offline Web Vitals report · 2 January 2027

Milestone 2.24c adds the local report command with a single grouped pass through approved readings. During acceptance cover unapproved metrics, mixed releases, duplicate keys, empty batches and the minimum sample boundary. No raw readings appear in output.

Next development item is 2.24d, comparing approved Web Vitals across releases against page budgets.

## Web Vitals policy setup · 2 January 2027

Milestone 2.24b adds a Web Vitals form in Project setup. The browser adapter and setup form share selection validation. During acceptance check duplicate page codes, missing fields, keyboard access, switching forms and editing after approval. Generating a policy leaves capture off.

Next development item is 2.24c, a bounded offline report for approved final Web Vitals.

## Consented browser readings · 2 January 2027

Milestone 2.24a adds an explicit browser helper and shared validation for local Web Vitals. Existing adapter grants do not enable it. During acceptance cover denied consent, revocation, expiry, repeat metrics and wrong page codes. No observers, transport or dashboard connection are enabled.

Next development item is 2.24b, a separate Web Vitals policy builder in Project setup.

## Crash-free regression preview · 2 January 2027

Milestone 2.23b adds a local release review rule with explicit reasons for holding a comparison. No notifications or automated release decisions. During acceptance cover equal thresholds, unequal traffic, unknown outcomes, missing markers and overlapping windows.

Next development item is 2.24a, an opt-in bridge for final browser performance readings.

## Browser release adoption · 2 January 2027

Milestone 2.23a adds a local adoption helper and a sample session-share panel with an independent time selector. During acceptance verify totals per interval, unknown versions, missing buckets, zero traffic and prior-window coverage. Live collection remains deferred.

Next development item is 2.23b, previewing crash-free regression rules with evidence thresholds.

## Frame coverage by release · 2 January 2027

Milestone 2.22b adds a coverage breakdown to the offline diagnostics report and the sample release comparison. During acceptance reconcile repeated frames, embedded cause references, empty stacks and resolved issue navigation. No new event fields or capture permissions are required.

Next development item is 2.23a, release adoption from approved aggregate counts over a shared observation window.

## Private release frame mapping · 2 January 2027

Milestone 2.22a adds exact per-release frame lookups to the local report and App health sample. No source or paths are imported. During acceptance compare two releases with the same emitted position, an unknown position, a linked cause and a duplicate mapping. Artifact approval and shared storage remain open.

Next development item is 2.22b, summarizing mapping gaps by release and runtime.

## Privilege recovery checks · 2 January 2027

Milestone 3.04d checks individual rows during backup, offline verification and restore. The restore transaction also checks the current version and adjacent retained decisions before expiry processing. Deploy matching archive and access builds. Rehearse cancelled schedules, outstanding flags, missing history and conflicting revisions during isolated recovery acceptance.

Next development item is 2.22a, private release frame mapping for application errors.

## Retained privilege history · 2 January 2027

Milestone 3.04c adds version-based navigation through retained changes in the sample and owner views. Deploy access before web. Existing clients can still read the latest 20 changes. During acceptance cover concurrent decisions, expiry between pages, switching identities and the first and last pages.

Next development item is 3.04d, checking privilege schedules against retained decisions during recovery.

## Privilege review reminders · 2 January 2027

Milestone 3.04b adds owner-only counts and a direct route to flagged schedules when nothing is due. Deploy the matching access and web builds after migrations 044–046 and their grants. Check overlapping counts, hidden tabs, expiry and empty scopes during module acceptance. No external reminders are sent.

Next development item is 3.04c, paging through retained privilege decisions.

## Enterprise acceptance plan · 1 January 2027

Milestone 5.07a adds an [enterprise acceptance plan](recovery.md#enterprise-acceptance-plan) with evidence requirements, release hold criteria and support handover. No exercise or production deployment was performed. The next scheduled work is deferred module acceptance, starting with the owner scope prerequisites for 1.32d.

Acceptance remains deferred under Phase 5 module review. Record each result independently. Revisit plans and scope after representative workloads, recovery, privacy and device evidence are available. Verified totals are unchanged.

## Mobile emergency access preview · 1 January 2027

Milestone 5.06a adds the [mobile emergency preview](integrations.md#mobile-emergency-access-preview) in sample Access reviews. The 60-second example has no server authority or live owner connection. Real enrollment, audit and immediate server revocation are open.

Acceptance remains deferred under Phase 5 module review. Check scenario switching, hidden tabs, clock changes, keyboard and touch interactions. Require independent access design and lost-device drills before live use. Verified totals are unchanged.

## Staged offline upgrade review · 1 January 2027

Milestone 5.05a adds [staged upgrade review](integrations.md#staged-offline-upgrade-review) for operator-supplied site plans. The reviewer cannot install software or authorize rollout. Keep site evidence and trust approvals independent.

Acceptance remains deferred under Phase 5 module review. Exercise signature rejection, missing sites, interrupted upgrades, mixed schemas, rollback, key rotation and return to service on isolated systems. Verified totals are unchanged.

## Deployment cost comparison · 1 January 2027

Milestone 5.04a adds [deployment cost comparison](recovery.md#deployment-cost-comparison) to the capacity command. It separates submitted totals from comparable differences. No infrastructure choice or cost saving has been established.

Acceptance remains deferred under Phase 5 module review. Confirm price allocations, missing costs, schedule mismatches and measurement coverage with independently reviewed workloads. Verified totals are unchanged.

## Failover recovery objectives · 1 January 2027

Milestone 5.03a adds [failover recovery objectives](recovery.md#failover-recovery-objectives) to the offline command. WQR2 compares target durations with verified reopening and each stream’s contiguous acknowledged prefix. WQR1 remains supported. Failover and return-to-primary exercises remain open.

Acceptance remains deferred under Phase 5 module review. Confirm time uncertainty, refused records, empty prefixes, sequence gaps, delayed and duplicate delivery, standby isolation and return to primary. Verified totals are unchanged.

## Disconnected delivery reconciliation · 1 January 2027

Milestone 5.02a adds [disconnected delivery reconciliation](recovery.md#disconnected-delivery-reconciliation) after interruption. The tool requires independent manifests. It cannot start replay. Active synchronization, a sustained baseline and deployment decisions remain open.

Acceptance remains deferred under Phase 5 module review. Reconcile missing manifests, duplicate and out-of-order arrivals, re-enrollment, quarantine, refusals and restored queues in isolation. Verified totals are unchanged.

## Scoped audit checkpoints · 1 January 2027

Milestone 4.04b adds [scoped audit checkpoints](recovery.md#scoped-audit-checkpoints) for retained rows. Observations require independent custody and cannot detect changes before the first observation or reverted between reads.

Acceptance remains deferred under Phase 4 module review. Check retention, late commits, scope mismatch, operator and source changes, empty windows and mandatory audit rollback in isolation. Verified totals are unchanged.

## Single-node capacity review · 1 January 2027

Milestone 5.01a adds [single-node capacity review](recovery.md#single-node-capacity-review) for private aggregate observations. No sustained benchmark has run. Keep 5.01b and 5.02 pending representative measurements and a documented need for distribution. While testing is deferred, address the remaining audit checkpoint gap in 4.04b.

Acceptance remains deferred under Phase 5 module review. Establish targets and validate the workload, duration, loss accounting, resource use, cost and resilience needs before evaluating distribution. Verified totals are unchanged.

## Windows agent packaging · 1 January 2027

Milestone 4.10a adds a [Windows lab package](integrations.md#windows-agent-packaging) for one authenticated heartbeat. The build excludes credentials, installation, local inventory and durable queues. Linux retains its existing queue path.

Acceptance remains deferred under Phase 4 module review. Review credential permissions, signing, platform coverage, delivery and recovery independently before release. Verified totals are unchanged.

## Interaction timing and diagnostic links · 1 January 2027

Milestone 4.09a adds [interaction timing](application-health.md#interaction-timing-and-diagnostic-links) to sample checkout issues. One action opens the linked CPU profile or example replay. Missing and ambiguous matches remain explicit.

Acceptance remains deferred under Phase 4 module review. Measure task completion and errors on representative devices and check permission loss, ambiguous requests and keyboard focus. Native mobile collection remains open. Verified totals are unchanged.

## Restricted action replay · 1 January 2027

Milestone 4.08a adds [restricted action replay](application-health.md#restricted-action-replay) for local numeric observations. External prototypes must supply an explicit policy and move from bulk reads to single frames. The example records no visitors.

Acceptance remains deferred under Phase 4 module review. Check consent withdrawal, per-frame denial, timer suspension, retention, clearing, alias misuse and removal of displayed copies. Verified totals are unchanged.

## Bounded request profiling · 1 January 2027

Milestone 4.07a adds [bounded request profiling](application-health.md#bounded-request-profiling) with a five-second local budget and a single matching HTTP span requirement. Sampling, request selection and concurrency controls remain host responsibilities.

Acceptance remains deferred under Phase 4 module review. Measure overhead and sample loss, verify ambiguity, recursive stacks, time boundaries and keyboard navigation. Verified totals are unchanged.

## Recovery verification criteria · 1 January 2027

Milestone 4.06a adds [recovery criteria](incidents.md#recovery-verification-criteria) to playbook v2. Incomplete or unexpected observations cannot confirm a successful outcome. Actual recovery remains unverified.

Acceptance remains deferred under Phase 4 module review. Run isolated scenarios with separate reviewers, failed reads, interrupted checks and independent restoration evidence. Verified totals are unchanged.

## Versioned response playbooks · 1 January 2027

Milestone 4.05a adds [versioned playbooks](incidents.md#versioned-response-playbooks) inside Response preview. The owner path rechecks evidence before prerequisite choices and approvals. Execution remains disabled.

Acceptance remains deferred under Phase 4 module review. Check changed revisions, conflict handling, reviewer separation, timeout and stale data before accepting the rehearsal. Actual independent authorization remains open. Verified totals are unchanged.

## Evidence preservation and custody · 1 January 2027

Milestone 4.04a adds [evidence preservation](incidents.md#evidence-preservation-and-custody) to the offline archive command. Each preserved export covers one source and window. Verification checks the encrypted package against the independent receipt. Continuous tamper evidence for the live audit ledger remains open.

Acceptance remains deferred under Phase 4 module review. Check row bounds, scope and receipt mismatch, audit rollback, interruption, zero counts, retention holds and recovery with isolated data. Verified totals are unchanged.

## Endpoint evidence review · 1 January 2027

Milestone 4.03a adds [endpoint evidence review](incidents.md#endpoint-evidence-review). The owner can review approved metadata for expected items in the current source. Unobserved items and stale reports remain visible. No host inspection runs.

Acceptance remains deferred under Phase 4 module review. Check scope and role boundaries, unauthorized items, missing revisions, stale collectors, recovery evidence and source switching. Verified totals are unchanged.

## Behavior and reviewed context · 1 January 2027

Milestone 4.02a adds [behavior and reviewed context](incidents.md#behavior-and-reviewed-context). Reviewers see coverage and separate reference values. Incomplete counts and expired context cannot establish an explanation or automatically change a case.

Acceptance remains deferred under Phase 4 module review. Check baseline calculations, missing and zero counts, provenance scope, expiry, conflicting evidence and measured precision. Live intelligence integration remains pending. Verified totals are unchanged.

## Cross-source incident timeline · 1 January 2027

Milestone 4.01a adds the [cross-source incident timeline](incidents.md#cross-source-incident-timeline) in the existing incident detail. Each reference explains its association. Clock warnings and gaps remain visible. No live source is connected.

Acceptance remains deferred under Phase 4 module review. Check source boundaries, duplicate references, missing domains, time order, conflicting reports, mobile navigation and recovery before integration. Verified totals are unchanged.

## Go application adapter · 1 January 2027

Milestone 3.13b adds a [Go application adapter](application-health.md#go-application-adapter) and policy setup for the repository’s backend language. The host controls queue draining and retention. No automatic capture, persistence or transport is enabled.

Acceptance remains deferred under Phase 3 module review. Check malformed policies, cross-runtime decoding, contention, revocation, time and memory budgets. Evaluate other languages against concrete workloads. Verified totals are unchanged.

## Release health comparison · 1 January 2027

Milestone 3.13a adds [release health comparison](application-health.md#release-health-comparison) to App health. Only complete, non-overlapping windows with known session outcomes produce a percentage-point change. Counts remain synthetic.

Acceptance remains deferred under Phase 3 module review. Check duplicate and missing buckets, redeployments, zero volume, overlapping windows and the narrow-screen view. Verified totals are unchanged.

## Permission change previews · 1 January 2027

Milestone 3.12a adds [permission change previews](integrations.md#permission-change-previews) to role reconciliation. The checklist identifies unresolved protection, ownership, continuity and recovery evidence. A completed checklist has no operational authority.

Acceptance remains deferred under Phase 3 module review. Check partial records, inherited grants, competing decisions, expiry, cancellation and focus return. Operational approval and recovery exercises remain separate. Verified totals are unchanged.

## Backup and restore evidence · 1 January 2027

Milestone 3.11a adds [backup and restore evidence](integrations.md#backup-and-restore-evidence) using de-identified worksheet metadata. Incomplete sources and uncertain clocks stay visible. A summary cannot demonstrate recovery.

Acceptance remains deferred under Phase 3 module review. Verify external backup health and perform the [isolated drill](recovery.md#record-a-recovery-drill) against agreed objectives once testing resumes. Verified totals are unchanged.

## Cloud assessment guidance · 1 January 2027

Milestone 3.10a adds [cloud assessment guidance](integrations.md#cloud-assessment-guidance) to expected checks and supports WCL2 review metadata. Existing reports remain readable. Planned work and reported exceptions never replace evidence.

Acceptance remains deferred under Phase 3 module review. Check incomplete reviews, owner separation, expiry boundaries, late fixes and contradictory or stale evidence. Verified totals are unchanged.

## Cloud account evidence · 1 January 2027

Milestone 3.09a adds [cloud account evidence](integrations.md#cloud-account-evidence) to Access reviews. The owner supplies approved resource aliases separately. Missing, stale, unsupported and changed observations remain visible alongside reported exceptions.

Acceptance remains deferred under Phase 3 module review. Check account and resource rejection, time boundaries, coverage gaps and removal. Live connection and grant verification remain pending. Verified totals are unchanged.

## Sensitive data and export review · 1 January 2027

Milestone 3.08a adds [sensitive data and export review](integrations.md#sensitive-data-and-export-review) under Database evidence. Source alerts remain visible for blocked attempts. Unknown protections and missing owner mappings are explicit. No data content or enforcement is involved.

Acceptance remains deferred under Phase 3 module review. Check attribution gaps, contradictory blocked exports, partial coverage, expiry boundaries, holds and source removal. Verified totals are unchanged.

## Selected table change streams · 1 January 2027

Milestone 3.07a adds [selected table change review](integrations.md#selected-table-change-streams) to Database evidence. Identical overlaps collapse. Conflicts reject the batch set. Only contiguous retained records qualify for a proposed checkpoint. No source position changes automatically.

Acceptance remains deferred under Phase 3 module review. Check gap recovery, sequence reset, replay, contradictory overlaps, time boundaries, partial files and removal. Verified totals are unchanged.

## Database audit evidence · 1 January 2027

Milestone 3.06a adds [database audit review](integrations.md#database-audit-evidence). The dashboard uses sample data. The owner can examine approved normalized reports locally. User activity and confirmed data changes have separate filters.

Acceptance remains deferred under Phase 3 module review. Check contradictory outcomes, unknown application attribution, incomplete intervals and removal. Direct database connections remain disabled. Verified totals are unchanged.

## Team roles and management devices · 1 January 2027

Milestone 3.05a adds [team access and device review](integrations.md#team-roles-and-management-devices) to the existing operator directory. Owners can review effective assignment access and recent activity. Enrollment and passkey controls remain in place.

Acceptance remains deferred under Phase 3 module review. Check operator isolation, registration, stale forms, activity limits, revocation, re-enrollment and recovery. Verified totals are unchanged.

## Scheduled privilege reviews · 1 January 2027

Milestone 3.04a adds [scheduled privilege reviews](integrations.md#scheduled-privilege-reviews). The owner can schedule scoped aliases, cancel, restart and follow up on flags. History participates in retention and backup. Exports stay local.

Acceptance remains deferred under Phase 3 module review. Check duplicate schedules, session and scope rejection, date transitions, conflicts, holds and a matching-build restore before deployment. Verified totals are unchanged.

## Role reconciliation · 1 January 2027

Milestone 3.03a adds [role reconciliation](integrations.md#role-reconciliation). Reviewers can filter by directory alias, target or missing evidence. Inputs remain in the tab and never change grants.

Acceptance remains deferred under Phase 3 module review. Check scope and mapping rejection, partial reports, duplicate assignments, owner gaps and clearing. Verified totals are unchanged.

## Account history and service ownership · 1 January 2027

Milestone 3.02a adds [Account history](integrations.md#account-history-and-service-ownership) to Access reviews. Review service owners, links and local group memberships together. Group membership never establishes effective admin rights.

Acceptance remains deferred under Phase 3 module review. Check partial observations, alias continuity, source and timestamp rejection, reset and transfer indicators. Verified totals are unchanged.

## Read-only identity sources · 1 January 2027

Milestone 3.01a adds [Directory and local accounts](integrations.md#read-only-identity-sources) to Access reviews. The owner selects approved de-identified exports in the browser. The sample uses built-in aliases. No external directory, live account or automated source is connected. Phase 2 release approval and benchmarks remain outstanding.

The initial web build failed on the form event type. The corrected comparison uses the native event target so changing a source clears consent without resetting the approval checkbox itself. The local TypeScript check passed after the correction.

Acceptance remains deferred under Phase 3 module review. Cover wrong source and location, invalid links, partial coverage, file size, cancellation, browser memory and clearing selections. Verified totals are unchanged.

## Adapter health and measurement readiness · 1 January 2027

Milestone 2.21a adds [adapter health](application-health.md#adapter-health-and-measurement-readiness). The sender separates queue refusal, failed storage and uncertain writes. The web view uses synthetic numbers only. Actual measurements remain outstanding under 2.21b. Isolated identity work can proceed without enabling additional sources or advancing the release decision.

Acceptance remains deferred under Phase 2 module review. Measure overhead, unsafe field rejection, delivery losses, independent receipts and operator navigation. Keep run records private. Verified totals are unchanged.

## Quarantine review and exception previews · 1 January 2027

Milestone 2.20b adds [quarantine review](application-health.md#quarantine-review-and-exception-previews) for held sample metadata. Discarding a draft, changing evidence or reaching expiry invalidates the preview. No gateway state changes or external approvals occur.

Acceptance remains deferred under Phase 2 module review. Check delivered and rejected exclusions, changed revisions, denial with an unresolved report, expiry and cancellation. Verified totals are unchanged.

## Mail authentication and reports · 1 January 2027

Milestone 2.20a adds [Mail review](application-health.md#mail-authentication-and-reports) in the App health toolbar. Gateway results and coded user reports remain independent. Identical duplicates count once. Reports stay in memory and no mailbox is connected.

Acceptance remains deferred under Phase 2 module review. Check mismatched sources, time limits, duplicate references, unknown results, report withdrawal and keyboard use. Verified totals are unchanged.

## Traffic and availability review · 1 January 2027

Milestone 2.19a adds [traffic and availability review](application-health.md#traffic-and-availability-review). The comparison excludes incomplete and planned hours from its baseline. A planned peak keeps its failed checks visible. The sample neither sends notices nor applies policy.

Acceptance remains deferred under Phase 2 module review. Cover missing history, zero baselines, planned periods, timing boundaries, repeated check-ins and changing timeouts. Verified totals are unchanged.

## Monitor-only network summaries · 1 January 2027

Milestone 2.18a adds [Network reports](application-health.md#monitor-only-network-summaries) for approved aggregate counts. Missing, partial and stale coverage stay distinct from reported zero. The service view spans releases. No live connections, traffic changes or notice delivery are enabled.

Acceptance remains deferred under Phase 2 module review. Check scope and source rejection, interval alignment, limits, mixed coverage, reported zeros and keyboard navigation. Verified totals are unchanged.

## Approved report coverage · 1 January 2027

Milestone 2.17a adds [report coverage](application-health.md#approved-report-coverage) for an approved register of websites, APIs and containers. Compare expected and supplied counts and distinguish expired, partial and missing reports. Coverage carries no pass or fail verdict. No external collection is enabled.

Acceptance remains deferred under Phase 2 module review. Check scope isolation, unknown resources, expiry boundaries, zero versus missing, duplicate reports and filter changes. Verified totals are unchanged.

## Remediation evidence and owner status · 1 January 2027

Milestone 2.16a adds [remediation status](application-health.md#remediation-evidence-and-owner-status) to prior reviewer records. The sample distinguishes a plan, recorded change, independent confirmation and failed verification. Earlier observations stay unchanged. No software is modified or assessed.

Acceptance remains deferred under Phase 2 module review. Check missing evidence, wrong revision, chronology, independent reviewer, version mismatch and expiry. Verified totals are unchanged.

## Reviewed advisory records · 1 January 2027

Milestone 2.15a adds [reviewed advisory records](application-health.md#reviewed-advisory-records) to release inventory. The local reader groups identical entries and rejects conflicting replacements. The UI demonstrates freshness using synthetic reports. The host retains responsibility for approval and storage.

Acceptance remains deferred under Phase 2 module review. Check mixed reports, revision rollback, conflicting records, expiry boundaries, duplication and missing sources. Verified totals are unchanged.

## Application dependency inventory · 1 January 2027

Milestone 2.14a adds [Dependencies](application-health.md#application-dependency-inventory) to release comparison. Search synthetic packages and inspect direct, indirect and unknown relationships on both sides. Evidence gaps stay visible and no external inventory is read.

Acceptance remains deferred under Phase 2 module review. Check mixed scopes, duplicate pairs, multiple versions, absent snapshots, size bounds, keyboard use and narrow layouts. Verified totals are unchanged.

## Coded application feedback · 1 January 2027

Milestone 2.13b adds [optional feedback](application-health.md#coded-application-feedback) beside release filters. One category per project, environment and group stays in memory for up to 15 minutes. Consent resets on category changes. No external processing or persistent feedback store is enabled.

Acceptance remains deferred under Phase 2 module review. Check consent, cancel, removal, expiry, background tabs, capacity and separation across projects and environments. Verified totals are unchanged.

## Saved service views and alert previews · 1 January 2027

Milestone 2.13a adds [sample service views](application-health.md#saved-service-views-and-alert-previews) inside Checkout p95. Restore a release, filters and alert thresholds for the current period. Only known outcomes count toward failure evaluation. Storage is in memory and notifications stay off.

Acceptance remains deferred under Phase 2 module review. Check view limits, removal, release restoration, unknown outcomes and threshold boundaries. Verified totals are unchanged.

## Uptime and job schedule controls · 1 January 2027

Milestone 2.12a adds a [schedule editor](application-health.md#uptime-and-job-schedule-controls) to each sample check history. It compares the draft to existing check-ins and previews notices and recoveries. Changes remain in memory. No active probes or delivery start.

Acceptance remains deferred under Phase 2 module review. Check conflicting routes, bad grace values, maintenance boundaries, repeated checks, cancellation and reset. Verified totals are unchanged.

## Web Vitals by release · 1 January 2027

Milestone 2.11a adds [Web Vitals](application-health.md#web-vitals-by-release) to Compare releases. Choose an approved sample page to compare LCP, INP and CLS beside deployment markers. The local reader validates a bounded numeric batch. No browser observer runs.

Acceptance remains deferred under Phase 2 module review. Check mixed scopes, missing metrics, zero values, page switches, sampling and release comparisons. Verified totals are unchanged.

## Operational signals · 1 January 2027

Milestone 2.10a adds [Operations](application-health.md#operational-signals) to App health. It uses existing observations, limits each family to 128 series and labels database calls from 200 ms as slow in the sample. No raw queries or new collection paths are involved.

Acceptance remains deferred under Phase 2 module review. Check limits, unknown labels, threshold boundaries, missing traces and cross-release isolation. Verified totals are unchanged.

## Service relationships and latency · 1 January 2027

Milestone 2.09a adds [service timing](application-health.md#service-relationships-and-latency) for locally mapped spans. Caller relationships require an explicit parent. The summary separates missing mappings and unknown outcomes. The sample does not represent all traffic.

Acceptance remains deferred under Phase 2 module review. Check missing parents, unknown outcomes, partial traces, release filters and percentile boundaries. Verified totals are unchanged.

## Issue review across releases · 1 January 2027

Milestone 2.08a adds [release shortcuts and review history](application-health.md#issue-review-across-releases). The sample replays a resolution and a later occurrence of the same group. Assignment and manual decisions follow the group across filters. The history resets on reload. The local Node ledger still covers one deployment.

Acceptance remains deferred under Phase 2 module review. Check release switches, assignment, older observations, regressions, manual reopen, history bounds and focus. Verified totals are unchanged.

## Occurrence causes and breadcrumbs · 1 January 2027

Milestone 2.07a adds [reported causes and earlier activity](application-health.md#occurrence-causes-and-breadcrumbs) to the occurrence view. Only supplied links establish a cause. The same trace can contain other activity, listed separately. The capture format stays unchanged.

Acceptance remains deferred under Phase 2 module review. Check filtered endpoints, missing labels, invalid chains, ordering and keyboard selection. Verified totals are unchanged.

## PHP capture policy · 1 January 2027

Milestone 2.06a adds [PHP policy support](application-health.md#php-capture-policy). Project setup limits the form to supported signals. Use the policy factory and an independently configured host deployment. The low-level constructor remains available for isolated examples.

Acceptance remains deferred under Phase 2 module review. Check policy mismatch, unsupported kinds, trace sampling parity, revocation, full sinks and request overhead offline. Verified totals are unchanged.

## Node adapter lifecycle · 1 January 2027

Milestone 2.05a adds [openNodeMonitor](application-health.md#node-adapter-lifecycle) for Linux Node 24. The host authorizes startup, event admission and each delivery attempt. Revoking the adapter stops retries and requests cancellation. Committed unacknowledged records remain for an approved restart.

Acceptance remains deferred under Phase 2 module review. Cover queue limits, dropped writes, outages, consent withdrawal, cancellation and restart with duplicate receipts. Verified totals are unchanged.

## Browser and React capture · 1 January 2027

Milestone 2.04a adds [browser request and React render capture](application-health.md#browser-and-react-capture). Request failures use broad categories. Component stacks, URLs and raw content stay out of the adapter. Upgrade the event decoder and local issue ledger before using new fault categories. No global interception or live integration is enabled.

Acceptance remains deferred under Phase 2 module review. Check cancellations, rejected requests, HTTP categories, response identity, fallback remount, revocation and consent. Verified totals are unchanged.

## Local inbox permissions · 1 January 2027

Milestone 2.03e requires [host grants](application-health.md#authorize-the-local-inbox) for incoming events, raw reads and expiry. Existing Node hosts must supply the new callbacks before resuming those operations. Denied receipts receive no acknowledgement. Identity and hold enforcement remain host responsibilities. Previously admitted work can finish.

Acceptance remains deferred under Phase 2 module review. Check scope changes, revoked retries, missing grants, independent issue permissions, invalid cutoffs and in-flight writes. Verified totals are unchanged.

## Project onboarding and permissions · 1 January 2027

Milestone 2.02 adds a [policy preview](application-health.md#configure-the-project) for browser and Node deployments. Review common fields, signal details, trace rules, exclusions and sampling exceptions. The form starts with no signals selected. Closing clears the draft and capture stays off.

Acceptance remains deferred under Phase 2 module review. Check every signal, zero sampling, invalid deployment values, changed selections, keyboard use and reopening. Verified totals are unchanged.

## Application monitoring comparison · 1 January 2027

Milestone 2.01 records a dated [coverage matrix](application-health.md#application-monitoring-coverage) for 19 application monitoring workflows. It separates synthetic views from offline adapter and journal capabilities. Each row identifies required input, privacy constraints, implementation gaps and an acceptance scenario. Revisit runtime coverage and unverified capabilities before release.

Acceptance remains deferred under Phase 2 module review. Run checks with synthetic records after implementation. Verified totals are unchanged.

## Cross-page incident navigation · 1 January 2027

Milestone 1.53b adds [cross-page navigation](incidents.md#cross-page-incident-navigation). At the boundary, the [owner console](../apps/web/src/OwnerResponses.tsx) reads the next or previous filtered page on request. It checks the page before changing the cursor and verifies each destination’s version and state. Back cancels a pending page load. Deploy the web bundle. The operator feed and demo are unchanged.

Acceptance remains deferred under 1.53c. Cover one-row pages, rapid navigation, error recovery, changed results, saved filters, session expiry and return focus. Verified totals are unchanged.

## Navigate incidents in detail · 1 January 2027

Milestone 1.53a adds [incident navigation](incidents.md#navigate-incidents-in-detail) in [owner details](../apps/web/src/OwnerResponses.tsx). The controls keep the original page order and read each case before showing it. A version or state mismatch requires a fresh list. Saved changes update that entry in the sequence. Returning reloads the original filtered page and restores focus. Standalone cases from search, delivery and bulk reports remain independent. Deploy the web bundle.

Acceptance remains deferred under 1.53c. Check changed rows, saves, interruption, focus, narrow layouts, page boundaries and filtered returns. Verified totals are unchanged.

## Copy an incident number · 1 January 2027

Milestone 1.52b adds [copyable references](incidents.md#copy-an-incident-number) to the owner list and detail. The [copy control](../apps/web/src/IncidentNumber.tsx) sends only the validated `#number` to the clipboard on request. It reports success to assistive technology and offers a selectable field if clipboard access fails. Copying is independent of opening or deciding the incident. Deploy the web bundle.

Acceptance remains deferred under 1.52c. Cover full-width IDs, clipboard denial, focus, selection, copying from closed cases and pasting into owner search. Verified totals are unchanged.

## Find an incident by number · 1 January 2027

Milestone 1.52a adds [incident number lookup](incidents.md#find-an-incident-by-number) in the owner console. Entering `#123` temporarily replaces **Save filter** with **Open**. The [search field](../apps/web/src/IncidentSearch.tsx) validates the positive unsigned 64-bit number without rounding. Typing alone never requests details or saves the number. Enter focuses the action before activation.

The [worklist](../apps/web/src/OwnerResponses.tsx) uses the existing scoped detail request and checks the returned ID. **Back to search** restores focus and reloads the previous filtered page, including after a decision. Deploy the web bundle. No API, migration, operator or sample dashboard changes are required.

Acceptance remains deferred under 1.52c. Cover partial and invalid input, maximum IDs, missing cases, closed states, interrupted requests, session expiry, workspace and location isolation, filtered page returns, saved filters, keyboard use and narrow screens. Verified totals are unchanged.

## Keyboard navigation for incident search · 1 January 2027

Milestone 1.51b adds [keyboard navigation](incidents.md#keyboard-navigation-for-incident-search) in the focused [owner worklist](../apps/web/src/OwnerResponses.tsx). Ctrl+/ or ⌘/ selects the current query. Enter in [search](../apps/web/src/IncidentSearch.tsx) focuses the first result on the current page. Opening the incident requires a separate keypress. The input shows a key hint when space allows.

Deploy the web bundle. No access service, database, operator or dashboard changes are required. Acceptance remains deferred under 1.51c. Cover loading, empty and error states, saved filters, repeated Enter, input composition, browser shortcuts, Escape, paging, inline assignment, bulk selection, menus and dialogs. Check focus and hints at narrow widths and with assistive technology. Verified totals are unchanged.

## Saved incident filters · 1 January 2027

Milestone 1.51a adds [Save filter](incidents.md#saved-incident-filters) to owner incident review. Owners can keep four shortcuts, including empty searches. Applying one clears the bulk selection and inline editor, returns to page one and reloads current results and applicable assignment counts. Removing a shortcut leaves the selected filters intact.

The [session hook](../apps/web/src/useIncidentFilterSession.ts) keeps filter values in memory within one workspace, location and owner revision. It uses the remaining lifetime from [owner state](../internal/access/server.go) and rechecks the session when a tab with saved filters becomes visible. Reloading the tab, signing out, expiry or a session change clears shortcuts. Deploy access before web. No migration or new grant is needed. Operator and sample views are unchanged.

Acceptance remains deferred under 1.51c. Cover duplicate and empty searches, all active and closed states, missing operators, count refresh, inline edits, bulk selections, page boundaries, expiry and replacement across tabs, long labels, removal focus and narrow screens. Verified totals are unchanged.

## Assignment counts · 1 January 2027

Milestone 1.50b adds [matching totals](incidents.md#assignment-counts) to **All assignments**, **Unassigned**, **Inactive assignments** and each eligible operator. The [owner worklist](../internal/access/incidents.go) shares state, priority, source, type, search and delivery criteria with the [grouped query](../internal/access/assignments.go). Counts exclude the assignment choice and page boundary. Only the current grant contributes to an operator’s total.

The [dropdown](../apps/web/src/useAssignmentCounts.ts) loads totals independently and discards stale responses. Counts refresh after edits, bulk decisions and explicit refresh. If the aggregate fails, the directory can still supply names without counts. Deploy access before web. No migration, permission change, operator feed change or sample dashboard connection is needed.

Acceptance remains deferred under 1.50c. Compare counts to full filtered results on a stable data set. Cover zero matches, expired and reissued grants, search changes during reads, directory failures, saved assignments, bulk decisions, keyboard focus, narrow screens and query cost with uneven workloads. Verified totals are unchanged.

## Filter by assigned operator · 1 January 2027

Milestone 1.50a adds **Assigned to** in the [assignment dropdown](incidents.md#filter-by-assignment). The owner can select an eligible operator and combine that choice with existing active incident filters. The [worklist](../internal/access/incidents.go) checks the current grant before pagination and carries the operator name in the scoped cursor. A reused name does not reactivate an old assignment.

**Refresh incidents** reloads the directory and first page. A missing operator stays selected until the owner changes the filter. If inline reassignment removes the row, keyboard focus returns to the dropdown. Deploy the access service before the web bundle. No migration, new permission, operator feed change or dashboard connection is needed.

Acceptance remains deferred under 1.50c. Cover revoked and reissued grants, names matching filter labels, closed states, combined searches and delivery failures, directory errors, session expiry, page boundaries, inline reassignment and keyboard return on small screens. Verified totals are unchanged.

## Inline assignment · 1 January 2027

Milestone 1.49b adds [Assign and Reassign](incidents.md#assign-from-the-incident-list) to active owner incident rows. The [editor](../apps/web/src/IncidentAssignment.tsx) reads the selected case on demand, checks its ID, version, review state and current assignment, then shares the form used in case details. The existing service checks the operator grant and incident version at save time. Assignment leaves review state and escalation unchanged.

A successful save reloads the same filtered page and returns focus to the case or the selected filter. Cancel, changing pages or filters, and starting bulk selection discard the editor. A stale case or changed permission offers a fresh read before another attempt. Deploy the web bundle with the 1.49a access service. No migration, new grant or operator feed change is required.

Acceptance remains deferred under 1.49c. Cover assignment, reassignment, clearing inactive grants, no candidates, permission changes during editing, conflicting decisions, interrupted saves, session expiry, selection and cancellation during reads, keyboard focus, small screens, filtered last pages and sample isolation. Verified totals are unchanged.

## Assignment review · 1 January 2027

Milestone 1.49a adds [assignment filters](incidents.md#filter-by-assignment) to Open, In review and Blocked. The [owner list query](../internal/access/incidents.go) checks missing assignments separately from recorded assignments whose original operator grant is no longer active. The same workspace, location, name, grant and registration checks determine both the filter and the row label. Filtering happens before pagination, including the extra row used to decide whether another page exists.

The [owner console](../apps/web/src/OwnerResponses.tsx) supports combining assignment and delivery failures. It clears selected cases and resets pagination on filter changes, clears assignment filters on closed states and rejects results that disagree with the filter. Returning from a case restores focus to the row or the selected assignment filter. Assignment changes still use the existing case controls.

Deploy access before web. No migration, new grant or change to operator summaries is required. Acceptance remains deferred under 1.49c. Cover revoked and reissued grants, same-name registration, reassignment, clearing, closing and reopening, combined filters, invalid parameters, cursor isolation, stale pages, query cost, keyboard return and narrow screens. Verified totals are unchanged.

## Dismissal reason filter · 1 January 2027

Milestone 1.48b adds a [reason selector](incidents.md#filter-by-dismissal-reason) to the owner's Dismissed view. The [API](../internal/access/incidents.go) checks the current dismissal before selecting page keys and the next-page lookahead. The cursor retains the selected reason with the other filters. Choosing **All reasons** includes cases with missing decision history.

The [owner console](../apps/web/src/OwnerResponses.tsx) clears selection and starts on page one when the reason changes. Leaving Dismissed clears the reason. Returning from detail restores focus to the case or, if it has left the page, the selector. The console rejects a filtered page containing a different reason or state.

Deploy access before web. No migration, new grants or dashboard changes are required. Acceptance is deferred under 1.48c. Check all three reasons, unsupported combinations, mixed pages, other filters, cursor isolation, changes between reads, empty results, bulk selection, query cost, keyboard return and narrow screens. No local builds, tests or deployment took place. Verified totals are unchanged.

## Dismissal reasons · 1 January 2027

Milestone 1.48a adds the current [dismissal reason](incidents.md#dismissal-reasons) to each dismissed row and the primary incident detail in [Incident review](../apps/web/src/OwnerResponses.tsx). The label uses the existing decision wording and adds no controls. The unavailable label covers missing or unsupported reasons.

The [owner API](../internal/access/incidents.go) reads the latest state decision in the existing query, after selecting the page. Later evidence and duplicate links can advance the incident version without replacing the reason. A reopen prevents an earlier dismissal from carrying forward. The lookup is independent of the 50-entry history display. Duplicate summaries, operator assignments, decision writes, audit records and the sample dashboard are unchanged.

Deploy access before web. No migration or new grants are required. Acceptance remains deferred. Verify the three labels, missing history, bulk decisions, later links and evidence, reopening and repeat dismissal, pagination, retention, restore, scope isolation, query cost, keyboard focus and narrow layouts. No local builds, tests or deployment took place. Verified totals are unchanged.

## Local alert status · 1 January 2027

Milestone 1.47b adds [`delivery-alert -status`](../cmd/delivery-alert/status.go). It checks the saved scope, threshold and destination binding without reading credentials, accepting check input or contacting a receiver. It uses the sender's existing state format with a read-only database handle and a one-second lock timeout. [Status and exit codes](notifications.md#inspect-local-alert-status) distinguish current, stale, missing, busy and invalid state. A current observation can still have an active episode or exhausted retries.

Update the command and, for containers, the matching [Compose file](integrations.md#inspect-alert-state-in-compose). The inspection profile disables networking and mounts only the existing state directory read-only. No migration, database grants, new credentials or schedule changes are required.

Acceptance is deferred under 1.47c. Compare file contents before and after inspection. Cover missing, malformed, mismatched, locked and stale state, future times, mixed flags, active and recovered episodes, permanent rejection, ambiguous acceptance, restart and retry boundaries. Confirm no file creation, key reads or network calls. No local builds, tests, deployment or alerts took place. Verified totals are unchanged.

## Independent failure alerts · 1 January 2027

Milestone 1.47a adds an optional [sender](../cmd/delivery-alert/main.go) for persistent notification failures and confirmed recovery. A trusted supervisor supplies one unmodified check result and its exit code. The [shared classification](../internal/notification/check.go) validates counts and status. The sender checks scope, threshold, freshness and ordering. Recent, incomplete and unavailable readings cannot trigger recovery.

The [local episode record](../cmd/delivery-alert/state.go) binds one scope, threshold and endpoint. Each transition reserves up to three attempts across invocations with a stable body and idempotency key. The independent receiver must deduplicate requests. Both sender and worker reuse the [private HTTPS transport](../internal/receiver/receiver.go) with separate settings. The sender has its own [Linux and Compose identities](integrations.md#native-services) and no MySQL role. Follow the [rollout and recovery guide](notifications.md#independent-failure-alerts). There is no automatic schedule or change to the incident queue.

Acceptance is deferred. Use isolated receivers to verify status and scope mismatches, malformed or stale input, clock skew, concurrent starts, retries, lost acknowledgements, restarts, endpoint changes, recovery and a second episode. Include deployment isolation and a regression check for incident webhooks. No local builds, tests, deployment or outbound alerts took place. Verified totals are unchanged.

## Dedicated monitoring reader · 1 January 2027

Milestone 1.46b switches [`notify -check`](../cmd/notify/check.go) to the fixed `wardstack_notify_reader` account. The [connector](../internal/store/mysql.go) selects `WARDSTACK_NOTIFY_READER_PASSWORD_FILE` exclusively. Both notify modes reject mixed password settings. The worker alone uses the mirrored incident timestamp for reminder ordering. The check retains its read-only transaction, five-second context deadline, JSON fields and exit statuses.

Pause existing checks and follow the [reader upgrade](notifications.md#provision-the-monitoring-reader). The database administrator must grant SELECT on specific columns across four tables. Application queries filter workspace and location. The [native package](../deploy/package.sh) supplies a separate system user and [Compose](../deploy/compose.yaml) provides a one-shot monitoring profile. Worker grants and schema are unchanged.

Acceptance is deferred under 1.46c. Compare the five statuses with the owner report and worker reminders. Verify that writes and reads of excluded columns are denied. Check credential isolation, missing or mixed credentials, scope isolation, file permissions, independent mounts, suppressed restarts and exit propagation. Recheck worker claims and retries in isolation. No builds, tests, deployment, database changes or sends took place. Verified totals are unchanged.

## Read-only delivery check · 1 January 2027

Milestone 1.46a adds [`notify -check`](../cmd/notify/check.go) for local supervisors. It validates the workspace, location and threshold before opening a read-only transaction. The [shared aggregate](../internal/notification/reminder.go) returns four distinct incident counts and UTC observation time. The [operator guide](notifications.md#read-only-delivery-check) defines status precedence, exit codes and unavailable readings. A failed read returns no counts.

The initial implementation used the worker account and skipped delivery configuration, claims, retries and sends. [1.46b](#dedicated-monitoring-reader--1-january-2027) replaces that account for checks. [1.47a](#independent-failure-alerts--1-january-2027) adds optional alerts in a separate process.

Acceptance is pending. Compare all five statuses with the owner report and worker reminders. Include threshold equality, overlapping categories, empty scopes, scope mismatches, invalid flags and settings, timeouts, cancellation, unavailable storage and output privacy. Confirm there are no writes or destination contacts. Builds, tests, worker runs and deployment remain deferred. Verified totals are unchanged.

## Local failure reminders · 1 January 2027

Milestone 1.45b moves the [route classification and aggregate](../internal/notification/summary.go) and [threshold configuration](../internal/notification/threshold.go) into a shared Go package. [Local worker reminders](notifications.md#local-failure-reminders) retain the latest affected incident reference and add distinct counts for unresolved, persistent, recent and unknown-age failures plus the oldest persistent incident when known. Categories may overlap. The owner API and the first-batch and 15-minute watch schedules are unchanged.

Deploy access and notify with the same `WARDSTACK_DELIVERY_FAILURE_MINUTES` setting. The documented worker grants cover these reads. No migration, web update, queue write, change to manual retry or new outbound alert is required for reminders.

Acceptance remains deferred under 1.45c. Compare readings at threshold equality and after restart. Include scope isolation, mixed ages on one incident, webhook-only and legacy outcomes, stopped escalations, quiet hours, requeue, recovery, no failures, invalid settings, log privacy and the three-second query budget. No builds, tests, worker runs or deployment took place. Verified totals are unchanged.

## Owner home alert · 1 January 2027

Milestone 1.45a turns the [Notification delivery entry](../apps/web/src/DeliveryHome.tsx) on **Manage access** into an owner-only alert. The [counts request](notifications.md#owner-home-alert) uses the same scoped aggregate as the report and skips the oldest route sort and incident page. It returns the observation time, threshold and two counts. A single incident can have both a persistent failure and a separate failure of unknown age.

Opening the entry with either count positive starts **With failures**. Otherwise it opens **All incidents**. The report reads fresh outcomes. Returning restores focus and checks again. A hidden tab waits until visible. Manual refresh is available without polling. Deploy access before web. No new grants, schema, worker settings, external alerts or dashboard connections are required.

Acceptance remains deferred. Verify anonymous, expired and operator sessions, scope isolation, invalid parameter combinations, no identifiers in the response, zero and overlapping counts, timeouts, rate limits, interrupted navigation, recovery, focus and small screens. Compare counts with the report and measure query cost. No build, tests or deployment ran. Verified totals are unchanged.

## Persistent failure summary · 1 January 2027

Milestone 1.44b adds an [All pages summary](notifications.md#persistent-failures-across-pages) to the owner report. The [aggregate](../internal/notification/summary.go) counts distinct active incidents with persistent failures and with unknown ages separately. An incident can appear in both counts. The summary and page share a read-only snapshot and the database observation time. Direct lookup skips the aggregate.

The [Oldest shortcut](../apps/web/src/DeliveryLookup.tsx) opens a fresh incident lookup and compares the destination, failure timestamp and persistence status. **Back to report** preserves the page and filter and restores focus. The [local example](preview.md#review-delivery-failures) lets reviewers open INC-2042 from page two. Roll out access before web. No new grants, migrations, worker changes or external alerts are involved.

Acceptance is deferred under 1.44c. Check tied timestamps, mixed known and unknown ages, multiple destinations, webhook-only and legacy routes, stopped escalations, threshold equality, empty and later pages, isolation and simultaneous recovery. Include requeue followed by another failure, keyboard return, narrow screens and query plans at scale. No build, tests or deployment ran. Verified totals are unchanged.

## Persistent delivery failures · 31 December 2026

Milestone 1.44a shows [failure ages](notifications.md#persistent-delivery-failures) on current recipient, webhook and active escalation outcomes in the report and incident details. The worker records a route's transition to failed in its own update timestamp. The incident summary can move when a sibling changes. The report compares each recorded route against a shared database UTC reading. Missing, future and ambiguous times remain unknown. Refresh for a new reading.

Update access before web. The optional [access setting](integrations.md) `WARDSTACK_DELIVERY_FAILURE_MINUTES` defaults to 60 and accepts 1 through 10080. The label is read-only. No alert is sent, and no schema, grant, worker, retry or routing change is needed. The [sample](preview.md#review-delivery-failures) uses a fixed clock.

Acceptance remains deferred. Check invalid settings, threshold equality, elapsed time under one minute, future and missing times, legacy summaries, mixed recipients, webhook-only routes, retry and recovery, escalation stops, closure and reopening. Compare direct lookup with report and incident details. Include keyboard history access, narrow screens and query counts. No build, tests or deployment ran. Verified totals are unchanged.

## Delivery report failure filter · 31 December 2026

Milestone 1.43b applies [With failures](notifications.md#delivery-report-pagination) across all active states before selecting up to 50 incidents and checking for one more match. Each matching incident keeps its full set of routes. The [report handler](../internal/access/notifications.go) records the filter separately from the last incident's failure status in the owner cursor. Lookup still shows all routes for one active incident.

The [owner view](../apps/web/src/Delivery.tsx) starts on page one when the filter changes. It preserves the selection on refresh, lookup and review. The [controls](../apps/web/src/DeliveryList.tsx) remain available during loading and errors. Counts cover the displayed page. The [local examples](preview.md#review-delivery-failures) filter before slicing the sample list. Update access before web. No migration, grant or worker change is required.

Acceptance remains deferred under 1.43c. Include 0, 1, 50 and 51 matches, an unfiltered page ending with a failure, equal and missing timestamps, mixed recipients, webhook-only routes, stopped escalations, scope and invalid parameter combinations. Check lookup and return, empty final pages after recovery, focus, narrow layouts, interrupted reads, older services and sparse query plans. No build, tests or deployment ran. Verified totals are unchanged.

## Owner incident failure filter · 31 December 2026

Milestone 1.43a adds [With failures](incidents.md#filter-by-delivery-failure) to **Incident review**. The [owner API](incidents.md#owner-api) accepts `delivery=failed` for one active state. It evaluates the existing route rule before the page limit and carries the filter in the owner cursor. Unfiltered reads still evaluate routes only for the selected keys. The filter works with priority, type, source and summary search. A recovered incident can disappear when the owner returns from details. Focus then moves to the checkbox.

Roll out access before web. No new grants, schema, worker settings or dashboard data are required. The separate delivery report gained cross-page filtering in [1.43b](#delivery-report-failure-filter--31-december-2026). Operator assignments and direct incident lookups are unchanged.

Acceptance is deferred. Check sparse matches beyond page one, equal priorities, combined filters, empty pages after recovery, partial failures, stopped escalations, closed states, invalid requests and cursor isolation. Check selection reset, keyboard return, narrow layouts and query plans with few or no failures. No build, tests or deployment ran. Verified totals are unchanged.

## Delivery failures in the incident list · 31 December 2026

Milestone 1.42b adds `delivery_failed` to owner worklist rows. The [incident button](incidents.md#delivery-failures-in-the-incident-list) exposes the status before opening the current outcomes added in 1.42a. The incident list and report share [failure rules](notifications.md#review-delivery-failures). The worklist selects scoped keys with one row of lookahead before checking routes. Each incident still occupies one row. Decisions, duplicate lookups, assignments and sample data keep their previous contracts.

Deploy the access service and web bundle together. Existing notification grants are sufficient. No migration or worker change is needed. An older access service omits the label. Refresh the delivery report from its first page after rollout because the failure ordering now ignores stopped or non-open escalations and defers to individual route outcomes.

Acceptance remains deferred under 1.42c. Compare list and report for legacy status, a failed sibling recipient, webhook-only and mixed delivery, retries, recovered routes and escalation stops. Check blocked, closed and reopened cases, filters, equal priorities across pages, owner isolation, mobile wrapping, selection and return focus. Measure query counts and latency at the page limit. No builds, tests or deployment ran for this integration. Verified totals are unchanged.

## Current delivery in incident details · 31 December 2026

Milestone 1.42a adds [current outcomes](notifications.md#current-delivery-in-incident-details) to active owner incidents. The view verifies the selected incident, version and state, and opens the matching route in the existing history panel. Current status refreshes separately from history and review decisions. Closed incidents retain history only. Deploy the web bundle with the 1.41b access service. No migration, new grant or worker change is needed.

Acceptance remains deferred under 1.42c. Check single and multiple recipients, fallback, webhook-only and combined routes, pending and stopped escalations, stale versions, closure and reopening. Include interrupted reads, rate limits, session expiry, failure recovery, refresh with history open, keyboard return when a route recovers, narrow screens and isolation of operator and sample views. Verified totals are unchanged.

## Delivery lookup by incident ID · 31 December 2026

Milestone 1.41b adds [direct lookup](notifications.md#delivery-lookup-by-incident-id) to the delivery report. The owner can find an active incident across pages, inspect every route and return to the previous filter and page. The service scopes the exact ID before joining recipients. Closed, unknown and out-of-scope IDs return an empty list. The [local example](preview.md#review-delivery-failures) searches all three sample pages. Deploy matching access and web builds. No migration, new grant or worker change is needed.

Acceptance remains deferred under 1.41c. Cover full-width unsigned IDs, invalid input, duplicate parameters, cursor combinations, stale reads, changed scope, session expiry, closure during review, mismatched results, keyboard focus, narrow layouts and sample isolation. Verified totals are unchanged.

## Delivery report pagination · 31 December 2026

Milestone 1.41a adds [page controls](notifications.md#delivery-report-pagination) to the owner delivery report. The service selects up to 50 incidents and checks for another before joining recipients. Each cursor is bound to the owner session and installation scope. At 1.41a both counts and filters applied to a single page. [1.43b](#delivery-report-failure-filter--31-december-2026) extended filtering across pages. Refresh starts at page one. Changes to live deliveries may move incidents between reads. The [local example](preview.md#review-delivery-failures) includes a page with no failures and a short final page. Deploy matching access and web builds. No migration, new grant or worker change is needed.

Acceptance remains deferred under 1.41c. Cover 0, 50, 51 and 101 incidents, equal and absent update times, state transitions, multiple recipients, stopped escalations and webhook-only routes. Check invalid and cross-session cursors, session expiry, stale reads, a page emptied by closures, previous and next controls with filters, review and return, refresh, keyboard focus, narrow screens and sample isolation. Verified totals are unchanged.

## Related incident evidence · 31 December 2026

Milestone 1.39b adds [related records](notifications.md#related-incident-evidence) to finished attempts in the owner report and incident details. Expanding a row requests the anchor and its links together. The view groups gap, backlog or denial evidence separately from other deliveries for the same incident. The [preview](preview.md#review-delivery-failures) covers all three rules, limited matches and absent supporting evidence. Deploy the updated web bundle against the 1.39a access service. No migration, new grant or worker change is needed.

Acceptance remains deferred under 1.39c. Check incident and location mismatches, duplicate links, repeated attempts, retention, scope, session expiry, page and route changes, four-match limits, nested Escape behavior, narrow layouts and sample isolation. Verified totals are unchanged.

## Delivery attempt evidence · 31 December 2026

Milestone 1.39a links a [finished attempt](notifications.md#delivery-attempt-evidence) to its retained event in the owner report and incident details. Only rows with a stored finish receive references. The [preview](preview.md#review-delivery-failures) includes an interrupted fallback and repeated attempt numbers after a manual retry. Deploy matching access and web builds. No migration, new grant, extra collection or worker change is needed.

Acceptance is deferred under 1.39c. Verify primary, additional, fallback, escalation and webhook attempts. Compare an expired lease with a stored interruption. Cover repeated attempt numbers, mismatched references, older builds, retention, scope, session expiry, cancellation on route or page changes, focus, narrow screens and sample isolation. Verified totals are unchanged.

## Delivery history by route · 31 December 2026

Milestone 1.38b opens [route history](notifications.md#delivery-history-by-route) from individual failures in the existing owner delivery list. It keeps the incident filter in place, starts each route at its newest attempt and supports returning to all recipients. The [preview](preview.md#review-delivery-failures) includes a direct link to sample INC-2042 and uses local attempts. Deploy the web bundle with the existing history API. No new endpoint, grant, migration or worker change is required.

Acceptance remains deferred under 1.38c. Verify primary and fallback grouping, recipient numbers, webhook-only cases, escalation stops, absent attempts, the 20-row page boundary, rapid route changes, refresh during loading, session expiry, keyboard focus and mobile layouts. Confirm no live requests from the sample. Verified totals are unchanged.

## Notification delivery failures · 31 December 2026

Milestone 1.38a adds a [failure summary and filter](notifications.md#review-delivery-failures) to the owner delivery list. An affected incident counts once regardless of how many routes failed. A limited report explains its scope. The [dashboard examples](preview.md#review-delivery-failures) use local outcomes. Only the web bundle changes. No migration, grant, API or worker change is required.

Acceptance remains deferred under 1.38c. Verify zero, 50 and 51 active incidents, mixed email outcomes, legacy single-recipient reports, standalone webhooks, simultaneous failures and stopped escalations. Confirm filtering causes no requests and preserves selection on refresh and return from review. Check focus when an incident leaves the filtered list, keyboard navigation, mobile layouts and sample isolation. Verified totals are unchanged.

## Reporting gap evidence · 31 December 2026

Milestone 1.37b adds [opening and closure records](integrations.md#reporting-gap-evidence) to the existing owner inventory view. Each expansion reads a single retained event through the owner API. Refreshing inventory rechecks expanded records. [Sample assets](preview.md#review-reporting-history) use local examples. Deploy matching access and web builds. No migration, permission, collector or retention change is needed.

Acceptance remains deferred under 1.37c. Verify matching source, scope, event type, gap ID, timestamps and closure reason. Cover stale and expired references, older services, session expiry, source changes during a read, nested disclosures, closure during a recheck, operator exclusion and sample isolation. Check keyboard and mobile behavior. Verified totals are unchanged.

## Source reporting history · 31 December 2026

Milestone 1.37a adds [owner reporting history](integrations.md#source-reporting-history) to the existing inventory lookup. The view shows the open gap first, even outside the receipt window, followed by recent closures. Durations start at detection. Rotation and revocation are distinct from recovery. An unavailable lookup leaves other readings visible. The [sample assets](preview.md#review-reporting-history) remain isolated. Deploy matching access and web builds with the existing incident grants and source indexes. No new migration, grant, collection or retention change is needed.

Acceptance is deferred under 1.37c. Check zero, ten and eleven matches, tied closures, an old opening closed within the window, ongoing gaps older than a day, the exact 24-hour boundary, all three closure reasons, a concurrent recovery, late receipts and clock changes. Verify empty versus unavailable history, owner scope, omission for both operator roles, rechecks and source switches, screen reader output and mobile layouts. Verified totals are unchanged.

## Reading coverage · 31 December 2026

Milestone 1.36b adds [reading coverage](integrations.md#reading-coverage) to the existing inventory lookup. Owners and inventory operators can compare the current permission for each reading with the newest retained observation. Only owners receive collector counters. The [sample assets](preview.md) cover missing, partial, stale and previously collected readings. Deploy matching access and web builds. No schema, grant, agent or assessment policy change is needed.

Acceptance remains deferred under 1.36c. Verify all permission combinations, unavailable approval, empty history, permission changes after collection, incomplete pairs, invalid totals and zero available space. Check the two-minute boundary, clock drift, reordered receipts, revision matching, both display limits, older services, role and location isolation, rechecks and narrow layouts. Independent evidence of host state remains out of scope. Verified totals are unchanged.

## Collector health · 31 December 2026

Milestone 1.36a adds [owner-only readings](integrations.md#collector-health) to the existing [inventory query](../internal/access/inventory.go) and [source view](../apps/web/src/CollectorHealth.tsx). It separates observation time from receipt time and compares available pending, refused and quarantined counts. The [dashboard examples](preview.md) use isolated sample data. No migration, new grant, extra network request or agent change is required. Deploy matching access and web builds. Earlier versions omit the panel.

Functional acceptance remains deferred. Check empty, single, tied, stale and out-of-order samples, missing and zero counters, unsigned 64-bit totals, decreasing counters, clock differences and the 2,048-receipt boundary. Verify workspace and location isolation, owner access, omission for both operator roles, scheduled rechecks, screen reader output and mobile layouts. Confirm that a partial configuration history and a truncated receipt window remain distinct. These counters come from the agent and cannot independently establish integrity.

## Approval rehearsal · 31 December 2026

Milestone 1.35b adds a fresh, read-only owner [case lookup](../apps/web/src/OwnerResponses.tsx) before either fictional vote, simulation or verification. The [comparison](../apps/web/src/responseSafeguards.ts) includes the policy and individual observations and ignores the changing check timestamp. The [exercise](../apps/web/src/Rehearsal.tsx) cancels abandoned reads. Its [local transitions](../apps/web/src/approvalExercise.ts) preserve the original deadline, clear stale votes and retain the rollback step after a simulated result. See the [operator guide](incidents.md#approval-rehearsal).

Deploy the web bundle with the policy v2 access service from 1.35a. No new schema, privileges, persistent approvals or execution paths. Rolling back the web bundle to 1.35a removes the fresh reads. Live rollout and functional acceptance remain pending.

For 1.35c, check duplicate votes, exact expiry, clock reversal, changes during a slow read, a ten-second timeout and a changed event reference with the same case version. Include a changed check timestamp alone, incompatible policy, expired session, cancellation, case navigation, late replies, keyboard focus and rollback after simulation. Confirm the sample stays offline and owner rehearsal actions only read the selected case. Verify real decisions separately.

## Response preview safeguards · 31 December 2026

Milestone 1.35a adds [policy v2](incidents.md#response-safeguards) to the owner incident detail and matching checks to the local examples. Denials identify a location only. The policy preserves sole-owner and recovery access and reports unknown service dependencies. Agent proposals leave account and service settings outside their scope. Only complete, confirmed evidence can open an agent rehearsal. The policy adds no new queries, permissions, migration or execution path.

Deploy or roll back the access service and web bundle together. The previous console requires v1. The new console can still display a case when the preview is incompatible. A displayed result describes the last lookup. Rechecks during a rehearsal are covered by [1.35b](#approval-rehearsal--31-december-2026).

Acceptance remains deferred. Verify protected denials with full and expired evidence, missing sources, 25 and 26 matches, missing revisions, stale and future observations, closed gaps, enrollment rotation, blocked and reopened cases, operator denial, mismatched builds, narrow layouts and keyboard navigation. Confirm no writes during preview or cancellation. No build, tests or deployment ran. Verified totals are unchanged.

## Delivery review after restore · 31 December 2026

Milestone 1.34e adds [post-expiry delivery counts](recovery.md#delivery-review-after-restore) to successful restores and a read-only `delivery-review` command for the isolated target. Inspect current routes, uncertain history and overdue escalations in pages of 50 incidents per location. The [receiver checklist](notifications.md#recovery-limits) covers later acceptance and missed acknowledgements. Deploy the matching archive build. No new grant, migration, archive format or worker change is required.

Acceptance remains deferred. Check no routes, unclaimed and legacy incidents, mixed and webhook-only delivery, multiple recipients, fallback, interrupted attempts followed by acceptance, quiet hours and failed escalations. Include deadline equality, stopped timers, blocking, closure, reopening, held and expired cases, multiple locations, 50 and 51 incidents, read-only enforcement, summary failure rollback and private output. Measure query time at the archive limit. No live restore, worker run or external delivery took place. Verified totals are unchanged.

## Recovery timing · 31 December 2026

Milestone 1.34d adds [timing](recovery.md#recovery-timing) to successful verification and restore results. It reports the verified header timestamp, backup age at command start, UTC endpoints and elapsed milliseconds. Clock warnings suppress the age estimate. They leave the existing database expiry policy unchanged. Deploy the matching archive build. The schema, grants, backup format and original receipt are unchanged.

Acceptance remains deferred. Check both receipt and digest workflows, same-time and future snapshots, ambiguous headers, clock changes, database skew, failed verification and failed commits. Compare command durations with independent timing. Record the full [isolated drill](recovery.md#record-a-recovery-drill) including coverage gaps and actual reopening. No drill or deployment was performed. Verified totals are unchanged.

## Backup receipt reconciliation · 31 December 2026

Milestone 1.34c adds [receipt comparison](recovery.md#backup-receipt-reconciliation) to offline verification and restore. The command checks all 18 sections and reports missing entries or count differences. Restore reconciles imported counts, direct expiry, dependent records and the restore audit entry before commit. The original digest-only workflow remains available. Deploy the matching archive command. No new migration, grants or backup format are required. The backup writer now returns both the row count and error on an invalid retention row.

Acceptance remains deferred. Check independently retained receipts, missing zero-count sections, repeated fields, invalid totals, extra records, wrong digests, directory separation and file permissions. Include mixed holds, decision expiries, linked incidents with one or both endpoints expiring, delivery history, audit totals, rollback on a mismatch and interrupted recovery. Verify compatibility with existing receipts and measure the added count queries on the isolated target. No live backup or restore was performed. Verified totals are unchanged.

## Storage pressure · 31 December 2026

Milestone 1.34b adds [storage pressure](recovery.md#storage-pressure) to the owner retention preview. It distinguishes exactly 500 eligible rows from a backlog, groups agent queue and disk readings, and shows optional filesystem readings from the database and archive hosts. Deploy matching builds with the 1.34a migration and grants. Host reporting stays off until configured. No automated removal or change to holds.

Acceptance remains deferred. Check 499, 500 and 501 eligible records under active and proposed periods with and without holds. Include missing, stale, future, wrong-scope and malformed readings, zero available space, threshold boundaries, concurrent file replacement, revoked and rotated sources, delayed replay and partial coverage. Measure query plans and latency at the 10,000-source limit. Check owner isolation, refresh, keyboard access and small screens. No rollout or live changes. Verified totals are unchanged.

## Retention policy · 31 December 2026

Milestone 1.34a adds seven versioned periods per workspace and location. The owner can preview cutoffs and capped batch counts. The offline archive role can compare a proposed policy, save it, change a hold or explicitly remove a batch. These are separate actions. Restore uses the captured settings. Enrollment reviews, account history and new inventory decisions use the applicable periods. Follow the [043 upgrade guide](recovery.md#upgrade-to-policy-aware-retention).

Acceptance remains deferred. Verify old and fresh schemas, default and custom periods, the heartbeat replay floor, stale versions, competing holds and policy edits, operator denial, source approval conflicts, snapshot visibility, stored decision expiries and 500-row batches. Include mixed-location restore, malformed policies, linked-case expiry, receipt reconciliation, narrow screens and keyboard access. No live deletion or rollout has been performed. Verified totals are unchanged.

## Event search · 31 December 2026

Milestone 1.33b adds [review risk](integrations.md#review-risk), outcome filters and literal search of approved type and action labels. Filtering precedes pagination. The console preserves filters and the current page during exact lookup. The [sample explorer](preview.md) uses local examples. Deploy matching access and web builds and restart searches from page one. No additional database migration or grant is required beyond 1.33a.

Acceptance is deferred. Check consistency across list, exact and related views, unknown operations, partial snapshots, stale queue readings, boundaries at 60 and 8,064, and equal timestamps on adjacent pages. Include combined and conflicting filters, literal punctuation, cursor isolation, revoked sessions, keyboard focus, narrow layouts and delayed replies. Measure query plans and latency for rare matches over the full seven-day window. Verified totals are unchanged.

## Duplicate incidents · 30 December 2026

Milestone 1.33a adds owner comparison, same-rule suggestions, lookup by ID and reversible links. One primary can have up to 20 direct duplicates. The owner reviews both versions and each history records the other case. Assignment, review, delivery and acknowledgement remain independent. The [rollout guide](incidents.md#duplicate-incidents) covers migrations 041–042 and access and archive grants.

Acceptance remains deferred. Exercise both link directions, unrelated scopes, stale versions, simultaneous edits, self-links, cycles, full groups and lost replies. Review both histories and audit entries. Verify evidence expiry, holds, primary deletion, archive restore, operator visibility, query plans, keyboard navigation and mobile layout. Verified totals are unchanged.

## Bulk decisions · 30 December 2026

Milestone 1.32c adds [page selection and a two-minute preview](incidents.md#bulk-decisions) to owner incident review. The server checks session, scope and version on each write. Eligible cases commit independently. The console keeps skipped and uncertain outcomes visible after refreshing the list. No schema, database grant or operator permission changes are required beyond 1.32b.

Acceptance remains deferred. Cover duplicate selections, stale versions before and after preview, expired previews, session changes, other locations, partial failure, interrupted replies, repeated confirmation and concurrent decisions. Check that only successful changes write history and audit, that closure clears assignments and that acknowledgement timers follow individual decision rules. Include keyboard, narrow screens, focus return, recovery and retained evidence. The verified totals are unchanged.

## Scoped assignment · 30 December 2026

Milestone 1.32b adds an owner-approved permission for active case summaries. The owner can change or clear the assigned operator independently of review state. Case history records the owner and operator changes. The [rollout guide](incidents.md#scoped-assignment) covers migrations 038–040, additional grants, assignment visibility and recovery.

Module checks remain deferred. Cover both inventory roles with and without the permission, revoked and re-invited names, simultaneous edits, scope isolation, acknowledgement timers, closure and reopening, keyboard and mobile navigation, retention and restored assignments. No new verified checks are claimed.

## Blocked review · 30 December 2026

Milestone 1.32a adds persistent blocked status and a reason to owner incident review. Opening a case is optional for list decisions. A blocked case stays active for detection and delivery. Response previews pause until review resumes. The dashboard demonstrates the reason popup with sample records.

Deploy the [matching builds and migrations](incidents.md#blocked-review) together. Verification remains open for stale decisions, new matches while blocked, repeated block and resume cycles, delivery and recovery. Earlier case validation predates these changes.

## Related events · 30 December 2026

Owners can inspect [related records](integrations.md#related-events) inside the timeline and incident evidence. Eight local rules explain links among retained observations, reporting gaps, audits, account snapshots and delivery attempts. The preview uses fixed examples. No additional storage or permissions are required beyond the event timeline.

Acceptance remains open. Evaluate labeled matches and unrelated records, source and location boundaries, rule cutoffs, retention, duplicate arrivals, truncation, query cost and keyboard and mobile use. Keep timing-only links advisory.

## Event normalization · 30 December 2026

The [owner timeline](integrations.md#event-timeline) reads six event types from retained evidence. Entries carry stable, scoped IDs, UTC times, actions and outcomes. Incident evidence links to the corresponding event. The dashboard uses isolated sample records.

Migrations 032–035, deployment and acceptance remain pending. Verify source and owner boundaries, ties at page boundaries, delayed observations, missing evidence, session changes, retention, index plans and the mobile timeline.

## Private webhook delivery · 30 December 2026

The [notification worker](notifications.md#private-webhook) can send a limited incident summary to a private HTTPS receiver on its own or alongside email. The owner report separates webhook acceptance from email delivery and human acknowledgement. The sample shows an accepted webhook while one email retries.

Migrations 030–031, role grants, deployment and verification remain pending. Use an isolated receiver to check certificate and scope requirements, payload limits, retries, duplicate handling, route changes and recovery across both delivery modes.

## Delivery history and acknowledgement · 30 December 2026

Owners can [start review directly from delivery status](notifications.md#escalate-an-unacknowledged-incident) and inspect attempts by recipient on active and closed incidents. An optional escalation deadline starts at the first regular delivery claim. An owner decision stops further escalation claims. Relay acceptance alone leaves the timer running. The preview uses a local five-minute example.

Migrations 028–029, updated grants and deployment remain pending. Verify deadline and quiet-hour boundaries, conflicting decisions, interrupted leases, no backfill of earlier attempts, targeted retries, history pagination, expiry and restoration before enabling a real route.

## Per-recipient notification routing · 30 December 2026

The [local notification worker](notifications.md#route-to-multiple-recipients) supports one primary recipient and up to seven additional recipients per configured workspace and location. Each delivery has an independent lease, outcome and retry schedule. Owners can inspect partial failures from the delivery list. The dashboard uses an isolated two-recipient example.

Migration 027 adds recipient state to incident retention and backup. Deployment and verification are pending. Use an isolated relay to check legacy queues, mixed outcomes, configuration changes, targeted retries, concurrent workers and restore before enabling real destinations.

## Guided installation and source permissions · 30 December 2026

The [owner console](integrations.md#installation-settings) guides setup through organization, owner, review and recovery. Owners can rename the configured workspace and location with a passkey. Display names leave the configured scope and network boundaries unchanged.

[Agent enrollment and rotation](integrations.md#enroll-an-agent) start with heartbeat and delivery counters. Owners can opt into CPU inventory, memory and queue disk independently. Inventory history shows current permissions. The controller rejects out-of-scope samples before storage. The durable agent quarantines those samples locally.

Migrations 024–026 preserve current sources and require replacement of older unused grants. Deployment and acceptance remain pending. Verify draft handling, owner access, grant changes, queue behavior and backup recovery during the module run.

## Scheduled account reviews · 30 December 2026

Migrations 022 and 023 add per-source approval and a review history for prepared WSA1 exports. The owner can approve or pause a schedule with a passkey, review differences and flag a capture. Account aliases remain outside stored summaries. The dashboard provides an isolated sample. Deployment, integration and device testing are deferred.

## Operator access implementation · 30 December 2026

Migrations 019–021 add the operator directory and attribution to audits and assessment decisions. A verified owner can invite or revoke an inventory viewer or reviewer. Each account supports one registered platform passkey. Other console workflows stay owner-only. Backup restores the directory with all operators revoked. The changes have not been deployed or accepted.

## Inventory decision implementation · 30 December 2026

Migration 018 adds one decision per source revision, with an independently retained assessment and audit event. The owner can mark an assessment reviewed or flag it for follow-up. The archive includes decisions and respects their saved expiry. Deployment and module testing are pending. The earlier checks below cover the reading comparison only.

## Inventory change checks on 30 December 2026

A focused Linux check covered ordering, grouping, the ten-reading limit, large revision identifiers and truncation. Eleven synthetic rule scenarios covered changes, stale data, missing evidence, ties and gaps. The asset preview showed regression history at 360 and 1280 pixels. Automated accessibility checks reported no violations in those states. The owner interface accepted a keyboard lookup, reload and source change with synthetic responses. The updated module still needs a connected deployment run with retained MySQL data.

## Phase 1 evidence added 29 December 2026

### Account comparison

In the owner console, two local files are compared in memory. Mocked owner scope and synthetic records exercised mismatched workspace, duplicate aliases, incomplete coverage, added and removed accounts, group and key-count changes, 5,000 rows, invalid dates and input limits. Chrome exercised local file selection, clearing and pagination at 320, 360, 1280 and 1440 pixels. The client made no extra review requests. The sample dashboard uses examples only. This check does not attest to the source of a file or collect accounts from a live host.

### Event search

Two isolated MySQL 8.4.13 runs used one million observations across ten sources, with 90% on one source and an extra out-of-scope sentinel. Ten readers sharing an authenticated synthetic owner requested 24 pages each over loopback HTTPS. The 24-hour window included ties in receipt time. All pages met their row limits and preserved revision order, cursor continuity and source boundaries.

| Page size | Pages per run | First run p95 | Repeat p95 | Repeat maximum |
| --- | ---: | ---: | ---: | ---: |
| 10 | 120 | 19.68 ms | 19.07 ms | 24.32 ms |
| 100 | 120 | 23.27 ms | 21.89 ms | 28.47 ms |

Both runs met the proposed 350 ms p95 budget. The isolated repeat counted 480 prepared statement executions for 240 pages. The select counter increased by 481 including one monitoring query. The two application queries per page were the scoped session watermark and the event page. First-page plans used the event or source window index and read 11 or 101 rows to determine whether a next page existed. This exercise measured the read path, with batches of ten requests about 1.1 seconds apart. It did not measure concurrent writes, multiple owner sessions or multi-site latency.

### Timed recovery and UI size

On a fresh MySQL target, the restore command took 1.966 seconds for a 4,377,930-byte encrypted archive. The restored database contained 20,006 heartbeat rows, five incidents, four review entries and 69 audit records. Retained fields matched the source. A truncated archive rolled back and a populated target refused a second restore. This measures only the restore command. Provisioning, verification, re-enrollment and mail reconciliation remain outside this timing.

The first attempt stopped on a time-sensitive synthetic backlog assertion before the recovery step. The lab had previously shown clock steps. The repeat placed that fixture 30 seconds farther in the past, kept the same detector and assertions, and passed.

The sample dashboard build at `750c16c` has 118,790 bytes of initial Brotli-compressed JavaScript across the entry and its preloaded module. The lazy application health chunk, CSS, fonts and other assets are excluded.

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

## Previous Phase 2 evidence

Browser and Node adapters ran against synthetic events. PHP 8.3 emitted eight approved events, dropped three invalid inputs and contained a throwing sink. The Node 24 reader grouped two PHP errors and recognized recovery. Malformed, extra-field, duplicate-key, over-limit and mixed-project batches failed without partial output. A local microbenchmark measured roughly one microsecond per span in Node with a no-op sink. It excludes storage and transport.

At 360 and 1280 pixels the preview exercised stack navigation, assignment, resolution, reopening, release filters, history, the no-telemetry state and returning from another page. Automated checks found no WCAG A/AA violations in the tested app health states in light and dark themes. Human accessibility testing is still required.
