# AGI Desktop: the group "Desktop app" in Settings

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The five entries that Settings has only inside the program: "General", "Computer use", "Browser", "Developer" and "Storage". What the question windows of the program say in full is in `desktop/permissions-computer-use-and-dialogs.md`; the group "Code" with "AGI Code", "AGI Code settings" and "Earlier sessions" is tested in `desktop/windows-tabs-and-panes.md`, and the group "Quick Write" in `desktop/quick-write.md`. The last flow is "Remote Control" in "Capabilities", which is not released yet.

## Covers

- `settings:web/desktop`
- `panel:web/desktop-settings-section`
- `panel:web/desktop-permissions-section`
- `native-dialog:desktop/main-confirm-launch-at-login`
- `native-dialog:desktop/main-confirm-cli-path`
- `native-dialog:desktop/main-confirm-built-in-cli`
- `native-dialog:desktop/main-choose-folder`
- `panel:web/desktop-download-rows`
- `notification:desktop/app-downloads-notify`
- `settings:web/computer-use`
- `panel:web/computer-use-settings`
- `menu:web/refuse-app-picker`
- `settings:web/browser-pane`
- `panel:web/browser-pane-settings`
- `settings:web/local-mcp`
- `dialog:web/local-mcp-settings`
- `panel:web/terminal-settings`
- `native-dialog:desktop/dispatcher-confirm-mcp-server`
- `native-dialog:desktop/dispatcher-confirm-mcp-server-enable`
- `settings:web/storage`
- `panel:web/storage-settings`
- `native-dialog:desktop/dispatcher-delete-old-archived-sessions`
- `dialog:web/remote-control-section`
- `window:desktop/pairing-window-show-pairing-window`
- `native-dialog:desktop/remote-control-service-confirm-phone`

## Set up for this file

DESK-START, DESK-SIGN-IN, DESK-LINK, DESK-OFFLINE and the movement MENU are in `desktop/first-start-sign-in-and-updates.md`.

- **DESK-SETTINGS name.** Press Command comma and click the entry under "Desktop app" at the left. The addresses in the program are `/settings/desktop`, `/settings/computer-use`, `/settings/browser-pane`, `/settings/local-mcp` and `/settings/storage`; DESK-LINK opens them too, for example `agiworkforce-cloud://settings/storage`.
- A "question of the program" is drawn by macOS over the window. Its first button is always the one that changes nothing, and Return presses it.
- These settings belong to this Mac, not to the account. They are kept when somebody else signs in.

## Flow DESK-SET-01: General

