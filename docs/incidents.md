# Detection and incident review

Wardstack groups matching records into cases for one workspace and location. The detector reads data already collected by Wardstack and has no control over monitored assets. The browser preview uses separate examples.

## Try the preview

Work directly in the **Incidents** list on the overview. Active critical rows show the latest signal and a suggested check. Select the asset for its reporting status or the incident title for impact, evidence and activity. You can also make decisions directly in notifications, workspace search and the related incidents on an asset.

The **Decision** dropdown shows the current state. Open it to see the available actions. The same dropdown is available in incident details.

| Current state | Available choices |
| --- | --- |
| Open | **Review** starts a review. **Dismiss** closes a case that needs no further work. |
| In review | **Resolve** closes a completed case. **Blocked** pauses work and keeps the incident active. |
| Blocked | **Resume review** returns the case to In review. |
| Resolved or Dismissed | Select **Reopen** in the **Closed** list to return the case to Open. |

With the **Open** or **Blocked** decision focused, press **R** to start or resume review. If you started a review by mistake, select the incident title and choose **Undo review** under **Activity**. For **Resolve**, **Dismiss** and **Blocked**, check the incident and asset in the popup, choose a reason and confirm. **Cancel** or Escape leaves the state unchanged.

When you close an incident from the list, the confirmation message offers **Reopen** for ten seconds. You can also find it later under **Closed** and select **Reopen** from its decision menu.

Search by title, ID, source or asset directly in the list header. Use **Filters** to narrow by severity or state. **Save filter** stores the search, severity and state for this browser tab when session storage is available.

Reloading resets sample decisions. **Blocked** describes the review only and has no effect on an asset or network traffic. The preview runs separately from the owner API below.

## Navigate incidents in detail

Open a case from the list in owner **Incident review**. Use **Previous incident** or **Next incident** beside **Back** to move through matching cases. The position, for example **Page 2 · 2 of 10**, follows the order when you opened that page. Direct number lookups, delivery links and bulk result links open a single case.

The console reads each case again before displaying its details. If a case has changed elsewhere, return to the list to see the latest version. Saving a decision updates the case in this review sequence. Moving to another incident discards unsaved choices. Navigation pauses while a save is pending.

**Back** or **Escape** reloads your current filtered page. Focus returns to the last incident viewed, or to a filter or search if that case has left the page.

### Cross-page incident navigation

At a page boundary the arrow takes you to the first incident on the next page or the last incident on the preceding page. The console requests the adjacent page only when you choose that arrow. It uses the same filters and checks the current case version before showing details.

If the page is empty or cannot be read, your original page remains selected. Retry the arrow or return to the list and refresh. **Back** cancels a pending page request. Page contents can change as other users work.

## Copy an incident number

In owner **Incident review**, select the copy icon or number beside the source on a row or in the case details. A check mark confirms the copy. If clipboard access fails, select the reference shown in the message and copy it manually. Keyboard users can focus the number and press **Enter** or **Space**.

