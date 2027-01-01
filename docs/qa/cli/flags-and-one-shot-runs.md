# CLI: flags, one-shot runs, output formats and limits

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

`agi "<prompt>"` and its flags, plus `agi exec`, `agi review`, `agi apply` and `agi sandbox`. The chat screen is in `cli/install-sign-in-and-chat.md`. Words were read from the built program 0.0.11 on Linux.

**Set up for this file.** **CLI-RUN**, at the start of every flow: **CLI-HOME** from `cli/install-sign-in-and-chat.md` (test model running, new terminal, new throwaway home, folder `proj` with `notes.txt` and `items.csv` committed), then **CLI-READY** from the same file, then `/exit` and Return. Terminal 1 prints a numbered line for each answer the test model gives. **MODEL-CLOUD**: run `agi models list`, take the first id under Anthropic and write it down; where a step says `MODEL-CLOUD`, type that id.

After an answer, a Local run also prints the line "info: Local: this chat stays on this device and is not saved to your account history. Choose Cloud mode in /model to sync it." and most runs a line that starts "cost:". They are not part of the answer.

## Covers

- `flag:cli/prompt`, `flag:cli/print`, `flag:cli/quiet`, `flag:cli/raw`, `flag:cli/json`, `flag:cli/output-format`
- `flag:cli/stream`, `flag:cli/no-stream`, `flag:cli/json-events`, `flag:cli/verbose`, `flag:cli/debug`
- `flag:cli/model`, `flag:cli/provider`, `flag:cli/cost`, `flag:cli/help`, `flag:cli/version`, `flag:cli/max-tokens`
- `flag:cli/temperature`, `flag:cli/file`, `flag:cli/stdin`, `flag:cli/context-url`, `flag:cli/system-prompt`
- `flag:cli/system-prompt-file`, `flag:cli/append-system-prompt`, `flag:cli/append-system-prompt-file`
- `flag:cli/dump-system-prompt`, `flag:cli/add-dir`, `flag:cli/repo`, `flag:cli/worktree`, `flag:cli/mcp-config`
- `flag:cli/strict-mcp-config`, `flag:cli/settings`, `flag:cli/init`, `flag:cli/config`, `flag:cli/list-models`
- `flag:cli/completions`, `flag:cli/permission-mode`, `flag:cli/mode`, `flag:cli/auto-approve-plan`
- `flag:cli/dangerously-skip-permissions`, `flag:cli/allow-dangerously-skip-permissions`, `flag:cli/yes`
- `flag:cli/allowedTools`, `flag:cli/disallowedTools`, `flag:cli/no-sandbox`, `flag:cli/max-turns`, `flag:cli/effort`
- `flag:cli/max-budget-usd`, `flag:cli/continue-session`, `flag:cli/session`, `flag:cli/resume`
- `flag:cli/fork-session`, `flag:cli/session-id`, `flag:cli/name`
- `flag:cli/no-session-persistence`, `flag:cli/search`, `flag:cli/stats`, `flag:cli/agent`
- `flag:cli/team`, `flag:cli/voice-lang`, `flag:cli/daemon`, `flag:cli/no-tui`, `flag:cli/plain`
- `flag:cli/screen-reader`, `flag:cli/auto`, `flag:cli/fallback-model`, `command:cli/exec`, `command:cli/review`
- `command:cli/apply`, `command:cli/sandbox`

## Flow CLI-FLAGS-01: Ask once and choose the shape of the answer

