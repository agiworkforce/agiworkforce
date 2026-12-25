---
id: "PLAN-cli-007"
type: "test-plan"
title: "CLI · 7. Layout systems"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "7"
---
# CLI · 7. Layout systems

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S7.01 Centered new-chat layout.

- **Expected:** An empty new chat shows its start view (greeting, prompt entry or suggestions) centred in the available area rather than an empty transcript.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3038
- **Where to find it:** Type agi in a terminal and press Enter (the app opens its chat when run with no arguments) (labels found in the code)

## S7.07 Conversation plus code workspace.

- **Expected:** A coding session shows the conversation alongside the code workspace (changes, diffs, terminal or editor) in one view.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:348; apps/cli/src/tui/tui_app.rs:5820; apps/cli/src/tui/tui_app.rs:8577
- **Where to find it:** Type agi in a terminal in a git folder with uncommitted changes, then type /diff panel and press Enter (labels found in the code)
- **Needs:** a git project with uncommitted changes, phone width does not apply; window at least 90 columns wide

## S7.15 Full-screen editor.

- **Expected:** An editor (prompt, document or source) can take over the whole screen for focused editing and return to the chat.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7193; apps/cli/src/tui/composer_edits.rs:140
- **Where to find it:** Type agi in a terminal, type text in the composer, then press Ctrl+E (Ctrl+G also works) (labels found in the code)
- **Needs:** none; a terminal editor such as vi is used if VISUAL or EDITOR is not set

## S7.20 Persistent bottom composer.

- **Expected:** The composer stays anchored at the bottom of the chat while the transcript scrolls above it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2008; apps/cli/src/tui/tui_app.rs:2016
- **Where to find it:** Type agi in a terminal, send several messages, then press PageUp in the chat (labels found in the code)

## S7.21 Composer expansion for long prompts.

- **Expected:** The composer grows (or opens a larger editor) as a long prompt is typed, instead of staying one line.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:1994; apps/cli/src/tui/tui_app.rs:2008
- **Where to find it:** Type agi in a terminal, then type a long prompt in the composer (labels found in the code)

## S7.22 Scrollable transcript independent from side panels.

- **Expected:** The transcript scrolls in its own region, so scrolling it does not move side panels, header or composer (and vice versa).
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1621 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:2007
- **Where to find it:** Type agi in a terminal, send several messages, then press PageUp (Up arrow also scrolls when the composer is empty) (labels found in the code)
- **Needs:** a git project with uncommitted changes and a window at least 90 columns wide for the side-pane check; otherwise none
