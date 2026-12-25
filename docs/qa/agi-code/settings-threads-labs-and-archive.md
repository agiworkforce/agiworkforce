# AGI Code: settings for threads, Labs and the archive

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings pages Threads, Labs and Archive, and the scope menus in the top line of a Settings page.

## Covers

- `agi-code:/settings/archived`
- `agi-code:/settings/beta`
- `agi-code:/settings/labs`
- `agi-code:/settings/threads`
- `dialog:agi-code/sidebar-row-layout-row`
- `menu:agi-code/settings-scope-sentence`
- `panel:agi-code/archived-threads-panel`
- `panel:agi-code/labs-settings-panel`
- `panel:agi-code/redacted-sensitive-text`
- `panel:agi-code/setting-inheritance`
- `panel:agi-code/settings-font-previews`
- `panel:agi-code/settings-panels`
- `panel:agi-code/settings-scope-notice`
- `panel:agi-code/snooze-presets-settings`
- `panel:agi-code/thread-title-instructions-settings`

## Set up for this file

Device choices are kept in this browser. Settings the server keeps turn grey while it is not reachable.

## Flow CODE-STHR-01: Change thread settings the server keeps

Covers: `agi-code:/settings/threads`, `panel:agi-code/settings-panels`, `panel:agi-code/snooze-presets-settings`, `panel:agi-code/thread-title-instructions-settings`, `menu:agi-code/settings-scope-sentence`, `panel:agi-code/setting-inheritance`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Every setting on Threads still has its first value. AGI-SECOND is done.
- Anchors: the Settings window over the app, its list at the left with "Search" on top, "Settings / " and the page name in its top row, and an x button ("Close (Esc)") at the top right. At the top of the page the line "Applying settings for All projects across All environments".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Threads" | The line "Applying settings for All projects across All environments", then "New projects", "Snooze", "Usage limits", "Mark as done automatically" and "Text generation" | 5 s |
| 3 | Click "All projects" in that line | A menu with a search box "Search projects", "All projects" and "code" | 3 s |
| 4 | Type `zz` into "Search projects" | "No matches found." | 3 s |
| 5 | Press Escape | The menu closes and Settings stays open | 2 s |
| 6 | Click "All environments" in that line | A menu with a box "Search environments", "All environments" and this machine | 3 s |
| 7 | Press Escape | The menu closes | 2 s |
| 8 | Type `~/agi-qa-files` into "Add project base directory" | The words stand in the field | 2 s |
| 9 | Press Return | The field keeps them and an arrow ("Reset add project base directory to default") shows | 3 s |
| 10 | Click the switch "Clone into host folders" | The switch goes on, under "Clones go to github.com/owner/repo under the folder above, like ghq." | 3 s |
| 11 | Click the button "Remove snooze option 1" | The first of the five lines goes and "Menu now: " changes | 3 s |
| 12 | Click "Add option" | A new line with a "When" list and its fields | 3 s |
| 13 | Look at the five lines | A line set to a length of time has "Amount", "Unit", "Decrease" and "Increase"; a line set to a day has "at" and a "Time" field | 3 s |
| 14 | Click "Add option" until the words "Up to 8 options" show | There are 8 lines and "Add option" does nothing more | 10 s |
| 15 | Click the switch "Resume after usage limits" | The switch goes on | 2 s |
| 16 | Click the switch "Snooze until limits reset" | The switch goes on | 2 s |
| 17 | Click the switch "Mark merged threads as done" | The switch goes off: it is on at first | 2 s |
| 18 | Look at "Mark inactive threads as done" | It is on at first, with "Days without activity before a thread is done" below it, reading 7 | 3 s |
| 19 | Clear "Days of inactivity before auto-settle" | The field is empty | 2 s |
| 20 | Type `3` | The field reads 3 | 2 s |
| 21 | Press Return | The field reads 3, under "Any new activity reopens a thread automatically." | 3 s |
| 22 | Click the switch "Keep threads with a PR" | The switch goes on, under "Inactivity does not mark threads with a pull request as done. Merge and close still do." | 3 s |
| 23 | Click the model list under "Text generation" | A list of models that holds "agi-test-model" | 5 s |
| 24 | Press Escape | The list closes | 2 s |
| 25 | Look for "Suggest next prompt" | A row under "Text generation model" with a switch | 3 s |
| 26 | Click "Advanced" under the last row of "Text generation" | The rows "Thread title instructions" and "Response streaming" show | 3 s |
| 27 | Click the list "Response streaming" | "Wait for the full response" and "Show finished paragraphs" | 3 s |
| 28 | Press Escape | The list closes and Settings stays open | 2 s |
| 29 | Type `Answer in two words.` into "Thread title instructions" | The words stand in the field, under "Appended to the prompt for new and regenerated thread titles." | 2 s |
| 30 | Press Tab | An arrow ("Reset thread title instructions to default") shows | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 32 | Loading | Reload | Only the start screen with the logo; no made-up values | 20 s |
| 33 | Loading | Set up AGI-RESUME | The Threads page with your values | 30 s |
| 34 | Repeated press | Click the button "Remove snooze option 1" | Seven lines | 3 s |
| 35 | Repeated press | Rapid-click "Add option" | There are 8 lines, never more | 5 s |
| 36 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows Threads; no pairing page | 30 s |
| 37 | Session ends while idle | Look at "Resume after usage limits" | The rows are greyed and keep your values. "Mark as done automatically" is gone and "Text generation" reads "Connect an environment to choose its text generation model." | 10 s |
| 38 | Session ends while idle | Hover the switch "Resume after usage limits" | The words "Reconnect the selected environment to change this setting." | 3 s |
| 39 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 40 | Session ends mid-action | Click the gear (Settings) | The Settings window | 5 s |
| 41 | Session ends mid-action | Click "Threads" | Your values are back: "Resume after usage limits" on, 3 days | 10 s |
| 42 | Input limits | Clear "Days of inactivity before auto-settle" | The field is empty | 2 s |
| 43 | Input limits | Type `0` | The field reads 0 | 2 s |
| 44 | Input limits | Press Return | The field goes back to 3 | 3 s |
| 45 | Input limits | Clear "Days of inactivity before auto-settle" | The field is empty | 2 s |
| 46 | Input limits | Type `91` | The field reads 91 | 2 s |
| 47 | Input limits | Press Return | The field goes back to 3 | 3 s |
| 48 | Input limits | Click "Advanced" under the last row of "Text generation" | "Thread title instructions" shows with your words | 3 s |
| 49 | Input limits | Clear "Thread title instructions" | The grey words "Keep titles to a few words. Lead with the main subject." | 3 s |
| 50 | Input limits | Type `<b> 😀 سلام` | The characters stand in the field as text | 2 s |
| 51 | Input limits | Press Tab | The field keeps them | 3 s |
| 52 | Empty | Click the button "Remove snooze option 1" until no line is left | "Menus offer only Custom…" | 10 s |
| 53 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 54 | Error | Click the switch "Snooze until limits reset" within 10 seconds | The switch moves at once | 3 s |
| 55 | Error | Wait 30 seconds | A toast "Setting not saved" with "Could not save on " and the machine name; the rows are greyed and "Mark as done automatically" is gone | 40 s |
| 56 | Offline | Set up AGI-RESUME | The page comes back with its rows usable | 30 s |
| 57 | Offline | Look at "Snooze until limits reset" | Write whether it is on or off: the frozen server may still take the press when it wakes | 10 s |
| 58 | Offline | Click the switch "Snooze until limits reset" | It moves and no toast shows | 10 s |
| 59 | Refresh | Reload | Base folder, snooze lines, days and title words are as last saved | 20 s |

