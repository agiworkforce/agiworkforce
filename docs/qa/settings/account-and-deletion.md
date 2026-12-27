# Settings: Account, email, API keys and deletion

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The "Account" part of the settings window: the email address, API keys, account and user IDs, linked devices, sessions, recent activity and deleting the account. The "Security" part below it is in `settings/security-and-second-factor.md`.

## Covers

- `web:/settings/account`
- `web:/settings/profile`
- `settings:web/account`
- `dialog:web/account-section`
- `dialog:web/api-keys`
- `dialog:web/email-address-change`
- `panel:web/recent-activity-panel`
- `panel:web/linked-devices-panel`
- `panel:web/copyable-id-field`
- `panel:web/device-sign-in-toggle`
- `panel:web/data-export-row`
- `panel:web/account-consent-row`

## Flow SET-ACCT-01: See who you are and which sessions are signed in

Covers: `web:/settings/account`, `settings:web/account`, `dialog:web/account-section`, `panel:web/recent-activity-panel`, `panel:web/linked-devices-panel`, `panel:web/copyable-id-field`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/account`, signed in as `free` (Set up SIGN-IN free), window 1280 by 800, gate on Normal.
- State: a second browser is also signed in as `free`.
- Anchors: the title "Account" with "Sessions, email and API keys"; the rows "Email", "API keys" and "Delete account"; the headings "Linked devices", "Active sessions" and "Recent activity".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the row "Email" | The account's address and a button "Change" (read aloud as "Change email address") | 10 s |
| 2 | Look at "User ID" | A field with a long code, under it "Share this with support when reporting a problem." | 5 s |
| 3 | Click the small button beside "User ID" (two sheets, "Copy user ID") | A tick replaces the two sheets for a moment | 2 s |
| 4 | Look for "Organization ID" | No such row for an account without a workspace. An account in a workspace has it, with "Copy organization ID" and "Support asks for this before workspace-wide changes." | 3 s |
| 5 | Scroll to "Linked devices" | "Unlinking revokes the device's credential. It signs out when it next connects." and "No app is linked to this account." | 15 s |
| 6 | Scroll to "Active sessions" | A table with "Device", "Location", "Created" and "Last active"; one row says "Current"; two rows or more | 15 s |
| 7 | Click "Log out" in the row marked "Current" | A question "Log out this session?" with "You will be signed out on this device and returned to the sign-in page.", "Cancel" and "Log out" (the row's button is read aloud as "Log out current session") | 3 s |
| 8 | Click "Cancel" | Nothing changes | 3 s |
| 9 | Click "Revoke" in the other row | A question starting "Revoke the" with the device's name, "That device is signed out immediately and has to sign in again to regain access." and "Revoke session" | 3 s |
| 10 | Click "Revoke session" | The question's button says "Working…" and the row's "Ending…", then the question closes and the row is gone | 15 s |
| 11 | Switch to the second browser | The page is still in front | 2 s |
| 12 | Wait 70 seconds | The second browser has not moved by itself | 75 s |
| 13 | Reload | The second browser shows the Sign-in page | 15 s |
| 14 | Switch to the first browser | The window on "Account" | 3 s |
| 15 | Look under the table | "Sessions are reported by your account provider across devices. Revoke anything you do not recognize, or log out of all devices in Security." | 3 s |
| 16 | Click "Security" in that line | The window scrolls to "Security" | 5 s |
| 17 | Scroll to "Recent activity" | "Recent account events, newest first. Revoke a session above if something looks unfamiliar." and lines with a date, or "Nothing recorded on this account yet." | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 19 | Loading | Reload | "Loading active sessions…", "Loading recent activity…" and grey bars under "Linked devices" until each arrives | 40 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 22 | Error | Reload | A red line with "Retry" under "Active sessions", one with "Try again" under "Linked devices", "Recent activity could not be loaded." with "Try again", and "Could not check whether a deletion is already pending." with "Retry" | 40 s |
| 23 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Error | Click "Retry" under "Active sessions" | The table | 15 s |
| 25 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 26 | Offline | Click "Try again" under "Recent activity" | The same words stay | 20 s |
| 27 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 28 | Offline | Click "Try again" under "Recent activity" | The list | 15 s |
| 29 | Input limits | Click in the "User ID" field | The code can be selected but not changed | 3 s |
| 30 | Input limits | Type `abc` | The field keeps the same code | 2 s |
| 31 | Repeated press | Rapid-click the copy button ("Copy user ID") | One tick, no error | 3 s |
| 32 | Refresh | Reload | The window on "Account" with the same "User ID" | 20 s |
| 33 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 34 | Session ends mid-action | Click "Log out" in the row marked "Current" | The question "Log out this session?" | 10 s |
| 35 | Session ends mid-action | Click "Log out" in the question | The question closes and a red line under the table says "Your session has expired. Sign in again to continue." About 10 seconds later the page goes to a sign-in page by itself | 20 s |
| 36 | Session ends while idle | Set up SIGN-IN free | A signed-in page | 20 s |
| 37 | Empty | Set up SIGN-IN new | A new account's chat page | 30 s |
| 38 | Empty | Open `http://localhost:3000/chat#settings/account` | "No app is linked to this account.", one session marked "Current", and "Recent activity" holds only the sign-in or "Nothing recorded on this account yet." | 20 s |

