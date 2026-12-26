# Phone: schedules and reminders

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Scheduled tasks in AGI Mobile: the list, the form, the quick bar, run history, and the screen that reviews an Apple Reminder. Event triggers are in `schedule-triggers.md`. Notification settings and reminder notifications are in `settings-notifications-and-permissions.md`.

## Covers

- `mobile:/schedules`
- `mobile:/schedules/create`
- `mobile:/schedules/runs`
- `mobile:/reminder-review`
- `panel:mobile/cloud-schedules-gate`
- `panel:mobile/schedule-card`
- `panel:mobile/schedule-form`
- `menu:mobile/recurrence-picker`
- `dialog:mobile/timezone-picker-field`
- `panel:mobile/schedule-access-section`
- `panel:mobile/schedule-date-time-field`
- `panel:mobile/schedule-run-history`
- `dialog:mobile/quick-schedule`
- `panel:mobile/reminders-index`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND, PHONE-OFFLINE and PHONE-FILES. Every flow starts with the app already on the simulator or emulator.

- **PHONE-LOG-OUT.** Tap the menu button at the top left, tap "Settings", scroll to the end, tap "Log out", then "Log out" in the question.
- **PHONE-LINK path.** Opens one screen of the app. iPhone: Run `xcrun simctl openurl booted "agiworkforce:///path"`. Android: Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce:///path"`. Put the path named in the step.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-SCHEDULES.** Tap the menu button at the top left, tap "More", tap "Schedules".
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.

## Flow MOBILE-SCHED-01: Create a schedule, run it now and read the result

