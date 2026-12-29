# AGI Desktop: windows, tabs, Quick Ask, AGI Code and quitting

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

How the windows of the program behave: two at once, the row of tabs, find, the side chat, the small Quick Ask panel, panels in windows of their own, the Code tab with AGI Code in it, and what is asked before work is stopped. The screens inside AGI Code are in `docs/qa/agi-code`; the coding sessions of the program itself are in `code/local-code-in-desktop-sessions.md`.

## Covers

- `panel:web/desktop-history-controls`
- `panel:web/desktop-chat-tabs`
- `panel:web/page-find-bar`
- `panel:web/side-chat`
- `web:/quick-ask`
- `web:/quick-ask/[sessionId]`
- `window:desktop/quick-ask-create-panel`
- `panel:web/panel-window`
- `window:desktop/browser-pane-open-browser-pane`
- `native-dialog:desktop/browser-pane-ask-to-allow`
- `notification:desktop/pane-downloads-notify`
- `window:desktop/preview-window-create-preview`
- `panel:web/background-activity-section`
- `panel:web/continue-on-desktop`
- `panel:web/browser-handoff-notice`
- `menu:web/browser-panel`
- `window:desktop/code-view-create-pane`
- `panel:web/agi-code-surface`
- `native-dialog:desktop/main-confirm-agi-code`
- `native-dialog:desktop/main-confirm-turn-off-agi-code`
- `native-dialog:desktop/quit-guard-quit-prompt`
- `native-dialog:desktop/quit-guard-stop-agents-prompt`
- `notification:desktop/main-confirm-stop-all`
- `native-dialog:desktop/quit-guard-withdraw-folder-prompt`

## Set up for this file

DESK-START, the start line, DESK-SIGN-IN, DESK-LINK, DESK-OFFLINE and the movement MENU are in `desktop/first-start-sign-in-and-updates.md`; TWO-CHATS and SYMBOL in `desktop/menus-tray-and-shortcuts.md`.

- **CODE-STAND-IN word.** AGI Code is a program of its own that AGI Desktop starts. No released installer carries it yet, so a run from the repository names it. Quit AGI Desktop. In Terminal 8, in `apps/desktop`, Run `export AGI_CODE_HOME="$HOME/agi-qa-code-home" AGI_DESKTOP_CODE_SERVER="$PWD/electron/agiCode/__tests__/fixtures/fake-agi-code-server.mjs"`, then `export FAKE_AGI_CODE_MODE=idle` with your word in place of `idle`, then do DESK-START. This stand-in draws one page, "Rotate the billing keys", covered by a button "Approve", with "Home", "Settings of the app", a line that says what the app told it and a line "Last key". What a step says about the list of AGI Code needs CODE-REAL. The words: `idle` has no work, `working` says that one turn is running, `exits` ends at once, `silent` never answers, `crashes` ends just after it started.
- **CODE-REAL.** For a run with the true AGI Code, build it as `docs/MAC_STUDIO_SETUP.md` says ("AGI Code, inside AGI Desktop") and give the program that build names to `AGI_DESKTOP_CODE_SERVER` instead. Run flow DESK-CODE-01 once with it before a release; with it the page is AGI Code itself.
- **CODE-ON.** Press Command comma, "General" under "Desktop app", turn the switch "AGI Code" on and answer "Turn On AGI Code". Close Settings.

## Flow DESK-WIN-01: Two windows, tabs, find and the side chat

