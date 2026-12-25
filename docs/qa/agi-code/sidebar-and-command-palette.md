# AGI Code: sidebar, command palette, search and keyboard shortcuts

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The list of threads and projects at the left, the command palette and content search, the keyboard shortcuts, and the notices that come from the whole app. On a Mac, Command is the modifier. Chrome keeps Command N, Command T and Command W for itself, so steps with them are BLOCKED in a browser.

## Covers

- `dialog:agi-code/confirm-dialog-host`
- `dialog:agi-code/custom-snooze`
- `dialog:agi-code/dev-replay-host`
- `dialog:agi-code/project-content-search`
- `dialog:agi-code/update-everything`
- `dialog:agi-code/wizard`
- `menu:agi-code/command-palette`
- `menu:agi-code/saved-views`
- `menu:agi-code/sidebar-project-scope`
- `menu:agi-code/sidebar-thread-group`
- `menu:agi-code/sidebar-thread-row`
- `panel:agi-code/command-palette-results`
- `panel:agi-code/connection-status-dot`
- `panel:agi-code/desktop-update-toast`
- `panel:agi-code/frame-apps-web-src-routes-chat-settings`
- `panel:agi-code/frame-apps-web-src-routes-root`
- `panel:agi-code/icons`
- `panel:agi-code/managed-policy`
- `panel:agi-code/provider-updates-action`
- `panel:agi-code/recent-thread-switcher`
- `panel:agi-code/server-update-action`
- `panel:agi-code/sidebar-chrome`
- `panel:agi-code/sidebar-draft-block`
- `panel:agi-code/sidebar-environment-filter`
- `panel:agi-code/sidebar-host-pressure-warning`
- `panel:agi-code/sidebar-project-folder-header`
- `panel:agi-code/sidebar-provider-update-pill`
- `panel:agi-code/sidebar-thread-header`
- `panel:agi-code/sidebar-update-capsule`
- `panel:agi-code/sidebar-update-pill`
- `panel:agi-code/sidebar-update-release-notes`
- `panel:agi-code/source-control-app-access-notice`
- `panel:agi-code/toast`
- `panel:agi-code/ui-sidebar`
- `panel:agi-code/web-sidebar`
- `shortcut:agi-code/appearance-cycle`
- `shortcut:agi-code/chat-cite-selection`
- `shortcut:agi-code/chat-find`
- `shortcut:agi-code/chat-new`
- `shortcut:agi-code/chat-new-local`
- `shortcut:agi-code/chat-new-without-project`
- `shortcut:agi-code/command-palette-toggle`
- `shortcut:agi-code/editor-open-favorite`
- `shortcut:agi-code/file-picker-toggle`
- `shortcut:agi-code/navigation-back`
- `shortcut:agi-code/navigation-forward`
- `shortcut:agi-code/project-search-toggle`
- `shortcut:agi-code/pull-request-copy-number`
- `shortcut:agi-code/sidebar-toggle`
- `shortcut:agi-code/theme-editor-toggle`
- `shortcut:agi-code/theme-select`
- `shortcut:agi-code/thread-copy-reference`
- `shortcut:agi-code/thread-edit-queued-message`
- `shortcut:agi-code/thread-jump-1`
- `shortcut:agi-code/thread-jump-2`
- `shortcut:agi-code/thread-jump-3`
- `shortcut:agi-code/thread-jump-4`
- `shortcut:agi-code/thread-jump-5`
- `shortcut:agi-code/thread-jump-6`
- `shortcut:agi-code/thread-jump-7`
- `shortcut:agi-code/thread-jump-8`
- `shortcut:agi-code/thread-jump-9`
- `shortcut:agi-code/thread-next`
- `shortcut:agi-code/thread-next-turn`
- `shortcut:agi-code/thread-panel-toggle`
- `shortcut:agi-code/thread-pin`
- `shortcut:agi-code/thread-popout`
- `shortcut:agi-code/thread-previous`
- `shortcut:agi-code/thread-previous-turn`
- `shortcut:agi-code/thread-recent-next`
- `shortcut:agi-code/thread-recent-previous`
- `shortcut:agi-code/thread-regenerate-title`
- `shortcut:agi-code/thread-settle`
- `shortcut:agi-code/thread-steer-queued-message`
- `shortcut:agi-code/thread-stop`
- `shortcut:agi-code/thread-toggle-read`
- `shortcut:agi-code/thread-undo`
- `shortcut:agi-code/view-reopen-closed`
- `shortcut:agi-code/workspace-focus-next`
- `shortcut:agi-code/workspace-focus-previous`