Covers: `settings:web/desktop`, `panel:web/desktop-settings-section`, `panel:web/desktop-permissions-section`, `native-dialog:desktop/main-confirm-launch-at-login`, `native-dialog:desktop/main-confirm-cli-path`, `native-dialog:desktop/main-confirm-built-in-cli`, `native-dialog:desktop/main-choose-folder`, `panel:web/desktop-download-rows`, `notification:desktop/app-downloads-notify`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, Set up DESK-SETTINGS "General", window 1280 by 800, gate on Normal.
- State: a first start (DESK-FRESH), so every row has its first value. `agi` is installed on this Mac or comes with the build.
- Anchors: "General desktop settings" with "How the app behaves on this computer."; at the end "AGI Desktop on macOS"; further down "Running on this Mac" and "Permissions".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the first rows | "Run on startup" off, then eight rows for keys: "Quick Ask shortcut" ⌥⇧Space, "New chat shortcut" ⌥⇧N, "Screenshot to chat shortcut" ⌘⇧2, "Window to chat shortcut" ⌘⇧1, "Voice shortcut" ⌥⇧V, "Dictate new chat shortcut" and "Paste last Quick Write shortcut" with "No shortcut", "Stop agents shortcut" ⌥⌘. | 5 s |
| 2 | Click the switch "Run on startup" | A question of the program "Open AGI Desktop each time you log in to this computer?" with "Cancel" and "Open at login" | 5 s |
| 3 | Click "Open at login" | The switch is on. macOS may tell about a new login item. When macOS wants you to allow it first, the switch goes back and a red line at the top says to turn on AGI Desktop in System Settings, General, Login Items | 5 s |
| 4 | Look at the first menu after the Apple symbol | "Launch at Login" has a tick | 3 s |
| 5 | Click the switch "Run on startup" | Off, without a question | 3 s |
| 6 | Choose "No shortcut" in the list "Quick Ask shortcut" | The list shows it | 3 s |
| 7 | Press Option Shift Space | Nothing opens | 3 s |
| 8 | Choose ⌥⇧Space in the list "Quick Ask shortcut" | The list shows it | 3 s |
| 9 | Click the list "Stop agents shortcut" | Three keys and no "No shortcut" | 3 s |
| 10 | Press Escape | The list closes | 2 s |
| 11 | Look at the row "AGI CLI path" | An empty field with the grey word "agi" and under it "Bundled with the app." or "From PATH." with "Using", a name, a version and a path. When there is none: "Not found on this computer." in red | 15 s |
| 12 | Type `/bin/echo` in "AGI CLI path" | The words are in the field | 2 s |
| 13 | Press Return | A question of the program "Run this program for coding sessions?" that shows the path, with "Cancel" and "Use this program" | 5 s |
| 14 | Click "Cancel" | The field is empty again | 5 s |
| 15 | Wait 60 seconds | The minute in which the same question is not asked again is over | 65 s |
| 16 | Type the path of your own `agi` in "AGI CLI path" (Run `which agi` in Terminal to see it) | The words are in the field | 5 s |
| 17 | Press Return | The question again | 5 s |
| 18 | Click "Use this program" | The line says "Custom path." | 15 s |
| 19 | Clear "AGI CLI path" | The field is empty | 2 s |
| 20 | Press Return | "Stop using the program you chose for coding sessions?" with "Cancel" and "Use the built-in CLI" | 5 s |
| 21 | Click "Use the built-in CLI" | The line says "Bundled with the app." or "From PATH." again | 15 s |
| 22 | Click the switch "Menu bar" | Off, and the AGI symbol at the top right of the screen is gone | 3 s |
| 23 | Click the switch "Menu bar" | On, and the symbol is back | 3 s |
| 24 | Click "Manage storage" beside "Storage", whose line says that your chats are in your account | The entry "Storage" opens: "What AGI keeps on this computer, and what you can clear." | 5 s |
| 25 | Look at the row "Voice shortcut" | "Press it to start speaking and again to stop. With Quick Write on, it also works over other apps." | 3 s |
| 26 | Look at the heading "Quick Write" below "AGI Desktop on macOS" | The switch "Write anywhere", off. Its steps are in `desktop/quick-write.md` | 3 s |
| 27 | Click the switch "Keep computer awake" | It changes. Leave it on at the end | 3 s |
| 28 | Choose "Always" in the list "Agent notifications" | The list shows it. The others are "Only when AGI Desktop is in the background" and "Never" | 3 s |
| 29 | Click the switch "Finished turns" | Off. "Approval requests", "Questions" and "Failed turns" stay on | 3 s |
| 30 | Choose "Never" in the list "Agent notifications" | The four switches, "Notification sound" and "Draw attention" are off and greyed out | 3 s |
| 31 | Choose "Only when AGI Desktop is in the background" in that list | The switches are dark again, with "Finished turns" still off | 3 s |
| 32 | Click the switch "Finished turns" | It is on again | 3 s |
| 33 | Click the switch "Draw attention" | On, under "Bounce the Dock icon when an agent notifies you while AGI Desktop is in the background." | 3 s |
| 34 | Click the switch "Draw attention" | It is off again | 3 s |
| 35 | Scroll to "Permissions" | "Your answers" with a line for each answer you gave, or "None yet. Desktop asks the first time it needs each permission.", and "macOS privacy settings" with "Refresh" | 5 s |
| 36 | Look at the three rows there | "Screen Recording", "Accessibility" and "Microphone", each with "Allowed", "Not allowed" or "Not asked yet", and "Open System Settings" where it is not allowed (read aloud "Open System Settings for Microphone") | 5 s |
| 37 | Click "Open System Settings" beside "Accessibility", when it is there | macOS opens its page for that permission. Change nothing | 10 s |
| 38 | Switch to AGI Desktop | The same page of Settings | 3 s |
| 39 | Click "Refresh" | The three rows stay or follow what macOS says now | 5 s |
| 40 | Look for older words | BLOCKED: "Task finished alerts" and "Approval alerts" show only in an older program without "Agent notifications" | 2 s |
| 41 | Click the switch "Ask where to save downloads" | Off, and a row "Download folder" with "Downloads" and the button "Choose folder" | 3 s |
| 42 | Click "Choose folder" | The Mac's window "Choose where downloads go" with "Use This Folder" | 5 s |
| 43 | Choose a new empty folder there and "Use This Folder" | The row shows its path, and "Use Downloads" is there too | 5 s |
| 44 | Click the download button of a file in a chat | No window asks. A notification "Download saved" names the file and the folder | 30 s |
| 45 | Click the download button of the same file | A second notification, and the name in it has "(1)" | 30 s |
| 46 | Click that notification | Finder shows the file | 5 s |
| 47 | Set up DESK-SETTINGS "General" | The page again | 5 s |
| 48 | Click "Use Downloads" | "Downloads" stands in the row again | 3 s |
| 49 | Click the switch "Ask where to save downloads" | On, and the row "Download folder" is gone. A download asks for a place again | 3 s |
| 50 | Look for "Pause updates on low-data networks" | BLOCKED: only a packaged AGI Desktop updates itself, so only there the row shows, on, with "New versions download later while this Mac uses Low Data Mode or a personal hotspot." | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 51 | Loading | Set up DESK-LINK `agiworkforce-cloud://settings/desktop` | The rows show at once, greyed out for a moment, never with a wrong value that jumps; "Looking for the AGI CLI…" until it is known | 15 s |
| 52 | Repeated press | Triple-click the switch "Menu bar" | It ends off, and the symbol at the top right is gone, as the switch says | 5 s |
| 53 | Repeated press | Click the switch "Menu bar" | It is on, and the symbol is back | 3 s |
| 54 | Repeated press | Rapid-click the switch "Run on startup" | One question, not several | 5 s |
| 55 | Repeated press | Click "Cancel" | The switch is off | 3 s |
| 56 | Session ends while idle | Set up SESSION-REVOKED | The Settings window still shows, or "Sign in to AGI" | 75 s |
| 57 | Session ends while idle | Click the switch "Keep computer awake" | It changes: this Mac keeps it, whoever is signed in | 5 s |
| 58 | Session ends mid-action | Type `/half` in "AGI CLI path" | The words are in the field | 2 s |
| 59 | Session ends mid-action | Reload | "Sign in to AGI" | 20 s |
| 60 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left; the field is empty: nothing was saved before a yes | 60 s |
| 61 | Input limits | Type `/bin/nosuch` in "AGI CLI path" | The words are in the field | 2 s |
| 62 | Input limits | Press Return | No question. "No program this computer can run was found at /bin/nosuch." in red at the top, and the field is empty again | 5 s |
| 63 | Input limits | Type `../agi` in "AGI CLI path" | The words are in the field | 2 s |
| 64 | Input limits | Press Return | "Enter the full path to the AGI CLI, or just its name." in red at the top | 5 s |
| 65 | Input limits | Clear "AGI CLI path" | The field is empty | 2 s |
| 66 | Empty | Look at "Your answers" after DESK-FRESH | "None yet. Desktop asks the first time it needs each permission." | 3 s |
| 67 | Error | Run `chmod 500 ~/agi-qa-desktop` | Terminal is ready. The program cannot write its settings now | 2 s |
| 68 | Error | Click the switch "Keep computer awake" | It stays as it was, and "The setting could not be saved on this computer, so it was not changed." shows in red | 5 s |
| 69 | Error | Run `chmod 700 ~/agi-qa-desktop` | Terminal is ready | 2 s |
| 70 | Error | Click the switch "Keep computer awake" | It changes and the red line is gone | 5 s |
| 71 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 72 | Offline | Click the switch "Keep computer awake" | It changes: no connection is needed | 5 s |
| 73 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 74 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 75 | Refresh | Set up DESK-START | "General" shows every value as you left it | 40 s |