Covers: `panel:web/desktop-history-controls`, `panel:web/desktop-chat-tabs`, `panel:web/page-find-bar`, `panel:web/side-chat`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, just started, one window 1280 by 800, gate on Normal.
- State: Set up TWO-CHATS. The row of tabs is off.
- Anchors: at the top left, right of the three round buttons, three small buttons: an arrow left, an arrow right and a pencil; the sidebar under them.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Hover the pencil at the top left | "New chat ⌘N" | 2 s |
| 2 | Click the pencil ("New chat") | A new chat | 10 s |
| 3 | Click the chat "Test chat QA short" in the sidebar | Its messages | 10 s |
| 4 | Click the arrow left ("Back") | The new chat again, and the arrow right is dark | 10 s |
| 5 | Click the arrow right ("Forward") | The chat "QA short" | 10 s |
| 6 | Choose "Show Tabs" in the menu "View" | A row at the top, "Open tabs", with one entry for each chat opened, each with its own "Close" | 3 s |
| 7 | Look at the entries | Each shows the name its chat has in the sidebar | 3 s |
| 8 | Click the other entry | That chat opens | 10 s |
| 9 | Click "Close" beside one entry (read aloud "Close" and its name) | The entry goes; its chat stays in the sidebar | 3 s |
| 10 | Press Command F | "Find in page" with the cursor in "Search this page" and "Type to find text on this page" | 3 s |
| 11 | Type `test` | "1 of" and a number; one place is marked | 3 s |
| 12 | Press Return | The next place, "2 of" | 2 s |
| 13 | Press Shift Return | The place before | 2 s |
| 14 | Click the arrow down ("Next match") | The next place | 2 s |
| 15 | Click the arrow up ("Previous match") | The place before | 2 s |
| 16 | Press Escape | The box and the mark are gone | 2 s |
| 17 | Press Command ; (semicolon) | The side panel opens at the right with a tab "Side chat" | 3 s |
| 18 | Look at the tab | "A chat of its own beside this one. Neither chat sees the other.", a field with "Ask on the side" and "Send" greyed out | 3 s |
| 19 | Type `QA echo from the side` in "Message" | The words are there and "Send" is dark | 3 s |
| 20 | Press Return | The answer "from the side" in the tab, with "Open as full chat" and "New side chat" above it. In "Full view" its own box is the only one. The chat beside it is unchanged, and the sidebar lists the side chat by its first words | 20 s |
| 21 | Click the x of the tab ("Close Side chat") | The panel is gone; the chat stays in the sidebar, and the overview of this chat lists it under "Side chats" | 2 s |
| 22 | Choose "Open in New Window" in the menu "Window" | A second window with the same chat, or the first comes back to the front because one chat lives in one window. Write which | 15 s |
| 23 | Press Command Shift N | A window on a new chat | 15 s |
| 24 | Click the chat "Test chat QA short" in that window's sidebar | The first window comes to the front with that chat; the second goes back to where it was | 15 s |
| 25 | Choose "Move Conversation to New Window" in the menu "Window" | The chat opens in a new window and the window it was in shows a new chat | 15 s |
| 26 | Type `QA echo from two` | The words are in the front window's message box | 2 s |
| 27 | Press Return | The answer "from two" | 20 s |
| 28 | Look at the sidebar of the other window | The chat is listed once, with the same name | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 30 | Loading | Press Command Shift N | A window with "Opening AGI Desktop" or the page, never a white one | 40 s |
| 31 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 32 | Repeated press | Rapid-click the pencil ("New chat") | One new chat; nothing was made in the sidebar | 10 s |
| 33 | Repeated press | Press Command ; (semicolon) five times quickly | One tab "Side chat", open | 5 s |
| 34 | Session ends while idle | Set up SESSION-REVOKED with two windows open | Both show their page or "Sign in to AGI" | 75 s |
| 35 | Session ends while idle | Reload | "Sign in to AGI". Write what the other window shows: it must not go on showing your chats after its next press | 20 s |
| 36 | Session ends mid-action | Set up DESK-SIGN-IN | Signed in again; the extra window is closed or signed in too | 60 s |
| 37 | Session ends mid-action | Type `HALF` in the message box of one window | The word is there | 2 s |
| 38 | Session ends mid-action | Click the account button at the bottom of the sidebar | A menu with "Log out" | 3 s |
| 39 | Session ends mid-action | Click "Log out" | "Sign in to AGI" in the one window that is left; no window keeps your chats | 20 s |
| 40 | Session ends mid-action | Set up DESK-SIGN-IN | The chat page | 60 s |
| 41 | Input limits | Press Command F | The box "Find in page" | 3 s |
| 42 | Input limits | Paste `<b>😀 سلام` into "Search this page" | "No matches", and nothing is drawn bold | 3 s |
| 43 | Input limits | Press Escape | The box is gone | 2 s |
| 44 | Empty | Press Command ; (semicolon) on a new chat | The tab says that a side chat sits beside a chat you already started, with "Write a message"; that closes the panel and puts the cursor in the message box | 3 s |
| 45 | Empty | Look at the arrows at the top left right after a start | Both arrows are greyed out until you went somewhere | 3 s |
| 46 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 47 | Error | Click another chat in the sidebar | Its messages, or red words with a way to try again; the other window is unchanged | 20 s |
| 48 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 49 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 50 | Offline | Press Command Shift N | The new window says "Can't reach AGI" with "Try again"; the first keeps its page | 20 s |
| 51 | Offline | Set up GATE-NORMAL | The new window comes back by itself | 70 s |
| 52 | Refresh | Reload | The same chat. The row of tabs is off and the side panel is closed | 15 s |

### Pass

One chat was never open twice, both windows showed the same account at every moment, and closing a tab or a box deleted nothing but the words said to be thrown away.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add which window you looked at.