## Set up for this file

"Settle (" shows on screen as "Mark as done (". Do AGI-SECOND before step 1 of every flow.

- Not yet read in code, so their words come from labels: the snooze times, the state words on rows, the other command lines of the palette and the update and notice rows of CODE-SIDE-04. Where a word differs but the control works, the step is PASS; write the words you saw.

## Flow CODE-SIDE-01: Work with threads and projects in the sidebar

Covers: `panel:agi-code/web-sidebar`, `menu:agi-code/sidebar-thread-row`, `panel:agi-code/sidebar-thread-header`, `panel:agi-code/sidebar-draft-block`, `panel:agi-code/sidebar-chrome`, `panel:agi-code/ui-sidebar`, `menu:agi-code/sidebar-project-scope`, `panel:agi-code/sidebar-environment-filter`, `menu:agi-code/sidebar-thread-group`, `panel:agi-code/sidebar-project-folder-header`, `dialog:agi-code/custom-snooze`, `dialog:agi-code/confirm-dialog-host`, `panel:agi-code/connection-status-dot`, `shortcut:agi-code/sidebar-toggle`, `shortcut:agi-code/thread-settle`, `shortcut:agi-code/thread-pin`, `shortcut:agi-code/thread-undo`, `shortcut:agi-code/thread-toggle-read`, `shortcut:agi-code/thread-regenerate-title`, `shortcut:agi-code/thread-stop`, `shortcut:agi-code/thread-popout`, `shortcut:agi-code/thread-panel-toggle`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show "AGI Code" at the top with a button to hide the sidebar, "Search", a filter and a pencil, a thread row with "project", "now", "Approval" or "Input", "Done 0" and four icons at the bottom.

### Preconditions and visual anchors