Covers: `mobile:/schedules`, `mobile:/schedules/create`, `panel:mobile/schedule-form`, `menu:mobile/recurrence-picker`, `dialog:mobile/timezone-picker-field`, `panel:mobile/schedule-access-section`, `panel:mobile/schedule-date-time-field`, `panel:mobile/schedule-card`, `panel:mobile/schedule-run-history`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode (Set up PHONE-SIGN-IN lane-mobile), phone upright.
- State: Gate on Normal. Run `pnpm dev:accounts reset lane-mobile` first, so there are no schedules.
- Anchors: the title "Scheduled" with a back arrow ("Go back") at the left, a clock ("Scheduled runs") and a plus ("Create schedule") at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SCHEDULES | Grey blocks, then "No Schedules", "Tasks that AGI Cloud runs at the times you choose. It looks for due runs every 15 minutes.", "How schedules work", "Try a template" and a button "Create Schedule" above a bar with "Schedule a task" | 15 s |
| 2 | Tap "Create Schedule" | "New Schedule" with "Schedule Name" ("e.g., Daily news summary"), "Prompt" ("What should the AI do?") and a box "Prompt-only context" about files not being reused | 8 s |
| 3 | Look further down | "Model", "Recurrence" with "Once", "Daily", "Weekly", "Monthly", the note "Schedules are checked every 15 minutes, so a run can start later in the 15-minute Cloud window.", "Preferred time", "Agent" with "Run this schedule as one of your agents, with its instructions and tools." and "No agent", "Time zone", "Create Schedule" and "Cancel". No "Connectors" part | 8 s |
| 4 | Type `QA daily` in "Schedule Name" | The words are in the field | 3 s |
| 5 | Type `QA short` in "Prompt" | The words are in the field | 3 s |
| 6 | Tap the model row (read as "Model:" and its name) | The model sheet opens | 8 s |
| 7 | Tap "Close model picker" | The form is as before | 5 s |
| 8 | Tap "Weekly" (read as "Recurrence: Weekly") | "Days" with "Su", "Mo", "Tu", "We", "Th", "Fr", "Sa", none filled | 3 s |
| 9 | Tap "Mo" (read as "Monday") | "Mo" is filled | 3 s |
| 10 | Tap "Mo" again | It is no longer filled | 3 s |
| 11 | Tap "Monthly" | "Day of Month" with a row of numbers | 3 s |
| 12 | Tap the number 5 (read as "Day 5") | It is filled | 3 s |
| 13 | Tap "Once" | "Date" with "Choose a date" | 3 s |
| 14 | Tap "Choose a date" | iPhone: a calendar opens under the field. Android: a date dialog. Days before today are faded | 5 s |
| 15 | Tap tomorrow's day | The field shows that day with its weekday and year; "Preferred time" keeps its time and never reads "Choose a time" | 3 s |
| 16 | Tap "OK" (Android only; BLOCKED on iPhone) | The dialog closes and the field shows the day | 3 s |
| 17 | Tap "Daily" | The "Date" part is gone | 3 s |
| 18 | Tap "Preferred time" (read as "Preferred time:" and the time) | iPhone shows turning wheels; Android shows a clock dialog | 5 s |
| 19 | Tap "Preferred time" again (iPhone only; BLOCKED on Android) | The wheels close and the row shows the time | 5 s |
| 20 | Tap "OK" (Android only; BLOCKED on iPhone) | The clock closes and the row shows the time | 5 s |
| 21 | Tap "Time zone" (read as "Time zone:" and its name) | A sheet "Time zone" with "Search time zones"; this device's zone has "(this device)" | 5 s |
| 22 | Type `Chicago` in "Search time zones" | The list shows "America/Chicago" | 3 s |
| 23 | Tap the x at the top ("Close time zones") | The form; the time zone is as before | 5 s |
| 24 | Tap "Time zone" | The sheet with an empty search field | 5 s |
| 25 | Tap this phone's own zone, the row with "(this device)" | The sheet closes and "Time zone" names that zone | 5 s |
| 26 | Tap "Create Schedule" | The button says "Loading...", then the list with a card "QA daily", its switch on, "QA short", "Daily at" and the time, "Not run yet", "Next run:" with "in" and a time, and "History" | 20 s |
| 27 | Tap the three dots (read "More actions for QA daily") | A sheet "QA daily" with "Run now", "Pause", "Show history" ("Hide history" while it is open), "Edit" and "Delete" in red | 5 s |
| 28 | Tap "Run now" | The sheet closes; "Starting…" on the card, then "Run history" opens under it | 30 s |
| 29 | Look at the row | "Completed" with a duration, "Short answer from the test model." and "just now"; the card says "Last run" and a time | 30 s |
| 30 | Tap the round arrow ("Refresh run history") | A small ring, then the same row | 15 s |
| 31 | Tap the flag ("Report this run") | A sheet "Report this run" with reasons, "Save report" faded and "Cancel" | 5 s |
| 32 | Tap "Cancel" | The card again | 3 s |
| 33 | Tap "History" (read as "Hide run history") | The history closes; the control now reads "Show run history" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 35 | Loading | Set up PHONE-RESTART | The app opens | 15 s |
| 36 | Loading | Set up PHONE-SCHEDULES | Grey blocks, never "No Schedules", until "QA daily" shows | 40 s |
| 37 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 38 | Repeated press | Rapid-tap "History" | "Run history" is open once: five presses open it, four leave it closed. Write the count you reached | 8 s |
| 39 | Repeated press | Tap the three dots on "QA daily" | The sheet | 5 s |
| 40 | Repeated press | Rapid-tap "Run now" | The sheet closes and one new row arrives, not two; Terminal 1 printed one more numbered line. If "Edit Schedule" opened from the last presses, tap "Go back" | 30 s |
| 41 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 42 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 43 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 44 | Session ends mid-action | Set up PHONE-SCHEDULES | The list with "QA daily" | 15 s |
| 45 | Session ends mid-action | Tap the plus ("Create schedule") | "New Schedule" | 5 s |
| 46 | Session ends mid-action | Type `half a name` in "Schedule Name" | The words are in the field | 3 s |
| 47 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 48 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 49 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 50 | Session ends mid-action | Set up PHONE-SCHEDULES | The list holds no "half a name"; the form was not kept | 15 s |
| 51 | Input limits | Tap the plus ("Create schedule") | An empty form | 5 s |
| 52 | Input limits | Tap "Create Schedule" | "Name is required" and "Prompt is required" under the fields; no card is made | 5 s |
| 53 | Input limits | Type `😀 <b>x</b> مرحبا` in "Schedule Name" | The characters show as text | 3 s |
| 54 | Input limits | Paste 10001 characters into "Prompt" | The field holds them all and the page still scrolls to the button | 10 s |
| 55 | Input limits | Tap "Create Schedule" | A red box "Prompt must be 10,000 characters or less"; the words stay | 20 s |
| 56 | Input limits | Tap "Weekly" | "Days" with none filled | 3 s |
| 57 | Input limits | Tap "Create Schedule" | "Select at least one day" under the days; no card is made | 5 s |
| 58 | Input limits | Tap "Once" | "Choose a date" | 3 s |
| 59 | Input limits | Tap "Create Schedule" | "Date is required for one-time schedules" under the date | 5 s |
| 60 | Input limits | Tap "Go back" | "Discard changes?" with "You have unsaved changes.", "Discard" and "Keep Editing" | 5 s |
| 61 | Input limits | Tap "Keep Editing" | The form with your words | 3 s |
| 62 | Input limits | Tap "Cancel" | The same question | 5 s |
| 63 | Input limits | Tap "Discard" | The list, and no new card | 8 s |
| 64 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 65 | Empty | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 66 | Empty | Set up PHONE-SCHEDULES | "Scheduled tasks aren't included in your plan" and "Free Cloud chat remains available."; no plus, no "Create Schedule", no price and no plan button | 15 s |
| 67 | Empty | Set up PHONE-LINK schedules/create | The same title and sentence with a back arrow only | 10 s |
| 68 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 69 | Error | Set up PHONE-RESTART | The app opens | 15 s |
| 70 | Error | Set up PHONE-SCHEDULES | "Scheduled tasks could not be loaded" with "Check your connection and try again." and "Try Again" (read "Retry loading scheduled tasks"), never the words of an empty list | 30 s |
| 71 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 72 | Error | Tap "Try Again" | Grey blocks, then "Scheduled tasks aren't included in your plan" | 15 s |
| 73 | Error | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 74 | Error | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 75 | Error | Set up PHONE-SCHEDULES | The list | 15 s |
| 76 | Error | Tap the plus ("Create schedule") | An empty form | 5 s |
| 77 | Error | Type `QA err` in "Schedule Name" | The words are in the field | 3 s |
| 78 | Error | Type `QA short` in "Prompt" | The words are in the field | 3 s |
| 79 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 80 | Error | Tap "Create Schedule" | The button says "Loading...", then a red box "Could not create this task. Check your connection and retry."; the form keeps your words | 30 s |
| 81 | Error | Tap "Go back" | "Discard changes?" with "You have unsaved changes." | 5 s |
| 82 | Error | Tap "Keep Editing" | The form with "QA err", "QA short" and the red box | 3 s |
| 83 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 84 | Error | Tap "Create Schedule" | The list with one card "QA err" | 20 s |
| 85 | Offline | Set up PHONE-SCHEDULES | The list | 15 s |
| 86 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 87 | Offline | Tap the three dots on "QA daily" | The sheet | 5 s |
| 88 | Offline | Tap "Run now" | A red line on the card: "Could not reach the server. Check your connection and try again." | 30 s |
| 89 | Offline | Swipe from the top of the list downward | A red bar "Could not load scheduled tasks. Check your connection and retry." with "Dismiss", and the card stays | 30 s |
| 90 | Offline | Tap "Dismiss" | The bar is gone | 3 s |
| 91 | Offline | Set up PHONE-OFFLINE | The phone shows that it has no network; BLOCKED for an agent on the iPhone simulator | 20 s |
| 92 | Offline | Tap the switch on "QA daily" | It turns off, then on again, with a red bar "Could not change this task. Check your connection and retry."; BLOCKED where the row above is | 30 s |
| 93 | Offline | Set up PHONE-ONLINE | The network is back | 20 s |
| 94 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 95 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 96 | Refresh | Set up PHONE-SCHEDULES | "QA daily" with its last run and "QA err"; no card from the dropped forms | 15 s |
| 97 | Refresh | Tap the three dots on "QA err" | The sheet | 5 s |
| 98 | Refresh | Tap "Delete" (red) | "Delete schedule?" with ""QA err" stops running, and its run history and event triggers are deleted. This cannot be undone." | 5 s |
| 99 | Refresh | Tap "Delete" in the question | "QA err" is gone and "QA daily" stays | 15 s |