Covers: `flag:cli/prompt`, `flag:cli/print`, `flag:cli/quiet`, `flag:cli/raw`, `flag:cli/json`, `flag:cli/output-format`, `flag:cli/stream`, `flag:cli/no-stream`, `flag:cli/json-events`, `flag:cli/verbose`, `flag:cli/debug`, `flag:cli/model`, `flag:cli/provider`, `flag:cli/cost`, `flag:cli/help`, `flag:cli/version`, `flag:cli/max-tokens`, `flag:cli/temperature`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1 to 3, 6 to 7, 9, 11, 14 to 15, 17, 25 to 28, 30 to 33, 35 to 37.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-RUN.
- State: Nothing else.
- Anchors: the shell prompt in `proj`; Terminal 1 "Test model ready".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi --help` | "Usage: agi [OPTIONS] [PROMPT] [COMMAND]", the commands and the options | 5 s |
| 2 | Run `agi --version` | "agi" and the version number | 5 s |
| 3 | Run `agi "QA short"` | "Short answer from the test model.", the Local line and "cost: Tokens: 1200 in / 80 out (no cost, local model)" | 20 s |
| 4 | Run `agi --print "QA short"` | The answer and the Local line, no "cost:" line | 20 s |
| 5 | Run `agi --raw "QA short"` | The answer and the Local line, no "cost:" line | 20 s |
| 6 | Run `agi --quiet "QA short" 2>/dev/null` | Only "Short answer from the test model." | 20 s |
| 7 | Run `agi --json "QA short"` | JSON with "type": "result", "response", "model": "agi-test-model", "input_tokens": 1200 and "is_error": false | 20 s |
| 8 | Run `agi --output-format json "QA short"` | The same JSON fields | 20 s |
| 9 | Run `agi --output-format stream-json "QA short"` | One JSON object per line: "session_start", "user_message", several "text_delta", "assistant_message", "session_end" | 20 s |
| 10 | Run `agi --output-format text "QA short"` | The plain answer | 20 s |
| 11 | Run `agi --json-events "QA short"` | Lines with "event": "spawning", "message_delta", "turn_usage" and "finished" with "reason":"completed" | 20 s |
| 12 | Run `agi --stream "QA short"` | The answer | 20 s |
| 13 | Run `agi --no-stream "QA short"` | The answer, all at once | 20 s |
| 14 | Run `agi --verbose "QA short"` | "[debug] logging filter:" first, then the answer | 20 s |
| 15 | Run `agi "QA short" --debug` | A "[debug] logging filter:" line, then the answer | 20 s |
| 16 | Run `agi --model agi-test-model --provider lmstudio "QA short"` | The answer | 20 s |
| 17 | Run `agi --cost` | "Model 'agi-test-model', no cost (local/unknown model)" | 5 s |
| 18 | Run `agi --max-tokens 100 "QA short"` | The answer | 20 s |
| 19 | Run `agi --temperature 0.5 "QA short"` | The answer | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Run `agi "QA wait"` | Nothing but the cursor for about 10 seconds, then the answer | 30 s |
| 21 | Loading | Run `agi "QA long"` | Numbered lines appear one after another up to "Line 120 of 120" | 60 s |
| 22 | Repeated press | Press Return | At the empty prompt nothing is sent: Terminal 1 prints no new line | 5 s |
| 23 | Session ends while idle | Not applicable: a one-shot run on the test model uses no account. | - | - |
| 24 | Session ends mid-action | Run `agi "QA long"` | Lines appear | 10 s |
| 25 | Session ends mid-action | Press Control C | The lines stop and "Interrupted, turn cancelled before completion." stands above the shell prompt | 5 s |
| 26 | Input limits | Run `agi ""` | "error: the prompt is empty. Write what you want to ask between the quotes" and nothing is sent | 5 s |
| 27 | Input limits | Run `agi 'QA echo a_b_c Vec<String> *x*' 2>/dev/null \| cat` | `a_b_c Vec<String> *x*`: into another program the answer goes as it came | 20 s |
| 28 | Input limits | Run `agi 'QA echo a_b_c Vec<String> *x*' 2>/dev/null` | "a_b_c Vec<String>" as typed; only the stars round "x" are taken out and "x" is drawn dim | 20 s |
| 29 | Input limits | Run `agi --raw 'QA echo a_b_c 😀 سلام <b>' 2>/dev/null` | The characters come back as typed | 20 s |
| 30 | Input limits | Run `agi --max-tokens abc "QA short"` | "invalid value 'abc' for '--max-tokens <N>'" and nothing is sent | 5 s |
| 31 | Input limits | Run `agi --temperature 7 "QA short"` | "invalid value '7' for '--temperature <TEMP>'" and "a temperature is a number from 0.0 to 1.0"; nothing is sent | 5 s |
| 32 | Empty | Run `agi --stdin < /dev/null` | "No input received from stdin." and nothing is sent | 10 s |
| 33 | Error | Run `agi "QA error"` | "Retrying in 2s:", then "error: [lmstudio] API error (HTTP 500): The test model failed on purpose." | 40 s |
| 34 | Error | Run `echo $?` | The number 69 is printed | 5 s |
| 35 | Error | Run `agi "QA limit"` | "Retrying in 30s:", "Still waiting for agi-test-model to start answering", then "Rate limited" | 100 s |
| 36 | Error | Run `agi -m nope "QA short"` | "Unknown model 'nope'." and the commands `agi models scan` and `agi models list` | 10 s |
| 37 | Error | Run `agi -p nope "QA short"` | "Unknown provider 'nope'." and `agi login --help` | 10 s |
| 38 | Offline | Press Control C | Run this in Terminal 1: the test model stops | 5 s |
| 39 | Offline | Run `agi "QA short"` | An error that the model cannot be reached, and the shell prompt | 60 s |
| 40 | Offline | Run `node scripts/qa/model-server.mjs` | In Terminal 1: "Test model ready" | 10 s |
| 41 | Refresh | Run `agi --cost` | The same line as before: flags do not change saved settings | 5 s |

### Pass

Every format printed the same answer in its own shape, and every wrong value was refused before a request was sent.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed, `echo $?` and the last lines of Terminal 1.

### Reset

Close the Terminal window. Leave the test model running.

## Flow CLI-FLAGS-02: Give the run files, instructions and a folder

Covers: `flag:cli/file`, `flag:cli/stdin`, `flag:cli/context-url`, `flag:cli/system-prompt`, `flag:cli/system-prompt-file`, `flag:cli/append-system-prompt`, `flag:cli/append-system-prompt-file`, `flag:cli/dump-system-prompt`, `flag:cli/add-dir`, `flag:cli/repo`, `flag:cli/worktree`, `flag:cli/mcp-config`, `flag:cli/strict-mcp-config`, `flag:cli/settings`, `flag:cli/init`, `flag:cli/config`, `flag:cli/list-models`, `flag:cli/completions`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1, 3 to 5, 10, 13 to 16, 18, 21, 23, 26 to 28, 31 to 34, 36.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-RUN.
- State: `proj` holds `notes.txt` and `items.csv`.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi --file notes.txt "QA files"` | "I received 0 pictures, 0 files and" a number of characters above 8: the file travels as text | 20 s |
| 2 | Run `agi -f notes.txt -f items.csv "QA files"` | A larger number of characters | 20 s |
| 3 | Run `echo "QA short" \| agi` | "Short answer from the test model." | 20 s |
| 4 | Run `echo extra \| agi --stdin "QA echo hi"` | The answer is "hi" | 20 s |
| 5 | Run `agi --context-url 'agi-context://v1?text=hello' "QA short"` | "--context-url: this build reads version 1 handoff links": a link made by hand is refused | 10 s |
| 6 | Run `agi --system-prompt "Be brief" "QA short"` | The answer | 20 s |
| 7 | Run `agi --system-prompt-file notes.txt "QA short"` | The answer | 20 s |
| 8 | Run `agi --append-system-prompt "Be brief" "QA short"` | The answer | 20 s |
| 9 | Run `agi --append-system-prompt-file notes.txt "QA short"` | The answer | 20 s |
| 10 | Run `agi --dump-system-prompt` | The full instructions, starting "You are AGI CLI"; Terminal 1 prints nothing | 10 s |
| 11 | Run `agi --add-dir /tmp "QA short"` | The answer | 20 s |
| 12 | Run `agi --repo "$HOME/proj" "QA short"` | The answer | 20 s |
| 13 | Run `agi --worktree qa-tree "QA short"` | "Working in the new worktree" and "on branch worktree-qa-tree", then the answer. No trust question: `proj` is trusted, so its worktree is | 20 s |
| 14 | Run `git worktree list` | A second line ending "[worktree-qa-tree]" | 5 s |
| 15 | Run `agi --config` | "Sources:", "Model:", "Provider:" and "Providers:" with "(not set)" for keys | 5 s |
| 16 | Run `agi --list-models` | Models under headings such as "ANTHROPIC:" and "DEEPSEEK:" with their credit prices | 30 s |
| 17 | Run `agi --completions bash` | A script that starts `_agi() {` | 5 s |
| 18 | Run `agi --init` | "Created AGENTS.md in current directory." or "AGENTS.md already exists in current directory." | 10 s |
| 19 | Run `agi --settings user "QA short"` | The answer | 20 s |
| 20 | Run `printf '{"mcpServers":{}}' > mcp.json` | The shell prompt | 5 s |
| 21 | Run `agi --mcp-config mcp.json --strict-mcp-config "QA short"` | "Explicit MCP config mcp.json did not define any servers" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Run `agi --list-models` | The whole list prints within the wait, even with no network | 30 s |
| 23 | Repeated press | Run `agi --init` | "AGENTS.md already exists in current directory." and the file is unchanged | 10 s |
| 24 | Session ends while idle | Not applicable: these runs use no account. | - | - |
| 25 | Session ends mid-action | Not applicable: these runs use no account. | - | - |
| 26 | Input limits | Run `agi --worktree "a b" "QA short"` | "invalid value 'a b' for '--worktree [<NAME>]'" and "a worktree name uses letters, digits, '-', '_' or '.'" | 10 s |
| 27 | Input limits | Run `agi --context-url https://example.com "QA short"` | "--context-url: expected a link that starts with agi-context://v1?" | 10 s |
| 28 | Input limits | Run `agi --settings nope "QA short"` | "invalid value 'nope' for '--settings <SOURCE>'" and "[possible values: user, project]" | 5 s |
| 29 | Empty | Run `touch empty.txt` | The shell prompt | 5 s |
| 30 | Empty | Run `agi -f empty.txt "QA short"` | The answer, or a line that the file is empty. Write which | 20 s |
| 31 | Error | Run `agi -f nope.txt "QA files"` | "Failed to read file 'nope.txt': No such file or directory" and nothing is sent | 10 s |
| 32 | Error | Run `agi --add-dir /nope "QA short"` | "--add-dir /nope: Additional directory does not exist: /nope" | 10 s |
| 33 | Error | Run `agi --repo /nope "QA short"` | "--repo /nope: No such file or directory" | 10 s |
| 34 | Error | Run `agi --mcp-config nope.json "QA short"` | "Failed to read explicit MCP config nope.json" | 10 s |
| 35 | Offline | Not applicable: reading files and settings needs no connection, and the test model is on this computer. | - | - |
| 36 | Refresh | Run `agi --config` | The model is still `agi-test-model`: none of these flags was saved | 5 s |

