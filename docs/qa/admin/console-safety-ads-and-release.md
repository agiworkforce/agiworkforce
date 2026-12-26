# Console: safety queues, ads, plugins, releases and directory sync

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Trust and safety, ads, plugin moderation, releases, directory sync and workspace deletion.

## Covers

- `panel:web/security-operations-panel`
- `panel:web/content-report-queue-panel`
- `panel:web/copyright-notice-queue-panel`
- `panel:web/content-takedown-panel`
- `panel:web/support-ticket-queue-panel`
- `panel:web/ads-panel`
- `panel:web/ads-catalogue`
- `panel:web/ads-statistics`
- `web:/admin/plugins`
- `panel:web/plugin-moderation-page`
- `web:/admin/releases`
- `panel:web/release-dashboard-page`
- `web:/admin/directory-sync`
- `panel:web/directory-sync-admin-page`
- `web:/admin/workspace-deletion`
- `panel:web/workspace-deletion-page`

## Flow ADMIN-SAFETY-01: Security, reports, notices and takedown

Covers: `panel:web/security-operations-panel`, `panel:web/content-report-queue-panel`, `panel:web/copyright-notice-queue-panel`, `panel:web/content-takedown-panel`, `panel:web/support-ticket-queue-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin#safety`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: a published page of `premium` (PUBLISH-PAGE) reported once from the share page. Act on test accounts only.
- Anchors: "Security operations", "Content report queue", "Rights notices", "Public content takedown".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin#safety` | The four panels and "Data rights requests" | 40 s |
| 2 | Look at "Security operations" | "Events · 24h" and three more figures, "Recent security events", "Active alerts", "Top source IPs · 24h" and "Account control" | 20 s |
| 3 | Click "Refresh" on it | The figures reload | 20 s |
| 4 | Choose "Suspend account" in "Action" | The button reads "Suspend account" | 3 s |
| 5 | Type the account id of `lane-cli` in "Target user ID" (hint "user_…") | The id shows | 3 s |
| 6 | Type `QA` in "Audit reason" (hint "Required operational reason") | "Suspend account" is ready | 3 s |
| 7 | Click "Suspend account" | "Suspend account for" the id "?" saying every app refuses them, a web plan stops renewing, and everyone with a seat on a team they pay for loses the plan | 5 s |
| 8 | Click "Suspend account" in the question | "Applying…", then the server's line that the account is suspended | 40 s |
| 9 | Choose "Reactivate account" in "Action" | The button reads "Reactivate account" | 3 s |
| 10 | Type the account id of `lane-cli` in "Target user ID" | The id shows | 3 s |
| 11 | Type `QA` in "Audit reason" | The button is ready | 3 s |
| 12 | Click "Reactivate account" | The server's line that the account is active; no question first | 40 s |
| 13 | Look at "Content report queue" | "Awaiting review", "In review", "Past SLA", "Actioned" and the reports, each with "Claim", "Actioned", "Dismissed" | 20 s |
| 14 | Click "Claim" on the report | "Report" its id "marked in_review." | 30 s |
| 15 | Click "Actioned" with the note empty | "A reviewer note is required to action or dismiss a report." | 5 s |
| 16 | Type `QA` in "Reviewer decision note" (hint "What you decided and why") | The word shows | 3 s |
| 17 | Click "Dismissed" | "marked dismissed." | 30 s |
| 18 | Choose "Resolved" in "Queue view" (the other line is "Open") | The resolved reports | 20 s |
| 19 | Click "Refresh" on the queue | The list reloads | 20 s |
| 20 | Click the link "takedown control" | The page scrolls to "Public content takedown" | 5 s |
| 21 | Click "Waiting" under "Rights notices" | The open notices or "No notice is waiting for a decision." | 10 s |
| 22 | Click "Decided" | The decided notices or "No notice is decided yet." | 10 s |
| 23 | Look at a notice | "Decision note", "Unpublish", "Reject", "Counter-notice received"; "Retry" beside a failed read; "Show more" only past one page; BLOCKED with no notice | 5 s |
| 24 | Type the published page's link in "Public link or token" | The link shows | 3 s |
| 25 | Click "Look up" | "Looking up…", then "Kind", "Title", "Owner", "Published" | 30 s |
| 26 | Click "Unpublish" with no reason | "A reason is required; it is written to the audit log with your account and the time." | 5 s |
| 27 | Type `QA` in "Reason, recorded on the audit entry" | The word shows | 3 s |
| 28 | Click "Unpublish" | "Unpublish this published artifact?" | 5 s |
| 29 | Click "Unpublish" in the question | "Unpublishing…", then "Unpublished published artifact" with the title and owner | 40 s |
| 30 | Open `http://localhost:3000/admin#support` | "Support desk" with counts "Overdue", "New", "Unassigned", "Assigned to you", "Waiting for support", "Refund review", or "No open support cases" | 30 s |
| 31 | Click "Open the support desk" | The desk | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 33 | Loading | Open `http://localhost:3000/admin#safety` | "…" in the figures and "Loading notices", never zeros first | 40 s |
| 34 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 36 | Error | Reload | Red lines; the figures read "Unknown", and no "No content report is waiting for review." | 40 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 38 | Error | Reload | The content again | 30 s |
| 39 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 40 | Repeated press | Type `qa-token` in "Public link or token" | "Look up" is ready | 5 s |
| 41 | Repeated press | Rapid-click "Look up" | One question or one change, and the gate counts at most one request | 30 s |
| 42 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 43 | Session ends while idle | Type `qa-token` in "Public link or token" | "Look up" is ready | 5 s |
| 44 | Session ends while idle | Click "Look up" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 45 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 46 | Session ends mid-action | Open `http://localhost:3000/admin#safety` | The page | 30 s |
| 47 | Session ends mid-action | Type `qa-token` in "Public link or token" | "Look up" is ready | 5 s |
| 48 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 49 | Session ends mid-action | Click "Look up" | Nothing is changed, as the page shows after signing in | 30 s |
| 50 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 51 | Offline | Type `qa-token` in "Public link or token" | "Look up" is ready | 5 s |
| 52 | Offline | Click "Look up" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 53 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 54 | Input limits | Click "Look up" with the box empty | "Paste the public link or its token." | 5 s |
| 55 | Empty | Look at the report queue with no report | "No content report is waiting for review." | 10 s |

