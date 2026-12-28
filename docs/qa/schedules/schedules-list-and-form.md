# Scheduled tasks: list, form, run and history

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The "Scheduled" page in the web app: create, edit, pause, run now, share, delete, results and run history. Event triggers, local routines and the shared link's page are in `schedules/triggers-and-local-routines.md`.

## Covers

- `web:/chat/schedules`
- `menu:web/schedule-card`
- `panel:web/schedule-run-history`
- `dialog:web/schedules-page`
- `panel:web/schedule-form`
- `panel:web/recent-schedule-results`
- `panel:web/schedule-access-fields`

## Flow SCHED-LIST-01: Create a schedule, run it and read the result

Covers: `web:/chat/schedules`, `menu:web/schedule-card`, `panel:web/schedule-run-history`, `dialog:web/schedules-page`, `panel:web/recent-schedule-results`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: `premium` has no schedules.
- Anchors: the sidebar on the left with a "More" row; after step 2 the title "Scheduled", the line "Run a task once at a future time or on a recurring schedule." and a "New task" button with a small arrow beside it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "More" in the sidebar | The list under "More" shows "Scheduled" with a calendar icon | 2 s |
| 2 | Click "Scheduled" | The page "Scheduled" with "No scheduled tasks yet", "A task runs in the cloud at the times you choose.", the button "New task" and "Or start from one of these" | 10 s |
| 3 | Click "New task" in the middle of the page | A dialog "New task" with "An unattended run can fail or be skipped, and behaviour may change." and "Scheduled runs use Cloud and return text, without research or media. Approvals pause a run." | 2 s |
| 4 | Click the field "Task instructions" | The cursor is in it. Its grey words were "Describe the text task to run…" | 1 s |
| 5 | Type `QA short` | The words stand in the field | 1 s |
| 6 | Scroll to the bottom of the dialog | "Active after save" is on, with "Cancel" and "Create task" under it | 2 s |
| 7 | Scroll to "Run at" | An empty date and time field with "In the time zone below. Ambiguous daylight-saving times are rejected." | 2 s |
| 8 | Type tomorrow's date and 09:00 in "Run at" | The field shows that date and time | 2 s |
| 9 | Click "Create task" | The button says "Saving…", then the dialog closes, "Task created." stands above the list and a line "QA short" says "Next run" with the weekday and time (the date when it is a week or more away, on a phone without the hour), with a switch and three dots at its right | 10 s |
| 10 | Click the name "QA short" | The line opens: the instructions, then "Timing", "Time zone", "Next run", "Last run" with "Not yet", "Runs" with 0, "Credits" and "Model" with "Auto" | 2 s |
| 11 | Click the three dots ("More actions for QA short") | A menu with "Run now", "Latest result", "Run history", "Edit", "Share", "Notification settings" and, under a line, "Delete" in red | 2 s |
| 12 | Click "Run now" | A turning ring with "Running" in the line, then "The task finished." above the list | 30 s |
| 13 | Click the three dots | "Run history" is in the menu | 2 s |
| 14 | Click "Run history" | A part "Run history" opens under the line with one row "Done", a date, a duration, "Manual" and the credits used | 5 s |
| 15 | Click "View output" in that row | "Short answer from the test model." stands under it | 2 s |
| 16 | Click "Close" at the top right of "Run history" | The history part is gone, the card stays. The button is read aloud as "Close run history of QA short" | 2 s |
| 17 | Click the three dots | "Latest result" is in the menu | 2 s |
| 18 | Click "Latest result" | A panel on the right titled "QA short" with "Latest result", the date, "success", the answer and the button "Open chat" | 5 s |
| 19 | Click "Open chat" | The chat of this run opens with the answer in it | 10 s |
| 20 | Go back | The "Scheduled" page | 10 s |
| 21 | Click "Show" in the box "Recent results" | One row named "QA short" with "Done", and the button now says "Hide" | 5 s |
| 22 | Click "Hide" | The rows are gone | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 24 | Loading | Reload | Grey blocks where the page and the cards will be, never "No scheduled tasks yet" before the list arrives | 40 s |
| 25 | Loading | Look | The card "QA short" is there. Nothing moved after it appeared | 20 s |
| 26 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 27 | Repeated press | Click the three dots ("More actions for QA short") | The menu opens | 2 s |
| 28 | Repeated press | Rapid-click "Run now" | The menu closes and one run starts. When it ends, "Runs" says 2, not more, and Terminal 1 printed one more numbered line | 30 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the page | 5 s |
| 30 | Session ends while idle | Click the three dots ("More actions for QA short") | The menu opens | 2 s |
| 31 | Error | Click "Run now" | A red note on the card "Your session has expired. Sign in again to continue. Retry the action when ready." The page does not go to sign-in by itself and no run is added | 15 s |
| 32 | Session ends while idle | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 33 | Session ends while idle | Open `http://localhost:3000/chat/schedules` | "Runs" on the card "QA short" still says 2 | 15 s |
| 34 | Session ends mid-action | Open `http://localhost:3000/chat/schedules` | The list with "QA short" | 10 s |
| 35 | Session ends mid-action | Click "New task" | The dialog "New task" | 3 s |
| 36 | Session ends mid-action | Type `QA half` in "Task name" | The words stand in the field | 2 s |
| 37 | Session ends mid-action | Set up SESSION-END | The first tab still has the dialog with "QA half" in "Task name" | 5 s |
| 38 | Session ends mid-action | Reload | The browser asks whether to leave the page because changes may not be saved | 3 s |
| 39 | Session ends mid-action | Click the browser's button that reloads | The sign-in page | 15 s |
| 40 | Session ends mid-action | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 41 | Session ends mid-action | Open `http://localhost:3000/chat/schedules` | The list holds no "QA half". The unsaved form is not kept | 15 s |
| 42 | Input limits | Click the box "Search scheduled tasks..." | The cursor is in it | 1 s |
| 43 | Input limits | Type `<b>😀 سلام` | The text stands as typed. The list says `No tasks matching "<b>😀 سلام"` with "Show all tasks" | 2 s |
| 44 | Input limits | Click "Show all tasks" | The search box is empty and the card is back | 2 s |
| 45 | Empty | Click "Show" in "Recent results" | Rows named "QA short" for the runs made above. Only an account that never ran a schedule shows "No task has run yet." | 5 s |
| 46 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 47 | Error | Reload | A red box "The network gate answered instead of the server. Check your connection, then retry." with the button "Try again", and no search box | 20 s |
| 48 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 49 | Error | Click "Try again" | The list is back with "QA short" | 10 s |
| 50 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 51 | Error | Click the three dots ("More actions for QA short") | The menu opens | 2 s |
| 52 | Error | Click "Run now" | A red note on the card "The network gate answered instead of the server. Retry the action when ready." and "Runs" does not grow | 15 s |
| 53 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 54 | Error | Click the three dots on "QA short" | "Run history" is in the menu | 2 s |
| 55 | Error | Click "Run history" | "Run history" shows a red box "The network gate answered instead of the server. Retry to check this task again." with "Retry Run History" | 15 s |
| 56 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 57 | Error | Click "Retry Run History" | The rows of the runs made above | 10 s |
| 58 | Offline | Set up BROWSER-OFFLINE | The page stays as it is | 2 s |
| 59 | Offline | Click the three dots | "Latest result" is in the menu | 2 s |
| 60 | Offline | Click "Latest result" | The panel on the right shows "Could not reach the schedules service. Check your connection and retry." and the button "Retry" | 15 s |
| 61 | Offline | Set up BROWSER-ONLINE | The panel is still there | 3 s |
| 62 | Offline | Click "Retry" | The latest answer of the run is shown | 10 s |
| 63 | Refresh | Reload | The panel is closed. The card "QA short" with "Runs" 2 and the red note gone | 15 s |
| 64 | Empty | Click the three dots ("More actions for QA short") | The menu opens | 2 s |
| 65 | Empty | Click "Delete" | The question "Delete task?" | 2 s |
| 66 | Empty | Click "Delete task" | "Task deleted." and "No scheduled tasks yet" with "New task" | 15 s |

