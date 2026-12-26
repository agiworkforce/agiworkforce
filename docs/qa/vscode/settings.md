# VS Code settings and the page "AGI Code Settings"

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The page "AGI Code Settings", and the settings of the extension that only VS Code's own settings page shows.

**Set up for this file.** **VSC-START**, **PALETTE name** and what an agent that may only click can do are in `vscode/chat-view.md`. **SETTING name** means: Set up PALETTE `Preferences: Open Settings (UI)` and type `agiWorkforce.` and the name in its search field. The page "AGI Code Settings" saves a change at once: a list or a switch when it is clicked, a field when the cursor leaves it. Its answer is one line at the bottom of the page. Every value goes to `~/agi-qa-vscode/data/User/settings.json`, so Reset is the file from step 4 of VSC-START.

## Covers

- `setting:vscode/model`, `setting:vscode/agent-mode`, `setting:vscode/agent-effort`
- `setting:vscode/agent-thinking`, `setting:vscode/agent-require-shell-approval`
- `setting:vscode/composer-follow-up-behavior`, `setting:vscode/composer-enter-behavior`
- `setting:vscode/composer-escape-stops`, `setting:vscode/chat-focus-view`, `setting:vscode/context-lines`
- `setting:vscode/context-warning-percent`, `setting:vscode/archive-inactive-sessions-days`
- `setting:vscode/cli-path`, `setting:vscode/chat-location`, `setting:vscode/chat-lock-editor-groups`
- `setting:vscode/use-terminal`, `setting:vscode/terminal-use-python-environment`
- `panel:vscode/settings-webview-content`, `setting:vscode/api-endpoint`, `setting:vscode/auto-apply-fixes`
- `setting:vscode/memory-enabled`, `setting:vscode/editor-context-auto-attach`
- `setting:vscode/editor-context-attach-open-file`, `setting:vscode/editor-context-save-open-file-before-send`
- `setting:vscode/editor-context-attach-selection`, `setting:vscode/respect-git-ignore`
- `setting:vscode/hover-enabled`, `setting:vscode/code-lens-enabled`, `setting:vscode/mark-agent-edits`, `setting:vscode/inline-completions-enabled`
- `setting:vscode/inline-completions-debounce-ms`, `setting:vscode/inline-completions-max-length`
- `setting:vscode/activate-on-startup`, `setting:vscode/telemetry-enabled`, `setting:vscode/opt-out-memory`
- `setting:vscode/opt-out-auto-apply-fixes`, `setting:vscode/opt-out-inline-completions`
- `setting:vscode/agent-plan-mode`, `setting:vscode/continue-after-reload`

## Flow VSC-SET-01: Change how chats and the CLI behave

