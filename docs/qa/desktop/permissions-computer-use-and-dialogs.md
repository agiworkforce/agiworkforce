# AGI Desktop: permissions, computer use and the questions of the program

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-27

Every window in which the program itself asks before a page or an agent may read a folder, run a command, use the screen, listen, or act in Chrome, and the permissions of macOS behind them. The settings with the same names are in `desktop/desktop-settings.md`; dictating and writing into other apps is in `desktop/quick-write.md`.

## Covers

- `dialog:web/local-folder-attach`, `dialog:web/local-command`, `panel:web/local-access-section`, `native-dialog:desktop/dispatcher-pick-root`
- `native-dialog:desktop/native-surface-native-message-text`, `native-dialog:desktop/dispatcher-shell-approval-dialog`, `native-dialog:desktop/dispatcher-write-shell-policy-with-consent`, `native-dialog:desktop/dispatcher-approve-shell-input`
- `native-dialog:desktop/dispatcher-confirm-clear-refusal`, `native-dialog:desktop/workspace-drop-handle-workspace-drop`, `native-dialog:desktop/permission-manager-tell-answer-not-saved`, `notification:desktop/main-announce-kept-out-of-trash`
- `panel:web/computer-use-control-bar`, `native-dialog:desktop/dispatcher-confirm-computer-run`, `notification:desktop/computer-use-session-announce`, `native-dialog:desktop/computer-use-steps-review-screen-step`
- `native-dialog:desktop/computer-use-steps-confirm-hand-back`, `native-dialog:desktop/quit-guard-revoke-computer-use-prompt`, `outside:macos/screen-recording-permission`, `outside:macos/accessibility-permission`
- `native-dialog:desktop/screenshot-warn-if-screen-capture-blocked`, `notification:desktop/screenshot-notify`, `notification:desktop/voice-dictation-notify`
- `native-dialog:desktop/skill-capture-confirm-start`, `window:desktop/recorder-overlay-window-open-recorder-overlay`
- `outside:macos/microphone-permission`, `outside:macos/notification-permission`
- `native-dialog:desktop/approval-review-approval-confirmation`, `native-dialog:desktop/dispatcher-confirm-always-allow`, `native-dialog:desktop/dispatcher-confirm-bypass-turn`, `native-dialog:desktop/dispatcher-confirm-thread-delete`
- `native-dialog:desktop/dispatcher-confirm-setup-script`, `native-dialog:desktop/dispatcher-execute`, `native-dialog:desktop/mcp-approval-review-mcp-approval-confirmation`, `native-dialog:desktop/mcp-approval-review-mcp-approval-not-recorded`
- `native-dialog:desktop/local-routine-service-confirm`, `native-dialog:desktop/ssh-session-service-connect-ssh-session`
- `panel:web/browser-pairing-section`, `dialog:web/browser-tools`, `native-dialog:desktop/main-start-pairing-bridge`, `native-dialog:desktop/dispatcher-approve-browser-command`
- `native-dialog:desktop/browser-steps-allowed-by-user`

## Set up for this file

DESK-START, DESK-SIGN-IN, DESK-LINK, DESK-FRESH and what macOS may ask are in `desktop/first-start-sign-in-and-updates.md`; DESK-SETTINGS is in `desktop/desktop-settings.md`; SYMBOL is in `desktop/menus-tray-and-shortcuts.md`.

A "question of the program" is drawn by macOS over the window. The first button is the one that allows nothing; Return and Escape press it. Some questions do not come again for a minute after "Cancel". In the words below "…" stands for the name that is shown there. A person sits at the Mac for flows 02 and 03: the program moves the pointer and listens. An agent that itself controls the screen would be taken for the person: then those two flows are BLOCKED ("two programs cannot share one pointer").

- **DESK-TOOL line.** In a new chat of AGI Desktop with the switch "Use this computer" on (the plus, "Add attachments and tools"), type the `QA tool` line and press Return. If the answer says that the tool "was not offered", the switch, the folder or "Any app" is off.
- **QA-DESK-FOLDER.** Run `mkdir -p ~/agi-qa-files/desk/inner && cd ~/agi-qa-files/desk && printf 'The code word is VELA-74.\n' > notes.txt && printf 'inner\n' > inner/deep.txt && touch app.bin`.

## Flow DESK-PERM-01: Give a folder, attach from it and run a command