### Pass

Each flag changed only its own run, and a missing file or folder stopped the run before anything was sent.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`.

### Reset

Run `git worktree remove --force .agiworkforce/worktrees/qa-tree` if the folder exists, then close the window.

## Flow CLI-FLAGS-03: Say what a run may do without asking

Covers: `flag:cli/permission-mode`, `flag:cli/mode`, `flag:cli/auto-approve-plan`, `flag:cli/dangerously-skip-permissions`, `flag:cli/allow-dangerously-skip-permissions`, `flag:cli/yes`, `flag:cli/allowedTools`, `flag:cli/disallowedTools`, `flag:cli/no-sandbox`, `flag:cli/max-turns`, `flag:cli/effort`, `flag:cli/max-budget-usd`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1, 3 to 5, 7, 9, 11, 16, 18, 23 to 25, 30.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-RUN.
- State: No file `b.txt` in `proj`.
- Anchors: the shell prompt in `proj`. Every step here uses the line `QA tool write_file {"path":"b.txt","content":"hi"}`, written WRITE below; type it inside single quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi 'QA tool write_file {"path":"b.txt","content":"hi"}' < /dev/null` | "Writing this file requires approval", "The 'write_file' call was refused" and no `b.txt` | 30 s |
| 2 | Run `agi --yes 'QA tool write_file {"path":"b.txt","content":"hi"}' < /dev/null` | The same refusal: the flag approves only reads, searches and listings | 30 s |
| 3 | Run `agi --permission-mode dontAsk 'QA tool write_file {"path":"b.txt","content":"hi"}' < /dev/null` | Refused, no `b.txt` | 30 s |
| 4 | Run `agi --permission-mode plan --raw 'QA tool write_file {"path":"b.txt","content":"hi"}'` | "The tool write_file was not offered." and a list of reading tools | 30 s |
| 5 | Run `agi --permission-mode auto 'QA tool write_file {"path":"b.txt","content":"hi"}' < /dev/null` | "-> write_file [success]" | 30 s |
| 6 | Run `rm b.txt` | The shell prompt | 5 s |
| 7 | Run `agi --mode bypassPermissions 'QA tool write_file {"path":"b.txt","content":"hi"}' < /dev/null` | "-> write_file [success]" | 30 s |
| 8 | Run `rm b.txt` | The shell prompt | 5 s |
| 9 | Run `agi --dangerously-skip-permissions 'QA tool write_file {"path":"b.txt","content":"hi"}' < /dev/null` | "-> write_file [success]" | 30 s |
| 10 | Run `rm b.txt` | The shell prompt | 5 s |
| 11 | Run `agi --allowedTools read_file 'QA tool write_file {"path":"b.txt","content":"hi"}' < /dev/null` | "The tool write_file was not offered. Offered: read_file." | 30 s |
| 12 | Run `agi --disallowedTools list_directory 'QA tool list_directory {"path":"."}'` | A line saying the tool was not offered | 30 s |
| 13 | Run `agi --auto-approve-plan --permission-mode plan "QA short"` | The answer | 20 s |
| 14 | Run `agi --allow-dangerously-skip-permissions "QA short"` | The answer, with no prompt skipped yet | 20 s |
| 15 | Run `agi --no-sandbox "QA short"` | The answer | 20 s |
| 16 | Run `agi --max-turns 1 'QA tool list_directory {"path":"."}'` | "Executing 1 tool... (iteration 1/1)", "-> list_directory [success]" and "The tool list_directory answered. That is all." | 30 s |
| 17 | Run `agi --effort low "QA short"` | The answer | 20 s |
| 18 | Run `agi --max-budget-usd 0.5 "QA short"` | The answer. A Local model costs nothing, so the limit is never reached | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Not applicable: each run prints as it goes; the waits above are the limit. | - | - |
| 20 | Repeated press | Press Return | At the empty prompt no second run starts and Terminal 1 prints nothing | 5 s |
| 21 | Session ends while idle | Not applicable: these runs use no account. | - | - |
| 22 | Session ends mid-action | Not applicable: these runs use no account. | - | - |
| 23 | Input limits | Run `agi --effort nope "QA short"` | "invalid value 'nope' for '--effort <LEVEL>'" and "[possible values: low, medium, high, max]" | 5 s |
| 24 | Input limits | Run `agi --mode nope "QA short"` | "[possible values: default, plan, auto, bypassPermissions, dontAsk]" | 5 s |
| 25 | Input limits | Run `agi --max-budget-usd 0 "QA short"` | "invalid value '0' for '--max-budget-usd <USD>'" and "a budget is an amount in US dollars above 0" | 5 s |
| 26 | Input limits | Run `agi --max-turns 0 "QA short"` | A refusal, or the answer. Today it answers: write which | 20 s |
| 27 | Empty | Run `ls` | No `b.txt` is left behind by any refused run | 5 s |
| 28 | Error | Run `echo $?` | After a refused file change the code is 1, not 0 | 5 s |
| 29 | Offline | Not applicable: permissions are decided on this computer. | - | - |
| 30 | Refresh | Run `agi approvals mode` | "New sessions start in default.": no flag changed it | 5 s |

