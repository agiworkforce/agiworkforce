---
id: "PLAN-cli-066"
type: "test-plan"
title: "CLI · 66. Coding-workspace frontend"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "66"
---
# CLI · 66. Coding-workspace frontend

23 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S66.01 Repository picker.

- **Expected:** The user chooses which repository or folder a coding session works on before it starts.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:421; apps/cli/src/lib.rs:5894
- **Where to find it:** agi --repo <PATH> (short form: agi -C <PATH>), typed in the terminal before the session starts. There is no interactive repository picker in the code. (labels found in the code)

## S66.03 Worktree picker.

- **Expected:** The user picks or creates a git worktree for a coding session so parallel work stays isolated.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:5942
- **Where to find it:** /worktree (also /wt) typed in the coding session; subcommands create, add, new, remove, rm, exit are handled in the same command. (labels found in the code)
- **Needs:** a git repository

## S66.05 Coding-session list.

- **Expected:** The user sees a list of their coding sessions and can open one.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:5997; apps/cli/src/tui/tui_app.rs:2672 (quoted code not found in the file now)
- **Where to find it:** /sessions (also /history, or /resume with no argument) typed in the coding session. (labels found in the code)
- **Needs:** a saved session

## S66.06 Coding-session title.

- **Expected:** Each coding session shows a readable title, and the user can rename it where the surface offers renaming.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6026; apps/cli/src/repl/registry.rs:1031
- **Where to find it:** /rename <id> <new title> typed in the coding session; the title shows in the /sessions list. (labels found in the code)
- **Needs:** a saved session

## S66.07 Session status.

- **Expected:** Each coding session shows whether it is running, waiting for approval, idle, failed or closed.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5791; apps/cli/src/tui/tui_app.rs:3467
- **Where to find it:** The status line above the prompt shows Waiting for your approval while a tool approval is pending. No visible running, idle, failed or closed label was found in the code. (labels found in the code)
- **Needs:** a session that asks for a tool approval

## S66.09 File search.

- **Expected:** The user searches the workspace for files by name from inside the coding surface.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/mention_popup.rs:1; apps/cli/src/mentions.rs:173
- **Where to find it:** Type @ in the message box to open the file picker, then type part of a file name. (labels found in the code)
- **Needs:** a project folder with files

## S66.13 Selected-code context.

- **Expected:** The user selects code in the workspace and sends that selection to the agent as context.
- **Code:** done. Evidence present: apps/cli/src/mentions.rs:435
- **Where to find it:** Type @ followed by a file path and #L with a line range (for example @path/file.rs#L10-20) in the message box. (labels found in the code)
- **Needs:** a project folder with a file

## S66.15 Integrated terminal.

- **Expected:** The user runs shell commands in a terminal attached to the coding session and sees their output.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7383; apps/cli/src/repl/mod.rs:970
- **Where to find it:** Type ! followed by a shell command in the message box, such as !ls. (path not confirmed in the code; trust the screen)

## S66.17 Command-history view.

- **Expected:** The user can review the commands run in the session with their output and exit status.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:7945; apps/cli/src/tui/tui_app.rs:1516 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Searched for command history and exit status labels in apps/cli. Found only the /history session picker (which is not a command history) and tool timings in the transcript. No view that lists commands with their exit status was found.
- **Needs:** a session with run commands

## S66.18 Diff viewer.

- **Expected:** The user views a line-level diff of the changes the agent made.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6582; apps/cli/src/tui/tui_app.rs:6641
- **Where to find it:** /diff-review typed in the coding session (a line-level view opens for changed files). (labels found in the code)
- **Needs:** a git repository with changed files

## S66.19 File-change summary.

- **Expected:** The user sees a summary of which files the session created, modified or deleted.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5913; apps/cli/src/platform/runtime/git.rs:434
- **Where to find it:** /diff typed in the coding session (prints a summary of changed files). (labels found in the code)
- **Needs:** a git repository with changed files

## S66.21 Hunk acceptance/rejection.

- **Expected:** The user accepts or rejects individual hunks of an agent change.
- **Code:** done. Evidence present: apps/cli/src/diff_model.rs:154; apps/cli/src/tui/widgets/diff_review.rs:355; apps/cli/src/tui/tui_app.rs:1298
- **Where to find it:** /diff-review, then press y, n or s on each file or hunk shown. (labels found in the code)
- **Needs:** a git repository with agent changes

