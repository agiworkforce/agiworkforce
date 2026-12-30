# Phone: tasks, research and reports

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Tasks screen of AGI Mobile with one task's sheet, the Reports screen and the research card in a chat. Turning on research from the Add to Chat sheet is in `chat-composer.md`; study mode is in `study-mode.md`, scheduled tasks are in `schedules-and-reminders.md`.

## Covers

- `mobile:/tasks`
- `mobile:/reports`
- `panel:mobile/cloud-tasks-screen`
- `panel:mobile/cloud-run-card`
- `sheet:mobile/cloud-run-detail`
- `panel:mobile/cloud-tasks-search`
- `sheet:mobile/start-work`
- `panel:mobile/work-intro-card`
- `panel:mobile/cloud-run-steer-section`
- `panel:mobile/cloud-run-files-section`
- `panel:mobile/cloud-run-input-form`
- `panel:mobile/connector-input-date-field`
- `panel:mobile/reports-screen`
- `panel:mobile/research-run-card`
- `panel:mobile/research-plan-options`
- `panel:mobile/research-report-sections`
- `panel:mobile/research-sources-appendix`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND, PHONE-OFFLINE and PHONE-FILES. Every flow starts with the app already on the simulator or emulator.

- **PHONE-SEND words.** Type the words in the message box, then tap the arrow ("Send message").
- **PHONE-NEW-CHAT.** Open the side menu and tap "New chat".
- **PHONE-LOG-OUT.** Tap the menu button at the top left, tap "Settings", scroll to the end, tap "Log out", then "Log out" in the question.
- **PHONE-LINK path.** Opens one screen of the app. iPhone: Run `xcrun simctl openurl booted "agiworkforce:///path"`. Android: Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce:///path"`. Put the path named in the step.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-TASKS.** Tap the menu button at the top left, tap "More", tap "Tasks".
- **PHONE-TASK name.** Set up PHONE-NEW-CHAT, then PHONE-SEND the words named in the step. A message with "run this as a task" in it starts a task for a paid account.

## Flow MOBILE-TASKS-01: Start a task, follow it, message it and stop it