### Pass

Every row did what its words say, whatever could start or run a program was asked first by the program itself, and nothing here needed the server.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the row and its value before and after.

### Reset

1. Turn "Run on startup" and "Draw attention" off, "Menu bar", "Keep computer awake", "Ask where to save downloads" and all four notices on, put the keys back, empty "AGI CLI path", Set up GATE-NORMAL.

## Flow DESK-SET-02: Computer use

Covers: `settings:web/computer-use`, `panel:web/computer-use-settings`, `menu:web/refuse-app-picker`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, Set up DESK-SETTINGS "Computer use", gate on Normal.
- State: "Any app" is off. A person allows Screen Recording and Accessibility in macOS when asked; then the program is started again.
- Anchors: "Computer use" with "Let AGI see your screen and use the mouse and keyboard in apps you allow."; the headings "Control", "Allowed apps" and "Refused apps".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Any app" off, "Chrome" with a line about the connection, "AGI Extension not paired" and not in red before Chrome was ever paired, and "Manage", "Allowed apps" with "None yet", "Refused apps" with "None yet. AGI does not control an app you add here." and "Add app" | 10 s |
| 2 | Look at the words under "Any app" | "AGI asks before it controls each app, and Escape stops it at any time." with "Learn more" (read aloud "Learn more about computer use"). The key may be written as the word or as a sign | 3 s |
| 3 | Click "Learn more" | The browser opens the help page about computer use | 15 s |
| 4 | Switch to AGI Desktop | The same page of Settings | 3 s |
| 5 | Click the switch "Any app" | On, and two rows more, "Accessibility" and "Screen Recording", each with its state. macOS may ask for Accessibility now | 10 s |
| 6 | Click "Add app" | A small window with "Search apps" and the apps of this Mac | 10 s |
| 7 | Type `note` in "Search apps" | Only apps with "note" in the name, such as Notes | 3 s |
| 8 | Press Return | The window closes and "Refused apps" lists "Control Notes" with "Always refused" and "Ask again" | 5 s |
| 9 | Click "Add app" | The list; Notes is not in it any more | 10 s |
| 10 | Press Escape | The list closes | 2 s |
| 11 | Click "Ask again" beside "Control Notes" | A question of the program "Let AGI Desktop ask again to control Notes?" with "Cancel" and "Clear Refusal" | 5 s |
| 12 | Click "Cancel" | The line stays | 3 s |
| 13 | Click "Ask again" beside "Control Notes" | The question | 5 s |
| 14 | Click "Clear Refusal" | The line is gone and "None yet. AGI does not control an app you add here." is back | 5 s |
| 15 | Click "Manage" beside "Chrome" | The part "Capabilities", scrolled to the heading "Chrome" with the pairing under it, without scrolling yourself | 5 s |
| 16 | Set up DESK-SETTINGS "Computer use" | The page again, "Any app" on | 5 s |
| 17 | Look at the page while a task uses the screen | A row "AGI is using your computer" with "Take over" and "Stop", then "Paused. You have the screen." with "Hand back". Steps are in `desktop/permissions-computer-use-and-dialogs.md` | 3 s |
| 18 | Look at the page after you answered "Deny" to the first question of a task | A row "Refused for now" with "Ask again" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Click "Add app" | A turning ring until the apps are listed, never "No app matches." first | 10 s |
| 20 | Loading | Press Escape | The list closes | 2 s |
| 21 | Repeated press | Triple-click the switch "Any app" | It ends off or on as it shows, also after a reload. Leave it on | 5 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED | The page still shows, or "Sign in to AGI" | 75 s |
| 23 | Session ends while idle | Click the switch "Any app" | It changes: this Mac keeps it | 5 s |
| 24 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 25 | Session ends mid-action | Click "Add app" | The list | 10 s |
| 26 | Session ends mid-action | Type `cal` in "Search apps" | Only matching apps | 3 s |
| 27 | Session ends mid-action | Reload | The list is closed and nothing was added | 15 s |
| 28 | Input limits | Click "Add app" | The list | 10 s |
| 29 | Input limits | Type `<b>zz` in "Search apps" | "No app matches." | 3 s |
| 30 | Input limits | Press Return | Nothing is added | 2 s |
| 31 | Input limits | Press Escape | The list closes | 2 s |
| 32 | Empty | Look at "Allowed apps" | "None yet" until a task was allowed to use an app | 3 s |
| 33 | Error | Look at the page without the Swift tools of Xcode | A red line under "Any app", "Controlling the mouse and keyboard needs the Swift toolchain; install Xcode command line tools.", and no "Add app". BLOCKED where Xcode is installed | 5 s |
| 34 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 35 | Offline | Click the switch "Any app" | It changes: no connection is needed | 5 s |
| 36 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 37 | Refresh | Reload | The same switch and the same lists | 15 s |
| 38 | Refresh | Look on Windows or Linux | BLOCKED, needs a Windows PC or a Linux PC: under "Any app" stands that controlling the mouse and keyboard works on macOS only | 3 s |

