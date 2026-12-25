# AGI Code: settings for general, chat and diffs

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings pages General, Chat and Diffs & pull requests, and the parts every Settings page shares (the list, the search, the reset arrows). Threads, Labs and Archive are in settings-threads-labs-and-archive.md.

## Covers

- `agi-code:/settings/chat`
- `agi-code:/settings/diffs`
- `agi-code:/settings/general`
- `menu:agi-code/sidebar-navigation-settings`
- `panel:agi-code/expandable-text`
- `panel:agi-code/load-balancing-settings`
- `panel:agi-code/settings-layout`
- `panel:agi-code/settings-panels`
- `panel:agi-code/settings-scope-notice`
- `panel:agi-code/settings-sidebar-nav`

## Set up for this file

Device choices are kept in this browser. Settings the server keeps turn grey while it is not reachable.

## Flow CODE-SGEN-01: Set notifications, sidebar and confirmations on General

Covers: `agi-code:/settings/general`, `panel:agi-code/settings-panels`, `menu:agi-code/sidebar-navigation-settings`, `panel:agi-code/settings-layout`, `panel:agi-code/settings-sidebar-nav`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Every setting on General still has its first value. One thread exists in project "code". AGI-SECOND is done.
- Anchors: the Settings window over the app, its list at the left with "Search" on top, "Settings / " and the page name in its top row, and an x button ("Close (Esc)") at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) at the bottom left | The Settings window with the list "General", "Appearance", "Chat", "Diffs & pull requests", "Keybindings", "Voice", "SnapShots", "Agents", "Code", "Connections", "Maintenance", "Labs", "About" and "Archive" | 5 s |
| 2 | Click "General" | The headings "Notifications", "Sidebar", "Confirmations" and, further down, "Display". There is no line "Applying settings for" on this page | 3 s |
| 3 | Click the list "Thread notifications" | "Off" (chosen), "Notifications only", "Sound only" and "Notifications with sound" | 3 s |
| 4 | Choose "Sound only" | The list reads "Sound only" and the switch "Only when a thread needs you" is no longer greyed out. No browser permission box shows | 3 s |
| 5 | Click the switch "Only when a thread needs you" | The switch is on, under "Approvals, questions and failures. Finished turns stay quiet." | 2 s |
| 6 | Click the switch "In-app notifications" | The switch goes on. The row says "Show a toast when another thread finishes, fails, or needs input or approval while this app has focus." | 2 s |
| 7 | Click the list "Navigation entries" | A menu with three ticked lines for pull requests, issues and usage. The list reads "3 of 3 on" | 3 s |
| 8 | Click the first line of the menu | Its tick goes, the list reads "2 of 3 on" and that link leaves the sidebar behind the window | 3 s |
| 9 | Press Escape | The menu is closed and Settings stays open | 3 s |
| 10 | Click the small arrow ("Show all navigation entries") beside "Navigation entries" | The list reads "3 of 3 on", the arrow goes and the link is back | 3 s |
| 11 | Click the switch "Project grouping" | The switch goes off. An arrow ("Reset project grouping to default") shows beside the name | 3 s |
| 12 | Click that arrow | The switch is on again and the arrow is gone | 3 s |
| 13 | Click the list "Project order" | "Last user message", "Created at" and "Manual" | 3 s |
| 14 | Choose "Created at" | The list reads "Created at" and an arrow ("Reset project order to default") shows | 3 s |
| 15 | Click the switch "Working section" | The switch goes off and an arrow ("Reset working section to default") shows | 3 s |
| 16 | Click the switch "Confirm thread unpinning" | The switch goes on and an arrow ("Reset unpin confirmation to default") shows | 2 s |
| 17 | Click the switch "Confirm thread archiving" | The switch goes on, under "Require a second click on the inline archive action before a thread is archived." | 2 s |
| 18 | Click the switch "Confirm thread deletion" | The switch goes off: it is on at first | 2 s |
| 19 | Click the switch "Confirm terminal closing" | The switch goes off: it is on at first | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up AGI-PAUSE | The command returns without words. The General page does not change | 10 s |
| 21 | Loading | Reload | Only the start screen with the logo. No General page and no wrong switch values | 20 s |
| 22 | Loading | Set up AGI-RESUME | The General page opens with the values you set | 30 s |
| 23 | Repeated press | Rapid-click the switch "In-app notifications" | Five presses from on leave it off; it never shows two states | 3 s |
| 24 | Repeated press | Double-click the switch "In-app notifications" | It is off again, as before the two presses | 3 s |
| 25 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows its page; no pairing page | 30 s |
| 26 | Session ends while idle | Click the switch "Project grouping" | The switch moves and no error shows: this choice is kept in this browser | 10 s |
| 27 | Session ends mid-action | Reload | The page "Pair with this environment" with the field "Pairing token", "Continue" and "Reload app". No settings show | 20 s |
| 28 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 29 | Session ends mid-action | Click the gear (Settings) | General reads "Sound only" and "Created at": the choices of this browser stayed | 5 s |
| 30 | Input limits | Type `<b> 😀 سلام` into the box "Search" at the top left | "No settings found", and the characters stand in the box as text | 3 s |
| 31 | Input limits | Click the x button "Clear settings search" | The full list is back and the cursor is in the box | 2 s |
| 32 | Empty | Type `zzzz` into the box "Search" | "No settings found" | 3 s |
| 33 | Empty | Press Escape | The box is empty, the full list is back and Settings stays open | 3 s |
| 34 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 35 | Error | Wait 30 seconds | General keeps every value and shows no error box: nothing on this page needs the server | 30 s |
| 36 | Offline | Click the switch "Working section" | It moves and stays | 5 s |
| 37 | Offline | Set up AGI-RESUME | The page does not change | 30 s |
| 38 | Refresh | Reload | The General page of the Settings window, with every value as you left it | 20 s |

