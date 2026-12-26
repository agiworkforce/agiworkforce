# VS Code commands: the chat, code, proposed changes, Git, the terminal and Council

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The commands of the Command Palette and their keys that open the chat, choose how it works, and work on code, changes, Git and the terminal, and the two that ask and follow a council. The account and list commands are in `vscode/commands-account-and-lists.md`, sessions and context in `vscode/commands-sessions-and-context.md`.

**Set up for this file.** **VSC-START**, **PALETTE name** and what an agent that may only click can do are in `vscode/chat-view.md`. `~/agi-qa-vscode/vscode-proj` is the folder under test, with `app.js` and `package.json` committed. The model of the settings file is "agi-test-model", a Local model, and nobody is signed in. What needs a Cloud model is in the last two flows. The test model answers any other text "Test model answer to:" and its first 60 characters.

## Covers

- `command:vscode/chat`, `command:vscode/retry-last-message`, `command:vscode/toggle-focus-view`
- `command:vscode/restart-local-runtime`, `command:vscode/check-cli`, `command:vscode/install-cli`
- `command:vscode/agent-mode`, `command:vscode/set-agent-mode`, `command:vscode/set-agent-effort`
- `command:vscode/cycle-agent-mode`, `command:vscode/select-model`, `command:vscode/personalize`
- `command:vscode/remember-for-repository`, `command:vscode/run-cli-command`
- `command:vscode/continue-in-terminal`, `command:vscode/mention-file-in-chat`
- `command:vscode/reset-token-counter`, `command:vscode/explain`, `command:vscode/fix`, `command:vscode/refactor`
- `command:vscode/generate-tests`, `command:vscode/docs`, `command:vscode/review-changes`
- `command:vscode/review-pull-request`, `command:vscode/security-review`, `command:vscode/ask-about-code`
- `command:vscode/explain-error`, `command:vscode/run-command`, `command:vscode/add-terminal-output-to-chat`
- `command:vscode/explain-terminal`, `command:vscode/suggest-command`, `command:vscode/agi-git-status`
- `command:vscode/agi-git-diff`, `command:vscode/agi-git-commit`, `command:vscode/agi-test-run`
- `command:vscode/create-pull-request`, `command:vscode/send-feedback`, `command:vscode/export-diagnostics`
- `command:vscode/model-dashboard`, `command:vscode/accept-diff`, `command:vscode/reject-diff`
- `command:vscode/accept-all-diffs`, `command:vscode/reject-all-diffs`, `command:vscode/accept-current-diff`
- `command:vscode/reject-current-diff`, `command:vscode/accept-all-diffs-global`
- `command:vscode/reject-all-diffs-global`, `command:vscode/accept-batch`, `command:vscode/reject-batch`
- `command:vscode/restore-rejected-diffs`, `command:vscode/code-review`, `command:vscode/show-proposed-change`
- `command:vscode/keep-agent-edit`, `command:vscode/undo-agent-edit`, `command:vscode/keep-all-agent-edits`, `command:vscode/undo-all-agent-edits`
- `command:vscode/compare-agent-edit`, `command:vscode/next-change`, `command:vscode/previous-change`
- `command:vscode/ask-council`, `command:vscode/follow-council`

## Flow VSC-CMD-CHAT-01: Open the chat and choose how it works