### Pass

The schedule was created once, each press of "Run now" made at most one run, the answer of a run was readable in three places (history, latest result, chat) and after every failure the page offered a way to try again.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited. Add the last five lines of Terminal 1 and the gate page's list.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE and close the second tab and second browser.
2. Delete the card "QA short" if it is still there: three dots, "Delete", "Delete task".
3. Delete the chat of the run from the sidebar.

## Flow SCHED-FORM-02: Every field of the form and what it refuses

Covers: `panel:web/schedule-form`, `panel:web/schedule-access-fields`, `dialog:web/schedules-page`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/schedules`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no schedule named "QA form". The account has no connectors (they are not released).
- Anchors: "New task" at the top right; the arrow beside it ("More ways to create a task"); the search box under the title.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the arrow beside "New task" ("More ways to create a task") | "Create from scratch" and "Start from a template" | 2 s |
| 2 | Click "Create from scratch" | The dialog "New task" with "Task name" (grey words "Daily priorities…"), "Description" (grey words "Why this task runs…", under it "Optional. This is visible only in your list of tasks.") and "Task instructions" (under it "Write it to stand alone. Recent chats are used only when selected below and Search past chats is on in Settings.") | 2 s |
| 3 | Scroll to "Model" | "Auto" is chosen, with "Limited to the models that can run tasks in the cloud." | 2 s |
| 4 | Click the list "Frequency" | "One time", "Daily", "Weekly", "Monthly", "Interval", "Custom (cron)", "Recurrence rule" and "When an event happens" | 2 s |
| 5 | Choose "Daily" | A field "Local time" with 09:00, then "Time zone" (grey words "Search by city or region…", under it "Type a city or region. Daylight saving follows the zone you pick.") and "End date (optional)" | 2 s |
| 6 | Click the list "Frequency" | The list opens | 1 s |
| 7 | Choose "Weekly" | "Days of Week" with Sun to Sat, Monday to Friday selected | 2 s |
| 8 | Click the list "Frequency" | The list opens | 1 s |
| 9 | Choose "Monthly" | "Local time" and "Day of Month" with 1, and "Months without that day are skipped." | 2 s |
| 10 | Click the list "Frequency" | The list opens | 1 s |
| 11 | Choose "Interval" | "Repeat every" with 1, "Interval unit" with "Days", and the list offers "Minutes", "Hours" and "Days". Under the number: "Scheduled tasks are swept every 15 minutes, so the shortest supported interval is 15 minutes." | 2 s |
| 12 | Click the list "Frequency" | The list opens | 1 s |
| 13 | Choose "Custom (cron)" | "Cron expression" with grey words "0 9 * * 1-5…" and "Minute, hour, day of month, month, day of week. Tasks are swept every 15 minutes, so faster ones are rejected." | 2 s |
| 14 | Click the list "Frequency" | The list opens | 1 s |
| 15 | Choose "Recurrence rule" | A box "Recurrence rule" with grey words "FREQ=MONTHLY;BYDAY=-1FR;BYHOUR=17;BYMINUTE=0" | 2 s |
| 16 | Type `FREQ=WEEKLY;BYDAY=MO;BYHOUR=9;BYMINUTE=0` | The note under the box now ends "Reads as:" followed by words for every Monday at 9 | 2 s |
| 17 | Click the list "Frequency" | The list opens | 1 s |
| 18 | Choose "When an event happens" | "Runs when a trigger fires it. Add triggers after saving." The fold "When It May Run, And What Happens If It Fails" is gone | 2 s |
| 19 | Click the list "Frequency" | The list opens | 1 s |
| 20 | Choose "Daily" | "Local time" is back | 2 s |
| 21 | Click "When It May Run, And What Happens If It Fails" | "Only run during" with "Any time", "Retries After A Failed Run" with 0, "First Retry After (Minutes)" with 5, "If A Run Is Missed" with "Run it once, late", and "Only run when this page changes" with grey words "https://example.com/status.json" | 2 s |
| 22 | Click the list "Only run during" | "Any time", "Business hours (Mon to Fri, 09:00 to 17:00)", "Mornings (every day, 06:00 to 12:00)", "Evenings (every day, 18:00 to 23:00)" and "Weekends (Sat and Sun, 09:00 to 21:00)" | 2 s |
| 23 | Press Escape | The list closes, the dialog stays | 1 s |
| 24 | Click the list "If A Run Is Missed" | "Run it once, late" and "Skip it and wait for the next occurrence", and "A missed occurrence is recorded on the run history and written to the audit log either way."; with "One time" chosen, "A one-time task that is more than a day late is paused instead of run." follows | 2 s |
| 25 | Press Escape | The list closes | 1 s |
| 26 | Scroll to "Routine notifications" | Switches "When completed", "When failed, skipped or paused", "When approval is needed", "Mobile push" and "Email", all on, under "Push and email also follow your account notification settings." | 2 s |
| 27 | Click the switch "Email" | It is off | 1 s |
| 28 | Scroll to "What Each Run Can Use" | "Sources" with "Saved memories", "The web" and "Recent chats", and under "Connectors" the line "Connectors for scheduled runs are coming soon." | 2 s |
| 29 | Click "Execution Limits" | "Maximum runs" and "Credit cap", both with grey words "No limit…", and "Pauses once runs use this many credits. A run already started finishes." | 2 s |
| 30 | Click the x at the top right ("Close the task editor") | A question "Discard unsaved changes?" with "Keep editing" and "Discard changes" | 2 s |
| 31 | Click "Keep editing" | The form is as you left it | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Input limits | Click "Create task" | "Enter instructions for the scheduled task." under "Task instructions", "Enter a name for the task." under the name, the cursor jumps to the name, nothing is saved | 2 s |
| 33 | Input limits | Type `QA form` in "Task instructions" | The words stand in the field, the cursor stays there and its red line is gone. The red line under "Task name" stays | 2 s |
| 34 | Input limits | Type `7` in "Retries After A Failed Run" in place of 0 | The field shows 7 | 2 s |
| 35 | Input limits | Click "When It May Run, And What Happens If It Fails" | The fold closes and its fields are gone | 2 s |
| 36 | Input limits | Click "Create task" | The fold opens again, the cursor is in "Retries After A Failed Run" with "Use a whole number of retries from 0 to 5." under it, nothing saved | 2 s |
| 37 | Input limits | Clear the field "Retries After A Failed Run" | The field is empty, which counts as 0 | 2 s |
| 38 | Input limits | Type `0` in "Maximum runs" | The field shows 0 | 2 s |
| 39 | Input limits | Click "Execution Limits" | The fold closes | 2 s |
| 40 | Input limits | Click "Create task" | The fold opens again, the cursor is in "Maximum runs" with "Use a whole number from 1 to 1,000,000." under it | 2 s |
| 41 | Input limits | Clear the field "Maximum runs" | The grey words are back | 1 s |
| 42 | Input limits | Type `1000001` in "Credit cap" | The field shows the number | 2 s |
| 43 | Input limits | Click "Create task" | "Use a whole number of credits from 1 to 1,000,000." | 2 s |
| 44 | Input limits | Clear the field "Credit cap" | The grey words are back | 1 s |
| 45 | Input limits | Type `http://example.com` in "Only run when this page changes" | The words stand in the field | 2 s |
| 46 | Input limits | Click "Create task" | "Enter an https address to watch, or leave it empty." | 2 s |
| 47 | Input limits | Clear the field "Only run when this page changes" | The grey words are back | 1 s |
| 48 | Input limits | Type `Mars/Base` in "Time zone" in place of the zone | The words stand in the field | 2 s |
| 49 | Input limits | Click "Create task" | "Enter a valid IANA time zone." | 2 s |
| 50 | Input limits | Type `UTC` in "Time zone" in place of those words | The field says UTC | 2 s |
| 51 | Input limits | Type 500 letters `a` in "Task name" | The field takes 500 and not one more | 20 s |
| 52 | Input limits | Clear the field "Task name" | The grey words are back | 2 s |
| 53 | Input limits | Type `QA form <b>😀 سلام` in "Task name" | The characters stand as typed | 2 s |
| 54 | Input limits | Paste 2,001 letters `a` in "Description" | The field holds 2,000 and not one more | 10 s |
| 55 | Input limits | Clear the field "Description" | The grey words are back | 2 s |
| 56 | Input limits | Clear the field "Task instructions" | The field is empty | 2 s |
| 57 | Input limits | Paste 10,001 letters `a` in "Task instructions" | The field holds 10,000 and not one more | 15 s |
| 58 | Input limits | Clear the field "Task instructions" | The field is empty | 2 s |
| 59 | Input limits | Type `QA form` in "Task instructions" | The words stand in the field | 2 s |
| 60 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 61 | Error | Click "Create task" | The dialog stays with all your words, a red box "The network gate answered instead of the server." at its top, and the button can be pressed again | 10 s |
| 62 | Offline | Set up BROWSER-OFFLINE | The dialog stays | 2 s |
| 63 | Offline | Click "Create task" | A red box "Could not reach the schedules service. Check your connection and retry." at the top of the form, nothing is lost | 15 s |
| 64 | Offline | Set up BROWSER-ONLINE | The dialog is as before | 2 s |
| 65 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 66 | Loading | Click "Create task" | The button says "Saving…" with a turning ring, "Cancel" is greyed out | 2 s |
| 67 | Repeated press | Rapid-click "Saving…" | The presses do nothing | 3 s |
| 68 | Loading | Wait 15 seconds | The dialog is closed and one card "QA form <b>😀 سلام" is in the list, its name shown as text; the gate's page counts one request to create | 15 s |
| 69 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 70 | Refresh | Click "New task" | An empty form | 3 s |
| 71 | Refresh | Type `QA lost` in "Task instructions" | The words stand in the field | 2 s |
| 72 | Refresh | Reload | The browser asks whether to leave the page because changes may not be saved | 3 s |
| 73 | Refresh | Click the browser's button that reloads | The list with no dialog and no "QA lost" | 15 s |
| 74 | Session ends while idle | Click "New task" | The dialog "New task" | 3 s |
| 75 | Session ends while idle | Set up SESSION-REVOKED | The form is still open in the first browser | 5 s |
| 76 | Session ends while idle | Type `QA idle` in "Task instructions" | The words stand in the field | 2 s |
| 77 | Session ends mid-action | Click "Create task" | A red box "Your session has expired. Sign in again to continue." at the top of the form, the words stay, no card "QA idle" | 15 s |
| 78 | Session ends mid-action | Reload | The browser asks whether to leave the page because changes may not be saved | 3 s |
| 79 | Session ends mid-action | Click the browser's button that reloads | The sign-in page | 15 s |
| 80 | Session ends mid-action | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 81 | Session ends mid-action | Open `http://localhost:3000/chat/schedules` | The list holds no "QA idle", and no typed words came back | 15 s |
| 82 | Empty | Open `http://localhost:3000/chat/schedules` | The list. A page that has no schedule says "No scheduled tasks yet" instead | 10 s |