- Start: project "code" with three threads named by their first message (send `QA short` in each).
- State: nothing pinned, snoozed or done.
- Anchors: top left "AGI Code"; under it "Search", a filter and a pencil; the thread rows; "Done" near the bottom; at the bottom the gear ("Settings"), "Pull requests", "Issues" and "Usage" icons; the name at the top is the "AGI Code home" button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command B | The sidebar hides | 3 s |
| 2 | Press Command B | The sidebar is back | 3 s |
| 3 | Hover a thread row | The buttons "Snooze thread" and "Mark as done" show on it | 3 s |
| 4 | Right-click the row | A menu with "Pin" | 3 s |
| 5 | Click "Pin" | The row moves to the top with a pin ("Unpin thread") | 5 s |
| 6 | Right-click a row | A menu with "Unpin" or "Pin" as the row is, "Snooze", "Mark as done", "Mark unread", "Rename…", "Regenerate title", "Organize", "Copy link", "Copy other", "Archive" and "Delete…" | 3 s |
| 7 | Click "Rename…" | The row's name turns into a field "Thread title" | 2 s |
| 8 | Clear the field ("Thread title") | The field is empty | 2 s |
| 9 | Type `Alpha` | The words stand in the field | 2 s |
| 10 | Press Return | The row reads "Alpha" | 5 s |
| 11 | Right-click "Alpha" | A menu with "Mark unread" | 2 s |
| 12 | Click "Mark unread" | A mark for unread shows on the row "Alpha" | 3 s |
| 13 | Hover a second row | The button "Mark as done" on that row | 2 s |
| 14 | Click "Mark as done" | It moves under "Done", the count reads 1, and at the bottom "Done," with "to undo" and the key | 5 s |
| 15 | Press Command Z | The row is back in the list | 5 s |
| 16 | Hover a row | The button "Snooze thread" on that row | 2 s |
| 17 | Click "Snooze thread" | A list of times with "Custom…" | 3 s |
| 18 | Click "Custom…" | A dialog "Custom snooze", "Choose when snoozed threads return to your inbox.", "Date and time" and "Duration", "Edit snooze options", "Cancel" and "Snooze" | 5 s |
| 19 | Click "Duration" | "Snooze for" with 2 and the unit "Hours" | 2 s |
| 20 | Clear "Snooze for" | The field is empty | 2 s |
| 21 | Type `1` | 1 stands in the field | 2 s |
| 22 | Click the unit list | "Minutes", "Hours" and "Days" | 3 s |
| 23 | Click "Minutes" | The unit reads "Minutes" | 2 s |
| 24 | Click "Snooze" | The row leaves; after 1 minute it returns with "Woke" ("Woke from snooze") and "Dismiss Woke notification" | 90 s |
| 25 | Press Command Shift S on an open thread that is not done | It moves under "Done" | 5 s |
| 26 | Press Command Shift S | It is back in the list | 5 s |
| 27 | Press Command Shift P on an open thread that is not pinned | It is pinned at the top | 5 s |
| 28 | Press Command Shift P | It is no longer pinned | 5 s |
| 29 | Click the first of the two rows | It opens | 5 s |
| 30 | Click the second row, holding Command | The open row and this one are both marked as chosen | 3 s |
| 31 | Right-click one of them | "Snooze (2)", "Mark as done (2)", "Mark unread (2)", "Delete (2)" | 3 s |
| 32 | Press Escape | The menu closes | 2 s |
| 33 | Click the field "Search" | The cursor is in the field | 2 s |
| 34 | Type `Alp` | Only the row "Alpha" shows | 5 s |
| 35 | Click the x ("Clear thread search") | All rows are back and "Alp" is kept as a recent search | 5 s |
| 36 | Click the field "Search" | Under "Recent searches", "Alp", and "Clear search history" | 3 s |
| 37 | Click "Clear search history" | The recent searches are gone | 3 s |
| 38 | Hover the pencil | "New thread" and, with a project open, "New thread in current project: Shift+click" with its key | 3 s |
| 39 | Look at the list with every thread shown | No button "Show all projects" | 3 s |
| 40 | Click the filter icon by "Search" | "All projects", the project "code" with "Project settings for code", "Add project" and "Search projects..." | 3 s |
| 41 | Type `zzzz` | "No matching projects." | 3 s |
| 42 | Press Escape | The list closes | 2 s |
| 43 | Look at the sidebar | All threads are shown | 3 s |
| 44 | Press Command K | The list of commands | 3 s |
| 45 | Click "Group threads by project" | The sidebar shows a heading "code" over its threads | 5 s |
| 46 | Right-click the heading "code" | "New thread", "Copy path", "Pin project" and "Project settings" | 3 s |
| 47 | Press Escape | The menu closes | 2 s |
| 48 | Right-click a row | "Organize" is in the menu | 2 s |
| 49 | Hover "Organize" | "Add to group…" | 3 s |
| 50 | Click "Add to group…" | A dialog "Add to group" with "Group name", "Threads stay in their current lists.", "Cancel" and "Create group" | 5 s |
| 51 | Type `G` | The letter stands in "Group name" | 2 s |
| 52 | Press Return | A group "G" holds the row | 10 s |
| 53 | Right-click the heading "G" | "Edit group" and "Ungroup threads" | 3 s |
| 54 | Press Escape | The menu closes | 2 s |
| 55 | Click the pencil ("New thread") | An empty new thread page | 2 s |
| 56 | Type `draft words` without sending | The words stand in the box | 2 s |
| 57 | Click another thread's row | A row "Unsent draft" with "Discard draft" | 5 s |
| 58 | Click "Discard draft" | The row is gone | 5 s |
| 59 | Press Command Shift B | The details card hides or shows | 3 s |
| 60 | Look in Settings, "Keybindings" for "Thread: Stop" | It shows Escape | 5 s |
| 61 | Click "Back" | The thread again | 5 s |
| 62 | Type `QA long` into the thread's box | The words stand in the box | 2 s |
| 63 | Press Return | The row says "Working" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 64 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 65 | Loading | Reload | "Loading" or grey rows, never "No threads yet" for a list that has threads | 10 s |
| 66 | Loading | Set up AGI-RESUME | The rows are back | 30 s |
| 67 | Repeated press | Rapid-click "Mark as done" on one row | That thread is under "Done" once and no other row moved with it | 10 s |
| 68 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 69 | Session ends while idle | Right-click a row | The menu of that row is open | 5 s |
| 70 | Session ends while idle | Click "Delete…" | A question "Delete thread" with the title, and "Confirm" | 5 s |
| 71 | Session ends while idle | Click "Confirm" | A toast "Failed to delete thread" and the row stays | 30 s |
| 72 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 73 | Session ends mid-action | Right-click a row | The menu of that row is open | 3 s |
| 74 | Session ends mid-action | Click "Rename…" | A field "Thread title" | 3 s |
| 75 | Session ends mid-action | Type `half` | The letters stand in the field | 2 s |
| 76 | Session ends mid-action | Set up AGI-SIGNOUT | The row reads "half": leaving the window saved the name before the sign-out | 30 s |
| 77 | Session ends mid-action | Right-click that row | The menu of that row is open | 3 s |
| 78 | Session ends mid-action | Click "Rename…" | A field "Thread title" | 3 s |
| 79 | Session ends mid-action | Type `other` | The word stands in the field | 2 s |
| 80 | Session ends mid-action | Press Return | A toast "Failed to rename thread" and the row still reads "half" | 15 s |
| 81 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 82 | Input limits | Right-click a row | The menu of that row is open | 3 s |
| 83 | Input limits | Click "Rename…" | A field "Thread title" | 3 s |
| 84 | Input limits | Clear the field | The field is empty | 2 s |
| 85 | Input limits | Press Return | A warning "Thread title cannot be empty" | 5 s |
| 86 | Input limits | Right-click a row | The menu of that row is open | 3 s |
| 87 | Input limits | Click "Rename…" | A field "Thread title" | 3 s |
| 88 | Input limits | Paste 500 letters `a` | The field holds them | 2 s |
| 89 | Input limits | Press Return | The row shows the name cut off with dots and does not widen. Not settled by code: there is no length limit in the field; write how many letters were kept | 5 s |
| 90 | Input limits | Right-click the row | The menu of that row is open | 3 s |
| 91 | Input limits | Click "Rename…" | A field "Thread title" | 3 s |
| 92 | Input limits | Type `<b> 😀 سلام` | The words stand in the field | 2 s |
| 93 | Input limits | Press Return | The row shows the characters as text | 5 s |
| 94 | Empty | Right-click each thread in turn | "Delete…" is in the menu | 2 s |
| 95 | Empty | Click "Delete…" and then "Confirm" for every thread | "No threads yet" | 60 s |
| 96 | Error | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 97 | Error | Right-click a row | The menu of that row is open | 3 s |
| 98 | Error | Click "Pin" | A toast "Failed to pin thread" and the row does not stay pinned | 15 s |
| 99 | Offline | Click a thread row | It opens with the messages already loaded | 10 s |
| 100 | Offline | Set up AGI-AGAIN | The rows come back | 60 s |
| 101 | Refresh | Reload | Pins, groups, done and names are kept | 20 s |