Covers: `setting:vscode/model`, `setting:vscode/agent-mode`, `setting:vscode/agent-effort`, `setting:vscode/agent-thinking`, `setting:vscode/agent-require-shell-approval`, `setting:vscode/composer-follow-up-behavior`, `setting:vscode/composer-enter-behavior`, `setting:vscode/composer-escape-stops`, `setting:vscode/chat-focus-view`, `setting:vscode/continue-after-reload`, `setting:vscode/context-lines`, `setting:vscode/context-warning-percent`, `setting:vscode/archive-inactive-sessions-days`, `setting:vscode/cli-path`, `setting:vscode/chat-location`, `setting:vscode/chat-lock-editor-groups`, `setting:vscode/use-terminal`, `setting:vscode/terminal-use-python-environment`, `panel:vscode/settings-webview-content`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, window 1280 by 800.
- State: The settings file as in VSC-START, every other value at its default.
- Anchors: the list of sections at the left of the page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Open Settings` | A tab "AGI Code Settings" with, at its left, "Workspace" ("General", "Runtime", "Instructions & editor", "Usage & billing"), "Integrations" ("MCP servers", "Hooks", "Plugins", "Skills") and "Account" ("Cloud account") | 15 s |
| 2 | Look | "Model and reasoning" with "Model preference", "Approval mode", "Reasoning effort", "Extended thinking" and "Ask before every command" | 5 s |
| 3 | Click "Choose" beside "Model preference" | The list "AGI Code, Select Model" | 20 s |
| 4 | Press Escape | The list closes and "Model preference" still names "agi-test-model" | 5 s |
| 5 | Choose "Ask first" in "Approval mode" | The line at the bottom says "Approval mode saved." | 5 s |
| 6 | Choose "Bypass permissions" in "Approval mode" | A question "Turn on Bypass Permissions?" with "Cancel" and "Turn On Bypass Permissions" | 5 s |
| 7 | Click "Cancel" | The line says "The elevated control combination was not enabled. Your previous settings are unchanged.", and the list shows "Ask first" | 10 s |
| 8 | Choose "Edit and run" in "Approval mode" | "Approval mode saved." | 5 s |
| 9 | Choose "high" in "Reasoning effort" | "Reasoning effort saved."; the list runs from "none" to "max" | 5 s |
| 10 | Click the switch "Extended thinking" | "Extended thinking saved." and the switch is on | 5 s |
| 11 | Click the switch "Ask before every command" | "Ask before every command saved." and the switch is on | 5 s |
| 12 | Look | "Session behavior" with "Sending while a response runs", "Send key", "Escape stops response", "Focus view", "Continue after a reload", "Context lines", "Context warning" and "Archive inactive sessions" | 5 s |
| 13 | Choose "Steer current turn" in "Sending while a response runs" | The line at the bottom says it is saved; the other choice is "Queue next turn" | 5 s |
| 14 | Choose "Cmd/Ctrl+Enter" in "Send key" | "Send key saved."; the other choices are "Enter" and "Enter, or Cmd/Ctrl+Enter with several lines" | 5 s |
| 15 | Click the switch "Escape stops response" | "Escape stops response saved." | 5 s |
| 16 | Click the switch "Focus view" | "Focus view saved." | 5 s |
| 17 | Click the switch "Continue after a reload" | "Continue after a reload saved." and the switch is off | 5 s |
| 18 | Click the AGI symbol in the far left column | The view shows a chat, and under the box the mode button reads "Edit automatically", because every command now asks | 10 s |
| 19 | Type `QA long` in the message box | The words are in the box | 5 s |
| 20 | Press Return | The cursor goes to a new line in the box and nothing is sent | 5 s |
| 21 | Press Command Return | Numbered lines appear | 30 s |
| 22 | Type `a word` | The button beside the stop button reads "Steer" | 5 s |
| 23 | Clear the message box | The box is empty | 5 s |
| 24 | Press Escape | The lines stop and "Response stopped." shows | 10 s |
| 25 | Click "Runtime" on the page | "AGI CLI" with "AGI CLI path", "Open chat in", "Lock chat editor groups", "Use terminal" and "Use the selected Python environment" | 10 s |
| 26 | Look | "AGI CLI path" shows `~/agi-qa-vscode/bin/agi` | 5 s |
| 27 | Choose "Editor tab" in "Open chat in" | "Open chat in saved."; the other choice is "Sidebar" | 5 s |
| 28 | Set up PALETTE `AGI Code: Open Chat` | A tab "AGI Code" with a chat opens in the editor | 15 s |
| 29 | Close the tab "AGI Code" | The page "AGI Code Settings" is in front | 5 s |
| 30 | Click the switch "Lock chat editor groups" | "Lock chat editor groups saved." | 5 s |
| 31 | Click the switch "Use the selected Python environment" | The line at the bottom says it is saved | 5 s |
| 32 | Click the switch "Use terminal" | "Use terminal saved." | 5 s |
| 33 | Set up PALETTE `AGI Code: Open Chat` | A terminal opens and starts the `agi` of the test folder | 30 s |
| 34 | Click the switch "Use terminal" on the page | The switch is off and "Use terminal saved." shows | 5 s |
| 35 | Look | "Agent configuration file" with a path in `agi-qa-vscode/home`, "Open config.toml", "Restart local runtime" and "Configuration docs" | 5 s |
| 36 | Click "Open config.toml" | The file opens in the editor, and a note says to restart the local runtime after changing it | 15 s |
| 37 | Switch to the tab "AGI Code Settings" | The page shows "Runtime" | 5 s |
| 38 | Click "Restart local runtime" | A note "AGI Code: Local runtime restarted in 1 workspace." | 30 s |
| 39 | Click "Configuration docs" | The browser opens the documentation of `localhost:3000` | 20 s |
| 40 | Switch to the VS Code window | The page shows "Runtime" | 5 s |
| 41 | Look | Lower down "Where your data goes" with "Local models", "Your own provider key", "AGI Cloud", "Session history" and "Memory", then "Privacy settings", "Memory" and "Who processes AGI Cloud requests" | 5 s |
| 42 | Click "Who processes AGI Cloud requests" | The browser opens the list of companies on `localhost:3000` | 20 s |
| 43 | Switch to the VS Code window | The page shows "Runtime" | 5 s |
| 44 | Click "Open VS Code settings", at the bottom of the left list | VS Code's own settings page, filtered to the extension | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 45 | Loading | Set up PALETTE `AGI Code: Open Settings` | The page is in front with your values; none is empty | 15 s |
| 46 | Repeated press | Set up PALETTE `AGI Code: Open Settings` | There is still one tab "AGI Code Settings" | 5 s |
| 47 | Session ends while idle | Not applicable: these settings are kept on this computer and need no account. | - | - |
| 48 | Session ends mid-action | Not applicable: these settings are kept on this computer and need no account. | - | - |
| 49 | Input limits | Click "General" on the page | The section "Model and reasoning" | 5 s |
| 50 | Input limits | Clear "Context lines" | The field is empty | 5 s |
| 51 | Input limits | Type `501` | The number is in the field | 5 s |
| 52 | Input limits | Press Tab | "Context lines must be at most 500." in red at the bottom; the settings file has no such line | 5 s |
| 53 | Input limits | Clear "Context lines" | The field is empty | 5 s |
| 54 | Input limits | Type `-1` | The number is in the field | 5 s |
| 55 | Input limits | Press Tab | "Context lines must be at least 0." | 5 s |
| 56 | Input limits | Clear "Context warning" | The field is empty | 5 s |
| 57 | Input limits | Type `101` | The number is in the field | 5 s |
| 58 | Input limits | Press Tab | "Context warning must be at most 100." | 5 s |
| 59 | Input limits | Clear "Archive inactive sessions" | The field is empty | 5 s |
| 60 | Input limits | Type `366` | The number is in the field | 5 s |
| 61 | Input limits | Press Tab | "Archive inactive sessions must be at most 365." | 5 s |
| 62 | Empty | Clear "Context lines" | The field is empty | 5 s |
| 63 | Empty | Press Tab | "Context lines must be a whole number." | 5 s |
| 64 | Empty | Click "Runtime" | The section "AGI CLI" | 5 s |
| 65 | Empty | Clear "AGI CLI path" | The field is empty | 5 s |
| 66 | Empty | Press Tab | "AGI CLI path cannot be empty." | 5 s |
| 67 | Error | Type `/nope/agi` in "AGI CLI path" | The path is in the field | 5 s |
| 68 | Error | Press Tab | "AGI CLI path saved." | 5 s |
| 69 | Error | Set up PALETTE `AGI Code: Check the CLI in This Environment` | An error that starts "AGI Code:", names `/nope/agi` and says how to set the path | 15 s |
| 70 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 71 | Offline | Click the switch "Lock chat editor groups" | "Lock chat editor groups saved.": saving needs no connection | 5 s |
| 72 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 73 | Refresh | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 74 | Refresh | Set up PALETTE `AGI Code: Open Settings` | Every value that said "saved." is still set, and the refused numbers are not | 15 s |
| 75 | Refresh | Click the AGI symbol in the far left column | The view shows the chat | 10 s |
| 76 | Refresh | Type `QA long` in the message box | The words are in the box | 5 s |
| 77 | Refresh | Press Command Return | Numbered lines appear | 30 s |
| 78 | Refresh | Set up PALETTE `Developer: Reload Window` | The chat is back with "Response stopped." and "Retry", and nothing goes on by itself, because "Continue after a reload" is off | 60 s |
| 79 | Refresh | Set up PALETTE `AGI Code: Open Settings` | The page is in front | 15 s |
| 80 | Refresh | Click the switch "Continue after a reload" | "Continue after a reload saved." and the switch is on | 5 s |
| 81 | Refresh | Type `QA long` in the message box of the chat | The words are in the box | 5 s |
| 82 | Refresh | Press Command Return | Numbered lines appear | 30 s |
| 83 | Refresh | Set up PALETTE `Developer: Reload Window` | The chat is back, with one new message that starts "The window reloaded while you were working." and an answer below it | 60 s |

### Pass

Each value that said "saved." was used by the chat and survived a reload, and each value out of range was refused by name.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the setting, what you saw word for word and how long you waited.

### Reset

1. Write the lines of step 4 of VSC-START to `~/agi-qa-vscode/data/User/settings.json` again.

## Flow VSC-SET-02: Instructions, editor context, decorations and telemetry

Covers: `setting:vscode/api-endpoint`, `setting:vscode/auto-apply-fixes`, `setting:vscode/memory-enabled`, `setting:vscode/editor-context-auto-attach`, `setting:vscode/editor-context-attach-open-file`, `setting:vscode/editor-context-save-open-file-before-send`, `setting:vscode/editor-context-attach-selection`, `setting:vscode/respect-git-ignore`, `setting:vscode/hover-enabled`, `setting:vscode/code-lens-enabled`, `setting:vscode/mark-agent-edits`, `setting:vscode/inline-completions-enabled`, `setting:vscode/inline-completions-debounce-ms`, `setting:vscode/inline-completions-max-length`, `setting:vscode/activate-on-startup`, `setting:vscode/telemetry-enabled`, `panel:vscode/settings-webview-content`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, signed out, `app.js` open.
- State: No custom instructions are saved. The browser is signed in as `lane-vscode` at `localhost:3000`.
- Anchors: the section list; the two large fields under "Custom instructions".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Open Settings` | The tab "AGI Code Settings" | 15 s |
| 2 | Click "Runtime" | The section "AGI CLI" | 5 s |
| 3 | Look | Under "Cloud-backed editor utilities": "API endpoint" with `http://localhost:3000/api/llm/v1` and "Auto-apply fixes", switched off; never change the address | 5 s |
| 4 | Click the switch "Auto-apply fixes" | "Auto-apply fixes saved." | 5 s |
| 5 | Click the switch "Auto-apply fixes" | The switch is off again | 5 s |
| 6 | Click "Instructions & editor" | "Custom instructions", "Memory", "Editor context", "Editor surfaces", "Inline completions", "Startup" and "Telemetry" | 5 s |
| 7 | Look | "Save host instructions" and "Save workspace override" are greyed out, and "Effective turn prelude" says "No custom instructions are active." | 5 s |
| 8 | Type `Prefer focused changes.` in "Host default" | The words stand in the field, "23 / 8,000" under it, and "Save host instructions" can be pressed | 5 s |
| 9 | Click "Save host instructions" | "Host instructions saved.", and "Effective turn prelude" shows the words | 15 s |
| 10 | Type `Answer briefly.` in the second field, whose grey words read "Optional instructions for only this workspace." | "15 / 8,000" under it | 5 s |
| 11 | Click "Save workspace override" | "Workspace instruction override saved.", and "Effective turn prelude" shows "Answer briefly." | 15 s |
| 12 | Click "Custom-instruction docs" | The browser opens the documentation of `localhost:3000` | 20 s |
| 13 | Switch to the VS Code window | The page shows "Instructions & editor" | 5 s |
| 14 | Click the switch "Use saved memory facts" | The switch is off and the line at the bottom says it is saved | 5 s |
| 15 | Click "Review saved facts" | The list "AGI Code, Memory", with "Turn account memory on" | 10 s |
| 16 | Press Escape | The list closes | 5 s |
| 17 | Click the switch "Attach the open file" | The switch is off and the line says it is saved | 5 s |
| 18 | Click "New chat" in the AGI Code view | No card "app.js" stands above the message box | 10 s |
| 19 | Click the switch "Attach the open file" | The switch is on again | 5 s |
| 20 | Click the switch "Save the attached file before sending" | The switch is on | 5 s |
| 21 | Click the switch "Attach selected text" | The switch is off | 5 s |
| 22 | Click the switch "Attach the active editor" | The switch is off | 5 s |
| 23 | Click the switch "Respect .gitignore" | The switch is off | 5 s |
| 24 | Click the switch "Hover actions" | "Hover actions saved." | 5 s |
| 25 | Click the switch "Code lenses" | "Code lenses saved." | 5 s |
| 26 | Click the switch "Marks on agent edits" | The switch is off, and "Marks on agent edits saved." | 5 s |
| 27 | Click the tab `app.js` | Above each function stand "Ask", "Write tests", "Refactor" and "Write docs" | 10 s |
| 28 | Hover the word `label` | A small box "AGI Code" with "Explain", "Fix" and "Tests" | 10 s |
| 29 | Switch to the tab "AGI Code Settings" | The page as before | 5 s |
| 30 | Click the switch "Ghost-text completions" | The switch is on, and a note says "Code inline completions need Cloud sign-in or an AGI API key." with "Open account" | 10 s |
| 31 | Click the switch "Connect when the window opens" | The switch is on | 5 s |
| 32 | Click the switch "Share usage events" | The switch is on; under it stands "Product analytics for your account" with "Manage" | 5 s |
| 33 | Click "Manage" beside "Product analytics for your account" | The browser opens the privacy settings of `localhost:3000` | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Click "General" on the page | The section shows at once | 5 s |
| 35 | Loading | Click "Instructions & editor" | The saved words are still in both fields | 5 s |
| 36 | Repeated press | Type ` Be exact.` at the end of "Host default" | "Save host instructions" can be pressed | 5 s |
| 37 | Repeated press | Double-click "Save host instructions" | "Host instructions saved." once, and the button is greyed out | 10 s |
| 38 | Session ends while idle | Not applicable: these settings are kept on this computer and need no account. | - | - |
| 39 | Session ends mid-action | Not applicable: these settings are kept on this computer and need no account. | - | - |
| 40 | Input limits | Clear "Host default" | "0 / 8,000" | 5 s |
| 41 | Input limits | Paste 8,001 letters `a` in "Host default" | The field holds 8,000 of them: "8,000 / 8,000" | 5 s |
| 42 | Input limits | Clear "Request delay" | The field is empty | 5 s |
| 43 | Input limits | Type `49` | The number is in the field | 5 s |
| 44 | Input limits | Press Tab | "must be at least 50." in the line at the bottom | 5 s |
| 45 | Input limits | Clear "Maximum suggestion length" | The field is empty | 5 s |
| 46 | Input limits | Type `5001` | The number is in the field | 5 s |
| 47 | Input limits | Press Tab | "must be at most 5000." in the line at the bottom | 5 s |
| 48 | Empty | Clear "Host default" | The grey example "For example: Prefer focused changes, explain tradeoffs, and run relevant tests." is back | 5 s |
| 49 | Empty | Click "Save host instructions" | "Host instructions saved.": an empty field takes the instructions away | 10 s |
| 50 | Error | Look | A refused number is said in red and is never saved, as in the steps above | 5 s |
| 51 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 52 | Offline | Click the switch "Hover actions" | "Hover actions saved.": saving needs no connection | 5 s |
| 53 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 54 | Refresh | Type `not saved` in "Host default" | The words are in the field | 5 s |
| 55 | Refresh | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 56 | Refresh | Set up PALETTE `AGI Code: Open Settings` | Under "Instructions & editor" the workspace words "Answer briefly." are kept and "not saved" is gone | 15 s |

