# AGI Desktop: menu bar, menu bar icon, Dock and shortcuts

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

Every line of the menus at the top of the screen, of the AGI symbol in the menu bar and of the Dock icon, and every key they show. What a line opens is tested in its own file; here it must open.

## Covers

- `app-menu:desktop/settings-item`
- `app-menu:desktop/apple-menu`
- `app-menu:desktop/file-menu`
- `app-menu:desktop/edit-menu`
- `app-menu:desktop/find-menu`
- `shortcut:desktop/new-chat`
- `shortcut:desktop/new-window`
- `shortcut:desktop/settings`
- `shortcut:desktop/close-window`
- `shortcut:desktop/open-folder`
- `shortcut:desktop/find`
- `shortcut:desktop/find-next`
- `shortcut:desktop/find-previous`
- `app-menu:desktop/view-menu`
- `app-menu:desktop/history-menu`
- `shortcut:desktop/back`
- `shortcut:desktop/forward`
- `shortcut:desktop/actual-size`
- `shortcut:desktop/zoom-in`
- `shortcut:desktop/zoom-out`
- `shortcut:desktop/previous-chat`
- `shortcut:desktop/next-chat`
- `shortcut:desktop/previous-tab`
- `shortcut:desktop/next-tab`
- `shortcut:desktop/new-tab`
- `app-menu:desktop/window-menu`
- `app-menu:desktop/help-menu`
- `app-menu:desktop/dock-menu-template`
- `notification:desktop/main-copy-diagnostics`
- `native-dialog:desktop/main-clear-cache-and-restart`
- `native-dialog:desktop/main-show-open-source-notices`
- `tray:desktop/shortcut-choice-items`
- `tray:desktop/shortcut-submenu`
- `tray:desktop/session-items`
- `tray:desktop/activity-items`
- `tray:desktop/build-menu`
- `tray:desktop/under-heading`
- `notification:desktop/shortcuts-warn-once`
- `notification:desktop/shortcuts-notify`
- `notification:desktop/app-menu-change-launch-at-login`
- `notification:desktop/tray-apply-shortcut`
- `notification:desktop/main-stop-agents-from-shortcut`
- `shortcut:desktop/global-quick-ask`
- `shortcut:desktop/global-new-chat`
- `shortcut:desktop/global-screenshot`
- `shortcut:desktop/global-window-shot`
- `shortcut:desktop/global-voice`
- `shortcut:desktop/global-voice-new-chat`
- `shortcut:desktop/global-stop`

## Set up for this file

DESK-START, DESK-SIGN-IN, DESK-LINK and the movement MENU are in `desktop/first-start-sign-in-and-updates.md`, "Set up for this file".

In a run from the repository the first menu after the Apple symbol is named "Electron"; its lines still say "AGI Desktop". macOS adds lines of its own to "Edit" and "Window" (such as writing tools and window tabs); they are not tested. A greyed out line is there and does nothing. The keys are written as the menu shows them: ⌘ Command, ⇧ Shift, ⌥ Option, ⌃ Control.

- **SYMBOL.** 'Choose "Quick Ask" in the AGI symbol' is one movement: hold the mouse button on the AGI symbol at the top right of the screen, move to the line, let go.
- **TWO-CHATS.** In a new chat send `QA short`, in another new chat send `QA echo second`. The sidebar lists both.

## Flow DESK-MENU-01: The first menu, File and Edit

