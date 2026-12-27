# Event triggers, shared schedule links and local routines

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

"Triggers for …" under a schedule's run history, the page behind a shared schedule link, and "On this computer" routines in AGI Desktop. The schedule itself (create, edit, run) is in `schedules/schedules-list-and-form.md`.

## Covers

- `web:/share/schedules/[token]`
- `panel:web/schedule-triggers-panel`
- `panel:web/trigger-conditions-editor`
- `dialog:web/local-routines-section`
- `panel:web/shared-schedule-preview`
- `panel:web/frame-share-schedules-token-not-found`

## Flow SCHED-TRIGGER-01: Add a webhook trigger, change it and delete it

Covers: `panel:web/schedule-triggers-panel`, `panel:web/trigger-conditions-editor`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/schedules`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: one schedule "QA hook" (Frequency "When an event happens", instructions `QA short`), made with "New task". It has no trigger.
- Anchors: the card "QA hook" with "On an event"; its three dots with "Run history"; after step 1 a fold "Triggers for QA hook" under the history.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the three dots on "QA hook" | "Run history" is in the menu | 2 s |
| 2 | Click "Run history" | "Run history" opens and under it "Triggers for QA hook" | 5 s |
| 3 | Click "Triggers for QA hook" | "An event from these sources starts this task.", the button "Add trigger", and "Reading triggers…" followed by "No trigger yet. This task runs only on its schedule." | 5 s |
| 4 | Click "Add trigger" | A form with "Name" (grey words "Failed CI on main…"), "Source", "Repository", "Event types", "Ignore repeats for (seconds)" with 0 and "Only when"; the button at the top now says "Cancel" | 2 s |
| 5 | Look under "Source" | "Fires for repositories your GitHub App installation covers." | 1 s |
| 6 | Look under "Event types" | "Comma separated. Leave empty to listen to everything this source sends." followed by "Available:" and a list of GitHub event names | 1 s |
| 7 | Click the list "Source" | "GitHub", "Slack", "Gmail (Coming soon)" greyed out, "Google Calendar (Coming soon)" greyed out and "Anything else (signed webhook)" | 2 s |
| 8 | Choose "Anything else (signed webhook)" | "Repository" is gone, the line "You get a URL and a signing secret to post events to." shows, and "Event types" has the grey words "* for everything" | 2 s |
| 9 | Type `QA webhook` in "Name" | The words stand in the field | 2 s |
| 10 | Click "Add condition" | A row with a list "Other field…" chosen (read aloud as "Condition 1 field"), a box with grey words "data.status" ("Condition 1 field path"), a list "contains" ("Condition 1 comparison"), a box with grey words "Value" ("Condition 1 value") and an x | 2 s |
| 11 | Type `data.status` in the box under "Other field…" | The words stand in the box | 2 s |
| 12 | Click the list that says "contains" | "is", "is not", "contains", "does not contain", "starts with", "is one of", "is present", "is missing", "is greater than" and "is less than" | 2 s |
| 13 | Choose "is" | The list says "is" | 2 s |
| 14 | Type `ok` in the value box | The word stands in the box | 2 s |
| 15 | Click "Add trigger" at the bottom of the form | The button says "Adding…", the form closes, a box "Shown once. Copy what you need now." with "Endpoint:" and an address, "Signing secret:" and a long code, and "Example request" | 10 s |
| 16 | Look under the box | A row "QA webhook" with "Webhook, *", "Only when data.status is ok", the buttons "Conditions", "Regenerate secret", a switch that is on and "Delete" | 3 s |
| 17 | Click "Example request" | A block of shell commands that holds the address and the secret, with a "Copy" button | 2 s |
| 18 | Click "Copy" | The button says "Copied" | 2 s |
| 19 | Click "Conditions" on the row | The condition opens under the row with "Cancel" and "Save conditions" | 2 s |
| 20 | Click the x of the condition ("Remove condition 1") | The row of boxes is gone, "Add condition" stays | 2 s |
| 21 | Click "Save conditions" | The part closes and the row no longer says "Only when" | 5 s |
| 22 | Click the switch ("Disable QA webhook") | The switch is off and is now read aloud as "Enable QA webhook" | 5 s |
| 23 | Click the switch | It is on again | 5 s |
| 24 | Click "Regenerate secret" | A question Regenerate the signing secret for “QA webhook”? saying that every sender with the current secret stops working, that the URL stays and the new secret is shown once, with "Regenerate secret" | 2 s |
| 25 | Click "Regenerate secret" in the question | The box now says "New signing secret. The previous one no longer works. Shown once." with a different secret | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Refresh | Reload | The history part is closed. No secret is on the page | 15 s |
| 27 | Refresh | Click the three dots on "QA hook" | "Run history" is in the menu | 2 s |
| 28 | Refresh | Click "Run history" | "Run history" and the fold "Triggers for QA hook" | 5 s |
| 29 | Refresh | Click "Triggers for QA hook" | The row "QA webhook" is there, and the secret is not shown again | 5 s |
| 30 | Input limits | Click "Add trigger" | The form opens | 2 s |
| 31 | Input limits | Choose "Anything else (signed webhook)" in "Source" | "Repository" is gone and the line "You get a URL and a signing secret to post events to." shows | 2 s |
| 32 | Input limits | Click "Add condition" | One condition row | 2 s |
| 33 | Input limits | Click "Add trigger" at the bottom of the form | A red line "Choose a field for every condition." and nothing added | 3 s |
| 34 | Input limits | Type `count` in the box under "Other field…" | The word stands in the box | 2 s |
| 35 | Input limits | Click "Add trigger" at the bottom of the form | "Give every condition a value to compare against." | 3 s |
| 36 | Input limits | Choose "is greater than" in the comparison list | The value box has the grey word "0" | 2 s |
| 37 | Input limits | Type `abc` in the value box | The word stands in the box | 2 s |
| 38 | Input limits | Click "Add trigger" at the bottom of the form | "Greater than and less than compare against a number." | 3 s |
| 39 | Input limits | Choose "is one of" in the comparison list | The value box has the grey words "first, second" | 2 s |
| 40 | Input limits | Rapid-click "Add condition" | Five more rows | 3 s |
| 41 | Input limits | Rapid-click "Add condition" | Ten rows, not more, and in place of the button "A trigger holds up to 10 conditions." | 3 s |
| 42 | Input limits | Choose "Slack" in "Source" | All conditions are gone, a field "Workspace (team) id" with grey words "T0123ABCD", and "Post the verification code shown after saving in that workspace to prove it is yours." | 2 s |
| 43 | Input limits | Click "Add trigger" at the bottom of the form | A red line "Slack triggers need a workspace (team) id" | 5 s |
| 44 | Input limits | Choose "GitHub" in "Source" | The field "Repository" with grey words "owner/name" | 2 s |
| 45 | Input limits | Click "Add trigger" at the bottom of the form | "GitHub triggers need a repository as owner/name" | 5 s |
| 46 | Input limits | Choose "Anything else (signed webhook)" in "Source" | The webhook fields | 2 s |
| 47 | Input limits | Type `QA <b>😀 سلام` in "Name" | The characters stand as typed | 2 s |
| 48 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 49 | Loading | Click "Add trigger" at the bottom of the form | "Adding…", the button greyed out | 2 s |
| 50 | Repeated press | Rapid-click "Adding…" | The presses do nothing | 3 s |
| 51 | Loading | Wait 20 seconds | Exactly one new row "QA <b>😀 سلام", its name shown as text; the gate counts one request | 20 s |
| 52 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 53 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 54 | Error | Click the switch on "QA webhook" | A red line "The network gate answered instead of the server." under "Add trigger" and the switch stays on | 10 s |
| 55 | Offline | Set up BROWSER-OFFLINE | The panel stays | 2 s |
| 56 | Offline | Click the switch on "QA webhook" | A red line "You appear to be offline. Check your connection.", the switch stays on | 15 s |
| 57 | Offline | Set up BROWSER-ONLINE | The panel stays | 2 s |
| 58 | Offline | Click the switch on "QA webhook" | The switch turns off and the red line is gone | 10 s |
| 59 | Error | Click "Close" at the top right of "Run history" | The history part is gone | 2 s |
| 60 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 61 | Error | Click the three dots on "QA hook" | "Run history" is in the menu | 2 s |
| 62 | Error | Click "Run history" | "Run history" and the fold "Triggers for QA hook" | 5 s |
| 63 | Error | Click "Triggers for QA hook" | A red line "The network gate answered instead of the server." and a button "Retry"; no turning ring and no "Reading triggers…" | 15 s |
| 64 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 65 | Error | Click "Retry" | The red line is gone and both triggers are listed | 10 s |
| 66 | Session ends mid-action | Click "Add trigger" | The form opens | 2 s |
| 67 | Session ends mid-action | Type `QA session` in "Name" | The words stand in the field | 2 s |
| 68 | Session ends mid-action | Set up SESSION-REVOKED | The form is still open in the first browser | 5 s |
| 69 | Session ends mid-action | Click "Add trigger" at the bottom of the form | A red line "Your session has expired. Sign in again to continue." with the link "Sign in again", the form keeps its words and no secret is shown | 15 s |
| 70 | Session ends mid-action | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 71 | Session ends mid-action | Open `http://localhost:3000/chat/schedules` | The list with "QA hook" | 15 s |
| 72 | Session ends mid-action | Click the three dots on "QA hook" | "Run history" is in the menu | 2 s |
| 73 | Session ends mid-action | Click "Run history" | "Run history" and the fold "Triggers for QA hook" | 5 s |
| 74 | Session ends mid-action | Click "Triggers for QA hook" | The triggers are listed and none is "QA session" | 10 s |
| 75 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the page | 5 s |
| 76 | Session ends while idle | Click "Delete" on "QA webhook" | A question Delete the Webhook trigger “QA webhook”? | 2 s |
| 77 | Session ends while idle | Click "Delete trigger" | A red line "Your session has expired. Sign in again to continue." with the link "Sign in again" and the row stays | 15 s |
| 78 | Session ends while idle | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 79 | Session ends while idle | Open `http://localhost:3000/chat/schedules` | The list with "QA hook" | 15 s |
| 80 | Session ends while idle | Click the three dots on "QA hook" | "Run history" is in the menu | 2 s |
| 81 | Session ends while idle | Click "Run history" | "Run history" and the fold "Triggers for QA hook" | 5 s |
| 82 | Session ends while idle | Click "Triggers for QA hook" | "QA webhook" is still listed | 10 s |
| 83 | Repeated press | Click "Delete" on "QA webhook" | The question, which also says that the delivery history is deleted with it and that this cannot be undone | 2 s |
| 84 | Repeated press | Rapid-click "Delete trigger" | The question closes, the row is gone once and no red line appears | 10 s |
| 85 | Empty | Click "Delete" on "QA <b>😀 سلام" | A question Delete the Webhook trigger “QA <b>😀 سلام”? | 2 s |
| 86 | Empty | Click "Delete trigger" | The row is gone and "No trigger yet. This task runs only on its schedule." shows | 10 s |

