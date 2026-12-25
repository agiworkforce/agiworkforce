---
id: "PLAN-cli-041"
type: "test-plan"
title: "CLI · 41. Temporary and private experiences"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "41"
---
# CLI · 41. Temporary and private experiences

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S41.14 Local-only conversation.

- **Expected:** The user can keep conversations only on their device, never uploaded to the account.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6002; apps/cli/src/sessions.rs:555; apps/cli/src/sessions.rs:237
- **Where to find it:** agi, then type /privacy-mode local, then /privacy-settings (labels found in the code)

## S41.15 Local-only file collection.

- **Expected:** The user can keep a collection of files on the device that chats can use without uploading them.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:332; apps/cli/src/claude_parity.rs:457; apps/cli/src/claude_parity.rs:347
- **Where to find it:** agi, then type /files, or /files <path> to attach a file, or /add-dir <directory> for a folder (labels found in the code)
- **Needs:** a text file on this Mac

## S41.16 Local-only Memory.

- **Expected:** The user can keep memory only on the device, never stored in the account.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:6518; apps/cli/src/memory_pipeline.rs:11; apps/cli/src/memory_pipeline.rs:475 (quoted code not found in the file now)
- **Where to find it:** agi, then type /memories (TUI screen titled Memory Settings) (labels found in the code)

## S41.18 Separate history, training, and retention controls.

- **Expected:** History, model training and data retention each have their own clearly separate control or statement.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:464
- **Where to find it:** agi, then type /privacy-settings (statement lines, not toggles) (labels found in the code)

## S41.19 Privacy-setting education.

- **Expected:** The product explains, in context, what each privacy setting does.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:224; apps/cli/src/claude_parity.rs:456; apps/cli/src/claude_parity.rs:449
- **Where to find it:** agi, then type /privacy-settings (or /privacy-mode with no words) (labels found in the code)

## S41.20 Per-feature processing-location disclosure.

- **Expected:** For each feature the product says where the data is processed (on device, AGI cloud, a named provider).
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:459; apps/cli/src/claude_parity.rs:224; apps/cli/src/claude_parity.rs:453
- **Where to find it:** agi, then type /privacy-settings; the TUI start screen also shows the mode word (labels found in the code)
