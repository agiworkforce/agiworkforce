# Workspace console: people, roles, policy, sharing, identity and audit

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-27

The console an owner or admin of a team workspace uses. Models, data and money are in `workspace/console-data-models-and-spend.md`; seats and invitations in `workspace/team-section.md`.

## Covers

- `web:/workspace`
- `web:/workspace/people`
- `web:/workspace/roles`
- `panel:web/workspace-console-shell`
- `panel:web/workspace-console-nav`
- `panel:web/back-to-chat-row`
- `panel:web/workspace-posture-overview`
- `panel:web/workspace-roles`
- `web:/workspace/policy`
- `panel:web/workspace-policy-section`
- `panel:web/workspace-feature-controls`
- `panel:web/workspace-policy-diagnostics`
- `panel:web/workspace-tool-approvals`
- `web:/workspace/identity`
- `panel:web/workspace-identity-panels`
- `web:/workspace/sharing`
- `web:/workspace/audit`
- `panel:web/workspace-audit-section`
- `panel:web/workspace-support-access`
- `panel:web/audit-log-panel`
- `panel:web/workspace-audit-streaming`

## Flow WORKSPACE-PEOPLE-01: The console, the overview and who gets in

Covers: `web:/workspace`, `web:/workspace/people`, `panel:web/workspace-console-shell`, `panel:web/workspace-console-nav`, `panel:web/back-to-chat-row`, `panel:web/workspace-posture-overview`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace`, signed in as `team` (Set up SIGN-IN team), window 1280 by 800, gate on Normal.
- State: the seeded workspace with `team` and `team-member`. Change nothing on the Members page in this flow. Steps 31 to 33 need a custom role made and given as WORKSPACE-PEOPLE-02 does, and taken back after.
- Anchors: a left column headed "Workspace" with "Overview", "Members", "Roles", "Identity", "Policy", "Models", "Connectors", "Code", "MCP servers", "Plugins", "Sharing", "Audit", "Data", "Usage", "Billing".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace` | The workspace's name as the title, then "Read live from this workspace's configuration on" with a date and time | 30 s |
| 2 | Look at a row of a group | A sign without colour or circle at its left (read aloud "Configured", "Needs attention" or "Not configured"), its name, its value, one badge of "Enforced", "Stated position" and "Not configured", and a line that explains it | 5 s |
| 3 | Hover the badge "Enforced" | The tip "Checked on the server for every client." | 3 s |
| 4 | Look at "Recommended" | Each recommendation has a title, a line and one button; the card is absent when there is none | 5 s |
| 5 | Scroll to the bottom | The note that starts "Stated position" means the value is recorded | 5 s |
| 6 | Click "Members" in the column | The title "Members" with `team` and `team-member`; the column marks "Members" | 20 s |
| 7 | Click "Overview" in the column | The overview again; the row above it holds "Chat" at every window size | 20 s |
| 8 | Set up PHONE-WIDTH | A top bar "Chat" with a left arrow, and a box "Administration" that shows "Overview" (read aloud as "Workspace administration, current page: Overview") | 10 s |
| 9 | Click the box "Administration" | The list of pages opens under it | 3 s |
| 10 | Click "Members" in the list | The list closes and the box shows "Members" | 20 s |
| 11 | Click "Chat" in the top bar | The chat ("Back to chat") | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 13 | Loading | Open `http://localhost:3000/workspace` | Two grey pulsing cards before the content | 40 s |
| 14 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 15 | Repeated press | Rapid-click "Members" in the column | The Members page once | 20 s |
| 16 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 17 | Session ends while idle | Reload | A sign-in page | 30 s |
| 18 | Session ends mid-action | Set up SIGN-IN team | The chat or the console, signed in | 60 s |
| 19 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it; the console has not saved anything | 40 s |
| 20 | Session ends mid-action | Click "Roles" in the column | A sign-in page, at the latest after a reload | 30 s |
| 21 | Input limits | Open `http://localhost:3000/workspace/<b>` | A not-found page inside the site | 20 s |
| 22 | Empty | Open `http://localhost:3000/workspace` as `free` | "No workspace selected" with the button "Open workspace settings" | 30 s |
| 23 | Error | Open `http://localhost:3000/workspace` as `team-member` | "You do not administer this workspace", your role in quotes, and "Back to chat" | 30 s |
| 24 | Error | Open `http://localhost:3000/workspace` as `team` with GATE-FAILING | "We could not load your workspace posture" with "Try again" | 40 s |
| 25 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 26 | Error | Click "Try again" | The overview | 30 s |
| 27 | Error | Look for "Workspace administration is temporarily unavailable" | BLOCKED: it shows only when the server cannot read the database; its button is "Retry" | 5 s |
| 28 | Offline | Set up BROWSER-OFFLINE | The page on screen stays | 10 s |
| 29 | Offline | Set up BROWSER-ONLINE | The page on screen stays | 10 s |
| 30 | Refresh | Reload | The same page, with a newer date in "Read live" | 30 s |
| 31 | Error | Open `http://localhost:3000/workspace` as `team-member` holding a role with only "Read the audit trail and usage" | The overview with the values `team` sees, and only "Overview", "Audit" and "Data" in the column | 60 s |
| 32 | Error | Open `http://localhost:3000/workspace` as `team-member` holding a role with only "See the contract and invoices" | The Usage page with the totals `team` sees, and only "Usage" and "Billing" in the column | 60 s |
| 33 | Error | Look at the settings of `team-member` while the role is held | The row "Workspace administration" is there, and gone once the role is taken back | 30 s |