### Pass

Every removal asked first and named what stops working, and a failed read showed no false zero.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the reference.

### Reset

1. Reactivate `lane-cli`, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-ADS-01: Ads

Covers: `panel:web/ads-panel`, `panel:web/ads-catalogue`, `panel:web/ads-statistics`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin#features`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: make only an ad titled "QA ad". Release the kill switch at the end.
- Anchors: "Ads", "Switches", "Kill switch", "House ads", "Caps and deadlines", "Daily totals".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin#features` | "Ads" with its status line, switches and "Holdout experiment" | 40 s |
| 2 | Click "Change targeting in the flag editor" | The page scrolls to the flags | 5 s |
| 3 | Type the words shown under "Kill switch" | "Stop ads for everyone" is ready | 5 s |
| 4 | Click "Stop ads for everyone" | "Stop ads for everyone?" | 5 s |
| 5 | Click "Stop ads" | "Ads are stopped." | 30 s |
| 6 | Click "Release the kill switch" | "Release the ads kill switch?" | 5 s |
| 7 | Click "Release" | "The kill switch is released." | 30 s |
| 8 | Click "New draft" | A form "New house ad" with "Language", "Topics", "Title", "Body", "Button label", "Link on this site" (hint "/pricing"), "Image on this site (optional)", "Starts (optional)" and "Create draft" | 5 s |
| 9 | Click "Cancel" | The form is gone | 3 s |
| 10 | Click "All" | Every ad | 5 s |
| 11 | Look at an ad | "Edit" (then "Save changes"), "Record review", "Approve", "Pause", and "Review to resume" or "Resume" after a pause | 5 s |
| 12 | Click "Record review" on a draft | "Record a review of" the title "?"; BLOCKED with no ad | 5 s |
| 13 | Click "Approve" | "Approve" the title "?"; BLOCKED with no ad | 5 s |
| 14 | Click "Pause" | "Pause" the title "?"; BLOCKED with no ad | 5 s |
| 15 | Look at "Daily totals" | Two dates, "Show range", and totals or "No totals are recorded from" the dates | 10 s |
| 16 | Click "Show range" | The totals reload | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 18 | Loading | Open `http://localhost:3000/admin#features` | A spinner in the ads panel, never "Released." first | 40 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 20 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 21 | Error | Reload | "Could not load the ads controls." in red | 40 s |
| 22 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 23 | Error | Reload | The content again | 30 s |
| 24 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 25 | Repeated press | Click "New draft" | The form shows | 5 s |
| 26 | Repeated press | Rapid-click "Create draft" | One question or one change, and the gate counts at most one request | 30 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 28 | Session ends while idle | Click "New draft" | The form shows | 5 s |
| 29 | Session ends while idle | Click "Create draft" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 30 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 31 | Session ends mid-action | Open `http://localhost:3000/admin#features` | The page | 30 s |
| 32 | Session ends mid-action | Click "New draft" | The form shows | 5 s |
| 33 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 34 | Session ends mid-action | Click "Create draft" | Nothing is changed, as the page shows after signing in | 30 s |
| 35 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 36 | Offline | Click "New draft" | The form shows | 5 s |
| 37 | Offline | Click "Create draft" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 38 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 39 | Input limits | Type `https://example.com` in "Link on this site" | The words show | 3 s |
| 40 | Input limits | Click "Create draft" | A line that says what is wrong, and no ad | 10 s |
| 41 | Empty | Look at the ad list of a new server | No ad rows | 10 s |

