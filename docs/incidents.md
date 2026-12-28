# Detection and incident review

Wardstack groups matching records into cases for one workspace and location. The detector reads data already collected by Wardstack and has no control over monitored assets. The browser preview uses separate examples.

## Try the preview

Work directly in the **Incidents** list on the overview. Active critical rows show the latest signal and a suggested check. Select the asset for its reporting status or the incident title for impact, evidence and activity. Notifications open the same details.

- **Assign to me** starts an investigation. The arrow beside it lets you choose a sample teammate. Select an existing assignee to transfer the case or choose **Unassigned** to return it to Open. **Undo** restores the last assignment. **Mine** shows your active investigations.
- **Resolve** appears after assignment. **Dismiss** is available on open and investigating cases. Select a reason in the row and confirm, or cancel to leave the case unchanged. Reopen a closed case from the update message or the **Resolved** or **Dismissed** list.
- **Review** marks a case for you alone. Use the check icon beside a row or **Mark page reviewed** below the list. Undo the latest batch without losing earlier marks. Neither action changes case status.
- **Filters** lets you search by title, ID, asset or assignee and narrow by severity. **Save filter** stores the search, severity and status for this browser tab when session storage is available.

Teammates and transfers are local examples. Reloading resets the decisions and personal marks. The owner API below supports only the installation owner.

## Run detection in an isolated installation

Build the [Linux commands](integrations.md#prepare-an-installation), back up the installation and run the matching migrations. Use the same verified TLS settings as the other services. Keep database credentials separate.

| Account | Additional grants |
| --- | --- |
| wardstack_detect | SELECT on signal_gaps, heartbeats and access_audit. SELECT, INSERT and UPDATE on incidents. |
| wardstack_access | SELECT on signal_gaps and incidents. UPDATE only on state, version and closed_at in incidents. SELECT and INSERT on incident_steps. |

With the detector credential set in `WARDSTACK_DB_PASSWORD_FILE`, run one pass using `bin/detect -workspace 1 -location 1`. Substitute the authorized IDs. Add `-watch` to repeat 30 seconds after each pass. Each rule has six seconds and processes at most 100 changed groups per pass. Run another pass to continue after a backlog. Errors indicate incomplete coverage. This experimental worker does not guarantee detection after outages exceeding its lookback.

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

- `GET /v1/incidents` returns open cases ordered by priority then descending ID. Priority 1 is high and 2 is medium. Optional `state` values are `open`, `investigating`, `resolved` and `dismissed`. Use `limit` from 1 to 100, default 25. Continue with the returned `next` token as the only `cursor` parameter.
- `GET /v1/incidents?id=42` returns the case summary, up to 25 supporting observations and the last 50 owner decisions. An absent source indicates a location-wide rule. A partial evidence flag can mean that records aged out or exceeded the response limit. A partial history flag indicates older decisions exist.
- `POST /v1/incidents` accepts a JSON object with string fields `id`, `version`, `action` and `reason`. Use the current version, `Content-Type: application/json`, matching Origin and `X-Wardstack: 1`. A 409 means the version or transition is invalid. Reload the detail before deciding again. Each successful change commits the case, owner decision and audit entry together.

| Action | Current state | Accepted reason | Result |
| --- | --- | --- | --- |
| investigate | open | claimed | investigating, assigned to the single installation owner |
| resolve | investigating | recovered or corrected | resolved |
| dismiss | open or investigating | expected, duplicate or false_positive | dismissed |
| reopen | resolved or dismissed | review | open |

[Retention and recovery](recovery.md) covers closed cases, decisions and the shorter lifetime of raw observations. Use the original matching build to restore an older archive before applying newer migrations.