Covers: `app-menu:desktop/settings-item`, `app-menu:desktop/apple-menu`, `app-menu:desktop/file-menu`, `app-menu:desktop/edit-menu`, `app-menu:desktop/find-menu`, `shortcut:desktop/new-chat`, `shortcut:desktop/new-window`, `shortcut:desktop/settings`, `shortcut:desktop/close-window`, `shortcut:desktop/open-folder`, `shortcut:desktop/find`, `shortcut:desktop/find-next`, `shortcut:desktop/find-previous`, `notification:desktop/app-menu-change-launch-at-login`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, window 1280 by 800, gate on Normal.
- State: Set up TWO-CHATS; the first of the two is open. "Launch at Login" is off.
- Anchors: at the top left of the screen the names File, Edit, View, History, Window, Help after the program's own menu.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the first menu after the Apple symbol | About, "Check for Updates…", "Settings…" ⌘, "Launch at Login" without a tick, Services, the three lines that hide, and Quit ⌘Q | 3 s |
| 2 | Choose the line "About AGI Desktop" | A small window with the name, the version and the copyright of AGI Workforce | 3 s |
| 3 | Press Command W | The small window closes, or the main one does. Write which | 3 s |
| 4 | Click the AGI icon in the Dock | The main window with the same chat | 3 s |
| 5 | Open a chat with an answer | The chat | 15 s |
| 6 | Type `kept words` | The words are in the box, not sent | 2 s |
| 7 | Press Command , (comma) | The Settings window over that chat. The page does not load again | 5 s |
| 8 | Click the x at the top right ("Close settings") | The same chat, with `kept words` still in the box | 5 s |
| 9 | Choose "Settings…" in the first menu | The Settings window again | 15 s |
| 10 | Press Escape | The same chat again | 5 s |
| 11 | Click "File" | "New Chat" ⌘N, "New Temporary Chat", "New Project", "Open Folder" ⌘O, "Close Window" or "Close" ⌘W, "Close All", "Quick Ask" ⌥⇧Space, "Screenshot to Chat" ⌘⇧2, "Stop Computer Use" esc, "Take Over Screen Control" and "Hand Back Screen Control", the last three greyed out | 3 s |
| 12 | Press Escape | The menu closes | 2 s |
| 13 | Press Command N | A new chat with an empty message box | 15 s |
| 14 | Choose "New Temporary Chat" in the menu "File" | A new chat with the word "Temporary" at the top | 10 s |
| 15 | Choose "New Project" in the menu "File" | A dialog that makes a project, with "Project name" | 10 s |
| 16 | Press Escape | The dialog closes and no project was made | 3 s |
| 17 | Press Command O | The Mac's folder window "Choose a project folder" with "Approve folder" | 5 s |
| 18 | Press Escape | It closes and nothing was added | 3 s |
| 19 | Press Command Shift N | A second window, a step down and to the right, on a new chat | 15 s |
| 20 | Press Command W | The second window is gone; the first stays | 5 s |
| 21 | Choose "Close All" in the menu "File" | No window. The Dock icon and the AGI symbol stay | 5 s |
| 22 | Click the AGI icon in the Dock | The first window with its page | 5 s |
| 23 | Click the chat "Test chat QA short" in the sidebar | Its two messages | 10 s |
| 24 | Press Command F | A box "Find in page" at the top right with the cursor in "Search this page" | 3 s |
| 25 | Type `short` | "1 of" and a number, and one place on the page is marked | 3 s |
| 26 | Press Command G | "2 of" the same number, and the mark moved | 3 s |
| 27 | Press Command Option G | "1 of" again | 3 s |
| 28 | Click the x of the box ("Close") | The box is gone and nothing is marked | 3 s |
| 29 | Right-click an empty place of the page | No menu opens there | 2 s |
| 30 | Double-click a word of the answer | The word is marked | 2 s |
| 31 | Right-click the marked word | A menu of the Mac: "Look Up" with the word, "Copy" and "Select All". No "Cut" and no "Paste" | 3 s |
| 32 | Choose "Copy" in that menu | The menu closes | 2 s |
| 33 | Type `recieve ` in the message box | The word is there, with a red line under it | 3 s |
| 34 | Right-click `recieve` | "receive" among the first lines, "Add to Dictionary", then "Paste" and "Select All" | 3 s |
| 35 | Choose "receive" in that menu | The box reads "receive" | 2 s |
| 36 | Clear the message box | The grey words are back | 2 s |
| 37 | Click "Edit" | Undo, Redo, Cut, Copy, Paste, Paste and Match Style, Delete, Select All, "Find" with an arrow, and "Focus Follow-up" | 3 s |
| 38 | Hover "Find" | "Find…" ⌘F, "Find Next" ⌘G, "Find Previous" ⌥⌘G and "Find in Files", greyed out outside the Code tab | 3 s |
| 39 | Press Escape | The inner list closes | 2 s |
| 40 | Choose "Focus Follow-up" in the menu "Edit" | The cursor blinks in the message box | 3 s |
| 41 | Type `one two` | The words are in the box | 2 s |
| 42 | Press Command Z | The last words are gone | 2 s |
| 43 | Press Command A | What is left is selected | 2 s |
| 44 | Press Command X | The box is empty | 2 s |
| 45 | Press Command V | The words are back | 2 s |
| 46 | Clear the message box | The grey words are back | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 47 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 48 | Loading | Press Command N | A new chat after at least 5 seconds; until then the old page or a turning ring, never a white window | 30 s |
| 49 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 50 | Repeated press | Press Command , (comma) three times quickly | One Settings window | 15 s |
| 51 | Repeated press | Press Command F three times quickly | One box "Find in page" | 5 s |
| 52 | Session ends while idle | Set up SESSION-REVOKED | The window shows the page or "Sign in to AGI" | 75 s |
| 53 | Session ends while idle | Press Command N | "Sign in to AGI" | 20 s |
| 54 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left or a new chat | 60 s |
| 55 | Session ends mid-action | Type `HALF` | The word is in the message box | 2 s |
| 56 | Session ends mid-action | Press Command N | A new chat. Write whether "HALF" is in its box: the program loads the page again and must not lose it | 15 s |
| 57 | Input limits | Press Command F | The box "Find in page" | 3 s |
| 58 | Input limits | Type `zzzz` | "No matches", and both arrows ("Previous match", "Next match") are greyed out | 3 s |
| 59 | Input limits | Clear the box | "Type to find text on this page" | 2 s |
| 60 | Empty | Close the window | No window | 3 s |
| 61 | Empty | Press Command N | The window is back on a new chat | 15 s |
| 62 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 63 | Error | Press Command , (comma) | The Settings window opens; parts that need the server say so | 20 s |
| 64 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 65 | Error | Press Escape | The Settings window closes and the same chat is there | 3 s |
| 66 | Error | Choose "Launch at Login" in the first menu when macOS does not take it | BLOCKED unless macOS refuses: the tick goes back, and a notification "Launch at Login not changed" says to turn on or add AGI Desktop in System Settings, General, Login Items | 5 s |
| 67 | Offline | Choose "Reload" in the menu "View" | The same chat | 15 s |
| 68 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 69 | Offline | Press Command , (comma) | The same chat stays, under the Settings window or with "This part didn't load. Check your connection and try again." at the edge. Wait the whole time: no new chat and no "Can't reach AGI" | 10 s |
| 70 | Offline | Press Command N | "Can't reach AGI" with "Try again" | 15 s |
| 71 | Offline | Set up GATE-NORMAL | The page comes back by itself | 70 s |
| 72 | Refresh | Choose "Reload" in the menu "View" | The same page and the same menus | 15 s |