Covers: `mobile:/tasks`, `panel:mobile/cloud-tasks-screen`, `panel:mobile/cloud-run-card`, `sheet:mobile/cloud-run-detail`, `panel:mobile/cloud-tasks-search`, `panel:mobile/cloud-run-steer-section`, `panel:mobile/work-intro-card`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode (Set up PHONE-SIGN-IN lane-mobile), phone upright.
- State: Gate on Normal. Run `pnpm dev:accounts reset lane-mobile` first. No task was ever started. The phone was never asked about notifications: Set up FRESH-APP when it was.
- Anchors: at the top a back arrow ("Go back"), "Tasks", a badge with a cloud and "Cloud", a clock ("Scheduled tasks"); under them the pills "All", "Needs you", "Running", "Finished".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-TASKS | "Loading Cloud tasks…" with a ring, then "Ask for a task in a chat", "It keeps running when you close the app." and one button "New chat"; no second "New chat" floats at the bottom right. No "Connect email and calendar" and no "A task can read your email and calendar when you connect them": connectors are not released | 15 s |
| 2 | Look under the pills | A box with a crossed-out bell: "Approval alerts are off. Paused tasks wait silently while the app is closed." and "Turn on" | 5 s |
| 3 | Tap that box (read "Open notification settings") | The notification settings, with "Turn on notifications" | 8 s |
| 4 | Tap "Go back" | The Tasks screen | 5 s |
| 5 | Tap "New chat" in the middle of the screen | An empty chat | 5 s |
| 6 | Type `QA long run this as a task` | The words are in the message box | 3 s |
| 7 | Tap the arrow ("Send message") | The answer starts and numbered lines arrive | 30 s |
| 8 | Set up PHONE-TASKS | "New chat" with a pencil floats at the bottom right, and under "Today" one card: a title, "Mobile" and "Task", "Updated" and a time, and "Running" for as long as the lines arrive | 15 s |
| 9 | Tap the card (read as "Open", the title, the state and "Started on Mobile") | A sheet slides up with the title, a flag ("Report this task") once there is text, and an x ("Close task") | 10 s |
| 10 | Look | A coloured dot with "Running" and "· Following live", the rows "Started on" with "Mobile", "Mode" with "Task", "Model" and "Activity", then "Latest output" with the numbered lines. No row "Cost" | 10 s |
| 11 | Scroll to "Message the agent" while the task is running | A field with grey words "Add instructions or change course", the line "The agent reads your message at its next step and keeps its progress.", and "Send to the agent" faded. When the task ended before you got here this part is not there: start step 6 again | 5 s |
| 12 | Type `shorter please` in the field ("Message for the agent") | "Send to the agent" is no longer greyed out | 3 s |
| 13 | Tap "Send to the agent" ("Send this message to the agent") | The button says "Loading...", then the field is empty over "Sent. The agent reads your message at its next step." | 15 s |
| 14 | Look under "Send to the agent" | "Open conversation", "Pause this task" and, in red, "Stop this task" | 5 s |
| 15 | Tap "Stop this task" | A question "Stop this task?" with "AGI stops working on it now and this run cannot be resumed. You can run it again from the start.", "Keep it running" and "Stop task" | 3 s |
| 16 | Tap "Stop task" | The state says "Cancelled" and "Stop this task" and "Pause this task" are gone | 15 s |
| 17 | Look at the end of the sheet | "Run again" and "Share task"; no "Make it a routine", which only a finished task has | 5 s |
| 18 | Tap "Close task" | The list; the card says "Cancelled" | 10 s |
| 19 | Tap "Finished" (read as "Filter Cloud tasks: Finished") | The pill is filled and the card is listed | 10 s |
| 20 | Tap "Needs you" | "No tasks match this filter" | 10 s |
| 21 | Tap "All" | The card is listed again | 10 s |
| 22 | Tap the round magnifier at the bottom left ("Search Cloud tasks") | A field "Search Cloud tasks" with the keyboard, and "Cancel" beside it | 3 s |
| 23 | Type `zzzz` | "No tasks match "zzzz""; "Searching Cloud tasks…" can show first | 10 s |
| 24 | Tap the x in the field ("Clear search") | The card is listed again | 10 s |
| 25 | Tap "Cancel" ("Cancel search") | The field is gone and the magnifier is back | 3 s |
| 26 | Swipe from the top of the list downward | A turning ring at the top, then the same list | 10 s |
| 27 | Tap the clock ("Scheduled tasks") | The schedules screen | 8 s |
| 28 | Swipe from the left edge to the right (iPhone only; BLOCKED on Android) | The Tasks screen again | 5 s |
| 29 | Go back (Android only; BLOCKED on iPhone) | The screen before, the same as the swipe gives on iPhone | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 31 | Loading | Set up PHONE-RESTART | The app opens | 20 s |
| 32 | Loading | Set up PHONE-TASKS | A ring with "Loading Cloud tasks…", never "No Cloud tasks yet" before the list, then the card | 40 s |
| 33 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 34 | Repeated press | Rapid-tap the card | One sheet; one tap on "Close task" returns to the list | 8 s |
| 35 | Repeated press | Set up PHONE-TASK `QA long run this as a task` | Lines arrive | 20 s |
| 36 | Repeated press | Set up PHONE-TASKS | A card with "Running" | 15 s |
| 37 | Repeated press | Tap the running card | The sheet with "Message the agent" | 10 s |
| 38 | Repeated press | Type `once only` in "Message for the agent" | The words are in the field | 3 s |
| 39 | Repeated press | Rapid-tap "Send to the agent" | The button says "Loading..." after the first press, the field empties once, and the gate counts one request | 15 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 41 | Session ends while idle | Wait 90 seconds | "Log in or sign up" replaces the sheet | 100 s |
| 42 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 43 | Session ends mid-action | Set up PHONE-TASK `QA long run this as a task` | Lines arrive | 20 s |
| 44 | Session ends mid-action | Set up PHONE-TASKS | A card with "Running" | 15 s |
| 45 | Session ends mid-action | Tap the running card | The sheet | 10 s |
| 46 | Session ends mid-action | Type `half a thought` in "Message for the agent" | The words are in the field | 3 s |
| 47 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 48 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 49 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 50 | Session ends mid-action | Set up PHONE-TASKS | The tasks are listed again | 15 s |
| 51 | Session ends mid-action | Tap the first card | The sheet; "half a thought" is not kept anywhere | 15 s |
| 52 | Input limits | Set up PHONE-TASK `QA long run this as a task` | Lines arrive | 30 s |
| 53 | Input limits | Set up PHONE-TASKS | A card with "Running" | 15 s |
| 54 | Input limits | Tap the running card | The sheet with "Message the agent" | 10 s |
| 55 | Input limits | Type three spaces in "Message for the agent" | "Send to the agent" stays greyed out | 3 s |
| 56 | Input limits | Paste a text of 4001 characters | The field holds 4000 characters | 5 s |
| 57 | Input limits | Clear the field | The field is empty | 3 s |
| 58 | Input limits | Type `😀 <b>bold</b> مرحبا` | The words are in the field with the tags as text | 3 s |
| 59 | Input limits | Tap "Send to the agent" | The field empties over "Sent. The agent reads your message at its next step." | 15 s |
| 60 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 61 | Empty | Set up PHONE-SIGN-IN free | The chat screen of the free account | 90 s |
| 62 | Empty | Tap the menu button | No "Tasks" in the list, also under "More" | 5 s |
| 63 | Empty | Set up PHONE-LINK tasks | "Tasks" with "No Cloud tasks yet", "Tasks and research from any device show up here." and no "New chat" button | 15 s |
| 64 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 65 | Empty | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 66 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 67 | Error | Set up PHONE-TASKS | "Tasks could not be loaded" with "Cloud tasks could not be loaded" and "Try again" | 30 s |
| 68 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 69 | Error | Tap "Try again" | The list loads | 20 s |
| 70 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 71 | Error | Swipe from the top of the list downward | The cards stay under a red box "Cloud tasks could not be loaded. Check your connection and try again." with "Retry" (read "Try again") | 30 s |
| 72 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 73 | Error | Tap "Retry" | The red box is gone | 15 s |
| 74 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 75 | Offline | Tap a card | The sheet shows "Opening this task…", then a red box "This task could not be opened" | 30 s |
| 76 | Offline | Tap "Close task" | The list with its cards still there | 5 s |
| 77 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 78 | Offline | Tap the card | The sheet shows the task | 15 s |
| 79 | Offline | Tap "Close task" | The list | 5 s |
| 80 | Offline | Set up PHONE-OFFLINE | The phone shows that it has no network; BLOCKED for an agent on the iPhone simulator | 20 s |
| 81 | Offline | Swipe from the top of the list downward | The cards stay under the red box with "Retry"; BLOCKED where the row above is | 30 s |
| 82 | Offline | Set up PHONE-ONLINE | The network is back | 20 s |
| 83 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 84 | Refresh | Set up PHONE-TASKS | The same tasks with the same states; the filter is back on "All" | 20 s |
| 85 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 86 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 87 | Refresh | Set up PHONE-LINK tasks | "Tasks run in AGI Cloud" with "Switch to AGI Cloud to see your runs; on-device chats stay local." and "Switch to AGI Cloud" | 10 s |
| 88 | Refresh | Tap "Switch to AGI Cloud" | The tasks are listed | 15 s |

