---
id: "PLAN-cli-018"
type: "test-plan"
title: "CLI · 18. Conversation-level controls"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "18"
---
# CLI · 18. Conversation-level controls

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S18.01 Automatic title.

- **Expected:** A new conversation gets a meaningful title automatically without the user naming it.
- **Code:** done. Evidence moved: apps/cli/src/sessions.rs:486; apps/cli/src/tui/tui_app.rs:3550 (quoted code not found in the file now)
- **Where to find it:** agi, then type /sessions (or /history). Each row shows the date, the message count and a title taken from the first message. (labels found in the code)

## S18.02 Manual rename.

- **Expected:** The user can rename a conversation and the new title persists.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6027; apps/cli/src/tui/tui_app.rs:6026
- **Where to find it:** agi, then type /sessions, select a row and press r (the hint reads r rename), or type /rename <id> <new title>. (labels found in the code)

## S18.04 Archive and restore.

- **Expected:** A conversation can be archived (hidden, kept) and later restored.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1960; apps/cli/src/lib.rs:5777
- **Where to find it:** Terminal, outside the chat: agi session archive <session_id>, then agi session unarchive <session_id>. List with agi session list, and agi session list --archived. (labels found in the code)
- **Needs:** a test conversation with a session id

## S18.05 Delete.

- **Expected:** A conversation can be deleted, with confirmation, and it disappears everywhere.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1963; apps/cli/src/lib.rs:5792
- **Where to find it:** Terminal, outside the chat: agi session delete <session_id> (add --force or --yes to skip the prompt). (labels found in the code)
- **Needs:** a disposable test conversation

## S18.06 Duplicate.

- **Expected:** A conversation can be duplicated into a new, independent conversation.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6014; apps/cli/src/tui/tui_app.rs:6015
- **Where to find it:** agi, then type /fork (alias /branch) in a conversation with a few messages. (labels found in the code)

## S18.09 Change conversation mode.

- **Expected:** Where the agent works on the user's own files (CLI and VS Code), the user can switch its mode (such as plan or ask first) within a conversation and later turns follow it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7329; apps/cli/src/tui/tui_app.rs:5398
- **Where to find it:** agi, then press Shift+Tab in the chat; the Mode: label is shown above the input. Plan mode is also /plan. (labels found in the code)

## S18.10 Change privacy mode through an explicit flow.

- **Expected:** The user switches a conversation's privacy mode (e.g. temporary/incognito, local-only) through an explicit flow that explains the consequence.
- **Code:** done. Evidence moved: apps/cli/src/claude_parity.rs:226; apps/cli/src/tui/tui_app.rs:4142 (quoted code not found in the file now)
- **Where to find it:** agi, then type /privacy-settings to read the mode, and /privacy-mode local, byok or managed to switch (also /trust-boundary). (labels found in the code)
- **Needs:** a Local conversation; a signed-in account for Managed

## S18.15 Jump to latest.

- **Expected:** After scrolling up, one control returns the view to the latest message.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4162
- **Where to find it:** agi, then in the chat press Ctrl-End (also listed as Jump to the latest output in the keyboard help). (labels found in the code)
- **Needs:** a conversation long enough to scroll

## S18.18 Conversation export.

- **Expected:** The whole conversation can be exported to a file (e.g. Markdown, PDF, JSON).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6037; apps/cli/src/tui/tui_app.rs:6033
- **Where to find it:** agi, then type /export, followed by a file name, for example /export conversation.md, /export json conversation.json or /export answer answer.md. (labels found in the code)

## S18.21 Conversation details inspector.

- **Expected:** A conversation details view shows its metadata (created/updated, model, message count, id, project).
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3406 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:5791
- **Where to find it:** agi, then type /status. (labels found in the code)

## S18.22 Context and source inspector.

- **Expected:** The user can inspect what context and sources the conversation is using (files, instructions, memory, token budget).
- **Code:** done. Evidence present: apps/cli/src/agent/history.rs:22
- **Where to find it:** agi, then type /context (or /ctx). (labels found in the code)

## S18.23 Usage summary.

- **Expected:** The conversation shows a usage summary (tokens/cost) for the conversation as a whole.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6498; apps/cli/src/tui/tui_app.rs:6505
- **Where to find it:** agi, then type /usage. (labels found in the code)

## S18.24 Conversation-level instructions.

- **Expected:** The user can set instructions that apply only to this conversation.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:237
- **Where to find it:** not found in the code. No conversation-only instructions control was found. The cited apps/cli/src/lib.rs:237 is the --system-prompt startup flag for a whole run. Searched instruction in tui_app.rs, claude_parity.rs, repl/slash_commands.rs and repl/registry.rs; /output-style <name> --session is a style, not instructions.

## S18.25 Conversation-level enabled tools.

- **Expected:** Tool enablement (web search, code, etc.) can be set for this conversation and persists across its turns.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:390
- **Where to find it:** not found in the code. Only the startup flag --allowedTools (apps/cli/src/lib.rs:390) and /tools (list, a tool name, log, retry in apps/cli/src/claude_parity.rs) were found. No per-conversation enable or disable control was found.

## S18.27 Active tasks associated with the conversation.

- **Expected:** The conversation shows the active tasks/runs started from it and their status.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7551; apps/cli/src/repl/registry.rs:484
- **Where to find it:** agi, then type /thread with a short task, then /tasks (alias /task). (labels found in the code)

## S18.28 Continuation on another device.

- **Expected:** A conversation started on one device can be continued on another.
- **Code:** done. Evidence moved: apps/cli/src/cloud/mod.rs:241; apps/cli/src/claude_parity.rs:141 (quoted code not found in the file now)
- **Where to find it:** agi, then type /continue-elsewhere (add open to open it in the browser). (labels found in the code)
- **Needs:** a signed-in account, a Managed privacy conversation, and a second device or browser
