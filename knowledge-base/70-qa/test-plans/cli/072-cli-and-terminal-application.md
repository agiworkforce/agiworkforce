---
id: "PLAN-cli-072"
type: "test-plan"
title: "CLI · 72. CLI and terminal application"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "72"
---
# CLI · 72. CLI and terminal application

37 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S72.01 Interactive terminal UI.

- **Expected:** Running `agi` in a terminal opens a full-screen interactive UI with a composer, transcript and overlays that sends turns to the agent.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:8321; apps/cli/src/tui/tui_app.rs:4508 (quoted code not found in the file now)
- **Where to find it:** Type agi in a terminal with no arguments, then the start screen line "Type / for commands" (labels found in the code)
- **Needs:** a signed-in AGI account (agi login) or a saved provider key

## S72.02 Linear accessible output mode.

- **Expected:** A linear, screen-reader-friendly mode prints output line by line with no colour, spinners, rules or full-screen redraws.
- **Code:** done. Evidence present: apps/cli/src/lib.rs (text found, layout changed); apps/cli/src/lib.rs:8295; apps/cli/src/output.rs:44
- **Where to find it:** agi --plain exec "<your question>" in a terminal (--plain is the flag; AGI_SCREEN_READER is an environment variable with no screen control) (labels found in the code)
- **Needs:** a signed-in AGI account or a provider key

## S72.03 Headless/noninteractive mode.

- **Expected:** A prompt can run to completion without an interactive session (`agi exec` / `-p`) and the process exits.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:765; apps/cli/src/lib.rs:1844
- **Where to find it:** agi exec "<your prompt>" in a terminal (alias agi e) (labels found in the code)
- **Needs:** a signed-in AGI account or a provider key

## S72.04 Standard input support.

- **Expected:** Prompt text can be supplied on standard input (`--stdin`, `-` or auto-detected when stdin is not a TTY).
- **Code:** done. Evidence present: apps/cli/src/lib.rs:240; apps/cli/src/lib.rs:7982
- **Where to find it:** echo "<your prompt>" | agi --stdin in a terminal, or echo "<your prompt>" | agi - (labels found in the code)
- **Needs:** a signed-in AGI account or a provider key

## S72.05 Piped input.

- **Expected:** Piped content (e.g. `git diff | agi "explain"`) is read and combined with the positional prompt and any --file context.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:240; apps/cli/src/lib.rs:8669; apps/cli/src/lib.rs:8513
- **Where to find it:** git diff | agi "explain this diff" in a git folder with an uncommitted change (labels found in the code)
- **Needs:** a git project with an uncommitted change, and a signed-in AGI account

## S72.06 Plain-text output.

- **Expected:** A one-shot run can print the bare response text with no spinner, cost line or formatting (`--raw`, `--print`, `--output-format text`).
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:248; apps/cli/src/lib.rs:5280 (quoted code not found in the file now)
- **Where to find it:** agi --raw "<your prompt>" in a terminal (also agi --print or agi --output-format text) (labels found in the code)
- **Needs:** a signed-in AGI account or a provider key

## S72.07 Structured JSON output.

- **Expected:** A one-shot run can emit a single machine-readable JSON result (`--json` / `--output-format json`) with response, tokens, cost, duration and error state.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:280; apps/cli/src/lib.rs:9416; apps/cli/src/lib.rs:613
- **Where to find it:** agi exec --json "<your prompt>" in a terminal (or agi --output-format json "<your prompt>") (labels found in the code)
- **Needs:** a signed-in AGI account or a provider key

## S72.08 Streaming JSON events.

- **Expected:** A one-shot run can stream NDJSON events (session start, user message, text deltas, tool lifecycle, final message, end/error) as they happen.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:563; apps/cli/src/lib.rs:9300
- **Where to find it:** agi --output-format stream-json "<your prompt>" in a terminal (labels found in the code)
- **Needs:** a signed-in AGI account or a provider key

## S72.09 Exit-code contract.