### Pass

Each message made one task, the sheet showed its state as it changed, a stopped task stayed stopped, and no message to the agent was sent twice.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the task's title and state, and the line count of Terminal 1.

### Reset

1. Set up GATE-NORMAL.
2. Delete the chats this flow made and run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-TASKS-02: Approve a waiting task, then run it again, share it and report it

Covers: `panel:mobile/cloud-tasks-screen`, `panel:mobile/cloud-run-card`, `sheet:mobile/cloud-run-detail`, `sheet:mobile/start-work`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode, phone upright.
- State: Gate on Normal. Memory is on. Set up ASK-FOR-CHANGES. The message of step 1 is called "the save message" below.
- Anchors: the Tasks screen with its four pills.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-TASK `Run this as a task. QA tool save_memory {"content":"code word VELA"}` | The chat shows a card that asks before the tool runs | 30 s |
| 2 | Set up PHONE-TASKS | A card with "Waiting for approval" and "Waiting for your approval" in a warm colour | 15 s |
| 3 | Tap the card | A box "Waiting for your approval" with the tool's name, "content" with "code word VELA", "Approve" and "Deny" | 10 s |
| 4 | Tap "Deny" (read as "Deny this task") | "Deny" says "Loading..." and both buttons are faded; then the box is gone and "Activity" has "Denied" in red | 30 s |
| 5 | Tap "Close task" | The list | 5 s |
| 6 | Set up PHONE-TASK `Run this as a task. QA tool save_memory {"content":"code word VELA"}` | The asking card | 30 s |
| 7 | Set up PHONE-TASKS | A waiting card | 15 s |
| 8 | Tap the waiting card | The box with "Approve" and "Deny" | 10 s |
| 9 | Tap "Approve" (read as "Approve this task") | "Approve" says "Loading..." and both buttons are faded; then the box is gone and "Activity" has "Approved" and a line ending "finished" | 30 s |
| 10 | Tap "Open conversation" (read as "Open the conversation this task belongs to") | The sheet closes and the chat of the task opens | 10 s |
| 11 | Set up PHONE-TASKS | The list | 10 s |
| 12 | Tap the finished card | "Ready for review", "Open conversation", "Run again", "Share task", "Make it a routine", and no "Stop this task" | 10 s |
| 13 | Tap "Run again" | "Loading..." on the button, then a sheet "Run this task again" with an x ("Close"), "What should it accomplish?" filled with your message ("Task objective"), "Constraints (optional)", "Deliverable (optional)" and "The task runs in AGI Cloud and pauses here when it needs your approval." | 15 s |
| 14 | Look at the other fields | Grey words "Only public sources, no paid tools" ("Task constraints") and "A one-page summary" ("Task deliverable"). An empty "Task objective" would read "Research the top three competitors and write a comparison" | 5 s |
| 15 | Tap a project pill (read as "Project" and its name) under "Project (optional)"; BLOCKED without a project | The pill is filled; a second tap clears it | 3 s |
| 16 | Clear the field "Task objective" | The button "Run again" at the bottom is greyed out | 3 s |
| 17 | Type `QA short` | The button is no longer greyed out | 3 s |
| 18 | Tap "Run again" at the bottom | "Starting…", then the sheet closes and the new task's own sheet opens | 30 s |
| 19 | Tap "Close task" | The list holds one card more | 10 s |
| 20 | Tap the first finished card | The sheet | 10 s |
| 21 | Tap "Share task" | "Share a link to this chat?" with "Anyone with the link can read this chat until it expires or you revoke it.", "Cancel" (which shares nothing) and "Create link" | 3 s |
| 22 | Tap "Create link" | The phone's share sheet with a link | 20 s |
| 23 | Swipe the share sheet down to close it | The task sheet | 5 s |
| 24 | Tap "Make it a routine" | "New Schedule" with your message in "Prompt" and its first line as the name | 10 s |
| 25 | Tap "Go back" | The Tasks screen | 5 s |
| 26 | Tap the finished card | The sheet | 10 s |
| 27 | Tap the flag ("Report this task") | A sheet "Report this task" with reasons, "Additional details (optional)", "Email this report to support", "Save report" faded and "Cancel" | 5 s |
| 28 | Tap "Cancel" | The task sheet again and no report | 3 s |
| 29 | Tap "Close task" | The list | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 31 | Loading | Tap a finished card | "Opening this task…" with a ring, then the whole sheet | 40 s |
| 32 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 33 | Repeated press | Tap "Run again" | The "Run this task again" sheet | 15 s |
| 34 | Repeated press | Rapid-tap "Run again" at the bottom | One new task only; the list grows by one | 30 s |
| 35 | Repeated press | Set up PHONE-TASK `Run this as a task. QA tool save_memory {"content":"code word VELA"}` | The asking card | 30 s |
| 36 | Repeated press | Set up PHONE-TASKS | A waiting card | 15 s |
| 37 | Repeated press | Tap the waiting card | "Approve" and "Deny" | 10 s |
| 38 | Repeated press | Rapid-tap "Approve" | The tool runs once: one "finished" line in "Activity" | 30 s |
| 39 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 40 | Session ends while idle | Wait 90 seconds | "Log in or sign up" replaces the sheet | 100 s |
| 41 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 42 | Session ends mid-action | Set up PHONE-TASKS | The list | 15 s |
| 43 | Session ends mid-action | Tap a finished card | The sheet | 10 s |
| 44 | Session ends mid-action | Tap "Run again" | The sheet "Run this task again" | 15 s |
| 45 | Session ends mid-action | Type ` and add a title` at the end of "Task objective" | The words are in the field | 3 s |
| 46 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 47 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 48 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen; no new task was started | 90 s |
| 49 | Input limits | Set up PHONE-TASKS | The list | 15 s |
| 50 | Input limits | Tap a finished card | The sheet | 10 s |
| 51 | Input limits | Tap "Run again" | The sheet "Run this task again" | 15 s |
| 52 | Input limits | Clear "Task objective" | The field is empty | 3 s |
| 53 | Input limits | Type three spaces | "Run again" at the bottom stays greyed out | 3 s |
| 54 | Input limits | Type `QA echo 😀 <b>x</b> مرحبا` | The characters stand as typed | 3 s |
| 55 | Input limits | Paste a text of 20000 characters into "Task deliverable" | The field holds it and the sheet still scrolls to the button | 10 s |
| 56 | Input limits | Tap "Close" | The sheet closes and no task is started | 5 s |
| 57 | Empty | Look at the list | The tasks of this flow. An account with none shows "Ask for a task in a chat"; flow MOBILE-TASKS-01 checks it | 15 s |
| 58 | Error | Set up PHONE-TASKS | The list | 15 s |
| 59 | Error | Tap a finished card | The sheet | 10 s |
| 60 | Error | Tap "Run again" | The sheet "Run this task again" | 15 s |
| 61 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 62 | Error | Tap "Run again" at the bottom | "Starting…", then a red "This task could not be started"; the sheet stays with your words | 30 s |
| 63 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 64 | Error | Tap "Run again" at the bottom | The new task starts | 30 s |
| 65 | Error | Tap "Close task" | The list | 10 s |
| 66 | Error | Tap the menu button | The chat list has one chat for this task, no second empty one | 10 s |
| 67 | Error | Set up PHONE-TASKS | The list | 10 s |
| 68 | Offline | Tap a finished card | The sheet | 10 s |
| 69 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 70 | Offline | Tap "Run again" | "Could not run it again" with "The original request could not be loaded. Check your connection and try again." | 30 s |
| 71 | Offline | Tap "OK" | The task sheet | 5 s |
| 72 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 73 | Offline | Tap "Run again" | The sheet "Run this task again" | 15 s |
| 74 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 75 | Refresh | Set up PHONE-TASKS | The finished tasks are listed; no task was started by the closed sheet | 20 s |

