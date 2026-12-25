---
id: "PLAN-cli-021"
type: "test-plan"
title: "CLI · 21. Code blocks and executable code presentation"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "21"
---
# CLI · 21. Code blocks and executable code presentation

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S21.01 Language label.

- **Expected:** Each code block shows its language name in a header.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1530 (quoted code not found in the file now); apps/cli/src/tui/markdown_renderer.rs:191
- **Where to find it:** agi (start the app), then type a request that gets a code block back, e.g. "Show a Rust hello world in a code block" (labels found in the code)
- **Needs:** a signed-in account

## S21.02 Syntax highlighting.

- **Expected:** Code is syntax-highlighted according to its language.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1530 (quoted code not found in the file now); apps/cli/src/tui/markdown_renderer.rs:592
- **Where to find it:** agi (start the app), then type a request that gets a code block back, e.g. "Show a Python function in a code block" (labels found in the code)
- **Needs:** a signed-in account

## S21.03 Copy code.

- **Expected:** Each code block has a copy control that copies exactly its code.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5915; apps/cli/src/tui/tui_app.rs:5929
- **Where to find it:** agi (start the app), then type /copy code at the prompt (labels found in the code)
- **Needs:** a signed-in account

## S21.09 Highlighted changed lines.

- **Expected:** Changed lines in a code suggestion are visually highlighted (added/removed).
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:6582; apps/cli/src/tui/widgets/diff_review.rs:246 (quoted code not found in the file now)
- **Where to find it:** agi (start the app), then type /diff-review at the prompt (labels found in the code)
- **Needs:** a git repository with changed files

## S21.10 Diff formatting.

- **Expected:** Diffs render with diff formatting (+/- lines coloured, hunks readable).
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:6582; apps/cli/src/tui/widgets/diff_review.rs:246 (quoted code not found in the file now)
- **Where to find it:** agi (start the app), then type /diff-review at the prompt (labels found in the code)
- **Needs:** a git repository with changed files

## S21.12 Run-code action.

- **Expected:** The user can have code run (sandbox or local) from the chat and see it execute.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:334; apps/cli/src/tui/tui_app.rs:1616
- **Where to find it:** agi (start the app), then ask the agent in the prompt to run a command, e.g. "Run `echo hello` in the shell" (labels found in the code)
- **Needs:** a folder you can run commands in

## S21.15 Output panel.

- **Expected:** Execution stdout is shown in a dedicated output panel under the code.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4048; apps/cli/src/tui/tui_app.rs:400
- **Where to find it:** agi (start the app), then ask the agent to run a command that prints several lines (labels found in the code)
- **Needs:** a folder you can run commands in

## S21.16 Standard-error panel.

- **Expected:** Standard error is shown separately (and visibly distinguished) from stdout.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:424; apps/cli/src/tui/tui_app.rs:8024
- **Where to find it:** agi (start the app), then ask the agent to run a command that fails, e.g. "Run `ls /no-such-folder` in the shell" (labels found in the code)
- **Needs:** a folder you can run commands in

## S21.18 Exit-status display.

- **Expected:** Each execution shows its outcome/exit status (success, failure with code).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:380; apps/cli/src/tui/tui_app.rs:8024
- **Where to find it:** agi (start the app), then ask the agent to run a command that fails, e.g. "Run `false` in the shell" (labels found in the code)
- **Needs:** a folder you can run commands in

## S21.19 Generated-file output.

- **Expected:** Files produced by execution are listed and can be opened or downloaded.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:334; apps/cli/src/tui/tui_app.rs:344
- **Where to find it:** not found in the code. Searched apps/cli for open, download and output-file controls. The app lists "Files changed this turn" (apps/cli/src/tui/tui_app.rs) and shows edits, but found no control to open or download files a command produced.
- **Needs:** a folder you can run commands in

## S21.22 Stop execution.

- **Expected:** A running execution can be stopped by the user.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1249 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:8721
- **Where to find it:** agi (start the app), then ask for a long-running command, e.g. "Run `sleep 60` in the shell" (labels found in the code)
- **Needs:** a folder you can run commands in

## S21.27 Apply to repository.

- **Expected:** Suggested code can be applied to files in the user's repository after review.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6582; apps/cli/src/tui/tui_app.rs:1616
- **Where to find it:** agi (start the app), then ask the agent to change a file, e.g. "Add a comment line to README.md" (labels found in the code)
- **Needs:** a git repository

## S21.29 Execution-permission explanation.

- **Expected:** Before or when code runs, the user is told what permission it needs/what it can touch and why.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/approval_overlay.rs:5; apps/cli/src/tui/tui_app.rs:1616
- **Where to find it:** agi (start the app), then ask the agent to run a command, e.g. "Run `ls` in the shell" (labels found in the code)
- **Needs:** a folder with files; default permission mode (not Bypass)