### Pass

Each value was saved on the server and was there after a reload, the limits of the number and the list held, and a change the server never took was said.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the field, what you typed and what stayed.

### Reset

1. Click the reset arrow beside every changed row.
2. Look at the whole page once more: no reset arrow is left.

## Flow CODE-STHR-02: Override a setting for one project and turn on Labs features

Covers: `agi-code:/settings/labs`, `agi-code:/settings/beta`, `panel:agi-code/labs-settings-panel`, `panel:agi-code/setting-inheritance`, `menu:agi-code/settings-scope-sentence`, `panel:agi-code/settings-scope-notice`, `dialog:agi-code/sidebar-row-layout-row`, `panel:agi-code/settings-font-previews`, `panel:agi-code/redacted-sensitive-text`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Project "code" exists. Every Labs switch is off. AGI-SECOND is done.
- Anchors: the Settings window over the app, its list at the left with "Search" on top, "Settings / " and the page name in its top row, and an x button ("Close (Esc)") at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Threads" | The line "Applying settings for" | 3 s |
| 3 | Click "All projects" in that line | The menu with "code" | 3 s |
| 4 | Choose "code" | The line names "code". Rows that cannot differ per project are greyed and say "Environment-wide setting. Select All projects to change it." when the pointer rests on them | 5 s |
| 5 | Click the switch "Resume after usage limits" | The switch goes on and a small layers button shows beside the name | 5 s |
| 6 | Click that layers button | A bubble with "Project" (On), "Environment" and "Default" | 3 s |
| 7 | Press Escape | The bubble closes | 2 s |
| 8 | Click "code" in the top line | The project menu | 3 s |
| 9 | Choose "All projects" | The plain page again; "Resume after usage limits" is off | 5 s |
| 10 | Click "Labs" in the list | A notice "These are EXPERIMENTAL features." with "Things here can break, change and disappear at any point", above the heading "Beta" | 3 s |
| 11 | Click the x button "Dismiss" on the notice | The notice goes | 3 s |
| 12 | Click the switch "Group threads by project" | The switch goes on, the sidebar puts threads in project folders, and a row "Two-line folder rows" shows under it | 5 s |
| 13 | Click the switch "Two-line folder rows" | The switch goes on and folder rows take two lines | 5 s |
| 14 | Click the switch "Thread groups" | The switch goes on | 2 s |
| 15 | Click the switch "Group color background" | The switch goes on | 2 s |
| 16 | Click the switch "Thread pop-out windows" | The switch goes on, under "Open a thread in its own window, from its title or right-click menu." | 3 s |
| 17 | Click the switch "Workflows" | The switch goes on and a row "Skipped runs kept" shows, reading 500 | 3 s |
| 18 | Look for "Background compaction" | A switch, off | 3 s |
| 19 | Look for "Fast worktree checkout" | A switch, off, on a Mac server | 3 s |
| 20 | Look for "Delete old tool calls" | A switch, off, whose words start "Permanently delete tool calls and reasoning". Do not turn it on | 3 s |
| 21 | Look for "Hide detected emails, IP addresses and API keys on screen" | Its row with a switch, off | 3 s |
| 22 | Click that switch | The switch goes on. An address or key on screen is now hidden, and a click on a hidden one shows it | 5 s |
| 23 | Click that switch | The switch goes off and the hidden text shows | 5 s |
| 24 | Open the address of the app with `/settings/beta` at its end | The Labs page opens | 10 s |
| 25 | Click "Appearance" in the list | A sample line "Ask anything. @ files, $ skills, / commands" and a row "Sidebar thread rows" | 5 s |
| 26 | Click "Customize" on "Sidebar thread rows" | A dialog "Sidebar thread rows", "Choose what each thread row shows, and where.", a "Preview", "Reset" and "Done" | 5 s |
| 27 | Look at the dialog | "Layout · drag items to move them", "Spacer", "One environment", "Multiple environments", "Row height" and "Randomize" | 3 s |
| 28 | Click "Randomize" | The sample threads in the preview change | 3 s |
| 29 | Click "Done" | The dialog closes and Settings stays open | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Click "Labs" in the list | Your switches are on | 5 s |
| 31 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 32 | Loading | Reload | Only the start screen with the logo, never a switch shown off while unknown | 20 s |
| 33 | Loading | Set up AGI-RESUME | The Labs page with your switches | 30 s |
| 34 | Repeated press | Rapid-click the switch "Thread pop-out windows" | Five presses from on leave it off | 3 s |
| 35 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows Labs; no pairing page | 30 s |
| 36 | Session ends while idle | Hover the switch "Workflows" | It is greyed, keeps your value, and says "Reconnect the selected environment to change this setting.". "Skipped runs kept", "Fast worktree checkout" and "Delete old tool calls" are gone | 10 s |
| 37 | Session ends mid-action | Click the switch "Thread pop-out windows" | It moves: this choice is kept in this browser | 5 s |
| 38 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 39 | Session ends mid-action | Click the gear (Settings) | The Settings window | 5 s |
| 40 | Session ends mid-action | Click "Labs" | "Workflows" is on again, as the server has it | 10 s |
| 41 | Input limits | Clear "Skipped runs kept" | The field is empty | 2 s |
| 42 | Input limits | Type `10001` | The field reads 10001 | 2 s |
| 43 | Input limits | Press Return | The field reads 10000, the highest it takes | 5 s |
| 44 | Empty | Click "All projects" in the top line | The project menu | 3 s |
| 45 | Empty | Choose "code" | The rows for the whole server are greyed with "Environment-wide setting. Select All projects to change it." and the rows of this browser with "Saved on this device. Select All projects to change it." | 5 s |
| 46 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 47 | Error | Wait 30 seconds | The server rows are greyed; no error box | 30 s |
| 48 | Offline | Click "Appearance" in the list | The page works | 10 s |
| 49 | Offline | Set up AGI-RESUME | Nothing jumps | 30 s |
| 50 | Refresh | Reload | The Appearance page again; the sidebar still groups threads by project | 20 s |