### Pass

Each frequency showed its own fields, every bad value was refused with its own words and nothing was saved until all were good, and one press of "Create task" made one schedule.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited. Write the values that were in the form.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the schedule "QA form <b>😀 سلام": three dots, "Delete", "Delete task".

## Flow SCHED-MANAGE-03: Pause, edit, filter, share and delete

Covers: `menu:web/schedule-card`, `dialog:web/schedules-page`, `panel:web/schedule-run-history`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/schedules`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: two schedules made with "New task": "QA one" (Frequency "Daily", instructions `QA short`) and "QA two" (Frequency "Weekly", instructions `QA short`).
- Anchors: the tabs "All 2" and "Active 2" above the list; "Sort by Next run" at the top right; each task is one line: its name, which opens the details, its next run, a switch and three dots.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the switch on "QA one" ("Pause QA one") | "Task paused.", the line says "Paused", and a tab "Paused 1" appears | 5 s |
| 2 | Click the tab "Paused 1" | Only "QA one" is listed | 2 s |
| 3 | Click the tab "All 2" | Both tasks | 2 s |
| 4 | Click "Sort by Next run", top right | A menu with "Next run" (selected) and "Recently created" | 2 s |
| 5 | Choose "Recently created" | "QA two" is first and the button says "Sort by Recently created" | 2 s |
| 6 | Click the three dots on "QA two" | "Edit" is in the menu | 2 s |
| 7 | Click "Edit" | A dialog "Edit task" with "QA two" filled in and the button "Save changes" | 3 s |
| 8 | Type `QA two edited` in "Description" | The words stand in the field | 2 s |
| 9 | Click "Save changes" | "Task saved." and the opened line shows "QA two edited" | 10 s |
| 10 | Click the three dots on "QA two" | The menu opens | 2 s |
| 11 | Click "Notification settings" | The same dialog "Edit task" opens at its top, with the notification switches further down | 2 s |
| 12 | Click "Cancel" | The dialog closes without a question | 2 s |
| 13 | Click the three dots on "QA one" | "Run now" is greyed out | 2 s |
| 14 | Click the switch on "QA one" ("Resume QA one") | "Task resumed." and the line says "Next run" | 5 s |
| 15 | Click the three dots on "QA one" | The menu opens | 2 s |
| 16 | Click "Share" | A dialog titled Share “QA one” with "Anyone with the link can see this task's name, instructions and timing as they are now, and add a copy to their own tasks. Run history, results and connectors stay private, and later edits stay private until you share again.", a short turning ring, then "Create link" | 5 s |
| 17 | Click "Create link" | A field "Share link" with an address that holds `/share/schedules/`, and the buttons "Copy link", "Stop sharing" and "Update link" | 5 s |
| 18 | Click "Copy link" | A toast "Link copied" | 3 s |
| 19 | Press Escape | The share dialog closes | 2 s |
| 20 | Click the three dots on "QA one" | The menu opens | 2 s |
| 21 | Click "Share" | After a short turning ring the field "Share link" with the same address, "Copy link", "Stop sharing" and "Update link"; no "Create link" | 5 s |
| 22 | Click "Update link" | A toast "Link updated", the address does not change | 5 s |
| 23 | Click "Stop sharing" | A question "Stop sharing this task?" with "The link stops working for everyone who has it. Copies people already made stay theirs. Sharing again creates a new link." | 2 s |
| 24 | Click "Stop sharing" in the question | A toast "Sharing stopped", the field is gone and the dialog offers "Create link" again | 5 s |
| 25 | Press Escape | The share dialog closes | 2 s |
| 26 | Click the three dots on "QA one" | "Run history" is in the menu | 2 s |
| 27 | Click "Run history" | "No runs recorded yet." under "Run history", and below it a fold "Triggers for QA one" | 5 s |
| 28 | Click the three dots on "QA one" | "Hide run history" is in the menu | 2 s |
| 29 | Click "Hide run history" | The history part closes | 2 s |
| 30 | Click the three dots on "QA two" | The menu opens | 2 s |
| 31 | Click "Delete" | A question "Delete task?" with Delete “QA two”, its run history and event triggers. This action cannot be undone. and the buttons "Cancel" and "Delete task" | 2 s |
| 32 | Click "Cancel" | Both cards are still there | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Repeated press | Rapid-click the switch on "QA one" | It ends in one state, "Next run" or "Paused", that matches the switch; reload would show the same. No red note | 15 s |
| 34 | Repeated press | Click the three dots on "QA two" | The menu opens | 2 s |
| 35 | Repeated press | Click "Delete" | The question "Delete task?" | 2 s |
| 36 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 37 | Repeated press | Rapid-click "Delete task" | The button says "Deleting…" and is greyed out, then "Task deleted." and only "QA two" is gone; the gate counts one delete | 20 s |
| 38 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 40 | Error | Click the switch on "QA one" | A red note on the card "The network gate answered instead of the server. Retry the action when ready." and the switch does not change | 10 s |
| 41 | Offline | Set up BROWSER-OFFLINE | The page stays | 2 s |
| 42 | Offline | Click the switch on "QA one" | A red note on the card "Could not reach the schedules service. Check your connection and retry. Retry the action when ready." and the switch does not change | 15 s |
| 43 | Offline | Set up BROWSER-ONLINE | The page stays | 2 s |
| 44 | Offline | Click the switch on "QA one" | The state changes and the red note is gone | 10 s |
| 45 | Input limits | Click the three dots on "QA one" | "Edit" is in the menu | 2 s |
| 46 | Input limits | Click "Edit" | The dialog "Edit task" | 3 s |
| 47 | Input limits | Clear the field "Task instructions" | The field is empty | 2 s |
| 48 | Input limits | Click "Save changes" | "Enter instructions for the scheduled task." and nothing saved | 2 s |
| 49 | Session ends mid-action | Type `QA short edited` in "Task instructions" | The words stand in the field | 2 s |
| 50 | Session ends mid-action | Set up SESSION-REVOKED | The dialog stays in the first browser | 5 s |
| 51 | Session ends mid-action | Click "Save changes" | A red box "Your session has expired. Sign in again to continue." at the top of the dialog; the typed words stay | 15 s |
| 52 | Session ends mid-action | Reload | The browser asks whether to leave the page because changes may not be saved | 3 s |
| 53 | Session ends mid-action | Click the browser's button that reloads | The sign-in page | 15 s |
| 54 | Session ends mid-action | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 55 | Session ends mid-action | Open `http://localhost:3000/chat/schedules` | The card "QA one" still shows the instructions `QA short` | 15 s |
| 56 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the list | 5 s |
| 57 | Session ends while idle | Click the switch on "QA one" | A red note on the card "Your session has expired. Sign in again to continue. Retry the action when ready." and the switch does not change | 15 s |
| 58 | Session ends while idle | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 59 | Session ends while idle | Open `http://localhost:3000/chat/schedules` | "QA one" in the state it had before the press | 15 s |
| 60 | Refresh | Reload | "QA one" in the same state, and "Sort by Next run" again | 15 s |
| 61 | Empty | Type `zzz` in the search box | `No tasks matching "zzz"` with "Show all tasks" | 3 s |
| 62 | Empty | Click "Show all tasks" | "QA one" is back | 2 s |