### Pass

Both instruction fields were saved and shown in the prelude, every switch was kept, and no number out of range was saved.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the setting, what you saw word for word and how long you waited.

### Reset

1. Clear both instruction fields and save each.
2. Write the lines of step 4 of VSC-START to `~/agi-qa-vscode/data/User/settings.json` again.

## Flow VSC-SET-03: Usage, integrations and the Cloud account

Covers: `panel:vscode/settings-webview-content`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START, signed out, window 1280 by 800. The browser is signed in as `lane-vscode` at `localhost:3000`.
- State: No MCP server, plugin or hook of your own is set up.
- Anchors: the section list at the left of the page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PALETTE `AGI Code: Open Settings` | The tab "AGI Code Settings" | 15 s |
| 2 | Click "Usage & billing" | "Your plan" with "No AGI subscription connected", "Sign in to AGI Cloud" and "Compare plans", then "Usage history" and "Account-level controls live on Web" | 10 s |
| 3 | Click "Compare plans" | The browser opens the pricing page of `localhost:3000`; buy nothing | 20 s |
| 4 | Switch to the VS Code window | The page as before | 5 s |
| 5 | Click "Sign in to AGI Cloud" | The browser opens "Connect a device." and a note in VS Code shows the same code | 30 s |
| 6 | Click "Approve device" in the browser | "Device connected." | 20 s |
| 7 | Switch to the VS Code window | The page names the plan of `lane-vscode` and its address, and "Billing" stands beside "Compare plans" | 40 s |
| 8 | Look | "Plan usage" or its windows, with a number and when it resets. Write what "Usage history" says | 20 s |
| 9 | Click "Billing" beside "Compare plans" | The browser opens the billing settings of `localhost:3000`; buy nothing | 20 s |
| 10 | Switch to the VS Code window | The page as before | 5 s |
| 11 | Look | If a row "Credits" shows, it has a number and "Add credits". Write whether it shows | 5 s |
| 12 | Click "Session usage" | The list "AGI Code, Account & Usage" | 30 s |
| 13 | Press Escape | The list closes | 5 s |
| 14 | Click "Manage usage on Web" | The browser opens the usage settings of `localhost:3000` | 20 s |
| 15 | Switch to the VS Code window | The page as before | 5 s |
| 16 | Click "MCP servers" | "Servers" with "No MCP servers are configured yet." and "+ Add server", then "Cloud connectors"; "From plugins" shows only when a plugin brings a server | 20 s |
| 17 | Click "+ Add server" | A field "A name for the server" at the top of the window | 10 s |
| 18 | Press Escape | The field closes and no server is added | 5 s |
| 19 | Click "Manage Cloud connectors ↗" | The browser opens the connectors of `localhost:3000` | 20 s |
| 20 | Switch to the VS Code window | The page as before | 5 s |
| 21 | Click "Hooks" | "Local automation" with "Manage hooks" | 5 s |
| 22 | Click "Manage hooks" | The list "AGI Code, Hooks" with "Add a hook" | 20 s |
| 23 | Press Escape | The list closes | 5 s |
| 24 | Click "Plugins" | "Installed plugins" with "No plugins are installed yet.", and "Cloud directory" | 10 s |
| 25 | Click "Manage plugins" | The list "AGI Code, Plugins" | 20 s |
| 26 | Press Escape | The list closes | 5 s |
| 27 | Click "Open Cloud directory ↗" | The browser opens the connectors of `localhost:3000` | 20 s |
| 28 | Switch to the VS Code window | The page as before | 5 s |
| 29 | Click "Skills" | "Loaded skills" with the skills that come with the CLI, each with a switch where it can be turned off | 10 s |
| 30 | Click "Manage skills" | The list "AGI Code, Skills" | 20 s |
| 31 | Press Escape | The list closes | 5 s |
| 32 | Click "Cloud account" | The name and plan of `lane-vscode` with "Sign out", then "Account and organization" | 10 s |
| 33 | Click "Manage account on Web ↗" | The browser opens the account settings of `localhost:3000` | 20 s |
| 34 | Switch to the VS Code window | The page as before | 5 s |
| 35 | Click "Account & usage" | The list "AGI Code, Account & Usage" | 30 s |
| 36 | Press Escape | The list closes | 5 s |
| 37 | Click "Usage on Web" | The browser opens the usage settings of `localhost:3000` | 20 s |
| 38 | Switch to the VS Code window | The page as before | 5 s |
| 39 | Click "Team & Enterprise" | The browser opens the page for teams on `localhost:3000` | 20 s |
| 40 | Switch to the VS Code window | The page as before | 5 s |
| 41 | Drag the edge of the side bar to the right until the page is about 500 wide | The section names stand in one row above the page, with an arrow at its right end ("Show more settings sections") | 10 s |
| 42 | Click that arrow ("Show more settings sections") | The row moves, and an arrow stands at its left end ("Show previous settings sections") | 5 s |
| 43 | Click the arrow at the left end ("Show previous settings sections") | The first names are back | 5 s |
| 44 | Drag the edge of the side bar back to the left | The section names stand at the left again | 10 s |
| 45 | Click "Sign out" | "AGI Cloud not connected" with "Sign in" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 46 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 47 | Loading | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 48 | Loading | Set up PALETTE `AGI Code: Open Settings` | The page shows its fields at once; signed out it asks nothing of the server | 20 s |
| 49 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 50 | Repeated press | Click "Hooks" | "Local automation" | 5 s |
| 51 | Repeated press | Double-click "Manage hooks" | One list "AGI Code, Hooks" is open | 15 s |
| 52 | Repeated press | Press Escape | The list closes | 5 s |
| 53 | Input limits | Not applicable: this part of the page has no field to type in. | - | - |
| 54 | Empty | Click "Plugins" | "No plugins are installed yet.", not an empty space | 10 s |
| 55 | Offline | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A code waits; it is approved in the browser | 60 s |
| 56 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 57 | Offline | Click "Hooks" | "Local automation": the page itself needs no connection | 5 s |
| 58 | Offline | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 59 | Offline | Set up PALETTE `AGI Code: Open Settings` | The page opens; under "Usage & billing" it says that details are temporarily unavailable, and shows no made-up number. Write its words | 40 s |
| 60 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 61 | Error | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 62 | Error | Set up PALETTE `AGI Code: Open Settings` | The same as without a connection: words, and no made-up number | 40 s |
| 63 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 64 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 75 s |
| 65 | Session ends while idle | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 66 | Session ends while idle | Set up PALETTE `AGI Code: Open Settings` | Under "Cloud account": "AGI Cloud session expired" with "Sign in again" | 40 s |
| 67 | Session ends mid-action | Click "Sign in again" under "Cloud account" | The browser opens "Connect a device." with a new code | 30 s |
| 68 | Refresh | Set up PALETTE `Developer: Reload Window` | No sign-in waits any more, and nobody is signed in | 60 s |

