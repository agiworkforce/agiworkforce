---
id: "PLAN-cli-009"
type: "test-plan"
title: "CLI · 9. Compound interface components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "9"
---
# CLI · 9. Compound interface components

20 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S9.01 Searchable resource picker.

- **Expected:** A picker lists selectable resources (files, projects, models, skills) and narrows the list as the user types a query.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4129; apps/cli/src/tui/tui_app.rs:4602; apps/cli/src/tui/widgets/mention_popup.rs:38
- **Where to find it:** Type @ in the message box (the Files list opens) (labels found in the code)
- **Needs:** a folder with files in it

## S9.02 Model picker.

- **Expected:** A control lists the available models and switches the conversation to the one the user picks.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:552; apps/cli/src/tui/widgets/model_picker.rs:786; apps/cli/src/tui/tui_app.rs:2035
- **Where to find it:** Type /model and press Enter (opens the Models box) (labels found in the code)

## S9.04 Connected-account picker.

- **Expected:** When a connector has more than one linked account, the user can pick which account a task or chat uses.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** not found in the code. No account picker found. Searched apps/cli/src for account picker, select account, linked account and account_id; the only hit was an account check in apps/cli/src/app_server/cloud_workspaces.rs.
- **Needs:** a connector with more than one linked account

## S9.06 Project picker.

- **Expected:** The user can pick one of their projects so the chat or task runs in that project.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:1322; apps/cli/src/lib.rs:1866 (quoted code not found in the file now)
- **Where to find it:** Terminal: agi projects list, then agi projects link <project> (labels found in the code)
- **Needs:** a signed-in AGI account with at least one project

## S9.07 Repository picker.

- **Expected:** The user can choose which code repository a coding session works in, from a list or by URL/path.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:421; apps/cli/src/lib.rs:5894
- **Where to find it:** Terminal: agi -C <PATH> (or agi --repo <PATH>) (labels found in the code)
- **Needs:** a code repository folder on this computer

## S9.10 Permission-scope picker.

- **Expected:** When granting access (an API key, tool approvals or site automation), the user chooses how far the permission reaches: which capabilities, or once versus always.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:91; apps/cli/src/tui/widgets/approval_overlay.rs:366 (quoted code not found in the file now)
- **Where to find it:** Tool Approval box, shown when the agent asks to run a tool (labels found in the code)
- **Needs:** a task that asks for a tool approval

## S9.12 Recurrence editor.

- **Expected:** When creating a scheduled task, the user sets how it repeats (once, daily, weekly, monthly or a custom rule) and the schedule runs on that cadence.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1520; apps/cli/src/lib.rs:4404
- **Where to find it:** Terminal: agi schedules create --name <name> --schedule "<cron>" --prompt <text> (labels found in the code)
- **Needs:** a signed-in AGI account

## S9.15 Data table.

- **Expected:** Tabular data is shown in a table with column headers that the user can sort (and scroll) to inspect the rows.
- **Code:** done. Evidence present: apps/cli/src/markdown.rs:475; apps/cli/src/claude_parity.rs:795; apps/cli/src/tui/tui_app.rs:5871
- **Where to find it:** Type /models and press Enter in the message box (labels found in the code)

## S9.17 Media gallery.

- **Expected:** The user can browse their images and videos as a gallery and open one in a larger viewer.
- **Code:** done. Evidence present: apps/cli/src/cloud/library.rs:87; apps/cli/src/lib.rs:7336
- **Where to find it:** Terminal: agi library --kind image (lists your items) (labels found in the code)
- **Needs:** a signed-in AGI account with images in its Library

## S9.19 Timeline.

- **Expected:** The steps of a run are shown in time order, each with its state and (where known) how long it took.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:334; apps/cli/src/tui/tui_app.rs:7945
- **Where to find it:** Chat transcript while the agent runs tools (labels found in the code)

## S9.23 Multi-step setup wizard.