Only the reference, for example `#123`, goes to the clipboard. Paste it into [incident search](#find-an-incident-by-number) to open that case in the current workspace and location. Copying leaves the incident, selection and filters unchanged.

## Find an incident by number

In the owner console, open **Incident review**, replace the search text with an incident number such as `#123`, then choose **Open**. The lookup includes all review states in the current workspace and location, even when the incident falls outside your list filters. Use a positive decimal number without leading zeros. **Open** stays disabled for incomplete or invalid numbers.

Typing a number leaves the list in place. Only **Open** requests the case. With the keyboard, press **Enter** in the field to focus **Open**, then press **Enter** again to open the case. Clear the number or press **Escape** to restore your previous search. Number lookups cannot be saved as filters.

Use **Back to search** or **Escape** from the detail view to return to the same filtered page with focus in search. Returning reloads current data, so a changed case may have left that page. Opening a case clears checked rows and closes any inline editor. If an incident is unavailable, check its number and return to search to try again.

## Keyboard navigation for incident search

In the owner console, open **Incident review**. From an incident row or a list button, press **Ctrl+/** on Windows or Linux, or **⌘+/** on Mac. This focuses search and selects its current text. Typing a new search starts at page one.

Press **Enter** in search to focus the first matching incident on the current page. Press **Enter** again to open it. If the list is loading, empty or showing an error, focus stays in search. The field shows the available key when there is room.

These shortcuts are local to the list. They pause during inline assignment, bulk review, menus, dialogs and saves. The source field, dropdowns and text composition retain their own keys. Focusing a result leaves checked rows and saved filters unchanged.

## Saved incident filters

In the owner console, open **Incident review**, set the filters and choose **Save filter** once the list loads. A shortcut appears below search, for example **Open · High · Unassigned · With failures**. You can save up to four combinations, including searches with no matches. Matching searches ignore capitalization and surrounding spaces.

Select a shortcut to restore its state, priority, type, source, search text and applicable assignment, delivery or dismissal filters. The list returns to the first page and reads current incidents and assignment counts. Applying a shortcut clears the bulk selection and closes the inline editor. A previously saved operator who is no longer eligible stays selected until you change the assignment filter.

Use **×** beside a shortcut to remove it without changing the list. **Reset filters** leaves saved shortcuts in place. They remain available when you return from another console screen during the same owner session. Reloading the tab, signing out, session expiry or replacement clears them. The console also clears shortcuts if it cannot confirm the session when you return to the tab.

Deploy the updated access service before the web bundle. The owner response from `GET /state` supplies `owner_revision` and `owner_remaining_ms` to limit the lifetime of these in-memory preferences. An older service leaves search available without saving. No migration or additional grant is required.

## Delivery failures in the incident list

In the owner console, **Delivery failed** on an incident means at least one current notification route failed. The label appears on the existing incident button in **Open**, **In review** and **Blocked**. A single failed destination is enough, even when others succeeded. The label does not change priority, selection or the decision menu.

Open the incident to [check current delivery](#delivery-status-in-incident-details) and inspect the affected route. Returning to the list reads the page again. A successful retry or a stopped escalation may clear the label without a change in the case version. Refresh to check again. An unmarked incident can still be queued, sending or waiting for a retry.

### Filter by delivery failure

In **Incident review**, choose **Open**, **In review** or **Blocked** and check **With failures** beside the search field. The list includes matching incidents from across the selected state, in priority order. Narrow the results with type, source, priority or search. Clear the checkbox to keep those filters and see all delivery outcomes.

Changing a filter starts on page one and clears the selection. **Previous** and **Next** move between matching pages. **Refresh** keeps the filters and starts again at the top. Switching to **Resolved** or **Dismissed** clears and hides the checkbox. **Reset filters** restores the default open list.

After you inspect an incident, returning to the list loads the page again and focuses its incident button. If the incident no longer matches, focus returns to **With failures**. A later page may become empty after recovery. Choose **Previous** or refresh to see earlier matches.

## Delivery status in incident details

Open an incident in the owner console. For an **Open**, **In review** or **Blocked** incident, **Current delivery** shows the latest email, webhook and escalation outcomes below the decision and assignment controls. Select **Delivery failed** beside a destination to open **Delivery history** for that route. Expand the recipients to compare individual email outcomes. The existing decision menu remains the place to start or change review.

Each failed destination shows its [failure age](notifications.md#persistent-delivery-failures) when known. **Persistent failure** means that route reached the configured threshold at the last read. Use **Refresh** in Current delivery to recheck the routes without closing history.

If the incident changed or left the active list, select **Reload incident** to read its latest state. Resolved and dismissed incidents retain access to [attempt history](notifications.md#delivery-history-by-route). A failed status lookup leaves history and review controls available. See [how current status is matched](notifications.md#current-delivery-in-incident-details).

## Dismissal reasons

In the owner console, open **Incident review** and choose **Dismissed**. Each row shows **Expected activity**, **Duplicate** or **False positive**. Open a case to see the same reason above the decision menu. Expand **Owner history** to review who made the decision and when, where those details are available.

If the current decision is missing or unrecognized, the row and detail show **Dismissal reason unavailable**. Reopening clears the label. Dismissing the case again shows the new reason. Later evidence and changes to [duplicate groups](#duplicate-incidents) preserve the dismissal reason.

Choosing **Duplicate** records a reason only. Link incidents separately. A **False positive** decision applies to this case and leaves detection rules unchanged.

Deploy the access service before the owner web bundle. The existing incident history grants and schema cover these reads. An older access service omits the reason.

### Filter by dismissal reason

In **Incident review**, select **Dismissed**. Open **All reasons** beside the search field and choose **False positive**, **Duplicate** or **Expected activity**. The filter applies across pages and works with priority, type, source and search. Choose **All reasons** to include cases with unavailable reasons and keep the other filters.

Changing the reason clears the current selection and starts at page one. **Refresh** keeps the reason and reloads from the first page. Leaving **Dismissed** clears the reason. **Reset filters** returns to the default open list.

Returning from a case reloads the list and focuses its incident button. If that case has left the page, focus returns to the reason selector. When a later page becomes empty, choose **Previous** or refresh.

## Blocked review

In **Incident review**, use the decision menu on a row or in its detail. Select **Open** and then **Start review**. In the **In review** list, choose **Blocked**. The popup requires one reason before **Block review** becomes available. Choose **Waiting for evidence**, **Waiting for approval** or **Waiting on another team**. Cancel or press Escape to leave the review unchanged.

Filter by **Blocked** to see each reason. Select **Resume review** directly on the row to return to **In review**. Resume before resolving or dismissing. Both steps appear in **Owner history** and as `incident.block` and `incident.resume` in the audit timeline. The owner console saves decisions across sessions. The dashboard resets on reload.

Blocked reviews keep collecting evidence. New matches can increase priority and advance the version while the reason remains visible. The incident stays active for normal delivery and retries. The acknowledgement deadline stays stopped. Response previews are inactive until review resumes. Blocking a review never restricts an account, device or network.

### Upgrade for blocked review

Stop affected services and [back up](recovery.md) with the installed build. Update the [migration grants](integrations.md#prepare-an-installation) on `incident_steps` and `incidents`. Run `bin/migrate` through 046 for the current build. Include the [retention upgrade](recovery.md#upgrade-to-policy-aware-retention). See the [duplicate grouping rollout](#duplicate-incidents) for the new table permissions. Migration 036 extends the decision actions and reason codes. Migration 037 extends the incident state. Both preserve existing enum positions. Follow the [assignment rollout](#scoped-assignment) for the additional grants. Deploy matching access, web, notification worker and archive builds together. Earlier workers omit blocked incidents from delivery and older archives require their matching build.

## Duplicate incidents

In **Incident review**, open an incident and expand **Link duplicate incidents**. For an existing group, use its duplicate count or primary number. Choose a suggestion or enter an incident ID and select **Compare**. Suggestions show up to four eligible cases from the 24 most recent other buckets with the same rule, rule version and source. A location-wide rule matches the same location-wide scope. The owner can also compare different rules and sources within this workspace and location.

Read the other evidence and owner history inline. Check both IDs and select the primary when both cases are independent. **Link cases** records the relationship on both incidents. Select a direct link and choose **Unlink cases** to remove it. Escape closes the comparison. A group allows one primary and up to 20 direct duplicates. To move a duplicate, unlink it first. To combine groups, move cases individually.

Both cases remain visible in their own queues. Linking leaves states, assignments, evidence, delivery and acknowledgement deadlines unchanged. Each case can close or reopen independently. **Dismiss** with reason **Duplicate** closes the selected case without changing links. No links are inferred from past dismissals.

**Rollout.** Stop affected services and back up with the installed build. Follow the [migration grants](integrations.md#prepare-an-installation) and [assignment rollout](#scoped-assignment). Apply 041 for scoped links and 042 for reciprocal decision history. Grant the access service SELECT, INSERT and DELETE on `incident_links` and update [archive permissions](recovery.md#database-access). Deploy the matching access, web and archive builds together.

## Bulk decisions

In the authenticated owner console, open **Incident review** and filter to one state. Select individual checkboxes or **Select page** for up to ten incidents. The selection covers only that page. Changing filters, navigating to another page, opening a detail or refreshing clears the selection. Press Escape in the list to clear it.

1. Choose **Decide** and select an action. Resolution, dismissal and blocking require a shared reason. Assignment and duplicate links remain individual decisions.
2. Choose **Preview**. Check the action, reason, affected sources, assignments and version of each case. Only **Ready** cases can change. **Back** changes the proposal. Closing the preview cancels it without writing decisions.
3. Confirm within two minutes. Each case commits independently. A case that changes between preview and confirmation is skipped. A successful decision keeps its own owner history, audit entry and normal escalation behavior. Closing a case clears its assignment.
4. Choose **Done** to refresh the filtered list. Check the last batch summary for skipped and uncertain results. **Review** opens the latest available case. Inspect **Owner history** before deciding again. Closing the page during a save can lose the result while some changes still commit.

The summary stays in this view until dismissed or replaced. No automatic retry runs. A lost connection or an uncertain commit requires reconciliation. Never assume that a partially successful batch rolled back.

### Bulk API

Use the same owner session, origin, JSON content type and request header as [single decisions](#owner-api). Each request is limited to 4 KiB.

- `POST /v1/incidents/preview` accepts an array of 1–10 unique decisions with string fields `id`, `version`, `action` and `reason`. Use the same action and reason for every entry. The server rejects duplicate IDs, extra fields, unsupported actions and invalid reasons. It returns ordered `items`, an expiry time and a sealed `preview` value bound to this session, origin, workspace and location. The preview is empty when no cases qualify. Keep it in memory only.
- `POST /v1/incidents/apply` accepts the nonempty preview value as a JSON string. An expired preview returns 409 before any case is attempted. Reload the preview after expiry or a change of session. Each eligible case requires a valid owner session and a matching version under lock. Applied cases advance their versions, so the same preview cannot repeat those changes.

| Item status | Meaning |
| --- | --- |
| ready | Eligible at preview. The next state is shown in `next`. |
| applied | The individual transaction committed. |
| changed | Version or transition changed. Refresh before deciding. |
| unavailable | The case is no longer available within scope. |
| ineligible | The requested action does not apply to this state. |
| not_attempted | Processing stopped before this case, for example when authorization or the request deadline expired. |
| unknown | The service could not confirm the outcome. Check history. Remaining eligible cases are skipped. |

Bulk decisions use the [assignment grants](#scoped-assignment). For the current build, follow the [duplicate grouping rollout](#duplicate-incidents). The sample dashboard and operator summaries do not offer bulk decisions.

## Scoped assignment

1. In **Operators and devices**, choose **Allow assigned summaries** for a registered operator. Verify the name and location with the owner passkey. Both inventory roles start without this permission. Granting or removing it signs the operator out.
2. In **Incident review**, use [Assign on the row](#assign-from-the-incident-list) or open the active case and choose an **Assigned operator**. Select **Assign** or **Reassign**. Choose **Unassigned** and **Clear assignment** to remove responsibility. Only the owner can change assignments. Each change increments the case version. The owner history records the actor and previous and new operator where applicable.
3. On the operator's next sign-in, **Assigned to me** shows active summaries above inventory. The operator can read incident number, type, priority, state and last signal time. Evidence, source details, other assignments, delivery data, review decisions and response previews stay owner-only. The visible view refreshes every 30 seconds.

Assignment leaves review state, acknowledgement deadlines and delivery unchanged. Closing a case clears the assignment. Reopening requires a fresh assignment. Removing permission or revoking a device makes its existing assignments inactive. The owner sees the former name and can clear or reassign the case. Granting access again, even to the same operator, never reactivates earlier assignments.

**Rollout.** Stop affected services and make a backup with the installed build. Grant the migration role the documented [table permissions](integrations.md#prepare-an-installation) including ALTER on `management_operators`, `incidents` and `incident_steps`. Apply 038 for permission generations, 039 for assignment columns and the scoped lookup index, then 040 for decision history. Grant the access service UPDATE on `assigned_operator` and `assigned_grant` in `incidents`. Keep the existing directory grants. Deploy matching access, console and archive builds. Older backups require their corresponding build before upgrading.

### Assign from the incident list

In the owner console, open **Incident review**. Choose **Assign** or **Reassign** beside an Open, In review or Blocked incident. Select an eligible operator and confirm with **Assign** or **Reassign**. To remove an active assignment, select **Unassigned** and then **Clear assignment**. An inactive assignment can be cleared directly, even when no operators are eligible.

The editor reads the selected incident and eligible operators when opened. **Cancel** or Escape closes it without saving. Opening another editor, changing pages or filters, or starting bulk selection discards the unsaved choice. Assignment controls return when you clear the bulk selection.

After a save, the console reloads the current filtered page. Focus returns to the case, or to the assignment filter if the row no longer matches. If the incident or operator permission changed, choose **Refresh incidents** and check the current assignment before trying again. If a save cannot be confirmed, check **Owner history** before repeating it.

Deploy the web bundle with the 1.49a access service. The list and detail editor use the same checks and owner history. No extra grants, migration or operator changes are needed.

### Filter by assignment

In **Incident review**, choose **Open**, **In review** or **Blocked**, then use **All assignments** to narrow the list.

| Selection | What the owner sees |
| --- | --- |
| All assignments | Every matching incident in the selected state, including active assignments. |
| Unassigned | No operator is recorded for the incident. |
| Inactive assignments | An operator is recorded, but their original permission no longer applies. The row shows the previous operator’s name. |
| A name under **Assigned to** | Incidents assigned to that operator under their current permission. An earlier assignment to the same name stays under **Inactive assignments** until the owner reassigns it. |

Combine any assignment filter with **With failures** to find incidents that also have a failed delivery. Changing the filter starts at the first page and clears any bulk selection. The filter stays selected across active states. Switching to **Resolved** or **Dismissed** clears it.

Use the [row editor](#assign-from-the-incident-list) or open the incident to assign, reassign or clear the operator. If the same person has been granted access again, select their current entry and choose **Reassign**. When you return, focus moves to the row if it still matches, or to the assignment filter if it left the list. Use **Refresh incidents** after permission changes to reload eligible operators and start from the first page. If the selected operator becomes unavailable, choose **All assignments** or another name to change the filter.

Deploy the updated access service before the web bundle. This filter uses the existing scoped assignment grants. No migration, new permission or change to the operator view is required.

### Assignment counts

Each option shows how many incidents match across all pages. For example, **All assignments (15)** might include **Unassigned (4)**, **Inactive assignments (2)** and **@sam.lee (9)**. Operators with no matching work show **(0)**.

Counts follow the selected active state, priority, type, source, search and **With failures**. Selecting an assignment changes the list and leaves the other totals visible. Changes to an incident or a bulk decision refresh the totals. The list and counts load separately, so recent activity by another user can cause a difference. Use **Refresh incidents** to reload both.

If counts are unavailable, the dropdown omits the numbers and shows a message. The owner can still use assignment filters, including operator names when the directory is available.

## Cross-source incident timeline

In the sample **Incidents** list, open an incident title and expand **Evidence timeline**. The summary shows conflicts, incomplete reports and coverage gaps. Filter to a source or select **Why linked** to see the source and event references, entity, link basis and receipt time. Selecting a different case resets the evidence filter. Case decisions remain separate.

- **INC-1048** includes a host membership record, a directory signal, a conflicting change window and related application and network context.
- **INC-1047** includes a traffic increase, a scheduled transfer and missing ownership evidence. The transfer alone cannot explain the increase.
- **INC-1038** includes a clock mismatch. The displayed order uses reported observation times. A receipt that predates its observation is marked uncertain and cannot contribute support.

The [sample correlator](../apps/web/src/caseEvidence.ts) uses explicit workspace, location, asset and incident references within a fixed UTC interval. It orders observations by time, receipt and stable reference. Repeated source and event references within a domain are rejected. Only the original trigger and explicitly supporting records count toward source agreement. Context and nearby timestamps never establish cause. The overview remains synthetic. Real intake, trusted links, clock reconciliation, source authorization and recovery exercises remain pending.

## Behavior and reviewed context

Open **Evidence timeline** on one of the five newest sample incidents. The [comparison](../apps/web/src/behaviorContext.ts) displays a five-minute observation alongside two separate sets of seven comparable intervals for the same sample asset and metric. Routine activity and planned work have independent medians. Each needs five or more complete observations. Missing readings remain unknown. A median of zero produces no ratio.

**INC-1047** reports 400 MiB against a routine median of 100 MiB and a planned transfer median of 400 MiB. Confirm the actual job before drawing conclusions. **INC-1048** illustrates a zero routine baseline and expired review. **INC-1045** lacks sufficient routine history. **INC-1044** has no complete current heartbeat count.

**Review basis** shows the source register, reference, reviewer, review time and expiry. Context is evaluated at the timeline cutoff and limited to the explicit workspace, location, asset and incident. Expired, conflicting or clock-uncertain context cannot explain away an incident. The comparison has no effect on decisions, routing or severity. External intelligence, provenance verification, precision and drift evaluation against representative workloads remain open.

## Endpoint evidence review

Open an asset in the sample dashboard or choose its name from an incident. Expand **Endpoint health and changes**. The examples include a configuration revision on `web-prod-03`, delayed reporting on `queue-04`, an overdue recovery check on `storage-02` and missing evidence on `db-replica-02`. The sample metadata is illustrative and independent of the live collector.

In **Inventory history**, the owner may open an approved `.wep` export for the selected source. The workspace, location and source are fixed. Confirm the authorized list, for example `file:1, service:2, collector:3, recovery:4`, and the maximum age in minutes (1–43,200). Up to 100 unique kind and alias pairs are supported. Approve each item with the owner before export. No remote reader, file access, inspection command, content, path or service name is required. Operators with delegated inventory roles do not have this console control.

| WEP1 record | Comma-separated ASCII fields, in order |
| --- | --- |
| Header | `WEP1`, workspace, location, source, UTC start, UTC end, `complete` or `partial`, row count |
| Observation | Kind, item alias, UTC time, baseline revision alias, observed revision alias, status, change or evidence reference alias |

Use positive unsigned decimal 64-bit aliases, `-` for missing revisions or references, UTC timestamps to seconds and a maximum file size of 1 MiB. Supply one observation per approved item. Use revision aliases from the same approved baseline register throughout the comparison. The [reader](../apps/web/src/endpointEvidence.ts) rejects unexpected or duplicate items. A missing pair stays unobserved.

- Files report `present`, `absent` or `unknown`. Services report `running`, `stopped`, `missing` or `unknown`. Omit the current revision for absent, missing or unknown states.
- Collectors report `reporting`, `delayed`, `interrupted` or `unknown`. Recovery reports `verified`, `overdue`, `failed` or `unknown`. Use `-` for both revisions in these categories.

A revision difference calls for comparison with the change register. A stable revision cannot establish service availability. Validate source provenance and recovery receipts independently. Freshness uses the review instant. Clear the file, close the panel or leave the source to discard results. Remove external copies and permissions under the approved retention and hold policy.

## Evidence preservation and custody

Use the offline [preservation and verification workflow](recovery.md#preserve-scoped-evidence) for an authorized source and closed observation window. Preserve heartbeat times or source-linked audit codes separately. The operator must confirm scope, custody, purpose, approver, disclosure and applicable holds before export. Keep the file and receipt outside the repository.

The sample timeline has no export connection. A matching receipt checks the preserved package against an independently retained reference. It cannot establish the completeness of source records or detect an earlier alteration of the live database. Use [scoped audit checkpoints](recovery.md#scoped-audit-checkpoints) for subsequent database comparisons. Continuous immutable logging remains separate work.

## Versioned response playbooks

Open **Response preview** on an eligible case. **Rehearse approvals** names the playbook and revision. Choose **Assume met** to model its prerequisite or **Simulate conflict** to stop before either review. A heartbeat recovery models one check-in, queue recovery caps one batch at 64 samples, and the sample asset watch covers 15 minutes. A scenario cannot override a missing or stale policy result. The owner preview offers only heartbeat and queue recovery for supported policy and rule versions.

The current playbooks use v2. Bump its revision when its conditions, limits or recovery guidance change. The browser binds the exercise to the definition and the case snapshot. Leaving the preview discards the exercise. Assumed capacity, fictional reviews and simulated results carry no operational authority. Separate authenticated reviewers, independent approval records and isolated recovery evidence are still required before any execution can be considered.

## Recovery verification criteria

Version 2 of each rehearsal shows fictional before and after observations. Even in the owner console these are examples, separate from the retained evidence. Pick both readings. A missing or unexpected value sends verification to **Rehearse rollback**. Recovery requires both expected observations before **Verify simulated rollback** becomes available. Recovery stays local on expiry or a lost connection. It cannot mark an incident resolved.

| Scenario | Expected observation | Recovery criteria |
| --- | --- | --- |
| Heartbeat | New heartbeat on the same agent and a closed gap | No extra request pending and original schedule intact |
| Queue | Pending count falls with no increase in refusals or quarantine | Added retries stopped and accepted history retained |
| Watch | Exactly one asset for 15 minutes and unchanged collection | Watch ended with unchanged collection |

For later acceptance, record the isolated environment, case and source references, approved policy and playbook revisions, separate reviewers, timestamps, baseline, observation and restoration evidence. Include stale evidence, lost connectivity, an incomplete recovery and an independent check after restoration. Keep the exercise open if a condition cannot be verified. Store sanitized evidence in the approved private location. The in-memory examples provide no acceptance evidence.

## Preview a response

On the sample overview select **Preview response** on a critical row. Other active cases offer **Response preview** inside incident details. Try the first two rows to compare a protected service account with a hypothetical 15-minute watch. The sample illustrates potential workflows using local examples only.

In the owner console, open **Incident review**. Search by type or filter by state, priority, rule and source. Select an incident. **Response preview** shows the policy result and any missing or incomplete evidence before expansion. Expand it to check the scope, protection checks, retained record count, case and policy versions, check time, impact, rollback limits and verification steps. **Cancel preview** or Escape discards the preview and returns focus to the originating control. Changing cases also cancels a pending read. Refresh the list if the incident changes.

### Approval rehearsal

For an eligible agent preview, select **Rehearse approvals**. After **Assume met**, review as **Ari** and **Sam**, then select **Simulate outcome** and select the [sample readings](#recovery-verification-criteria). Both reviewers are fictional. The five-minute window starts once per exercise. The displayed end time uses the browser clock. Reviews stay in memory and cannot authorize or execute a response.

The owner console reads `GET /v1/incidents?id=…` before each prerequisite choice, vote, simulation and verification result. Each check uses the current owner session and bypasses the browser cache. The case, source, rule, priority, policy, protection checks, proposal and ordered evidence must still match. A new `checked_at` alone is expected. Checks run on those actions, so the open card can still show the last snapshot between interactions. The sample dashboard makes no requests for this exercise.

| What happens | How to continue |
| --- | --- |
| A read is pending | Wait for the evidence check or select **Cancel exercise**. Another vote cannot enter while the read is pending. |
| The evidence changes, the policy becomes incompatible or the read fails or exceeds ten seconds | The exercise clears both votes and explains why. Use **Reload case** to review the latest details before starting over. Expired access returns to the sign-in flow. |
| The original deadline is reached or the clock moves backwards between checks | The votes expire. **Start again** creates a new window. |
| Verification fails or the exercise stops after simulation | While the case remains open, use **Verify simulated rollback** before restarting. This step stays local even if the last read failed. |
| You cancel the preview or leave the case | The exercise and pending read are discarded. Nothing is stored or sent for execution. |

**Test safety checks** simulates conflicts and access restrictions locally. These controls leave the case untouched.

The owner decision menu updates stored incidents. Review **Evidence** and **Owner history** before making a decision. Refresh the list if a version changes. If the reply is lost, check the history before repeating a decision.

### Response safeguards

Policy version 2 evaluates the same read-only database snapshot as the incident detail. Each result describes the evidence at lookup time. The console has no response execution, approval or rollback endpoint. Opening and cancelling previews leave case state, history, notifications, accounts and agents unchanged. No new database grants or migrations are required.

| Evidence | Proposed response | Safeguards and limits |
| --- | --- | --- |
| Reporting gap | Request a single check-in | Requires the same active enrollment and a gap still open for that source. A received heartbeat would remain in history. |
| Queue backlog | Retry one batch | Requires a fresh qualifying observation matching the active source’s last signal. The estimate is capped at the lower of 64 attempts and the reported pending count. Accepted events could not be recalled. |
| Location-wide access denials | A sign-in restriction is marked **Protected** | Denials cannot identify a single account. The installation’s sole owner and recovery access must remain available. |

Closed cases and ended gaps return **Inactive**. Unsupported rule versions, incomplete source evidence, changed enrollment for an open gap, and stale or superseded queue readings return **Unavailable**. A queue reading is stale after two minutes. A group with more than 25 matches exceeds the detail evidence limit. Account protection remains in force even when denial evidence has expired.

#### Read the checks

The owner response includes `response_preview.safeguards`. The checked time is the time of the lookup. Reopen the case to refresh a result. A **Protected** status applies to a proposed restriction. It cannot confirm that an emergency access method works.

| Field | Interpretation |
| --- | --- |
| `last_administrator` | Location-wide denials keep the sole installation owner protected. An operator grant cannot replace that owner. |
| `emergency_access` | The same policy protects recovery access even if the denial records have expired. Check recovery availability separately. |
| `service_dependencies` | Denial records cannot identify an affected account or its dependents. The owner result is `unknown`. The sample service account illustrates a known dependency using fictional data. |
| `evidence` | Describes the evidence available for this proposal at lookup time. Only `current` can support an agent rehearsal. |

The first three checks use `protected`, `unknown` and `out_of_scope`. For a scoped check-in or queue retry, **Outside scope** means the proposal leaves permissions, emergency access and service configuration unchanged. It gives no assurance about spare capacity. Review possible load separately.

Evidence is `missing` when no record remains and `partial` when counts disagree. A complete set of denial events is still `unattributed`. Other results include `inactive` for stopped reviews or an ended gap, `unsupported` for unknown policy coverage and `unconfirmed` for evidence that cannot establish the current source condition. Each agent observation needs a matching kind, event reference and timestamp. A gap needs one opening and a last heartbeat. Each queue observation needs a positive revision and at least 60 pending samples. The latest must match the current source observation and be less than two minutes old, with future observations excluded.

Deploy matching access and web builds together. Older web builds expect policy version 1 and can reject the entire case detail on a version mismatch. The updated console keeps the case available and hides the preview and rehearsal if the response is absent, incompatible or inconsistent. Use **Reload case** after correcting a mismatch. Roll back both builds together if needed. The detection rule version remains 1.

## Run detection in an isolated installation

Build the [Linux commands](integrations.md#prepare-an-installation), back up the installation and run the matching migrations. Use the same verified TLS settings as the other services. Keep database credentials separate.

| Account | Additional grants |
| --- | --- |
| wardstack_detect | SELECT on signal_gaps, heartbeats and access_audit. SELECT, INSERT and UPDATE on incidents. |
| wardstack_access | SELECT on signal_gaps and incidents. UPDATE only on state, version, closed_at, assigned_operator and assigned_grant in incidents. SELECT and INSERT on incident_steps. SELECT, INSERT and DELETE on incident_links. Apply the [notification grants](notifications.md#database-grants) so starting review or closing the incident also stops escalation. |

With the detector credential set in `WARDSTACK_DB_PASSWORD_FILE`, run one pass using `bin/detect -workspace 1 -location 1`. Substitute the authorized IDs. Add `-watch` to repeat 30 seconds after each pass. Each rule has six seconds and processes at most 100 changed groups per pass. Run another pass to continue after a backlog. Errors indicate incomplete coverage. This experimental worker does not guarantee detection after outages exceeding its lookback.

The optional `-watch -fast` mode checks for changed records every three seconds between successful full passes. It uses a shared 1.5 second budget per extra pass. A rule with more than 10,000 input rows falls back to the ordinary cadence for that interval. The preflight counts all scoped gaps and one day of denials input and heartbeats. Delayed commits can miss a fast check. The regular pass remains authoritative. This option awaits load and latency testing. Leave it disabled until measured for the installation.

## Rule decisions

| Version 1 rule | Evidence and grouping | Priority |
| --- | --- | --- |
| signal_gap | One case per detected reporting gap, keyed by source and opening time. Includes currently open gaps and openings in the last 24 hours. | High |
| access_denials | Five or more denied owner operations or enrollments in a fixed five-minute UTC window across the location. | Medium, high at ten |
| queue_backlog | An agent reports at least 60 pending samples. Group by source and UTC receipt hour. Exclude observations at least two minutes old at receipt. | Medium, high at 8,064 pending samples |

Access and backlog rules look back 24 hours. Window boundaries can split bursts. A denial group can include operator mistakes. A reporting gap can indicate planned downtime. Queue values are agent reports. Confirm the cause before taking action. No case triggers automatic containment.

Repeated evaluation keeps a single case per scope, source, rule version and time group. Additional matches raise the evidence count and can increase priority. New evidence reopens resolved cases. A dismissal applies to the current group. Recovery of a signal is evidence for the reviewer and does not automatically close the case.

## Owner API

Use the exact console origin and an active owner session. The service supplies the workspace and location. The list is live. Reload the first page after a change.

- `GET /v1/incidents` returns open cases ordered by priority then descending ID. Priority 1 is high and 2 is medium. Optional `state` values are `open`, `investigating`, `blocked`, `resolved` and `dismissed`. Optional filters include `priority` (1 or 2), positive `source`, `rule` (one code in the table above) and `q` (up to 48 printable ASCII characters, matched case-insensitively against fixed rule titles and codes). Use `limit` from 1 to 100, default 25. Continue with the returned `next` token as the only `cursor` parameter. Blocked cases include `blocked_reason` from the most recent block decision in both the list and detail.
- For a dismissed case, owner list rows and the primary detail object (`incident`) can include [`dismissal_reason`](#dismissal-reasons). Values are `expected`, `duplicate` and `false_positive`. The service checks the latest retained state decision through the current case version in the same workspace and location. It omits the field when the decision cannot establish a valid dismissal, for other states and in duplicate summaries and operator assignments.
- Use `GET /v1/incidents?state=dismissed&dismissal_reason=false_positive&limit=10` to [filter by the current dismissal reason](#filter-by-dismissal-reason) before pagination. Pass one supported code or omit the parameter for all reasons. Empty, repeated or unknown values, missing or incompatible states and combinations with `delivery`, `id` or `cursor` return HTTP 400. Continue with `GET /v1/incidents?cursor=<next>` alone. The cursor retains the reason, other filters and page size for the current owner session, workspace and location.
- Only owner list rows include the boolean `delivery_failed`. The service checks [current route failures](notifications.md#review-delivery-failures) within the same workspace, location and page read. Closed rows return false. The field carries no recipient details. Operator assignments, duplicate suggestions and incident decisions do not use it.
- Use `GET /v1/incidents?state=open&delivery=failed&limit=10` to [filter by delivery failure](#filter-by-delivery-failure) before pagination. Omit `delivery` for all outcomes. Only `failed` is accepted, and only for `open` (default), `investigating` or `blocked`. Empty, repeated or unsupported values and combinations with a closed state, `id` or `cursor` return HTTP 400. Continue with `GET /v1/incidents?cursor=<next>` alone. The cursor retains the filters and page size for this owner session, workspace and location. Each page reflects current outcomes at read time.
- `GET /v1/incidents?id=42` returns the case summary, up to 25 supporting observations and the last 50 owner decisions. The `response_preview` field contains the [policy result and safeguards](#response-safeguards) with `policy_version` set to 2 and `execution_enabled` fixed to false. An absent source indicates a location-wide rule. A partial evidence flag can mean that records aged out or exceeded the response limit. A partial history flag indicates older decisions exist. Expand **Evidence** and **Event record** to inspect a linked observation without leaving the incident. The optional `event_id` refers to the [event timeline](integrations.md#event-timeline). A reporting gap links to its opening, an access denial to its audit entry and a queue warning to its heartbeat revision. A later lookup may report expired evidence. [Related events](integrations.md#related-events) explain why other retained observations or delivery attempts match. Confidence applies to the link and leaves incident severity unchanged.
- Owner summaries include `duplicate_count` and, for members, the primary ID in `duplicate_of`. Detail returns `group` with the other members, primary first when applicable, and `suggestions`. Each contains summaries only. Fetch a second detail by ID for evidence.
- Use `GET /v1/incidents?state=open&assignment=inactive&delivery=failed` to [filter by assignment](#filter-by-assignment). Acceptable values are `unassigned` and `inactive`. Omit both `assignment` and `assignee` for all assignments. Both filters run before pagination and can be combined with the existing priority, source, rule and summary filters. An empty, repeated or unknown value, a closed state or a combination with `id`, `cursor` or `dismissal_reason` returns HTTP 400. Continue with `cursor` alone. The cursor keeps the filters for that owner session, workspace and location. Each page reads current permissions.
- Use `GET /v1/incidents?state=investigating&assignee=sam.lee&delivery=failed` to narrow the list to one current operator. Use their exact lowercase name without the display prefix `@`. The same paging, search and state rules apply. Supplying both `assignment` and `assignee` or an invalid name returns HTTP 400. A valid name with no current assignments returns an empty list. Every page checks the recorded grant against the registered operator in the same workspace and location.
- Use `GET /v1/incidents?counts=assignment&state=open&priority=1` for [assignment counts](#assignment-counts). The owner receives `unassigned`, `inactive` and an `operators` object keyed by eligible operator name, including zeros. Sum these values for **All assignments**. The query supports the same active states, `priority`, `rule`, `source`, `q` and `delivery=failed` as the list. A closed state, another count type, or combining counts with `assignment`, `assignee`, `limit`, `cursor`, `id` or `dismissal_reason` returns HTTP 400.
- Active incident details also return `candidates` with operator `name` and string `grant` pairs. The list and detail include `assignee` when set and `assignment_active` to identify stale permissions. For `assign`, send both `assignee` and `grant` from the selected candidate in addition to the four required fields. Omit both fields for every other action. A stale permission or case returns 409. Reload before retrying.
- The separate operator route `GET /v1/assignments` returns a maximum of 20 active summaries in descending ID order for the current authorized operator. When `more` is true, pass the last ID as `before`. The server obtains operator identity and scope from the session and installation.
- `POST /v1/incidents` accepts a JSON object with string fields `id`, `version`, `action` and `reason`. Use the current version, `Content-Type: application/json`, matching Origin and `X-Wardstack: 1`. A 409 means the version or transition is invalid. Reload the detail before deciding again. Each successful change commits the case, owner decision and audit entry together.

For [link decisions](#duplicate-incidents) only, include string fields `related` and `related_version` with the other case ID and its reviewed version. Send one pair at a time. Both cases must exist in scope and have the expected versions. A missing or inaccessible case returns 404. Stale versions and invalid group membership return 409. A successful link change advances both versions in one transaction and returns the requested case ID, state and new version. Both histories record the actor, reciprocal action, `related_id` and the pre-change `related_version`. Each case also gets an audit entry. After a lost reply, reload both histories before trying again.

| Action | Current state | Accepted reason | Result |
| --- | --- | --- | --- |
| add_duplicate | any | duplicate | Add the related case to this primary |
| mark_duplicate | any | duplicate | Make this case a duplicate of the related primary |
| remove_duplicate | any | distinct | Remove the related duplicate from this primary |
| unmark_duplicate | any | distinct | Detach this duplicate from the related primary |
| assign | open, investigating or blocked | assigned | Assign or replace the operator, state unchanged |
| unassign | open, investigating or blocked | cleared | Clear the assignment, state unchanged |
| investigate | open | claimed | investigating, assignment unchanged |
| block | investigating | awaiting_evidence, awaiting_approval or dependency | blocked |
| resume | blocked | resumed | investigating |
| resolve | investigating | recovered or corrected | resolved |
| dismiss | open or investigating | expected, duplicate or false_positive | dismissed |
| reopen | resolved or dismissed | review | open |

[Retention and recovery](recovery.md) covers closed cases, decisions and the shorter lifetime of raw observations. Use the original matching build to restore an older archive before applying newer migrations.