### Pass

The account page showed the address, the ID and the sessions, a revoked browser was signed out, and each part that could not load said so with a way to try again.

### Fail

Take a screenshot of the whole window, but crop the IDs before sharing it. Write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE and close the second browser.

## Flow SET-ACCT-02: Change the email address

Covers: `dialog:web/email-address-change`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/account`, signed in as a `new` account made for this flow, window 1280 by 800, gate on Normal.
- State: the address `agi-dev-qa-moved+clerk_test@example.com` belongs to nobody. If a dialog "Confirm it is you" opens at any point, send the code if it offers "Send code", type `424242` and click "Confirm", then judge the step.
- Anchors: the row "Email" with the account's address and "Change".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Change" | A dialog "Change email address" with "Password resets and security notices go to the new address. Current address:" and the address, a field "New email address", "Cancel" and a greyed out "Send code" | 10 s |
| 2 | Type `agi-dev-qa-moved+clerk_test@example.com` | "Send code" can be pressed | 3 s |
| 3 | Click "Send code" | "Code sent to" and the new address over a new field, "Send a new code", and "Change address". | 20 s |
| 4 | Type `424242` | "Change address" can be pressed | 3 s |
| 5 | Click "Change address" | A question "Use this email address?" with "Password resets and security notices will go to" the new address, "Your previous email address may be removed from this account." and "Change address" | 20 s |
| 6 | Click "Change address" in the question | The question's button says "Working…", then "Your account now uses agi-dev-qa-moved+clerk_test@example.com." and "Done" | 20 s |
| 7 | Click "Done" | The row "Email" shows the new address | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Input limits | Click "Change" | The dialog with an empty field | 10 s |
| 9 | Input limits | Type one space | "Send code" stays greyed out | 2 s |
| 10 | Input limits | Type `not an address` | The words stand in the field | 2 s |
| 11 | Input limits | Click "Send code" | A red line "Enter a valid email address." | 15 s |
| 12 | Input limits | Clear the field "New email address" | The field is empty | 2 s |
| 13 | Input limits | Type `agi-dev-free+clerk_test@example.com` | The words stand in the field | 2 s |
| 14 | Input limits | Click "Send code" | A red line with the sign-in service's words that the address is taken. The field and "Send code" stay; no code step and no words that the outcome is unknown | 20 s |
| 15 | Input limits | Clear the field "New email address" | The field is empty | 2 s |
| 16 | Input limits | Type the address this account has now | The words stand in the field | 3 s |
| 17 | Input limits | Click "Send code" | A red line "That is already your email address." and no code step | 20 s |
| 18 | Loading | Clear the field "New email address" | The field is empty | 2 s |
| 19 | Loading | Type `agi-dev-qa-third+clerk_test@example.com` | The words stand in the field | 2 s |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Click "Send code" | A turning ring in the button and "Cancel waiting" in place of "Cancel" | 3 s |
| 22 | Repeated press | Rapid-click the button with the ring | The presses do nothing | 3 s |
| 23 | Loading | Wait 30 seconds | One code step | 30 s |
| 24 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 25 | Input limits | Type `000000` | The digits stand in the field | 2 s |
| 26 | Input limits | Click "Change address" | A red line that the code was not accepted or could not be confirmed; the address is not changed | 20 s |
| 27 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 28 | Error | Click "Send a new code" | A red line under the field; the dialog stays on the code step and the address is not changed | 20 s |
| 29 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Offline | Set up BROWSER-OFFLINE | The dialog stays | 2 s |
| 31 | Offline | Click "Send a new code" | A red line, the dialog stays | 20 s |
| 32 | Offline | Set up BROWSER-ONLINE | The dialog stays | 2 s |
| 33 | Refresh | Reload | The dialog is closed and "Email" shows the address from step 7 | 20 s |
| 34 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows "Account" | 5 s |
| 35 | Session ends mid-action | Click "Change" | The dialog with "Change email address" and "Your session has expired. Sign in again to continue." with "Close" and "Try again", or the Sign-in page | 15 s |
| 36 | Session ends mid-action | Set up SIGN-IN with the new address | A signed-in page | 30 s |
| 37 | Empty | Look | No step: every account has an address, so the row is never without one on the test stack | 3 s |

### Pass

The address changed only after the code and the question, a taken or wrong address was refused, and nothing changed when the flow was left early.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the two addresses and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete this account with SET-ACCT-04 steps, or leave it: it was made for this flow only.

## Flow SET-ACCT-03: Make and delete an API key

Covers: `dialog:web/api-keys`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/account`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no API keys. The account `free` exists for the last steps. If a dialog "Confirm it is you" opens at any point, send the code if it offers "Send code", type `424242` and click "Confirm", then judge the step.
- Anchors: the row "API keys" with an arrow at its right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the row "API keys" | A back line "API keys", a card "API Keys" with "Manage API keys for external integrations", "New Key", "No API keys yet" and "Generate your first API key to get started" | 15 s |
| 2 | Click "New Key" | A dialog "Generate New API Key" with "Key Name" (grey words "e.g., Production API", under it "A descriptive name to identify this API key") and a greyed out "Generate Key" | 5 s |
| 3 | Look at "Scopes" | "Choose only the public API capabilities this key needs.", "Read model catalog" and "Run inference" ticked, "Read usage" not ticked, each with a line of description | 3 s |
| 4 | Look at "Project" | "Default project" and "Usage counts toward this project. A key cannot move projects later." | 3 s |
| 5 | Click the list "Expires" | "Never", "30 days", "90 days" and "1 year", with "Expired keys are refused. You can revoke a key any time." | 3 s |
| 6 | Choose `30 days` | The list shows "30 days" | 2 s |
| 7 | Type `QA key` in "Key Name" | "Generate Key" can be pressed | 3 s |
| 8 | Click "Generate Key" | "API Key Generated", "Save this key now. You will not be able to see it again!", a long key, "Copy to Clipboard" and "Done" | 20 s |
| 9 | Click "Copy to Clipboard" | A toast "API key copied to clipboard" | 5 s |
| 10 | Click "Done" | A row "QA key" with the start of the key and "...", "Default project", "No requests this month", the two scope names, "Created:" and "Expires:" | 10 s |
| 11 | Click the bin on the row (read aloud as "Delete QA key") | A question "Delete API Key" with "Requests made with this key are refused from now on, so any application using it stops working. A deleted key cannot be restored." and "Delete Key" | 3 s |
| 12 | Click "Delete Key" | "Deleting API key…" with "Cancel waiting" for a moment, then a toast "API key deleted" and "No API keys yet" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Input limits | Click "New Key" | The dialog | 5 s |
| 14 | Input limits | Type `a` in "Key Name" | "Generate Key" can be pressed | 2 s |
| 15 | Input limits | Clear the field "Key Name" | "API key name is required" | 3 s |
| 16 | Input limits | Type 101 letters `a` | "API key name must be less than 100 characters" | 10 s |
| 17 | Input limits | Clear the field "Key Name" | The field is empty | 2 s |
| 18 | Input limits | Type `QA <b>😀 سلام` | The characters stand as typed | 3 s |
| 19 | Input limits | Click the box "Read model catalog" | It is not ticked | 2 s |
| 20 | Input limits | Click the box "Run inference" | "Select at least one scope" and "Generate Key" greyed out | 3 s |
| 21 | Input limits | Click the box "Run inference" | It is ticked and the red line is gone | 3 s |
| 22 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 23 | Error | Click "Generate Key" | A red line in the dialog, or the dialog closes with a note that the result could not be confirmed and "Refresh API keys". Write which | 15 s |
| 24 | Loading | Click "Cancel" | The dialog closes; no key was made | 5 s |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 26 | Loading | Reload | The window on "Account" | 40 s |
| 27 | Loading | Click the row "API keys" | "Loading API keys..." and "New Key" greyed out until the list arrives | 2 s |
| 28 | Loading | Wait 20 seconds | "No API keys yet" | 20 s |
| 29 | Repeated press | Click "New Key" | The dialog | 5 s |
| 30 | Repeated press | Type `QA once` in "Key Name" | The words stand in the field | 3 s |
| 31 | Repeated press | Rapid-click "Generate Key" | The button shows a turning ring and is greyed out, then one key is shown | 30 s |
| 32 | Repeated press | Click "Done" | One row "QA once" only | 15 s |
| 33 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 34 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 35 | Offline | Click the bin on "QA once" | The question | 3 s |
| 36 | Offline | Click "Delete Key" | The question closes and the line "We could not confirm whether this API key action completed. Refresh API keys before repeating it. A generated secret cannot be recovered." with "Refresh API keys" | 20 s |
| 37 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 38 | Offline | Click "Refresh API keys" | The row "QA once" is still there | 15 s |
| 39 | Refresh | Reload | The window on "Account"; the key's full text is nowhere | 20 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 41 | Session ends mid-action | Click the row "API keys" | The API keys part with a red line "Your session has expired. Sign in again to continue." and "Retry", or the Sign-in page | 15 s |
| 42 | Session ends mid-action | Set up SIGN-IN premium | A signed-in page | 20 s |
| 43 | Empty | Set up SIGN-IN free | The chat page of `free` | 20 s |
| 44 | Empty | Open `http://localhost:3000/chat#settings/account` | "Account" | 10 s |
| 45 | Empty | Click the row "API keys" | "No API keys yet", a line starting "Your plan does not include Cloud API access. Upgrade to" and a button "Upgrade" in place of "New Key" | 15 s |
| 46 | Empty | Click "Upgrade" | The settings window closes and the upgrade page or dialog opens | 10 s |