### Pass

Nothing could use the screen before "Any app" was on, a refused app came back only after a question, and the page told the truth about macOS permissions.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add what the two macOS rows said.

### Reset

1. Turn "Any app" off, empty "Refused apps", Set up GATE-NORMAL.

## Flow DESK-SET-03: Browser

Covers: `settings:web/browser-pane`, `panel:web/browser-pane-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, Set up DESK-SETTINGS "Browser", gate on Normal.
- State: both lists are empty.
- Anchors: "Browser" with "It keeps its own cookies"; the headings "Allowed sites", "Blocked sites" and "Browsing data".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "None yet. The browser asks before opening a site for the first time." and "None.", a field "Site to block" with the grey word "example.com", and "Block" greyed out | 5 s |
| 2 | Type `Example.org` in "Site to block" | "Block" is dark | 2 s |
| 3 | Click "Block" | "example.org" is listed in small letters with "Remove", and the field is empty | 5 s |
| 4 | Look at the browser pane of a coding session | `example.org` and `www.example.org` do not open there and no question comes: a blocked site is never asked about. Steps for the pane are in `code/local-code-in-desktop-panes.md` | 10 s |
| 5 | Click "Remove" beside "example.org" | The line is gone and "None." stands there | 5 s |
| 6 | Click "Clear browsing data" | "Clear browsing data?" that says you are signed out of every site you used there and Chrome is not affected, with "Clear" and "Cancel" | 5 s |
| 7 | Click "Cancel" | Nothing changes | 3 s |
| 8 | Click "Clear browsing data" | The question | 3 s |
| 9 | Click "Clear" | "Browsing data cleared." | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Reload | The headings at once; the lists fill without a jump | 15 s |
| 11 | Repeated press | Type `example.net` in "Site to block" | "Block" is dark | 2 s |
| 12 | Repeated press | Triple-click "Block" | "example.net" is listed once | 5 s |
| 13 | Session ends while idle | Set up SESSION-REVOKED | The page still shows, or "Sign in to AGI" | 75 s |
| 14 | Session ends while idle | Click "Remove" beside "example.net" | The line goes: this Mac keeps the lists | 5 s |
| 15 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 16 | Session ends mid-action | Type `half.example` in "Site to block" | The words are there | 2 s |
| 17 | Session ends mid-action | Reload | The field is empty and nothing was blocked | 15 s |
| 18 | Input limits | Type `not a site` in "Site to block" | The words are there | 2 s |
| 19 | Input limits | Click "Block" | "Enter a site name such as example.com." in red; the words stay | 3 s |
| 20 | Input limits | Clear "Site to block" | "Block" is greyed out | 2 s |
| 21 | Input limits | Paste `https://example.com/a` into "Site to block" | The words are there | 2 s |
| 22 | Input limits | Click "Block" | The same red line: only the name of a site is taken | 3 s |
| 23 | Input limits | Clear "Site to block" | The field is empty | 2 s |
| 24 | Empty | Look at "Allowed sites" | The line "None yet. The browser asks before opening a site for the first time." until a site was allowed in the pane | 3 s |
| 25 | Error | Look | BLOCKED: "The site lists could not be read." and "That change could not be saved." show only when the program does not answer. What a full list of 200 allowed sites says is in `code/local-code-in-desktop-panes.md` | 2 s |
| 26 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 27 | Offline | Type `example.net` in "Site to block" | The words are there | 2 s |
| 28 | Offline | Click "Block" | It is listed: no connection is needed | 5 s |
| 29 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 31 | Refresh | Set up DESK-START | "example.net" is still blocked | 40 s |