### Pass

A trigger was added once, its secret was shown only at creation and after "Regenerate secret", every bad value was refused with its own words, and a failure changed nothing.

### Fail

Take a screenshot of the whole window, but cover or crop any signing secret. Write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the schedule "QA hook": three dots, "Delete", "Delete schedule". Its triggers go with it.

## Flow SCHED-SHARE-01: Open a shared schedule link and add a copy

Covers: `web:/share/schedules/[token]`, `panel:web/shared-schedule-preview`, `panel:web/frame-share-schedules-token-not-found`

First run: to confirm

### Preconditions and visual anchors

- Start: a second browser with nobody signed in (a new private window), window 1280 by 800, gate on Normal.
- State: `premium` has a schedule "QA shared" (Daily, description `QA about`, instructions `QA short`). Its share link was made with three dots, "Share", "Create link", "Copy link".
- Anchors: at the top "Shared schedule" with a calendar icon, then the name, the description, "Runs", "Instructions" and the button "Add to my tasks".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open the copied link in the private window | "Shared schedule", the title "QA shared", "QA about", "Runs" with "Every day at 09:00", "Instructions" with "QA short", and "Adding it makes your own copy to review first. It runs on your account." | 10 s |
| 2 | Click "Add to my tasks" | The sign-in page | 10 s |
| 3 | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 4 | Type the address of `premium` on the sign-in page | The words stand in the field | 3 s |
| 5 | Press Return | A field for the code, or for a password with "Email me a code" | 10 s |
| 6 | Click "Email me a code", if a password is asked | The field for the code | 10 s |
| 7 | Type `424242` | The "Scheduled" page with the dialog "New task" filled with "QA shared" | 20 s |
| 8 | Look at the dialog | "Task instructions" holds `QA short` and "Frequency" says "Daily"; nothing is saved yet | 2 s |
| 9 | Click "Cancel" | The dialog closes without a question and the list holds one "QA shared" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Refresh | Reload | The dialog opens again filled in, because the address still names the shared link | 15 s |
| 11 | Repeated press | Rapid-click "Create task" | The list holds two cards "QA shared", the first one and one new, not more | 15 s |
| 12 | Refresh | Reload | The "Scheduled" page with no dialog: the shared link left the address when the schedule was saved | 15 s |
| 13 | Input limits | Open the link with its last letter removed | "Shared schedule unavailable", "This link may have been revoked or entered incorrectly. Ask the sender for a new link." and the button "Open chat" | 10 s |
| 14 | Input limits | Click "Open chat" | The chat page | 10 s |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Open the copied link | The old page or a blank one with the browser loading, then the shared page; never "Shared schedule unavailable" first | 30 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 19 | Error | Reload | The shared page still shows, because the gate lets pages load | 15 s |
| 20 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Offline | Set up BROWSER-OFFLINE | The page stays | 2 s |
| 22 | Offline | Click "Add to my tasks" | The browser's own page that says there is no internet | 15 s |
| 23 | Offline | Set up BROWSER-ONLINE | The page or window is in front | 2 s |
| 24 | Offline | Open the copied link | The shared page | 15 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the shared page | 5 s |
| 26 | Session ends while idle | Click "Add to my tasks" | The sign-in page | 10 s |
| 27 | Session ends mid-action | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 28 | Session ends mid-action | Open the copied link | The shared page | 10 s |
| 29 | Session ends mid-action | Set up SESSION-END | The first tab still shows the shared page | 5 s |
| 30 | Session ends mid-action | Click "Add to my tasks" | The sign-in page; no card is made | 10 s |
| 31 | Empty | Open `http://localhost:3000/share/schedules/nothing` | "Shared schedule unavailable" with "Open chat" | 10 s |
| 32 | Empty | Set up SIGN-IN free | A signed-in chat page | 20 s |
| 33 | Empty | Open the copied link | The shared page | 10 s |
| 34 | Empty | Click "Add to my tasks" | The "Scheduled" page with "The shared task was not added. Scheduled tasks are available on Premium and higher plans." and no dialog | 15 s |
| 35 | Repeated press | Set up SIGN-IN premium | The chat page | 20 s |
| 36 | Repeated press | Open `http://localhost:3000/chat/schedules` | The list | 10 s |
| 37 | Repeated press | Click the three dots on "QA shared" | The menu | 2 s |
| 38 | Repeated press | Click "Share" | After a short turning ring the field "Share link" with the same address as the one you copied, "Copy link", "Stop sharing" and "Update link" | 5 s |
| 39 | Repeated press | Click "Stop sharing" | The question "Stop sharing this task?" | 2 s |
| 40 | Repeated press | Click "Stop sharing" in the question | "Sharing stopped" | 5 s |
| 41 | Refresh | Open the copied link | "Shared schedule unavailable" | 10 s |