### Pass

No file was written except in the runs that named a mode that may write, and each refusal made the run end with a failure code.

### Fail

Take a screenshot of the whole window, and write the step number, the command, whether `b.txt` exists and `echo $?`.

### Reset

Run `rm -f b.txt` in `proj`, then close the window.

## Flow CLI-FLAGS-04: Reopen runs and change how the program starts

Covers: `flag:cli/continue-session`, `flag:cli/session`, `flag:cli/resume`, `flag:cli/fork-session`, `flag:cli/session-id`, `flag:cli/name`, `flag:cli/no-session-persistence`, `flag:cli/search`, `flag:cli/stats`, `flag:cli/agent`, `flag:cli/team`, `flag:cli/voice-lang`, `flag:cli/daemon`, `flag:cli/no-tui`, `flag:cli/plain`, `flag:cli/screen-reader`, `flag:cli/auto`, `flag:cli/fallback-model`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 7 to 11, 13, 15 to 18, 20 to 21, 23, 26, 29 to 31.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-RUN.
- State: No earlier run in this home.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi --session-id 11111111-2222-3333-4444-555555555555 "QA short"` | The answer | 20 s |
| 2 | Run `agi --continue-session "QA short"` | The answer, added to the newest conversation of this folder | 20 s |
| 3 | Run `agi --session 11111111-2222-3333-4444-555555555555 "QA short"` | The answer | 20 s |
| 4 | Run `agi --resume 11111111-2222-3333-4444-555555555555 "QA short"` | The answer | 20 s |
| 5 | Run `agi --fork-session --resume 11111111-2222-3333-4444-555555555555 "QA short"` | The answer, in a new copy | 20 s |
| 6 | Run `agi --name myrun "QA short"` | The answer | 20 s |
| 7 | Run `agi --no-session-persistence "QA echo gone"` | The answer is "gone" | 20 s |
| 8 | Run `agi --search gone` | "No sessions matching "gone".": the run before was not kept | 10 s |
| 9 | Run `agi --search QA` | A count "session(s) matching "QA":" and rows with the first words | 10 s |
| 10 | Run `agi --stats` | "Sessions:", "Messages:", "Tool calls:" and "Tokens:" with numbers | 5 s |
| 11 | Run `agi --agent nope "QA short"` | "Warning: agent 'nope' not found. Continuing without agent." and the answer | 20 s |
| 12 | Run `agi --team "QA short"` | The answer | 20 s |
| 13 | Run `agi --voice-lang xx "QA short"` | "--voice-lang xx is not a supported language, so /voice and /dictate use en." and the answer | 20 s |
| 14 | Run `agi --fallback-model agi-test-model "QA short"` | The answer | 20 s |
| 15 | Run `agi --plain "QA short"` | "Thinking..." then the answer, with no colour | 20 s |
| 16 | Run `agi --screen-reader "QA short"` | "Thinking..." then the answer, with no colour | 20 s |
| 17 | Run `agi --daemon` | "daemon: No triggers.json found at ~/.agiworkforce/triggers.json", an example, and the shell prompt | 10 s |
| 18 | Run `agi --no-tui` | A line-based chat: "agiworkforce 0.0.11 · provider: lmstudio · credentials: a private file on this computer" and "Type /help for commands, /exit to quit." | 10 s |
| 19 | Type `/exit` | The word is on the line | 2 s |
| 20 | Press Return | "Session Summary" and the shell prompt | 5 s |
| 21 | Run `agi --auto "QA short"` | Signed out: "--auto lets AGI Cloud choose the model for each message, and you are not signed in. Sign in with `agi login`, or name a model with --model." Nothing is sent | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Run `agi --stats` | The four numbers print within the wait | 5 s |
| 23 | Repeated press | Run `agi --screen-reader` | The line chat with "[no color]" after the model name | 10 s |
| 24 | Repeated press | Press Return | Nothing is sent from an empty line | 3 s |
| 25 | Repeated press | Type `/quit` | The word is on the line | 2 s |
| 26 | Repeated press | Press Return | "Session Summary": in the line chat this word does leave | 5 s |
| 27 | Session ends while idle | Not applicable: these runs use no account. | - | - |
| 28 | Session ends mid-action | Not applicable: these runs use no account. | - | - |
| 29 | Input limits | Run `agi --session-id not-a-uuid "QA short"` | "invalid value 'not-a-uuid' for '--session-id <UUID>'" and "a session id is a UUID, such as" | 5 s |
| 30 | Empty | Run `agi --search zzzzz` | "No sessions matching "zzzzz"." | 10 s |
| 31 | Error | Run `agi --resume zzzz "QA short"` | "Conversation 'zzzz' not found" and "Managed session 'zzzz' was not found in" a folder | 10 s |
| 32 | Offline | Not applicable: saved runs are read from this computer and the test model is on it. | - | - |
| 33 | Refresh | Run `agi --search QA` | The runs of this flow are still listed | 10 s |

### Pass

Every flag that reopens a run found it, the run marked as not kept is not in the search, and both line-based chats started and left.

### Fail

Take a screenshot of the whole window, and write the step number, the command and the words printed.

### Reset

Close the Terminal window.

## Flow CLI-RUN-01: Run, review, apply and sandbox

Covers: `command:cli/exec`, `command:cli/review`, `command:cli/apply`, `command:cli/sandbox`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1 to 2, 4 to 5, 7 to 10, 12, 15 to 16, 20, 23 to 25, 27, 29.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-RUN.
- State: `proj` has its one commit and no changes.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi exec --help` | "Run non-interactively (alias: e)", "Usage: agi exec [OPTIONS] <PROMPT>" and "--model", "--provider", "--full-auto", "--json", "--json-events" | 5 s |
| 2 | Run `agi exec "QA short"` | Only "Short answer from the test model." and the Local line | 20 s |
| 3 | Run `agi e "QA short"` | The same | 20 s |
| 4 | Run `agi exec --json "QA short"` | JSON with "response", "input_tokens", "output_tokens" and "sources" | 20 s |
| 5 | Run `agi exec --full-auto 'QA tool write_file {"path":"g.txt","content":"hi"}'` | "Executing 1 tool... (iteration 1/25)" and the answer; `g.txt` now exists | 30 s |
| 6 | Run `echo "plum,3" >> items.csv` | The shell prompt | 5 s |
| 7 | Run `agi review` | "Code Review Results", "Severity:" and text | 30 s |
| 8 | Run `agi review --base master` | "No changes to review." when nothing is committed beyond the branch | 20 s |
| 9 | Run `agi review --commit HEAD` | "Code Review Results" about the last commit | 30 s |
| 10 | Run `agi review --pr 1` | "gh pr diff failed: no git remotes found" | 20 s |
| 11 | Run `agi review --pr 1 --post` | The same failure; nothing is posted anywhere | 20 s |
| 12 | Run `agi review --model agi-test-model "focus on tests"` | "Code Review Results" | 30 s |
| 13 | Run `git checkout -- items.csv` | The shell prompt | 5 s |
| 14 | Run `printf 'diff --git a/notes.txt b/notes.txt\n--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n-The code word is VELA-74.\n+The code word is VELA-75.\n' > p.diff` | The shell prompt | 5 s |
| 15 | Run `agi apply --file p.diff` | "+ M notes.txt +1 -1" and "Patch applied." | 10 s |
| 16 | Run `cat notes.txt` | "The code word is VELA-75." | 5 s |
| 17 | Run `agi sandbox echo hi` | `agi sandbox <command>` prints a line "Sandbox [" with the kind, then "hi". With no system sandbox: an error that names it and `--no-sandbox`. Write which | 20 s |
| 18 | Run `agi sandbox --full-auto echo hi` | The same as the step before | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Run `agi review` | The result, or "No changes to review.", within the wait; nothing is half printed | 30 s |
| 20 | Repeated press | Run `agi apply --file p.diff` | The patch no longer fits, so it says why and leaves `notes.txt` with VELA-75 once | 10 s |
| 21 | Session ends while idle | Not applicable: these runs use no account. | - | - |
| 22 | Session ends mid-action | Not applicable: these runs use no account. | - | - |
| 23 | Input limits | Run `agi exec` | "the following required arguments were not provided:" and "<PROMPT>" | 5 s |
| 24 | Input limits | Run `agi review --commit nope` | "git could not read the changes to review:" and git's reason | 20 s |
| 25 | Empty | Run `agi apply` | "No unified diff found in the replies of session" with a code, or "Session" not found | 10 s |
| 26 | Error | Run `agi apply nope` | "Session 'nope' not found": `agi apply <session-id>` takes an id that exists | 10 s |
| 27 | Error | Run `agi exec -m nope "QA short"` | "Unknown model 'nope'." | 10 s |
| 28 | Offline | Not applicable: the review reads local git and the test model is on this computer. | - | - |
| 29 | Refresh | Run `git status --short` | `notes.txt`, `g.txt` and `p.diff` are the only changes | 5 s |