### Pass

Pause, resume, edit, share, stop sharing and delete each did one thing, said so in words, and left the other schedule untouched; a failure changed nothing and said how to try again.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited. Add the gate page's list of requests.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE and close the second browser.
2. Delete "QA one" and any "QA two": three dots, "Delete", "Delete task".

## Flow SCHED-TEMPLATE-04: Templates and a plan without schedules

Covers: `dialog:web/schedules-page`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/schedules`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no schedules on `premium` or `free`.
- Anchors: "No scheduled tasks yet"; under "Or start from one of these" six cards.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the six cards | "Weekly review" (Fridays at 4:00 PM), "Meeting prep" (Weekdays at 7:30 AM), "Inbox triage" (Weekdays at 9:00 AM), "Content ideas" (Mondays at 10:00 AM), "Daily briefing" (Weekdays at 8:00 AM) and "Monitor a page" (Every hour), each with a line of description | 10 s |
| 2 | Click "Monitor a page" | "New task" filled in: the name "Monitor a page", "Frequency" "Interval" every 1 "Hours", and a field "Page to watch" with "The server reads this page on each check and compares it with the last one. The task runs, and you are told, only when it changed." | 3 s |
| 3 | Click "Create task" | "Enter the https address of the page to watch." and nothing saved | 2 s |
| 4 | Click "Cancel" | The dialog closes with no question; there is still no schedule | 2 s |
| 5 | Click "Weekly review" | "New task" with the name "Weekly review", "Weekly", only Friday selected and 16:00 | 3 s |
| 6 | Click "Create task" | A line "Weekly review" with its next run | 10 s |
| 7 | Click the arrow beside "New task" | "Create from scratch" and "Start from a template" | 2 s |
| 8 | Click "Start from a template" | A box "Start from a template" above the list with "Opens a filled-in form to review before saving." and the six cards | 2 s |
| 9 | Click the x of that box ("Close templates") | The box is gone | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Repeated press | Click the arrow beside "New task" | The menu opens | 2 s |
| 11 | Repeated press | Click "Start from a template" | The box of cards | 2 s |
| 12 | Repeated press | Rapid-click "Inbox triage" | One form opens and no schedule exists until you press "Create task" | 3 s |
| 13 | Refresh | Reload | The page reloads and the browser asks nothing, because nothing in the form was changed | 15 s |
| 14 | Refresh | Look | "Weekly review" only | 15 s |
| 15 | Input limits | Look | A template card has no box to type in; the form it opens is tested in SCHED-FORM-02 | 2 s |
| 16 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 17 | Loading | Reload | Grey blocks, and no template cards until the list has arrived | 40 s |
| 18 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 19 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 20 | Error | Reload | A red box "The network gate answered instead of the server. Check your connection, then retry." with "Try again" and no cards | 20 s |
| 21 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Offline | Set up BROWSER-OFFLINE | The page stays | 2 s |
| 23 | Offline | Click "Try again" | A red box "Could not reach the schedules service. Check your connection and retry." with the same button; the words about the connection stand there once | 15 s |
| 24 | Offline | Set up BROWSER-ONLINE | The page stays | 2 s |
| 25 | Offline | Click "Try again" | "Weekly review" is listed | 15 s |
| 26 | Session ends while idle | Set up SESSION-END | The first tab has not moved: the title "Scheduled" is still on it | 5 s |
| 27 | Session ends mid-action | Reload | The sign-in page | 10 s |
| 28 | Session ends mid-action | Set up SIGN-IN free | A signed-in chat page | 20 s |
| 29 | Empty | Open `http://localhost:3000/chat/schedules` | "Upgrade plan" where "New task" was, "Scheduled tasks are available on Premium and higher plans.", "No scheduled tasks yet", "Upgrade to run tasks on a schedule from this account." and no template cards | 15 s |
| 30 | Empty | Click "Upgrade plan" | The settings window opens on "Billing" | 5 s |