### Pass

A site was blocked, listed and freed with one press each, and clearing said what is lost first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the site as you typed it.

### Reset

1. Remove every site from both lists and Set up GATE-NORMAL.

## Flow DESK-SET-04: Developer, with MCP servers and the terminal

Covers: `settings:web/local-mcp`, `dialog:web/local-mcp-settings`, `panel:web/terminal-settings`, `native-dialog:desktop/dispatcher-confirm-mcp-server`, `native-dialog:desktop/dispatcher-confirm-mcp-server-enable`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, Set up DESK-SETTINGS "Developer", gate on Normal.
- State: Set up QA-FOLDER; the folder is allowed to run commands (`code/local-code-in-desktop-sessions.md`, first flow). `node` is installed. No server named "qa" exists in your own list: this list is the one the CLI uses on this Mac.
- Anchors: "Developer"; "Local MCP servers" with "Edit config" and "Add server"; "Terminal" with four rows.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "No MCP servers yet. Add one, or edit the config file." or the servers this Mac has. With no approved folder: "Approve a folder for coding sessions first." and "Add server" greyed out | 15 s |
| 2 | Click "Add server" | A dialog "Add server" with "The app asks once more before the CLI runs anything you add.", "Name", the two choices "Program on this computer" and "Server address", "Command" with the grey word "npx", "Arguments, one per line" and "Environment, NAME=value per line" | 3 s |
| 3 | Type `qa` in "Name" | The word is there | 2 s |
| 4 | Type `node` in "Command" | The word is there | 2 s |
| 5 | Type `--version` in "Arguments, one per line" | The word is there | 2 s |
| 6 | Type `QA_NAME=1` in "Environment, NAME=value per line" | The word is there | 2 s |
| 7 | Click "Add server" in the dialog | A question of the program "Add qa as an MCP server for every folder?" with the program, its arguments and only the name of the value, "Cancel" and "Add server" | 10 s |
| 8 | Click "Cancel" | Nothing is added; the dialog keeps your words and a red line in the dialog says it | 5 s |
| 9 | Click "Add server" in the dialog | The question again | 10 s |
| 10 | Click "Add server" in the question | The dialog closes and "qa" is listed with "Yours", "Ready", a switch, "Test", "Tools" and "Remove" | 15 s |
| 11 | Click "Test" | A red line that it could not connect: `node` is no such server. A real one says "Connected in" with a time and the number of tools | 40 s |
| 12 | Click "Tools" | A red line, or the names of the tools of a real server | 40 s |
| 13 | Click the switch of "qa" ("Turn off qa") | The line says "Off"; "Test" and "Tools" are greyed out | 10 s |
| 14 | Click the switch of "qa" ("Turn on qa") | A question of the program "Turn on …?" with the name "qa", "Cancel" and "Turn on" | 10 s |
| 15 | Click "Turn on" | "Ready" again | 10 s |
| 16 | Click "Remove" | "Remove qa?" that says its settings cannot be recovered here, with "Remove" and "Cancel" | 3 s |
| 17 | Click "Remove" in the question | "qa" is gone | 10 s |
| 18 | Click "Edit config" | A text program opens the file with the servers. Close it without a change | 10 s |
| 19 | Click "Add server" | The dialog, empty | 3 s |
| 20 | Click "Server address" | One field "Address" with "https://mcp.example.com/mcp" in grey in place of the three | 2 s |
| 21 | Press Escape | The dialog closes | 2 s |
| 22 | Choose "Bar" in the list "Cursor" | The list shows it; "Block" and "Underline" are the others | 3 s |
| 23 | Click the switch "Blinking cursor" | It is off | 3 s |
| 24 | Click the switch "Copy on select" | It is on | 3 s |
| 25 | Choose "1,000 lines" in the list "Scrollback" | The list shows it; the others are 5,000, 10,000 and 50,000 lines | 3 s |
| 26 | Look at a terminal opened after this in a coding session | A thin cursor that does not blink; text marked with the mouse is on the clipboard | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Reload | A turning ring under "Local MCP servers" until the list is there, never "No MCP servers yet." first | 20 s |
| 28 | Repeated press | Click "Add server" | The dialog | 3 s |
| 29 | Repeated press | Type `qa` in "Name" | The word is there | 2 s |
| 30 | Repeated press | Type `node` in "Command" | The word is there | 2 s |
| 31 | Repeated press | Triple-click "Add server" in the dialog | One question | 10 s |
| 32 | Repeated press | Click "Cancel" | Nothing is added | 5 s |
| 33 | Session ends while idle | Set up SESSION-REVOKED | The page still shows, or "Sign in to AGI" | 75 s |
| 34 | Session ends while idle | Click the switch "Blinking cursor" | It changes: this Mac keeps it | 5 s |
| 35 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left. Words typed in the dialog before are gone | 60 s |
| 36 | Input limits | Click "Add server" | The dialog | 3 s |
| 37 | Input limits | Click "Add server" in the dialog | The browser part of the program says that "Name" must be filled in; no question comes | 3 s |
| 38 | Input limits | Type `qa two` in "Name" | The words are there | 2 s |
| 39 | Input limits | Click "Server address" | The field "Address" | 2 s |
| 40 | Input limits | Type `http://example.com/mcp` in "Address" | The words are there | 2 s |
| 41 | Input limits | Click "Add server" in the dialog | A red line in the dialog: "Use an https address, or http only on this computer." or that the name does not fit. Write which | 10 s |
| 42 | Input limits | Press Escape | The dialog closes | 2 s |
| 43 | Empty | Look at a server that came with a project | "Project" and "From a project. Review it in the Code rail before it can run.", without a switch or "Remove". BLOCKED unless a folder has one | 3 s |
| 44 | Error | Look at a server that a workspace forbids | BLOCKED: "Blocked by policy" and a red reason need a workspace rule | 2 s |
| 45 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 46 | Offline | Click the switch "Copy on select" | It changes | 5 s |
| 47 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 48 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 49 | Refresh | Set up DESK-START, then DESK-SETTINGS "Developer" | "Allow a folder to see and add MCP servers." with the folder and "Allow"; "Add server" is greyed out | 40 s |
| 50 | Refresh | Click "Allow" | A question of the program about running the CLI in the folder | 5 s |
| 51 | Refresh | Click the button that allows it in the question | The same servers and the same four terminal rows, and "Add server" can be pressed | 20 s |