### Pass

Each action on a row changed only that row, could be undone where it said so, and deleting asked first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the sidebar's rows and groups.

### Reset

1. Delete the test threads and groups. Set the Snooze time aside: no thread stays snoozed.

## Flow CODE-SIDE-02: Find things with the command palette and search

Covers: `menu:agi-code/command-palette`, `panel:agi-code/command-palette-results`, `dialog:agi-code/project-content-search`, `menu:agi-code/saved-views`, `panel:agi-code/icons`, `shortcut:agi-code/command-palette-toggle`, `shortcut:agi-code/chat-new`, `shortcut:agi-code/chat-new-local`, `shortcut:agi-code/chat-new-without-project`, `shortcut:agi-code/project-search-toggle`, `shortcut:agi-code/file-picker-toggle`, `shortcut:agi-code/navigation-back`, `shortcut:agi-code/navigation-forward`, `shortcut:agi-code/chat-find`, `shortcut:agi-code/editor-open-favorite`, `shortcut:agi-code/pull-request-copy-number`, `shortcut:agi-code/thread-copy-reference`, `shortcut:agi-code/view-reopen-closed`, `shortcut:agi-code/theme-select`, `shortcut:agi-code/appearance-cycle`, `shortcut:agi-code/theme-editor-toggle`

First run: to confirm