### Pass

Ads were stopped and released only after questions.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the ad title.

### Reset

1. Release the kill switch, pause any "QA" ad, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-RELEASE-01: Plugin moderation and releases

Covers: `web:/admin/plugins`, `panel:web/plugin-moderation-page`, `web:/admin/releases`, `panel:web/release-dashboard-page`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin/plugins`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: a submission sent by a test account is needed for the queue steps; without it they are BLOCKED. Do not suspend a plugin you did not submit.
- Anchors: "Plugin moderation", "Community submissions", "Registry plugins".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin/plugins` | "Loading submissions…" and "Loading the registry…", then both lists | 40 s |
| 2 | Click the list "Show" | "Waiting for review", "Listed", "Suspended", "Not approved" | 5 s |
| 3 | Click "Review" (read as "Review" the name) | "Skills:", the scan result and the submitted files; "Close" replaces "Review" | 30 s |
| 4 | Click "Reject" | "Why it was not approved. The developer reads this." with "Send the decision" and "Cancel" | 5 s |
| 5 | Click "Cancel" | "Approve" and "Reject" again | 3 s |
| 6 | Click "Approve" | "Approve" the name "?" with "Approve and list" and "Keep reviewing" | 5 s |
| 7 | Click "Keep reviewing" | Nothing changes; the badges read "Waiting for review", "Listed", "Not approved", "Withdrawn" or "Suspended" | 3 s |
| 8 | Click "Close" | The panel closes | 3 s |
| 9 | Type `zzzz` in "Name, plugin id or publisher" | The word shows | 3 s |
| 10 | Click "Search" | "No plugin matches “zzzz”." with "Show all plugins" | 30 s |
| 11 | Click "Show all plugins" | The registry | 30 s |
| 12 | Click a plugin's row button | "Versions" with "Current", "Publish", "Deprecate", "Suspend", and "History"; badges "Draft", "In review", "Preview", "Published", "Deprecated", "Suspended" | 30 s |
| 13 | Look for "Roll back to" a version | Only with an earlier published version, else "There is no earlier published version to roll back to." | 5 s |
| 14 | Click "Deprecate" on a version | A "Reason" box; BLOCKED with no published version ("Publishing…" and "Rolling back…" show while those run) | 5 s |
| 15 | Open `http://localhost:3000/admin/releases` | "Loading the release trail", then "Serving now", "Rollback readiness", "Migration ledger", "Release audit trail" | 40 s |
| 16 | Click "Refresh" | The page reloads its figures | 30 s |
| 17 | Look for "Workflow run" | A link on events that carry one | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 19 | Loading | Open `http://localhost:3000/admin/releases` | "Loading the release trail" | 40 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 21 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 22 | Error | Reload | A red line and no sections | 40 s |
| 23 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 24 | Error | Reload | The content again | 30 s |
| 25 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 26 | Input limits | Look for a field on the releases page | There is none | 5 s |
| 27 | Empty | Look at "Migration ledger" on the local server | "No production deployment has been recorded." | 10 s |
| 28 | Repeated press | Rapid-click "Refresh" | One reload | 20 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 30 | Session ends while idle | Click "Refresh" | A red line and no sections | 30 s |
| 31 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 32 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows sign-in | 30 s |
| 33 | Session ends mid-action | Click "Refresh" | A red line or the sign-in page | 30 s |
| 34 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 35 | Offline | Click "Refresh" | "The release dashboard could not be loaded." | 20 s |
| 36 | Offline | Set up BROWSER-ONLINE | The page stays | 10 s |

### Pass

Moderation asked before anything changed for users, and the release page claimed only what it read.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the plugin and version.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-ORG-01: Directory sync and workspace deletion

