---
id: "PLAN-mobile-021"
type: "test-plan"
title: "Mobile · 21. Code blocks and executable code presentation"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "21"
---
# Mobile · 21. Code blocks and executable code presentation

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S21.01 Language label.

- **Expected:** Each code block shows its language name in a header.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:660 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:494 (quoted code not found in the file now)
- **Where to find it:** Chat > send a message that asks for code > read the bar above the finished code block (labels found in the code)

## S21.02 Syntax highlighting.

- **Expected:** Code is syntax-highlighted according to its language.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:660 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:496 (quoted code not found in the file now)
- **Where to find it:** Chat > send a message that asks for code > look at the colours in the finished code block (path not confirmed in the code; trust the screen)

## S21.03 Copy code.

- **Expected:** Each code block has a copy control that copies exactly its code.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:531 (quoted code not found in the file now); apps/mobile/src/features/chat/components/CodeBlockCopyButton.tsx:39
- **Where to find it:** Chat > send a message that asks for code > tap the copy button in the top-right of the code block (its accessible name is Copy code) (labels found in the code)

## S21.04 Download source file.

- **Expected:** A code block can be downloaded as a source file with a sensible extension.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:790 (quoted code not found in the file now); apps/mobile/src/features/chat/utils/artifactExport.ts:67 (quoted code not found in the file now)
- **Where to find it:** Chat > send a message that asks for code > tap the download icon in the code block header (its accessible name is Download plus the file name, for example Download code.py) (labels found in the code)

## S21.09 Highlighted changed lines.

- **Expected:** Changed lines in a code suggestion are visually highlighted (added/removed).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:748 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ArtifactChangesView.tsx:73
- **Where to find it:** Chat > ask for a change as a diff > look at the added and removed lines in the diff code block (path not confirmed in the code; trust the screen)

## S21.10 Diff formatting.

- **Expected:** Diffs render with diff formatting (+/- lines coloured, hunks readable).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:731 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:760 (quoted code not found in the file now)
- **Where to find it:** Chat > ask for a diff > read the diff block; Settings > AGI Code > Show + and - signs in diffs (labels found in the code)
- **Needs:** none (the AGI Code row may depend on the account mode; not traced)

## S21.12 Run-code action.

- **Expected:** The user can have code run (sandbox or local) from the chat and see it execute.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:577; apps/mobile/src/features/chat/utils/toolCallAccumulator.ts:125
- **Where to find it:** Add to chat (the button labelled Add to chat next to the message box) > Add to Chat sheet > turn on Run code, then send a request that runs code (labels found in the code)
- **Needs:** a Cloud account with cloud code execution granted, and a model with code execution

## S21.15 Output panel.

- **Expected:** Execution stdout is shown in a dedicated output panel under the code.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:550; apps/mobile/src/features/chat/utils/toolCallAccumulator.ts:119 (quoted code not found in the file now)
- **Where to find it:** Chat > Run code reply > tap the Run code row > read the Output heading (labels found in the code)
- **Needs:** a Cloud account with cloud code execution granted, and a model with code execution

## S21.16 Standard-error panel.

- **Expected:** Standard error is shown separately (and visibly distinguished) from stdout.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:639; apps/mobile/src/features/chat/utils/toolCallAccumulator.ts:143
- **Where to find it:** Chat > Run code reply > tap the Run code row > look for the red Stderr heading (labels found in the code)
- **Needs:** a Cloud account with cloud code execution granted, and a model with code execution

## S21.17 Execution-duration display.

- **Expected:** Each execution shows how long it took.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:166; apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:192
- **Where to find it:** Chat > Run code reply > the right-hand label on the Run code row (for example 450ms or 1.2s) (labels found in the code)
- **Needs:** a Cloud account with cloud code execution granted, and a model with code execution

## S21.18 Exit-status display.

- **Expected:** Each execution shows its outcome/exit status (success, failure with code).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:658; apps/mobile/src/features/chat/utils/toolCallAccumulator.ts:145
- **Where to find it:** Chat > Run code reply > read the status word on the Run code row, then tap the row and read Exit code (labels found in the code)
- **Needs:** a Cloud account with cloud code execution granted, and a model with code execution

## S21.19 Generated-file output.

- **Expected:** Files produced by execution are listed and can be opened or downloaded.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1276; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:792 (quoted code not found in the file now)
- **Where to find it:** Chat > reply with a generated file card > tap the file card to open it > tap the download icon at the top (accessible name Download artifact) (labels found in the code)
- **Needs:** a Cloud account; a reply that produces a file

## S21.21 Retry execution.

- **Expected:** A failed or finished execution can be re-run in place.
- **Code:** partial. Evidence moved: apps/mobile/src/features/chat/components/CodeRunAgain.tsx:35; apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:279 (quoted code not found in the file now)
- **Known to be unfinished:** Switch-on: AGI_E2B_EXECUTION=1 and E2B_API_KEY in production (same as web).
- **Where to find it:** Chat > Run code reply (after the run has finished) > tap Run again under the code (labels found in the code)
- **Needs:** a Cloud account with cloud code execution granted, and a model with code execution