First run: seen in part, 2026-12-25. A picture shows the palette with "Search commands, projects, and threads..." and "Actions": "New thread in project", "New thread in...", "New thread without a project", "Go to file", "Search project contents", "New project", "Add project", "Change theme", "Change appearance".

### Preconditions and visual anchors

- Start: a thread in "code".
- State: the palette is closed.
- Anchors: "Search" at the top of the sidebar; the keys shown at the right of palette lines.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command K | The palette with "Search commands, projects, and threads...", "Actions" and at the bottom "Navigate", "Select", "Close" | 3 s |
| 2 | Type `zzzz` | "No matching commands, projects, or threads." | 3 s |
| 3 | Clear the field | The actions again | 3 s |
| 4 | Type `theme` | The words stand in the field | 2 s |
| 5 | Press Return | "Change theme" opens a list of themes | 3 s |
| 6 | Press Escape | The list of commands again | 3 s |
| 7 | Press Escape | The palette closes | 3 s |
| 8 | Look at the other lines with Command K | "New thread in code", "New thread in...", "Projects", "Options", "Environments", "Command palette", "Open settings", "Open pull requests", "Open issues", "Open usage", "Open workflows", "Pin project", "Project settings", "Group threads by project" or "Stop grouping threads by project", "Restart agent session" ("Agent session will restart", "Your next message restarts the agent. This conversation is kept."), "Copy prompt link", "Custom frontend" with "Configure…", "Use AGI Code in another app (MCP)"; adding a project shows "Sources", "Select where to clone", "Setup Required", "Loading folders...", "Create" (tip "Create (⌘⏎)"), "Creating", "Cloning", "Saving…", "Open in " a machine and a button ending " (Enter)" | 5 s |
| 9 | Press Command Shift F | "Search project contents" with "Search file contents in code", "Match case" (Aa), "Match whole word" (ab), "Use regular expression"; before typing "Type to search across your project.", and "Checking file access…" for a moment | 5 s |
| 10 | Type `hel` | "Searching…", then "1 result in 1 file" and "hello.txt" | 10 s |
| 11 | Click "Match case" | The button "Match case" looks pressed | 2 s |
| 12 | Type `HELLO` in a cleared field | "No results found." | 10 s |
| 13 | Click "Use regular expression" | The button "Use regular expression" looks pressed | 2 s |
| 14 | Type `(` | "Invalid regular expression" | 5 s |
| 15 | Press Escape, then Command P | The list is closed | 3 s |
| 16 | Press Command P | "File picker" lists the files, "hello.txt" among them | 5 s |
| 17 | Press Escape | The list is closed | 3 s |
| 18 | Press Command Shift O | An empty new thread in the project | 10 s |
| 19 | Press Command Option N | An empty new thread without a project | 10 s |
| 20 | Press Command Shift N | BLOCKED in a browser: Chrome opens a private window | 3 s |
| 21 | Press Command [ | The page before | 5 s |
| 22 | Press Command ] | The page after | 5 s |
| 23 | Press Command Shift C on a thread | A short notice "Thread copied" | 3 s |
| 24 | Press Command Option A | The list of themes opens | 5 s |
| 25 | Press Escape | It goes back to the list of commands | 3 s |
| 26 | Press Escape | The palette closes | 3 s |
| 27 | Press Command Option Shift A | A notice "Appearance: Light" and the app is light | 5 s |
| 28 | Press Command Option Shift A | A notice "Appearance: Dark" and the app is dark | 5 s |
| 29 | Press Command Option Shift A | A notice "Appearance: System" | 5 s |
| 30 | Press Command Option Shift T | The theme editor opens | 5 s |
| 31 | Press Command Option Shift T | The theme editor closes | 5 s |
| 32 | Press Command Shift T | BLOCKED in a browser: Chrome reopens its own closed tab | 3 s |
| 33 | Press Command O and Command Shift K | BLOCKED without an editor or a pull request: the favourite editor opens a file; the pull request number is copied | 3 s |
| 34 | Click "Pull requests", the icon at the bottom of the sidebar | The "Pull requests" page | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 35 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 36 | Loading | Press Command K | The list of commands | 2 s |
| 37 | Loading | Type `short` | "Searching thread messages…" stays | 10 s |
| 38 | Loading | Set up AGI-RESUME | The threads that hold "short" are listed | 30 s |
| 39 | Repeated press | Press Command K five times fast | Open or closed, one palette only | 3 s |
| 40 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 41 | Session ends while idle | Press Command K | The list of commands | 3 s |
| 42 | Session ends while idle | Click "New project" | A field for a name | 3 s |
| 43 | Session ends while idle | Type `qa-signed-out` | The name stands in the field | 2 s |
| 44 | Session ends while idle | Press Return | Nothing is created: `ls ~` and the sidebar show no `qa-signed-out`. Not settled by code: write the words of any notice | 30 s |
| 45 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 46 | Session ends mid-action | Type `half` in the search | The words stand in the field | 2 s |
| 47 | Session ends mid-action | Set up AGI-SIGNOUT | The palette stays open and nothing is made | 30 s |
| 48 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 49 | Input limits | Paste 500 letters `a` in the palette | No results, no sideways growth | 3 s |
| 50 | Input limits | Type `<b> 😀 سلام` in content search | Searched as text; "No results found." | 10 s |
| 51 | Empty | Open "Search project contents" with no project | "Open a project to search its files." | 5 s |
| 52 | Error | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 53 | Error | Press Command Shift F | The dialog "Search project contents" | 2 s |
| 54 | Error | Type `hel` | A red line with the reason and no results. Not settled by code: write the words | 20 s |
| 55 | Offline | Press Command K | The list of commands and threads | 2 s |
| 56 | Offline | Click a thread's line | The thread opens | 10 s |
| 57 | Offline | Set up AGI-AGAIN | A search shows results again | 60 s |
| 58 | Refresh | Reload with the palette open | The palette is closed; nothing was made | 20 s |