- **Expected:** A guided setup runs as ordered steps that collect the user's choices (name, model, sign-in) and saves them when it finishes.
- **Code:** done. Evidence present: apps/cli/src/onboarding.rs:795; apps/cli/src/onboarding.rs:812; apps/cli/src/onboarding.rs:1006; apps/cli/src/lib.rs:6121
- **Where to find it:** First launch: run agi in a terminal before setup is complete (labels found in the code)
- **Needs:** a first launch, or a machine where setup is not complete

## S9.26 Version-history panel.

- **Expected:** A panel lists a resource's saved versions (when, what) and lets the user open or restore one.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4401; apps/cli/src/tui/widgets/checkpoint_picker.rs:49; apps/cli/src/repl/registry.rs:1178
- **Where to find it:** Type /rewind and press Enter in the message box (opens the Rewind box) (labels found in the code)
- **Needs:** a chat with at least one prompt sent

## S9.27 Diff viewer.

- **Expected:** Changes to a file are shown as a diff (added and removed lines marked) that the user can read before accepting.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6582; apps/cli/src/tui/tui_app.rs:6663; apps/cli/src/tui/widgets/diff_review.rs:652
- **Where to find it:** Type /diff-review and press Enter in the message box (in a repository with changes) (labels found in the code)
- **Needs:** a repository with uncommitted changes

## S9.29 Usage meter.

- **Expected:** A meter shows how much of the plan allowance is used (per window) with the reset time, readable by assistive tech.
- **Code:** done. Evidence present: apps/cli/src/usage_summary.rs:675; apps/cli/src/usage_summary.rs:527; apps/cli/src/tui/tui_app.rs:6498
- **Where to find it:** Type /usage in the message box, or run agi usage in a terminal (labels found in the code)
- **Needs:** a signed-in AGI account (other accounts see an Unavailable line)

## S9.30 Credit-balance card.

- **Expected:** The user sees their purchased credit balance in one place, next to a way to add credits.
- **Code:** done. Evidence moved: apps/cli/src/usage_summary.rs:586; apps/cli/src/usage_summary.rs:319 (quoted code not found in the file now)
- **Where to find it:** Type /usage in the message box, or run agi usage in a terminal (labels found in the code)
- **Needs:** a signed-in AGI account

## S9.31 Permission summary.

- **Expected:** One view states in plain language what the assistant or a connected app is allowed to do (scopes, autonomy, allowed sites or tools).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6127
- **Where to find it:** Type /permissions and press Enter in the message box (labels found in the code)

## S9.32 Approval card.

- **Expected:** When an action needs consent, an inline card names the action and offers approve and deny, and the choice resumes or stops the run.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/approval_overlay.rs:749; apps/cli/src/tui/tui_app.rs:1616
- **Where to find it:** Tool Approval box, shown when a task needs consent (labels found in the code)
- **Needs:** a task that needs approval

## S9.33 Integration connection card.

- **Expected:** Each integration shows a card with its connection state (connected, expired, not connected) and the action to connect or disconnect.
- **Code:** done. Evidence moved: apps/cli/src/cloud/connectors.rs:176; apps/cli/src/cloud/connectors.rs:120 (quoted code not found in the file now); apps/cli/src/lib.rs:7377; apps/cli/src/tui/tui_app.rs:6099
- **Where to find it:** Terminal: agi connectors (lists connectors and their state) (labels found in the code)
- **Needs:** a signed-in AGI account (connectors help: /connectors in chat shows policy text)

## S9.35 Task-progress card.

- **Expected:** A running task shows a card with its current state and progress (steps done, latest action) that updates while it runs.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3013; apps/cli/src/tui/tui_app.rs:3015; apps/cli/src/tui/tui_app.rs:1557 (quoted code not found in the file now)
- **Where to find it:** Chat, the spinner line while a task runs (labels found in the code)

## S9.38 Keyboard-command palette.

- **Expected:** A keyboard shortcut opens a searchable list of commands and destinations; typing filters it and Enter runs the choice.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4036; apps/cli/src/tui/tui_app.rs:4494; apps/cli/src/tui/widgets/command_popup.rs:87
- **Where to find it:** Ctrl+P (default) with the message box empty (labels found in the code)