### Pass

Every section opened, every link went to the local stack, and nothing was bought or added.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the setting, what you saw word for word and how long you waited.

### Reset

1. Run "AGI Code: Sign Out of AGI Cloud".
2. `pnpm dev:accounts reset lane-vscode`.

## Flow VSC-SET-04: The settings only VS Code's own page shows

Covers: `setting:vscode/opt-out-memory`, `setting:vscode/opt-out-auto-apply-fixes`, `setting:vscode/opt-out-inline-completions`, `setting:vscode/agent-plan-mode`, `setting:vscode/inline-completions-enabled`

First run: to confirm

### Preconditions and visual anchors

- Start: set up VSC-START.
- State: None of these settings is in the settings file.
- Anchors: the search field at the top of VS Code's settings page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up SETTING `optOut.memory` | One box, not ticked, with words that start "Keep memory off here." and end "It can only turn memory off, never on." | 10 s |
| 2 | Click the box | The box is ticked | 5 s |
| 3 | Set up PALETTE `AGI Code: Turn Memory On or Off` | Memory was on, so it is turned off as asked: "Memory turned off in your user settings, saved facts stay stored but are not sent." | 10 s |
| 4 | Set up PALETTE `AGI Code: Turn Memory On or Off` | A note "Memory stays off here because agiWorkforce.optOut.memory is on for this workspace. Your user setting was not changed." | 10 s |
| 5 | Set up SETTING `optOut.autoApplyFixes` | One box, not ticked, with words that start "Always show a diff before an AI fix is applied here." | 10 s |
| 6 | Click the box | The box is ticked | 5 s |
| 7 | Set up SETTING `optOut.inlineCompletions` | One box, not ticked, with words that start "Keep inline completions off here." | 10 s |
| 8 | Click the box | The box is ticked | 5 s |
| 9 | Set up SETTING `agent.planMode` | A box struck out or marked as old, with the advice "Use AGI Code: Open Settings and choose Agent mode → Plan instead." | 10 s |
| 10 | Set up SETTING `inlineCompletions.enabled` | A box, not ticked, that says "Only your own user settings can turn this on." | 10 s |
| 11 | Click "Workspace" under the search field | The box is not offered there, because VS Code keeps this setting for the user | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up SETTING `model` | The line "Model" shows "agi-test-model" | 10 s |
| 13 | Repeated press | Set up SETTING `optOut.memory` | The box is ticked | 10 s |
| 14 | Repeated press | Double-click the box | It is ticked as before, with no error | 5 s |
| 15 | Session ends while idle | Not applicable: VS Code keeps these settings in a file on this computer. | - | - |
| 16 | Session ends mid-action | Not applicable: VS Code keeps these settings in a file on this computer. | - | - |
| 17 | Input limits | Set up SETTING `contextLines` | A field with "50" | 10 s |
| 18 | Input limits | Clear the field | The field is empty | 5 s |
| 19 | Input limits | Type `501` | VS Code says under the field that the value must be 500 or less | 5 s |
| 20 | Empty | Set up SETTING `nothing-here` | "No Settings Found" | 10 s |
| 21 | Error | Not applicable: VS Code writes the file itself, and this stack cannot make that write fail. | - | - |
| 22 | Offline | Not applicable: VS Code keeps these settings in a file on this computer and asks no server. | - | - |
| 23 | Refresh | Set up PALETTE `Developer: Reload Window` | The window is back | 60 s |
| 24 | Refresh | Set up SETTING `optOut.autoApplyFixes` | The box is still ticked | 10 s |

### Pass

Each "keep it off here" box was kept, and memory could not be turned on while its box was ticked.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, the setting, what you saw word for word and how long you waited.

### Reset

1. Write the lines of step 4 of VSC-START to `~/agi-qa-vscode/data/User/settings.json` again. Turn memory on again with "AGI Code: Turn Memory On or Off".