### Pass

Anyone with the link saw only the name, description, timing and instructions, adding it made a copy only after "Create task", and a stopped or wrong link showed "Shared schedule unavailable".

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE and close the private window.
2. Sign in as `premium` and delete every card "QA shared".

## Flow SCHED-LOCAL-01: A routine that runs on this computer

Covers: `dialog:web/local-routines-section`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop against the local stack, signed in as `lane-desktop`, on the "Scheduled" page. The test model server is running.
- State: no local routines. An empty folder `agi-qa-files/routine` exists.
- Anchors: above the list a box "On this computer" with "Runs while the Desktop app is open. After the app restarts, allow the agent in the folder again. The model may still run in the cloud." and the button "New local routine".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "No local routines on this device." | 10 s |
| 2 | Click "New local routine" | A dialog "New local routine" with "Tool approvals stay on, and it never falls back to a cloud routine.", "Project folder" with "Choose an approved folder", "Model" with "Choose a model" and a greyed out "Allow and create routine". If a folder was approved before, the lists are already filled | 3 s |
| 3 | Type `QA local` in "Name" | The words stand in the field | 2 s |
| 4 | Click "Choose folder" | The Mac's window for choosing a folder | 5 s |
| 5 | Choose `agi-qa-files/routine` | "Project folder" shows the folder's name | 5 s |
| 6 | Click "Allow agent and load models" | The list "Model" holds model names, one of them chosen. If the button was not there, the list already had them | 15 s |
| 7 | Choose `agi-test-model` in "Model" | The list shows it | 3 s |
| 8 | Type `QA short` in "Instructions" | The words stand in the box | 2 s |
| 9 | Look at "Repeat" | "Every interval" with "Minutes" 60 | 1 s |
| 10 | Click the list "Repeat" | "Every interval", "Once", "Daily", "Weekly", "Monthly" and "Cron schedule" | 2 s |
| 11 | Choose "Once" | "Run at" with a date and time field | 2 s |
| 12 | Choose "Daily" in "Repeat" | "Time of day" | 2 s |
| 13 | Choose "Weekly" in "Repeat" | "Days of week" with Sun to Sat, none selected, "Choose at least one day." and the create button greyed out | 2 s |
| 14 | Choose "Monthly" in "Repeat" | "Day of month" | 2 s |
| 15 | Type `31` in "Day of month" in place of the number | "Runs only in months with this day." under it | 2 s |
| 16 | Choose "Cron schedule" in "Repeat" | A field "Cron expression" | 2 s |
| 17 | Choose "Every interval" in "Repeat" | "Minutes" is back | 2 s |
| 18 | Look at "Time zone" | The zone of this Mac | 1 s |
| 19 | Click the list "If a run is missed" | "Run once when available" and "Skip missed runs" | 2 s |
| 20 | Press Escape | The list closes, the dialog stays | 2 s |
| 21 | Scroll to the bottom of the dialog | Switches "Keep this computer awake while running" (off), "Desktop notifications", "Notify on success", "Notify on failure" and "Notify when approval is needed" (on) | 2 s |
| 22 | Click "Allow and create routine" | "Saving…", the dialog closes and a row "QA local" with "Scheduled", "Next:" a date and the buttons "Pause" and "Remove" | 15 s |
| 23 | Click "Pause" | The row says "Paused" and the button "Resume" | 5 s |
| 24 | Click "Resume" | "Scheduled" and "Next:" again | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Refresh | Quit AGI Desktop | The app is closed | 5 s |
| 26 | Refresh | Open AGI Desktop on the "Scheduled" page | The row "QA local" says "Waiting for permission" with the button "Allow agent" and "Allow the agent in this folder again to run this routine. The permission ends when the app quits." It is not "Paused". Bring another program to the front: the Mac shows one notification, "A local routine is waiting in routine", that names the routine | 30 s |
| 27 | Refresh | Click "Allow agent" and answer the program's question with the choice that allows it | "Waiting for permission" and "Allow agent" are gone, and "Next:" shows a date | 15 s |
| 28 | Input limits | Click "New local routine" | An empty dialog | 3 s |
| 29 | Input limits | Click "Allow and create routine" | The browser's message under "Name" asks you to fill in the field, and nothing is made | 10 s |
| 30 | Input limits | Type 200 letters `a` in "Name" | The field takes 200 and not one more | 15 s |
| 31 | Input limits | Clear the field "Name" | The field is empty | 2 s |
| 32 | Input limits | Type `QA <b>😀 سلام` in "Name" | The characters stand as typed | 2 s |
| 33 | Loading | Type `QA short` in "Instructions" | The words stand in the box | 2 s |
| 34 | Input limits | Clear the field "Minutes" | The field is empty | 2 s |
| 35 | Input limits | Type `0` in "Minutes" | The field shows 0 | 2 s |
| 36 | Input limits | Click "Allow and create routine" | The browser's message under "Minutes" says the number is too small, and nothing is made | 3 s |
| 37 | Input limits | Clear the field "Minutes" | The field is empty | 2 s |
| 38 | Input limits | Type `60` in "Minutes" | The field shows 60 | 2 s |
| 39 | Repeated press | Rapid-click "Allow and create routine" | One row "QA <b>😀 سلام" only, its name shown as text | 15 s |
| 40 | Empty | Click "Remove" on that row | A question Remove QA <b>😀 سلام? with "The active run will be stopped. Its coding session remains available in Code." and "Remove routine" | 3 s |
| 41 | Empty | Click "Remove routine" | The row is gone | 5 s |
| 42 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 43 | Error | Click "Pause" on "QA local" | The row says "Paused" with no red line, because the routine is kept on this computer | 10 s |
| 44 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 45 | Offline | Click "Resume" | The row says "Scheduled" again with no red line | 10 s |
| 46 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 47 | Session ends while idle | Set up SESSION-REVOKED | AGI Desktop still shows the page | 15 s |
| 48 | Session ends mid-action | Click "Pause" on "QA local" | The row says "Paused": it is changed on this computer and no sign-in is asked | 10 s |
| 49 | Session ends mid-action | Set up SIGN-IN lane-desktop | AGI Desktop signed in again with "QA local" listed | 30 s |