### Pass

Each control kept its value after the reload, each reset arrow put the first value back, and no setting changed by itself.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the name of the setting and the value you saw.

### Reset

1. Open Settings, "General", and click "Restore device defaults" at the top right.
2. Click "Confirm" in the box "Restore default settings?".

## Flow CODE-SGEN-02: Change display choices, find a setting by search and restore the defaults

Covers: `agi-code:/settings/general`, `panel:agi-code/settings-panels`, `panel:agi-code/settings-sidebar-nav`, `panel:agi-code/settings-layout`, `panel:agi-code/settings-scope-notice`, `panel:agi-code/load-balancing-settings`, `panel:agi-code/expandable-text`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Every setting still has its first value and no thread is archived. AGI-SECOND is done.
- Anchors: the Settings window over the app, its list at the left with "Search" on top, "Settings / " and the page name in its top row, and an x button ("Close (Esc)") at the top right. The button "Restore device defaults" at the top right is grey.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) at the bottom left | The Settings window on "General"; "Restore device defaults" is grey | 5 s |
| 2 | Scroll down to "Display" | The rows "Show usage consumed", "Language" and "Time format" | 3 s |
| 3 | Click the switch "Show usage consumed" | The switch goes on, under "Fill usage limit bars from 0% to 100% used instead of draining the remaining allowance.". An arrow shows and "Restore device defaults" is no longer grey | 3 s |
| 4 | Click the list "Language" | "System default" first, then each language in its own name | 3 s |
| 5 | Choose the first language after "System default" that is not English | The words of the window change to that language without a reload | 10 s |
| 6 | Click the list that now shows that language name | The list is open | 3 s |
| 7 | Choose the first line of the list | The words are English again and the list reads "System default" | 10 s |
| 8 | Click the list "Timestamp format" | "System default", "12-hour" and "24-hour" | 3 s |
| 9 | Choose "24-hour" | The list reads "24-hour" and an arrow ("Reset time format to default") shows | 3 s |
| 10 | Click "Restore device defaults" at the top right | A box "Restore default settings?" with "This will reset: " and the names of the changed settings, and the buttons "Cancel" and "Confirm" | 5 s |
| 11 | Click "Confirm" | "Show usage consumed" is off, the time list reads "System default", and "Restore device defaults" is grey | 5 s |
| 12 | Press / | The cursor is in the box "Search", whose full name is "Search settings" | 2 s |
| 13 | Type `snooze` | A list of settings that match, the first one marked | 3 s |
| 14 | Press Return | The page "Threads" opens with the matching setting in view and lit for a moment | 5 s |
| 15 | Click "Maintenance" in the list | The rows "Check agent versions", "Continue threads after restarts" and "Keep awake while agents work" | 5 s |
| 16 | Click "About" in the list | The app's version row under "App". On a current development build no "Review" button shows | 5 s |
| 17 | Click "Sharing & access" in the list | No row "Automatically balance load": it shows only with a second machine | 5 s |
| 18 | Click "Agents" in the list | No "Show full error" button unless an agent reports a long error | 10 s |
| 19 | Click the x button ("Close (Esc)") at the top right of the window | The Settings window closes and the thread behind it is as before | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 21 | Loading | Click the gear (Settings) | The window opens and General shows its values at once | 10 s |
| 22 | Loading | Set up AGI-RESUME | Nothing on the page jumps | 30 s |
| 23 | Repeated press | Triple-click "Restore device defaults" while it is grey | No box shows | 3 s |
| 24 | Repeated press | Click the switch "Show usage consumed" | The switch is on and the button is no longer grey | 3 s |
| 25 | Repeated press | Rapid-click "Restore device defaults" | One box "Restore default settings?" shows, not five | 3 s |
| 26 | Session ends while idle | Press Escape | The box closes and "Show usage consumed" is still on | 3 s |
| 27 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows General; no pairing page | 30 s |
| 28 | Session ends while idle | Click "Restore device defaults" | The box "Restore default settings?" naming "Show usage consumed" | 10 s |
| 29 | Session ends mid-action | Click "Confirm" | The switch goes off and no error shows: this setting is kept in this browser | 5 s |
| 30 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 31 | Input limits | Click the gear (Settings) | General; "Show usage consumed" is off | 5 s |
| 32 | Input limits | Type 300 letters `a` into the box "Search" | The box scrolls inside itself, the window does not grow, "No settings found" | 5 s |
| 33 | Empty | Click the x button "Clear settings search" | The full list is back | 3 s |
| 34 | Empty | Click "Archive" in the list | "No archived threads" with "Threads you archive stay here and can be restored at any time." | 3 s |
| 35 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 36 | Error | Wait 30 seconds | Nothing on screen has changed | 30 s |
| 37 | Error | Click "Threads" in the list | Under "Text generation": "Connect an environment to choose its text generation model.". The other rows are greyed and show first values, not yours | 10 s |
| 38 | Offline | Click "General" in the list | General works and shows the values of this browser | 10 s |
| 39 | Offline | Set up AGI-RESUME | Nothing jumps on General | 30 s |
| 40 | Refresh | Reload | General opens again in the Settings window with the same values | 20 s |