### Pass

The palette found commands and threads, each key did the one thing named, and nothing was made by searching.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the keys you pressed.

### Reset

1. Delete the threads made, set the appearance back to System, close panels.

## Flow CODE-SIDE-03: Move between threads and areas by keyboard

Covers: `panel:agi-code/recent-thread-switcher`, `shortcut:agi-code/thread-next`, `shortcut:agi-code/thread-previous`, `shortcut:agi-code/thread-jump-1`, `shortcut:agi-code/thread-jump-2`, `shortcut:agi-code/thread-jump-3`, `shortcut:agi-code/thread-jump-4`, `shortcut:agi-code/thread-jump-5`, `shortcut:agi-code/thread-jump-6`, `shortcut:agi-code/thread-jump-7`, `shortcut:agi-code/thread-jump-8`, `shortcut:agi-code/thread-jump-9`, `shortcut:agi-code/thread-next-turn`, `shortcut:agi-code/thread-previous-turn`, `shortcut:agi-code/thread-recent-next`, `shortcut:agi-code/thread-recent-previous`, `shortcut:agi-code/chat-cite-selection`, `shortcut:agi-code/thread-edit-queued-message`, `shortcut:agi-code/thread-steer-queued-message`, `shortcut:agi-code/workspace-focus-next`, `shortcut:agi-code/workspace-focus-previous`

First run: to confirm

### Preconditions and visual anchors