### Pass

A template only filled the form and made nothing until "Create task", and an account without schedules in its plan saw the plan notice and no way to create one.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Sign in as `premium` and delete "Weekly review".

## Needs more than this Mac

| What | Why it cannot run here |
| --- | --- |
| A run that starts by itself at its time, "Skipped" rows, retries, "Run it once, late" | The local stack has no timer that starts scheduled runs. BLOCKED |
| An event schedule whose run waits for approval: "A run needs your approval. Approve or deny it in the run history. New events still start runs until the request expires; after that they are skipped until you resume the schedule. To stop them now, turn off its triggers.", "Review" | It needs an event from GitHub or Slack and a tool that asks. BLOCKED |
| A run that pauses for approval: "Paused: a run needed your approval. Approve or deny it in Run History; if the request expired, resume the schedule to run it again. If it has triggers, new events still start runs until the request expires.", "Review", "Waiting for your approval", "Needs approval". When its project is deleted meanwhile, the run ends as "Cancelled" with "The project of this task was deleted, so the task is paused. Resume it to run it without the project."; for a one-time task the second part is "If its time has passed, edit it to give it a new time. Then resume it to run it without the project." | It needs a tool that asks, from a connector, which is not released. BLOCKED |
| "Run now" pressed in a second window while the first run is still going: "This schedule is already running. Its result will be in the run history." on the card | It needs a run that lasts long enough to press twice, which spends usage. BLOCKED |
| "Run now" pressed again after its answer was lost: "No new run started, because your earlier Run now already ran. Press Run now again to start another." above the list | The network must fail after the run started and before its answer. BLOCKED |
| "Connect one", "Reading your connectors…", "Try again" under "Connectors" | Connectors are not released; the form only says "Connectors for scheduled runs are coming soon." BLOCKED |
| "Load more tasks", "Loading more…", "Try again" under the list | Needs more than 50 schedules on one account. BLOCKED |
| "Load More Runs", "Loading More…", "Retry Loading More Runs", "Show more results" | Needs more than 20 runs on the account. BLOCKED |
| The grey blocks of a loading run history | They show only while the history is read, which is too short to judge without a slow connection of your own |
| "Loading…" on "Show more results" | Shows only while the next page of results loads, which needs more than 20 runs. BLOCKED |
| The tabs "Completed" and "Expired" | They appear only when a one-time run has happened or an end date has passed, and nothing starts timed runs here. BLOCKED |
| "Custom window (keep as saved)" in "Only run during" | Only a schedule saved through the programming interface with its own hours shows it. BLOCKED |
| "Run as agent", "No agent", "An agent you can no longer use" | Needs an agent of the account; the flows of `agents/agents.md` make one. Then the form shows the list "Run as agent" with "No agent" first |
| "Project instructions and files", "All Projects", "No scheduled tasks in this project yet", "New task in this project" | Needs a project with its own "Scheduled" part; covered when the account has one |