### Pass

`exec` printed only answers, the review read local changes, the patch was applied once and the sandbox either ran the command or said why it could not.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `git status --short`.

### Reset

Run `git checkout -- . && rm -f g.txt p.diff`, then close the window.

## Flow CLI-RUN-02: Send a provider to an address of your own

Covers: `flag:cli/provider`, `flag:cli/model`

First run: to confirm.

The test model stands in for a company gateway: it speaks the protocols of Anthropic, Google and OpenAI. The key is made up. Terminal 1 shows whether the text arrived there.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-RUN, then `export ANTHROPIC_API_KEY=qa-made-up OPENAI_API_KEY=qa-made-up GOOGLE_API_KEY=qa-made-up`.
- State: The home's `config.toml` names only the test model. MODEL-OPENAI, MODEL-GOOGLE and MODEL-DEEPSEEK are the first ids under OpenAI, Google and DeepSeek in `agi models list`, written down like MODEL-CLOUD.
- Anchors: the shell prompt in `proj`; Terminal 1 with the numbered answers.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `printf '\n[providers.anthropic]\nbase_url = "http://127.0.0.1:1234"\n[providers.openai]\nbase_url = "http://127.0.0.1:1234/v1/"\n[providers.google]\nbase_url = "http://127.0.0.1:1234/v1beta"\n' >> ~/.agiworkforce/config.toml` | The shell prompt | 2 s |
| 2 | Run `agi --provider anthropic --model MODEL-CLOUD "QA short"` | The answer; Terminal 1 has a new numbered line | 20 s |
| 3 | Run `agi --provider openai --model MODEL-OPENAI "QA short"` | The answer; Terminal 1 has a new numbered line | 20 s |
| 4 | Run `agi --provider google --model MODEL-GOOGLE "QA short"` | The answer; Terminal 1 has a new numbered line | 20 s |
| 5 | Run `agi --config` | "url: http://127.0.0.1:1234" under `anthropic` | 5 s |
| 6 | Run `agi doctor` | "[Pass] transport configuration" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 7 | Loading | Run `agi --provider anthropic --model MODEL-CLOUD "QA slow"` | "Thinking..." then the answer | 60 s |
| 8 | Repeated press | Run step 2 again | The answer again | 20 s |
| 9 | Session ends while idle | Not applicable: an own key uses no account session. | - | - |
| 10 | Session ends mid-action | Not applicable: an own key uses no account session. | - | - |
| 11 | Input limits | Run `mkdir -p .agiworkforce && printf '[providers.openai]\nbase_url = "http://127.0.0.1:1234/other"\n' > .agiworkforce/config.toml && agi --provider openai --model MODEL-OPENAI "QA short" < /dev/null` | "skipping untrusted project provider 'openai'" once, with "OPENAI_API_KEY", then the answer from the address of step 1 | 20 s |
| 12 | Input limits | Run `agi --provider openai --model MODEL-OPENAI "QA short"` | The question "Trust provider 'openai' -> http://127.0.0.1:1234/other" with "for this project?"; press n: it is not asked again, and the answer comes from the address of step 1 | 20 s |
| 13 | Empty | Run `rm .agiworkforce/config.toml && printf '\n[providers.deepseek]\nbase_url = "http://gateway.example/v1"\n' >> ~/.agiworkforce/config.toml` | The shell prompt | 2 s |
| 14 | Error | Run `DEEPSEEK_API_KEY=qa-made-up agi --provider deepseek --model MODEL-DEEPSEEK "QA short"` | "The address set as base_url under [providers.deepseek] cannot be used, so nothing was sent" with the form to write; Terminal 1 has no new line | 10 s |
| 15 | Offline | Press Control C in Terminal 1 | The test model stops | 2 s |
| 16 | Offline | Run step 2 again | A message that the connection failed; never an answer | 30 s |
| 17 | Refresh | Run `node scripts/qa/model-server.mjs` in Terminal 1 | The test model prints its address | 5 s |
| 18 | Refresh | Run step 2 again | The answer | 20 s |