## S66.22 Checkpoint list.

- **Expected:** The user sees a list of checkpoints (saved states of code and conversation) for the session.
- **Code:** done. Evidence present: apps/cli/src/agent/history.rs:99; apps/cli/src/tui/tui_app.rs:4401; apps/cli/src/repl/registry.rs:1178
- **Where to find it:** /rewind typed with no argument in the coding session opens the checkpoint list. (labels found in the code)
- **Needs:** a session with at least one prompt sent

## S66.23 Restore checkpoint.

- **Expected:** The user restores the session's code and conversation to an earlier checkpoint.
- **Code:** done. Evidence moved: apps/cli/src/agent/history.rs:132; apps/cli/src/agent/checkpoints.rs:184 (quoted code not found in the file now); apps/cli/src/agent/chat.rs:2659 (quoted code not found in the file now); apps/cli/src/tui/widgets/checkpoint_picker.rs:159; apps/cli/src/tui/tui_app.rs:4430
- **Where to find it:** /rewind, pick a checkpoint, then choose Restore code and conversation (or Restore conversation, or Restore code). (labels found in the code)
- **Needs:** a git repository and at least two prompts

## S66.24 Plan mode.

- **Expected:** The user switches the agent into a plan mode where it proposes a plan and makes no edits until approved.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:5674; apps/cli/src/tui/tui_app.rs:3173 (quoted code not found in the file now)
- **Where to find it:** /plan in the coding session, or press Shift+Tab until the mode shows Plan. (labels found in the code)

## S66.25 Edit/agent mode.

- **Expected:** The user chooses a mode in which the agent may edit files and run tools on its own (edit/agent mode) versus asking first.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7321; apps/cli/src/tui/tui_app.rs:5401
- **Where to find it:** Shift+Tab until the mode shows Auto (the edit mode). (labels found in the code)

## S66.26 Permission-mode control.

- **Expected:** The user sets how much the agent must ask before acting (ask every time / auto-approve safe / autonomous), and the running session honours it.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:7321; apps/cli/src/tui/tui_app.rs:3173 (quoted code not found in the file now)
- **Where to find it:** Shift+Tab (Cycle permission mode) in the coding session. (labels found in the code)
- **Needs:** none (Bypass and FullAuto appear only if the session was started with them allowed)

## S66.27 Context-usage indicator.

- **Expected:** The workspace shows how much of the model's context window the session has used.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3522; apps/cli/src/tui/tui_app.rs:3422 (quoted code not found in the file now)
- **Where to find it:** /status (or /context, /ctx) typed in the coding session; the status bar also has a ctx indicator. (labels found in the code)

## S66.28 Usage/cost indicator.

- **Expected:** The coding surface shows how much plan usage or money the user has spent.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1358 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:5707
- **Where to find it:** /cost typed in the coding session (also /usage). (labels found in the code)
- **Needs:** a session with at least one message

## S66.29 Background task list.

- **Expected:** The user sees a list of the session's background tasks (long commands, spawned jobs) and their state.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7551; apps/cli/src/repl/registry.rs:484
- **Where to find it:** /tasks typed in the coding session (also /tasks show <id>, /tasks stop <id>). (labels found in the code)
- **Needs:** a background task

## S66.30 Subagent panel.

- **Expected:** The user sees the subagents the session spawned, what each is doing and its result.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7551; apps/cli/src/repl/registry.rs:484
- **Where to find it:** /agents typed in the coding session, then the Running tab. (labels found in the code)
- **Needs:** a session that starts subagents

## S66.39 Session recap.

- **Expected:** The user gets a recap of what the session did: goal, decisions, files touched, checks run, next steps.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:300; apps/cli/src/claude_parity.rs:1946
- **Where to find it:** /recap typed in the coding session. (labels found in the code)
- **Needs:** a session with some work done

## S66.41 Continue in another client.

- **Expected:** The user moves an ongoing coding session to another client (terminal, editor, desktop, phone) and continues it there.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:916; apps/cli/src/tui/tui_app.rs:4345
- **Where to find it:** /desktop (or /app) to continue in the desktop app; /continue-with-cloud to move it to the cloud; agi resume in the terminal to pick it up again. (labels found in the code)
- **Needs:** the desktop app installed, or a signed-in account for the cloud