### Pass

No program was added or turned on without the program's own question, and a value from "Environment" was never shown.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the name of the server and the red words.

### Reset

1. Remove "qa" if it is there, choose "Block", blinking on, copy off and "5,000 lines", Set up GATE-NORMAL.

## Flow DESK-SET-05: Storage

Covers: `settings:web/storage`, `panel:web/storage-settings`, `native-dialog:desktop/dispatcher-delete-old-archived-sessions`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, Set up DESK-SETTINGS "Storage", gate on Normal.
- State: "Coding sessions" counts the sessions of the CLI on this Mac, not only those of this test.
- Anchors: "Storage" with "What AGI keeps on this computer, and what you can clear."; "Refresh"; the heading "Clean up".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Measuring…", then one large size, a bar, six names ("Coding sessions", "Worktrees", "Web cache", "Logs", "Caches", "App data") with a size each, and "Data folder:" with a path that ends in `agi-qa-desktop` | 30 s |
| 2 | Look at the four rows of "Clean up" | "Web cache" with "Clear"; "Old logs", "Old archived sessions" and "Temporary command files" with "Delete" | 3 s |
| 3 | Click "Clear" beside "Web cache" | "Clear the web cache?" with "You stay signed in" in its words, "Clear" and "Cancel" | 3 s |
| 4 | Click "Cancel" | Nothing changes | 3 s |
| 5 | Click "Clear" beside "Web cache" | The question | 3 s |
| 6 | Click "Clear" in the question | The button turns for a moment, and "Web cache" is smaller | 20 s |
| 7 | Click "Delete" beside "Old logs" | "Delete old logs?" about files older than 7 days | 3 s |
| 8 | Click "Delete" in the question | The sizes are read again | 20 s |
| 9 | Click "Delete" beside "Temporary command files" | "Delete temporary command files?" with "Your projects are not touched." | 3 s |
| 10 | Click "Delete" in the question | The sizes are read again. While a command runs: "A command is running. Clear temporary command files after it finishes." | 20 s |
| 11 | Click "Delete" beside "Old archived sessions" | "Delete old archived sessions?" about sessions archived more than 30 days ago | 3 s |
| 12 | Click "Delete" in the question | "No session was archived more than 30 days ago." in red. When a folder is not allowed to run commands since the program started: "No session archived more than 30 days ago was found in the folders that were checked. Not checked, because commands are not allowed there:" with its name | 20 s |
| 13 | Look at a Mac with such sessions | A second question of the program, "Delete 1 coding session archived more than a month ago?" or "Delete 3 coding sessions archived more than a month ago?" with their number, "Cancel" and "Delete sessions". After "Delete sessions" a line under the rows says how many were deleted, how many could not be, and which folders were not checked. On your own sessions press only "Cancel". BLOCKED without old ones | 5 s |
| 14 | Click "Refresh" | The sizes are read again | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Reload | "Measuring…" with a turning ring until the sizes are there, never 0 first | 30 s |
| 16 | Repeated press | Rapid-click "Refresh" | The button is greyed out while it measures; the sizes show once | 30 s |
| 17 | Session ends while idle | Set up SESSION-REVOKED | The page still shows, or "Sign in to AGI" | 75 s |
| 18 | Session ends while idle | Click "Refresh" | The sizes: this Mac is measured, whoever is signed in | 30 s |
| 19 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 20 | Session ends mid-action | Click "Clear" beside "Web cache" | The question | 3 s |
| 21 | Session ends mid-action | Reload | The question is gone and nothing was cleared | 15 s |
| 22 | Input limits | Look | There is no field to fill in | 2 s |
| 23 | Empty | Look | A category with nothing in it says 0 and has no piece of the bar | 3 s |
| 24 | Error | Look | BLOCKED: "Storage use could not be measured." and "That could not be cleared." show only when the program does not answer | 2 s |
| 25 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 26 | Offline | Click "Refresh" | The sizes: no connection is needed | 30 s |
| 27 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Refresh | Set up DESK-START after quitting | Signed in, with your chats: clearing kept both | 40 s |

