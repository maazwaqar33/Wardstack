# Preview guide

From the repository root, change to `apps/web`. Use Node 24 and npm 11. Install the locked dependencies with `npm ci --ignore-scripts` and start `npm run dev`. The default port is 5173. To choose a different development port, set the shell variable `WARDSTACK_PREVIEW_PORT` before starting. No configuration file or credentials are required.

The overview shows workspace totals, **Event activity** and **Asset coverage** above the selected list. Use **Hide charts** to make room for more rows. **Show charts** restores both charts. The choice applies across security views in this browser tab when session storage is available. Select a total or coverage category to jump to the corresponding results. Use the sidebar or the bottom shortcuts on a phone to switch views. Your filters and list position stay with each view during the session. Select the current navigation item again to jump to the list.

| View | Try it with sample data |
| --- | --- |
| [Incidents](http://127.0.0.1:5173/#incidents) | Choose **Preview response** on a critical row to check impact and rollback. Press Escape to return to the incident. Use **Open** to review or dismiss it. In **In review**, choose **Blocked** and confirm a reason. Filter by **Blocked** to resume the review. |
| [Assets](http://127.0.0.1:5173/#assets) | Select **Low capacity** to see **prod-api-01** with low memory and **edge-gw-02** with low disk space. Select **CPU changes** and open **prod-api-01**. Expand **Snapshot history** to compare four and eight logical CPUs. Choose **Unknown** and open **db-replica-02** to review a reporting gap. |
| [Event explorer](http://127.0.0.1:5173/#events) | Choose **Most flagged** to see the intervals with the most flagged events. **Share** is the percentage of events flagged within that interval. Switch to **Event timeline**. Choose **Medium risk**, **Failed** and type `access denied` in the summary search to find the sample denial. Clear filters, search for source `42` and expand the opening and closure of gap `315`. Compare the high-confidence closure link with the low-confidence gap on source `58`. Expand a related record to see its evidence. Copy one event ID, paste it into **Source or event ID** and press Enter. Choose **Back to results** to restore the prior filters. The selected examples use the last hour of the fixed sample clock and never query an installation. |
| [App health](http://127.0.0.1:5173/#health) | Open a grouped error, inspect its stack, switch releases and select **Uptime checks** or **Receipt worker** for history. The [application health guide](application-health.md) explains the offline reports. |

[Response previews](incidents.md#preview-a-response) are read-only. Try **Suspicious privilege escalation** for a protected service dependency, **New administrator account** for uncertain recovery coverage and **Agent heartbeat missed** for a proposed check-in. **Delayed log delivery** shows why a stale reading cannot support a rehearsal. The [protection checks](incidents.md#response-safeguards) use fictional evidence here. Cancelling does not affect the decision or activity history. On **Agent heartbeat missed**, select **Rehearse approvals**, choose **Assume met**, review as both fictional reviewers and compare the [sample readings](incidents.md#recovery-verification-criteria). Select **Change evidence** under **Test safety checks** to see why verification stops and how to rehearse rollback. Only the [owner exercise](incidents.md#approval-rehearsal) reads fresh incident evidence.

The inventory comparison covers the latest two snapshots in a fixed 24-hour receipt window. **CPU changes** includes architecture and logical CPU count changes. **web-prod-03** has a current signal with missing CPU and memory data. **queue-04** has a stale reading. The low capacity filter includes only fresh readings with less than 10% available. All examples use a fixed sample clock until reload. Changing the event chart period leaves the inventory window unchanged. The [owner console](integrations.md#compare-linux-inventory) reads a single enrolled source separately.

In **Assets**, open **edge-gw-02** for rising queue counts, **auth-srv-01** for a possible counter reset and **web-prod-03** for missing counters. Compare the observation and receipt times on **queue-04**. Its latest observation arrived recently but was already stale. Expand **How to read these counts** for the counter definitions and comparison reference. These examples use the sample clock. See [Collector health](integrations.md#collector-health) for the owner workflow.

Compare **Approved now** with **Latest report** in the same panel. **auth-srv-01** retains readings after approval changed. **web-prod-03** lacks approved CPU and memory data. **storage-02** has a memory total without an available value. **queue-04** has stale readings and **db-replica-02** has no report. These [reading coverage](integrations.md#reading-coverage) examples use local sample data only.

Use the search field in a list header to narrow the current results. On phones, tap its magnifying glass to start typing. Workspace search, notifications, system health, settings and the tour open in a side panel. Close the panel to return to your work. Decisions in search, notifications and related incidents update the same sample case. Reloading resets the decisions.

### Review reporting history

In **Assets**, open **db-replica-02** for an open gap older than 24 hours. **queue-04** shows why a late receipt can leave a gap open. Expand **Earlier gaps** on **edge-gw-02** for previous recoveries. Compare **auth-srv-01** (certificate rotation) with **web-node-126** (access revoked). **cache-node-008** shows the ten-row limit. **prod-api-01** has no recorded gaps and **cache-node-128** has unavailable history. These examples make no requests to the [owner reporting history](integrations.md#source-reporting-history).

Select **Gap opened** on **db-replica-02** to see the last report and detection rule. On **edge-gw-02**, expand **Gap closed** to see the recovery, then compare it with **auth-srv-01** for rotation. Use **Earlier gaps** for another opening and closure. The sample [event records](integrations.md#reporting-gap-evidence) are generated locally. Their IDs are for illustration only.

### Review agent access

Open **Access reviews** in the sidebar or phone menu. The sample starts with two due agents. Source 12 has no captured heartbeat. Flag it for missing evidence and open **Flagged → History** to see the recorded decision. **Review again** captures a new example without waiting for the next interval. In **All agents**, choose a schedule for source 24 and select **Start review**.

For the [mobile emergency preview](integrations.md#mobile-emergency-access-preview), select **Mobile emergency access → Preview for 60 seconds**. Choose **Revoke sample phone** to close the view, or switch to an unregistered device. **Reset example** restores the fictional scenario only.

Expand **Account snapshots** for a separate sample workflow. Open **Pending** to inspect source 12, choose **Decision → Flag for follow-up** and open **Flagged**. Enter 24 and select **Open source** to try schedule approval. These changes stay in the sample view. The preview reads no files and runs no scheduler.

The preview keeps changes in memory until reload. It does not contact agents or the owner API. Recurring capture runs in the separate [owner installation](integrations.md#schedule-access-reviews).

### Try a delayed notification

Open the bell or **System health**. Expand **1 of 2 accepted** on INC-1048 to see the primary recipient’s acceptance and recipient 2’s scheduled retry. The separate **Private webhook** already shows **Receiver accepted**. Choose **Retry recipient 2** or wait one minute. Both views show **Relay accepted** after the simulated retry. Expand **Delivery history** to compare the webhook and email attempts. On an untouched case, the first view starts a five-minute sample escalation timer. Choose **Start review** to acknowledge the incident and stop escalation. Closing the incident pauses pending attempts. Marking notifications read does not change delivery. Reload to repeat the example. The preview sends no mail or webhook requests. The [owner delivery report](notifications.md) uses a separate installation.

### Review delivery failures

[Open the route history example](http://127.0.0.1:5173/#delivery) to start with **INC-2042** expanded. Click **Delivery failed** beside **Private webhook** to see five attempts, newest first. Choose **Escalation** in the history filter to see the rejected escalation. Choose **All recipients** to compare both with the accepted email. Closing the Notifications panel returns to the dashboard.

Open **Notifications** and expand **Delivery failure examples**. Page one shows four incidents, three with failures. Choose **With failures** to see all three matching incidents on a single page. The [summary](notifications.md#review-delivery-failures) counts one failed email recipient, two webhooks and one escalation. Expand a row for its outcomes.

| Example | What to look for |
| --- | --- |
| INC-2041 | One recipient failed while another was accepted and a third is retrying. |
| INC-2042 | The webhook and escalation failed on the same incident. Email was accepted. |
| INC-2043 | Only a webhook failed. No email was configured. |
| INC-2044 | Switch to **All incidents** to see the stopped escalation. Its prior failure is excluded. |

Compare [failure ages](notifications.md#persistent-delivery-failures) at the fixed sample time of 10:30:02 UTC on 31 December 2026. In INC-2042 the webhook has failed for 14 minutes and the escalation for 1 hour 30 minutes. Only the escalation meets the one-hour threshold. INC-2043 has attempt history but no current route timestamp, so its age is unknown. The stopped escalation in INC-2044 has no age label.

Expand **Private webhook · Attempt 5** in INC-2042 to see its [event record](notifications.md#delivery-attempt-evidence). In INC-2044, expand **Delivery history** and select **Primary and fallback**. Compare the two first attempts after numbering restarted. Their event IDs differ. The interrupted fallback has a recorded finish and an unknown delivery outcome.

Under **Incident evidence**, expand the reporting gap for source 42. **Other delivery attempts** includes the failed escalation even with the webhook filter selected. INC-2042 has more than four other attempts, so the view flags the limit. Compare the [matching rules](notifications.md#related-incident-evidence) with the backlog in INC-2041 and the denial in INC-2043. INC-2044 has other deliveries but no retained incident event. These examples use local data only.

To try [report pagination](notifications.md#delivery-report-pagination), choose **All incidents**, then **Next**. Page two has four incidents and no failures. Choose **Next** again to see INC-2049 on the final page. **Previous** returns to page two, where INC-2046 shows a successful fallback after a retry. Select **With failures** from there to return to the three matches. The demo uses four incidents per full page. The owner report allows 50.

On page two of **All incidents**, compare **This page** with the [All pages summary](notifications.md#persistent-failures-across-pages). The page has no failed routes. Across the report, one incident has a persistent failure and one has unknown timing. Choose **Oldest** to inspect the escalation on INC-2042, then **Back to report** to return to page two.

To try [direct lookup](notifications.md#delivery-lookup-by-incident-id), start on page one with **With failures** selected. Enter `INC-2047` and press Enter. Its email and webhook were both accepted. **Clear** returns to the three affected incidents on page one. Find `2049` to jump to the final page’s example, or try `9999` for an empty result.

These examples are independent of the INC-1048 retry timer. They make no delivery or owner API requests. Sample event IDs are local to this example.

## Workspace search navigation

Open **Search workspace** with Ctrl K or ⌘ K. Combine terms for an incident number, title, severity, source or asset. Assets also match their reporting state. Each result must match every term. Choose **Incidents** or **Assets** to narrow the list. The counts reflect all matches.

Each page shows up to ten results. Enter in the search box opens the first result on that page. Down Arrow moves to the first title. Up and Down move between titles across pages. Home and End on a title jump to the first and last matches. Tab reaches the separate incident decisions. The panel’s back button returns from details to the same result. Closing the panel ends this search. App health shortcuts offer a [return to results](#return-to-workspace-results).

## App health search shortcuts

Choose **App health** in [workspace search](#workspace-search-navigation) or type a term such as uptime, errors, latency, profiles, logs or reporting. Select the named destination to open the corresponding tool in App health. The issue shortcut focuses **Find issues**. The reporting, operations and release shortcuts expand their sections.

These results are shortcuts to tools. Counts reflect matching tools. Opening one keeps the time period and current deployment filters. If the sample has no data for the target, review the filter notice. Release comparison continues to use the full comparison window for the selected environment.

## Workspace incident filters

In **Search workspace → Incidents**, combine **Decision**, **Owner** and **Severity** with search terms. Decision counts use the current query, owner and severity. **Reset filters** keeps the search text. Switching result type clears the incident filters.

Use the person icon in the overview or **Assign to me** on a result or in details. Choose the selected control again to remove the assignment. Starting a review leaves ownership unchanged. The same sample assignments appear on related incidents and notifications. A reload clears assignments. These controls have no connection to live owner permissions or App health issue assignments.

## Overview ownership filters and assignment undo

In **Incidents → Filters**, choose **Yours** or **Unassigned** with any decision, severity and search text. The status counts follow these criteria. **Save filter** adds a shortcut that returns to the first matching page. Clear filters to return to Active, or choose **Show all cases** from an empty result to include closed cases.

After assigning or releasing a sample incident, **Undo** in the overview or workspace incident results reverses the most recent ownership change. The incident ID identifies the affected case even when it drops out of the list. Undo leaves decisions and other owners unchanged.

Saved filters use tab session storage when available. Reloading resets sample assignments and undo, so a saved **Yours** filter may start empty. No ownership change is sent to a service.

## Saved workspace searches

Open **Search workspace**, enter a query or choose a result type, then choose **Save search**. Select a saved shortcut to run it again on the first page. Incident shortcuts include decision, severity and owner. Counts and matches follow the current sample. Select the × beside a shortcut to remove it without clearing the active filters.

Up to eight searches fit in a tab. Repeated criteria ignore case and extra spaces. Only explicitly saved criteria go to session storage. If storage is unavailable, shortcuts stay in memory until reload. Keep private data out of search text. Sample assignments reset on reload, so an ownership filter can reopen with no matches.

## Workspace search shortcuts

After saving a workspace search, open the bookmark beside **Search workspace**. Each shortcut shows its current match count, including zero. Use the arrow keys and Enter or select a row to open its first page. The count includes every page. Changes to sample assignments and incident decisions affect the next count.

The button appears only when a shortcut exists and the sample is available. Remove shortcuts inside Search workspace.

## Return to workspace results

After opening an App health tool from Search workspace, choose **Back to results** in the header or press Ctrl K or ⌘ K. The same query and page reopen, with focus on the shortcut you used. If that row moved, focus returns to the search field. Clear the query to start a new search.

The return point lasts for this visit to App health. Opening a saved search replaces it. Leaving App health, switching to an unavailable data state or reloading clears it. The return point never enters browser history or saved searches.

## Interface conventions

Use the same workspace navigation, summary totals, list header, typography and focus styles for new views. Place the list beneath the charts with its most useful filters in the header. Keep secondary controls under **Filters**. Use the shared decision dropdown for each incident. Pair each action color with an icon and a text label. Keep the row stable while the menu is open. Show the incident name, ID and asset in a confirmation dialog for resolution and dismissal. Use the shared details panel for evidence and history. Preserve keyboard access, mobile controls and the originating list when opening and closing details.

## Keyboard navigation

| Keyboard shortcut | Action |
| --- | --- |
| Ctrl K or ⌘ K | Search the sample workspace |
| Ctrl / or ⌘ / | Focus the current list search, including Find issues in App health |
| Enter in workspace search | Open the first result on the current page |
| Enter or Down Arrow on a decision | Open the dropdown. Use Up and Down to select an action, then press Enter. |
| R on an Open or Blocked decision | Start or resume review from the focused button or its open menu |
| Ctrl Z or ⌘ Z on a newly started review | Undo the review while its decision control has focus |
| Escape | Cancel the current choice or confirmation. Press again to close the details panel. |

For an offline demonstration, prepare the build on a connected development machine with `npm run build`. Transfer only the generated `dist` directory including its notices. Serve it at the root of an existing loopback HTTP server. Opening the HTML file directly can prevent modules from loading. The application needs no external assets. A server using precompressed files must negotiate Brotli and send the correct content type, Content-Encoding and Vary headers.

If the port is busy, change the development port or stop the earlier preview you started. If navigation fails after rebuilding, reload the browser to pick up the new asset names. For a disconnected or empty workspace, choose **Load sample data**. The preview intentionally has no live refresh feed. Try the [incident review workflow](incidents.md#try-the-preview) with the bundled cases.

To update, stop the server, review changes, reinstall from the lockfile and rebuild. To remove the preview, stop the server, clear site data for the local origin and remove the local build and dependencies when no longer needed. There is no service or database to uninstall.

Native Linux packages, Compose deployments, signed offline installers and upgrades are planned. No production install procedure has been validated.