### Pass

Each answer came from Terminal 1, a wrong address stopped the run before anything was sent, and a project's address was left out until you agreed.

### Fail

Take a screenshot of the whole window and of Terminal 1, and write the step number, the command and the words printed.

### Reset

Run `rm -rf .agiworkforce/config.toml`, unset the three variables, then close the window.

## Flow CLI-RUN-03: Run a model by the name its provider gives it

Covers: `flag:cli/model`, `flag:cli/provider`

First run: to confirm.

The test model stands in for NVIDIA NIM and Perplexity, and the key is made up.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-RUN, then `export NVIDIA_API_KEY=qa-made-up PERPLEXITY_API_KEY=qa-made-up`.
- State: The home's `config.toml` names only the test model.
- Anchors: the shell prompt in `proj`; Terminal 1 with the numbered answers.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `printf '\n[providers.nvidia]\nbase_url = "http://127.0.0.1:1234/v1"\n[providers.perplexity]\nbase_url = "http://127.0.0.1:1234"\n' >> ~/.agiworkforce/config.toml` | The shell prompt | 2 s |
| 2 | Run `agi --model nvidia/vendor/qa-model "QA short"` | The answer; Terminal 1 names the model "vendor/qa-model" | 20 s |
| 3 | Run `agi --model perplexity/qa-model "QA short"` | The answer; Terminal 1 names the model "qa-model" | 20 s |
| 4 | Run `agi exec --model nvidia/vendor/qa-model "QA short"` | The answer | 20 s |
| 5 | Run `agi models list` | A part "NVIDIA NIM" with "Tools, context size and price: not known" and "nvidia/agi-test-model" | 30 s |
| 6 | Run `agi models set nvidia/vendor/qa-model` | "Default model set to nvidia/vendor/qa-model (nvidia)" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 7 | Loading | Run `agi "QA slow"` | "Thinking..." then the answer | 60 s |
| 8 | Repeated press | Run step 2 again | The answer again | 20 s |
| 9 | Session ends while idle | Not applicable: an own key uses no account session. | - | - |
| 10 | Session ends mid-action | Not applicable: an own key uses no account session. | - | - |
| 11 | Empty | Run `agi --model nvidia/ "QA short"` | "Unknown model 'nvidia/'." and no answer | 10 s |
| 12 | Input limits | Run `NVIDIA_API_KEY= agi --model nvidia/vendor/qa-model "QA short"` | A message that names "NVIDIA_API_KEY" and no answer | 10 s |
| 13 | Error | Press Control C in Terminal 1 | The test model stops | 2 s |
| 14 | Offline | Run step 2 again | A message that the connection failed; never an answer | 30 s |
| 15 | Refresh | Run `node scripts/qa/model-server.mjs` in Terminal 1 | The test model prints its address | 5 s |
| 16 | Refresh | Run step 2 again | The answer | 20 s |

### Pass

Each name reached the provider it names, written as that provider writes it, and what is not known about the model was said to be unknown.

### Fail

Take a screenshot of the whole window and of Terminal 1, and write the step number, the command and the words printed.

### Reset

Unset the two variables, then close the window.