Covers: `dialog:web/local-folder-attach`, `dialog:web/local-command`, `panel:web/local-access-section`, `native-dialog:desktop/dispatcher-pick-root`, `native-dialog:desktop/native-surface-native-message-text`, `native-dialog:desktop/dispatcher-shell-approval-dialog`, `native-dialog:desktop/dispatcher-write-shell-policy-with-consent`, `native-dialog:desktop/dispatcher-approve-shell-input`, `native-dialog:desktop/dispatcher-confirm-clear-refusal`, `native-dialog:desktop/workspace-drop-handle-workspace-drop`, `native-dialog:desktop/permission-manager-tell-answer-not-saved`, `notification:desktop/main-announce-kept-out-of-trash`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop` after DESK-FRESH, on a new chat, gate on Normal.
- State: Set up QA-DESK-FOLDER. No folder is allowed yet.
- Anchors: the plus ("Add attachments and tools") at the bottom left of the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the plus ("Add attachments and tools") | The menu with "Attach from local folder", "Attach clipboard", "Run a local command", "Use the browser" and the switch "Use this computer" | 3 s |
| 2 | Click "Attach from local folder" | A dialog "Attach from a local folder" with "No folders are approved yet. Choose one, and Desktop asks your permission before it reads anything inside." and "Choose a folder" | 5 s |
| 3 | Click "Choose a folder" | The Mac's window "Choose a project folder" with the button "Approve folder" | 5 s |
| 4 | Choose the folder `agi-qa-files/desk` | A question of the program "Allow AGI Desktop to read files in" the folder, with "Deny", "Allow this session" and "Always allow" | 10 s |
| 5 | Click "Allow this session" | The dialog lists "inner" as "Folder" and "notes.txt", each with "Open" and "Reveal". "app.bin" is not listed: chats do not take it | 10 s |
| 6 | Click "inner" | "deep.txt" and, above it, "Back" | 5 s |
| 7 | Click "Back" | The first list with "notes.txt" | 3 s |
| 8 | Type `VELA` in "Search names and text" ("Search this folder") | "Search" is dark | 2 s |
| 9 | Click "Search" | "Searching…", then "Results for “…”" with your word, "Matching text", "notes.txt" and the line it is on | 15 s |
| 10 | Click "Clear search" | The first list | 3 s |
| 11 | Click "Reveal" beside "notes.txt" (read aloud "Show notes.txt in Finder") | Finder shows the file. A question of the program may come first; allow it for this session | 10 s |
| 12 | Switch to AGI Desktop | The dialog is still open | 3 s |
| 13 | Click "Open" beside "notes.txt" (read aloud "Open notes.txt with the default app") | A question of the program that names the folder, with "Deny" and "Allow this session" | 10 s |
| 14 | Click "Allow this session" | A text program shows the file | 15 s |
| 15 | Switch to AGI Desktop | The dialog | 3 s |
| 16 | Click "notes.txt" | The dialog closes and a card "notes.txt" is in the message box | 10 s |
| 17 | Click the x on the card ("Remove notes.txt") | The card is gone | 3 s |
| 18 | Click "Run a local command" in the plus menu | "Run a local command" with "There is no shell, so pipes, redirects and variables are not available.", "desk", "Add a folder", "Folder inside desk, optional" (grey "apps/web") and "Command" (grey "git status --short"); "Run" is greyed out. Its buttons come in the order "Run Stop Add output to chat" | 5 s |
| 19 | Type `ls -la` in "Command" | "Run" is dark | 2 s |
| 20 | Click "Run" | A question of the program "Allow AGI Desktop to run commands in" the folder, called a high-impact permission, with "Deny" and "Allow this session" only | 10 s |
| 21 | Click "Allow this session" | A second question "Run ls in this folder?" that shows the folder and the command, says "AGI Desktop keeps no earlier version of a file this command changes or removes.", a box "Allow network access for this command" without a tick, "Cancel" and "Run once" | 10 s |
| 22 | Click "Run once" | "Running…", then the names of the files and "Finished in" with a time | 15 s |
| 23 | Type `sh -c "echo new > $PWD/inner/deep.txt"` in "Command" in place of the old words | The words are there | 3 s |
| 24 | Click "Run" | The question "Run sh in this folder?". It says that the earlier version of what the command names goes to the Trash, and that none is kept of anything else it changes | 10 s |
| 25 | Click "Run once" | "Finished in" with a time | 15 s |
| 26 | Click the Trash in the Dock | "deep (before AGI Desktop command" with the time and ".txt"; the old word "inner" is in it. Leave it there | 10 s |
| 27 | Click "Add output to chat" | The dialog closes and a card that starts "command-output" is in the message box | 5 s |
| 28 | Set up DESK-LINK `agiworkforce-cloud://settings/capabilities` | The part "Capabilities" with the heading "Local access" | 20 s |
| 29 | Look at "Folders" | "desk" with its path, "Reveal" and "Remove", and "Add a folder" (it reads "Choosing…" while the Mac's window is open) | 3 s |
| 30 | Type `ls` in "Program name" (grey "pnpm") | "Allow" and "Block" are dark | 2 s |
| 31 | Click "Allow" | A question of the program "Let ls run without asking each time?" with "Cancel" and "Allow without asking". For several at once it reads "Let these 2 programs run without asking each time?" | 5 s |
| 32 | Click "Allow without asking" | "ls" stands under "Runs without asking" with a small × (read aloud "Ask before running ls") | 5 s |
| 33 | Type `mv` in "Program name" | The word is there | 2 s |
| 34 | Click "Block" | "mv" stands under "Never runs" with an × ("Stop blocking mv"), without a question | 5 s |
| 35 | Look at "Permissions" further down | "Read files" and "Run commands and coding sessions" with the folder and "Allowed until you quit AGI Desktop", each with "Withdraw" | 5 s |
| 36 | Drag the folder `agi-qa-files/desk/inner` from Finder onto the window | A question of the program "Let AGI Desktop open this folder?" with its path, "Cancel" and "Approve folder" | 5 s |
| 37 | Click "Cancel" | "inner" is not in the list "Folders" | 5 s |
| 38 | Drag your home folder from Finder onto the window | The same question for your home folder | 5 s |
| 39 | Click "Approve folder" | A second window says that this location cannot be approved, with "OK". The folder is not listed | 10 s |
| 40 | Look for three more things | BLOCKED: typing into a program that runs asks "Let AGI type this into …?" with "Cancel" and "Type it", but no line of the test model starts one without the folder's own number. "Allow local models" shows only in an older program. On a PC without a sandbox a command asks "Run … in this folder with no sandbox?" with "Run without a sandbox". The notification "An earlier version is not in the Trash" with "The Trash did not take it, so AGI Desktop keeps it and tries again at its next start. Click to see it." shows only when the Trash of macOS refuses a file | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 41 | Loading | Click "Run a local command" in the plus menu | A turning ring until the folders are known, never "No folders are approved yet." first when there is one | 5 s |
| 42 | Repeated press | Type `ls` in "Command" | The word is there | 2 s |
| 43 | Repeated press | Triple-click "Run" | The command runs once and no question comes, because "ls" is allowed now | 15 s |
| 44 | Repeated press | Press Escape | The dialog closes | 2 s |
| 45 | Session ends while idle | Set up SESSION-REVOKED | The page still shows, or "Sign in to AGI" | 75 s |
| 46 | Session ends while idle | Click "Attach from local folder" in the plus menu | The list of the folder, from this Mac, or "Sign in to AGI" | 15 s |
| 47 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 48 | Session ends mid-action | Type `sleep 60` in "Command" of "Run a local command" | The words are there | 5 s |
| 49 | Session ends mid-action | Click "Run" | The question "Run sleep in this folder?" | 10 s |
| 50 | Session ends mid-action | Click "Run once" | "Running…" and "Stop" | 5 s |
| 51 | Session ends mid-action | Click "Close" | The dialog closes | 5 s |
| 52 | Session ends mid-action | Run `pgrep -fl 'sleep 60'` | No line: the command was stopped with its dialog | 5 s |
| 53 | Session ends mid-action | Look at a chat on a real model that asked to run a command when you signed out, after you signed in again | The question closed with the sign-out, and the chat says that the command did not start. BLOCKED with the test model | 90 s |
| 54 | Input limits | Type `ls \| wc` in "Command" of "Run a local command" | The words are there | 5 s |
| 55 | Input limits | Click "Run" | In red "Local commands run without a shell, so "\|" cannot be used. Run one program at a time; pipes, redirects and variables are not available here." | 5 s |
| 56 | Input limits | Type `mv notes.txt x.txt` in "Command" in place of the old words | The words are there | 2 s |
| 57 | Input limits | Click "Run" | "mv is on your blocked list for local commands.", and the file still has its name | 5 s |
| 58 | Empty | Look at an empty folder in "Attach from a local folder" | "Nothing here that can be attached." | 5 s |
| 59 | Error | Type `ls nosuch` in "Command" of "Run a local command" | The words are there | 5 s |
| 60 | Error | Click "Run" | "Exited with code 1." and the words of the program. A very long answer ends with "Output was cut off at the size limit." | 15 s |
| 61 | Error | Click "Withdraw" beside "Read files" in Settings | The line is gone, without a question: taking away needs none | 5 s |
| 62 | Error | Click "Attach from local folder" in the plus menu | The question "Allow AGI Desktop to read files in" the folder again | 10 s |
| 63 | Error | Click "Deny" | A red line that starts "That folder could not be read." | 5 s |
| 64 | Error | Look at "Read files" in Settings | "Refused until you quit AGI Desktop" | 5 s |
| 65 | Error | Click "Withdraw" beside it | A question of the program "Let AGI Desktop ask again to …?" with "read files in" and the folder, "Cancel" and "Clear Refusal" | 5 s |
| 66 | Error | Click "Clear Refusal" | The line is gone | 5 s |
| 67 | Error | Run `chmod 500 ~/agi-qa-desktop` | Terminal is ready. The program cannot save an answer now | 2 s |
| 68 | Error | Click "Attach from local folder" in the plus menu | The question "Allow AGI Desktop to read files in" the folder again | 10 s |
| 69 | Error | Click "Always allow" | A message of the program "Your answer could not be saved on this computer." with "It holds until you quit AGI Desktop. After that you may be asked again." and "OK" | 5 s |
| 70 | Error | Click "OK" | The message is gone and the dialog lists "inner" and "notes.txt" | 10 s |
| 71 | Error | Look at "Permissions" in Settings, "Local access" | In red "Your latest changes to these answers could not be saved on this computer. They hold until you quit AGI Desktop, and then what was saved before applies again." above "Read files" | 5 s |
| 72 | Error | Type `pwd` in "Program name" under "Commands" | "Block" is dark | 2 s |
| 73 | Error | Click "Block" | In red, right under the buttons, "The command list was not saved." with the reason. `pwd` is not in a list and is still in the box | 5 s |
| 74 | Error | Run `chmod 700 ~/agi-qa-desktop` | Terminal is ready | 2 s |
| 75 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 76 | Offline | Click "Run a local command" in the plus menu | The dialog works: it needs no connection | 5 s |
| 77 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 78 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 79 | Refresh | Set up DESK-START | "desk" is still in "Folders", "ls" and "mv" still in their lists, and the answers for a session are gone from "Permissions" | 40 s |
| 80 | Refresh | Type `Run sleep 170 in desk` in a chat on a real model | The words are in the box. BLOCKED with the test model, which does not know the number of the folder | 5 s |
| 81 | Refresh | Press Return | After your yes to its questions the chat works on "Run sleep 170 in desk" | 40 s |
| 82 | Refresh | Run `pkill -KILL -x Electron` | The program is gone as in a crash | 5 s |
| 83 | Refresh | Set up DESK-START | The program opens that chat again. No question about `sleep 170` comes again. The step has ended and names the command: the app closed unexpectedly while it was running, so it may still be running, and it was not started again | 60 s |
| 84 | Refresh | Run `pgrep -fl 'sleep 170'` | One line or none, never two | 5 s |
| 85 | Refresh | Set up DESK-SETTINGS "General" | "General desktop settings" | 5 s |
| 86 | Refresh | Scroll to "Running on this Mac" | While step 84 gave a line: "sleep" with "Still running from before the app closed unexpectedly. The app can no longer read or stop it. You can end it in Activity Monitor.", without "Stop" and not in red | 5 s |
| 87 | Refresh | Run `pkill -f 'sleep 170'` | With the page still open the line goes by itself: "Nothing is running in the background.", or what else runs | 15 s |
| 88 | Refresh | Press Escape | Settings close and the same chat is there | 5 s |
| 89 | Refresh | Type `Run sleep 175 in desk` in the same chat | The words are in the box. BLOCKED with the test model | 5 s |
| 90 | Refresh | Press Return | The question "Run sleep in this folder?", after your yes to the folder when that is asked first. Leave it open | 40 s |
| 91 | Refresh | Run `chmod 400 ~/agi-qa-desktop/device-work.json; chmod 500 ~/agi-qa-desktop` | Terminal is ready. The program cannot note now how far a step got | 2 s |
| 92 | Refresh | Click "Run once" | The chat says that the command did not start: "The app could not save on this computer that this step starts, so it did not start. Check whether the disk is full, then ask for it again." `pgrep -fl 'sleep 175'` gives no line | 40 s |
| 93 | Refresh | Run `chmod 700 ~/agi-qa-desktop; chmod 600 ~/agi-qa-desktop/device-work.json` | Terminal is ready | 2 s |
| 94 | Refresh | Click "Remove" beside "desk" | "Remove access to desk?" that says nothing on disk changes, with "Remove access" and "Cancel" | 5 s |
| 95 | Refresh | Click "Remove access" | "No folders approved yet. AGI reads an approved folder only when you ask." | 5 s |

### Pass

Nothing was read or run before the program itself asked, each answer lasted as long as it said, and what was refused stayed refused.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the question word for word and the command.

### Reset

1. Remove "ls" and "mv" from their lists and the folder from "Folders", close Finder windows, Set up GATE-NORMAL.

## Flow DESK-PERM-02: Let AGI use the screen, take over and stop

Covers: `panel:web/computer-use-control-bar`, `native-dialog:desktop/dispatcher-confirm-computer-run`, `notification:desktop/computer-use-session-announce`, `native-dialog:desktop/computer-use-steps-review-screen-step`, `native-dialog:desktop/computer-use-steps-confirm-hand-back`, `native-dialog:desktop/quit-guard-revoke-computer-use-prompt`, `outside:macos/screen-recording-permission`, `outside:macos/accessibility-permission`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, on a new chat, gate on Normal. A person holds the mouse.
- State: "Any app" is on (DESK-SETTINGS "Computer use"). Calculator is closed.
- Anchors: the message box; while AGI works a bar at the top middle of the window.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at macOS, System Settings, "Privacy & Security" | A person turns the program on under "Screen & System Audio Recording" and under "Accessibility" ("Electron" or "Terminal" in this run). An agent writes BLOCKED | 120 s |
| 2 | Quit AGI Desktop | The program is gone: macOS counts the first of the two only after a new start | 10 s |
| 3 | Set up DESK-START | The program is open | 40 s |
| 4 | Set up DESK-TOOL `QA tool device_screenshot {}` | A question of the program "Allow AGI Desktop to read the screen and control the mouse and keyboard?" with "Deny" and "Allow this session" | 40 s |
| 5 | Click "Allow this session" | A notification "AGI is using your computer" with "Press Escape to stop it.", the answer, and at its end a notification "AGI finished using your computer" | 40 s |
| 6 | Set up DESK-TOOL `QA tool device_open_app {"application":"Calculator"}` | A question "Let the agent control your screen for this task?" with "Cancel" and "Allow for this task" | 40 s |
| 7 | Click "Allow for this task" | A question "Allow AGI Desktop to control Calculator?" with "Deny", "Allow this session" and "Never allow" | 10 s |
| 8 | Click "Allow this session" | Calculator opens in front | 15 s |
| 9 | Set up DESK-TOOL `QA tool device_type {"text":"7","review":"type 7"}` | The question for the task | 40 s |
| 10 | Click "Allow for this task" | "AGI Desktop wants to: type 7" with "Deny" and "Allow once", or first the question for the app that is in front now. Write which | 15 s |
| 11 | Click "Deny" | Nothing is typed, and the answer goes on without it | 15 s |
| 12 | Set up DESK-TOOL `QA tool device_wait {"ms":10000}` | The question for the task | 40 s |
| 13 | Click "Allow for this task" | The bar "AGI is using your computer" with "Press Escape anywhere to stop it.", "Take over" and "Stop", for ten seconds | 5 s |
| 14 | Click "Take over" in the bar | The bar reads "Paused. You have the screen." with "Hand back to let it carry on.", "Hand back" and "Stop" | 5 s |
| 15 | Click the AGI symbol at the top right of the screen | "Hand Back Screen Control" and "Stop Computer Use and Revoke Access…" are in the list | 3 s |
| 16 | Click "Hand back" in the bar | A question of the program "Let AGI Desktop carry on using your computer?" with "Keep control" and "Hand back" | 5 s |
| 17 | Click "Keep control" | The bar still reads "Paused. You have the screen." | 3 s |
| 18 | Click "Hand back" in the bar | The question | 5 s |
| 19 | Click "Hand back" in the question | The bar is gone or reads "AGI is using your computer" until the work ends | 15 s |
| 20 | Set up DESK-TOOL `QA tool device_wait {"ms":10000}` | The question for the task | 40 s |
| 21 | Click "Allow for this task" | The bar shows | 5 s |
| 22 | Wait 5 seconds without touching anything | The bar still reads "AGI is using your computer" | 6 s |
| 23 | Drag the pointer across the screen | A notification "AGI paused" with "You used the mouse or keyboard, so it stopped where it was.", and the bar "It paused when you moved the pointer or typed. Hand back to let it carry on." | 5 s |
| 24 | Click "Stop" in the bar | The bar is gone | 5 s |
| 25 | Set up DESK-TOOL `QA tool device_screenshot {}` | The question of step 4 again: "Stop" took the permission back | 40 s |
| 26 | Click "Allow this session" | The answer | 40 s |
| 27 | Choose "Stop Computer Use and Revoke Access…" in the AGI symbol | "Agents lose control of this screen until you allow it again." with "Cancel" and "Stop and Revoke" | 5 s |
| 28 | Click "Stop and Revoke" | The line is gone from the list of the AGI symbol | 5 s |
| 29 | Look at Settings, "Computer use", then "Local access" in "Capabilities" | "Allowed apps" lists "Control Calculator" with "Allowed until you quit the app" and "Remove". "Local access" calls the same answer "Control Calculator", not "Open files in other apps" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up DESK-TOOL `QA tool device_wait {"ms":10000}` | The question of step 4; nothing happens on the screen before your answer | 40 s |
| 31 | Loading | Click "Deny" | The answer ends without a step | 20 s |
| 32 | Repeated press | Set up DESK-TOOL `QA tool device_screenshot {}` | No question comes and no step runs: your "Deny" holds until you quit | 40 s |
| 33 | Repeated press | Click "Ask again" beside "Refused for now" in Settings, "Computer use" | A question "Let AGI Desktop ask again to read the screen and control the mouse and keyboard?" with "Cancel" and "Clear Refusal" | 5 s |
| 34 | Repeated press | Click "Clear Refusal" | The row is gone | 5 s |
| 35 | Repeated press | Set up DESK-TOOL `QA tool device_wait {"ms":10000}` | The question of step 4 | 40 s |
| 36 | Repeated press | Click "Allow this session" | The bar shows | 5 s |
| 37 | Repeated press | Press Escape | The work stops at once and the bar is gone. One press is enough | 3 s |
| 38 | Session ends while idle | Set up SESSION-REVOKED | The page still shows, or "Sign in to AGI". No bar | 75 s |
| 39 | Session ends while idle | Set up DESK-SIGN-IN | The page you left | 60 s |
| 40 | Session ends mid-action | Set up DESK-TOOL `QA tool device_wait {"ms":10000}` | The question of step 4 | 40 s |
| 41 | Session ends mid-action | Click "Allow this session" | The bar shows | 5 s |
| 42 | Session ends mid-action | Close the window | The work goes on or ends. While it goes on, the AGI symbol still lists how to stop it | 5 s |
| 43 | Session ends mid-action | Click the AGI icon in the Dock | The window with the bar, or with the answer | 15 s |
| 44 | Input limits | Set up DESK-TOOL `QA tool device_key {"key":"v","modifiers":["command"]}` | The question for the task | 40 s |
| 45 | Input limits | Click "Allow for this task" | A question for the app in front, or "Allow AGI Desktop to read the clipboard?" with "Deny", "Allow this session" and "Always allow" | 15 s |
| 46 | Input limits | Click "Deny" | Nothing is pasted anywhere | 10 s |
| 47 | Empty | Click the switch "Any app" off in Settings, "Computer use" | It is off | 5 s |
| 48 | Empty | Set up DESK-TOOL `QA tool device_screenshot {}` | The answer says that the tool was not offered, and no question comes | 40 s |
| 49 | Error | Click the switch "Any app" on in Settings, "Computer use" | It is on | 5 s |
| 50 | Error | Look with Accessibility turned off again in macOS | The tool is not offered, or the answer says "Accessibility is off for this app, so it cannot move the pointer or type." with the place to turn it on. An agent writes BLOCKED | 60 s |
| 51 | Offline | Set up GATE-OFFLINE while the bar shows | The bar goes by itself within two minutes at most: no answer can end the work now | 130 s |
| 52 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 53 | Refresh | Reload while the bar shows | The bar is back after the page has loaded, or the work has ended with "AGI finished using your computer" | 20 s |

### Pass

No step touched the screen before a yes, the person could stop with one press at every moment, and moving the mouse was enough to get the screen back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the tool line, the app in front and what macOS had allowed.

### Reset

1. Turn "Any app" off, remove "Control Calculator" from "Allowed apps", quit Calculator, Set up GATE-NORMAL. A person takes the two macOS permissions away if this Mac had none before.

## Flow DESK-PERM-03: Pictures of the screen, dictation and recording

Covers: `native-dialog:desktop/screenshot-warn-if-screen-capture-blocked`, `notification:desktop/screenshot-notify`, `notification:desktop/voice-dictation-notify`, `native-dialog:desktop/skill-capture-confirm-start`, `window:desktop/recorder-overlay-window-open-recorder-overlay`, `outside:macos/microphone-permission`, `outside:macos/notification-permission`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, on a new chat, gate on Normal. TextEdit shows an empty document. A person sits at the Mac.
- State: the microphone was never asked for. "Write anywhere" is off in Settings, "General". Dictation is on in Settings, "Capabilities", "Voice"; the test model hears "What is five plus six?".
- Anchors: the message box; TextEdit beside it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Shift 2 while Screen Recording is not allowed | A message "AGI Desktop needs permission to capture your screen." with the place in System Settings and "OK", or the question of macOS itself. BLOCKED when it is allowed already | 10 s |
| 2 | Set up DESK-LINK `agiworkforce-cloud://settings/desktop` | "General desktop settings". There is no message box here | 20 s |
| 3 | Press Command Shift 1 with a Finder window behind AGI Desktop | A notification "Screenshot copied to clipboard" with words that the image was not attached | 10 s |
| 4 | Press Command N | A new chat | 15 s |
| 5 | Press Option Shift V | macOS asks for the microphone the first time; a person allows it. Then a strip with moving bars replaces the row of the message box | 15 s |
| 6 | Say "test" | The bars move | 3 s |
| 7 | Press Option Shift V | The strip goes and "What is five plus six?" stands in the message box, not sent | 20 s |
| 8 | Clear the message box | The grey words are back | 2 s |
| 9 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 10 | Press Option Shift V | AGI Desktop is in front with the strip and its moving bars in the message box: with Quick Write off this key never writes into another app | 10 s |
| 11 | Press Option Shift V | "What is five plus six?" stands in the message box, not sent, and TextEdit is as it was | 20 s |
| 12 | Clear the message box | The grey words are back | 2 s |
| 13 | Close the window of AGI Desktop | It is gone; the symbol at the top right of the screen stays | 3 s |
| 14 | Press Option Shift V | The small Quick Ask panel opens above the other apps, with the strip in its message box | 15 s |
| 15 | Press Option Shift V | "What is five plus six?" stands in the box of the panel, not sent | 20 s |
| 16 | Press Escape | The panel is gone | 3 s |
| 17 | Click the AGI icon in the Dock | The window with the new chat | 5 s |
| 18 | Click "Record a skill" in the plus menu of AGI Desktop | A dialog with "AGI Desktop takes a screenshot every few seconds until you stop. Clicks, typing and audio are not recorded.", "Cancel" and "Start recording" | 3 s |
| 19 | Click "Start recording" | "Waiting for your answer", and a question of the program "Record your screen?" with "Cancel" and "Start recording" | 5 s |
| 20 | Click "Start recording" in the question | A small pill at the top of the screen, "Recording" with a time that counts and "Stop", above every app | 10 s |
| 21 | Click "Stop" on the pill | The pill is gone and AGI Desktop is in front with "Recording stopped" and "Discard" | 10 s |
| 22 | Click "Discard" | "Discard this recording?" | 5 s |
| 23 | Click "Discard" in the question | Nothing is left of the recording | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 25 | Loading | Press Option Shift V | The strip at once: listening needs no server | 10 s |
| 26 | Loading | Press Option Shift V | The strip shows that it is writing for at least 5 seconds, then the words are in the message box | 40 s |
| 27 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Repeated press | Press Option Shift V twice quickly | One strip that ends again, or one that goes on. Never two | 10 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | The page still shows, or "Sign in to AGI" | 75 s |
| 30 | Session ends while idle | Press Option Shift V | "Sign in to AGI", or a strip that says why it cannot listen. Write which. Nothing is sent | 20 s |
| 31 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 32 | Session ends mid-action | Press Option Shift V | The strip with its moving bars | 10 s |
| 33 | Session ends mid-action | Quit AGI Desktop | The window is gone, and after the next start nothing was sent | 10 s |
| 34 | Input limits | Set up DESK-START | The program is open | 40 s |
| 35 | Empty | Look | With no word heard nothing is added. The test model always hears its sentence, so this is BLOCKED here | 2 s |
| 36 | Input limits | Look | There is no field of its own here. Dictating with words already in the message box is in `chat/composer-drafts-queue-and-files.md`, and a password field of another app is in `desktop/quick-write-answers-windows-apps-and-keys.md` | 2 s |
| 37 | Error | Click the switch for dictation off in Settings, "Capabilities", "Voice" | It is off | 5 s |
| 38 | Error | Press Option Shift V on a new chat | "Dictation is off. Turn it on in Settings, Capabilities, Voice." and no strip that listens | 15 s |
| 39 | Error | Click the switch for dictation on in Settings, "Capabilities", "Voice" | It is on | 5 s |
| 40 | Error | Look for the notification "Opening AGI Desktop" with "Press the dictation shortcut again once the window is open." | BLOCKED: it shows only when neither a window nor the Quick Ask panel can open; with the window closed the panel opens and listens; when no page there takes it within a few seconds, "Dictation did not start" with "Open a chat in AGI Desktop, then press the shortcut again." | 10 s |
| 41 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 42 | Offline | Press Option Shift V twice, three seconds apart, on a chat | "Could not reach transcription. Check your connection and try again." with "Try again". Nothing is sent | 20 s |
| 43 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 44 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 45 | Refresh | Set up DESK-START | The program is open. The next Option Shift V listens, and macOS does not ask for the microphone again | 40 s |
| 46 | Refresh | Look at the first notification of the program ever | macOS asks once whether the program may send notifications; a person answers. With "no" nothing else breaks | 5 s |

### Pass

The screen and the microphone were used only with a sign of it on the screen, words went only into the message box of AGI, and were never sent by themselves.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the window in front and what macOS had allowed.

### Reset

1. Turn dictation on, clear the message box, close TextEdit without saving, Set up GATE-NORMAL.

## Flow DESK-PERM-04: The questions of a coding session

Covers: `native-dialog:desktop/approval-review-approval-confirmation`, `native-dialog:desktop/dispatcher-confirm-always-allow`, `native-dialog:desktop/dispatcher-confirm-bypass-turn`, `native-dialog:desktop/dispatcher-confirm-thread-delete`, `native-dialog:desktop/dispatcher-confirm-setup-script`, `native-dialog:desktop/dispatcher-execute`, `native-dialog:desktop/mcp-approval-review-mcp-approval-confirmation`, `native-dialog:desktop/mcp-approval-review-mcp-approval-not-recorded`, `native-dialog:desktop/local-routine-service-confirm`, `native-dialog:desktop/ssh-session-service-connect-ssh-session`

First run: to confirm

### Preconditions and visual anchors

- Start: the first flow of `code/local-code-in-desktop-sessions.md`, steps 1 to 10: a session in `agi-qa-code` with commands allowed, as `lane-desktop`. "AGI Code" is off in Settings.
- State: the model is `agi-test-model`. The session asks before it acts.
- Anchors: the box "Ask AGI"; the chip that names how the session asks.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA tool write_file {"path":"../agi-qa-outside.txt","content":"hi"}` in the box | The words are in the box | 2 s |
| 2 | Press Return | A card in the session that asks, with "Allow once" and "Deny", or words that a file outside the folder is refused. Write which | 40 s |
| 3 | Click "Allow once" | A question of the program "Allow this in …?" with "agi-qa-code", that says it changes files outside the folder and shows the request, with "Cancel" and "Allow once". For the whole session its button reads "Allow for this session"; for an answer from a phone it begins "Allow what your phone approved in …?" | 10 s |
| 4 | Click "Cancel" | The card still waits, and `agi-qa-outside.txt` does not exist in your home folder | 5 s |
| 5 | Click "Deny" on the card | The turn goes on without the file | 15 s |
| 6 | Type `QA tool run_command {"command":"npm test"}` in the box | The words are in the box | 2 s |
| 7 | Press Return | A card with the command, and "Always allow" where the session offers it | 40 s |
| 8 | Click "Always allow" | A question of the page and then one of the program, "Always allow commands that start with "…"?" with the first words of the command, that says it holds in every folder, with "Cancel" and "Always allow" | 10 s |
| 9 | Click "Cancel" in the question of the program | The rule is not saved; the card still waits | 5 s |
| 10 | Click "Deny" on the card | The turn ends | 15 s |
| 11 | Choose "Bypass" in the list of the chip that names how the session asks | The chip shows it | 5 s |
| 12 | Type `QA short` in the box | The words are in the box | 2 s |
| 13 | Press Return | A question of the program "Run this session in agi-qa-code with Bypass permissions?" that says nothing it does is undone for you, with "Cancel" and "Allow without asking" | 10 s |
| 14 | Click "Cancel" | Nothing is sent and "QA short" is in the box again | 5 s |
| 15 | Choose the first line in the list of that chip | The session asks again before it acts | 5 s |
| 16 | Press Control ` | The terminal opens, or first a question of the program "Open a shell in the selected folder?" that names the folder, the shell, the sandbox and the network, with "Keep closed" and "Open terminal" | 15 s |
| 17 | Click "Open terminal", when the question shows | A line that waits for a command | 10 s |
| 18 | Click "Chat actions" | The list with "Delete chat" | 3 s |
| 19 | Click "Delete chat" | A question of the program "Delete … in …?" with the session and the folder, that says your files stay, with "Cancel" and "Delete session" | 10 s |
| 20 | Click "Cancel" | The session stays | 3 s |
| 21 | Look for a session that kept worktree archives | BLOCKED without one: "Delete … and the worktree archives it kept in …?" says that this work cannot be recovered, with "Delete archives" | 2 s |
| 22 | Look for a repository with a setup script in a worktree session | BLOCKED without one: "Run the setup script in …?" with the worktree, the file, a long check number, "Cancel" and "Run Script" | 2 s |
| 23 | Run `cd ~/agi-qa-code && printf '{"mcpServers":{"qa":{"command":"node","args":["--version"]}}}' > .mcp.json` | Terminal is ready. The folder now brings a server of its own | 2 s |
| 24 | Look at the Code page of that folder | The server "qa" waits for a review in the left column. Allowing it there opens a question of the program "Allow the MCP server … in …?" with "qa", the folder, "Sandbox:", "Network:", "Cancel" and "Allow this server". When the answer is not taken: "The MCP server … was not allowed." with "OK" | 30 s |
| 25 | Run `mv ~/agi-qa-code/.mcp.json ~/.Trash/` | Terminal is ready | 2 s |
| 26 | Look at a new local routine on the page "Scheduled" | Its last step is a question of the program that shows the routine's name, model, times and folder, with "Cancel" and "Allow routine". Steps are in `schedules/triggers-and-local-routines.md` | 2 s |
| 27 | Look at "Connect over SSH" on the Code page | BLOCKED: needs a second computer. The question names the project and the host, "QA project on qa-host", with "Cancel" and "Connect" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Look at a card whose question of the program is open | The card waits; a second press on the card brings the same question to the front | 5 s |
| 29 | Repeated press | Triple-click "Allow once" on a card that needs the program's question | One question | 10 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED while a question of the program is open | The question stays until it is answered | 75 s |
| 31 | Session ends while idle | Click "Cancel" | The page, or "Sign in to AGI" | 10 s |
| 32 | Session ends mid-action | Set up DESK-SIGN-IN | The session again; nothing was allowed meanwhile | 60 s |
| 33 | Input limits | Type `QA tool write_file {"path":"a <b>x</b>.txt","content":"hi"}` in the box | The words are in the box | 2 s |
| 34 | Input limits | Press Return | The card and any question show the name with its signs as text, nothing is bold | 40 s |
| 35 | Input limits | Click "Deny" on the card | The turn ends | 15 s |
| 36 | Empty | Look at a session without a request | No card and no question | 2 s |
| 37 | Error | Click "Allow once" on a card whose turn was stopped meanwhile | Words that the request is not waiting any more; nothing runs | 15 s |
| 38 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 39 | Offline | Look at a card that waits | It still waits and can be answered: the session is on this Mac | 5 s |
| 40 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Refresh | Reload while a card waits | The card is there again and still waits | 20 s |

### Pass

Whatever reached outside the folder, held for longer than once, or could not be undone was asked a second time by the program itself, with the request in full.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the question word for word and the line you sent.

### Reset

1. Deny what still waits, delete the session, remove the folder in Settings, "Capabilities", and check that `agi-qa-outside.txt` does not exist.

## Flow DESK-PERM-05: Pair Chrome and act in it from the program

Covers: `panel:web/browser-pairing-section`, `dialog:web/browser-tools`, `native-dialog:desktop/main-start-pairing-bridge`, `native-dialog:desktop/dispatcher-approve-browser-command`, `native-dialog:desktop/browser-steps-allowed-by-user`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, Settings, "Capabilities", the heading "Chrome". Chrome with the profile "AGI QA" and the extension (`chrome/install-sign-in-and-panel.md`, "Set up for this file").
- State: not paired. The page `http://localhost:8800` of `chrome/page-control-and-approvals.md` is open in Chrome.
- Anchors: "Chrome" with "Nothing has asked to pair yet." and "Install extension".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Install extension" | The browser opens the page about the extension; the program stays | 15 s |
| 2 | Switch to Chrome | The page `http://localhost:8800` with the side panel of the extension | 5 s |
| 3 | Click the three dots at the top of the side panel | "Extension settings" is one of its lines, as the page in Settings says: "open the menu of its side panel, choose Extension settings, then Account, and press Pair with Desktop under Desktop app" | 5 s |
| 4 | Click "Extension settings" | The settings of the extension open | 10 s |
| 5 | Click "Account" at the left | Under "Desktop app" the line "Desktop connection" with "Not paired" and "Pair with Desktop" | 5 s |
| 6 | Click "Pair with Desktop" | AGI Desktop comes to the front with a question of the program "Pairing code ABCD-EFGH" with its own signs, the ID of the extension, and "OK". The page in Settings says "The code is in a dialog Desktop opened on this Mac. It is never shown on this page." | 20 s |
| 7 | Click "OK" | The dialog is gone. Keep the code on paper | 3 s |
| 8 | Type the code in the box of the extension | "Confirm Code" is dark | 5 s |
| 9 | Click "Confirm Code" | "Paired" in Chrome and "Paired and answering" with a short mark in AGI Desktop, with "Register the browser host again" and "Unpair" | 20 s |
| 10 | Press Command N in AGI Desktop | A new chat | 15 s |
| 11 | Click "Use the browser" in the plus menu | "Use the browser" with nine choices, "Read the page", "Screenshot", "Click", "Type", "Open a page", "Stop loading", "Read the console", "Read network activity" and "Download a file", then "Run", and "Recent activity" with "Nothing has used the paired browser since Desktop opened." | 5 s |
| 12 | Click "Choose a tab" | The program asks first whether it may use the paired browser | 10 s |
| 13 | Click "Allow this session" | "List the tabs open in the paired browser?" with "Cancel" and "Allow once" | 10 s |
| 14 | Click "Allow once" | A list "Tab" with "The tab open now" and each open tab | 10 s |
| 15 | Choose the line "QA test page" in "Tab" | The list shows it | 3 s |
| 16 | Click "Run" | "Read the page open in the paired browser?" with "Cancel" and "Allow once" | 5 s |
| 17 | Click "Allow once" | The title, the address and the words of the page, and "Add to chat"; or red words that the site is not approved in the extension. Write which | 20 s |
| 18 | Click "Add to chat" | The dialog closes and a card that starts "page-" is in the message box | 5 s |
| 19 | Click "Use the browser" in the plus menu | The dialog; "Recent activity" lists what ran, with the time and "done" | 5 s |
| 20 | Click "Click" | A field "CSS selector" with "#submit" in grey, and "Run" greyed out | 3 s |
| 21 | Click "Type" | Two fields, "CSS selector" and "Text" with "hello" in grey | 3 s |
| 22 | Click "Open a page" | A field "Address" with "https://example.com" in grey | 3 s |
| 23 | Type `http://localhost:8800/note.txt` in "Address" | "Run" is dark | 2 s |
| 24 | Click "Run" | "Open a page in the paired browser?" with the address, "Cancel" and "Allow once" | 5 s |
| 25 | Click "Allow once" | Chrome shows the page and the dialog says "Opened" with the address | 20 s |
| 26 | Click "Download a file" | The field "Address" with the same words | 3 s |
| 27 | Click "Run" | "Download a file through the paired browser?" | 5 s |
| 28 | Click "Allow once" | "Downloading" with a name, and a heading "Downloads" with "Open Downloads folder" | 20 s |
| 29 | Click "Open Downloads folder" | Finder opens the folder | 5 s |
| 30 | Click "Close" | The dialog is gone | 3 s |
| 31 | Set up DESK-TOOL `QA tool device_browser_navigate {"url":"http://localhost:8800","review":"open the test page"}` | "AGI Desktop wants to: open the test page" with "Deny" and "Allow once" | 40 s |
| 32 | Click "Deny" | Chrome does not move | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Look at the heading "Chrome" while the page loads | A turning ring, never "Nothing has asked to pair yet." first when it is paired | 5 s |
| 34 | Repeated press | Rapid-click "Run" in "Use the browser" | One question and one line in "Recent activity" | 15 s |
| 35 | Session ends while idle | Set up SESSION-REVOKED | The page still shows, or "Sign in to AGI" | 75 s |
| 36 | Session ends while idle | Look at the extension's settings in Chrome | Still "Paired": it belongs to this Mac, not to the account | 5 s |
| 37 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 38 | Input limits | Click "Open a page" in "Use the browser" | The field "Address" | 3 s |
| 39 | Input limits | Type `not an address` in "Address" | The words are there | 2 s |
| 40 | Input limits | Click "Run" | Red words that it is no address; Chrome does not move | 10 s |
| 41 | Empty | Look at "Use the browser" before pairing | "No browser is paired yet. Open Settings, Capabilities to pair the Extension with this Mac." and "Run" greyed out | 5 s |
| 42 | Error | Quit Chrome | Chrome is closed | 5 s |
| 43 | Error | Look at "Chrome" in Settings, "Capabilities" | "Paired, not answering right now"; "Use the browser" says "The paired browser is not answering. Open Chrome with the Extension enabled and try again." | 60 s |
| 44 | Error | Open Chrome with the profile "AGI QA" | "Paired and answering" again | 60 s |
| 45 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 46 | Offline | Look at "Chrome" | Still paired: the two programs talk on this Mac | 10 s |
| 47 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 48 | Refresh | Reload | "Paired and answering" | 15 s |
| 49 | Refresh | Click "Unpair" | "Unpair this browser?" that says nothing in Chrome is deleted, with "Unpair" and "Cancel" | 3 s |
| 50 | Refresh | Click "Unpair" in the question | "Nothing has asked to pair yet." again, and Chrome says "Not paired" | 15 s |

### Pass

The code was only in the program's own window, every act in Chrome was asked by the program and written under "Recent activity", and unpairing ended it on both sides.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the act and the address. Do not write the code.

### Reset

1. Unpair, delete `note.txt` from your downloads and Set up GATE-NORMAL.