Covers: `command:vscode/chat`, `command:vscode/retry-last-message`, `command:vscode/toggle-focus-view`, `command:vscode/restart-local-runtime`, `command:vscode/check-cli`, `command:vscode/install-cli`, `command:vscode/agent-mode`, `command:vscode/set-agent-mode`, `command:vscode/set-agent-effort`, `command:vscode/cycle-agent-mode`, `command:vscode/select-model`, `command:vscode/personalize`, `command:vscode/remember-for-repository`, `command:vscode/run-cli-command`, `command:vscode/continue-in-terminal`, `command:vscode/mention-file-in-chat`, `command:vscode/reset-token-counter`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, `app.js` open.
- State: A new chat, mode "Edit and run", an empty message box.
- Anchors: the AGI Code view; the bar at the bottom of the window with the name of the model.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Open Chat` | The AGI Code view comes to the front | 10 s |
| 2 | Click in `app.js` | The cursor blinks in the editor | 5 s |
| 3 | Press Command Escape | The AGI Code view comes to the front; there is still one view | 5 s |
| 4 | Set up PALETTE `AGI Code: Retry Last Message` | A note "There is no message to retry yet." | 10 s |
| 5 | Set up PALETTE `AGI Code: Continue This Session in the Terminal` | A note "AGI Code: send a message first, then the terminal can pick this session up." | 10 s |
| 6 | Type `QA tool list_directory {"path":"."}` in the message box | The words are in the box | 5 s |
| 7 | Press Return | A row for the tool that can be opened, and an answer below | 40 s |
| 8 | Set up PALETTE `AGI Code: Toggle Focus View` | The details of the tool row are folded away | 10 s |
| 9 | Set up PALETTE `AGI Code: Toggle Focus View` | The details can be seen as before | 10 s |
| 10 | Set up PALETTE `AGI Code: Retry Last Message` | The same message is sent once more and answered | 40 s |
| 11 | Set up PALETTE `AGI Code: Restart Local Runtime` | A note "AGI Code: Local runtime restarted in 1 workspace." | 30 s |
| 12 | Set up PALETTE `AGI Code: Check the CLI in This Environment` | A note "AGI Code:" with the version, "runs from" and the path in `agi-qa-vscode/bin` | 15 s |
| 13 | Set up PALETTE `AGI Code: Install AGI CLI` | A note "AGI Code: No signed AGI CLI release is published yet, so there is nothing to install." | 20 s |
| 14 | Set up PALETTE `AGI Code: Choose Agent Mode` | A list "AGI Code, Modes" with "Ask first", "Edit automatically", "Edit and run", "Plan" and "Bypass permissions", and "Current: Edit and run" above it | 10 s |
| 15 | Choose "Ask first" | A note "AGI Code agent mode set to: Ask first", and the button under the message box reads the same | 10 s |
| 16 | Press Command Shift Option G | The same list, with "Current: Ask first" | 5 s |
| 17 | Press Escape | The list closes | 5 s |
| 18 | Set up PALETTE `AGI Code: Cycle Agent Mode` | The bottom bar says "AGI Code mode: Edit and run" for two seconds, and the button reads the same | 5 s |
| 19 | Set up PALETTE `AGI Code: Set Reasoning Effort` | A list "AGI Code, Effort" with "none", "minimal", "low", "medium", "high", "xhigh" and "max", each with a sentence, and "Current: medium" above it | 10 s |
| 20 | Choose "high" | A note "AGI Code effort set to: high" | 5 s |
| 21 | Click "New chat" in the view | "Start a conversation" | 10 s |
| 22 | Set up PALETTE `AGI Code: Select Model` | A list "AGI Code, Select Model" with "Current: agi-test-model" above it and that model under a heading for this device | 20 s |
| 23 | Choose "agi-test-model" | A note "AGI Code: new chats now use agi-test-model." | 5 s |
| 24 | Set up PALETTE `AGI Code: Personalization` | A note "AGI Code: sign in to AGI Cloud to change how AGI answers you." with "Sign in" | 10 s |
| 25 | Set up PALETTE `AGI Code: Remember for This Repository` | A field titled "AGI Code, Remember for this repository" with an example in grey | 10 s |
| 26 | Type `QA: run the tests first` | The note is in the field | 5 s |
| 27 | Press Return | A note "AGI Code: saved to", the path of a file, and "Sessions in this repository will load it.", with "Open memory file" | 15 s |
| 28 | Set up PALETTE `AGI Code: Run CLI Command` | A list "AGI Code, Commands" with "Run a command" above it | 15 s |
| 29 | Press Escape | The list closes | 5 s |
| 30 | Click in `app.js` | The cursor blinks in the editor | 5 s |
| 31 | Set up PALETTE `AGI Code: Mention File in Chat` | The message box holds "@app.js" | 10 s |
| 32 | Clear the message box | The grey words are back | 5 s |
| 33 | Type `QA short` in the message box | The words are in the box | 5 s |
| 34 | Press Return | The short answer | 30 s |
| 35 | Set up PALETTE `AGI Code: Continue This Session in the Terminal` | A terminal opens and runs the `agi` of the test folder with `--resume` and the name of the session | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 36 | Loading | Set up PALETTE `AGI Code: Restart Local Runtime` | While it restarts the view says "Checking the developer runtime…", then the chat is back | 40 s |
| 37 | Repeated press | Press Command Escape | The view stays in front; there is still one view | 5 s |
| 38 | Session ends while idle | Not applicable: these commands work on this computer, and nobody is signed in. | - | - |
| 39 | Session ends mid-action | Not applicable: these commands work on this computer, and nobody is signed in. | - | - |
| 40 | Input limits | Set up PALETTE `AGI Code: Remember for This Repository` | The field opens empty | 5 s |
| 41 | Input limits | Press Return | The field closes and no note says "saved to" | 5 s |
| 42 | Empty | Set up PALETTE `AGI Code: Set Agent Mode` | The command is not offered: the list is opened by "AGI Code: Choose Agent Mode" | 5 s |
| 43 | Empty | Set up PALETTE `AGI Code: Reset Token Counter` | The command is not offered: it is "Reset session counter" at the end of the list "AGI Code: Account & Usage" | 5 s |
| 44 | Error | Run `mv ~/agi-qa-vscode/bin/agi ~/agi-qa-vscode/bin/agi-away` | The command returns with no words | 2 s |
| 45 | Error | Set up PALETTE `AGI Code: Check the CLI in This Environment` | An error "AGI Code: The AGI CLI at", the path, "was not found" and how to set the path | 15 s |
| 46 | Error | Run `mv ~/agi-qa-vscode/bin/agi-away ~/agi-qa-vscode/bin/agi` | The command returns with no words | 2 s |
| 47 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 48 | Offline | Set up PALETTE `AGI Code: Install AGI CLI` | An error "AGI Code: Could not reach localhost:3000 to find the AGI CLI release. Check the connection, then try again." | 20 s |
| 49 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 50 | Refresh | Set up PALETTE `Developer: Reload Window` | The mode, the model and the chat are as before | 60 s |

### Pass

Each command opened what is written, each choice was confirmed in words, and nothing was installed.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run "AGI Code: Set Reasoning Effort" and choose "medium"; choose "Edit and run" in the mode menu.
2. Run `git clean -fdq` and `git checkout -q .` in the folder under test, and close the terminal.

## Flow VSC-CMD-CODE-01: Work on code, Git and the terminal with a Local model

Covers: `command:vscode/explain`, `command:vscode/fix`, `command:vscode/refactor`, `command:vscode/generate-tests`, `command:vscode/docs`, `command:vscode/review-changes`, `command:vscode/review-pull-request`, `command:vscode/security-review`, `command:vscode/ask-about-code`, `command:vscode/explain-error`, `command:vscode/run-command`, `command:vscode/add-terminal-output-to-chat`, `command:vscode/explain-terminal`, `command:vscode/suggest-command`, `command:vscode/agi-git-status`, `command:vscode/agi-git-diff`, `command:vscode/agi-git-commit`, `command:vscode/agi-test-run`, `command:vscode/create-pull-request`, `command:vscode/send-feedback`, `command:vscode/export-diagnostics`, `command:vscode/model-dashboard`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, `app.js` open.
- State: Git has nothing to commit. A new chat, mode "Edit and run".
- Anchors: the editor with `app.js`; the AGI Code view; the Terminal panel at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 2 | Set up PALETTE `AGI Code: Explain Selection` | The chat comes to the front with your message "Explain this javascript code from app.js, lines 1-3." and an answer | 30 s |
| 3 | Click in `app.js` on line 5 | The cursor blinks there and nothing is highlighted | 5 s |
| 4 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 5 | Press Command Shift Option E | The same message again, with an answer | 30 s |
| 6 | Click the tab `app.js` | The function is still highlighted | 5 s |
| 7 | Set up PALETTE `AGI Code: Fix Issue` | A message "Find and fix the bugs or issues in this code." in the chat, and an answer | 30 s |
| 8 | Right-click the selected code | The menu has one line "AGI Code" with an arrow | 5 s |
| 9 | Hover "AGI Code" | A second menu with "Explain Selection", "Fix Issue" and others, without the product name before them | 5 s |
| 10 | Choose "Explain Selection" | A message about the selected code in the chat, and an answer | 30 s |
| 11 | Click the tab `app.js` | The function is still highlighted | 5 s |
| 12 | Set up PALETTE `AGI Code: Refactor Code` | A message "Refactor this code" in the chat, and an answer | 30 s |
| 13 | Click the tab `app.js` | The function is still highlighted | 5 s |
| 14 | Set up PALETTE `AGI Code: Generate Tests` | A message "Write comprehensive unit tests for this code" in the chat, and an answer | 30 s |
| 15 | Click the tab `app.js` | The function is still highlighted | 5 s |
| 16 | Set up PALETTE `AGI Code: Generate Docs` | A message "Add clear, accurate documentation comments" in the chat, and an answer | 30 s |
| 17 | Set up PALETTE `AGI Code: Review Changes…` | A list "AGI Code, Review changes": "Uncommitted changes", "Staged changes" and "This branch against the default branch" | 10 s |
| 18 | Choose "Uncommitted changes" | A message "Review the uncommitted changes in this repository." and an answer | 30 s |
| 19 | Set up PALETTE `AGI Code: Review a Pull Request` | A field "A pull request number, such as 128, or a branch name" | 10 s |
| 20 | Type `two words` | The words are in the field | 5 s |
| 21 | Press Return | A note "AGI Code: Name a pull request number or a branch." and nothing in the chat | 5 s |
| 22 | Set up PALETTE `AGI Code: Security Review of Pending Changes` | A message "Do a security review of the pending changes on the current branch." and an answer | 30 s |
| 23 | Click in `app.js` on line 5 | The cursor blinks there | 5 s |
| 24 | Press Command Shift Option A | A field "Ask anything about your code…" | 5 s |
| 25 | Type `What does this return?` | The question is in the field | 5 s |
| 26 | Press Return | The chat gets your question with the code that is on screen, and answers | 30 s |
| 27 | Click in `app.js` on line 5 | The cursor blinks there | 5 s |
| 28 | Press Command Shift Option X | A note "AGI Code: No errors on this line." | 5 s |
| 29 | Type `(` | The line is underlined in red | 10 s |
| 30 | Set up PALETTE `AGI Code: Explain Error` | A message "Explain why these problems are reported in app.js" and an answer | 30 s |
| 31 | Click in `app.js` on line 5 | The cursor blinks there | 5 s |
| 32 | Press Command Z | The bracket is gone | 5 s |
| 33 | Press Command Shift Option T, the key of "AGI Code: Run Terminal Command" | A field "Enter a command to run in the AGI Code terminal" | 5 s |
| 34 | Type `echo qa-run` | The words are in the field | 5 s |
| 35 | Press Return | A terminal shows `qa-run` | 15 s |
| 36 | Set up PALETTE `AGI Code: Add Terminal Output to Chat` | A small card for the terminal's text stands above the message box | 10 s |
| 37 | Set up PALETTE `AGI Code: Explain Terminal Output` | A message "Explain this terminal output." with `qa-run` in it, and an answer | 30 s |
| 38 | Set up PALETTE `AGI Code: Suggest Terminal Command` | A warning that it "runs only on AGI Cloud" and that nothing was sent, with "Choose Model" | 10 s |
| 39 | Set up PALETTE `AGI Code: Git Status` | The Output panel, "AGI Code: Git", shows `$ git status` and "nothing to commit" | 15 s |
| 40 | Click in `app.js` on line 4 | The cursor blinks there | 5 s |
| 41 | Type `// qa` | The words are on line 4 | 5 s |
| 42 | Press Command S | The dot on the tab `app.js` goes away | 5 s |
| 43 | Set up PALETTE `AGI Code: Git Diff` | The Output panel shows a line with `+// qa` | 15 s |
| 44 | Set up PALETTE `AGI Code: Git Commit` | A question "Commit every change to tracked files in vscode-proj?" with `app.js`, "Untracked files are left out." and the button "Commit 1 file" | 15 s |
| 45 | Press Escape | The question closes | 5 s |
| 46 | Run `git status --short` | ` M app.js`: nothing was committed | 2 s |
| 47 | Set up PALETTE `AGI Code: Run Tests` | A new terminal "AGI Tests" runs `npm test` and prints `ok` | 30 s |
| 48 | Set up PALETTE `AGI Code: Create Pull Request` | A note that starts "AGI Code:" and says why no pull request can be opened from this folder; no page opens | 20 s |
| 49 | Set up PALETTE `AGI Code: Send Feedback` | A list "AGI Code, Send Feedback": "Report a Bug", "Feature Request" and "General Feedback" | 10 s |
| 50 | Choose "General Feedback" | A field "Your feedback here…" | 5 s |
| 51 | Type `QA test, please ignore` | The words are in the field | 5 s |
| 52 | Press Return | A warning "AGI Code: sign in to AGI Cloud to send feedback from VS Code." with "Sign in", and nothing was sent | 20 s |
| 53 | Set up PALETTE `AGI Code: Export Diagnostics` | A warning "AGI Code: sign in first. Diagnostics are redacted on the server, so nothing is exported while you are signed out." | 20 s |
| 54 | Set up PALETTE `AGI Code: Model Dashboard` | A tab "Model performance" with a row for "agi-test-model" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 55 | Loading | Click the tab `app.js` | The editor shows the file | 5 s |
| 56 | Loading | Set up PALETTE `AGI Code: Ask About Code` | The field opens at once | 5 s |
| 57 | Loading | Type `QA wait` | The words are in the field | 5 s |
| 58 | Loading | Press Return | The AGI symbol pulses in the chat, then an answer | 30 s |
| 59 | Repeated press | Set up PALETTE `AGI Code: Run Tests` | One more terminal "AGI Tests" opens for each time the command is run, and the older ones stay | 30 s |
| 60 | Session ends while idle | Not applicable: these commands run on this computer with a Local model; the Cloud ones are in VSC-CMD-CLOUDCODE-01. | - | - |
| 61 | Session ends mid-action | Not applicable: these commands run on this computer with a Local model; the Cloud ones are in VSC-CMD-CLOUDCODE-01. | - | - |
| 62 | Input limits | Press Command Shift Option T | The field "Enter a command to run in the AGI Code terminal" | 5 s |
| 63 | Input limits | Press Return | The field stays open and says "Command cannot be empty." | 5 s |
| 64 | Input limits | Press Escape | The field closes | 5 s |
| 65 | Empty | Click in `app.js` on line 5 | The cursor blinks there and nothing is highlighted | 5 s |
| 66 | Empty | Set up PALETTE `AGI Code: Explain Selection` | The command is not offered while nothing is highlighted | 5 s |
| 67 | Empty | Set up PALETTE `AGI Code: Refactor Code` | A warning "AGI Code: Select some code first." | 5 s |
| 68 | Error | Run `mv .git ../qa-git-away` | The command returns with no words | 2 s |
| 69 | Error | Set up PALETTE `AGI Code: Git Commit` | An error "AGI Code: git could not list the changes in this folder, so nothing was committed." | 15 s |
| 70 | Error | Run `mv ../qa-git-away .git` | The command returns with no words | 2 s |
| 71 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 72 | Offline | Set up PALETTE `AGI Code: Security Review of Pending Changes` | The message and an answer: a Local model needs no connection | 30 s |
| 73 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 74 | Refresh | Set up PALETTE `Developer: Reload Window` | The chat with the answers is still there; `app.js` is unchanged since your last save | 60 s |

### Pass

No command changed a file, committed, pushed or sent anything without showing first what it would do.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run `git checkout -q .` in the folder under test.
2. Close the terminals and click "New chat".

## Flow VSC-CMD-DIFF-01: Accept and reject proposed changes

Covers: `command:vscode/accept-diff`, `command:vscode/reject-diff`, `command:vscode/accept-all-diffs`, `command:vscode/reject-all-diffs`, `command:vscode/accept-current-diff`, `command:vscode/reject-current-diff`, `command:vscode/accept-all-diffs-global`, `command:vscode/reject-all-diffs-global`, `command:vscode/accept-batch`, `command:vscode/reject-batch`, `command:vscode/restore-rejected-diffs`, `command:vscode/show-proposed-change`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, `app.js` open in the editor beside the AGI Code view.
- State: `app.js` as committed. A new chat. **PROPOSE** in the steps means: click "Apply" on the code block of the answer to `QA code`.
- Anchors: line 2 of `app.js`, `return a - b;`; the AGI Code view.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Accept Diff` | The command is not offered, because no change is proposed | 5 s |
| 2 | Type `QA code` in the message box | The words are in the box | 5 s |
| 3 | Press Return | An answer with a code block that has "Copy", "Explain" and "Apply" | 30 s |
| 4 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 5 | Click "Apply" on the code block | The button reads "Review opened" for two seconds; a tab "app.js, proposed change" opens in the same column, with a check mark and a cross at the right of its title bar | 15 s |
| 6 | Click the tab `app.js`, then line 2 | Line 2 is red and still reads `return a - b;`, no other line is coloured, and above line 1 stand "Accept", "Reject" and "+1 −1, show change" | 5 s |
| 7 | Press Escape | The proposal, its line above the function and its tab are gone | 5 s |
| 8 | Set up PALETTE `AGI Code: Restore Discarded Changes` | A note "AGI Code: restored 1 pending change in app.js.", and the links above the function are back | 10 s |
| 9 | Press Command Shift Return | Line 2 reads `return a + b;` and the line above the function is gone | 5 s |
| 10 | Press Command Z | Line 2 reads `return a - b;` | 5 s |
| 11 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 12 | Click "Apply" on the code block | The tab "app.js, proposed change" is in front again | 15 s |
| 13 | Set up PALETTE `AGI Code: Show Proposed Change` | The same tab stays in front | 5 s |
| 14 | Set up PALETTE `AGI Code: Reject Current Diff` | The proposal and its tab are gone and line 2 is unchanged | 10 s |
| 15 | Set up PALETTE `AGI Code: Restore Discarded Changes` | The proposal is back | 10 s |
| 16 | Press Command Shift R | The proposal is gone | 5 s |
| 17 | Set up PALETTE `AGI Code: Restore Discarded Changes` | The proposal is back | 10 s |
| 18 | Set up PALETTE `AGI Code: Reject Diff` | The proposal is gone | 10 s |
| 19 | Set up PALETTE `AGI Code: Restore Discarded Changes` | The proposal is back | 10 s |
| 20 | Set up PALETTE `AGI Code: Accept Current Diff` | Line 2 reads `return a + b;` | 10 s |
| 21 | Press Command Z | Line 2 reads `return a - b;` | 5 s |
| 22 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 23 | Click "Apply" on the code block | The line above the function shows | 15 s |
| 24 | Click in `app.js` on line 2 | The cursor blinks there | 5 s |
| 25 | Press Command Shift A | Line 2 reads `return a + b;`: with the cursor in a proposal this key accepts it, elsewhere it opens the chat | 5 s |
| 26 | Press Command Z | Line 2 reads `return a - b;` | 5 s |
| 27 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 28 | Click "Apply" on the code block | The line above the function shows | 15 s |
| 29 | Click in `app.js` at the end of the last line | The cursor blinks there and nothing is highlighted | 5 s |
| 30 | Click "Apply" on the code block | A second tab "app.js, proposed change"; in `app.js` links stand above both proposals, and above the first one also "Accept all 2" and "Reject all 2" | 15 s |
| 31 | Set up PALETTE `AGI Code: Accept All Diffs in File` | A question "AGI Code: Write 2 pending changes in app.js to disk?" with "Write changes" and "Review first" | 10 s |
| 32 | Click "Review first" | The editor jumps to a proposal; nothing is written | 5 s |
| 33 | Set up PALETTE `AGI Code: Reject All Diffs in File` | A question "AGI Code: Discard 2 pending changes in app.js without writing them?" with "Discard changes" and "Review first" | 10 s |
| 34 | Click "Discard changes" | Both proposals are gone, and a note says "AGI Code: discarded 2 pending changes in app.js." with "Restore discarded" | 5 s |
| 35 | Click "Restore discarded" in the note | Both proposals are back | 5 s |
| 36 | Press Command Shift Option U | The question to discard 2 pending changes | 5 s |
| 37 | Press Escape | The question closes and both proposals stay | 5 s |
| 38 | Set up PALETTE `AGI Code: Reject All Diffs (All Files)` | The same question | 10 s |
| 39 | Press Escape | Both proposals stay | 5 s |
| 40 | Press Command Shift Option Y | The question to write 2 pending changes | 5 s |
| 41 | Press Escape | Both proposals stay | 5 s |
| 42 | Set up PALETTE `AGI Code: Accept All Diffs (All Files)` | The same question | 10 s |
| 43 | Press Escape | Both proposals stay | 5 s |
| 44 | Click "Reject all 2" above line 1 of `app.js` | The question to discard 2 pending changes | 5 s |
| 45 | Press Escape | Both proposals stay | 5 s |
| 46 | Click "Accept all 2" above line 1 of `app.js` | The question to write 2 pending changes | 5 s |
| 47 | Click "Write changes" | Line 2 reads `return a + b;`, a second `add` stands at the end, no proposal is left, and the tab `app.js` shows the dot of a file that is not saved | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 48 | Loading | Press Command Z | `app.js` is as before the batch | 5 s |
| 49 | Loading | Click "Apply" on the code block | The button reads "Opening…" and then "Review opened", never nothing | 15 s |
| 50 | Repeated press | Click in `app.js` on the line of the proposal | The cursor blinks there | 5 s |
| 51 | Repeated press | Press Command Shift A | The code is in the file once and the proposal is gone | 5 s |
| 52 | Repeated press | Set up PALETTE `AGI Code: Accept Current Diff` | The command is not offered, because no change is proposed; the file is as before | 5 s |
| 53 | Session ends while idle | Not applicable: a proposal is kept on this computer and needs no account. | - | - |
| 54 | Session ends mid-action | Not applicable: a proposal is kept on this computer and needs no account. | - | - |
| 55 | Input limits | Open `package.json` in the editor | The file is in front | 10 s |
| 56 | Input limits | Click "Apply" on the code block | A warning "AGI Code: this javascript code does not belong in package.json, which is json, so nothing was proposed." and the button reads "Failed" | 10 s |
| 57 | Input limits | Close the tab `package.json` | `app.js` is in front | 5 s |
| 58 | Empty | Set up PALETTE `AGI Code: Accept Entire Patch Batch` | The command is not offered: it is the link "Accept all 2 of this reply" above a proposal, when a reply changes several files | 5 s |
| 59 | Empty | Set up PALETTE `AGI Code: Reject Entire Patch Batch` | The command is not offered: it is the link "Reject all 2 of this reply" above a proposal | 5 s |
| 60 | Error | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 61 | Error | Click "Apply" on the code block | The line above the function shows | 15 s |
| 62 | Error | Type `x` in line 2 of `app.js` | The letter is in the file; the proposal is not written | 5 s |
| 63 | Error | Press Command Shift Return | A warning "AGI Code: this file changed since the edit was proposed, so nothing was applied. Ask again to get a fresh edit." | 10 s |
| 64 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 65 | Offline | Set up PALETTE `AGI Code: Reject All Diffs (All Files)` | The question to discard the pending change | 10 s |
| 66 | Offline | Click "Discard changes" | The proposal is gone: this needs no connection | 5 s |
| 67 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 68 | Refresh | Set up PALETTE `AGI Code: Restore Discarded Changes` | The proposal is back | 10 s |
| 69 | Refresh | Set up PALETTE `Developer: Reload Window` | No proposal is left in `app.js` | 60 s |
| 70 | Refresh | Set up PALETTE `AGI Code: Restore Discarded Changes` | A warning "AGI Code: there are no discarded changes left to restore in this session." | 10 s |

### Pass

Nothing was written to the file except after an accept, and each command for several changes asked first with the number and the file.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run `git checkout -q .` in the folder under test, and click "Revert" if VS Code asks about `app.js`.

## Flow VSC-CMD-MARKS-01: Keep or undo what a reply wrote

Covers: `command:vscode/keep-agent-edit`, `command:vscode/undo-agent-edit`, `command:vscode/keep-all-agent-edits`, `command:vscode/undo-all-agent-edits`, `command:vscode/compare-agent-edit`, `command:vscode/next-change`, `command:vscode/previous-change`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, `app.js` open in the editor beside the AGI Code view.
- State: `app.js` as committed. A new chat, mode "Edit and run". The setting "Marks on agent edits" is on, as it is at first.
- Anchors: lines 2 and 6 of `app.js`; the AGI Code view.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA tool write_file {"path":"app.js","content":"export function add(a, b) {\n  return a + b;\n}\n\nexport function label(n) {\n  return \"n: \" + n;\n}\n"}` in the message box | The words are in the box | 5 s |
| 2 | Press Return | An answer ends, and `app.js` shows lines 2 and 6 in the colour of new lines; above line 2 stand "Keep", "Undo", "+1 −1, compare", "Keep all 2" and "Undo all 2", above line 6 the first three | 40 s |
| 3 | Hover line 2 | A small box "Before this reply:" with `return a - b;` | 10 s |
| 4 | Click "+1 −1, compare" above line 2 | A tab "app.js, before this reply and now" with the old text at the left and the file at the right | 15 s |
| 5 | Close that tab | `app.js` is in front, with its marks | 5 s |
| 6 | Click in `app.js` on line 1 | The cursor blinks there | 5 s |
| 7 | Press Option F5 | The cursor is on line 2 | 5 s |
| 8 | Press Option F5 | The cursor is on line 6 | 5 s |
| 9 | Press Shift Option F5 | The cursor is on line 2 | 5 s |
| 10 | Set up PALETTE `AGI Code: Next Change` | The cursor is on line 6 | 10 s |
| 11 | Set up PALETTE `AGI Code: Previous Change` | The cursor is on line 2 | 10 s |
| 12 | Click the arrow down "Next Change" at the right of the editor's title bar | The cursor is on line 6 | 5 s |
| 13 | Click the arrow up "Previous Change" beside it | The cursor is on line 2 | 5 s |
| 14 | Set up PALETTE `AGI Code: Compare with Before the Reply` | The tab "app.js, before this reply and now" | 15 s |
| 15 | Close that tab | `app.js` is in front | 5 s |
| 16 | Click "Undo" above line 2 | Line 2 reads `return a - b;` without colour; line 6 keeps its colour, and "Keep all" is gone | 5 s |
| 17 | Look at the tab of `app.js` | No dot: the file is saved with the earlier line | 5 s |
| 18 | Press Command Z | Line 2 reads `return a + b;` | 5 s |
| 19 | Click in `app.js` on line 6 | The cursor blinks there | 5 s |
| 20 | Set up PALETTE `AGI Code: Keep This Edit` | Line 6 has no colour and no links, and its words are the same | 10 s |
| 21 | Type `QA tool write_file {"path":"app.js","content":"export function add(a, b) {\n  return a * b;\n}\n\nexport function label(n) {\n  return \"n - \" + n;\n}\n"}` in the message box | The words are in the box | 5 s |
| 22 | Press Return | Both lines are coloured again | 40 s |
| 23 | Click in `app.js` on line 2 | The cursor blinks there | 5 s |
| 24 | Set up PALETTE `AGI Code: Undo This Edit` | Line 2 reads `return a + b;` again | 10 s |
| 25 | Set up PALETTE `AGI Code: Undo All Edits in File` | Line 6 reads `return "n: " + n;` again, and no line is coloured | 10 s |
| 26 | Look at the last answer in the AGI Code view | "1 file changed" with its counts, "Undo" and "Review", and the row "app.js" | 5 s |
| 27 | Type `QA tool write_file {"path":"app.js","content":"// new\n"}` in the message box | The words are in the box | 5 s |
| 28 | Press Return | A new list "1 file changed"; "Undo" stands on this list only, no longer on the one before it | 40 s |
| 29 | Click "Undo" on that list | A question "Undo the changes of this reply?" with "These files go back to how they were before this reply:" and `app.js`, and "Undo" and "Cancel" | 10 s |
| 30 | Click "Undo" in the question | `app.js` is as it was before that reply, and the list says "Undone" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Type `QA tool write_file {"path":"app.js","content":"export function add(a, b) {\n  return b + a;\n}\n\nexport function label(n) {\n  return \"#\" + n;\n}\n"}` in the message box | The words are in the box | 5 s |
| 32 | Loading | Press Return | No line is coloured until the answer ends, then both are | 40 s |
| 33 | Repeated press | Rapid-click "Undo" above line 2 | The earlier line 2 is back once, and line 6 is still coloured | 5 s |
| 34 | Session ends while idle | Not applicable: the marks are kept on this computer and need no account. | - | - |
| 35 | Session ends mid-action | Not applicable: the marks are kept on this computer and need no account. | - | - |
| 36 | Input limits | Type `x` at the start of line 1 of `app.js` | The letter is in the file, and line 6 keeps its colour | 5 s |
| 37 | Input limits | Type `x` in line 6 of `app.js` | The colour and the links of line 6 are gone: the line is yours now | 5 s |
| 38 | Empty | Set up PALETTE `AGI Code: Keep All Edits in File` | The command is not offered, because nothing is marked | 5 s |
| 39 | Error | Run `git checkout -q .` | The command returns with no words | 2 s |
| 40 | Error | Set up PALETTE `AGI Code: Undo All Edits in File` | The command is not offered, and `app.js` is as committed | 5 s |
| 41 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 42 | Offline | Type `QA tool write_file {"path":"app.js","content":"export function add(a, b) {\n  return a + b;\n}\n\nexport function label(n) {\n  return \"n: \" + n;\n}\n"}` in the message box | The words are in the box | 5 s |
| 43 | Offline | Press Return | Both lines are coloured: a Local model needs no connection | 40 s |
| 44 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 45 | Refresh | Set up PALETTE `Developer: Reload Window` | `app.js` holds what the reply wrote, and no line is coloured | 60 s |

### Pass

The marks stood on the lines the reply wrote and on no other, Keep changed nothing, and Undo brought back only the earlier lines.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run `git checkout -q .` in the folder under test, and click "Revert" if VS Code asks about `app.js`.

## Flow VSC-CMD-CLOUDCODE-01: The commands that need a Cloud model

Covers: `command:vscode/code-review`, `command:vscode/fix`, `command:vscode/suggest-command`, `command:vscode/send-feedback`, `command:vscode/export-diagnostics`, `command:vscode/personalize`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, signed in with "AGI Code: Sign In to AGI Cloud" as `lane-vscode`, `app.js` open.
- State: "AGI Code: Select Model" was run in a new chat and "Auto" chosen.
- Anchors: the editor with `app.js`; the notes at the bottom right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 2 | Set up PALETTE `AGI Code: Fix Issue` | A note "AGI Code: Fix Issues…" with "Cancel", then a tab "AGI Code, Fix Issues" with the test model's answer, because it holds no code to put in the file | 90 s |
| 3 | Set up PALETTE `AGI Code: Code Review` | A note "AGI Code: Running Code Review…" with "Cancel", then one note that says how many issues were found or why the answer could not be read. Write its words | 90 s |
| 4 | Set up PALETTE `AGI Code: Suggest Terminal Command` | A field "Describe what you need…" | 10 s |
| 5 | Type `list files` | The words are in the field | 5 s |
| 6 | Press Return | A list titled "AGI Code, Suggested Commands (AI-generated, verify before running)"; nothing runs | 60 s |
| 7 | Press Escape | The list closes and nothing ran | 5 s |
| 8 | Set up PALETTE `AGI Code: Personalization` | A list "AGI Code, Personalization" with "What should AGI call you?", "What do you do?", "Style", "Technical level", "Formatting", "Length", "Language", "Warmth", "Enthusiasm", "Headers and lists" and "Emoji" | 20 s |
| 9 | Choose "What should AGI call you?" | An empty field at the top of the window | 5 s |
| 10 | Type `QA name` | The words are in the field | 5 s |
| 11 | Press Return | The list is back, and that line says "QA name" | 20 s |
| 12 | Press Escape | The list closes | 5 s |
| 13 | Set up PALETTE `AGI Code: Send Feedback` | The list of three kinds | 10 s |
| 14 | Choose "General Feedback" | The field "Your feedback here…" | 5 s |
| 15 | Type `QA test, please ignore` | The words are in the field | 5 s |
| 16 | Press Return | A note "AGI Code: thanks, your feedback reached the team."; on this stack it stays in the local database | 30 s |
| 17 | Set up PALETTE `AGI Code: Export Diagnostics` | A window to save a file ending in `.json` | 30 s |
| 18 | Press Escape | No file was written and no note says it was | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 20 | Loading | Set up PALETTE `AGI Code: Code Review` | The note "AGI Code: Running Code Review…" stays until the result | 90 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Repeated press | Set up PALETTE `AGI Code: Code Review` | The note "AGI Code: Running Code Review…" | 10 s |
| 23 | Repeated press | Double-click "Cancel" in the note | The note goes away once, with no error | 10 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | Nothing changes on screen | 75 s |
| 25 | Session ends while idle | Set up PALETTE `AGI Code: Personalization` | A note that asks to sign in to AGI Cloud with "Sign in", or that personalization could not be loaded. Write which | 30 s |
| 26 | Session ends mid-action | Set up PALETTE `AGI Code: Send Feedback` | The list of three kinds | 10 s |
| 27 | Session ends mid-action | Choose "General Feedback" | The field "Your feedback here…" | 5 s |
| 28 | Session ends mid-action | Type `lost?` | The word is in the field | 5 s |
| 29 | Session ends mid-action | Press Return | A note that asks to sign in or says the feedback was not sent; it never says thanks | 30 s |
| 30 | Input limits | Set up PALETTE `AGI Code: Send Feedback` | The list of three kinds | 10 s |
| 31 | Input limits | Choose "Report a Bug" | The field "Your feedback here…" | 5 s |
| 32 | Input limits | Press Return | "Feedback cannot be empty." and the field stays open | 5 s |
| 33 | Input limits | Press Escape | The field closes and nothing is sent | 5 s |
| 34 | Empty | Close the tab `app.js` | No editor is open | 5 s |
| 35 | Empty | Set up PALETTE `AGI Code: Code Review` | The command is not offered without a file | 5 s |
| 36 | Error | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A code waits; it is approved in the browser as `lane-vscode` | 60 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 38 | Error | Set up PALETTE `AGI Code: Personalization` | An error "AGI Code: personalization could not be loaded," and a reason | 30 s |
| 39 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 40 | Offline | Set up PALETTE `AGI Code: Personalization` | An error "AGI Code: personalization could not be loaded, AGI Cloud could not be reached, check your connection." | 30 s |
| 41 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 42 | Refresh | Set up PALETTE `Developer: Reload Window` | The account is still signed in | 60 s |
| 43 | Refresh | Set up PALETTE `AGI Code: Personalization` | The line "What should AGI call you?" still says "QA name" | 20 s |
| 44 | Refresh | Press Escape | The list closes | 5 s |

### Pass

No answer changed a file or ran a command by itself, and every failure named what was not done.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run "AGI Code: Sign Out of AGI Cloud", and choose "agi-test-model" with "AGI Code: Select Model".
2. `pnpm dev:accounts reset lane-vscode`.

## Flow VSC-CMD-COUNCIL-01: Ask a council and follow it from the editor

Covers: `command:vscode/ask-council`, `command:vscode/follow-council`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, signed in with "AGI Code: Sign In to AGI Cloud" as `lane-vscode`, `app.js` open.
- State: run `pnpm dev:accounts reset lane-vscode` first; no council was started from this folder. The steps marked **Uses usage** start a real council, which is very high cost: run them only where the run allows it, and mark them BLOCKED otherwise. With the test model a council costs no money and ends with gaps; `QA long` makes each of its answers last about 40 seconds.
- Anchors: the lists and fields at the top of the window; the notes at the bottom right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Follow the Last Council` | A note "AGI Code: no council was started from this workspace. Your chats show the others." | 10 s |
| 2 | Drag from the start of line 1 to the end of line 3 of `app.js` | The function `add` is highlighted | 5 s |
| 3 | Set up PALETTE `AGI Code: Ask a Council` | A note "AGI Code: reading your councils", then a field "Ask a council" with "What should the council work on? Several models answer, review and decide." | 30 s |
| 4 | Type `QA long` | The words are in the field | 2 s |
| 5 | Press Return | A list with "Ask without the selected text" and "Send the selected text with the question", the second with `app.js` and "3 lines" | 5 s |
| 6 | Choose "Send the selected text with the question" | A list "Which council?" with "Default Council", then "Ready-made" with six, then "Your councils" when you saved some; each line says who takes part | 5 s |
| 7 | Choose "Low cost" | A question "Start this council?" that says a council is very high cost, "Usually uses" and "At most", "then it stops", with shares of your week, who takes part, that the answer is saved in your chats, and "What is sent:" with your question and the three lines of `app.js`. No amount of money | 30 s |
| 8 | Click "Cancel" in the question | It closes and nothing was started: no new chat on the web | 5 s |
| 9 | Set up PALETTE `AGI Code: Ask a Council` | The field "Ask a council" | 30 s |
| 10 | Type `QA long` | The words are in the field | 2 s |
| 11 | Press Return | The list about the selected text | 5 s |
| 12 | Choose "Ask without the selected text" | The list "Which council?" | 5 s |
| 13 | Choose "Low cost" | The question, and "What is sent:" holds only `QA long` | 30 s |
| 14 | Click "Start council" | **Uses usage.** A note "AGI Code: council" with "step 1 of 8, planning" and how many agents work; it changes as the council goes on | 60 s |
| 15 | Click "Cancel" on the note | A question "Stop this council?" with "Answers still being written are lost and no final answer is written. What it already used stays used.", "Stop council" and "Let it run" | 5 s |
| 16 | Click "Let it run" | A note that "the council goes on without this window" and how to follow it | 5 s |
| 17 | Set up PALETTE `AGI Code: Follow the Last Council` | The note with the step it is at now, not the first one | 20 s |
| 18 | Wait | A tab beside yours, named after the question, with the answer and "Council report" below it, and a note "AGI Code: your council finished with gaps. Its report says what is missing." with "Open chat". Your cursor stays where it was. A council without gaps says "your council has an answer." | 900 s |
| 19 | Click "Open chat" | The browser with the same question and the same answer | 20 s |

A council that waits says why in a note: "Approve and start" and "Read the plan"; "Raise limit" and "Finish now"; or "Resume"; each with "Stop council". Closing that note leaves it waiting. A Free account reads that Council is part of a plan, with "Upgrade your plan". Text of a file that must not leave this computer is not offered, and a note says so.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Set up PALETTE `AGI Code: Follow the Last Council` | The note "AGI Code: council" until the answer opens again; nothing new is started | 60 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Set up PALETTE `AGI Code: Ask a Council` | The field "Ask a council" | 30 s |
| 24 | Repeated press | Type `QA long` | The words are in the field | 2 s |
| 25 | Repeated press | Press Return | The list about the selected text | 5 s |
| 26 | Repeated press | Choose "Ask without the selected text" | The list "Which council?" | 5 s |
| 27 | Repeated press | Choose "Low cost" | The question "Start this council?" | 30 s |
| 28 | Repeated press | Double-click "Start council" | **Uses usage.** One council: one new chat on the web | 60 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | The note goes on until the next reading | 75 s |
| 30 | Session ends while idle | Set up PALETTE `AGI Code: Ask a Council` | An error "AGI Code: Your AGI Cloud session expired. Sign in again to continue." or a note "AGI Code: councils run in AGI Cloud. Sign in to use them." with "Sign in" | 30 s |
| 31 | Session ends mid-action | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A code waits; it is approved in the browser as `lane-vscode` | 60 s |
| 32 | Session ends mid-action | Set up PALETTE `AGI Code: Follow the Last Council` | The council went on without you: a later step or its answer | 30 s |
| 33 | Input limits | Set up PALETTE `AGI Code: Ask a Council` | The field | 30 s |
| 34 | Input limits | Press Return | The field closes and nothing starts | 5 s |
| 35 | Empty | Press Escape in every list and field of `AGI Code: Ask a Council` | Each closes the way out; nothing is started and no chat is made | 10 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 37 | Error | Set up PALETTE `AGI Code: Ask a Council` | An error "AGI Code: AGI Cloud could not do this" with the number of the error, or the server's own sentence | 40 s |
| 38 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 39 | Offline | Set up PALETTE `AGI Code: Ask a Council` | An error "AGI Code:" and that the connection failed | 40 s |
| 40 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Refresh | Set up PALETTE `Developer: Reload Window` | The window | 60 s |
| 42 | Refresh | Set up PALETTE `AGI Code: Follow the Last Council` | The same council as before the reload | 30 s |

### Pass

Nothing was sent before the question was answered with "Start council", everything sent was shown first, and leaving the note did not stop the council.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the command, what you saw word for word and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Follow a council that still works, click "Cancel" on the note, then "Stop council".
2. Delete the chats it made on the web, sign out with "AGI Code: Sign Out of AGI Cloud", and run `pnpm dev:accounts reset lane-vscode`.
