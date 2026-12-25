---
id: "PLAN-cli-022"
type: "test-plan"
title: "CLI · 22. Rich answers and structured result widgets"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "22"
---
# CLI · 22. Rich answers and structured result widgets

3 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S22.28 Approval forms.

- **Expected:** Actions needing consent render an approval form (what will happen, approve/deny).
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/approval_overlay.rs:5; apps/cli/src/tui/tui_app.rs:1616
- **Where to find it:** agi (run in Terminal; the full-screen TUI opens by default unless --no-tui is passed) > type a request that makes the agent run a shell command or change a file > the "Tool Approval" box (labels found in the code)
- **Needs:** a signed-in account and a working model (the code does not say which account type is required); a folder where the agent may write

## S22.29 Interactive questionnaires.

- **Expected:** The assistant can ask structured questions (options/fields) the user answers in an inline form.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/elicitation_overlay.rs:391; apps/cli/src/tui/tui_app.rs:1776
- **Where to find it:** agi (TUI) > a connected MCP server sends a request for input > the "MCP Request: <server name>" box with Accept, Decline and Cancel (labels found in the code)
- **Needs:** an MCP server that requests structured input (the code does not name one); a signed-in account

## S22.30 Decision/comparison tables.

- **Expected:** Decision/comparison answers render as a readable comparison table.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1530 (quoted code not found in the file now); apps/cli/src/tui/markdown_renderer.rs:444
- **Where to find it:** no screen of its own. The table is drawn by the markdown renderer (apps/cli/src/tui/markdown_renderer.rs, render_table) for any assistant answer, so it appears only if the model writes a table; the tui_app.rs:1530 line cited in Code no longer holds the quoted code, and the answer-drawing calls are at apps/cli/src/tui/tui_app.rs:2923 and 2970. No decision-specific path was found.
- **Needs:** a signed-in account and a working model (the table depends on the model writing a markdown table)
