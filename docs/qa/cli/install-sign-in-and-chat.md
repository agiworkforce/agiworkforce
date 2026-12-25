# CLI: install, sign in, the chat screen, keys and the first slash commands

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What a person does with `agi` first: check the install, pass the first run, chat, use the keys, sign in and out, and the slash commands about one conversation. The other slash commands are in `cli/slash-commands.md`, flags and one-shot runs in `cli/flags-and-one-shot-runs.md`, subcommands in the `cli/commands-*.md` files. Words were read from the built program 0.0.11 on Linux; on a Mac the lines about the sandbox differ.

**Set up for this file.** **CLI-HOME**, at the start of every flow. Start the test model ("Start the stack", step 2), open a new Terminal window and run these five lines, one at a time. Everything `agi` saves then lands in a new throwaway folder, keys included, and `proj` is the folder under test.

1. `export AGIWORKFORCE_NO_KEYRING=1`
2. `export AGIWORKFORCE_API_BASE=http://localhost:3000 AGI_AUTH_BASE=http://localhost:3000`
3. `export HOME="$(mktemp -d)" && mkdir "$HOME/proj" && cd "$HOME/proj" && git init -q`
4. `printf 'The code word is VELA-74.\n' > notes.txt`
5. `git add . && git -c user.name=QA -c user.email=qa@example.com commit -qm base`

**CLI-READY** is CLI-HOME, then `agi init`, then `agi` with Return pressed at each first-run question until the chat screen shows. A computer-use agent that may not type in a terminal writes BLOCKED for those steps.

Inside `agi`, typing `/` opens a list headed "Commands". Return runs exactly what you typed when it is a command or an older name of one. A line is marked "❯" only when Return would run it: what you typed names it, or begins it and no other, or you moved to it with an arrow key. Tab puts the first line in the message box without running it.

## Covers

- `command:cli/licenses`, `command:cli/completion`, `command:cli/features`, `command:cli/update`, `command:cli/doctor`
- `command:cli/init`, `command:cli/onboarding`, `shortcut:cli/quit`, `shortcut:cli/cycle-mode`
- `shortcut:cli/cycle-model`, `shortcut:cli/redraw`, `shortcut:cli/clear-chat`, `shortcut:cli/clear-input`
- `shortcut:cli/open-palette`, `slash:cli/keybindings`, `slash:cli/new`, `slash:cli/exit`, `command:cli/login`
- `command:cli/logout`, `command:cli/auth-status`, `slash:cli/login`, `slash:cli/logout`, `slash:cli/resume`
- `slash:cli/rename`, `slash:cli/export`, `slash:cli/rewind`, `slash:cli/links`, `slash:cli/gather`
- `slash:cli/background`, `slash:cli/btw`, `slash:cli/recap`, `slash:cli/replay`, `slash:cli/insights`
- `slash:cli/review`, `slash:cli/init`, `slash:cli/route`, `slash:cli/ide`, `slash:cli/release-notes`
- `slash:cli/budget`, `slash:cli/image`, `slash:cli/reload-plugins`, `slash:cli/extra-usage`, `slash:cli/remote-env`
- `slash:cli/remote-control`, `slash:cli/remove-dir`, `slash:cli/effort`, `slash:cli/install-github-app`
- `slash:cli/rate-limit-options`

## Flow CLI-INSTALL-01: Check that the program answers

