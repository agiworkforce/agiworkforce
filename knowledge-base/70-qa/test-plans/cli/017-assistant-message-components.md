---
id: "PLAN-cli-017"
type: "test-plan"
title: "CLI · 17. Assistant-message components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "17"
---
# CLI · 17. Assistant-message components

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S17.01 Assistant/model identity.

- **Expected:** Assistant turns are distinguishable from the user's visually and to assistive tech, ideally naming the assistant/model (R-n).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2888; apps/cli/src/tui/tui_app.rs:2161
- **Where to find it:** agi (start the CLI), then type a message and press Enter; the answer starts after the "✦" marker (labels found in the code)

## S17.02 Streaming answer body.

- **Expected:** The answer body renders incrementally as tokens arrive, with markdown formatting.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:8163; apps/cli/src/tui/tui_app.rs:5144 (quoted code not found in the file now)
- **Where to find it:** agi, then type a message and press Enter; the answer text fills in below the "Thinking" line (labels found in the code)
- **Needs:** a working model account

## S17.03 Working indicator.

- **Expected:** While the assistant works and before/while text arrives, a visible (and announced) working indicator is shown.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3013; apps/cli/src/tui/tui_app.rs:7896
- **Where to find it:** agi, then type a message and press Enter; the spinner line reads "Thinking… <seconds>" (labels found in the code)

## S17.04 Reasoning-summary or activity-summary disclosure.

- **Expected:** An answer offers a collapsible summary of the model's reasoning and/or the work it did (steps, tools), expandable on demand.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1551 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:7945
- **Where to find it:** not found in the code. No reasoning-summary or collapsible reasoning disclosure found: searched apps/cli/src/tui for reasoning, thinking, collapse and expand. The closest control is Ctrl-O, which toggles full tool output (see S17.05).

## S17.05 Tool-activity section.

- **Expected:** Tool calls made for the answer appear in a tool-activity section with each tool's name, status and result.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:334; apps/cli/src/tui/tui_app.rs:7945
- **Where to find it:** agi, then type a request that needs a tool, such as reading a file; tool rows appear under the answer (labels found in the code)

## S17.08 Generated-file cards.

- **Expected:** Files the assistant produced appear as cards on the answer with name/type and open/download.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:8659
- **Where to find it:** not found in the code. No generated-file cards on an answer found. Searched apps/cli/src/tui for generated, download and file cards: only a one-line chip above the input for /image images (tui_app.rs:3304) and a "Files changed this turn" system line (tui_app.rs:8659).

## S17.10 Image results.

- **Expected:** Images the assistant generated or returned render inline in the answer (viewable/downloadable).
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:5612; apps/cli/src/tui/tui_app.rs:4676 (quoted code not found in the file now)
- **Where to find it:** agi, then type /image with a description and press Enter; then type /image open (labels found in the code)
- **Needs:** a signed-in account in Managed Cloud mode (/image is offered only there)

## S17.15 Copy plain text.

- **Expected:** One action copies the whole answer's text to the clipboard.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5915; apps/cli/src/tui/tui_app.rs:5935
- **Where to find it:** agi, then type /copy and press Enter (labels found in the code)
- **Needs:** a clipboard the terminal can reach

## S17.21 Continue truncated answer.

- **Expected:** An answer cut off by the output limit offers Continue, which resumes the same answer.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:185
- **Where to find it:** agi, then type /continue and press Enter after an answer that was cut off (labels found in the code)
- **Needs:** a model that can produce a long answer

## S17.27 Branch from answer.

- **Expected:** From any answer, the user can branch a new conversation that keeps history up to that point and leaves the original unchanged.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:1950; apps/cli/src/lib.rs:2754 (quoted code not found in the file now)
- **Where to find it:** agi, then type /branch (or /fork) and press Enter (labels found in the code)
- **Needs:** a session that was not started with --no-session-persistence

## S17.35 Export answer.

- **Expected:** A single answer can be exported to a file (e.g. PDF, Markdown, text).
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:586; apps/cli/src/repl/registry.rs:615
- **Where to find it:** agi, then type /export answer <file name> and press Enter (labels found in the code)

## S17.36 Actual-model and usage details.

- **Expected:** For each answer the user can see which model actually answered and its usage (tokens/cost/time).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2133; apps/cli/src/tui/tui_app.rs:8650
- **Where to find it:** agi, then send a message; read the grey line under the answer (labels found in the code)

## S17.37 Partial-result state.

- **Expected:** When an answer fails after producing some output, the partial output is kept and visibly marked incomplete, with the reason.
- **Code:** done. Evidence present: apps/cli/src/agent/chat.rs:2319; apps/cli/src/errors.rs:94
- **Where to find it:** not found in the code. Code keeps partial output on a cut or failed answer (chat.rs deliver_incomplete and the error path in tui_app.rs), but I did not confirm the incomplete marker is visible in the TUI: the cut-answer notice goes through output::print_warn.

## S17.38 Refusal state.

- **Expected:** When the model/safety layer refuses, the answer shows a distinct refusal state (not a generic error or a normal answer), with a next step.
- **Code:** done. Evidence present: apps/cli/src/agent/chat.rs:352; apps/cli/src/errors.rs:93; apps/cli/src/tui/tui_app.rs:1263
- **Where to find it:** agi, then type a message and press Enter; if the provider's safety layer refuses, a red ✗ row appears (labels found in the code)
- **Needs:** none (a refusal cannot be produced on demand)

## S17.39 Interrupted state.

- **Expected:** An answer the user stopped (or that was interrupted) is marked as stopped, keeps what arrived, and offers to try again.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:8731; apps/cli/src/tui/tui_app.rs:8721
- **Where to find it:** agi, then type a long request and press Enter; press Esc or Ctrl-C while the answer streams (labels found in the code)

## S17.40 Empty-output error state.

- **Expected:** A turn that returns nothing shows an explicit 'no response' error with retry, not an empty bubble.
- **Code:** done. Evidence present: apps/cli/src/agent/chat.rs:364; apps/cli/src/errors.rs:92; apps/cli/src/tui/tui_app.rs:1263
- **Where to find it:** agi, then type a message and press Enter; if the model returns nothing, a red ✗ row appears (labels found in the code)
- **Needs:** none (an empty reply cannot be produced on demand)