- **Expected:** Exit status distinguishes failure classes (1 generic, 65 data, 69 unavailable, 75 temporary, 76 too old, 77 not permitted, 78 configuration; 2 reserved for usage).
- **Code:** done. Evidence present: apps/cli/src/main.rs:2; apps/cli/src/lib.rs:8797; apps/cli/src/lib.rs:8829; apps/cli/src/lib.rs:8838
- **Where to find it:** no screen of its own. The mapping is in the code (exit code per error class); the exact code for each situation was not run.
- **Needs:** a signed-out state (agi logout) and a terminal

## S72.10 Authentication commands.

- **Expected:** The CLI can sign in, sign out and show authentication status from the terminal (`agi login|logout|auth-status`, `/login`, `/logout`).
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:892 (quoted code not found in the file now); apps/cli/src/lib.rs:7270
- **Where to find it:** agi login, agi logout, agi auth-status in a terminal; /login, /logout and /status in the TUI (labels found in the code)
- **Needs:** an AGI account; the browser sign-in step needs a web browser

## S72.11 Session list.

- **Expected:** The user can list saved sessions and pick one (`/history` picker in the TUI, `agi history`, `agi session list`).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5997; apps/cli/src/tui/tui_app.rs:4304; apps/cli/src/lib.rs:7209
- **Where to find it:** /history in the TUI (picker titled Sessions); agi history in a terminal (labels found in the code)
- **Needs:** at least one earlier session on this device

## S72.12 Resume command.

- **Expected:** The user can resume a previous session by picker, id or latest (`/resume`, `agi resume [id] [--cloud]`, `-c`).
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:6002; apps/cli/src/tui/tui_app.rs:2708 (quoted code not found in the file now); apps/cli/src/lib.rs:3372 (quoted code not found in the file now)
- **Where to find it:** /resume in the TUI; agi resume in a terminal; agi -c for the newest session in this folder (labels found in the code)
- **Needs:** at least one earlier session

## S72.13 Branch command.

- **Expected:** The user can branch the current or a saved session into a new one (`/fork`, `/branch`, `agi fork`, `agi session fork --at-turn`).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6014; apps/cli/src/repl/registry.rs:1353; apps/cli/src/lib.rs:5691
- **Where to find it:** /fork or /branch in the TUI; agi fork <session id> in a terminal (labels found in the code)
- **Needs:** an existing conversation with at least one message

## S72.14 Model command.

- **Expected:** The user can view and switch the model mid-session from the terminal (`/model` picker or `/model <id>`).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5558; apps/cli/src/tui/tui_app.rs:5059
- **Where to find it:** /model in the TUI (opens the model picker); /model <id> to set it directly (labels found in the code)
- **Needs:** a signed-in AGI account with more than one model available

## S72.15 Effort command.

- **Expected:** The user can set reasoning effort (low/medium/high/max) and it changes the next request.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6452; apps/cli/src/tui/tui_app.rs:6431
- **Where to find it:** /effort in the TUI (opens the picker titled Effort); /effort low, /effort med, /effort high from the composer (labels found in the code)
- **Needs:** a signed-in AGI account

## S72.16 Permission command.

- **Expected:** The user can change the permission mode and allow/deny rules from the terminal.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2721; apps/cli/src/lib.rs:1890; apps/cli/src/lib.rs:5418
- **Where to find it:** /permissions in the TUI (aliases /perms, /approvals); Shift+Tab to cycle the permission mode (labels found in the code)

## S72.17 Context command.

- **Expected:** A context command shows how much of the model context window the current conversation occupies.
- **Code:** done. Evidence present: apps/cli/src/compaction.rs:69; apps/cli/src/tui/tui_app.rs:5820; apps/cli/src/repl/slash_commands.rs:278
- **Where to find it:** /context (or /ctx) in the TUI (labels found in the code)
- **Needs:** a conversation with several messages

## S72.18 Usage command.

- **Expected:** A usage command shows session tokens/cost and the account allowance from the shared usage ledger.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3897 (quoted code not found in the file now); apps/cli/src/usage_summary.rs:210 (quoted code not found in the file now); apps/cli/src/lib.rs:7680
- **Where to find it:** /usage in the TUI (opens the Usage panel) (labels found in the code)
- **Needs:** a signed-in AGI account