### Pass

The key was shown once, deleted only after the question, every bad value was refused, and an account without the plan could not make one.

### Fail

Take a screenshot with the key covered, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. As `premium` delete the keys "QA once" and any "QA key".

## Flow SET-ACCT-04: Delete an account and take it back

Covers: `dialog:web/account-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/account`, signed in as a `new` account made for this flow, window 1280 by 800, gate on Normal. Never do this flow on a seeded account.
- State: the account is free, in no workspace, with no deletion scheduled. If a dialog "Confirm it is you" opens at any point, send the code if it offers "Send code", type `424242` and click "Confirm", then judge the step.
- Anchors: the row "Delete account" with "Schedule permanent account deletion. You can cancel before the deadline." and a red "Delete".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Delete" | A dialog "Delete your account?" saying the account, chats, projects, memory and artifacts are scheduled for permanent deletion, that you have 24 hours to cancel, and "Uploaded files, shared links and published pages are deleted too."; "Type DELETE to confirm:", grey word "DELETE", "Cancel" and a greyed out "Schedule deletion" | 5 s |
| 2 | Look under the text | "If you are the only owner of a workspace, deletion is blocked until you make someone else an owner or delete the workspace in Settings > Workspace. Projects and agents you shared with a workspace stay with it, and its owner takes them over." | 3 s |
| 3 | Type `delete` | "Schedule deletion" stays greyed out | 2 s |
| 4 | Clear the field "DELETE" | The field is empty | 2 s |
| 5 | Type `DELETE` | "Schedule deletion" can be pressed | 2 s |
| 6 | Click "Schedule deletion" | "Scheduling…", then "Account deletion scheduled" with the deadline and "Continue" | 30 s |
| 7 | Press Escape | The dialog stays | 2 s |
| 8 | Click "Continue" | You are signed out, on the home page or the sign-in page | 20 s |
| 9 | Set up SIGN-IN with the same address | The app at the chat page; nothing about the deletion shows until "Account" is opened | 30 s |
| 10 | Open `http://localhost:3000/chat#settings/account` | A row "Account deletion scheduled" with "Cancellation deadline:", "You can cancel any time before then. Erasure is processed after the deadline and may take longer." and "Cancel deletion" | 15 s |
| 11 | Click "Cancel deletion" | A question "Cancel account deletion?" with "Cancel the currently scheduled deletion before its cancellation deadline.", "Keep deletion scheduled" and "Cancel deletion" | 5 s |
| 12 | Click "Keep deletion scheduled" | The row stays as before | 3 s |
| 13 | Click "Cancel deletion" | The question again | 5 s |
| 14 | Click "Cancel deletion" in the question | "Cancelling…", the question closes and the row "Delete account" is back | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Input limits | Click "Delete" | The dialog with an empty field | 5 s |
| 16 | Input limits | Type `DELETE` with a space on each side | "Schedule deletion" stays greyed out | 2 s |
| 17 | Input limits | Clear the field "DELETE" | The field is empty | 2 s |
| 18 | Input limits | Type `<b>😀 سلام` | The characters stand as typed, the button stays greyed out | 2 s |
| 19 | Refresh | Reload | The dialog is closed and "Delete account" is there: nothing was scheduled | 20 s |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Reload | "Delete" is greyed out until the deletion status has loaded | 40 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Error | Click "Delete" | The dialog | 5 s |
| 24 | Error | Type `DELETE` | The button can be pressed | 2 s |
| 25 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 26 | Error | Click "Schedule deletion" | A red line in the dialog; no "Account deletion scheduled" | 20 s |
| 27 | Offline | Set up BROWSER-OFFLINE | The dialog stays | 2 s |
| 28 | Offline | Click "Schedule deletion" | A red line in the dialog | 30 s |
| 29 | Offline | Set up BROWSER-ONLINE | The dialog stays | 2 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the dialog | 5 s |
| 31 | Session ends mid-action | Click "Schedule deletion" | A dialog "Confirm it is you", or a red line in the dialog. Never "Account deletion scheduled" | 20 s |
| 32 | Session ends mid-action | Set up SIGN-IN with the same address | A signed-in page | 30 s |
| 33 | Empty | Open `http://localhost:3000/chat#settings/account` | "Delete account", not "Account deletion scheduled" | 15 s |
| 34 | Repeated press | Click "Delete" | The dialog | 5 s |
| 35 | Repeated press | Type `DELETE` | The button can be pressed | 2 s |
| 36 | Repeated press | Rapid-click "Schedule deletion" | The button says "Scheduling…" and is greyed out, then one "Account deletion scheduled" and no red line | 30 s |
| 37 | Repeated press | Click "Continue" | Signed out | 20 s |
| 38 | Repeated press | Set up SIGN-IN with the same address | A signed-in page | 30 s |
| 39 | Repeated press | Open `http://localhost:3000/chat#settings/account` | One row "Account deletion scheduled" | 15 s |
| 40 | Repeated press | Click "Cancel deletion" | The question | 5 s |
| 41 | Repeated press | Rapid-click "Cancel deletion" in the question | The row "Delete account" is back once, no red line | 20 s |