### Pass

A tool ran only after "Approve", each press counted once, and running again, sharing and reporting did nothing without a second tap.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the task's state, the words of any box and the numbered lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL.
2. Delete the chats and memories this flow made, remove the shared link in Settings, "Shared links", and run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-TASKS-04: Open Reports

Covers: `mobile:/reports`, `panel:mobile/reports-screen`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`, Cloud mode, phone upright.
- State: Gate on Normal. The account has no research report (the local stack cannot make one).
- Anchors: a back arrow ("Go back") and the title "Reports".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the menu button | The side menu with "More" | 5 s |
| 2 | Tap "More" | "Schedules", "Tasks", "Sites", "Agents", "Reports"; the row now says "Less" | 3 s |
| 3 | Tap "Reports" | Three grey bars, then "No reports yet" with "Turn on Research in the composer and ask. Reports appear here." | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 4 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 5 | Loading | Set up PHONE-RESTART | The app opens | 20 s |
| 6 | Loading | Set up PHONE-LINK reports | Three grey bars, never "No reports yet" before the answer | 40 s |
| 7 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 8 | Repeated press | Tap "Go back" | The screen before | 5 s |
| 9 | Repeated press | Tap the menu button | The side menu | 5 s |
| 10 | Repeated press | Tap "More" when the row says "More" | "Reports" is listed | 3 s |
| 11 | Repeated press | Rapid-tap "Reports" | One Reports screen; one "Go back" leaves it | 10 s |
| 12 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 13 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 14 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 15 | Session ends mid-action | Set up PHONE-LINK reports | The Reports screen | 10 s |
| 16 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 17 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" replaces Reports | 100 s |
| 18 | Input limits | Set up PHONE-LINK reports | The screen has no field to type in: only the back arrow and the text | 10 s |
| 19 | Empty | Look | "No reports yet" and its sentence; the screen has no button | 5 s |
| 20 | Error | Tap "Go back" | The screen before | 5 s |
| 21 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 22 | Error | Set up PHONE-LINK reports | "Could not load reports. Check your connection and try again." with "Try again" ("Try loading reports again") | 30 s |
| 23 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 24 | Error | Tap "Try again" | "No reports yet" | 15 s |
| 25 | Offline | Tap "Go back" | The screen before | 5 s |
| 26 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 27 | Offline | Set up PHONE-LINK reports | "Could not load reports. Check your connection and try again." | 30 s |
| 28 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 29 | Offline | Tap "Try again" | "No reports yet" | 15 s |
| 30 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 31 | Refresh | Set up PHONE-LINK reports | "No reports yet" again | 15 s |
| 32 | Refresh | Set up PHONE-LINK settings | The settings screen | 5 s |
| 33 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 34 | Refresh | Set up PHONE-LINK reports | "Reports are available in AGI Cloud" with "Reports live in AGI Cloud; switching won’t upload your local chats." and "Switch to AGI Cloud" | 10 s |
| 35 | Refresh | Tap "Switch to AGI Cloud" | "No reports yet" | 15 s |

### Pass

The screen showed loading, empty, failed and local states, each with a true sentence, and never an empty list before the answer came.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which of the states showed.

### Reset

1. Set up GATE-NORMAL and set the mode back to "Cloud".

## Flow MOBILE-TASKS-05: Needs more than this Mac

Covers: `panel:mobile/research-run-card`, `panel:mobile/research-plan-options`, `panel:mobile/research-report-sections`, `panel:mobile/research-sources-appendix`, `panel:mobile/reports-screen`, `panel:mobile/cloud-run-input-form`, `panel:mobile/connector-input-date-field`, `panel:mobile/cloud-run-files-section`, `panel:mobile/cloud-run-steer-section`, `sheet:mobile/cloud-run-detail`, `panel:mobile/cloud-tasks-screen`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`. Each step needs web search, a connected service, a code sandbox, a paired computer or a lot of history.
- State: The test model cannot plan research, and connectors and sandboxes are not on the local stack. Write each such step BLOCKED with what is missing. A person who has the service may run it.
- Anchors: the words the step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at a chat where "Deep research" was on and a plan waits; BLOCKED without web search | A card with "Before I search" and "Answer what you can; anything left blank is skipped." when it asks, "Edit any step before it runs. Only these steps are searched.", fields read "Step 1" with grey words "Describe what to search", an x on each ("Remove step 1"), "Add a step", "Approve plan" and "Cancel" | 120 s |
| 2 | Look under the plan steps; BLOCKED without web search | "Deliverable" with "Executive summary" or "Full report", "Format" with "Prose", "Prose with tables", "Bullet brief", "Sources" with "Searching the whole web. Add a source to narrow it.", a switch "My files", fields "Only these sites" and "Never these sites" with grey "example.com", and "Connected apps" when some are connected | 10 s |
| 3 | Type `example.com` in "Only these sites"; BLOCKED without web search | The words are in the field | 5 s |
| 4 | Press Return; BLOCKED without web search | A chip "example.com" with an x ("Remove example.com from this research run") and "This run reads only what you set here."; a wrong address says "Enter site addresses such as example.com." | 5 s |
| 5 | Tap "Approve plan"; BLOCKED without web search | "Starting…", then the steps with "Queued", "In progress", "Done", the time passed, "Pause" and "Stop"; with "My files" on, a step "Search your files", with the reason under it when no file was read | 60 s |
| 6 | Tap "Pause"; BLOCKED without web search | "Pausing…", then "Paused. Resume to continue from where it stopped." with "Resume", which shows "Resuming…" when pressed | 60 s |
| 7 | Tap "Stop"; BLOCKED without web search | "Stopped before it finished." with "Resume"; a failed run has "Retry" and "Retrying…"; both search every planned question that was not answered | 15 s |
| 8 | Look at a finished research answer; BLOCKED without web search | "Run again" on the card, and "Sections · 3" or more under the answer, read "Show 3 report sections"; open, each heading is read "Go to" and its words and the row "Hide report sections" | 120 s |
| 9 | Look at the sources under a report; BLOCKED without a report | "Sources · " and a number; up to 3 as small numbered chips, more as cards with "Show all" and the number (read "Show all 8 sources"), then "Show fewer" ("Show fewer sources") | 5 s |
| 10 | Open a report row in "Reports"; BLOCKED without a report | Title, summary, "Key findings", "Sections · " with "Go to" rows, the text, "Sources retrieved" and a date, a field "Ask a follow-up about this report" with an arrow "Ask", and "More report actions" holding "Download", "Share", "Save to Library", "Report this research report" | 10 s |
| 11 | Scroll to the end of a long list of reports; BLOCKED without more than one page | Older rows arrive; a failure says "Could not load older reports." with "Try again" ("Try loading older reports again") | 30 s |
| 12 | Look at a task that asks for input from a connector; BLOCKED without connectors | The connector's name with "needs your input", "For" and the tool, the fields, "Send answer" (or "Continue" for a link), "Decline" and "Cancel"; an optional choice offers "Not set"; a date field reads "Choose a date" or "Choose a date and time" and an optional one has "Clear" (iPhone opens a calendar under it, Android a dialog) | 15 s |
| 13 | Tap a row under "Files · " in a task's sheet (read "Open or share" and the file's name); BLOCKED without a code sandbox | A ring, then the phone's share sheet; a failure says "Could not open this file" | 30 s |
| 14 | Look at a finished task that still holds a queued message; BLOCKED when none was left unread | "Not read before the task finished" with "Send as new message" (read "Send this message as a new message in the chat") | 10 s |
| 15 | Look at a task that waits for a computer; BLOCKED without a paired desktop | "Waiting for" and the computer's name, the steps and "Open the AGI Cloud app on that computer to carry this out, or stop the task below." | 15 s |
| 16 | Scroll to the end of a task list with more than 25 tasks; BLOCKED with fewer | "Load more" (read "Load more Cloud tasks"), then older tasks; a paused task's sheet has "Resume this task" | 15 s |
| 17 | Tap "Connect email and calendar" on an empty Tasks screen; BLOCKED until connectors are released | Customize opens | 10 s |
| 18 | Set up PHONE-LINK tasks while logged out; BLOCKED after sign-in until you log out | "Tasks run in AGI Cloud" with "Sign in to AGI Cloud" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Look at a research run that just started; BLOCKED without web search | The card shows its first line and the time passing before any step | 30 s |
| 20 | Repeated press | Rapid-tap "Approve plan" on a waiting plan; BLOCKED without web search | One run starts | 30 s |
| 21 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 22 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 23 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 24 | Session ends mid-action | Tap "Send answer" on a connector's question with GATE-FAILING on; BLOCKED without connectors | A red "Your answer could not be sent"; the answer stays in its field | 30 s |
| 25 | Input limits | Tap "Add a step" until it goes; BLOCKED without web search | No more than 6 steps; each field holds 300 characters | 30 s |
| 26 | Empty | Tap the x on every step of a plan until none is left; BLOCKED without web search | "Approve plan" is faded | 5 s |
| 27 | Error | Look at a failed research run; BLOCKED without web search | A red card with the reason and "Retry"; while it restarts the button says "Retrying…" | 60 s |
| 28 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 29 | Offline | Set up PHONE-LINK reports | "Could not load reports. Check your connection and try again." | 30 s |
| 30 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 31 | Refresh | Set up PHONE-RESTART | A chat with a research card draws it again with its steps; BLOCKED without web search | 20 s |

### Pass

Every row was seen with its service, or written BLOCKED with what is missing. BLOCKED is never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service was used.

### Reset

1. Set up GATE-NORMAL. Delete the chats and reports this flow made and disconnect what it connected.