### Pass

Only an owner, an admin or someone whose custom role opens a page saw the console, and a failed read said so and offered another try.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the page address.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.

## Flow WORKSPACE-PEOPLE-02: Roles and groups

Covers: `web:/workspace/roles`, `panel:web/workspace-roles`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/roles`, signed in as `team`, window 1280 by 800, gate on Normal.
- State: make only roles and groups whose names start with "QA". Changing who holds a role asks you to sign in again: the code is `424242`.
- Anchors: the cards "Roles", "Additional roles" and "Groups".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace/roles` | "Loading roles…", then the three cards, with built-in roles marked "Built in" and the link "How roles and groups work" | 30 s |
| 2 | Click "New role" | Fields "Role name" and "Description", tick boxes under "Permissions. You can only grant what your own role holds.", "Create role" and "Cancel" | 5 s |
| 3 | Type `QA role` in "Role name" | "Create role" is no longer greyed out | 3 s |
| 4 | Click "Create role" | "Saving…", then "QA role" in the list with "Edit" and "Delete" | 30 s |
| 5 | Click "Edit" on "QA role" | The same form filled in, with "Save role" | 5 s |
| 6 | Click one more tick box | The box is ticked | 2 s |
| 7 | Click "Save role" | The new permission is in the line under "QA role"; a sign-in question may come first | 30 s |
| 8 | Click the box "New group name" | The cursor is in it | 2 s |
| 9 | Type `QA group` | "Create group" is no longer greyed out | 2 s |
| 10 | Click "Create group" | "QA group" is listed with "0 members" and the box is empty again | 30 s |
| 11 | Click the box "Name of QA group" | The cursor is in it | 2 s |
| 12 | Type ` two` at the end | "Rename" is no longer greyed out | 3 s |
| 13 | Click "Rename" | The group is listed as "QA group two" | 30 s |
| 14 | Click `team-member` in the list "Members" of the group | The line is selected and "Save group" appears | 3 s |
| 15 | Click "Save group" | The group reads "1 member" | 30 s |
| 16 | Click the tick "QA role" under the group | "Save group" appears | 3 s |
| 17 | Click "Save group" | The tick stays after the button goes away | 30 s |
| 18 | Click `team` in the list "Members" of the group | Only `team` is selected | 3 s |
| 19 | Click "Save group" | The question "Remove" with the name of `team-member` "from QA group two?", saying the roles and exceptions they lose | 5 s |
| 20 | Click "Cancel" | The question is gone and nothing was saved | 5 s |
| 21 | Reload | `team-member` is still the only selected member | 30 s |
| 22 | Click the tick "QA role" under `team-member` in "Additional roles" | "Save roles" appears under that person | 3 s |
| 23 | Click the same tick again | "Save roles" is gone | 3 s |
| 24 | Click the tick "QA role" again | "Save roles" appears | 3 s |
| 25 | Look for "Discard changes" | It shows only after another window saved the same roles meanwhile, with "These changed elsewhere while you were editing."; here it is absent | 3 s |
| 26 | Click "Save roles" | The tick stays and the button goes away; a sign-in question may come first | 40 s |
| 27 | Look at "QA role" in "Roles" | "Held by 1 member and 1 directory group." with "Take it off them before deleting it", and "Delete" greyed out | 5 s |
| 28 | Click "Delete" on "QA group two" | "Delete QA group two?" with "Its members lose the roles and policy exceptions they held through this group on their next request. The members stay in the workspace." | 5 s |
| 29 | Click "Delete group" | The group is gone | 30 s |
| 30 | Click the tick "QA role" under `team-member` | "Save roles" appears | 3 s |
| 31 | Click "Save roles" | The button goes away | 40 s |
| 32 | Click "Delete" on "QA role" | "Delete the QA role role?" with "Nobody holds QA role, so no one loses access." | 5 s |
| 33 | Click "Delete role" | "QA role" is gone | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 35 | Loading | Reload | "Loading roles…", never "No additional roles" first | 40 s |
| 36 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 37 | Repeated press | Click "New role" | The empty form | 5 s |
| 38 | Repeated press | Type `QA rapid` in "Role name" | "Create role" is ready | 3 s |
| 39 | Repeated press | Rapid-click "Create role" | One "QA rapid" in the list, and the gate counts one request | 30 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 41 | Session ends while idle | Click "Delete" on "QA rapid" | "Delete the QA rapid role?" | 5 s |
| 42 | Session ends while idle | Click "Delete role" | "Your session has expired. Sign in again to continue." in red; the role is still there after signing in | 30 s |
| 43 | Session ends mid-action | Set up SIGN-IN team | Signed in, on the Roles page | 60 s |
| 44 | Session ends mid-action | Click "New role" | The empty form | 5 s |
| 45 | Session ends mid-action | Type `QA half` in "Role name" | "Create role" is ready | 3 s |
| 46 | Session ends mid-action | Set up SESSION-END | The form is still filled or the tab has moved to sign-in | 30 s |
| 47 | Session ends mid-action | Click "Create role" | No "QA half" role exists after signing in again | 30 s |
| 48 | Input limits | Click "New role" | The form, with "Create role" greyed out | 5 s |
| 49 | Input limits | Type `   ` in "Role name" | "Create role" stays greyed out | 3 s |
| 50 | Input limits | Type 90 letters in "Role name" | The field stops at 80 characters | 10 s |
| 51 | Input limits | Clear "Role name" | The field is empty | 3 s |
| 52 | Input limits | Type `QA <b>سلام😀` in "Role name" | The characters show as typed | 3 s |
| 53 | Input limits | Click "Cancel" | The form is gone and no role was made | 3 s |
| 54 | Empty | Look at "Additional roles" for a person with no extra role as an admin who may only read roles | "No additional roles"; BLOCKED with the seeded accounts, which are owners | 5 s |
| 55 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 56 | Error | Reload | A red error line with "Try again", and no empty list of roles | 40 s |
| 57 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 58 | Error | Click "Try again" | The three cards | 30 s |
| 59 | Error | Look for "The groups could not be loaded, so none are listed here." | BLOCKED: the gate cannot fail only the groups; a test covers it | 5 s |
| 60 | Offline | Set up BROWSER-OFFLINE | The page on screen stays | 10 s |
| 61 | Offline | Click "New role" | The empty form | 3 s |
| 62 | Offline | Type `QA offline` in "Role name" | "Create role" is ready | 3 s |
| 63 | Offline | Click "Create role" | The button reads "Saving…" and nothing is added | 10 s |
| 64 | Offline | Set up BROWSER-ONLINE | One "QA offline" role appears by itself | 30 s |
| 65 | Refresh | Reload | The same roles and groups, no half-typed form | 30 s |

