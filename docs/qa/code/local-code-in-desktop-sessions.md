# AGI Code in Desktop: local sessions, folders and trust

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Coding sessions on a folder of this Mac, inside AGI Desktop: add a folder, allow commands, start and steer a session, keep the list tidy, and the settings for worktrees. Files, terminal, browser, review and the simulator are in `code/local-code-in-desktop-panes.md`.

## Covers

- `menu:web/local-sessions-section`
- `panel:web/local-list-notice`
- `menu:web/local-session-panel`
- `panel:web/local-queued-messages`
- `menu:web/local-context-files`
- `menu:web/local-memory-control`
- `menu:web/local-extensions-control`
- `panel:web/local-session-title-input`
- `panel:web/local-worktree-settings`
- `panel:web/local-worktree-preferences`
- `panel:web/local-question-card`
- `dialog:web/local-rewind-chooser`
- `dialog:web/ssh-connection-control`
- `web:/code/computer`
- `panel:web/remote-computer-page`

## Flow CODE-LOCAL-01: Add a folder, allow commands and start a session

Covers: `menu:web/local-sessions-section`, `panel:web/local-list-notice`, `menu:web/local-session-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop on the Code page (Set up OPEN-CODE), window 1280 by 800, gate on Normal.
- State: Set up QA-FOLDER. The folder "agi-qa-code" is not yet listed. The model picker offers "agi-test-model" under Local.
- Anchors: "On this device" at the top of the list; the plus button with the tip "Add a folder or a repository"; the list button with the tip "Session list options".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "No folder on this device is open to AGI yet." and ways to add a folder | 15 s |
| 2 | Click "Add a folder or a repository" | A small list with "Add a folder" and "Add a repository" | 3 s |
| 3 | Choose "Add a folder" | The button reads "Choosing…" and the Mac's folder window "Choose a local folder" opens | 5 s |
| 4 | Choose the folder `agi-qa-code` | "agi-qa-code" is listed under "On this device" | 15 s |
| 5 | Look at the folder's group | "To see a folder’s sessions, allow running commands for that folder." with "Allow running commands" | 5 s |
| 6 | Click "Allow running commands" | The words "Waiting for your answer" and a question from Desktop | 10 s |
| 7 | Click the button that allows it, in Desktop's question | The sessions of the folder are listed, or none yet | 20 s |
| 8 | Click the new session button of the folder (read aloud "New session in" | The folder name) is on screen, ready to be pressed | 5 s |
| 9 | Click the folder name) | "Start a coding task" with "Explore the project" and "Find the test command" | 10 s |
| 10 | Click "Explore the project" | Words that explain the project are asked for: "Explain what this project does and identify the main files to read first. Leave the files unchanged." is sent or stands in the box | 30 s |
| 11 | Look | The answer of the test model starting "Test model answer to:" and the session is listed | 30 s |
| 12 | Look at the header | The session name, a button with the folder's details ("Session details"), "Files (⌘P)", "Browser", "Run tests" (it reads "Stop tests" while they run), "Terminal panel", "Side panel" and "Session actions"; also "Changes", "iOS Simulator" and "Review changes" (tip "Review changes (Ctrl+Shift+G, or Cmd+Shift+G on a Mac)", then "Close review") where the session offers them | 5 s |
| 13 | Click "Back to cloud sessions" | The cloud code page | 10 s |
| 14 | Click the session in "On this device" | "Opening session", then the session | 15 s |
| 15 | Click the session name | A field "Session name" replaces it | 3 s |
| 16 | Press Command A | The name is selected | 2 s |
| 17 | Type `QA session` | The words are in the field | 3 s |
| 18 | Press Return | The header and the list read "QA session" | 10 s |
| 19 | Click "Session details" | The folder, branch and model of the session | 5 s |
| 20 | Click "Run tests" | A line "Running" with the command, then "npm test passed." or a line with "passed." | 60 s |
| 21 | Look for "Test output" | The output holds "ok" | 10 s |
| 22 | Click "Session actions" | A list with "Open in VS Code", "Continue in VS Code or the terminal", "Summarize conversation", "Archive session" and "Delete session" | 3 s |
| 23 | Choose "Continue in VS Code or the terminal" | A way to continue there, with "Copy the sign-in command" or "Copied"; write what shows | 10 s |
| 24 | Click "Session actions" | The list opens | 3 s |
| 25 | Choose "Summarize conversation" | "Summarize this conversation?" with "Summarize"; it says it cannot be undone | 5 s |
| 26 | Press Escape | The dialog closes and nothing changes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 28 | Loading | Click another session | "QA session" is on screen, ready to be pressed | 5 s |
| 29 | Loading | Click "QA session" | "Loading local sessions" or "Opening session" until it shows | 30 s |
| 30 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Repeated press | Rapid-click the new session button of the folder | One new empty session, not five | 15 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 33 | Session ends while idle | Click "QA session" | Desktop asks to sign in again, or the local session still opens. Write which | 20 s |
| 34 | Session ends while idle | Set up SIGN-IN lane-desktop | The Code page again | 30 s |
| 35 | Session ends mid-action | Type `QA half` in the box "Continue this session" | The words are in the box | 3 s |
| 36 | Session ends mid-action | Set up SESSION-END | The sign-in page | 30 s |
| 37 | Session ends mid-action | Set up SIGN-IN lane-desktop | Write whether "QA half" is still in the box; it was not sent | 30 s |
| 38 | Input limits | Click the session name | The field "Session name" is shown | 3 s |
| 39 | Input limits | Paste 201 letters into "Session name" | The field holds 200 letters | 5 s |
| 40 | Input limits | Press Escape | The old name is back | 3 s |
| 41 | Empty | Look at a folder with no session | "No folder on this device" is not shown; the folder has no session rows | 10 s |
| 42 | Error | Click "Run tests" in a folder whose test script is removed | "No test command found here. Add a test script to package.json, or a Cargo.toml, go.mod or pyproject.toml." | 30 s |
| 43 | Error | Click "Session actions" after the agent process is quit | "The local runtime stopped." and a way to "Retry loading session" | 20 s |
| 44 | Offline | Set up BROWSER-OFFLINE | The app shows no connection | 5 s |
| 45 | Offline | Click "QA session" | The local session still opens, because it is on this Mac | 15 s |
| 46 | Offline | Set up BROWSER-ONLINE | Nothing changes on screen | 5 s |
| 47 | Refresh | Reload | The same folder, the name "QA session" and the messages | 30 s |

### Pass

A folder was added only after choosing it, commands were allowed only after a yes, and one session was made.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the folder and Desktop's question.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the session from its three dots, remove the folder's permission in Settings, Capabilities, and delete `~/agi-qa-code`.

## Flow CODE-LOCAL-02: Send, stop, queue and add context

Covers: `menu:web/local-session-panel`, `panel:web/local-queued-messages`, `menu:web/local-context-files`, `menu:web/local-memory-control`, `menu:web/local-extensions-control`

First run: to confirm

### Preconditions and visual anchors

- Start: a session in "agi-qa-code" with commands allowed (CODE-LOCAL-01 steps 1 to 10), window 1280 by 800.
- State: The model is "agi-test-model" under Local. Nothing is running.
- Anchors: the box "Continue this session" at the bottom; the send button ("Send"); the buttons "Add a file from this folder", "Memory", "Skills and plugins" near it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the box "Continue this session" | The cursor blinks in it | 2 s |
| 2 | Type `QA long` | The words are in the box | 2 s |
| 3 | Press Return | Lines "Line 1 of 120" appear; the button becomes a square ("Stop (Esc)", read aloud "Stop") | 10 s |
| 4 | Look at the box | Its grey words read "Add to the running turn" or "Queue a follow-up" | 3 s |
| 5 | Type `QA short` | The words are in the box; a button "Send to the running turn" or "Queue" is there | 3 s |
| 6 | Click "Queue" | A line "1 queued" with "Queued message" | 3 s |
| 7 | Click "Edit" on the queued message | The text can be changed, with "Save" | 3 s |
| 8 | Click "Save" | The queued text is shown again | 3 s |
| 9 | Click "Remove" on the queued message | The queue is empty | 3 s |
| 10 | Type `QA short` | The words are in the box | 3 s |
| 11 | Click "Queue" | "1 queued" | 3 s |
| 12 | Press Escape | The reply stops: "Stopping", then "The turn stopped, so the queue is waiting for you." and "Send now" | 10 s |
| 13 | Click "Send now" | "QA short" is sent and answered | 30 s |
| 14 | Click "Add a file from this folder" | A list of the folder's files with "Up one folder" | 5 s |
| 15 | Choose `a.txt` | A chip "a.txt" above the box with "Remove a.txt" | 3 s |
| 16 | Click "Remove a.txt" | The chip is gone | 3 s |
| 17 | Click "Memory" | "Remember for later sessions" with "What to remember" (grey words "A fact about this repository the agent should keep in mind"), "Project memory" ("Saved in this repository and shared through git."), "User memory" ("Saved for all your projects on this computer.") and "Save to memory" (greyed out) | 5 s |
| 18 | Type `QA fact` in "What to remember" | "Save to memory" can be pressed | 3 s |
| 19 | Click "Save to memory" | "Saving to memory", then "Saved to" and a place | 15 s |
| 20 | Click "Skills and plugins" | "Skills" and "Plugins", or "No skills or plugins are installed for this folder." | 10 s |
| 21 | Look for "Trust this folder's skills" | Shown only when the folder has skills, with "Off until you trust them. Trusted skills can run scripts with your account." and after trusting "Stop trusting this folder's skills" | 5 s |
| 22 | Press Escape | The panel closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Look at the first answer of a new session | A sign of work ("Working") before the words appear | 20 s |
| 24 | Repeated press | Type `QA echo once` | The words are in the box | 3 s |
| 25 | Repeated press | Rapid-click the send button | One message; Terminal 1 prints one numbered line | 30 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 27 | Session ends while idle | Press Return after typing `QA short` | A sign-in page, or the local turn runs because it is local. Write which | 20 s |
| 28 | Session ends while idle | Set up SIGN-IN lane-desktop | The session again | 30 s |
| 29 | Session ends mid-action | Type `QA long` | The words are in the box | 3 s |
| 30 | Session ends mid-action | Press Return | Lines appear | 10 s |
| 31 | Session ends mid-action | Set up SESSION-END | The sign-in page; write whether the reply goes on in the background | 30 s |
| 32 | Session ends mid-action | Set up SIGN-IN lane-desktop | The session holds "QA long" once | 30 s |
| 33 | Input limits | Press Return in the empty box | Nothing is sent | 3 s |
| 34 | Input limits | Type `<b>😀 سلام` in the box | The characters stand as typed | 3 s |
| 35 | Empty | Click "Memory" with nothing typed | "Save to memory" is greyed out | 3 s |
| 36 | Error | Type `QA error` | The words are in the box | 3 s |
| 37 | Error | Press Return | "That message could not be sent." or words that the model failed; the text is not lost | 60 s |
| 38 | Offline | Set up BROWSER-OFFLINE | The app shows no connection | 5 s |
| 39 | Offline | Type `QA short` | The words are in the box | 3 s |
| 40 | Offline | Press Return | The local test model still answers | 30 s |
| 41 | Offline | Set up BROWSER-ONLINE | Nothing changes on screen | 5 s |
| 42 | Refresh | Reload | The messages are there; the queue is empty | 30 s |

### Pass

A reply could be stopped, a queued message edited, removed and sent once, and files and facts were added only when chosen.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the queue count and Terminal 1's lines.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the session, and remove "QA fact" from the memory file it named.

## Flow CODE-LOCAL-03: Pin, archive, restore, delete and the worktree settings

Covers: `menu:web/local-sessions-section`, `panel:web/local-session-title-input`, `panel:web/local-worktree-settings`, `panel:web/local-worktree-preferences`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop on the Code page with two sessions in "agi-qa-code", window 1280 by 800.
- State: The sessions are named "QA one" and "QA two".
- Anchors: the session rows with three dots; "Session list options"; Settings, then Capabilities.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the three dots of "QA one" (read aloud "More actions for QA one") | A list with "Pin", "Rename", "Archive session" and "Delete session" | 3 s |
| 2 | Click "Pin" | "QA one" shows as "Pinned" and moves up | 10 s |
| 3 | Click the three dots | The list with "Unpin" | 3 s |
| 4 | Click "Unpin" | The pin is gone | 10 s |
| 5 | Click the three dots | The list opens | 3 s |
| 6 | Click "Rename" | The row becomes the field "Session name" | 3 s |
| 7 | Press Escape | The old name | 3 s |
| 8 | Click the three dots | The list opens | 3 s |
| 9 | Click "Archive session" | "Archive this session?" with "Archive session" | 3 s |
| 10 | Click "Archive session" in the dialog | "QA one" leaves the list | 10 s |
| 11 | Click "Session list options" | "Show archived" | 3 s |
| 12 | Choose "Show archived" | "QA one" is listed as "Archived" | 10 s |
| 13 | Click the three dots of "QA one" | The list with "Restore" | 3 s |
| 14 | Click "Restore" | "QA one" is back as normal | 10 s |
| 15 | Click the three dots of "QA two" | The list opens | 3 s |
| 16 | Click "Delete session" | "Delete this session?" with "Delete session" | 3 s |
| 17 | Press Escape | Both sessions stay | 3 s |
| 18 | Open Settings and then "Capabilities" | A part "Worktrees" with the words that older worktrees beyond the count are removed after they are kept in git | 10 s |
| 19 | Type `2` in "Keep the newest" | "Save" can be pressed | 3 s |
| 20 | Click "Save" | "Keeping the newest 2 worktrees." | 10 s |
| 21 | Type `0` in "Keep the newest" | Words "Choose a whole number from 1 to" and a number | 3 s |
| 22 | Look at "Location" | "Default, inside the AGI CLI folder" with "Change…" and "New worktrees are created here. Existing ones stay where they are." | 3 s |
| 23 | Click "Change…" | The Mac's folder window | 5 s |
| 24 | Choose `agi-qa-files` | The new folder is shown and "Use default" appears | 10 s |
| 25 | Click "Use default" | "Default, inside the AGI CLI folder" again | 10 s |
| 26 | Type `qa/` in "Branch prefix" | A line shows an example of the branch name | 3 s |
| 27 | Click "Save" beside "Branch prefix" | "Branch prefix saved." | 10 s |
| 28 | Look at "Archive idle sessions" | A list with "Never" and "After" a number of "days", and the words that pinned and running ones are never archived | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Reload Settings, Capabilities | "Keep the newest" is greyed out until its number is read | 30 s |
| 30 | Repeated press | Rapid-click the three dots of "QA one" | One list, open or closed | 3 s |
| 31 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 32 | Session ends while idle | Click the three dots | The list, or the sign-in page | 10 s |
| 33 | Session ends while idle | Set up SIGN-IN lane-desktop | The Code page | 30 s |
| 34 | Session ends mid-action | Click "Delete session" in the three dots of "QA two" | The dialog is open | 3 s |
| 35 | Session ends mid-action | Set up SESSION-END | The sign-in page; nothing deleted | 30 s |
| 36 | Session ends mid-action | Set up SIGN-IN lane-desktop | "QA two" is still listed | 30 s |
| 37 | Input limits | Type `-bad` in "Branch prefix" | "Use letters, numbers, dots, dashes and slashes, up to" a number "characters, starting with a letter or number." and "Save" greyed out | 3 s |
| 38 | Empty | Look at the list with "Show archived" on and nothing archived | No archived row and no error | 10 s |
| 39 | Error | Type a number in "Keep the newest" before any session ran | "Start a coding session to change this. The count is kept by the CLI, which is not running yet." | 10 s |
| 40 | Offline | Set up BROWSER-OFFLINE | The app shows no connection | 5 s |
| 41 | Offline | Click "Pin" in the three dots of "QA one" | It pins, because it is on this Mac, or "The pin could not be changed." Write which | 15 s |
| 42 | Offline | Set up BROWSER-ONLINE | Nothing changes on screen | 5 s |
| 43 | Refresh | Reload | Pins, archive state and settings are kept | 30 s |

### Pass

Delete and archive asked first, restore brought the session back, and the settings held after a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the session names listed.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Restore "Keep the newest", "Branch prefix" and "Archive idle sessions" to what they were, and delete both sessions.

## Flow CODE-LOCAL-04: Needs more than this Mac

Covers: `panel:web/local-question-card`, `dialog:web/local-rewind-chooser`, `dialog:web/ssh-connection-control`, `web:/code/computer`, `panel:web/remote-computer-page`, `menu:web/local-session-panel`, `menu:web/local-sessions-section`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop on the Code page, or a browser at `http://localhost:3000/code/computer`, signed in as `lane-desktop`.
- State: Needs a model that asks questions and calls tools, an SSH host, a second computer or relay, and a paid cloud model. The test stack has none.
- Anchors: the Code page and the page "Code" of your computer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/code/computer` | "Computers on your account" or "Your computer"; "No computer with Desktop is linked to this account yet." with "Get Desktop for your computer" | 20 s |
| 2 | Look for the box "Paste the link copied on your computer" (label "Pairing link") with "Connect" | It shows with "In Desktop, open Settings, Capabilities, Remote Control, Pair a phone, then Copy link for a browser. Paste it below." | 5 s |
| 3 | Type `not a link` in "Paste the link copied on your computer" | "Connect" can be pressed | 3 s |
| 4 | Click "Connect" | "That is not a pairing link from Desktop. Copy it again on your computer." | 10 s |
| 5 | Look for a paired computer's "Describe what AGI should do on your computer" (label "Task"), "Send to computer", "Start voice input", "Send again", "Cancel" and "Disconnect" | BLOCKED: pairing needs the relay. "Disconnect" asks "Disconnect from your computer?" | 5 s |
| 6 | Look on the Code page for "Connect over SSH" with "SSH coding environment", "Connection name", "SSH host alias", "Remote project path", "Review and connect" and "Disconnect" | BLOCKED: no SSH host. An SSH session says "Runs over SSH in Ask mode, without the file editor or interactive terminal." | 5 s |
| 7 | Look for a question card "The agent has a question" with "1 of 2", "Fold the question", "Show the question", "Previous", "Next", "Your answer", "Or type your own answer", "Type your answer", "Send answer", "Skip", "Skip the question", "Stop" and "Stopping" | BLOCKED: the test model cannot be made to ask a question here | 5 s |
| 8 | Look on a session's rewind for "Restore code and conversation", "Restore conversation", "Restore code", "Never mind", "Summarize from here" and "Condenses this turn and later ones to free context. Messages stay visible." | BLOCKED in this flow: run it from code/local-code-in-desktop-panes.md | 5 s |
| 9 | Look for "Upgrade", "Switch to a ready model", "New session with" and a model, "Set up a local model", "Open Capabilities" and "Choose a model" | BLOCKED: they show when a model needs a plan or sign-in | 5 s |
| 10 | Look for "Take over" ("Take over this session?"), "Dismiss", "Send it again", "Continue in VS Code", "Cancel", "Subagents (" with counts, and "Review" with an MCP server name followed by "…" (read aloud "Review" the name "…") | BLOCKED: they need another program writing the session, a lost reply, subagents or an MCP server | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 12 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 13 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 14 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 15 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 16 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 17 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 18 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 19 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was either run where the missing service exists, or written as BLOCKED with what is missing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the page.

### Reset

1. Nothing was made. Clear the pairing box.