- Start: three threads in "code", the first one open.
- State: none pinned.
- Anchors: the sidebar rows; the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Shift ] | The next thread opens | 5 s |
| 2 | Press Command Shift [ | The previous thread opens | 5 s |
| 3 | Press F6 | The focus moves to the next area (sidebar, thread, panel), shown by a focus ring | 3 s |
| 4 | Press Shift F6 | The focus ring moves back one area | 3 s |
| 5 | Click the message box | The cursor is in it | 2 s |
| 6 | Type `QA long` | The words stand in the box | 2 s |
| 7 | Press Return | Numbered lines start | 15 s |
| 8 | Type `QA short` | The words stand in the field | 2 s |
| 9 | Press Command Return | A waiting row "QA short" above the box | 20 s |
| 10 | Press Option Up arrow | The words go into the box with "Editing in the composer" and "Cancel" | 3 s |
| 11 | Click "Cancel" | The message is queued as before | 3 s |
| 12 | Press Command Shift Return | The row leaves the list and "QA short" stands in the transcript over "Steer · waiting to be read" | 5 s |
| 13 | Look in Settings, "Keybindings" for "jump" and "recent" lines and "Cite selection" | They show no key until set (Thread jump 1 to 9, next and previous turn, recent next and previous) | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 15 | Loading | Press Command Shift ] | The next thread shows its stored messages | 10 s |
| 16 | Loading | Set up AGI-RESUME | Its messages show | 30 s |
| 17 | Repeated press | Press Command Shift ] ten times fast | A thread is open, one page, no error | 5 s |
| 18 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 19 | Session ends while idle | Press Command Shift ] | The address changes to the next thread and nothing new loads; the bar reads "This browser was signed out" | 30 s |
| 20 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 21 | Session ends mid-action | Set up AGI-SIGNOUT | The bar reads "This browser was signed out" and no action runs | 30 s |
| 22 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 23 | Input limits | Press Command 9 | No thread jump in a browser; Chrome changes its own tab | 3 s |
| 24 | Empty | Press Command Shift ] after deleting all threads | Nothing happens | 3 s |
| 25 | Error | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 26 | Error | Press F6 | Focus still moves | 3 s |
| 27 | Offline | Press Command Shift ] | Stored threads change | 5 s |
| 28 | Offline | Set up AGI-AGAIN | The threads load again | 60 s |
| 29 | Refresh | Reload | The thread in the address is open | 20 s |

### Pass

Keys moved between threads and areas and sent nothing by themselves.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the keys and the thread you saw.

### Reset

1. Delete the test threads and clear queued rows.

## Flow CODE-SIDE-04: See updates, warnings, errors and notices

Covers: `dialog:agi-code/update-everything`, `panel:agi-code/sidebar-update-pill`, `panel:agi-code/sidebar-update-capsule`, `panel:agi-code/sidebar-update-release-notes`, `panel:agi-code/desktop-update-toast`, `panel:agi-code/server-update-action`, `panel:agi-code/provider-updates-action`, `panel:agi-code/sidebar-provider-update-pill`, `panel:agi-code/sidebar-host-pressure-warning`, `dialog:agi-code/wizard`, `dialog:agi-code/dev-replay-host`, `panel:agi-code/source-control-app-access-notice`, `panel:agi-code/managed-policy`, `panel:agi-code/frame-apps-web-src-routes-root`, `panel:agi-code/frame-apps-web-src-routes-chat-settings`, `panel:agi-code/toast`

First run: to confirm

### Preconditions and visual anchors