### Reset

1. Set up GATE-NORMAL, close the extra windows and delete the chats.

## Flow DESK-QUICK-01: Ask from anywhere with Quick Ask

Covers: `web:/quick-ask`, `web:/quick-ask/[sessionId]`, `window:desktop/quick-ask-create-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: Finder in front; AGI Desktop runs behind it, signed in as `lane-desktop`, gate on Normal.
- State: the keys of "Quick Ask" are ⌥⇧Space.
- Anchors: after the first step a small panel without a title bar in the upper middle of the screen.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Option Shift Space | The panel above Finder with a message box and the cursor in it, no sidebar | 5 s |
| 2 | Type `QA short` | The words are in the box | 2 s |
| 3 | Press Return | "Short answer from the test model." in the panel, and at its top "Open full chat" and a pencil ("New chat") | 20 s |
| 4 | Press Escape | The panel is gone and Finder is in front | 2 s |
| 5 | Press Option Shift Space | The panel with the same question and answer | 5 s |
| 6 | Click the pencil ("New chat") | An empty panel | 10 s |
| 7 | Click a Finder window | The panel is gone by itself | 2 s |
| 8 | Press Option Shift Space | The panel | 5 s |
| 9 | Type `QA echo big` | The words are in the box | 2 s |
| 10 | Press Return | The answer "big" | 20 s |
| 11 | Click "Open full chat" | The panel closes and the main window shows that chat with the sidebar | 15 s |
| 12 | Press Option Shift Space | An empty panel again, not the chat that moved | 10 s |
| 13 | Click the plus ("Add attachments and tools") in the panel | The menu fits inside the panel or can be scrolled | 3 s |
| 14 | Press Escape | The menu closes, or the whole panel. Write which | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Press Option Shift Space | The panel at once: it was made ready before | 3 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Type `QA echo once` in the panel | The words are in the box | 2 s |
| 19 | Repeated press | Rapid-click the arrow ("Send message") | "once" is answered once and Terminal 1 prints one line | 15 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The main window shows its page or "Sign in to AGI" | 75 s |
| 21 | Session ends while idle | Press Option Shift Space | The panel | 5 s |
| 22 | Session ends while idle | Type `QA short` | The words are in the box | 2 s |
| 23 | Session ends while idle | Press Return | The panel closes and the main window shows "Sign in to AGI", or the panel says that the session ended. Never an answer | 20 s |
| 24 | Session ends mid-action | Set up DESK-SIGN-IN | The chat page in the main window | 60 s |
| 25 | Session ends mid-action | Press Option Shift Space | The panel, signed in. "QA short" was not sent | 10 s |
| 26 | Input limits | Paste 5,000 letters into the panel's box | They fit, or become a card. The panel stays its size and scrolls | 5 s |
| 27 | Input limits | Clear the box | The grey words are back | 2 s |
| 28 | Empty | Click the arrow place with an empty box | Nothing is sent | 2 s |
| 29 | Error | Type `QA error` in the panel | The words are in the box | 2 s |
| 30 | Error | Press Return | Words that the model cannot be reached, with "Retry", inside the panel | 45 s |
| 31 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 32 | Offline | Type `QA short` in the panel | The words are in the box | 2 s |
| 33 | Offline | Press Return | Words about the connection; the question is not lost | 30 s |
| 34 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Refresh | Quit AGI Desktop | The panel and the window are gone | 10 s |
| 36 | Refresh | Set up DESK-START | The panel opens empty; the chats asked in it are in the sidebar of the main window | 40 s |

### Pass

The panel came from any app, went away without a trace, and every chat asked in it was in the sidebar.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the app that was in front and the screen the panel came up on.

### Reset

1. Set up GATE-NORMAL and delete the chats made in the panel.

## Flow DESK-PANEL-01: Panels, pages and steps in windows of their own

Covers: `panel:web/panel-window`, `window:desktop/browser-pane-open-browser-pane`, `native-dialog:desktop/browser-pane-ask-to-allow`, `notification:desktop/pane-downloads-notify`, `menu:web/browser-panel`, `window:desktop/preview-window-create-preview`, `panel:web/background-activity-section`, `panel:web/continue-on-desktop`, `panel:web/browser-handoff-notice`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, a chat with one answer open, window 1280 by 800, gate on Normal.
- State: Set up QA-FOLDER; the folder `agi-qa-code` is added on the Code page and may run commands. In Settings, "Desktop app", "Browser" the site `example.com` is not listed.
- Anchors: "Overview" at the top right of the chat.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Overview" at the top right | A column or a card with "About this chat", "Created" and "Messages" | 5 s |
| 2 | Click "Open in a window of its own" under "About this chat" | The overview is a small window of its own and is gone from the page | 5 s |
| 3 | Drag the small window to the side | It moves alone | 3 s |
| 4 | Click "Move back to the main window" in it | The small window is gone and the overview is in the page again | 5 s |
| 5 | Press Command Shift B | The side panel opens with a tab "Browser": "Back", "Forward", "Reload", the field "Web address" with "Enter an address", and three dots | 5 s |
| 6 | Click the three dots ("More for this page") | "Open in your own browser", greyed, and "Allowed sites" | 3 s |
| 7 | Press Escape | The list is gone | 2 s |
| 8 | Click the x of the tab "Browser" | The tab is gone | 3 s |
| 9 | Click "Code" in the sidebar | The Code page | 15 s |
| 10 | Click a session of "agi-qa-code" | The session | 15 s |
| 11 | Click "Browser" in its header | A panel with "Web address" | 5 s |
| 12 | Type `example.com` in "Web address" | The words are in the box | 2 s |
| 13 | Press Return | A question of the program "Open example.com in the browser pane?" with "Cancel" and "Allow example.com" | 5 s |
| 14 | Click "Cancel" | The question is gone and the page is not shown; the panel says "example.com isn't allowed in the browser pane." | 3 s |
| 15 | Run `mkdir -p ~/agi-qa-files && cd ~/agi-qa-files && zip -q qa-report.zip /etc/hosts && python3 -m http.server 8123 --bind 127.0.0.1` in Terminal 9 | "Serving HTTP on 127.0.0.1 port 8123" | 5 s |
| 16 | Type `localhost:8123` in "Web address" of the browser pane | The words are in the box | 2 s |
| 17 | Press Return | "Directory listing for /" with `qa-report.zip` | 5 s |
| 18 | Click `qa-report.zip` in the pane | The save panel of macOS with "localhost:8123 wants to save a file on this computer.", under it "File name: qa-report.zip", "Cancel" and "Save" | 5 s |
| 19 | Click "Cancel" | The panel is gone, and Downloads in Finder has no `qa-report.zip` and no half file | 5 s |
| 20 | Click `qa-report.zip` in the pane | The same save panel | 5 s |
| 21 | Click "Save" | A notification "Download saved" with "It was saved where you chose." and "File name: qa-report.zip", and the file is where you saved it | 10 s |
| 22 | Right-click `qa-report.zip` in the pane | "Open Link in Browser", "Copy Link" and what the Mac adds for marked text. Nothing that names AGI | 3 s |
| 23 | Choose "Open Link in Browser" in that menu | The browser opens the same address; the pane stays | 10 s |
| 24 | Press Command , (comma) | The Settings window | 15 s |
| 25 | Click "General" under "Desktop app" | "General desktop settings" | 5 s |
| 26 | Scroll to "Running on this Mac" | A line "CLI in agi-qa-code" with "Waiting for the next request in this folder" and "Stop" | 5 s |
| 27 | Click "Stop" on that line | The line goes; without other work "Nothing is running in the background." | 10 s |
| 28 | Look for a preview window | BLOCKED: a window titled "Preview" opens only in a program without the browser pane; here a page of a running command opens in the panel | 2 s |
| 29 | Open `http://localhost:3000/code` in Chrome, signed in as `lane-desktop` | The Code page of the web | 20 s |
| 30 | Click "More" in its left column | "Work with local code" with a small screen | 3 s |
| 31 | Hover "Work with local code" | The name of this Mac and "is online", or "is offline; open Desktop on it first". With no Desktop known the line leads to the download page. Write which | 3 s |
| 32 | Click "Work with local code" | Chrome asks to open the app; after yes AGI Desktop is in front on the Code page. In a run from the repository macOS may not know the link: then BLOCKED | 20 s |
| 33 | Look at a step that leaves for the browser | As `free`, with a Stripe test key: choosing Premium opens Stripe in the browser and the window keeps a bar "Continue in your browser" with "Checkout opened in your browser. Pay there, then come back: this window reads your plan again when you return.", "Check again" and "Done". "Check again" reads "Checking" for a moment, "Done" takes the bar away. Pay nothing | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Click "General" under "Desktop app" | A turning ring under "Running on this Mac" until the list is known, never "Nothing is running in the background." first | 5 s |
| 35 | Repeated press | Rapid-click "Open in a window of its own" | One small window | 5 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED with the small window open | The window shows the page or "Sign in to AGI" | 75 s |
| 37 | Session ends while idle | Reload | "Sign in to AGI", and the small window is closed | 20 s |
| 38 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 39 | Input limits | Type `not a site` in "Web address" of the browser pane | The words are in the box | 2 s |
| 40 | Input limits | Press Return | "Enter a web address such as example.com." | 5 s |
| 41 | Empty | Look at "Running on this Mac" after a fresh start | "Nothing is running in the background.", or "Chrome bridge" when Chrome is paired | 5 s |
| 42 | Error | Close the small window with its red button | The panel can be opened in the page again | 5 s |
| 43 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 44 | Offline | Click "Open in a window of its own" | The small window opens from what the page holds | 5 s |
| 45 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 46 | Refresh | Reload with the small window open | The small window closes; the panel opens again in the page when you ask for it | 10 s |

