# CLI: slash commands about the session, tools and account

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The commands typed in the chat screen of `agi` that are not in `cli/install-sign-in-and-chat.md`. Words were read from the built program 0.0.11 on Linux, in a Local chat. A Mac has a clipboard and a system sandbox, so the lines of `/copy`, `/sandbox` and `/doctor` differ there.

**Set up for this file.** **CLI-CHAT** is **CLI-READY** from `cli/install-sign-in-and-chat.md`, which ends on the chat screen. A computer-use agent that may not type in a terminal writes BLOCKED. Typing `/` opens a list headed "Commands". Return runs what you typed when it names a command, and a line is marked only when Return would run it. **MODEL-CLOUD**: run `agi models list`, take the first id under Anthropic and write it down; where a step says `MODEL-CLOUD`, type that id.

## Covers

- `slash:cli/model`, `slash:cli/models`, `slash:cli/plan`, `slash:cli/fast`, `slash:cli/fallback`
- `slash:cli/output-style`, `slash:cli/theme`, `slash:cli/statusline`, `slash:cli/tui`
- `slash:cli/debug`, `slash:cli/status`, `slash:cli/config`, `slash:cli/cost`, `slash:cli/stats`, `slash:cli/usage`
- `slash:cli/context`, `slash:cli/personalize`, `slash:cli/privacy-settings`, `slash:cli/privacy-mode`
- `slash:cli/continue-with-your-key`, `slash:cli/continue-with-cloud`, `slash:cli/passes`, `slash:cli/desktop`
- `slash:cli/mobile`, `slash:cli/table`, `slash:cli/copy`, `slash:cli/history`, `slash:cli/save`, `slash:cli/tag`
- `slash:cli/fork`, `slash:cli/thread`, `slash:cli/threads`, `slash:cli/diff`, `slash:cli/compact`
- `slash:cli/continue`, `slash:cli/continue-elsewhere`, `slash:cli/think-back`, `slash:cli/search`
- `slash:cli/advisor`, `slash:cli/clear`, `slash:cli/help`, `slash:cli/doctor`, `slash:cli/feedback`
- `slash:cli/team-onboarding`, `slash:cli/terminal-setup`, `slash:cli/pr-comments`, `slash:cli/autofix-pr`
- `slash:cli/auto-mode-setup`, `slash:cli/upgrade`, `slash:cli/security-review`, `slash:cli/ultrareview`
- `slash:cli/powerup`, `slash:cli/tools`, `slash:cli/permissions`, `slash:cli/sandbox`, `slash:cli/hooks`
- `slash:cli/mcp`, `slash:cli/skills`, `slash:cli/plugin`, `slash:cli/agents`, `slash:cli/tasks`, `slash:cli/team`
- `slash:cli/control`, `slash:cli/memory`, `slash:cli/chrome`, `slash:cli/add-dir`, `slash:cli/files`
- `slash:cli/voice`, `slash:cli/schedule`, `slash:cli/create-skill`, `slash:cli/save-skill`, `slash:cli/save-routine`
- `slash:cli/workflow`

## Flow CLI-SLASH-MODEL-01: Model, look, numbers and the Local boundary