### Pass

Roles and groups were made, given, taken back and deleted, and taking a member out of a group asked first and named them.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the role or group name.

### Reset

1. Delete every "QA" role and group, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow WORKSPACE-POLICY-01: The workspace policy

Covers: `web:/workspace/policy`, `panel:web/workspace-policy-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/policy`, signed in as `team`, window 1280 by 800, gate on Normal.
- State: write down every value before changing it; Reset puts each back. Never save with "Enforce the retention window" on.
- Anchors: "Workspace policy" with "These rules bind every member of this workspace. Personal accounts are unaffected.".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace/policy` | "Loading workspace policy…", then the form; before the first save it says "No policy yet, so nothing is restricted." and the button reads "Apply policy" | 30 s |
| 2 | Look at "Allowed privacy modes" | "Local", "Your own keys" and "Cloud", each with a line, then the list "Default privacy mode" | 5 s |
| 3 | Look at "Apps that may reach the cloud" | "Web", "Desktop", "Mobile", "CLI", "VS Code", "Chrome extension" | 5 s |
| 4 | Look at the switches | "Allow Cloud compute", "Require a preview before Local moves to your own keys", "Allow public sharing", "Allow memory", "Follow each member's product analytics choice", "Allow audit export", "Enforce the retention window", "Require multi-factor authentication", "Require zero data retention providers" | 5 s |
| 5 | Look at the numbers | "Retention window in days" and "Monthly spend cap in credits" with "No cap" | 5 s |
| 6 | Click the list "Secret handling" | "Warn", "Redact" and "Block" | 5 s |
| 7 | Click "Redact" | The line under the title reads "The secret is removed from the message before it is sent" | 3 s |
| 8 | Click "Allow memory" | The line reads "Off for every member of this workspace." and "Save policy" is ready | 3 s |
| 9 | Click "Save policy" | "Saving…", then the toast "Workspace policy saved" and "Last changed" with now | 30 s |
| 10 | Switch to the second browser as `team-member` | Its Settings show that the workspace does not allow memory | 40 s |
| 11 | Click "Allow memory" in the first browser | The switch is on | 3 s |
| 12 | Click "Save policy" | The toast "Workspace policy saved" | 30 s |
| 13 | Click the box "Add an IP address or CIDR block" | The cursor is in it, with the hint "203.0.113.0/24" | 3 s |
| 14 | Type `203.0.113.0/24` and a comma | A chip with that block | 5 s |
| 15 | Click the x on the chip | The chip is gone | 3 s |
| 16 | Click the switch "Enforce the retention window" | A red box "Saving this starts permanently deleting workspace conversations older than" the number of days | 3 s |
| 17 | Click "Save policy" | The question "Permanently delete chats idle for" the number "days?" with "Deleted chats cannot be recovered." | 5 s |
| 18 | Click "Cancel" | Nothing is saved and the switch is still on | 3 s |
| 19 | Click the switch "Enforce the retention window" | The red box is gone | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 21 | Loading | Reload | "Loading workspace policy…", never a form with default values first | 40 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 23 | Repeated press | Click "Allow public sharing" | "Save policy" is ready | 3 s |
| 24 | Repeated press | Rapid-click "Save policy" | One toast, and the gate counts one request | 30 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 26 | Session ends while idle | Click "Allow public sharing" | The switch moves | 3 s |
| 27 | Session ends while idle | Click "Save policy" | A toast with "Your session has expired. Sign in again to continue." and nothing saved | 30 s |
| 28 | Session ends mid-action | Set up SIGN-IN team | Signed in, on the Policy page | 60 s |
| 29 | Session ends mid-action | Click "Allow public sharing" | "Save policy" is ready | 3 s |
| 30 | Session ends mid-action | Click "Audit" in the column | "Your changes to the workspace policy have not been saved. If you leave now, they will be lost." | 10 s |
| 31 | Session ends mid-action | Click the button that stays | The Policy page with your change | 5 s |
| 32 | Session ends mid-action | Click "Allow public sharing" back | "Save policy" is greyed out | 3 s |
| 33 | Input limits | Click the tick of the default mode under "Allowed privacy modes" | A red line "The default privacy mode must be one of the allowed modes." and "Save policy" greyed out | 5 s |
| 34 | Input limits | Reload | The saved modes | 30 s |
| 35 | Input limits | Click the tick "Web" off | "Save policy" is ready | 3 s |
| 36 | Input limits | Click the tick "Desktop" off | "Save policy" is ready | 3 s |
| 37 | Input limits | Click the tick "Mobile" off | "Allow at least one app surface." and "Save policy" greyed out | 3 s |
| 38 | Input limits | Clear "Retention window in days" | The old number stays in the field | 3 s |
| 39 | Input limits | Type `0` in "Monthly spend cap in credits" | The field stays empty, which means "No cap" | 3 s |
| 40 | Input limits | Type `<b>` in the IP box and a comma | "Enter an IP address or CIDR block, such as 203.0.113.0/24." and no chip | 5 s |
| 41 | Empty | Look at the IP list with no entry | "Empty. Members may sign in to this workspace from any address." | 5 s |
| 42 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 43 | Error | Reload | "Workspace policy could not be loaded." with "Try again" | 40 s |
| 44 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 45 | Error | Click "Try again" | The form | 30 s |
| 46 | Offline | Set up BROWSER-OFFLINE | The form stays | 10 s |
| 47 | Offline | Click "Allow public sharing" | "Save policy" is ready | 3 s |
| 48 | Offline | Click "Save policy" | The button reads "Saving…" and nothing is saved | 10 s |
| 49 | Offline | Set up BROWSER-ONLINE | One toast "Workspace policy saved" without another press | 30 s |
| 50 | Refresh | Reload | The saved values; put each back to your notes | 30 s |

### Pass

A saved rule bound the member, impossible choices were refused in words, turning deletion on asked first, and leaving warned.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the switch and the member's view.

### Reset

1. Restore every noted value, remove IP entries, save, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow WORKSPACE-POLICY-02: Features, tools without asking, exceptions and why something is off

Covers: `panel:web/workspace-feature-controls`, `panel:web/workspace-policy-diagnostics`, `panel:web/workspace-tool-approvals`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/policy`, signed in as `team`, after the policy was saved once, window 1280 by 800.
- State: exceptions are written only for `team-member`.
- Anchors: below the policy, "Features and defaults", "Running tools without asking", "Exceptions" and "Explain a member's policy".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Features and defaults" | One switch "Allow" and the feature's name for each feature, the lists "Default model" ("Auto") and "Highest reasoning level" ("No limit"), and a countries box "US, DE" | 10 s |
| 2 | Click the switch of one feature off | "Save features and defaults" is ready | 3 s |
| 3 | Click "Save features and defaults" | "Saving…", then "Workspace policy saved" | 30 s |
| 4 | Click the same switch on | The button is ready | 3 s |
| 5 | Click "Save features and defaults" | "Workspace policy saved" | 30 s |
| 6 | Type `USA` in the countries box | "Use two-letter country codes separated by spaces or commas." and the button greyed out | 5 s |
| 7 | Clear the countries box | The message is gone | 3 s |
| 8 | Click "Allow members to run actions without asking" | "Save" under it is ready | 3 s |
| 9 | Click "Save" | "Workspace policy saved" | 30 s |
| 10 | Click the switch again | "Save" is ready | 3 s |
| 11 | Click "Save" | "Workspace policy saved" | 30 s |
| 12 | Choose "A person" in "Exception applies to" | The second list holds people | 3 s |
| 13 | Choose `team-member` in "Who the exception applies to" (first line "Choose…") | The name is shown | 3 s |
| 14 | Choose "Off" for one feature instead of "Workspace default" (the other line is "On") | "Save exception" is ready | 3 s |
| 15 | Click "Save exception" | The exception is listed with the person, the feature "off" and "Remove" | 30 s |
| 16 | Choose `team-member` in "Member" under "Explain a member's policy" | "Explain" is ready | 3 s |
| 17 | Choose "Web app" in "From" (first line "No request") | The list shows "Web app" | 3 s |
| 18 | Look at the lines of "From" | "Web app", "Desktop app", "Mobile app", "CLI", "VS Code extension", "Chrome extension", "API" | 5 s |
| 19 | Choose the feature of the exception in "Feature to check (optional)" (first line "No request, show the policy only") | The list shows it | 3 s |
| 20 | Type `US` in "Country code (optional)" | The box shows US | 3 s |
| 21 | Click "Explain" | "Refused." with the reason, "Policy revision" and a number, and the rule named beside "A person" and the name | 20 s |
| 22 | Click "Remove" on the exception | "Remove this exception?" saying who goes back to the defaults | 5 s |
| 23 | Click "Remove exception" | The exception is gone | 20 s |
| 24 | Look for "A directory group" and "A role" in "Exception applies to" | Both lines, each filling the second list | 5 s |
| 25 | Look for "Clear country restriction" | Only shown when a stored restriction allows no country; BLOCKED on a new workspace | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 27 | Loading | Reload | "Loading workspace policy…" and no switches under it | 40 s |
| 28 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 29 | Repeated press | Choose `team-member` in "Who the exception applies to" | The name is shown | 3 s |
| 30 | Repeated press | Choose "Off" for one feature | "Save exception" is ready | 3 s |
| 31 | Repeated press | Rapid-click "Save exception" | One exception, and the gate counts one request | 30 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 33 | Session ends while idle | Click "Explain" | A red line with "Your session has expired. Sign in again to continue." | 30 s |
| 34 | Session ends mid-action | Set up SIGN-IN team | Signed in, on the Policy page | 60 s |
| 35 | Session ends mid-action | Click "Remove" on the exception | "Remove this exception?" | 5 s |
| 36 | Session ends mid-action | Set up SESSION-END | The question is open or the tab moved to sign-in | 30 s |
| 37 | Session ends mid-action | Click "Remove exception" | The exception is still there after signing in | 30 s |
| 38 | Input limits | Type `ZZZ` in "Country code (optional)" | The field keeps "ZZ" | 5 s |
| 39 | Empty | Look at "Exceptions" with none | No list, only the two lists and the fields to add one | 5 s |
| 40 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 3 s |
| 41 | Error | Click "Save features and defaults" after one change | "Workspace policy saved": the app tries a second time by itself | 30 s |
| 42 | Error | Look for "The exceptions could not be loaded, so none are listed here." | BLOCKED: the gate cannot fail only the exceptions; a test covers it | 5 s |
| 43 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 44 | Offline | Click "Save exception" after choosing a person and "Off" | "Saving…" and no new line | 10 s |
| 45 | Offline | Set up BROWSER-ONLINE | The exception appears once | 30 s |
| 46 | Refresh | Reload | The saved switches and exceptions, empty exception fields | 30 s |
| 47 | Empty | Look for a line ending "(retired)" or "(not available)" in "Default model" | BLOCKED: it shows only when the saved default model has been retired or is not offered now; a feature still saves, and "Auto" can be chosen | 5 s |