### Pass

A panel lived in one place at a time, no site opened in the pane and no file was saved from it without a yes, and what runs could be seen and stopped.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the site or the panel.

### Reset

1. Set up GATE-NORMAL, close the panels, remove `example.com` from the lists in Settings if it is there.
2. Press Control C in Terminal 9 and put `~/agi-qa-files` and the saved `qa-report.zip` in the Trash.

## Flow DESK-CODE-01: AGI Code inside the Code tab

Covers: `window:desktop/code-view-create-pane`, `panel:web/agi-code-surface`, `native-dialog:desktop/main-confirm-agi-code`, `native-dialog:desktop/main-confirm-turn-off-agi-code`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up CODE-STAND-IN `idle`, signed in as `lane-desktop`, window 1280 by 800, gate on Normal.
- State: the switch "AGI Code" is off. The folder `agi-qa-code-home` does not exist yet.
- Anchors: "Code" in the sidebar; in Settings, "Desktop app", "General", near the end, the group "Code" with the row "AGI Code".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Code" in the sidebar | The program's own Code page with "On this device" | 15 s |
| 2 | Press Command , (comma) | The Settings window | 15 s |
| 3 | Click "General" under "Desktop app" | "General desktop settings" | 5 s |
| 4 | Scroll to "AGI Code" | A switch, off, and "Work on projects on this computer in the Code tab of AGI Desktop. It asks before it trusts a folder, changes a file or runs a command." | 3 s |
| 5 | Click the switch "AGI Code" | A question of the program "Open AGI Code in AGI Desktop?" that says folders you allowed do not count there, with "Cancel" and "Turn On AGI Code" | 5 s |
| 6 | Click "Cancel" | The switch is off | 3 s |
| 7 | Click the switch "AGI Code" | No question and the switch stays off: the program does not ask the same thing twice in a minute. A red line at the top of the page ends "so it was not asked again. Try again in a minute." | 5 s |
| 8 | Wait 60 seconds | The minute is over | 65 s |
| 9 | Click the switch "AGI Code" | The question again | 5 s |
| 10 | Click "Turn On AGI Code" | The switch is on. Under it two more rows, "AGI Code settings" and "Earlier sessions", each with "Open" | 5 s |
| 11 | Click the x at the top right ("Close settings") | The page | 5 s |
| 12 | Click "Code" in the sidebar | A turning ring with "Starting AGI Code" and "This can take a minute the first time.", then AGI Code in the whole window: one list at the left, no second one beside it and no bar above it. Its first row stands clear of the red, yellow and green buttons | 60 s |
| 13 | Press Tab | The ring that marks the chosen control is inside AGI Code | 2 s |
| 14 | Press F6 | The ring moves to the next part of AGI Code (on a keyboard with bright keys hold fn too) | 2 s |
| 15 | Press Control Command F | The window fills the screen. The first row of AGI Code starts at the left edge: no empty place where the buttons were | 5 s |
| 16 | Press Control Command F | The window as before, with the room for the three buttons back at once | 5 s |
| 17 | Press Command Option . | A notification "Nothing to stop": no work runs in it | 10 s |
| 18 | Press Command + | Everything in AGI Code is larger | 3 s |
| 19 | Press Command 0 | The normal size | 3 s |
| 20 | Press Command , (comma) | The Settings window can be read whole and no part of AGI Code covers it | 5 s |
| 21 | Click the x at the top right ("Close settings") | AGI Code is back at once, without "Starting AGI Code" | 3 s |
| 22 | Click "Open" beside "Earlier sessions" in Settings, "Desktop app", "General" | The program's own Code page with your old sessions and, at the top of its left column, "Back to AGI Code" | 15 s |
| 23 | Click "Back to AGI Code" | AGI Code at once | 5 s |
| 24 | Click "Home", in AGI Code the house at the top right of its list | The chat, with nothing of AGI Code over it. The house and the brackets ("Code") stand at the same place there | 10 s |
| 25 | Click "Code" in the sidebar | AGI Code at once | 5 s |
| 26 | Press Command N | A new chat in AGI Code, not in Home. The stand-in says "Last key: Command n" | 5 s |
| 27 | Choose "New Chat" in the menu "File" | The same | 5 s |
| 28 | Look at "Open Folder" in the menu "File" | Greyed out. "Find Next" and "Find Previous" under "Edit", "Find" are too | 3 s |
| 29 | Click "Open" beside "AGI Code settings" in Settings, "Desktop app", "General" | The settings window closes and AGI Code shows its own settings | 10 s |
| 30 | Choose "Dark" for the appearance of the app, in Settings, "Appearance" | AGI Code is dark too | 5 s |
| 31 | Press Command Shift N | A second window on a new chat | 15 s |
| 32 | Click "Code" in the second window | AGI Code there too; the first window still shows it | 15 s |
| 33 | Press Command W | The second window is gone; the first still shows AGI Code | 5 s |
| 34 | Click the AGI symbol at the top right of the screen | No line names AGI Code. Write it if one does | 3 s |
| 35 | Press Escape | The list closes | 2 s |
| 36 | Quit AGI Desktop | The program ends without a question, within 10 seconds, because no work runs | 12 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 37 | Loading | Set up CODE-STAND-IN `silent` | The program is open | 40 s |
| 38 | Loading | Click "Code" in the sidebar | "Starting AGI Code" for a minute, then "AGI Code is taking too long" with "It did not answer within a minute, so it was stopped. Security software that blocks programs on this computer can cause this.", "Try again" and "Copy details" | 75 s |
| 39 | Repeated press | Set up CODE-STAND-IN `idle` | The program is open | 40 s |
| 40 | Repeated press | Rapid-click "Code" in the sidebar | One AGI Code | 30 s |
| 41 | Session ends while idle | Set up SESSION-REVOKED | AGI Code still shows: its work is on this Mac | 75 s |
| 42 | Session ends while idle | Click the house ("Home") | "Sign in to AGI", or the chat page that then asks. AGI Code does not cover it | 20 s |
| 43 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 44 | Session ends mid-action | Look at AGI Code in the Code tab | It shows at once, or after "Starting AGI Code" | 30 s |
| 45 | Input limits | Press Command + six times | The page is very large, and in place of AGI Code "Not enough room" (only in a small window) with "Make this window larger to use AGI Code." | 5 s |
| 46 | Input limits | Press Command 0 | AGI Code is back | 5 s |
| 47 | Empty | Look at the Code tab in a copy without AGI Code | The switch "AGI Code" is not in Settings and the Code tab is the program's own page. Start without `AGI_DESKTOP_CODE_SERVER` to see it | 5 s |
| 48 | Error | Set up CODE-STAND-IN `exits` | The program is open | 40 s |
| 49 | Error | Click "Code" in the sidebar | "AGI Code did not start" with "Your threads are safe. Try again, or copy the details for support.", "Try again" and "Copy details" | 30 s |
| 50 | Error | Click "Copy details" | "Copied" for two seconds, then "Copy details" | 3 s |
| 51 | Error | Click the house ("Home") at the top left | A new chat | 15 s |
| 52 | Error | Press Command V in the message box | "The database could not be opened." with "<data folder>" and "<port>" in place of your folder and a number | 3 s |
| 53 | Error | Clear the message box | The grey words are back | 2 s |
| 54 | Error | Click "Code" in the sidebar | "AGI Code did not start" | 10 s |
| 55 | Error | Click "Try again" | "Starting AGI Code", then the same words | 30 s |
| 56 | Error | Set up CODE-STAND-IN `crashes` | The program is open | 40 s |
| 57 | Error | Click "Code" in the sidebar | "AGI Code stopped" with "Your threads are saved. A turn that was running stopped where it was.", "Try again" and "Copy details" | 30 s |
| 58 | Error | Set up CODE-STAND-IN `idle` | The program is open | 40 s |
| 59 | Error | Click "Code" in the sidebar | AGI Code | 30 s |
| 60 | Error | Wait 65 seconds | It still shows | 70 s |
| 61 | Error | Run `pkill -f fake-agi-code-server` | AGI Code goes away and comes back by itself, with "Starting AGI Code" between | 20 s |
| 62 | Error | Quit AGI Desktop | The program is gone | 12 s |
| 63 | Error | Run `mkdir -p ~/agi-qa-code-home/userdata && echo "{\"pid\":$$}" > ~/agi-qa-code-home/userdata/server-runtime.json` | Terminal is ready. This says that another program holds the threads | 2 s |
| 64 | Error | Set up DESK-START | The program is open | 40 s |
| 65 | Error | Click "Code" in the sidebar | "AGI Code is already open" with "Its own app is using your threads on this computer. Continue there, or quit it and use AGI Code here.", "Open AGI Code" and "Try again" | 15 s |
| 66 | Error | Click "Open AGI Code" | The app AGI Code opens where it is installed; else nothing | 5 s |
| 67 | Error | Run `rm ~/agi-qa-code-home/userdata/server-runtime.json` | Terminal is ready | 2 s |
| 68 | Error | Click "Try again" | AGI Code | 30 s |
| 69 | Error | Look | BLOCKED: "AGI Code is not installed" with "This copy of AGI Desktop does not include it. Update AGI Desktop, then try again." and "AGI Code did not open" with "It is running but did not accept this window. Try again." need a broken copy | 2 s |
| 70 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 71 | Offline | Look at AGI Code | It is unchanged: it runs on this Mac | 5 s |
| 72 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 73 | Refresh | Choose "Reload" in the menu "View" | The page loads again and AGI Code is back at once | 15 s |
| 74 | Refresh | Set up CODE-STAND-IN `working` | The program is open | 40 s |
| 75 | Refresh | Click "Code" in the sidebar | AGI Code | 30 s |
| 76 | Refresh | Click the switch "AGI Code" in Settings, "Desktop app", "General" | "A turn is still running in AGI Code." with "It stops where it is. Your threads and the changes it already made are kept.", "Cancel" and "Stop and Turn Off" | 10 s |
| 77 | Refresh | Click "Stop and Turn Off" | The switch is off, its two rows are gone and the Code tab is the program's own page | 15 s |