## S72.19 Compact-context command.

- **Expected:** A compact command summarises the conversation to free context, optionally with focus instructions, and reports before/after size.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5995; apps/cli/src/tui/tui_app.rs:7757
- **Where to find it:** /compact [focus words] in the TUI (labels found in the code)
- **Needs:** a long conversation

## S72.20 Tool/MCP commands.

- **Expected:** The user can add, list, inspect, authenticate and remove MCP servers from the terminal and see connected tools.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:827; apps/cli/src/lib.rs:5096; apps/cli/src/tui/tui_app.rs:3596 (quoted code not found in the file now)
- **Where to find it:** agi mcp list and agi mcp add <name> in a terminal; /mcp in the TUI (labels found in the code)
- **Needs:** an MCP server to add, or none to list

## S72.21 Skill/Plugin commands.

- **Expected:** The user can list/toggle skills and list/install/update plugins from the terminal.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:718; apps/cli/src/tui/tui_app.rs:6540; apps/cli/src/lib.rs:6766; apps/cli/src/lib.rs:3986 (quoted code not found in the file now)
- **Where to find it:** /skills and /plugins in the TUI; agi plugin in a terminal (labels found in the code)
- **Needs:** none to list; a plugin to install or update

## S72.22 Repository/folder selection.

- **Expected:** The user can point a run at another repository or add extra working folders (`-C/--repo`, `--add-dir`, `/add-dir`).
- **Code:** done. Evidence present: apps/cli/src/lib.rs:421; apps/cli/src/lib.rs:5971; apps/cli/src/claude_parity.rs:221
- **Where to find it:** agi -C <folder> "<prompt>" in a terminal; agi --add-dir <folder> "<prompt>"; /add-dir <folder> in the REPL (labels found in the code)
- **Needs:** two folders on this Mac

## S72.23 File mentions.

- **Expected:** Typing @ in the composer opens a fuzzy file picker and the mentioned files are inlined as context when sent.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4130; apps/cli/src/tui/tui_app.rs:4544
- **Where to find it:** Type @ in the composer of the TUI (opens the Files popup) (labels found in the code)
- **Needs:** a project folder with files

## S72.24 Prompt history.

- **Expected:** Previous prompts can be recalled (Up arrow / history search) and persist across runs.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:2595 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:7384; apps/cli/src/tui/prompt_history.rs:52
- **Where to find it:** Up and Down arrows in the TUI composer; history persists across runs (labels found in the code)

## S72.25 Keyboard shortcuts.

- **Expected:** The TUI has global keyboard shortcuts, lists them with /keybindings, and lets users rebind them in config.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6704; apps/cli/src/tui/tui_app.rs:2717; apps/cli/src/keybindings.rs:3
- **Where to find it:** /keys or /keybindings in the TUI; config in the file ~/.agiworkforce/config.toml under [ui.keybindings] (labels found in the code)
- **Needs:** none; a config file to rebind

## S72.26 Shell completion.

- **Expected:** The CLI generates shell completion scripts for bash, zsh and fish.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:850; apps/cli/src/lib.rs:6632
- **Where to find it:** Terminal: agi completion bash (also zsh or fish) (labels found in the code)

## S72.27 Theme selection.

- **Expected:** The user can pick a terminal colour theme (picker or /theme <name>) and it applies and persists.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6375; apps/cli/src/tui/tui_app.rs:5268
- **Where to find it:** Terminal: agi, then type /theme and press Enter (labels found in the code)

## S72.28 No-color mode.

- **Expected:** Setting NO_COLOR (or --plain) removes colour from all terminal output, including the TUI.
- **Code:** done. Evidence present: apps/cli/src/output.rs:44; apps/cli/src/lib.rs (text found, layout changed)
- **Where to find it:** Terminal: agi --plain (or NO_COLOR=1 agi) (labels found in the code)

## S72.29 Terminal resize handling.

- **Expected:** Resizing the terminal re-lays out the TUI without losing the transcript.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:7193; apps/cli/src/tui/tui_app.rs:4508 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:11638
- **Where to find it:** no screen of its own. Resizing is handled by the terminal redraw; no control exists. The matching regression test name is in apps/cli/src/tui/tui_app.rs but is not a visible word, so it is not used as a label.