### Pass

A project value showed where it came from, and each Labs switch changed what its words say.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the switch and what did or did not change.

### Reset

1. Turn every Labs switch off again.
2. Choose "code" in the top line of Threads, click its reset arrows, then choose "All projects".
3. Open "Sidebar thread rows", click "Reset", then "Done".

## Flow CODE-STHR-03: Bring back or delete an archived thread

Covers: `agi-code:/settings/archived`, `panel:agi-code/archived-threads-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: The app is open at the thread list, window 1280 by 800.
- State: Two threads in project "code", one begun with `QA short` and one with `QA echo apple`, both answered. AGI-SECOND is done.
- Anchors: the two threads in the sidebar, and the gear (Settings) at the bottom left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Right-click the thread of `QA short` in the sidebar | A menu with "Archive thread" | 3 s |
| 2 | Choose "Archive thread" | It leaves the sidebar with no question | 5 s |
| 3 | Right-click the other thread | The menu | 3 s |
| 4 | Choose "Archive thread" | It leaves the sidebar too | 5 s |
| 5 | Click the gear (Settings) | The Settings window | 5 s |
| 6 | Click "Archive" at the end of the list | A box "Search archived threads" and the project "code" with both threads, newest archived first, each with "Archived" and a time and "Created" and a time | 5 s |
| 7 | Type `apple` into "Search archived threads" | Only the apple thread | 3 s |
| 8 | Click the x button "Clear search" | Both threads, and the cursor in the box | 3 s |
| 9 | Click the icon button "Unarchive" on the apple thread | It leaves this list and is back in the sidebar | 5 s |
| 10 | Click the red icon button "Delete" on the other thread | A box "Delete thread" with its title in quotes, "This permanently clears conversation history for this thread.", "Cancel" and "Confirm" | 3 s |
| 11 | Click "Cancel" | The thread is still in the list | 3 s |
| 12 | Click the red icon button "Delete" | The same box | 3 s |
| 13 | Click "Confirm" | The thread is gone and "No archived threads" shows | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 15 | Loading | Reload | Only the start screen with the logo, never "No archived threads" | 20 s |
| 16 | Loading | Set up AGI-RESUME | The page "Archive" with "No archived threads" | 30 s |
| 17 | Repeated press | Right-click a new thread made with `QA short` | The menu | 30 s |
| 18 | Repeated press | Choose "Archive thread" | It is in the list on "Archive" | 10 s |
| 19 | Repeated press | Rapid-click the icon button "Unarchive" on it | It comes back once: one row in the sidebar, no error toast | 10 s |
| 20 | Session ends while idle | Right-click the same thread in the sidebar | The menu | 3 s |
| 21 | Session ends while idle | Choose "Archive thread" | It is in the list on "Archive" | 10 s |
| 22 | Session ends while idle | Click the gear (Settings) | The Settings window | 5 s |
| 23 | Session ends while idle | Click "Archive" | The same thread with "Unarchive" and "Delete" | 10 s |
| 24 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows "Archive"; no pairing page | 30 s |
| 25 | Session ends mid-action | Click the red icon button "Delete" | The thread is not deleted. Write what showed first, the question box or a failure toast | 10 s |
| 26 | Session ends mid-action | Press Escape | No box is left on screen | 3 s |
| 27 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 28 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 29 | Input limits | Click "Archive" | The thread is still archived | 10 s |
| 30 | Input limits | Type `<b> 😀 سلام` into "Search archived threads" | "No matching archived threads" with "Try another title, project, or environment." | 3 s |
| 31 | Input limits | Press Escape | The box is empty, the list is back and Settings stays open | 3 s |
| 32 | Empty | Click the icon button "Unarchive" on every row | "No archived threads", "Threads you archive stay here and can be restored at any time." and the two tiles "Archive a thread" and "Done threads". The tiles do nothing when clicked | 10 s |
| 33 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 34 | Error | Wait 30 seconds | The page does not claim anything new | 30 s |
| 35 | Error | Click "General" in the list | The General page with its headings | 5 s |
| 36 | Error | Click "Archive" in the list | Write the words: "Loading archived threads" with "Checking connected environments.", "Could not load archived threads", or the last list | 20 s |
| 37 | Offline | Set up AGI-RESUME | The list loads, or the empty state shows | 30 s |
| 38 | Refresh | Reload | The page "Archive" with the same threads as before | 20 s |

### Pass

An archived thread could be found, brought back, or deleted after a box that named what would be lost.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the thread's title and what happened to it.

### Reset

1. Delete the test threads.

## Needs more than this Mac

These words cannot be produced here. When one shows, write where.

- "All checkouts", "Unavailable project", "Unavailable environment", "Unavailable checkout" and "No environments" in the top line: a project or machine that has gone, or a second checkout.
- "Reset all", "Reset it", "Apply to all", "Reset to inherited value", "Open all environments" and "Mixed. Enter instructions to apply to all selected targets.": two machines or projects whose values differ.
- "Guest links" on Labs: hidden, because its cloud service is off. If the row shows, it is FAIL. Where that service is on, a person who is signed out of it sees "Sign in" in that row in place of the switch.