- Start: a thread in "code".
- State: no update is published; AGI Code checks for none.
- Anchors: the bottom of the sidebar; the top right for notices.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the bottom of the sidebar | No "Update available" box. "Restart to update", "Open downloads", "What's changed", "Read more" must not show on this stack | 5 s |
| 2 | Look in Settings, "About" for "Check for updates" | No button that installs an update of another product | 10 s |
| 3 | Look for "Update all" or "Updating…" | BLOCKED: no release exists. "Update", "Update x for y", "More info", "Dismiss agent update notice", "Intel build on Apple Silicon" | 2 s |
| 4 | Press Command K | The list of commands | 3 s |
| 5 | Click "Group threads by project" | A heading "code" in the sidebar | 5 s |
| 6 | Right-click the heading "code" | A menu with "Copy path" | 2 s |
| 7 | Click "Copy path" | A notice "Path copied" with the path | 3 s |
| 8 | Run `pbpaste` in Terminal | The path of the project folder | 5 s |
| 9 | Press Command K | The list of commands | 3 s |
| 10 | Click "Stop grouping threads by project" | The heading is gone | 5 s |
| 11 | Open `http://localhost` with your port and `/nothing-here` | "Page not found" with "This link doesn't point to a page in AGI Code." and "Go home" | 10 s |
| 12 | Click "Go home" | The home page of the app | 10 s |
| 13 | Look for "Something went wrong." | Only after a crash: "Try again", "Reload app", "Use bundled frontend", "Copy error", "Copied". If it appears, FAIL | 2 s |
| 14 | Open Settings, "General" | A button "Restore device defaults" | 5 s |
| 15 | Click "Restore device defaults" | A confirm dialog with "Confirm" and "Cancel" | 5 s |
| 16 | Click "Cancel" | The dialog is gone and nothing changed | 3 s |
| 17 | Look for a busy-machine warning in the sidebar | BLOCKED unless the machine is under memory pressure: "Until it clears", "For 1 hour", "Until tomorrow", "Move", "Force stop" ("Force stopping...") | 2 s |
| 18 | Look for "Get help" and "Install on" | BLOCKED without a managed policy or GitHub app: "This environment is managed by " and "Get help"; "Install on " | 2 s |
| 19 | Look for "Replay a recorded turn" | BLOCKED: a developer tool | 2 s |
| 20 | Look for setup steps | The setup wizard names "step 1, " and "Setup progress" only inside set-up dialogs; BLOCKED here | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 22 | Loading | Reload | Only the start screen with the logo | 20 s |
| 23 | Loading | Set up AGI-RESUME | The thread is shown again | 30 s |
| 24 | Repeated press | Rapid-click "Go home" on the not found page | One home page and no error | 5 s |
| 25 | Session ends while idle | Set up AGI-SIGNOUT | The bar reads "This browser was signed out" | 60 s |
| 26 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 27 | Session ends mid-action | Open "Restore device defaults" | A dialog with "Cancel" and "Confirm" | 30 s |
| 28 | Session ends mid-action | Set up AGI-SIGNOUT | Nothing is restored | 30 s |
| 29 | Input limits | Open a path of 500 letters `a` | "Page not found" | 10 s |
| 30 | Empty | Look at the sidebar with no notices | No empty boxes | 3 s |
| 31 | Error | Set up AGI-STOP | A bar above the message box reads "is reconnecting", and no crash page | 40 s |
| 32 | Offline | Click "Retry now" | The bar stays and nothing crashes | 10 s |
| 33 | Offline | Set up AGI-AGAIN | The bar goes | 60 s |
| 34 | Refresh | Reload | The same page is shown | 20 s |

### Pass

No update of another product was offered, a wrong address said so, and notices could be closed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the words of the notice.

### Reset

1. Nothing was changed; close the private window.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- Rows in other states show "Waiting", "Approval", "Input", "Needs you", "Setting up", "Failed", "Limited", "Connecting", "Reconnecting", "Offline", "Goal", "Request", "Woke". Also "Wake thread now", "Reopen thread", "Unpin project", "Show all environments", "Show less", "New thread in group", "Pin group", "Mark group as done", "Edit group", "Unpin group", "Wake group", "Reopen group", "Show sidebar", "Toggle Sidebar", "Could not load older threads. Retry".
- The desktop app only: Control Tab and Control Shift Tab change threads and show "Recent threads" with "Release to open", "Cancel", "Current"; Command 1 to 9 jump to a thread. A browser keeps these keys.
- With GitHub or a saved view: "Save current view…", "Update saved view", "Rename view…", "Delete view", "View name", "Cancel". An editor or a pull request: Command O opens the favourite editor, Command Shift K copies the number.
- A published release, a busy machine or a managed policy: "Update available", "Restart to update", "Open downloads", "What's changed", "Read more", "Check for updates", "Automatic updates are not available in this build.", "Could not check for updates", "Update all", "Updating…", "Update", "Update x for y", "More info", "Dismiss provider update notice", "Intel build on Apple Silicon", "Until it clears", "For 1 hour", "Until tomorrow", "Move", "Force stop", "Force stopping...", "This environment is managed by ", "Get help", "Install on ".
- A crash or a developer tool: "Something went wrong.", "Try again", "Reload app", "Use bundled frontend", "Copy error", "Copied", "Show details", "Hide details", "Dismiss notification", "Replay a recorded turn", "step 1, ", "Setup progress".
- Other words: "Schedule type" and "Time" in the custom snooze, "Search threads" as the name of the search field.
- Very many matches: a number, then "+ results in" and the number of files.