## S72.30 Remote-session attachment.

- **Expected:** The terminal can attach to a session that lives elsewhere (another device, the cloud or a running remote agent) and continue it.
- **Code:** done. Evidence present: apps/cli/src/cloud/code_teleport.rs:134; apps/cli/src/lib.rs:2645; apps/cli/src/lib.rs:926
- **Where to find it:** Terminal: agi resume --teleport (picker), agi resume --teleport <id>, or agi resume <id> --cloud (labels found in the code)
- **Needs:** a cloud Code session on your AGI account whose repository is on GitHub; for --teleport, a local checkout of that repository

## S72.31 Background-task management.

- **Expected:** The user can list, inspect and stop background tasks (sub-agents or long-running commands) from the terminal.
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:484; apps/cli/src/repl/registry.rs:550; apps/cli/src/tui/tui_app.rs:7733; apps/cli/src/repl/slash_commands.rs:268
- **Where to find it:** Terminal: agi background list (also logs <id>, stop <id>); in the app: type /tasks and press Enter (labels found in the code)
- **Needs:** none for background runs; for /tasks stop, a task that is running in the session (for example a sub-agent)

## S72.32 Export transcript.

- **Expected:** The user can export the conversation transcript (Markdown/JSON) to a file or clipboard.
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:440; apps/cli/src/repl/registry.rs:453; apps/cli/src/tui/tui_app.rs:6034; apps/cli/src/repl/registry.rs:473
- **Where to find it:** In the app: type /export and press Enter, or /export <file name> and press Enter (labels found in the code)
- **Needs:** a conversation with at least one message

## S72.33 Configuration-file support.

- **Expected:** Settings are read from a global config file with per-project overrides and can be displayed.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3486 (quoted code not found in the file now); apps/cli/src/config.rs:339 (quoted code not found in the file now); apps/cli/src/config.rs:527
- **Where to find it:** Terminal: agi --config, or in the app: /config (labels found in the code)
- **Needs:** a project config file in .agiworkforce/ (optional, for the override check)

## S72.34 Environment-variable support.

- **Expected:** Environment variables override configuration (model, provider, max tokens, API base, plain mode) and the override is shown.
- **Code:** done. Evidence present: apps/cli/src/config.rs:1665; apps/cli/src/config.rs:1668; apps/cli/src/config.rs:1314
- **Where to find it:** Terminal: AGIWORKFORCE_MODEL=<model id> agi --config (or AGI_PLAIN=1 agi --config) (labels found in the code)
- **Needs:** none; a model id you can use for the model check

## S72.35 Installer and updater.

- **Expected:** The CLI can be installed via a published package/script and can check for and install updates itself.
- **Code:** partial. Evidence moved: apps/web/public/install.sh:162; apps/cli/src/update_check.rs:221 (quoted code not found in the file now)
- **Known to be unfinished:** Owner only: set AGI_CLI_RELEASE_SIGNING_KEY, publish the first signed release, then mark the CLI available (surface-status.ts:7).
- **Where to find it:** Terminal: curl -fsSL https://agiworkforce.com/install.sh | bash, then agi update --check (labels found in the code)
- **Needs:** none; the install step does not finish until the owner publishes a signed release

## S72.36 Diagnostics command.

- **Expected:** A diagnostics command checks the local setup and prints a human or JSON report.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1039; apps/cli/src/doctor.rs:50
- **Where to find it:** Terminal: agi doctor (also agi doctor --json, agi doctor --export) (labels found in the code)

## S72.37 CI/scripting integration.

- **Expected:** CI scripts can drive the CLI non-interactively with machine output, auto-approval policy, spend cap and meaningful exit codes.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:491; apps/cli/src/lib.rs:387; apps/cli/src/lib.rs:9283; apps/cli/src/lib.rs:4826 (quoted code not found in the file now)
- **Where to find it:** Terminal: agi exec with --output-format json, --json-events, --max-budget-usd and --mode (labels found in the code)
- **Needs:** a signed-in account that can run a prompt