### Pass

The box that restores named what it would change, nothing changed until it was confirmed, and search opened the page it showed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the words of the confirm box.

### Reset

1. If "Restore device defaults" is not grey, click it and then "Confirm".
2. Close the Settings window with the x button.

## Flow CODE-SGEN-03: Change how the composer, the chat and the diffs behave

Covers: `agi-code:/settings/chat`, `agi-code:/settings/diffs`, `panel:agi-code/settings-panels`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Every setting on Chat and on Diffs & pull requests still has its first value. A thread with one answer to `QA short` is open. AGI-SECOND is done.
- Anchors: the Settings window over the app, its list at the left with "Search" on top, "Settings / " and the page name in its top row, and an x button ("Close (Esc)") at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Chat" | The headings "Composer", "Follow-ups", "Subagents and side chats", "File links", "Opening threads", "Activity" and "Screen reader" | 3 s |
| 3 | Click the switch "Rich text composer" | The switch goes off. The row says "Show formatted Markdown as you type." | 3 s |
| 4 | Click the list "Send shortcut" | "Enter" (chosen), "⌘ + Enter for multiline prompts" and "⌘ + Enter always" | 3 s |
| 5 | Choose "⌘ + Enter always" | The list reads it, under "Choose when Enter sends a prompt or inserts a new line" | 3 s |
| 6 | Click the switch "Resize image attachments" | The switch goes off. The row starts "Scale attached images to at most 2000px on the longest edge." | 3 s |
| 7 | Click "Advanced" under the last row of "Composer" | The row "Show skills in slash menu" shows, switched on | 3 s |
| 8 | Click the switch "Show skills in slash menu" | The switch goes off | 2 s |
| 9 | Click the list "Follow-up behavior" | "Queue" and "Steer"; "Steer" is the one chosen at first | 3 s |
| 10 | Choose "Queue" | The list reads "Queue". The row says "Queue follow-ups while the agent runs or steer the current run. Press ⌘ + Shift + Enter to do the opposite for one message." | 3 s |
| 11 | Click the list "Open subagents and side chats in" | "Side panel" (chosen at first) and "Main view" | 3 s |
| 12 | Choose "Main view" | The list reads "Main view" | 3 s |
| 13 | Click the list "Open file links in" | "Dialog" (chosen at first) and "Side panel" | 3 s |
| 14 | Choose "Side panel" | The list reads "Side panel", under "Where a click on a file in the chat opens it. The dialog leaves the side panel as it is." | 3 s |
| 15 | Click the switch "Open threads at your last message" | The switch goes on, under "Show your last message at the top with the reply below it, instead of jumping to the end." | 3 s |
| 16 | Click the list "Tool calls in chat" | "Show all", "Hide successful", "Hide all" and "Zen" | 3 s |
| 17 | Choose "Zen" | The list reads "Zen" | 3 s |
| 18 | Click the list "Screen reader announcements" | "Status only", "Status and messages" and "Everything" | 3 s |
| 19 | Choose "Everything" | The list reads "Everything" | 3 s |
| 20 | Click the switch "Screen reader window title" | The switch goes on | 2 s |
| 21 | Click "Diffs & pull requests" in the list | The headings "Diffs" and "Pull requests" | 3 s |
| 22 | Click the list "Diff layout" | "Stacked" and "Split" | 3 s |
| 23 | Choose "Split" | The list reads "Split" and an arrow shows | 3 s |
| 24 | Click the switch "Hide whitespace changes by default" | The switch goes off: it is on at first | 2 s |
| 25 | Click the list "Default diff file state" | "Expanded" and "Collapsed" | 3 s |
| 26 | Choose "Collapsed" | The list reads "Collapsed" | 3 s |
| 27 | Click the switch "Open subagents, pull requests, and changes panels proactively" | The switch goes on: it is off at first | 2 s |
| 28 | Press Escape | The Settings window closes | 3 s |
| 29 | Type `QA tool read_file {"path":"hello.txt"}` into the message box | The words stand in the box | 2 s |
| 30 | Press ⌘ + Enter | The message is sent. No step of the run shows, only the answer, because of "Zen" | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 32 | Loading | Reload | Only the start screen with the logo, never an empty thread | 20 s |
| 33 | Loading | Set up AGI-RESUME | The thread is whole, with both messages | 30 s |
| 34 | Repeated press | Click the gear (Settings) | The Settings window | 5 s |
| 35 | Repeated press | Click "Chat" | The values you chose | 3 s |
| 36 | Repeated press | Rapid-click the switch "Rich text composer" | Five presses from off leave it on | 3 s |
| 37 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows its page; no pairing page | 30 s |
| 38 | Session ends while idle | Click the switch "Rich text composer" | The switch goes off and no error shows | 10 s |
| 39 | Session ends mid-action | Click the list "Send shortcut" | The three choices | 3 s |
| 40 | Session ends mid-action | Choose "Enter" | The list reads "Enter": this choice is saved in this browser although the session has ended | 3 s |
| 41 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 42 | Input limits | Click the thread of `QA short` in the sidebar | The thread and an empty message box | 5 s |
| 43 | Input limits | Type `QA echo <b> 😀 سلام` into the message box | The words stand in the box | 3 s |
| 44 | Input limits | Press Return | The answer shows `<b> 😀 سلام` as text, nothing in bold | 60 s |
| 45 | Empty | Click "New chat" at the top of the sidebar | An empty thread; "Open threads at your last message" changes nothing here | 5 s |
| 46 | Error | Click the gear (Settings) | The Settings window | 5 s |
| 47 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 48 | Error | Click "Chat" in the list | The page shows all its rows | 10 s |
| 49 | Error | Click the switch "Resize image attachments" | The switch moves and no error shows: this setting is kept in this browser | 5 s |
| 50 | Offline | Click "Diffs & pull requests" in the list | The page shows "Split" and "Collapsed" | 5 s |
| 51 | Offline | Set up AGI-RESUME | Nothing jumps | 30 s |
| 52 | Refresh | Reload | The page "Diffs & pull requests" again, with "Split" and "Collapsed" | 20 s |

### Pass

Every choice held after a reload, ⌘ + Enter sent the message, and with "Zen" the run showed only the answer.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the setting, its value and what the thread showed.

### Reset

1. Open Settings, "General", click "Restore device defaults" and then "Confirm".
2. Delete the test threads.

## Needs more than this Mac

These words cannot be produced here. When one shows, write where.

- "Reset to inherited value": only where two machines or projects differ.
- "AGI Code join requests", a switch under "Notifications", and the list "Quit shortcut behavior" with "Direct", "Hold", "Double press" and "Hold mode also quits on two quick presses.": the desktop app only.
- "Review" and "Open downloads" on About: only when an update waits.
- "Automatically balance load" with "Prefer", "Normal", "Less often" and "Manual only" on Sharing & access: needs a second machine.
- "Show full error" and "Show less": only under a long error text.