### Pass

The routine was made once, paused, resumed, kept on across a restart until the folder was allowed again, and removed only after the question.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited. Add the version of AGI Desktop.

### Reset

1. Set up GATE-NORMAL.
2. Remove "QA local" and remove the folder's approval in Desktop's settings.

## Needs more than this Mac

| What | Why it cannot run here |
| --- | --- |
| "Try again" on a trigger and the Gmail mailbox notes | Gmail triggers are "Coming soon". BLOCKED |
| "Post this code in the workspace to verify it:" and "Waiting until this account is verified; nothing fires until then." | A Slack or GitHub connection is needed to verify. BLOCKED |
| A posted event that starts a run | Sending the "Example request" from Terminal needs the server to run the queued task; nothing on the local stack is known to do that. Write the answer Terminal shows if you try |
| "Open run", a run's state on a local routine, "Ended" | A routine must reach its time while Desktop stays open. Choose "Once" two minutes ahead when there is time |
| "Due since" on a routine that waits, with "The run that was due starts as soon as you allow it." | The routine must reach its time after AGI Desktop was opened again and before the folder is allowed. Choose "Once" two minutes ahead, quit, open and wait when there is time |
| "Agent stopped with an error in …" with the routine's name and "The app stopped before this run settled.", then "Resume" asking for the folder first | The program must end by force while a routine runs. A normal Quit keeps the routine on, with "Last run: interrupted" |
| "Local runs are suspended until this computer wakes." | The Mac must go to sleep, which would stop the test. BLOCKED |
