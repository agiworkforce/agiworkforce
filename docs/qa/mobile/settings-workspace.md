# Phone settings: workspace

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Workspace page of AGI Mobile: the active workspace, members, roles, seats and invitations. The other Account pages are in `settings-account-and-security.md`. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings/workspace`
- `dialog:mobile/role-picker`
- `dialog:mobile/workspace-administration`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.

## Flow MOBILE-SETTEAM-01: Run a workspace from the phone

Covers: `mobile:/settings/workspace`, `dialog:mobile/role-picker`, `dialog:mobile/workspace-administration`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "Account", "Workspace", signed in as `team` in Cloud mode, gate on Normal.
- State: The workspace has two seats and the member `team-member`. Do not remove that member and do not transfer ownership.
- Anchors: the title "Workspace"; "Active workspace" with "Personal" and the workspace's name; a card with the name, "of 2 seats used" and "You are Owner".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SIGN-IN team | A chat in Cloud mode as the workspace owner | 90 s |
| 2 | Set up PHONE-LINK settings/account | The "Account" page | 5 s |
| 3 | Tap "Workspace" | "Loading your workspace…", then "Active workspace" with the tick on the workspace, a card with its name, "2 of 2 seats used" and "You are Owner", and "Members" with two cards, yours marked "(you)" without buttons | 15 s |
| 4 | Tap "Personal" (read aloud "Switch to Personal") | The tick moves to "Personal" | 15 s |
| 5 | Tap the workspace's name (read aloud "Switch to" and the name) | The tick moves back to the workspace | 15 s |
| 6 | Tap "Change role" on the member (read aloud "Change role for" and the name) | A dialog "Role for" and the member's name, a card for each role with one line about it, "Member" marked, what a member can do, "Cancel", and "Save role" faded | 5 s |
| 7 | Tap the role "Viewer" | "Viewer" is marked, the list under it says what a viewer can do, and "Save role" is bright | 3 s |
| 8 | Tap the role "Primary Owner" | "Transfer ownership" stands where "Save role" was, and a warning names the member, "takes over every admin control" and the workspace, and says "Billing does not move". Do not tap the button | 3 s |
| 9 | Tap "Cancel" | The dialog closes and the member's card still reads "Member" | 3 s |
| 10 | Tap "Remove" on the member (read aloud "Remove" and the name) | "Remove from workspace?" with the name and "will lose access to this workspace.", "Cancel" and "Remove" | 3 s |
| 11 | Tap "Cancel" | The member's card is still there | 3 s |
| 12 | Scroll to "Seats and invitations" | "Seats" with "2 of 2 used · 0 available" | 10 s |
| 13 | Tap "Invite by email" | A dialog "Invite by email" with "They get an email with a link that expires. Joining takes a seat.", a field "Email address" (grey "name@company.com"), the roles "Member" (ticked), "Admin" and "Viewer", "Cancel" and a faded "Send invitation" | 3 s |
| 14 | Type `agi-dev-new+clerk_test@example.com` | "Send invitation" is bright; do not tap it | 3 s |
| 15 | Tap "Cancel" | The dialog closes and "Seats and invitations" shows no new row | 3 s |
| 16 | Scroll to the bottom | The words "Rename or delete on the web", which are no link in this build | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 18 | Loading | Tap the back arrow ("Go back") | "Account" | 5 s |
| 19 | Loading | Tap "Workspace" | "Loading your workspace…" for about 10 seconds, then the members, and "Loading administration" with "Checking…" for about 5 more | 60 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 21 | Repeated press | Rapid-tap "Change role" on the member | One dialog "Role for" and the name | 3 s |
| 22 | Repeated press | Tap "Cancel" | No second dialog is behind it | 3 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED (account team) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 24 | Session ends mid-action | Set up PHONE-SIGN-IN team | A chat in Cloud mode | 90 s |
| 25 | Session ends mid-action | Set up PHONE-LINK settings/workspace | The page with its members | 15 s |
| 26 | Session ends mid-action | Tap "Invite by email" | The dialog opens | 3 s |
| 27 | Session ends mid-action | Type `agi-dev-new` | Half an address stands in the field | 3 s |
| 28 | Session ends mid-action | Set up SESSION-REVOKED (account team) | "Log in or sign up" with "Your session ended. Sign in again to continue."; no invitation was made | 120 s |
| 29 | Input limits | Set up PHONE-SIGN-IN team | A chat in Cloud mode | 90 s |
| 30 | Input limits | Set up PHONE-LINK settings/workspace | The page with its members, and no invitation for `agi-dev-new` | 15 s |
| 31 | Input limits | Tap "Invite by email" | The dialog opens with "Send invitation" faded | 3 s |
| 32 | Input limits | Type one space | "Send invitation" stays faded | 3 s |
| 33 | Input limits | Type `<b>😀 سلام` | The characters stand as text and "Send invitation" is bright; do not tap it | 3 s |
| 34 | Input limits | Tap "Cancel" | The dialog closes; opened again it is empty | 3 s |
| 35 | Empty | Set up PHONE-SIGN-IN lane-mobile | A chat of an account with no workspace | 90 s |
| 36 | Empty | Set up PHONE-LINK settings/workspace | "Workspace administration" with "Workspaces aren't included in your plan.", and no "Active workspace" | 15 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 38 | Error | Tap the back arrow ("Go back") | "Account" | 5 s |
| 39 | Error | Tap "Workspace" | "Could not load your workspace", under it "Could not load your workspace. Retry." and "Retry" | 30 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 41 | Error | Tap "Retry" (read aloud "Retry loading your workspace") | The message is gone and "Workspaces aren't included in your plan." shows | 15 s |
| 42 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 43 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 44 | Offline | Swipe down from the top of the page | "Could not load your workspace" with "Retry" | 30 s |
| 45 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 46 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 47 | Offline | Tap "Retry" | The page loads | 15 s |
| 48 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 49 | Refresh | Set up PHONE-LINK settings/workspace | The same page as before the restart | 15 s |

### Pass

The page showed the workspace's own members and seats, every dangerous button asked first and was cancelled, no invitation was sent and no live page opened.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the members and seats shown.

### Reset

1. Set up GATE-NORMAL. Set up PHONE-SIGN-IN team once more and check that the tick is on the workspace's name.

## Flow MOBILE-SETTEAM-02: Needs more than this Mac

Covers: `mobile:/settings/workspace`, `dialog:mobile/workspace-administration`

First run: to confirm

### Preconditions and visual anchors

- Start: The Workspace page (Set up PHONE-LINK settings/workspace) as `team`, with one free seat and a mailbox you own.
- State: The rows about the web need a build that sells plans, on an iPhone with the App Store of the United States. This build sells nothing, so write them BLOCKED with "no store purchases in this build".
- Anchors: "Seats and invitations"; "Invite by email".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "Invite by email" | The dialog "Invite by email" | 3 s |
| 2 | Type the address of a mailbox you own | "Send invitation" is bright | 3 s |
| 3 | Tap "Admin" | The tick is on "Admin" | 2 s |
| 4 | Tap "Member" | The tick is on "Member" | 2 s |
| 5 | Tap "Send invitation" | A row with the address, "Member" and "Expires" with a date. Without a mail key the card "Invitation created, email not sent" stands above it | 30 s |
| 6 | Tap "Copy link for" the address (BLOCKED when the mail was sent) | The value "Copy" changes to say that it was copied, then back | 5 s |
| 7 | Tap "Share link for" the address (BLOCKED when the mail was sent) | The phone's share sheet with a link | 5 s |
| 8 | Close the share sheet | The card is still there and nothing was sent | 3 s |
| 9 | Tap "Dismiss" (BLOCKED when the mail was sent) | The card is gone; the invitation row stays | 3 s |
| 10 | Tap the invitation row | A question titled with the address, "Invited as Member.", "Resend invitation", "Revoke invitation" and "Cancel" | 3 s |
| 11 | Tap "Resend invitation" | "Working…" on the row; without a mail key the card reads "Invitation renewed, email not sent" | 30 s |
| 12 | Tap the invitation row | The question shows again | 3 s |
| 13 | Tap "Revoke invitation" | "Revoke this invitation?" with "can no longer join with it, and its seat is released.", "Cancel" and "Revoke" | 3 s |
| 14 | Tap "Revoke" | The row is gone and one more seat is available | 20 s |
| 15 | Tap "Create on web", read aloud "Create a workspace on the web" (BLOCKED in this build) | The team page of the test server opens in the phone's browser | 15 s |
| 16 | Tap "Rename or delete this workspace on the web", read aloud "Open workspace settings on the web" (BLOCKED in this build) | The team page of the test server opens in the phone's browser | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Look at "Send invitation" while it works with the gate on Slow | A ring stands in the button and the fields take no typing | 30 s |
| 18 | Repeated press | Rapid-tap "Send invitation" for a new address | One invitation row; the button takes no second press while it works | 30 s |
| 19 | Session ends while idle | Not applicable: an ended session on this page is checked in flow MOBILE-SETTEAM-01. | - | - |
| 20 | Session ends mid-action | Set up SESSION-REVOKED (account team) with the dialog open | "Log in or sign up"; no invitation was made | 120 s |
| 21 | Input limits | Tap "Send invitation" with `not an address` typed | "The invitation was not sent" with the server's reason; the dialog keeps the words | 20 s |
| 22 | Empty | Look at "Seats and invitations" with no invitation | Only the rows "Seats" and "Invite by email" | 5 s |
| 23 | Error | Set up PHONE-LINK settings/workspace while only the part for administrators fails (BLOCKED: the gate fails the whole page at once) | The members, and under them "Workspace administration could not load" with "Retry" | 30 s |
| 24 | Error | Tap "Send invitation" with the gate on Server errors | "The invitation was not sent" with "Something went wrong on our side. Try again shortly." | 30 s |
| 25 | Offline | Tap "Send invitation" with the gate on No connection | "The invitation was not sent" with "Could not reach the server. Check your connection and try again." | 40 s |
| 26 | Refresh | Set up PHONE-RESTART | The invitations are the same after the Workspace page is opened again | 60 s |

### Pass

One press made one invitation, its link could be copied, renewed and revoked, and every failure said so.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the seats shown.

### Reset

1. Revoke every invitation of this flow. Run `pnpm dev:accounts reset team`.