Covers: `command:cli/licenses`, `command:cli/completion`, `command:cli/features`, `command:cli/update`, `command:cli/doctor`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, no account; a script typed the steps and found the quoted words on screen): steps 1 to 2, 6 to 11, 20.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-HOME, then run `agi init`.
- State: `agi` is on the PATH of this window. No account is signed in.
- Anchors: the shell prompt; the folder name `proj` in it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi --version` | One line, "agi 0.0.11" or the version under test | 5 s |
| 2 | Run `agi --help` | "Multi-provider AI agent for your terminal.", a list under "Commands:" and one under "Options:" | 5 s |
| 3 | Run `agi licenses` | "Command-line tool open-source notices" and a long list of packages | 5 s |
| 4 | Run `agi completion bash` | The form `agi completion <shell>` with `bash` prints a script that starts `_agi() {` | 5 s |
| 5 | Run `agi completion zsh` | A script that starts "#compdef agi" | 5 s |
| 6 | Run `agi completion nope` | "invalid value 'nope' for '<SHELL>'" and "[possible values: bash, zsh, fish]" | 5 s |
| 7 | Run `agi features` | "Feature Flags:" and lines such as "shell_tool: true" and "web_search: true" | 5 s |
| 8 | Run `agi doctor` | "AGI doctor", "overall:" with a word, then lines that start "[Pass]" or "[Warn]" | 20 s |
| 9 | Run `agi doctor --json` | The same report as JSON, with "summary" and "checks" | 20 s |
| 10 | Run `agi update --help` | The options "--check", "--install" and "--yes", and "Reads the release feed by default and downloads nothing." | 5 s |
| 11 | Run `agi update --check` | The result of comparing with the newest release of the local stack, or an error naming `/api/releases/cli/latest`. Write which | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Run `agi doctor` | Nothing is shown until the whole report prints; it prints within the wait | 20 s |
| 13 | Repeated press | Press Up arrow | The shell shows the last command again, not yet run | 2 s |
| 14 | Session ends while idle | Not applicable: these commands use no account, so there is no session to end. | - | - |
| 15 | Session ends mid-action | Not applicable: these commands use no account, so there is no session to end. | - | - |
| 16 | Input limits | Run `agi licences` | An error about the unknown word, or a chat that treats it as a prompt. Write which; nothing is installed or changed | 20 s |
| 17 | Empty | Run `agi features` | At least one flag line, never an empty list | 5 s |
| 18 | Error | Run `agi update --install` | On a stack with no release it ends with an error and the program still answers `agi --version` afterwards | 30 s |
| 19 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 20 | Offline | Run `agi update --check` | A line starting "Error:" that names the address it could not reach; nothing is downloaded | 30 s |
| 21 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Refresh | Run `agi --version` | The same version line as in step 1 | 5 s |

### Pass

Every command printed what it says above and none of them changed a file in `proj`.

### Fail

Take a screenshot of the whole window, and write the step number, the words printed, the exit code from `echo $?` and the system.

### Reset

Close the Terminal window. The throwaway home goes with the next restart.

## Flow CLI-INSTALL-02: The first run

Covers: `command:cli/init`, `command:cli/onboarding`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1 to 8, 10 to 11, 15, 17 to 19, 23.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-HOME. Nothing else of `agi` has run in this home.
- State: The test model runs and LM Studio does not.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi` | "Welcome to AGI CLI v0.0.11", "~/proj" or the full folder, "Trust This Directory" and "Do you trust the contents of this directory?:" | 10 s |
| 2 | Look | Three choices: "Yes, trust this directory" marked, "Open restricted, no shell, network, secrets or MCP auto-start" and "No, quit" | 2 s |
| 3 | Press Return | "✓ Trusted" with the folder, then "Choose how to connect:" with "Local model", "Provide your own API key", "Other providers", "AGI cloud" and "Skip for now" | 5 s |
| 4 | Press Return | "✓ Local model, no account needed." and "Choose an installed local model:" with `agi-test-model` | 10 s |
| 5 | Press Return | "✓ Using agi-test-model", "Before you start:", "AGI can make mistakes." and "Default permission mode:" with "Default", "Auto" and "Plan" | 10 s |
| 6 | Press Return | "Memory", a sentence about lasting instructions and "Ring the terminal bell when a long turn finishes? [y/N]" | 5 s |
| 7 | Press Return | "Press Enter to start... (or Ctrl+C to quit)" | 5 s |
| 8 | Press Return | The full chat screen: a header with "AGI CLI", `agi-test-model` and "LM Studio", "Welcome to AGI v0.0.11", "◉ Local · on-device & private" and a box "Message AGI... / for commands" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Look | Before the header appears the screen keeps the last question; it never shows a blank page for longer than the wait | 10 s |
| 10 | Repeated press | Type `/exit` | The list "Commands" with "/exit" marked | 2 s |
| 11 | Repeated press | Press Return | "Session Summary" and the shell prompt | 5 s |
| 12 | Repeated press | Run `agi` | The chat screen at once: no trust question and no connect question | 10 s |
| 13 | Session ends while idle | Not applicable: a Local first run has no account, so there is no session to end. | - | - |
| 14 | Session ends mid-action | Not applicable: a Local first run has no account, so there is no session to end. | - | - |
| 15 | Input limits | Type `/exit` | "/exit" is marked in the list | 2 s |
| 16 | Input limits | Press Return | The shell prompt | 5 s |
| 17 | Input limits | Run `agi onboarding` | "Choose how to connect:" again with the same five choices | 10 s |
| 18 | Input limits | Press Down arrow | "Provide your own API key" is marked | 2 s |
| 19 | Empty | Press Return | "Select provider for API key:" with "Anthropic (ANTHROPIC_API_KEY)" first and "Cancel" last | 5 s |
| 20 | Empty | Press Escape | The list stays; Escape does not leave it | 3 s |
| 21 | Error | Press Control C | The shell prompt, with nothing saved for any provider | 5 s |
| 22 | Offline | Not applicable: the test model is on this computer; its loss is tried in CLI-CHAT-01. | - | - |
| 23 | Refresh | Run `agi init` | "Initialized" with the `.agiworkforce` folder and "Registered project:" with the folder | 10 s |

### Pass

The questions came in this order, each answered once, and a second start went straight to the chat screen.

### Fail

Take a screenshot of the whole window, and write the step number, the words on screen and which choice was marked.

### Reset

Close the Terminal window.

## Flow CLI-CHAT-01: Write, stop and leave on the chat screen

Covers: `shortcut:cli/quit`, `shortcut:cli/cycle-mode`, `shortcut:cli/cycle-model`, `shortcut:cli/redraw`, `shortcut:cli/clear-chat`, `shortcut:cli/clear-input`, `shortcut:cli/open-palette`, `slash:cli/keybindings`, `slash:cli/new`, `slash:cli/exit`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1 to 6, 8, 10 to 14, 16 to 20, 22, 30, 33 to 34, 38, 40, 43, 45 to 46.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-READY, window at least 120 columns by 35 rows.
- State: The chat screen is empty and the mode word at the bottom left is "Default".
- Anchors: the header line; the message box "Message AGI... / for commands" at the bottom; under it "Default", "◉ Local", "effort:" and "/: commands ctrl+d: quit Shift+Tab: mode".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `/keys` | The list "Commands" with "/keybindings (/keys)" marked | 2 s |
| 2 | Press Return | "Keybindings" with "Quit", "Cycle permission mode", "Cycle model", "Redraw the screen", "Clear the conversation" shown as "(unbound)", "Clear current input" and "Open command palette" | 3 s |
| 3 | Press Shift Tab | The mode reads "Plan" and a line says "Plan, read-only tools only, no file edits. The model plans before acting." | 2 s |
| 4 | Press Shift Tab | The mode reads "Auto" | 2 s |
| 5 | Press Shift Tab | The mode reads "Default" | 2 s |
| 6 | Press Option P | The bottom line says "no other model to cycle to · /model lists them all" | 2 s |
| 7 | Type `QA long` | The words are in the box | 2 s |
| 8 | Press Return | "QA long" in the transcript, then numbered lines, a turning mark with "Thinking…" and "working, Esc or Ctrl-C to cancel · type to queue a message" | 5 s |
| 9 | Type `QA short` | The words are in the box while the lines go on | 2 s |
| 10 | Press Return | The bottom hint ends "1 message queued" | 2 s |
| 11 | Press Escape | "⊘ Stopped", the lines so far stay, and "QA short" is back in the box | 3 s |
| 12 | Press Control C | The box is empty and the bottom line says "cleared the composer · Up brings it back" | 2 s |
| 13 | Press Up arrow | "QA short" is in the box again | 2 s |
| 14 | Press Return | "Short answer from the test model." and a small line with `agi-test-model`, "in" and "out" | 10 s |
| 15 | Press Control L | The screen is drawn again with the same messages | 3 s |
| 16 | Type `/new` | "/new" is marked in the list | 2 s |
| 17 | Press Return | "Started new conversation. The previous conversation is saved; agi resume" with a long code "reopens it." | 5 s |
| 18 | Press Control D | "press ctrl+d again to quit" | 2 s |
| 19 | Press Control D | "Session Summary" with the turns and tokens, and the shell prompt | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Run `agi` | The chat screen with "Recent activity" listing what you just did | 10 s |
| 21 | Loading | Type `QA wait` | The words are in the box | 2 s |
| 22 | Loading | Press Return | A turning mark with "Thinking…" and a counting number of seconds, then the short answer | 20 s |
| 23 | Repeated press | Type `QA echo once` | The words are in the box | 2 s |
| 24 | Repeated press | Press Return | The message is in the transcript and the box is empty | 2 s |
| 25 | Repeated press | Press Return | Nothing new is sent; Terminal 1 printed one line for this message | 10 s |
| 26 | Session ends while idle | Not applicable: a Local chat has no account session. | - | - |
| 27 | Session ends mid-action | Type `QA long` | The words are in the box | 2 s |
| 28 | Session ends mid-action | Press Return | Numbered lines appear | 5 s |
| 29 | Session ends mid-action | Close the Terminal window | The window is gone; choose to terminate if macOS asks | 5 s |
| 30 | Session ends mid-action | Run `agi session list` | In a new window, after the first two lines of CLI-HOME with the same home: the newest session is titled "QA long" | 10 s |
| 31 | Input limits | Run `agi` | The chat screen | 10 s |
| 32 | Input limits | Type `QA echo Vec<String> 😀 سلام` | The characters stand in the box as typed | 2 s |
| 33 | Input limits | Press Return | The answer reads "Vec<String> 😀 سلام" | 10 s |
| 34 | Input limits | Paste 3,000 letters `a` | The box shows "[Pasted text #1 +1 lines]", not the letters | 3 s |
| 35 | Input limits | Press Control C | The box is empty | 2 s |
| 36 | Empty | Press Return | Nothing is sent and no line appears | 3 s |
| 37 | Error | Type `QA error` | The words are in the box | 2 s |
| 38 | Error | Press Return | "✗", "[lmstudio] API error (HTTP 500): The test model failed on purpose." and "Retry the request, or run again with --fallback-model <model>." | 40 s |
| 39 | Error | Type `QA cut` | The words are in the box | 2 s |
| 40 | Error | Press Return | Half a sentence, then "Error reading stream: error decoding response body" | 20 s |
| 41 | Offline | Press Control C | Run this in Terminal 1: the test model stops | 5 s |
| 42 | Offline | Type `QA short` | The words are in the box of the chat screen | 2 s |
| 43 | Offline | Press Return | A line with "✗" that says the model could not be reached; your message stays in the transcript | 40 s |
| 44 | Offline | Run `node scripts/qa/model-server.mjs` | In Terminal 1: "Test model ready" | 10 s |
| 45 | Refresh | Type `/exit` | "/exit" is marked | 2 s |
| 46 | Refresh | Press Return | "Session Summary" and the shell prompt | 5 s |
| 47 | Refresh | Run `agi -c` | The chat screen with the last conversation of this folder in it | 10 s |

### Pass

Each message was sent once, Escape stopped one answer and gave the queued words back, and both Control D presses were needed to leave.

### Fail

Take a screenshot of the whole window, and write the step number, the words on screen, the window size and the last lines of Terminal 1.

### Reset

Type `/exit`, press Return and close the Terminal window.

## Flow CLI-ACCOUNT-01: Sign in, keep a key and sign out

Covers: `command:cli/login`, `command:cli/logout`, `command:cli/auth-status`, `slash:cli/login`, `slash:cli/logout`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, a made-up key, account service not reachable; a script typed the steps and found the quoted words on screen): steps 1 to 2, 4 to 7, 10 to 11, 16, 18 to 23, 25 to 26, 30 to 31.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-HOME and `agi init`. The web app and the gate run for steps about the account.
- State: Nothing is signed in. The key used here is made up; never type a real one.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi auth-status` | "No authentication configured." and "Run `agi login` to authenticate." | 5 s |
| 2 | Run `agi login anthropic` | "Enter Anthropic API key (ANTHROPIC_API_KEY):" | 5 s |
| 3 | Type `sk-ant-qa-not-a-real-key` | Nothing of the key is shown | 2 s |
| 4 | Press Return | "[hidden]" and "Done! Anthropic API key saved to the owner-only credential file (OS keyring explicitly disabled)." | 5 s |
| 5 | Run `agi auth-status` | A table with "Provider", "Type", "Status", "Expires", "Last used" and a row `anthropic  api_key  active` | 5 s |
| 6 | Run `agi logout` | "No active sessions to log out from." The key stays | 5 s |
| 7 | Run `agi logout --all` | "Remove every saved provider API key, and any GitHub Copilot sign-in an earlier version saved, from this machine and sign out of your account? You will have to enter the keys again. [y/N]" | 5 s |
| 8 | Type `n` | The letter stands after the question | 2 s |
| 9 | Press Return | The shell prompt; nothing was removed | 5 s |
| 10 | Run `agi logout --all --yes` | A line that starts "Logged out from" or "No active sessions to log out from." | 10 s |
| 11 | Run `agi auth-status` | "No authentication configured." | 5 s |
| 12 | Run `agi login` | "Connecting to AGI...", "1. Open this link in your browser:", a link, "2. Check that the page shows this code, then approve:", a code and "Waiting for authorization..." | 15 s |
| 13 | Open `the link from the terminal in the signed-out browser` | After signing in as `lane-cli`, a page with the same code and the button "Approve device" | 30 s |
| 14 | Click "Approve device" | The page says the device is approved | 10 s |
| 15 | Switch to the Terminal window | "✓ Authenticated with AGI!" | 30 s |
| 16 | Run `agi auth-status` | A row for your AGI account, not "No authentication configured." | 5 s |
| 17 | Run `agi` | "Choose how to connect:": after `logout --all` the first-run questions come again | 10 s |
| 18 | Press Return | "Choose an installed local model:" | 10 s |
| 19 | Press Return | "Default permission mode:" | 10 s |
| 20 | Press Return | "Ring the terminal bell when a long turn finishes?" | 5 s |
| 21 | Press Return | "Press Enter to start..." | 5 s |
| 22 | Press Return | The chat screen with "Message AGI... / for commands" | 10 s |
| 23 | Type `/logout` | "/logout" is marked | 2 s |
| 24 | Press Return | "Logged out from 1 provider." | 10 s |
| 25 | Type `/login` | "/login" is marked | 2 s |
| 26 | Press Return | The sign-in steps with a link and a code, or "Login failed:" and the reason. With no account service it is "Login failed: Failed to request device code from AGI" | 30 s |
| 27 | Type `/exit` | "/exit" is marked | 2 s |
| 28 | Press Return | "Session Summary" and the shell prompt | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Not applicable: the only wait is for your approval in the browser, seen in the steps above. | - | - |
| 30 | Repeated press | Run `agi logout` | "No active sessions to log out from." every time, never an error | 10 s |
| 31 | Session ends while idle | Run `agi usage` | Signed out again: "this is part of AGI Cloud, and you are not signed in." and `agi login` | 10 s |
| 32 | Session ends mid-action | Run `agi login` | The link and the code appear | 15 s |
| 33 | Session ends mid-action | Press Control C | The shell prompt, and `agi auth-status` still says nothing is configured | 5 s |
| 34 | Input limits | Run `agi login openai` | "Enter OpenAI API key (OPENAI_API_KEY):" | 5 s |
| 35 | Input limits | Press Return | The question stays or "Empty API key." is shown; nothing is saved | 5 s |
| 36 | Input limits | Run `agi login nobody` | The form is `agi login <provider>`: "Unknown provider 'nobody'." and a list of the providers that work | 5 s |
| 37 | Empty | Run `agi auth-status` | "No authentication configured." | 5 s |
| 38 | Error | Run `agi login openai < /dev/null` | "Failed to read API key" and "IO error: not a terminal" | 5 s |
| 39 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 40 | Offline | Run `agi login` | "Error: Failed to request device code from AGI" and the causes; nothing is saved | 20 s |
| 41 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 42 | Refresh | Run `agi auth-status` | The same answer as before the offline attempt | 5 s |

### Pass

A key was saved without ever showing it, `logout` left it, `logout --all` asked first, and the account sign-in ended with "✓ Authenticated with AGI!".

### Fail

Take a screenshot of the whole window, and write the step number and the words printed. Cover any key or code before sharing the picture.

### Reset

Run `agi logout --all --yes`, then close the Terminal window.

## Flow CLI-SLASH-BASE-01: Keep, reopen and steer a conversation

Covers: `slash:cli/resume`, `slash:cli/rename`, `slash:cli/export`, `slash:cli/rewind`, `slash:cli/links`, `slash:cli/gather`, `slash:cli/background`, `slash:cli/btw`, `slash:cli/recap`, `slash:cli/replay`, `slash:cli/insights`, `slash:cli/review`, `slash:cli/init`, `slash:cli/route`, `slash:cli/ide`, `slash:cli/release-notes`, `slash:cli/budget`, `slash:cli/image`, `slash:cli/reload-plugins`, `slash:cli/extra-usage`, `slash:cli/remote-env`, `slash:cli/remote-control`, `slash:cli/remove-dir`, `slash:cli/effort`, `slash:cli/install-github-app`, `slash:cli/rate-limit-options`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 2 to 17, 19 to 24, 28 to 29, 31 to 32, 34 to 52, 54 to 59, 61 to 68, 70 to 71, 74 to 78, 80 to 85, 87, 89.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-READY, which leaves the chat screen open.
- State: One empty Local conversation. No file `AGENTS.md` in `proj`.
- Anchors: the message box; the mode "Default"; "effort:" in the bottom line.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA markdown` | The words are in the box | 2 s |
| 2 | Press Return | "Test heading", a paragraph with a link, two lists and a quote | 10 s |
| 3 | Type `/links` | "/links" is marked | 2 s |
| 4 | Press Return | "Links in the last response:", "1. link https://example.com/" and "Open one in your browser with /links <number>." | 3 s |
| 5 | Type `/links 1` | "/links 1" stands at the top of the list | 2 s |
| 6 | Press Return | The browser opens example.com, or "Could not open a browser here. The link is https://example.com/" | 5 s |
| 7 | Type `/export out.md` | "/export" is marked | 2 s |
| 8 | Press Return | "Exported the conversation to" and the full path of `out.md` | 3 s |
| 9 | Type `/rename` | "/rename" is marked | 2 s |
| 10 | Press Return | "Usage: /rename <id> <new title>" | 3 s |
| 11 | Type `/btw QA short` | "/btw" is marked | 2 s |
| 12 | Press Return | "btw: QA short" and "Short answer from the test model." | 10 s |
| 13 | Type `/gather` | "/gather" is marked | 2 s |
| 14 | Press Return | "No finished threads to gather. /thread <instruction> starts one." | 3 s |
| 15 | Type `/background QA short` | "/background" is marked | 2 s |
| 16 | Press Return | "Moved this conversation to background run" with a code, then `agi background logs` and `agi background attach` lines. The screen is now a new conversation | 10 s |
| 17 | Type `/recap` | "/recap" is marked | 2 s |
| 18 | Press Return | A message that asks to summarise the session, and the test model's answer | 10 s |
| 19 | Type `/insights` | "/insights" is marked | 2 s |
| 20 | Press Return | "Inspect this session as JSONL events:" and a command line with `--json-events` | 3 s |
| 21 | Type `/replay` | "/replay" is marked | 2 s |
| 22 | Press Return | "Session replay: drop to shell and run", two `agi session` lines and "/rewind picks a turn of this session in place." | 3 s |
| 23 | Type `/rewind` | "/rewind" is marked | 2 s |
| 24 | Press Return | A box "Rewind", "Go back to the moment before one of your prompts:" and your prompts with times | 3 s |
| 25 | Press Return | "Restore conversation" and "Never mind", with "Restore code and conversation" and "Restore code" when the prompt changed files | 3 s |
| 26 | Press Escape | The list of prompts again | 2 s |
| 27 | Press Escape | The box is gone and nothing changed | 2 s |
| 28 | Type `/resume` | "/resume" is marked | 2 s |
| 29 | Press Return | A box "Sessions" with rows of code, date, count and first words, and "↑↓ navigate Enter resume r rename Esc close" | 5 s |
| 30 | Press Down arrow | The second row is marked | 2 s |
| 31 | Press Return | "Resumed session" with its code, and that conversation on screen | 5 s |
| 32 | Type `/new` | "/new" is marked | 2 s |
| 33 | Press Return | A new, empty conversation | 3 s |
| 34 | Type `/init` | "/init" is marked | 2 s |
| 35 | Press Return | "Created AGENTS.md in current directory." | 5 s |
| 36 | Type `/review` | "/review" is marked | 2 s |
| 37 | Press Return | A long message that begins "Please review my current code changes", and an answer | 20 s |
| 38 | Type `/ide` | "/ide" is marked | 2 s |
| 39 | Press Return | "AGI Code runs on this CLI" and the address of the editor extension | 3 s |
| 40 | Type `/release-notes` | "/release-notes" is marked | 2 s |
| 41 | Press Return | "You are running agiworkforce-cli v0.0.11." and the address of the release notes | 3 s |
| 42 | Type `/budget` | "/budget" is marked | 2 s |
| 43 | Press Return | "No spend cap for this session. /budget <credits> sets one per turn." | 3 s |
| 44 | Type `/budget 5` | "/budget 5" stands at the top of the list | 2 s |
| 45 | Press Return | "Each turn now stops once it has spent 5 credits." | 3 s |
| 46 | Type `/budget off` | "/budget off" stands at the top of the list | 2 s |
| 47 | Press Return | "Spend cap removed." | 3 s |
| 48 | Type `/reload-plugins` | "/reload-plugins" is marked | 2 s |
| 49 | Press Return | "Reloaded 0 plugin(s)." | 3 s |
| 50 | Type `/extra-usage` | "/extra-usage" is marked | 2 s |
| 51 | Press Return | "Plans and upgrades:" with an address, and "agi plans compares plans and their credits here in the terminal." | 3 s |
| 52 | Type `/remote-env` | "/remote-env" is marked | 2 s |
| 53 | Press Return | "Remote-env defaults" with "AGIWORKFORCE_API_BASE = http://localhost:3000" and the proxy lines | 3 s |
| 54 | Type `/remote-control` | "/remote-control" is marked | 2 s |
| 55 | Press Return | "Local: nothing is sent to your AGI cloud account in this mode. Switch to Cloud mode with /model to use this." | 3 s |
| 56 | Type `/remove-dir` | "/remove-dir" is marked | 2 s |
| 57 | Press Return | "Usage: /remove-dir <directory> [more directories...]" | 3 s |
| 58 | Type `/effort` | "/effort" is marked. With a model that takes no effort setting it may be missing: write which | 2 s |
| 59 | Press Return | A box "Effort" with "none", "minimal", "low", "medium", "high", "xhigh" and "max" | 3 s |
| 60 | Press Escape | The box closes | 2 s |
| 61 | Type `/install-github-app` | "/install-github-app" is marked | 2 s |
| 62 | Press Return | "GitHub app installation", a "Visit:" address and "reconnect via /plugin." | 3 s |
| 63 | Type `/rate-limit-options` | "/rate-limit-options" is marked | 2 s |
| 64 | Press Return | "Rate-limit options", "Current model: agi-test-model" and "Active fallback chain: none" | 3 s |
| 65 | Type `/image` | "/image works in a Cloud chat, and this chat is Local" is marked | 2 s |
| 66 | Press Return | "/image works in a Cloud chat, and this chat is Local. Choose a Cloud model in /model to start one." Terminal 1 prints nothing | 3 s |
| 67 | Type `/route` | "/route works in a Cloud chat, and this chat is Local" is marked | 2 s |
| 68 | Press Return | The same sentence about `/route`; nothing is sent | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 69 | Loading | Not applicable: every list here is read from this computer and appears at once. | - | - |
| 70 | Repeated press | Type `/export out.md` | "/export" is marked | 2 s |
| 71 | Repeated press | Press Return | "out.md already exists, so nothing was written. Export to a new file name." since the file was made above | 3 s |
| 72 | Session ends while idle | Not applicable: a Local chat has no account session. | - | - |
| 73 | Session ends mid-action | Not applicable: a Local chat has no account session. | - | - |
| 74 | Input limits | Type `/rename abc A new name` | "/rename" is marked | 2 s |
| 75 | Input limits | Press Return | "Failed to rename: Session 'abc' not found" | 3 s |
| 76 | Input limits | Type `/budget abc` | "/budget abc" stands at the top of the list | 2 s |
| 77 | Input limits | Press Return | "Usage: /budget <credits> \| /budget off" | 3 s |
| 78 | Empty | Type `/new` | "/new" is marked | 2 s |
| 79 | Empty | Press Return | A new, empty conversation | 3 s |
| 80 | Empty | Type `/export` | "/export" is marked | 2 s |
| 81 | Empty | Press Return | "Nothing to export, no messages in session yet." | 3 s |
| 82 | Error | Type `/links` | "/links" is marked | 2 s |
| 83 | Error | Press Return | "No assistant response to take links from." | 3 s |
| 84 | Error | Type `/quit` | "/exit (/quit)" is marked | 2 s |
| 85 | Error | Press Escape | The list closes and nothing was sent | 2 s |
| 86 | Offline | Not applicable: these commands work on saved files on this computer. | - | - |
| 87 | Refresh | Type `/exit` | "/exit" is marked | 2 s |
| 88 | Refresh | Press Return | The shell prompt | 5 s |
| 89 | Refresh | Run `agi history --limit 3` | "On this device:" and your conversations | 10 s |

### Pass

Each command did what its line says, the export holds the conversation, and a resumed session showed its own messages.

### Fail

Take a screenshot of the whole window with the list open, and write the step number, what you typed, the marked line and the words printed.

### Reset

Delete `AGENTS.md` and `out.md` in `proj` and close the Terminal window.