### Pass

Sizes were real, every delete named what is lost and asked first, and no chat, project or sign-in was touched.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the sizes before and after.

### Reset

1. Nothing to put back. Set up GATE-NORMAL.

## Flow DESK-SET-06: Needs more than this Mac

Covers: `dialog:web/remote-control-section`, `window:desktop/pairing-window-show-pairing-window`, `native-dialog:desktop/remote-control-service-confirm-phone`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop, Settings, "Capabilities", the heading "Remote Control".
- State: Remote Control is not released: the page shows only its name with "Coming soon". Everything after step 1 is BLOCKED until it is, and needs a phone and the relay.
- Anchors: "Remote Control" with "Coming soon".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Remote Control" with "Coming soon" and "Pairing a phone to follow and steer your computer is coming soon.", and no button | 5 s |
| 2 | Click "Pair a phone" | BLOCKED: "Starting…", then a window of the program "Pair a phone" with a square code to scan, a code in letters, "Copy code", "Refresh code" and "Closing this window cancels pairing.". On Free the page says "Remote Control comes with paid plans." with "Upgrade" | 15 s |
| 3 | Look at the page | BLOCKED: "Scan the code in the pairing window with Mobile on your phone." with "Cancel pairing"; an older program draws the code here with "Enlarge pairing QR code", "Refresh pairing code" and "Copy link for a browser" | 5 s |
| 4 | Look at this Mac after the phone scanned the code | BLOCKED: "Allow … to control coding sessions on this computer?" with the phone's name, the pairing code, "Cancel" and "Allow this phone" | 30 s |
| 5 | Click "Allow this phone" | BLOCKED: "Connected to" the phone, with "Disconnect phone", or "Stop Remote Control" while it is away | 15 s |
| 6 | Look at an approval that the phone answered | BLOCKED: "Allow what your phone approved in …?" with the folder, on this Mac | 10 s |
| 7 | Look on Windows and on Linux | BLOCKED, needs such a PC: commands ask "Run ls in this folder with no sandbox?" with "Run without a sandbox" where there is no sandbox, every time; computer use says that it works on macOS only; on Linux a skill cannot be recorded | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Look | The name and "Coming soon" are there with the page | 5 s |
| 9 | Repeated press | Triple-click "Coming soon" | Nothing happens | 2 s |
| 10 | Session ends while idle | Look | BLOCKED: another account on this Mac ends Remote Control | 2 s |
| 11 | Session ends mid-action | Look | BLOCKED: closing the pairing window cancels the pairing | 2 s |
| 12 | Input limits | Look | There is no field to fill in | 2 s |
| 13 | Empty | Look | No phone, no list, no empty box | 2 s |
| 14 | Error | Look | BLOCKED: a lost connection says "Connection lost. Reconnecting so your phone can pick up where it left off." | 2 s |
| 15 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 16 | Offline | Look | The same words | 2 s |
| 17 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Refresh | Reload | The same words | 15 s |

### Pass

A part that is not released says so and offers nothing that does not work.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Any button under "Remote Control" today is a FAIL: write its words.

### Reset

1. Set up GATE-NORMAL and close Settings.