### Pass

Deletion needed the exact word DELETE, was scheduled once, could be cancelled, and no failure scheduled anything.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the address, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Check that the account shows "Delete account". Leave it; it was made for this flow only.

## Flow SET-ACCT-05: Device sign-in, data export and consent choices

Covers: `panel:web/device-sign-in-toggle`, `panel:web/data-export-row`, `panel:web/account-consent-row`, `web:/settings/profile`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/profile`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: "Approve sign-in from a device code" is as the account was seeded. No export was asked for in the last day.
- Anchors: the settings window on "General"; "Account" in the list at the left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | The old address "/settings/profile" opened the window on "General" | 10 s |
| 2 | Click "Account" | The parts "Account" and "Security" | 10 s |
| 3 | Scroll to "Approve sign-in from a device code" | "Lets apps sign in with a code you approve here. Only approve codes you started. Off keeps existing devices signed in." and a switch | 15 s |
| 4 | Click the switch "Approve sign-in from a device code" | "Loading or saving your device sign-in setting…" and then the switch on the other side | 15 s |
| 5 | Click the switch "Approve sign-in from a device code" | It is back as at the start | 15 s |
| 6 | Click "Privacy" | The part "Privacy" | 10 s |
| 7 | Scroll to "Product analytics" | "Page views and usage events tied to your account. Never your messages, code or files." and a switch. A short "Loading your product analytics choice" may show first | 15 s |
| 8 | Click the switch "Product analytics" | It changes side | 10 s |
| 9 | Click the switch "Product analytics" | It is back | 10 s |
| 10 | Scroll to "Export data" | "Download a copy of your account data and files." and a button "Export data" | 10 s |
| 11 | Click the button "Export data" | The button says "Preparing…" and under it "We're preparing your export. A download link will appear here when it's ready, so you can leave this page and come back. The link works for 24 hours once it is ready." A red line instead means this stack cannot make exports: write its words | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Refresh | Reload | The export is still "Preparing…" or says "Your export is ready." with "Download your export"; large exports say "Download part 1 of" a number | 30 s |
| 13 | Repeated press | Rapid-click the button that says "Preparing…" | Nothing happens: it is greyed out. When the export of step 11 is already ready, write that and mark BLOCKED | 10 s |
| 14 | Input limits | Not applicable: these rows hold only switches and one button, so nothing can be typed. | - | - |
| 15 | Empty | Set up SIGN-IN new | A new account's chat page | 30 s |
| 16 | Empty | Open `http://localhost:3000/chat#settings/privacy` | "Export data" with no line under it: nothing was asked for yet | 15 s |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Reload | The switches are greyed out or show a turning ring until their value is known | 40 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 21 | Error | Reload | "Your product analytics choice could not be loaded." under that row, and "We couldn't check for an earlier export. Reload this page to try again." under "Export data" | 40 s |
| 22 | Error | Click "Account" | "Your device sign-in setting is unknown. Retry loading it." with "Refresh setting" | 30 s |
| 23 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Error | Click "Refresh setting" | The switch with the saved value | 15 s |
| 25 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 26 | Offline | Click the switch "Approve sign-in from a device code" | Under the row "Your change was not sent. Try again.", or "We could not confirm whether your change was saved. Refreshing only shows the setting observed now; an earlier change may still finish. Review it before allowing another change." with "Refresh setting" | 20 s |
| 27 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 28 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 29 | Session ends mid-action | Click the switch "Approve sign-in from a device code" | A red line or the sign-in page; the switch does not claim a saved change | 15 s |
| 30 | Session ends mid-action | Set up SIGN-IN new | A signed-in page | 20 s |