### Pass

A feature and an exception changed what the member may do, and the explanation named the rule.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the feature and the person.

### Reset

1. Remove every exception, put the switches back, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow WORKSPACE-AUDIT-01: Identity, sharing and the audit trail

Covers: `web:/workspace/identity`, `panel:web/workspace-identity-panels`, `web:/workspace/sharing`, `web:/workspace/audit`, `panel:web/workspace-audit-section`, `panel:web/workspace-support-access`, `panel:web/audit-log-panel`, `panel:web/workspace-audit-streaming`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/audit`, signed in as `team`, window 1280 by 800, gate on Normal.
- State: run WORKSPACE-PEOPLE-02 first so events exist. Streaming goes only to `https://example.com/qa`. Workspace API keys on this page are tested in `workspace/console-data-models-and-spend.md`.
- Anchors: "Audit trail" with three filters, "Export JSONL" and the columns "When", "Actor", "Action", "Resource", "Surface", "Outcome"; "Support access"; "SIEM streaming".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace/identity` as `enterprise` | "Loading identity configuration…", then single sign-on, "Directory sync (SCIM 2.0)", "Service principals", "What deprovisioning does" and "Not yet available" | 30 s |
| 2 | Open `http://localhost:3000/workspace/sharing` | "Sharing" with "Shared projects" ("Nothing is shared yet."), "Shared artifacts" ("No artifacts are shared yet."), "Shared conversations" and the shared connectors | 30 s |
| 3 | Open `http://localhost:3000/workspace/audit` | The table, newest first; "Actor" shows a member's name, and an id for somebody who is not a member; a step of staff access reads "Support access" by "AGI Workforce support" | 30 s |
| 4 | Click "Filter by action" | "All actions" and the actions that exist | 5 s |
| 5 | Choose one action | Only rows of that action, and "Clear filters" appears | 10 s |
| 6 | Choose "denied" in "Filter by outcome" (first line "All outcomes") | Only denied rows, or "No events match these filters" with "Choose other filters or clear them."; write which | 10 s |
| 7 | Choose "critical" in "Filter by severity" (first line "All severities") | The list narrows | 10 s |
| 8 | Click "Clear filters" | All rows again | 10 s |
| 9 | Look at "Support access" under the trail | "No support access yet", or each step newest first: who ("AGI Workforce support"), what (asked, approved until a time, turned down, ended, read), "Purpose:", "Data:", "Reason:" and the time; an approval whose time is over also says "The access ended by itself", whatever the clock of this computer says, until the log has that step of its own; no account id, no name, no ticket; "Show older" ("Loading…" while it reads) when there are more than 20 | 10 s |
| 10 | Click "Export JSONL" | A file with the extension jsonl downloads | 30 s |
| 11 | Click the box "Audit destination endpoint" under "SIEM streaming" | The cursor is in it, with the hint "https://" | 3 s |
| 12 | Type `https://example.com/qa` | "Start streaming" is ready | 3 s |
| 13 | Click "Start streaming" | "Saving…", then "Copy the signing secret now" with the secret and "Copy secret" | 30 s |
| 14 | Click "Copy secret" | The button reads "Copied" | 5 s |
| 15 | Click "I have stored it" | The secret is gone and is not shown again | 5 s |
| 16 | Look at the destination | The address, "Last delivered Never" at first, "Secret" and its first characters, and "Waiting for events" | 5 s |
| 17 | Click "Pause delivery" | The state reads "Paused" and the button "Resume delivery" | 20 s |
| 18 | Click "Resume delivery" | The button reads "Pause delivery" | 20 s |
| 19 | Click "Change endpoint" | The address box and "Save endpoint" appear | 3 s |
| 20 | Type `https://example.com/qa2` | "Save endpoint" is ready | 3 s |
| 21 | Click "Save endpoint" | "Replace the endpoint and its signing secret?" with "Save and rotate" and "Keep current" | 5 s |
| 22 | Click "Keep current" | The old address stays | 5 s |
| 23 | Click "Rotate secret" | "Rotate the signing secret?" naming the address | 5 s |
| 24 | Click "Keep secret" | Nothing changes | 3 s |
| 25 | Click "Remove" | "Stop streaming the audit trail?" with "Remove destination" and "Keep streaming" | 5 s |
| 26 | Click "Remove destination" | "No destination" with the address box | 20 s |
| 27 | Open `http://localhost:3000/chat` | The chat | 20 s |
| 28 | Open `http://localhost:3000/settings/security` | Settings on "Security" | 20 s |
| 29 | Look at the card "Security activity" | "All activity" in "Filter security activity", a refresh button "Refresh security activity" and "Page 1" | 20 s |
| 30 | Click "Next security activity page" | "Page 2"; greyed out when there is one page | 10 s |
| 31 | Click "Previous security activity page" | "Page 1" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 33 | Loading | Open `http://localhost:3000/workspace/audit` | "Loading the audit trail…" and "Loading support access…", never "No events recorded yet" or "No support access yet" first | 40 s |
| 34 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 35 | Repeated press | Type `https://example.com/qa` in the endpoint box | "Start streaming" is ready | 3 s |
| 36 | Repeated press | Rapid-click "Start streaming" | One secret, and the gate counts one request | 30 s |
| 37 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 38 | Session ends while idle | Click "Pause delivery" | A red line with "Your session has expired. Sign in again to continue." | 30 s |
| 39 | Session ends mid-action | Set up SIGN-IN team | Signed in, on the Audit page | 60 s |
| 40 | Session ends mid-action | Click "Rotate secret" | The question | 5 s |
| 41 | Session ends mid-action | Set up SESSION-END | The question is open or the tab moved to sign-in | 30 s |
| 42 | Session ends mid-action | Click "Rotate secret" in the question | No new secret is shown | 30 s |
| 43 | Input limits | Click "Change endpoint" | The address box | 3 s |
| 44 | Input limits | Type `http://example.com` | "Save endpoint" stays greyed out | 3 s |
| 45 | Empty | Open the audit page of a workspace with no events | "No events recorded yet"; BLOCKED once any flow has run | 10 s |
| 46 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 47 | Error | Reload | "The audit trail could not be loaded." with "Try again", "Support access could not be loaded." with "Try again", and "We could not load audit streaming" with "Try again" | 40 s |
| 48 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 49 | Error | Click "Try again" on the trail | The table | 30 s |
| 50 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 51 | Offline | Click "Pause delivery" | The button is greyed out and the state does not change | 10 s |
| 52 | Offline | Set up BROWSER-ONLINE | The state changes once by itself | 30 s |
| 53 | Refresh | Reload | The events stay and no secret is shown | 30 s |

### Pass

Console actions showed in the trail with names, a secret showed once, and streaming was removed after a question.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the event row.

### Reset

1. Remove the destination, delete the downloaded file, then set up GATE-NORMAL and BROWSER-ONLINE.