### Pass

Each line and each key did what it names, and a key shown in the menu did the same as the line.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the menu and the line.

### Reset

1. Set up GATE-NORMAL. Delete the chats of TWO-CHATS and the words in the message box.

## Flow DESK-MENU-02: View and History

Covers: `app-menu:desktop/view-menu`, `app-menu:desktop/history-menu`, `shortcut:desktop/back`, `shortcut:desktop/forward`, `shortcut:desktop/actual-size`, `shortcut:desktop/zoom-in`, `shortcut:desktop/zoom-out`, `shortcut:desktop/previous-chat`, `shortcut:desktop/next-chat`, `shortcut:desktop/previous-tab`, `shortcut:desktop/next-tab`, `shortcut:desktop/new-tab`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, started again so that no tab is remembered, window 1280 by 800, gate on Normal.
- State: Set up TWO-CHATS; the first, "QA short", is open. The page has its normal size.
- Anchors: the menu "View"; the sidebar at the left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "View" | "Toggle Sidebar" ⌘B, "Search" ⇧⌘F, "Show Terminal" greyed out, "Show Side Chat" ⌘; and then the lines for tabs from "New Tab" to "Eighth Tab", "Show Changes" and "Show Files" greyed out, "Actual Size" ⌘0, "Zoom In" ⌘+, "Zoom Out" ⌘-, full screen, Reload and "Toggle Developer Tools" | 3 s |
| 2 | Press Escape | The menu closes | 2 s |
| 3 | Choose "Toggle Sidebar" in the menu "View" | The sidebar is folded | 3 s |
| 4 | Press Command B | The sidebar is back | 3 s |
| 5 | Choose "Search" in the menu "View" | The search window for chats | 5 s |
| 6 | Press Escape | It closes | 2 s |
| 7 | Choose "Show Side Chat" in the menu "View" | A small box "Side chat" at the bottom right, and the menu now reads "Hide Side Chat" | 3 s |
| 8 | Press Command ; | The box is gone | 3 s |
| 9 | Choose "Show Tabs" in the menu "View" | A row at the top with one entry for each chat opened since the start, each with the name of its chat and "Close" | 3 s |
| 10 | Press Control Tab ("Next Tab" in the menu) | The other chat opens | 10 s |
| 11 | Press Control Shift Tab ("Previous Tab" in the menu) | The first chat again | 10 s |
| 12 | Press Command T | A new chat | 10 s |
| 13 | Choose "First Tab" in the menu "View" | The chat of the first entry | 10 s |
| 14 | Choose "Second Tab" in the menu "View" | The chat of the second entry | 10 s |
| 15 | Choose "Third Tab" in the menu "View" | With two entries nothing changes. "Fourth Tab", "Fifth Tab", "Sixth Tab", "Seventh Tab" and "Eighth Tab" behave the same | 3 s |
| 16 | Choose "Close Tab" in the menu "View" | Its entry leaves the row; the chat itself is still in the sidebar | 5 s |
| 17 | Choose "Reopen Closed Tab" in the menu "View" | The entry is back and its chat opens | 10 s |
| 18 | Choose "Close Other Tabs" in the menu "View" | One entry is left | 5 s |
| 19 | Choose "Close Tabs to the Right" in the menu "View" | Nothing changes: none is at the right | 3 s |
| 20 | Choose "Copy URL" in the menu "View" | Nothing moves; the address of the chat is on the clipboard | 3 s |
| 21 | Click the message box | The cursor blinks in it | 2 s |
| 22 | Press Command V | An address that starts `http://localhost:3000/chat/` | 3 s |
| 23 | Clear the message box | The grey words are back | 2 s |
| 24 | Look at "Show Changes" in the menu "View" | Greyed out: outside a coding session there are no changes to show | 3 s |
| 25 | Press Escape | The menu closes | 2 s |
| 26 | Hover "Find" in the menu "Edit" | "Find in Files" is greyed out, as "Show Files" is: both need a folder in the Code tab | 3 s |
| 27 | Choose "Show Tabs" in the menu "View" | The row of entries is gone | 3 s |
| 28 | Press Command + | Everything on the page is larger | 3 s |
| 29 | Press Command - | The size before | 3 s |
| 30 | Press Command - again | Everything is smaller | 3 s |
| 31 | Press Command 0 | The normal size | 3 s |
| 32 | Click "History" | "Back" ⌘[, "Forward" ⌘], "Previous Chat" ⇧⌘[ and "Next Chat" ⇧⌘] | 3 s |
| 33 | Press Escape | The menu closes | 2 s |
| 34 | Press Command [ | The page before this one | 10 s |
| 35 | Press Command ] | The page you came from | 10 s |
| 36 | Press Command Shift [ | The next older chat of the sidebar | 10 s |
| 37 | Press Command Shift ] | The newer chat again | 10 s |
| 38 | Look on the Code page of a local session | There "Show Terminal" is dark, opens the terminal and then reads "Hide Terminal"; "Show Files" opens the files and then reads "Hide Files", "Show Changes" opens the changes of the session and then reads "Hide Changes". Steps are in `code/local-code-in-desktop-panes.md` | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 39 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 40 | Loading | Press Command [ | The page before, or a turning ring until it is there | 30 s |
| 41 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 42 | Repeated press | Press Command + twelve times quickly | The page grows until it does not grow any more. The program does not break | 5 s |
| 43 | Repeated press | Press Command 0 | The normal size | 3 s |
| 44 | Session ends while idle | Set up SESSION-REVOKED | The window shows the page or "Sign in to AGI" | 75 s |
| 45 | Session ends while idle | Press Command T | "Sign in to AGI", or a new chat that shows it at the next press. Write which | 20 s |
| 46 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 47 | Session ends mid-action | Type `HALF` in the message box | The word is there | 2 s |
| 48 | Session ends mid-action | Press Command + | The word is still there, larger | 3 s |
| 49 | Input limits | Press Command - twelve times quickly | The page shrinks until it does not shrink any more, and can still be used | 5 s |
| 50 | Input limits | Press Command 0 | The normal size | 3 s |
| 51 | Empty | Choose "Reopen Closed Tab" in the menu "View" when nothing was closed | Nothing happens and nothing breaks | 3 s |
| 52 | Empty | Look at the menu "View" on a new chat | "Copy URL" and "Show Side Chat" are greyed out: there is no chat yet | 3 s |
| 53 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 54 | Error | Press Command Shift [ | The older chat, or red words that it could not be loaded with a way to try again | 20 s |
| 55 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 56 | Offline | Set up DESK-OFFLINE | The list in the tools reads "Offline" | 3 s |
| 57 | Offline | Press Command + | Larger, also without a connection | 3 s |
| 58 | Offline | Set up DESK-ONLINE | The list reads "No throttling" | 3 s |
| 59 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 60 | Refresh | Set up DESK-START | The larger size is kept; the row of tabs is not | 30 s |
| 61 | Refresh | Press Command 0 | The normal size | 3 s |

### Pass

Each line and key changed what it names, zoom outlived a restart, and closing a tab never deleted a chat.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the menu line.

### Reset

1. Set up GATE-NORMAL and DESK-ONLINE, press Command 0, unfold the sidebar, delete the chats.

## Flow DESK-MENU-03: Window, Help and the Dock

Covers: `app-menu:desktop/window-menu`, `app-menu:desktop/help-menu`, `app-menu:desktop/dock-menu-template`, `notification:desktop/main-copy-diagnostics`, `native-dialog:desktop/main-clear-cache-and-restart`, `native-dialog:desktop/main-show-open-source-notices`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, one window 1280 by 800 on a chat with a message, gate on Normal.
- State: the default browser is open. Notifications for the program are allowed.
- Anchors: the menus "Window" and "Help"; the AGI icon in the Dock.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Window" | "New Window" ⇧⌘N, "Open in New Window", "Move Conversation to New Window", "Always on Top", Minimize ⌘M, "Minimize All", Zoom, "Zoom All", "Fill", "Center", "Move & Resize" (it may read "Move Resize": known), "Full Screen Tile", "Arrange in Front", "Remove Window from Set" greyed out, and at the end the title of each open window with a tick at the front one | 3 s |
| 2 | Press Escape | The menu closes | 2 s |
| 3 | Choose "Always on Top" in the menu "Window" | The line gets a tick | 3 s |
| 4 | Click a Finder window | AGI Desktop stays above it | 3 s |
| 5 | Click the window of AGI Desktop | It is in front | 2 s |
| 6 | Choose "Always on Top" in the menu "Window" | The tick is gone | 3 s |
| 7 | Choose "Fill" in the menu "Window" | The window fills the screen below the menu bar | 3 s |
| 8 | Choose "Center" in the menu "Window" | The same size, in the middle | 3 s |
| 9 | Choose "Left" under "Move & Resize" | The window takes the left half. "Halves" and "Quarters" and "Arrange" are only headings there | 3 s |
| 10 | Choose "Right" under "Move & Resize" | The right half | 3 s |
| 11 | Choose "Top" under "Move & Resize" | The top half; "Bottom" takes the lower one | 3 s |
| 12 | Choose "Top Left" under "Move & Resize" | The top left quarter; "Top Right", "Bottom Left" and "Bottom Right" take theirs | 3 s |
| 13 | Choose "Return to Previous Size" under "Move & Resize" | The size and place before the first of these | 3 s |
| 14 | Choose "Left of Screen" under "Full Screen Tile" | The left half; "Right of Screen" takes the right one | 3 s |
| 15 | Press Command Shift N | A second window on a new chat | 15 s |
| 16 | Choose "Left & Right" under "Move & Resize" | The front window at the left, the other at the right | 3 s |
| 17 | Choose "Top & Bottom" under "Move & Resize" | One above the other. The other pairs are "Right & Left", "Bottom & Top", "Left & Quarters", "Right & Quarters", "Top & Quarters", "Bottom & Quarters" and, under "Arrange", "Quarters"; with two windows two places are filled | 3 s |
| 18 | Choose "Remove Window from Set" in the menu "Window" | The line is greyed out afterwards; the windows do not move | 3 s |
| 19 | Choose "Arrange in Front" in the menu "Window" | Both windows in front, a step apart | 3 s |
| 20 | Choose "Minimize All" in the menu "Window" | Both go into the Dock | 3 s |
| 21 | Click the AGI icon in the Dock | The main window is back | 3 s |
| 22 | Choose the title of the other window at the end of the menu "Window" | That window comes to the front | 3 s |
| 23 | Choose "Zoom All" in the menu "Window" | Both windows are as large as the screen; the same line again makes them small | 3 s |
| 24 | Press Command W | One window is left | 3 s |
| 25 | Click "Help" | A search box of macOS, "AGI Desktop Help", "What's New", "AGI Desktop Support", "Keyboard Shortcuts" ⌘/, "Send Feedback", "Start Performance Trace", "Troubleshooting" and "Open-Source Licenses" | 3 s |
| 26 | Choose "AGI Desktop Help" in the menu "Help" | The browser opens the help page of `localhost:3000`; the program stays where it was | 15 s |
| 27 | Choose "What's New" in the menu "Help" | The browser opens the page with the changes | 15 s |
| 28 | Choose "AGI Desktop Support" in the menu "Help" | The browser opens the support page. Send nothing | 15 s |
| 29 | Switch to AGI Desktop | The chat page | 3 s |
| 30 | Press Command / | "Keyboard shortcuts" with the keys of the program, such as "Quick Ask" and "New window". A key that another app holds is not in the list | 5 s |
| 31 | Press Escape | It closes | 2 s |
| 32 | Choose "Send Feedback" in the menu "Help" | The feedback window. Send nothing | 5 s |
| 33 | Press Escape | It closes | 2 s |
| 34 | Choose "Start Performance Trace" in the menu "Help" | Nothing is shown. Write it if anything does | 5 s |
| 35 | Choose "Open Logs" under "Troubleshooting" | Finder opens the folder with the program's logs | 5 s |
| 36 | Choose "Copy Diagnostics" under "Troubleshooting" | A notification "Diagnostics copied" with "A summary of this session is on your clipboard. Paste it into your support message." | 5 s |
| 37 | Press Command V in the message box | Lines of counts and the version. No name, address, folder, file or chat is in them | 5 s |
| 38 | Clear the message box | The grey words are back | 2 s |
| 39 | Choose "Open-Source Licenses" in the menu "Help" | A long text file opens in a text program. If it cannot: "The licenses file could not be opened" with "OK" | 10 s |
| 40 | Right-click the AGI icon in the Dock | "New Chat", "New Window" and "Quick Ask" above the lines of macOS | 3 s |
| 41 | Click "New Window" in that list | A second window | 15 s |
| 42 | Press Command W | One window is left | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 43 | Loading | Choose "Clear Cache and Restart…" under "Troubleshooting" | "AGI Desktop deletes the files it downloaded, then restarts." with "You stay signed in, and your chats, settings and folder permissions are kept.", "Cancel" and "Clear and Restart" | 5 s |
| 44 | Loading | Click "Cancel" | Nothing changes | 3 s |
| 45 | Loading | Choose "Clear Cache and Restart…" under "Troubleshooting" | The same question | 5 s |
| 46 | Loading | Click "Clear and Restart" | The program closes and opens again, signed in, with the same chat; the first load may show "Opening AGI Desktop". In a run from Terminal it may only close: write which. When it cannot clear: "AGI Desktop could not clear its cache, so it did not restart." with "OK" | 60 s |
| 47 | Repeated press | Press Command Shift N three times quickly | Three more windows, each a step apart, none exactly over another | 30 s |
| 48 | Repeated press | Choose "Close All" in the menu "File" | No window | 5 s |
| 49 | Repeated press | Click the AGI icon in the Dock | The main window | 5 s |
| 50 | Session ends while idle | Set up SESSION-REVOKED | The window shows the page or "Sign in to AGI" | 75 s |
| 51 | Session ends while idle | Press Command Shift N | A second window with "Sign in to AGI" | 20 s |
| 52 | Session ends mid-action | Set up DESK-SIGN-IN | The main window is signed in. Write whether the second is closed or signed in too | 60 s |
| 53 | Input limits | Look | These menus have no field to type in | 2 s |
| 54 | Empty | Close the window | No window. "Always on Top" is greyed out in the menu "Window" | 5 s |
| 55 | Empty | Choose "New Window" in the menu "Window" | A window on a new chat | 15 s |
| 56 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 57 | Error | Choose "Copy Diagnostics" under "Troubleshooting" | The notification as before: it needs no server | 5 s |
| 58 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 59 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 60 | Offline | Choose "AGI Desktop Help" in the menu "Help" | The browser shows its own error page; the program is unchanged | 15 s |
| 61 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 62 | Refresh | Choose "Reload" in the menu "View" | The window keeps its place, its size and "Always on Top" | 15 s |

### Pass

Every window line moved windows and lost none, help opened in the browser, and what leaves with the diagnostics names nobody.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the menu line and how many windows were open.

### Reset

1. Close the extra windows, turn "Always on Top" off, set up GATE-NORMAL, close the help tabs in the browser.

## Flow DESK-TRAY-01: The AGI symbol and the keys that work everywhere

Covers: `tray:desktop/under-heading`, `tray:desktop/shortcut-choice-items`, `tray:desktop/shortcut-submenu`, `tray:desktop/session-items`, `tray:desktop/activity-items`, `tray:desktop/build-menu`, `notification:desktop/shortcuts-warn-once`, `notification:desktop/shortcuts-notify`, `notification:desktop/tray-apply-shortcut`, `notification:desktop/main-stop-agents-from-shortcut`, `shortcut:desktop/global-quick-ask`, `shortcut:desktop/global-new-chat`, `shortcut:desktop/global-screenshot`, `shortcut:desktop/global-window-shot`, `shortcut:desktop/global-voice`, `shortcut:desktop/global-voice-new-chat`, `shortcut:desktop/global-stop`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, a chat open, gate on Normal. Finder shows a window with nothing private.
- State: screen recording is allowed for the program; without it steps 9 to 26 are BLOCKED ("needs screen recording"). A picture was copied in Preview with Command C. All shortcuts are on their first choice. Nothing else on this Mac uses these keys.
- Anchors: the AGI symbol at the top right of the screen.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the AGI symbol at the top right of the screen | "Open AGI Desktop", "New Chat", "Stop All Agents…" greyed out, "Quick Ask" ⌥⇧Space, "Screenshot to Chat" ⌘⇧2, "Window to Chat" ⌘⇧1, "Dictation" ⌥⇧V, "Dictate New Chat" without keys, "Paste Last Quick Write" only while Quick Write is on (its steps are in `desktop/quick-write-list-and-paste-last.md`), "Shortcuts", "Check for Updates…" and "Quit AGI Desktop" | 3 s |
| 2 | Press Escape | The list closes | 2 s |
| 3 | Close the window | No window | 3 s |
| 4 | Choose "Open AGI Desktop" in the AGI symbol | The window with its chat | 5 s |
| 5 | Click a Finder window | Finder is in front | 2 s |
| 6 | Press Option Shift Space | A small panel with a message box in the upper middle, above Finder | 5 s |
| 7 | Press Option Shift Space | The panel is gone and Finder is in front | 3 s |
| 8 | Press Option Shift N | The window of AGI Desktop on a new chat, with the cursor in the message box | 15 s |
| 9 | Click a Finder window | Finder is in front | 2 s |
| 10 | Press Command Shift 1 | AGI Desktop comes to the front and a picture of only the Finder window is in the message box | 10 s |
| 11 | Click the x on that picture ("Remove" and its name) | The picture is gone | 3 s |
| 12 | Press Command Shift 2 | The window hides and the pointer turns into the cross of macOS | 5 s |
| 13 | Drag over a part of the Finder window | Only that part is in the message box, and AGI Desktop is in front | 10 s |
| 14 | Click the x on that picture | The picture is gone | 3 s |
| 15 | Press Command Shift 2 | The window hides and the cross shows | 5 s |
| 16 | Press Return | A picture of the whole screen without AGI Desktop is in the message box | 10 s |
| 17 | Click the x on that picture | The picture is gone | 3 s |
| 18 | Press Option Shift Space with Finder in front | The small panel | 5 s |
| 19 | Press Command Shift 2 | The panel hides and the cross shows | 5 s |
| 20 | Press Space | The pointer turns into a camera | 3 s |
| 21 | Click the Finder window | The panel is back with a picture of only the Finder window. The window of AGI Desktop has none | 10 s |
| 22 | Press Command Shift 2 | The panel hides and the cross shows | 5 s |
| 23 | Press Escape | The panel is back and no second picture was added | 5 s |
| 24 | Click the x on the picture in the panel | The picture is gone | 3 s |
| 25 | Press Escape | The panel is gone | 3 s |
| 26 | Press Command V in the message box | The picture you had copied, not the picture of the screen | 5 s |
| 27 | Press Option Shift V | Dictation starts in the message box, or macOS asks for the microphone | 5 s |
| 28 | Press Option Shift V | Dictation ends | 10 s |
| 29 | Choose ⌥⇧D under "Dictate New Chat" in "Shortcuts" of the AGI symbol | The list closes and "Dictate New Chat" shows ⌥⇧D | 3 s |
| 30 | Click a Finder window | Finder is in front | 2 s |
| 31 | Press Option Shift D | The window of AGI Desktop on a new chat, and dictation starts there | 15 s |
| 32 | Press Option Shift D | Dictation ends in the same chat | 10 s |
| 33 | Press Command , (comma) | The Settings window over that chat | 10 s |
| 34 | Press Option Shift D | Settings is gone and dictation starts in a new chat | 15 s |
| 35 | Press Option Shift D | Dictation ends in the same chat | 10 s |
| 36 | Choose "No Shortcut" under "Dictate New Chat" in "Shortcuts" | "Dictate New Chat" has no keys again | 3 s |
| 37 | Press Command , (comma) | The Settings window. The message box under it takes no words | 10 s |
| 38 | Press Option Shift V | The small Quick Ask panel, and dictation starts there | 10 s |
| 39 | Press Option Shift V | Dictation ends in the panel | 10 s |
| 40 | Press Escape | The panel is gone | 3 s |
| 41 | Press Command Option . | A notification "Nothing to stop" with "No agent, chat or task was running in this app." | 5 s |
| 42 | Hover "Shortcuts" in the AGI symbol | Eight headings, "Quick Ask", "New Chat Window", "Screenshot to Chat", "Window to Chat", "Dictation", "Dictate New Chat", "Paste Last Quick Write", "Stop Agents", with three choices each, "No Shortcut" under all but the last, and a mark at the chosen one | 3 s |
| 43 | Choose ⌥⌘A under "Quick Ask" in "Shortcuts" | The list closes and "Quick Ask" shows ⌥⌘A | 3 s |
| 44 | Press Command Option A | The small panel | 5 s |
| 45 | Press Option Shift Space | Nothing: the old keys are free again. The panel stays or closes only by losing the keyboard | 3 s |
| 46 | Choose ⌥⇧Space under "Quick Ask" in "Shortcuts" | The first choice is back | 3 s |
| 47 | Set up OPEN-CODE and start `QA long` in a local session of `agi-qa-code` | Lines appear | 60 s |
| 48 | Click the AGI symbol at the top right of the screen | A heading "Running" with "Coding in agi-qa-code", and "Stop All Agents…" is dark | 3 s |
| 49 | Click "Coding in agi-qa-code" in that list | The session is in front | 5 s |
| 50 | Choose "Stop All Agents…" in the AGI symbol | "This stops every agent working on this computer." with "Cancel" and "Stop All" | 5 s |
| 51 | Click "Cancel" | The lines go on | 3 s |
| 52 | Press Command Option . | The lines stop at once without a question, and a notification "Agents stopped" with "Stopped 1 running turn." | 10 s |
| 53 | Type `QA long` in a chat of the main window | The words are in the box | 2 s |
| 54 | Press Return | The answer is written line by line | 20 s |
| 55 | Choose "New Window" in the menu "File" | A second window opens | 15 s |
| 56 | Type `QA long` in a chat of the second window | The words are in the box | 2 s |
| 57 | Press Return | The answer is written line by line | 20 s |
| 58 | Click the AGI symbol at the top right of the screen | Under "Running" the line "2 chats and tasks still working", and "Stop All Agents…" is dark | 3 s |
| 59 | Press Command Option . with Finder in front | Both answers stop where they are, and a notification "Stopped" with "Stopped 2 chats and tasks." No window comes to the front | 10 s |
| 60 | Press Command Option . again | A notification "Nothing to stop" with "No agent, chat or task was running in this app." | 10 s |
| 61 | Type `QA tool shell {"command":"npm test"}` in the session | The words are in the box | 2 s |
| 62 | Press Return | The session asks for approval, or says that the tool was not offered. Write which | 40 s |
| 63 | Look at the AGI symbol's list while a session asks | A heading "Waiting for Approval" with what it asks and the folder in brackets, and a number on the Dock icon | 5 s |
| 64 | Look at the list after computer use was allowed or taken over | "Hand Back Screen Control" and "Stop Computer Use and Revoke Access…". Steps are in `desktop/permissions-computer-use-and-dialogs.md` | 3 s |
| 65 | Press Command Option . while the screen is taken over | The notification "Screen control is yours", with "Agents cannot control the screen until you choose Hand Back Screen Control." BLOCKED unless a screen task is open | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 66 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 67 | Loading | Choose "New Chat" in the AGI symbol | The window at once, the new chat after at least 5 seconds | 30 s |
| 68 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 69 | Repeated press | Press Command Shift 2 five times quickly | One cross, never five | 5 s |
| 70 | Repeated press | Press Escape | The cross is gone, the window comes back and no picture was added | 5 s |
| 71 | Repeated press | Press Option Shift Space four times quickly | The panel is closed at the end, or open once | 5 s |
| 72 | Session ends while idle | Set up SESSION-REVOKED | The window shows the page or "Sign in to AGI" | 75 s |
| 73 | Session ends while idle | Press Option Shift Space | The panel, or the main window with "Sign in to AGI". Never an empty panel | 15 s |
| 74 | Session ends mid-action | Press Command Shift 2 on "Sign in to AGI" | The cross of macOS | 5 s |
| 75 | Session ends mid-action | Press Return | A notification "Screenshot copied to clipboard" with words that the image was not attached | 10 s |
| 76 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 77 | Input limits | Look at "Stop Agents" under "Shortcuts" | It has three choices and none that turns it off | 3 s |
| 78 | Empty | Look | With nothing running the list has no headings "Running" or "Waiting for Approval" | 3 s |
| 79 | Error | Run the start line with `$HOME/agi-qa-desktop-2` in place of `$HOME/agi-qa-desktop` | A second program and a second AGI symbol. When macOS refuses it the keys: a notification "Shortcut unavailable" with the keys, "is already in use by another app." and "Use the AGI Desktop menu bar instead.". Write which | 40 s |
| 80 | Error | Choose another keys line under "Stop Agents" in "Shortcuts" of the second copy, one the first copy uses | The mark moves, or a notification "Shortcut not changed" that says "The shortcut it had is kept." | 5 s |
| 81 | Error | Quit the second copy | One AGI symbol is left | 10 s |
| 82 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 83 | Offline | Choose "Check for Updates…" in the AGI symbol | "AGI Desktop update information is currently unavailable." with "OK" | 20 s |
| 84 | Offline | Click "OK" | It is gone | 2 s |
| 85 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 86 | Refresh | Choose "Quit AGI Desktop" in the AGI symbol | The program and the symbol are gone | 10 s |
| 87 | Refresh | Set up DESK-START | The symbol is back with the shortcuts as you left them | 30 s |
| 88 | Refresh | Look on Windows | BLOCKED, needs a Windows PC: the symbol is in the tray at the bottom right, one click opens the window, the menus have "Settings" without dots, "Launch at Login" in "File", and the keys use Ctrl and Alt | 5 s |
| 89 | Refresh | Look on Linux | BLOCKED, needs a Linux PC: the symbol is where the desktop shows tray icons; without a tray the program ends with its last window | 5 s |

### Pass

Each key worked from another app, a picture went only into the message box and never onto the clipboard, and work could be stopped from outside the window.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the app that was in front.

### Reset

1. Put "Quick Ask" back on ⌥⇧Space, remove pictures from the message box, run `mv ~/agi-qa-desktop-2 ~/.Trash/`, set up GATE-NORMAL.