Covers: `slash:cli/model`, `slash:cli/models`, `slash:cli/plan`, `slash:cli/fast`, `slash:cli/fallback`, `slash:cli/output-style`, `slash:cli/theme`, `slash:cli/statusline`, `slash:cli/tui`, `slash:cli/debug`, `slash:cli/status`, `slash:cli/config`, `slash:cli/cost`, `slash:cli/stats`, `slash:cli/usage`, `slash:cli/context`, `slash:cli/personalize`, `slash:cli/privacy-settings`, `slash:cli/privacy-mode`, `slash:cli/continue-with-your-key`, `slash:cli/continue-with-cloud`, `slash:cli/passes`, `slash:cli/desktop`, `slash:cli/mobile`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1 to 2, 4 to 21, 23 to 24, 26 to 41, 43 to 49, 51 to 62, 64 to 66, 68 to 76, 78 to 79, 83 to 87, 89, 91 to 97, 99 to 100, 102, 105 to 106.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CHAT, window at least 120 columns by 40 rows.
- State: A new Local chat.
- Anchors: the header line; the box "Message AGI... / for commands"; the mode "Default" at the bottom left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `/model` | "/model" is marked | 2 s |
| 2 | Press Return | A box "Models Local · Your key · Managed" with "/ type to filter by name or provider...", a part "Local · on-device · private · free" holding `agi-test-model`, and a part "Your key · billed by your provider" | 5 s |
| 3 | Press Escape | The box closes and the model is unchanged | 2 s |
| 4 | Type `/model nope` | "/model nope" stands at the top of the list | 2 s |
| 5 | Press Return | "Model switch failed: Unknown model 'nope'." and the commands `agi models scan` and `agi models list` | 3 s |
| 6 | Type `/models` | "/models" is marked | 2 s |
| 7 | Press Return | "Available models:" and one line per model with its context size and credit prices | 5 s |
| 8 | Type `/plan` | "/plan" is marked | 2 s |
| 9 | Press Return | The mode reads "Plan" and "Plan, read-only tools only, no file edits. The model plans before acting." | 3 s |
| 10 | Type `/plan` | "/plan" is marked | 2 s |
| 11 | Press Return | The mode reads "Default" again | 3 s |
| 12 | Type `/fast` | "/fast" is marked | 2 s |
| 13 | Press Return | "Fast mode unchanged: LM Studio names no fast model of its own, so there is nothing to switch to. Choose one with /config set fast-model <model>." | 3 s |
| 14 | Type `/fallback` | "/fallback" is marked | 2 s |
| 15 | Press Return | "No fallback chain set. Restart with --fallback-model <model> or -m a,b,c." | 3 s |
| 16 | Type `/output-style` | "/output-style" is marked | 2 s |
| 17 | Press Return | "Active: default" and the styles "default", "proactive", "concise", "explanatory", "learning" and "study" | 3 s |
| 18 | Type `/output-style explanatory` | "/output-style explanatory" stands at the top of the list | 2 s |
| 19 | Press Return | "Output style: explanatory (applies on next turn)" | 3 s |
| 20 | Type `/theme` | "/theme" is marked | 2 s |
| 21 | Press Return | A box "Theme" with "Auto", "Dark", "Light", "Ansi", "High Contrast Dark", "High Contrast Light", "Colorblind" and a preview | 3 s |
| 22 | Press Escape | The box closes and the colours are unchanged | 2 s |
| 23 | Type `/statusline` | "/statusline" is marked | 2 s |
| 24 | Press Return | "Statusline setup (↑↓ navigate · Space toggle · Enter save · Esc cancel)" with "model", "tokens", "cost", "branch", "mode" and "context" | 3 s |
| 25 | Press Escape | The box closes with nothing saved | 2 s |
| 26 | Type `/tui` | "/tui" is marked | 2 s |
| 27 | Press Return | "Current renderer: fullscreen (TUI)" and how to switch | 3 s |
| 28 | Type `/debug` | "/debug" is marked | 2 s |
| 29 | Press Return | "Debug mode ON, verbose tool output and hook traces enabled." | 3 s |
| 30 | Type `/debug` | "/debug" is marked | 2 s |
| 31 | Press Return | "Debug mode OFF." | 3 s |
| 32 | Type `/status` | "/status" is marked | 2 s |
| 33 | Press Return | "Account: not signed in (agi login)", "Version:", "Model: agi-test-model", "Provider: LM Studio", "Mode: Default", "Sandbox:", "Turns:", "Tokens:", "Context:", "Session:", "Worktree:" and "AGI Cloud: not used by this local session" | 5 s |
| 34 | Type `/config` | "/config" is marked | 2 s |
| 35 | Press Return | "Sources:" with the two files, "Model:", "Provider:" and "Providers:" with "(not set)" for keys | 5 s |
| 36 | Type `/cost` | "/cost" is marked | 2 s |
| 37 | Press Return | "Turns:" and "Tokens:" with "(no cost, local model)" | 3 s |
| 38 | Type `/stats` | "/stats" is marked | 2 s |
| 39 | Press Return | "Session stats" with "turns", "input tokens", "output tokens" and "checkpoints" | 3 s |
| 40 | Type `/usage` | "/usage" is marked | 2 s |
| 41 | Press Return | A panel "Usage" with "Account usage", "Unavailable: Local: nothing is sent to your AGI cloud account in this mode." and "Session estimate (priced locally, not the billed figure)" | 5 s |
| 42 | Press Escape | The panel closes | 2 s |
| 43 | Type `/context` | "/context" is marked | 2 s |
| 44 | Press Return | "Context:" with a bar and token count, and "In context:" with "System prompt" and "Conversation" | 3 s |
| 45 | Type `/image` | "/image works in a Cloud chat, and this chat is Local" is marked | 2 s |
| 46 | Press Return | "/image works in a Cloud chat, and this chat is Local. Choose a Cloud model in /model to start one." | 3 s |
| 47 | Type `/personalize` | "/personalize works in a Cloud chat" is marked | 2 s |
| 48 | Press Return | The same sentence about `/personalize` | 3 s |
| 49 | Type `/new` | "/new" is marked | 2 s |
| 50 | Press Return | A new, empty conversation | 3 s |
| 51 | Type `/privacy-settings` | "/privacy-settings" is marked | 2 s |
| 52 | Press Return | "Privacy settings", "Active mode: Local (no prompt, chat, or file context should leave this device)", "Telemetry:", "History:", "Model training:" and "Retention:" | 5 s |
| 53 | Type `/privacy-mode local` | "/privacy-mode local" stands at the top of the list | 2 s |
| 54 | Press Return | "Privacy mode unchanged: Local" | 3 s |
| 55 | Type `/privacy-mode cloud` | "/privacy-mode cloud" stands at the top of the list | 2 s |
| 56 | Press Return | "Privacy mode was not changed." and that Local to Managed Cloud needs `/continue-with-cloud` | 3 s |
| 57 | Type `/continue-with-your-key` | "/continue-with-your-key" is marked | 2 s |
| 58 | Press Return | "Unable to draft a continuation with your key: Selected provider routes through Local mode, not Your key mode" | 3 s |
| 59 | Type `/continue-with-cloud` | "/continue-with-cloud" is marked | 2 s |
| 60 | Press Return | "Unable to create a Managed Cloud continuation draft: Selected provider routes through Local mode, not Managed mode" | 3 s |
| 61 | Type `/model MODEL-CLOUD` | "/model" with the id stands at the top of the list | 2 s |
| 62 | Press Return | "Switched to", the name of the model and "(Anthropic)", and the bottom line reads "Local≠Your key" | 5 s |
| 63 | Type `QA short` | The words are in the box | 2 s |
| 64 | Press Return | "Privacy boundary blocked: this session is Local, but model", the id and "routes to Anthropic" and `/continue-with-your-key`. Terminal 1 prints nothing | 10 s |
| 65 | Type `/continue-with-your-key` | "/continue-with-your-key" is marked | 2 s |
| 66 | Press Return | "Drafted Your key continuation for provider anthropic. Review the exact payload before pressing Enter; edits require a fresh preview." and the draft stands in the box | 10 s |
| 67 | Press Control C | The box is empty and nothing was sent | 2 s |
| 68 | Type `/model agi-test-model` | "/model agi-test-model" stands at the top of the list | 2 s |
| 69 | Press Return | "Switched to agi-test-model (LM Studio)" and the bottom line reads "Local" again | 5 s |
| 70 | Type `/passes` | "/passes" is marked | 2 s |
| 71 | Press Return | "Active passes" with "permission mode: Default", "plan mode: false" and "skip permissions: false" | 3 s |
| 72 | Type `/desktop` | "/desktop" is marked | 2 s |
| 73 | Press Return | "The desktop app did not open. Get it at" an address, or AGI Desktop comes forward. Write which | 10 s |
| 74 | Type `/mobile` | "/mobile" is marked | 2 s |
| 75 | Press Return | "AGI Mobile for iPhone and Android.", a square code and "Remote Control is coming soon." | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 76 | Loading | Type `/models` | "/models" is marked | 2 s |
| 77 | Loading | Press Return | The whole list at once, with no network | 5 s |
| 78 | Repeated press | Type `/plan` | "/plan" is marked | 2 s |
| 79 | Repeated press | Press Return | The mode reads "Plan" | 2 s |
| 80 | Repeated press | Press Return | Nothing more happens: an empty box sends nothing | 3 s |
| 81 | Session ends while idle | Not applicable: a Local chat has no account session. | - | - |
| 82 | Session ends mid-action | Not applicable: a Local chat has no account session. | - | - |
| 83 | Input limits | Type `/sandbox nonsense` | "/sandbox nonsense" stands at the top of the list | 2 s |
| 84 | Input limits | Press Return | "Unknown sandbox mode "nonsense". Use /sandbox read-only, /sandbox contained or /sandbox unrestricted." | 3 s |
| 85 | Input limits | Type `/tui nonsense` | "/tui nonsense" stands at the top of the list | 2 s |
| 86 | Input limits | Press Return | "Unknown renderer 'nonsense'. Valid options: default, fullscreen." | 3 s |
| 87 | Input limits | Type `/byok` | "/continue-with-your-key (/byok)" is marked | 2 s |
| 88 | Input limits | Press Escape | The list closes | 2 s |
| 89 | Input limits | Type `/continue-with-byok` | "/continue-with-your-key (/continue-with-byok)" is marked | 2 s |
| 90 | Input limits | Press Escape | The list closes | 2 s |
| 91 | Input limits | Type `/pow` | "/powerup" is marked: no other command begins that way | 2 s |
| 92 | Input limits | Press Escape | The list closes | 2 s |
| 93 | Input limits | Type `/pl` | Several lines, none marked, and "Keep typing, or pick one with ↑↓ or Tab" | 2 s |
| 94 | Input limits | Press Return | Nothing runs and the list stays | 2 s |
| 95 | Input limits | Press Down arrow | The first line is marked | 2 s |
| 96 | Input limits | Press Escape | The list closes and nothing ran | 2 s |
| 97 | Empty | Type `/zzzz` | "(no matching commands)" and "Keep typing, or pick one with ↑↓ or Tab" | 2 s |
| 98 | Empty | Press Escape | The list closes | 2 s |
| 99 | Error | Type `/output-style nope` | "/output-style nope" stands at the top of the list | 2 s |
| 100 | Error | Press Return | "No output style named nope. Run /output-style to list them." | 3 s |
| 101 | Offline | Not applicable: these commands read this computer only. | - | - |
| 102 | Refresh | Type `/exit` | "/exit" is marked | 2 s |
| 103 | Refresh | Press Return | The shell prompt | 5 s |
| 104 | Refresh | Run `agi` | The chat screen | 10 s |
| 105 | Refresh | Type `/output-style` | "/output-style" is marked | 2 s |
| 106 | Refresh | Press Return | "Active: explanatory": the choice was kept | 3 s |