Covers: `web:/admin/directory-sync`, `panel:web/directory-sync-admin-page`, `web:/admin/workspace-deletion`, `panel:web/workspace-deletion-page`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin/directory-sync`, signed in as `enterprise`, window 1280 by 800, gate on Normal.
- State: the connection is named "QA directory". Never confirm a deletion except on a workspace you made for it.
- Anchors: "Directory sync (SCIM 2.0)", "Connections", "SCIM tokens", "Group role mapping", "Recent IdP activity".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin/directory-sync` | "Loading directory sync…", then the four sections and the "SCIM base URL:" | 30 s |
| 2 | Choose "Okta" in "Provider" (the lines are "Okta", "Microsoft Entra ID", "Google Workspace", "OneLogin", "Generic SCIM 2.0") | The list shows it | 3 s |
| 3 | Type `qa-dir` in "Directory ID" | The id shows | 3 s |
| 4 | Type `QA directory` in "Display name" | The name shows | 3 s |
| 5 | Click "Add connection" | The connection is listed with "Remove" | 30 s |
| 6 | Choose it in "Connection" (first line "Select a connection") | The list shows it | 3 s |
| 7 | Type `QA token` in "Token name" | The name shows | 3 s |
| 8 | Click "Mint token" | A sign-in question, then "Copy this now, it will not be shown again" and the token | 40 s |
| 9 | Click "Revoke" | "Revoke this SCIM token?" | 5 s |
| 10 | Click "Revoke token" | "Revoked" | 30 s |
| 11 | Look at "Group role mapping" with no group | "No groups have been pushed by your identity provider yet." | 5 s |
| 12 | Look at a group's list "Role for" its name | "No mapping (member)" and roles; BLOCKED without a group from an identity provider | 5 s |
| 13 | Choose a role for a group with members | "Map" the group "to" the role "?" with "Change mapping"; BLOCKED without a group | 5 s |
| 14 | Click "Remove" on "QA directory" | "Remove this directory sync connection?" | 5 s |
| 15 | Click "Remove connection" | "Connection removed. Memberships removed: 0." with "Dismiss" | 30 s |
| 16 | Click "Dismiss" | The box is gone | 3 s |
| 17 | Open `http://localhost:3000/admin/workspace-deletion` | "Delete this workspace" with the workspace's name and members | 30 s |
| 18 | Type `wrong` in the box "Type" the name "to continue" | "Schedule deletion" stays greyed out | 3 s |
| 19 | Type the workspace's name in the box | "Schedule deletion" is ready | 3 s |
| 20 | Click "Schedule deletion" | "Schedule" the name "for deletion?" naming how many colleagues lose it, and that every member is told now and again before that date | 5 s |
| 21 | Click "Cancel" | Nothing is scheduled | 3 s |
| 22 | Look for "Cancel deletion and keep this workspace" | Only while a deletion is scheduled | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 24 | Loading | Open `http://localhost:3000/admin/directory-sync` | "Loading directory sync…", never "No directory sync connection yet." first | 40 s |
| 25 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 26 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 27 | Error | Reload | A red line, and "The connections could not be read." | 40 s |
| 28 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 29 | Error | Reload | The content again | 30 s |
| 30 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 31 | Repeated press | Type `qa-dir-2` in "Directory ID" | The id shows | 5 s |
| 32 | Repeated press | Rapid-click "Add connection" | One question or one change, and the gate counts at most one request | 30 s |
| 33 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 34 | Session ends while idle | Type `qa-dir-2` in "Directory ID" | The id shows | 5 s |
| 35 | Session ends while idle | Click "Add connection" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 36 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 37 | Session ends mid-action | Open `http://localhost:3000/admin/directory-sync` | The page | 30 s |
| 38 | Session ends mid-action | Type `qa-dir-2` in "Directory ID" | The id shows | 5 s |
| 39 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 40 | Session ends mid-action | Click "Add connection" | Nothing is changed, as the page shows after signing in | 30 s |
| 41 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 42 | Offline | Type `qa-dir-2` in "Directory ID" | The id shows | 5 s |
| 43 | Offline | Click "Add connection" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 44 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 45 | Input limits | Click "Add connection" with "Directory ID" empty | The browser asks to fill the field | 5 s |
| 46 | Empty | Look at the connections with none | "No directory sync connection yet." | 10 s |
| 47 | Error | Open `http://localhost:3000/admin/workspace-deletion` with GATE-FAILING | A red line and "Try again", not "You are not in a workspace." | 30 s |
| 48 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |

### Pass

A connection and token were made and removed after questions, and no workspace was deleted.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the connection name.

### Reset

1. Remove "QA directory", then set up GATE-NORMAL and BROWSER-ONLINE.