### Pass

One press created one schedule, "Run now" made one run with the test model's answer, and no refused or failed form saved anything.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the schedule's name, the card's words and the lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Delete "QA daily" from its three dots menu.
2. Run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-SCHED-02: Quick schedule, templates, pause, edit, delete and the runs page

Covers: `mobile:/schedules`, `mobile:/schedules/create`, `mobile:/schedules/runs`, `dialog:mobile/quick-schedule`, `panel:mobile/schedule-card`, `panel:mobile/schedule-form`, `panel:mobile/schedule-run-history`, `panel:mobile/cloud-schedules-gate`

First run: to confirm

### Preconditions and visual anchors

- Start: the Scheduled screen signed in as `lane-mobile` with one schedule "QA daily" (made in the flow above) and no other.
- State: Gate on Normal.
- Anchors: the card; below it "Try a template"; at the bottom a bar with a button ("Open detailed schedule form"), a field "Schedule a task", a microphone and an arrow ("Continue scheduling task").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA short` in "Schedule a task" | The arrow is no longer faded | 3 s |
| 2 | Tap the arrow ("Continue scheduling task") | A sheet "Quick Schedule" with "When should it run?" (grey words e.g. "Every day at 9am"), four suggestions, "What should the AI do?" holding "QA short" (empty it shows "e.g. Summarise today's news headlines"), and a faded "Create Schedule" | 8 s |
| 3 | Tap "Weekdays at 8am" | A line reads "Weekdays at 08:00" and "Create Schedule" is filled | 3 s |
| 4 | Clear the first field | The field is empty and the line is gone | 3 s |
| 5 | Type `sometimes` in the first field | "Could not understand the schedule. Try "Every day at 9am" or "January 5 at 9am"." | 3 s |
| 6 | Tap the x in the first field ("Clear") | The field is empty | 3 s |
| 7 | Tap "Every Monday at 10am" | The line reads "Every Mon at 10:00" | 3 s |
| 8 | Tap "Create Schedule" | The sheet closes, the bar is empty and a new card "QA short" shows with "Every Mon at 10:00 AM" | 20 s |
| 9 | Scroll to "Try a template" | "Pick a starting point, then confirm the prompt, time, and model." and the cards "Meeting prep", "Inbox triage", "Content ideas", "Daily briefing", "Monitor a topic", "Weekly review" | 5 s |
| 10 | Tap "Daily briefing" (read as "Use Daily briefing template") | "New Schedule" with "Daily briefing" as the name, and its prompt and time filled | 8 s |
| 11 | Tap "Go back" | The list, with no question and no new card | 5 s |
| 12 | Tap "Filter schedules: Paused" | "No paused schedules." | 5 s |
| 13 | Tap "Filter schedules: Completed" | "No completed schedules." | 5 s |
| 14 | Tap "Filter schedules: All" | Both cards, and the pill reads "All (2)" | 5 s |
| 15 | Tap the three lines icon ("Sort schedules") | "Sort by" with "Next run" and "Recently created" | 3 s |
| 16 | Tap "Recently created" (read as "Sort schedules by Recently created") | The row closes and the newest card is first | 5 s |
| 17 | Tap the switch on "QA daily" | The switch is off and the card stays in place | 15 s |
| 18 | Tap "Filter schedules: Active" | "QA daily" is not listed | 5 s |
| 19 | Tap "Filter schedules: Paused" | "QA daily" alone | 5 s |
| 20 | Tap the three dots | The sheet with "Resume" and no "Run now", and the words "Resume this schedule to run it now." | 5 s |
| 21 | Tap "Resume" | "No paused schedules." | 15 s |
| 22 | Tap the card "QA daily" (read as "Schedule: QA daily, Daily at" and the time) | "Edit Schedule" with its values, "Triggers" at the top right (read "Event triggers for this schedule"), "Save Changes", "Cancel" and "Delete Schedule" | 10 s |
| 23 | Type ` 2` at the end of "Schedule Name" | The name reads "QA daily 2" | 3 s |
| 24 | Tap "Save Changes" | The list shows "QA daily 2" | 15 s |
| 25 | Tap the clock at the top ("Scheduled runs") | "Scheduled runs" with a row for the run, "Completed" and its time, a speech bubble ("Open chat") and a flag ("Report this run") | 10 s |
| 26 | Tap the speech bubble ("Open chat") | The chat of that run | 10 s |
| 27 | Set up PHONE-LINK schedules/runs | The runs page | 10 s |
| 28 | Tap the row (read as the name, "Completed" and the time) | "Edit Schedule" | 10 s |
| 29 | Tap "Delete Schedule" | "Delete schedule?" with ""QA daily 2" stops running, and its run history and event triggers are deleted. This cannot be undone.", "Cancel" and "Delete" | 5 s |
| 30 | Tap "Cancel" | The form | 3 s |
| 31 | Tap "Delete Schedule" | The same question | 3 s |
| 32 | Tap "Delete" | A ring, then the runs page again with no row of "QA daily 2" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 34 | Loading | Tap "Go back" | The screen before | 5 s |
| 35 | Loading | Set up PHONE-LINK schedules/runs | Four grey blocks, never "No scheduled runs", until the answer comes | 40 s |
| 36 | Loading | Look when the blocks are gone | "No scheduled runs" with "Runs from your scheduled tasks appear here." | 10 s |
| 37 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 38 | Repeated press | Set up PHONE-LINK schedules | The list with "QA short" | 10 s |
| 39 | Repeated press | Tap the button at the left of the bottom bar ("Open detailed schedule form") | "New Schedule", once | 8 s |
| 40 | Repeated press | Tap "Go back" | The list | 5 s |
| 41 | Repeated press | Type `QA twice` in "Schedule a task" | The words are in the field | 3 s |
| 42 | Repeated press | Tap the arrow | "Quick Schedule" | 8 s |
| 43 | Repeated press | Tap "Every day at 9am" | The read back line | 3 s |
| 44 | Repeated press | Rapid-tap "Create Schedule" | One new card "QA twice", not two | 20 s |
| 45 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 46 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 47 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 48 | Session ends mid-action | Set up PHONE-SCHEDULES | The list | 15 s |
| 49 | Session ends mid-action | Type `half a task` in "Schedule a task" | The words are in the field | 3 s |
| 50 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 51 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 52 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 53 | Input limits | Set up PHONE-SCHEDULES | "QA short" and "QA twice"; the bar is empty: "half a task" is not kept | 15 s |
| 54 | Input limits | Type three spaces in "Schedule a task" | The arrow stays faded | 3 s |
| 55 | Input limits | Type `😀 <b>x</b>` in "Schedule a task" | The characters show as text | 3 s |
| 56 | Input limits | Tap the arrow | "Quick Schedule" | 8 s |
| 57 | Input limits | Type `every hour` in the first field | "Could not understand the schedule. Try "Every day at 9am" or "January 5 at 9am"." and "Create Schedule" faded | 3 s |
| 58 | Input limits | Tap the x of the sheet ("Close quick schedule") | The list; no card is made and the words stay in the bar | 3 s |
| 59 | Empty | Set up PHONE-LINK schedules/runs | "No scheduled runs" with "Runs from your scheduled tasks appear here.": neither card has run | 15 s |
| 60 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 61 | Error | Set up PHONE-RESTART | The app opens | 15 s |
| 62 | Error | Set up PHONE-LINK schedules/runs | "Scheduled runs could not be loaded", "Could not load scheduled runs. Check your connection and retry." and "Try Again" ("Retry loading scheduled runs") | 30 s |
| 63 | Error | Set up PHONE-LINK schedules/create?id=nothing | "Schedule could not be loaded" with "The schedule could not be loaded. Check your connection and try again." and "Try Again" ("Retry loading schedule"); "Loading schedule…" can stand there first | 30 s |
| 64 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 65 | Error | Tap "Try Again" | "Schedule not found" with "It may have been deleted, or this account may not have access to it." | 20 s |
| 66 | Error | Tap "Go back" | The screen before | 5 s |
| 67 | Error | Set up PHONE-SCHEDULES | "QA short" and "QA twice" | 15 s |
| 68 | Error | Tap the three dots on "QA twice" | The sheet | 5 s |
| 69 | Error | Tap "Run now" | "Run history" opens with "Completed" and the test model's answer | 40 s |
| 70 | Offline | Set up PHONE-LINK schedules/runs | One row "QA twice" with "Completed" | 10 s |
| 71 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 72 | Offline | Swipe from the top of the list downward | The row stays; under it a red line "Could not load scheduled runs. Check your connection and retry." (read "Retry loading scheduled runs") | 30 s |
| 73 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 74 | Offline | Tap that red line | The line is gone and the row stays | 15 s |
| 75 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 76 | Refresh | Set up PHONE-SCHEDULES | "QA short" and "QA twice" are there, "QA daily 2" is not, and "Sort schedules" has "Next run" chosen | 15 s |
| 77 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 78 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 79 | Refresh | Set up PHONE-LINK schedules | "Schedules run in AGI Cloud" with "Schedules run in AGI Cloud; only the ones you create here are sent." and "Switch to AGI Cloud" | 10 s |
| 80 | Refresh | Tap "Switch to AGI Cloud" | The list of schedules | 10 s |

### Pass

Every change asked for was made once, a delete needed a second tap, and filters, sort and the runs page showed what the cards said.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the card names, the filter chosen and the words of any bar.

### Reset

1. Set up GATE-NORMAL. Delete the schedules this flow made and run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-SCHED-04: Review a reminder before it is created

Covers: `mobile:/reminder-review`, `panel:mobile/reminders-index`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`. The iPhone simulator has the Reminders app.
- State: Reminders access was not asked before. The path used below is `reminder-review?title=QA%20reminder`.
- Anchors: a back arrow ("Cancel reminder") with "Review Reminder" at the top.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK reminder-review?title=QA%20reminder | "Review Reminder", "Create an Apple Reminder", "Nothing is created until you review these details and tap Create Reminder.", "Reminder" holding "QA reminder" (empty it shows "What should you be reminded about?"), "Date (optional)" ("YYYY-MM-DD"), "Time (optional)" ("HH:mm"), a box of notes and "Create Reminder" | 10 s |
| 2 | Look at the box | It says that a date without a time creates an all-day reminder, both blank an undated one, and that only this reminder is written and no model sees it | 3 s |
| 3 | Tap "Create Reminder" | iPhone: the phone asks for Reminders access. Android: a red box "Apple Reminders integration is available only on iOS." and nothing is made | 8 s |
| 4 | Tap "Allow Full Access" (iPhone only; BLOCKED on Android) | "Creating…", then "Reminder Created" with "The reviewed reminder was added without a due date." and "Done" | 10 s |
| 5 | Tap "Done" (iPhone only; BLOCKED on Android) | The screen closes | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 6 | Loading | Look at the button right after a press on "Create Reminder" (iPhone only; BLOCKED on Android) | "Creating…" with a ring, faded, until the box shows | 5 s |
| 7 | Repeated press | Set up PHONE-LINK reminder-review?title=QA%20once | The form | 10 s |
| 8 | Repeated press | Rapid-tap "Create Reminder" | iPhone: one box "Reminder Created", and the Reminders app holds "QA once" once. Android: the one red box about iOS | 10 s |
| 9 | Repeated press | Tap "Done" (iPhone only; BLOCKED on Android) | The screen closes | 5 s |
| 10 | Session ends while idle | Set up PHONE-LINK reminder-review?title=QA%20idle | The form holds "QA idle" | 10 s |
| 11 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 12 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 13 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 14 | Session ends mid-action | Set up PHONE-LINK reminder-review?title=half | The form holds "half" | 10 s |
| 15 | Session ends mid-action | Type ` a thought` at the end of "Reminder" | The field reads "half a thought" | 3 s |
| 16 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 17 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 18 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen; nothing was created and the typed words are gone | 90 s |
| 19 | Input limits | Set up PHONE-LINK reminder-review?title=limits | The form holds "limits" | 10 s |
| 20 | Input limits | Clear "Reminder" | The field is empty | 3 s |
| 21 | Input limits | Tap "Create Reminder" | iPhone: "Add a reminder title." Android: "Apple Reminders integration is available only on iOS." | 5 s |
| 22 | Input limits | Paste 501 characters into "Reminder" | The field holds 500 at most | 5 s |
| 23 | Input limits | Type `14:00` in "Time (optional)" | The words are in the field | 3 s |
| 24 | Input limits | Tap "Create Reminder" | "Add a date before adding a time." | 5 s |
| 25 | Input limits | Type `2020-01-01` in "Date (optional)" | The words are in the field | 3 s |
| 26 | Input limits | Tap "Create Reminder" | "Choose a future date and time." | 5 s |
| 27 | Input limits | Clear "Time (optional)" | The field is empty | 3 s |
| 28 | Input limits | Tap "Create Reminder" | "Choose today or a future date." | 5 s |
| 29 | Input limits | Clear "Date (optional)" | The field is empty | 3 s |
| 30 | Input limits | Type `1/2/2027` in "Date (optional)" | The words are in the field | 3 s |
| 31 | Input limits | Tap "Create Reminder" | "Enter the date as YYYY-MM-DD." | 5 s |
| 32 | Input limits | Clear "Date (optional)" | The field is empty | 3 s |
| 33 | Input limits | Type `2027-02-30` in "Date (optional)" | The words are in the field | 3 s |
| 34 | Input limits | Tap "Create Reminder" | "Enter a valid calendar date." | 5 s |
| 35 | Input limits | Type `25:00` in "Time (optional)" | The words are in the field | 3 s |
| 36 | Empty | Set up PHONE-LINK reminder-review | The form with three empty fields | 10 s |
| 37 | Error | Set up PHONE-LINK reminder-review?title=QA%20denied with Reminders access off (iPhone: Settings, Privacy, Reminders; a person does this) | The form | 10 s |
| 38 | Error | Tap "Create Reminder" | "Reminders Access Needed" with "Allow Reminders access in Settings to create this reminder.", "Cancel" and "Open Settings"; the sentence also stands in red on the form. BLOCKED on Android | 8 s |
| 39 | Error | Tap "Cancel" (iPhone only; BLOCKED on Android) | The form with "QA denied" and the red sentence | 3 s |
| 40 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 41 | Offline | Set up PHONE-LINK reminder-review?title=QA%20offline | The form; creating a reminder needs no server | 10 s |
| 42 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 43 | Refresh | Tap the back arrow ("Cancel reminder") | The screen before; nothing is made | 5 s |
| 44 | Refresh | Set up PHONE-RESTART | No reminder form comes back by itself | 15 s |