### Pass

Each command printed its own answer, and nothing left the computer: every move out of Local was refused or drafted for review.

### Fail

Take a screenshot of the whole window with the list open if it was, and write the step number, what you typed, the marked line and the words printed.

### Reset

Type `/output-style default`, press Return, then type `/exit` and press Return.

## Flow CLI-SLASH-CHAT-01: Work with the chat, get help and review

Covers: `slash:cli/table`, `slash:cli/copy`, `slash:cli/history`, `slash:cli/save`, `slash:cli/tag`, `slash:cli/fork`, `slash:cli/thread`, `slash:cli/threads`, `slash:cli/diff`, `slash:cli/compact`, `slash:cli/continue`, `slash:cli/continue-elsewhere`, `slash:cli/think-back`, `slash:cli/search`, `slash:cli/advisor`, `slash:cli/clear`, `slash:cli/help`, `slash:cli/doctor`, `slash:cli/feedback`, `slash:cli/team-onboarding`, `slash:cli/terminal-setup`, `slash:cli/pr-comments`, `slash:cli/autofix-pr`, `slash:cli/auto-mode-setup`, `slash:cli/upgrade`, `slash:cli/security-review`, `slash:cli/ultrareview`, `slash:cli/powerup`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 2 to 8, 10 to 34, 36 to 42, 44 to 58, 60 to 65, 67 to 69, 71, 73 to 74, 78 to 80, 82, 84 to 89, 91, 93, 95.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CHAT, window at least 120 columns by 40 rows.
- State: A new Local chat; `proj` has its one commit and no changes.
- Anchors: the header line; the box "Message AGI... / for commands"; the mode "Default" at the bottom left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA table` | The words are in the box | 2 s |
| 2 | Press Return | A table with "Item", "Count" and "Price" and three rows | 10 s |
| 3 | Type `/table Price desc` | "/table Price desc" stands at the top of the list | 2 s |
| 4 | Press Return | "Sorted by Price (descending):" with Notebook first | 3 s |
| 5 | Type `/copy` | "/copy" is marked | 2 s |
| 6 | Press Return | "Copied" with a line count and "to clipboard", or "Clipboard not available. Contents:" and the answer. Write which | 3 s |
| 7 | Type `/history` | "/history" is marked | 2 s |
| 8 | Press Return | A box "Sessions" with rows and "↑↓ navigate Enter resume r rename Esc close" | 5 s |
| 9 | Press Escape | The box closes | 2 s |
| 10 | Type `/save` | "/save" is marked | 2 s |
| 11 | Press Return | "Managed session saved:" and a long code | 3 s |
| 12 | Type `/tag sprint` | "/tag sprint" stands at the top of the list | 2 s |
| 13 | Press Return | "Session tagged: sprint" | 3 s |
| 14 | Type `/tag` | "/tag" is marked | 2 s |
| 15 | Press Return | "Current session tag: sprint" | 3 s |
| 16 | Type `/fork` | "/fork" is marked | 2 s |
| 17 | Press Return | "Branched conversation" with a name, "as managed session" with a code, and "Resume with: agi --resume" with that code | 3 s |
| 18 | Type `/thread QA short` | "/thread QA short" stands at the top of the list | 2 s |
| 19 | Press Return | "Started thread" with a code and "/threads shows progress and /gather brings finished results back here." | 10 s |
| 20 | Type `/threads` | "/threads" is marked | 2 s |
| 21 | Press Return | "Threads from this conversation (1):" and the thread marked "finished" | 15 s |
| 22 | Type `/diff` | "/diff" is marked | 2 s |
| 23 | Press Return | "No unstaged changes." | 3 s |
| 24 | Type `/diff panel` | "/diff panel" stands at the top of the list | 2 s |
| 25 | Press Return | A pane "Workspace · changes since the last commit" beside the chat and a line that says so | 3 s |
| 26 | Type `/diff panel` | "/diff panel" stands at the top of the list | 2 s |
| 27 | Press Return | "Closed the workspace pane." | 3 s |
| 28 | Type `/compact` | "/compact" is marked | 2 s |
| 29 | Press Return | "Context compacted", or "Nothing to compact: no earlier turn could be summarized" with the size. Write which | 15 s |
| 30 | Type `/continue` | "/continue" is marked | 2 s |
| 31 | Press Return | The line "Continue exactly where your last answer stopped. Do not repeat what you already wrote." and an answer | 15 s |
| 32 | Type `/continue-elsewhere` | "/continue-elsewhere" is marked | 2 s |
| 33 | Press Return | "This conversation runs in Local mode, so it stays on this device." and `/continue-with-cloud` | 3 s |
| 34 | Type `/think-back` | "/think-back" is marked | 2 s |
| 35 | Press Return | A request for a short recap of the session and an answer | 15 s |
| 36 | Type `/search vela` | "/search vela" stands at the top of the list | 2 s |
| 37 | Press Return | "/search needs a web search key in this session." and how to save a Brave Search or Tavily key | 10 s |
| 38 | Type `/advisor QA short` | "/advisor QA short" stands at the top of the list | 2 s |
| 39 | Press Return | "Advisor failed: advisor is unavailable in Local privacy mode: network context must not leave this device." | 10 s |
| 40 | Type `/clear` | "/clear" is marked | 2 s |
| 41 | Press Return | "Context cleared. The previous conversation is saved; agi resume" with a code "reopens it." | 3 s |
| 42 | Type `/new` | "/new" is marked | 2 s |
| 43 | Press Return | A new, empty conversation | 3 s |
| 44 | Type `/help` | "/help" is marked | 2 s |
| 45 | Press Return | "Commands:" with one line per command, then "Keyboard shortcuts:", "Modes (cycle with Shift+Tab):" and "Tool approval keys:" | 3 s |
| 46 | Type `/doctor` | "/doctor" is marked | 2 s |
| 47 | Press Return | "AGI doctor", "overall:" and lines "[Pass]" or "[Warn]", then "Session" with "privacy mode: Local" | 20 s |
| 48 | Type `/feedback` | "/feedback" is marked | 2 s |
| 49 | Press Return | "Describe it after the command, for example /bug the diff view hangs on large files" and that it goes to the AGI Workforce team | 3 s |
| 50 | Type `/feedback the box is small` | "/feedback the box is small" stands at the top of the list | 2 s |
| 51 | Press Return | In a Local chat: "Local: nothing is sent to your AGI cloud account in this mode." Nothing is sent | 5 s |
| 52 | Type `/team-onboarding` | "/team-onboarding" is marked | 2 s |
| 53 | Press Return | "No team-onboarding guide found." and the file to create | 3 s |
| 54 | Type `/terminal-setup` | "/terminal-setup" is marked | 2 s |
| 55 | Press Return | "Shell integration:" and lines to add to `~/.bashrc` or `~/.zshrc`; no file is changed | 3 s |
| 56 | Type `/pr-comments` | "/pr-comments" is marked | 2 s |
| 57 | Press Return | "gh pr failed: no git remotes found" | 15 s |
| 58 | Type `/autofix-pr` | "/autofix-pr" is marked | 2 s |
| 59 | Press Return | The same refusal; no file is changed | 15 s |
| 60 | Type `/auto-mode-setup` | "/auto-mode-setup" is marked | 2 s |
| 61 | Press Return | "Auto mode setup for" the folder, "Trust:", "Suggested. Nothing is saved until you approve an entry:" and "1. Start new sessions in auto" | 5 s |
| 62 | Type `/upgrade` | "/upgrade" is marked | 2 s |
| 63 | Press Return | "Plans and upgrades:" with an address and "agi plans compares plans and their credits here in the terminal." | 3 s |
| 64 | Type `/security-review` | "/security-review" is marked | 2 s |
| 65 | Press Return | "What should the security review cover?" with "Changed files only", "Whole repository" and "Type your own answer" | 5 s |
| 66 | Press Escape | The question is skipped | 5 s |
| 67 | Type `/ultrareview` | "/ultrareview" is marked | 2 s |
| 68 | Press Return | A long request that begins "Run an ultrareview of the current branch" and an answer | 20 s |
| 69 | Type `/powerup` | "/powerup" is marked | 2 s |
| 70 | Press Return | A request to walk through five features, and an answer | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 71 | Loading | Type `/think-back` | "/think-back" is marked | 2 s |
| 72 | Loading | Press Return | A turning mark with "Thinking…" until the answer | 15 s |
| 73 | Repeated press | Type `/clear` | "/clear" is marked | 2 s |
| 74 | Repeated press | Press Return | "Context cleared." once | 3 s |
| 75 | Repeated press | Press Return | No second line | 3 s |
| 76 | Session ends while idle | Not applicable: a Local chat has no account session. | - | - |
| 77 | Session ends mid-action | Not applicable: a Local chat has no account session. | - | - |
| 78 | Input limits | Type `/table x` | "/table x" stands at the top of the list | 2 s |
| 79 | Input limits | Press Return | "No assistant response to take a table from." in an empty chat | 3 s |
| 80 | Input limits | Type `/bug` | "/feedback (/bug)" is marked | 2 s |
| 81 | Input limits | Press Escape | The list closes | 2 s |
| 82 | Input limits | Type `/bg QA short` | "/background (/bg)" is marked | 2 s |
| 83 | Input limits | Press Escape | The list closes and nothing ran | 2 s |
| 84 | Empty | Type `/copy` | "/copy" is marked | 2 s |
| 85 | Empty | Press Return | "No assistant response to copy." | 3 s |
| 86 | Empty | Type `/fork` | "/fork" is marked | 2 s |
| 87 | Empty | Press Return | "Nothing to branch, no messages yet." | 3 s |
| 88 | Empty | Type `/save` | "/save" is marked | 2 s |
| 89 | Empty | Press Return | "Nothing to save, no messages in session yet." | 3 s |
| 90 | Error | Type `QA error` | The words are in the box | 2 s |
| 91 | Error | Press Return | "API error (HTTP 500)" and a way on; the chat still takes commands | 40 s |
| 92 | Offline | Not applicable: every command here either reads this computer or asks the test model on it. | - | - |
| 93 | Refresh | Type `/exit` | "/exit" is marked | 2 s |
| 94 | Refresh | Press Return | The shell prompt | 5 s |
| 95 | Refresh | Run `agi` | The chat screen with "Recent activity" | 10 s |

### Pass

The table was sorted, one thread ran, help and reviews answered in words a person can act on, and no file was changed.

### Fail

Take a screenshot of the whole window with the list open if it was, and write the step number, what you typed, the marked line and the words printed.

### Reset

Type `/exit` and press Return.

## Flow CLI-SLASH-TOOLS-01: Tools, permissions and what is connected

Covers: `slash:cli/tools`, `slash:cli/permissions`, `slash:cli/sandbox`, `slash:cli/hooks`, `slash:cli/mcp`, `slash:cli/skills`, `slash:cli/plugin`, `slash:cli/agents`, `slash:cli/tasks`, `slash:cli/team`, `slash:cli/control`, `slash:cli/memory`, `slash:cli/chrome`, `slash:cli/add-dir`, `slash:cli/files`, `slash:cli/voice`, `slash:cli/schedule`, `slash:cli/create-skill`, `slash:cli/save-skill`, `slash:cli/save-routine`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1 to 22, 24 to 27, 29 to 30, 32 to 54, 56, 58, 62, 64, 67 to 72, 74, 76.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CHAT, window at least 120 columns by 40 rows.
- State: A new Local chat; no hooks, servers, plugins or skills.
- Anchors: the header line; the box "Message AGI... / for commands"; the mode "Default" at the bottom left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `/tools` | "/tools" is marked | 2 s |
| 2 | Press Return | "Tools the model can call in this session" with a count, and "read_file", "write_file", "run_command", "web_search" | 3 s |
| 3 | Type `/tools read_file` | "/tools read_file" stands at the top of the list | 2 s |
| 4 | Press Return | "read_file", its description and "Parameters:" | 3 s |
| 5 | Type `/tools log` | "/tools log" stands at the top of the list | 2 s |
| 6 | Press Return | "No tool calls in this session yet." | 3 s |
| 7 | Type `/permissions` | "/permissions" is marked | 2 s |
| 8 | Press Return | "Permissions:" with "Recently denied", "Allow", "Ask", "Deny", "Session", "Workspace", "Active profile: Standard" and "(none)" | 3 s |
| 9 | Type `/permissions allow ls` | "/permissions allow ls" stands at the top of the list | 2 s |
| 10 | Press Return | "Always allow: ls" | 3 s |
| 11 | Type `/permissions remove allow ls` | "/permissions remove allow ls" stands at the top of the list | 2 s |
| 12 | Press Return | "Removed allow permission: ls" | 3 s |
| 13 | Type `/sandbox` | "/sandbox" is marked | 2 s |
| 14 | Press Return | "Sandbox: contained", what commands may write, and "Backend:" | 5 s |
| 15 | Type `/sandbox read-only` | "/sandbox read-only" stands at the top of the list | 2 s |
| 16 | Press Return | "Sandbox: read-only" | 3 s |
| 17 | Type `/sandbox contained` | "/sandbox contained" stands at the top of the list | 2 s |
| 18 | Press Return | "Sandbox: contained" | 3 s |
| 19 | Type `/hooks` | "/hooks" is marked | 2 s |
| 20 | Press Return | "No hooks configured." and an example of `hooks.json` | 3 s |
| 21 | Type `/mcp` | "/mcp" is marked | 2 s |
| 22 | Press Return | A panel "Manage MCP servers" with "0 servers", "Configured servers" and "↑↓ to navigate · Enter to confirm · Esc to cancel" | 5 s |
| 23 | Press Escape | The panel closes | 2 s |
| 24 | Type `/skills` | "/skills" is marked | 2 s |
| 25 | Press Return | "No skills found. Add .md files to .agiworkforce/skills/ or ~/.agiworkforce/skills/" | 3 s |
| 26 | Type `/plugin` | "/plugin" is marked | 2 s |
| 27 | Press Return | A panel "Plugins (←→ switch tabs · Esc close)" with "Discover", "Installed", "Marketplaces", "Errors" and "No plugins installed." | 3 s |
| 28 | Press Escape | The panel closes | 2 s |
| 29 | Type `/agents` | "/agents" is marked | 2 s |
| 30 | Press Return | A box "Agents 0 agents" with "No agents found. Create one with: /agents create <name>" | 3 s |
| 31 | Press Escape | The box closes | 2 s |
| 32 | Type `/agents create helper` | "/agents create helper" stands at the top of the list | 2 s |
| 33 | Press Return | "Created project agent helper at" and a path ending `helper.md` | 3 s |
| 34 | Type `/tasks` | "/tasks" is marked | 2 s |
| 35 | Press Return | "No subagent tasks in this session yet." and "No background commands in this session." | 3 s |
| 36 | Type `/team` | "/team needs agent teams, which are off in this session" is marked | 2 s |
| 37 | Press Return | "/team needs agent teams, which are off in this session. Start agi with --team (or AGI_TEAM=1) and ask for teammates; the lead spawns them." | 3 s |
| 38 | Type `/control` | "/control" is marked | 2 s |
| 39 | Press Return | "Session" with a code "is being written by no client right now" and `/control release` and `/control take` | 3 s |
| 40 | Type `/memory` | "/memory" is marked | 2 s |
| 41 | Press Return | "Memory Hierarchy:" with "[Global]", "[Project]" and "[Local]" files and whether each was found | 3 s |
| 42 | Type `/chrome` | "/chrome" is marked | 2 s |
| 43 | Press Return | "Chrome integration" and "Not available: AGI Desktop is not running." with what to do | 3 s |
| 44 | Type `/add-dir /tmp` | "/add-dir /tmp" stands at the top of the list | 2 s |
| 45 | Press Return | "added: /tmp (instructions loaded)" | 3 s |
| 46 | Type `/files` | "/files" is marked | 2 s |
| 47 | Press Return | "Context files", "attached: none" and "additional directories: 1" with `/tmp` | 3 s |
| 48 | Type `/voice` | "/voice" is marked | 2 s |
| 49 | Press Return | "Voice mode failed:" that this build has no voice support, or recording starts. Write which | 5 s |
| 50 | Type `/schedule` | "/schedule" is marked | 2 s |
| 51 | Press Return | "Local: nothing is sent to your AGI cloud account in this mode. Switch to Cloud mode with /model to use this." | 3 s |
| 52 | Type `/create-skill` | "/create-skill" is marked | 2 s |
| 53 | Press Return | A request that begins "Create a reusable skill." and an answer | 15 s |
| 54 | Type `/save-skill` | "/save-skill" is marked | 2 s |
| 55 | Press Return | A request to turn the finished task into a skill, and an answer | 15 s |
| 56 | Type `/save-routine` | "/save-routine" is marked | 2 s |
| 57 | Press Return | A request to turn the finished task into a routine, and an answer | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 58 | Loading | Type `/mcp` | "/mcp" is marked | 2 s |
| 59 | Loading | Press Return | The panel opens within the wait with no server to start | 5 s |
| 60 | Loading | Press Escape | The panel closes | 2 s |
| 61 | Repeated press | Type `/permissions allow ls` | The command stands at the top of the list | 2 s |
| 62 | Repeated press | Press Return | "Always allow: ls" | 3 s |
| 63 | Repeated press | Type `/permissions allow ls` | The command stands at the top of the list | 2 s |
| 64 | Repeated press | Press Return | One rule for `ls`, not two, when `/permissions` is opened | 3 s |
| 65 | Session ends while idle | Not applicable: a Local chat has no account session. | - | - |
| 66 | Session ends mid-action | Not applicable: a Local chat has no account session. | - | - |
| 67 | Input limits | Type `/add-dir /nope` | "/add-dir /nope" stands at the top of the list | 2 s |
| 68 | Input limits | Press Return | "failed: /nope (failed to add additional directory /nope)" | 3 s |
| 69 | Empty | Type `/tools retry` | "/tools retry" stands at the top of the list | 2 s |
| 70 | Empty | Press Return | "No failed tool call in this session to retry." | 3 s |
| 71 | Error | Type `/tasks stop x` | "/tasks stop x" stands at the top of the list | 2 s |
| 72 | Error | Press Return | "No task x in this session. /tasks lists them." | 3 s |
| 73 | Offline | Not applicable: these commands read this computer only. | - | - |
| 74 | Refresh | Type `/exit` | "/exit" is marked | 2 s |
| 75 | Refresh | Press Return | The shell prompt | 5 s |
| 76 | Refresh | Run `ls .agiworkforce/agents` | `helper.md`: the agent was kept | 5 s |

### Pass

Each panel opened and closed, the rule added was removed again, and the one agent file was made.

### Fail

Take a screenshot of the whole window with the list open if it was, and write the step number, what you typed, the marked line and the words printed.

### Reset

Type `/permissions remove allow ls` and press Return, leave with `/exit`, then run `rm -rf .agiworkforce/agents` in `proj`.

## Flow CLI-SLASH-WORKFLOW-01: Run a goal as steps for subagents

Covers: `slash:cli/workflow`

First run: to confirm.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-CHAT, window at least 120 columns by 40 rows.
- State: A new Local chat in the mode "Default".
- Anchors: the header line; the box "Message AGI... / for commands"; the mode "Default" at the bottom left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `/workflow` | "/workflow (/workflows)" and "Plan a goal into steps and run them as subagents (/workflow <goal>)" are marked | 2 s |
| 2 | Press Return | "Usage: /workflow <goal>. Plans the goal into stages and runs each step as a subagent." Terminal 1 prints nothing | 3 s |
| 3 | Type `/workflow tidy the notes` | The command stands at the top of the list | 2 s |
| 4 | Press Return | A message that begins "Run this goal as a workflow of subagent steps:", with "tidy the notes" and four numbered points, then an answer | 15 s |
| 5 | Type `/workflows tidy the notes` | The command stands at the top of the list | 2 s |
| 6 | Press Return | The same message and an answer: the other name does the same | 15 s |
| 7 | Type `/plan` | "/plan" is marked | 2 s |
| 8 | Press Return | The mode reads "Plan" | 3 s |
| 9 | Type `/workflow tidy the notes` | The command stands at the top of the list | 2 s |
| 10 | Press Return | "Plan mode is on. Approve the plan or leave Plan mode, then run /workflow again." Terminal 1 prints nothing | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Not applicable: the command itself reads nothing; the answer streams like any other. | - | - |
| 12 | Repeated press | Type `/workflows tidy the notes` | The command stands at the top of the list | 2 s |
| 13 | Repeated press | Press Return | The same "Plan mode is on." sentence once more, and nothing is sent | 3 s |
| 14 | Session ends while idle | Not applicable: a Local chat has no account session. | - | - |
| 15 | Session ends mid-action | Not applicable: a Local chat has no account session. | - | - |
| 16 | Input limits | Not applicable: a goal is as long as any message may be. | - | - |
| 17 | Empty | Type `/workflows` | "/workflow (/workflows)" is marked | 2 s |
| 18 | Empty | Press Return | "Usage: /workflow <goal>. Plans the goal into stages and runs each step as a subagent." | 3 s |
| 19 | Error | Type `/plan` | "/plan" is marked | 2 s |
| 20 | Error | Press Return | The mode reads "Default" again | 3 s |
| 21 | Error | Type `/workflow QA error` | The command stands at the top of the list | 2 s |
| 22 | Error | Press Return | An error and a way on; the chat still takes commands | 40 s |
| 23 | Offline | Not applicable: the test model is on this computer. | - | - |
| 24 | Refresh | Type `/exit` | "/exit" is marked | 2 s |
| 25 | Refresh | Press Return | The shell prompt | 5 s |

### Pass

A goal was sent as staged steps under both names, and without a goal or in Plan mode one sentence said why nothing was sent.

### Fail

Take a screenshot of the whole window with the list open if it was, and write the step number, what you typed, the marked line and the words printed.

### Reset

Type `/exit` and press Return.