### Pass

Each switch showed only a saved value, one export was started at most, and a value that could not be read was never shown as on or off.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Put the two switches back as at the start.

## Needs more than this Mac

| What | Why it cannot run here |
| --- | --- |
| Linked devices with rows: "Rename", "New name for" a device, "Save", "Saving…", "Give the device a name.", "Unlink", "Unlinking…", "Unlink all other devices", "Unlinking" a number "of" a number "…", "Signed out", "This device", "Could not be unlinked". In AGI Desktop the row of this computer carries "This device", and a computer that signed out stands under "Signed out" with a number and an arrow, which opens it, also when the account has more than 100 sign-ins. A device that reports no ability has no line about abilities. "Unlink all other devices" neither counts nor removes the row with "This device", also when another sign-in holds it; while that sign-in is active its question also says "This computer’s entry is held by another sign-in that is still active, which can be another computer set up from a copy of this one. Unlink it in its own row to end it.", and "Unlink" in that row says the same first sentence; once that sign-in has ended it says "This is the computer you are using now, linked through another sign-in." | Needs AGI Desktop, the CLI or a browser extension signed in to the same account; do it after `cli/install-sign-in-and-chat.md` |
| A device whose sign-in could not be ended when you press "Unlink": "This device could not be signed out just now, so it is still linked. Try again in a moment.", with the row still there | Needs the identity service to fail at that moment |
| Changing the email address after a possible takeover: "Your email address was not changed. This request came from an unusual place, so we signed out your sessions to protect your account. If that was not you, reset your password now. You can change the address after 24 hours.", and for the next 24 hours "Your email address cannot be changed until" a time "UTC, because we signed out your sessions after a possible account takeover. If that was not you, reset your password now." | Needs two sign-ins too far apart to be one person |
| "cancel it there", "Cancel your subscription in" a store | Needs a plan bought in the Apple or Google store |
| Notes under "Delete account" for a paid plan ("A payment is still being collected", a store plan, a refund being reviewed) and the credits left, and the refusal when your plan pays for a workspace you handed over ("which someone else now owns. Nothing was deleted."), and the words after scheduling once that plan is cancelled ("It also pays for the workspace" and its name ", so everyone there loses the plan at the same moment.") | Needs a plan billed in the right state; see the billing files |
| "Organization ID" | Needs a workspace; use `team` and see that the row shows |
| "Cancellation confirmed" edge words: "A fresh confirmation is required.", "Check current status", "Checking…", "Cancellation has not been confirmed." | Needs the answer to be lost exactly during cancel |
| "We could not confirm the complete email change outcome.", "I checked my account email" | Needs the answer to be lost exactly during the change |
| "Close" and "Try again" in the email dialog, with "Your account could not be confirmed. Try again." | Shows only when the account cannot be confirmed as the dialog opens. To see it by hand: Set up GATE-FAILING, then click "Change" |
| "Retry project choices", "Retry key usage", "Refresh API keys", "Retry loading workspace" in "API keys" | Need one request of the list to fail while the others load, or a lost answer |
| "I understand; allow another change" under device sign-in | Needs the answer to be lost exactly during the change |
| "Download part" 1 "of" 2 and more, "Check again" beside an export | Needs an export that is large or slow |
| "Active sessions took too long to load. Please try again.", "Showing" some "of" all "sessions." | Needs a server slower than the gate, or more sessions than one page |
| The real erasure after 24 hours | Needs the nightly clean-up job |