### Pass

AGI Code opened only after a yes, never covered a window or menu, said in plain words why it was not there with a way on, and came back after each of them.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the word of CODE-STAND-IN, or "real", and what "Copy details" gave.

### Reset

1. Turn "AGI Code" off, quit, run `unset AGI_DESKTOP_CODE_SERVER AGI_CODE_HOME FAKE_AGI_CODE_MODE`, then `mv ~/agi-qa-code-home ~/.Trash/`.

## Flow DESK-QUIT-01: Quit and stop while work runs

Covers: `native-dialog:desktop/quit-guard-quit-prompt`, `native-dialog:desktop/quit-guard-stop-agents-prompt`, `notification:desktop/main-confirm-stop-all`, `native-dialog:desktop/quit-guard-withdraw-folder-prompt`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up CODE-STAND-IN `working`, signed in as `lane-desktop`, Set up CODE-ON, AGI Code open in the Code tab, gate on Normal.
- State: `agi-qa-code` is an allowed folder that may run commands. The stand-in says that one turn is running.
- Anchors: the AGI symbol at the top right of the screen; the Code tab.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Q | "Quitting stops the work running on this computer." with "1 AGI Code turn still running", "Cancel" and "Quit and Stop All" | 5 s |
| 2 | Click "Cancel" | The program and AGI Code go on | 3 s |
| 3 | Click the AGI symbol at the top right of the screen | A heading "Running" with "1 AGI Code turn still running", and "Stop All Agents…" is dark. The line follows AGI Code within 5 seconds | 8 s |
| 4 | Press Escape | The list closes | 2 s |
| 5 | Press Command Option . | A notification "Agents stopped" with "Stopped 1 running turn.", and the Code tab says "AGI Code stopped" with "Try again" | 15 s |
| 6 | Click "Try again" | AGI Code | 30 s |
| 7 | Choose "Clear Cache and Restart…" under "Troubleshooting" in the menu "Help" | The question about the cache | 5 s |
| 8 | Click "Clear and Restart" | The question "Quitting stops the work running on this computer." first | 5 s |
| 9 | Click "Cancel" | Nothing was cleared and nothing stopped | 3 s |
| 10 | Click "Open" beside "Earlier sessions" in Settings, "Desktop app", "General" | The program's own Code page | 10 s |
| 11 | Type `QA long` in a session of `agi-qa-code` | The words are in the box | 2 s |
| 12 | Press Return | Lines appear | 20 s |
| 13 | Choose "Stop All Agents…" in the AGI symbol | "This stops every agent working on this computer." with "1 coding agent turn still running", "1 AGI Code turn still running", that AGI Code itself stops too and keeps its threads, "Cancel" and "Stop All" | 5 s |
| 14 | Click "Stop All" | The lines stop, and AGI Code is stopped too | 15 s |
| 15 | Type `QA long` in a chat | The words are in the box | 2 s |
| 16 | Press Return | The answer is written line by line | 20 s |
| 17 | Choose "Stop All Agents…" in the AGI symbol | "This stops every agent working on this computer, and every chat and task working in its windows." with "1 chat or task still working", "Cancel" and "Stop All" | 5 s |
| 18 | Click "Stop All" | The answer stops where it is. A notification comes only when something did not confirm that it stopped: "Still stopping" or "Check your chats". Write which | 10 s |
| 19 | Press Command N | A new chat | 15 s |
| 20 | Click the plus ("Add attachments and tools") | The menu | 3 s |
| 21 | Click "Run a local command" | The dialog "Run a local command" with "agi-qa-code" | 5 s |
| 22 | Type `sleep 120` in "Command" | The words are there | 2 s |
| 23 | Press Return | The question of the program about `sleep` with "Run once" | 5 s |
| 24 | Click "Run once" | "Running…" and a button "Stop" | 5 s |
| 25 | Press Command Q | "1 local command still running" in the question | 5 s |
| 26 | Click "Cancel" | The command goes on | 3 s |
| 27 | Look at the Settings of a folder with work in it | In a second window: Settings, "Capabilities", "Local access", "Remove" beside `agi-qa-code`, then "Remove access" asks "Withdrawing this stops what is running in agi-qa-code." with "Cancel" and "Withdraw and Stop". "Cancel" there keeps the folder and the command | 20 s |
| 28 | Click "Stop" beside `sleep 120` under "Running on this Mac" in the second window, Settings, "General" | The line goes within three seconds, without a click elsewhere | 5 s |
| 29 | Set up DESK-TOOL `QA tool device_wait {"ms":10000}` with "Any app" on and macOS permissions as in flow DESK-PERM-02 | The bar "AGI is using your computer", after your yes to the questions | 60 s |
| 30 | Press Command Q | "Quitting stops the work running on this computer." with "Computer use is controlling your screen" or, because a key was pressed, "Computer use is waiting for you to hand back the screen", and that computer use gives up the screen in the middle of its task | 5 s |
| 31 | Click "Cancel" | The bar is still there, with "Hand back" when the run paused | 3 s |
| 32 | Click "Stop" in the bar | The bar is gone | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Run `pkill -STOP -f fake-agi-code-server` with AGI Code open | Terminal is ready. AGI Code does not answer now | 2 s |
| 34 | Loading | Press Command Q | Within 3 seconds the question with "AGI Code may still be working": no answer counts as work | 5 s |
| 35 | Loading | Click "Cancel" | The program goes on | 3 s |
| 36 | Loading | Run `pkill -CONT -f fake-agi-code-server` | Terminal is ready | 2 s |
| 37 | Repeated press | Press Command Q three times quickly | One question | 5 s |
| 38 | Repeated press | Press Return | The question closes and nothing stopped: "Cancel" is the choice a key takes | 3 s |
| 39 | Session ends while idle | Set up SESSION-REVOKED | The window shows its page or "Sign in to AGI" | 75 s |
| 40 | Session ends while idle | Press Command Q | The same question: the work is on this Mac, whoever is signed in | 5 s |
| 41 | Session ends mid-action | Click "Cancel" | The program goes on | 3 s |
| 42 | Session ends mid-action | Look | Signing in again is not needed to stop work | 2 s |
| 43 | Input limits | Look | The question has no field | 2 s |
| 44 | Empty | Set up CODE-STAND-IN `idle` | The program is open | 40 s |
| 45 | Empty | Press Command Q | The program ends without a question | 12 s |
| 46 | Error | Set up CODE-STAND-IN `working` | The program is open | 40 s |
| 47 | Error | Click "Code" in the sidebar | AGI Code | 30 s |
| 48 | Error | Run `pkill -KILL -x Electron` | The program is gone as in a crash. Terminal 8 is ready | 5 s |
| 49 | Error | Run `pgrep -fl fake-agi-code-server` | No line: AGI Code ended with the program and does not run on | 15 s |
| 50 | Offline | Set up DESK-START | The program opens at its page, with a normal Code tab | 40 s |
| 51 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 52 | Offline | Press Command Q with AGI Code open | The question as before | 5 s |
| 53 | Refresh | Click "Quit and Stop All" | The program is gone within 15 seconds | 20 s |
| 54 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 55 | Refresh | Set up DESK-START | The program opens without an old question, and nothing that was stopped goes on by itself | 40 s |

### Pass

Nothing that worked on this Mac was ended without a question that named it, except by the keys for stopping, and nothing went on after the program was gone.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the lines of the question.

### Reset

1. Turn "AGI Code" off, Set up GATE-NORMAL, and do the reset of DESK-CODE-01.