### Pass

A reminder was made only after "Create Reminder", once, and every wrong date or time was named.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the fields' contents and the sentence shown.

### Reset

1. Delete "QA reminder" and "QA once" in the Reminders app and turn Reminders access back.

## Flow MOBILE-SCHED-05: Needs more than this Mac

Covers: `panel:mobile/schedule-access-section`, `panel:mobile/schedule-run-history`, `panel:mobile/schedule-card`, `mobile:/schedules`, `mobile:/schedules/create`, `mobile:/schedules/runs`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`. Each step needs connectors, a timer that starts runs, a purchase build or much history.
- State: Write each step BLOCKED with what is missing.
- Anchors: the words the step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look for "Connectors" in the form; BLOCKED while connectors are not released | "Runs can use tools only from the connectors turned on here.", a switch "Every connected connector", "Loading…", the connector names or "No connectors are connected." | 10 s |
| 2 | Look at a card after a run that stopped for approval; BLOCKED without a tool that asks | "Paused for your approval, so approve or deny it in History. If it has triggers, new events still start runs until the request expires." (on an event schedule "A run needs your approval. Approve or deny it in the run history. New events still start runs until the request expires; after that they are skipped until you resume the schedule. To stop them now, turn off its triggers."), and in History "Needs approval" with "Approve" and "Deny" (read "Approve the step this run is waiting on") | 30 s |
| 3 | Look at a failed history load; BLOCKED when it cannot be made | "Run history unavailable. Try again." (read "Retry run history") when no run was shown yet; with runs on screen they stay under a red "Could not load run history. Check your connection and retry." | 30 s |
| 4 | Look at a schedule made on the web with a cron or hourly time; BLOCKED without one | "Edit this cadence on Web, or switch to Once, Daily, Weekly or Monthly." | 10 s |
| 5 | Look on a build that sells plans; BLOCKED on this build | "View Plans" (read "View plans for scheduled tasks") and "Upgrade to run unattended Cloud work. You can still pause or delete tasks." | 10 s |
| 6 | Scroll the runs page past 20 runs; BLOCKED with fewer | Older rows arrive; a failure reads "Could not load more runs. Check your connection and retry." (read "Retry loading more scheduled runs") | 30 s |
| 7 | Set up PHONE-LINK schedules while logged out; BLOCKED after sign-in until you log out | "Schedules run in AGI Cloud" with "Sign in to AGI Cloud", which opens "Log in or sign up" | 15 s |
| 8 | Press "Run now" after the answer to an earlier press was lost; BLOCKED unless the network failed while "Starting…" showed | "No new run started, because your earlier Run now already ran. Press Run now again to start another." on the card, and no new run in History | 120 s |
| 9 | Wait for a schedule's time to pass; BLOCKED because the local stack has no timer | A run with no press, and "Overdue" or a new "Next run:" | 900 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 11 | Loading | Set up PHONE-LINK schedules/create | The form; the agent names arrive later and nothing jumps out of view | 30 s |
| 12 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 13 | Repeated press | Rapid-tap "Approve" on a waiting run; BLOCKED without one | One decision | 30 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 15 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 16 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 17 | Session ends mid-action | Tap "Approve" on a waiting run with GATE-FAILING on; BLOCKED without a waiting run | A red line "The approval could not be sent. Check your connection and retry." above the run, which still has "Approve" and "Deny" | 30 s |
| 18 | Input limits | Tap every connector switch until all are off; BLOCKED without connectors | The master switch is off and the form still saves | 15 s |
| 19 | Empty | Set up PHONE-LINK schedules/create | Under "Agent" only "No agent" | 15 s |
| 20 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 21 | Error | Set up PHONE-LINK schedules/create | The form with "No agent" only and no error box | 30 s |
| 22 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 23 | Offline | Set up PHONE-SCHEDULES | The cards; BLOCKED without a schedule that has run | 15 s |
| 24 | Offline | Tap "History" on a card that has run | "Run history" with its rows | 15 s |
| 25 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 26 | Offline | Tap the round arrow ("Refresh run history") | The rows stay under a red "Could not load run history. Check your connection and retry." | 30 s |
| 27 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 28 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |

### Pass

Every row was seen with its service, or written BLOCKED with what is missing. BLOCKED is never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service was used.

### Reset

1. Set up GATE-NORMAL. Delete what this flow made.
