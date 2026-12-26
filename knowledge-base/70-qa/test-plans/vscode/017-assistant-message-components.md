---
id: "PLAN-vscode-017"
type: "test-plan"
title: "VS Code · 17. Assistant-message components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "17"
---
# VS Code · 17. Assistant-message components

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S17.01 Assistant/model identity.

- **Expected:** Assistant turns are distinguishable from the user's visually and to assistive tech, ideally naming the assistant/model (R-n).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4886; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6833
- **Where to find it:** AGI Code sidebar (activity bar icon "AGI Code") > type a question and press Send > look at the answer (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.02 Streaming answer body.

- **Expected:** The answer body renders incrementally as tokens arrive, with markdown formatting.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7852; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now)
- **Where to find it:** AGI Code sidebar > type a question and press Send > watch the answer area while it is still arriving (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.03 Working indicator.

- **Expected:** While the assistant works and before/while text arrives, a visible (and announced) working indicator is shown.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5031; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4661
- **Where to find it:** AGI Code sidebar > type a question and press Send > watch the space under your message before the text arrives (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.04 Reasoning-summary or activity-summary disclosure.

- **Expected:** An answer offers a collapsible summary of the model's reasoning and/or the work it did (steps, tools), expandable on demand.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8989; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6109 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7943
- **Where to find it:** AGI Code sidebar > send a message that makes AGI use a tool (for example 'Read the README in this workspace') > click the line above the answer that says what was done, such as 'Read 1 file' (labels found in the code)
- **Needs:** an account or local runtime that can answer, and a workspace folder

## S17.05 Tool-activity section.

- **Expected:** Tool calls made for the answer appear in a tool-activity section with each tool's name, status and result.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7946; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7961
- **Where to find it:** AGI Code sidebar > send a message that makes AGI use a tool > open the line above the answer > expand one tool step (labels found in the code)
- **Needs:** an account or local runtime that can answer, and a workspace folder

## S17.15 Copy plain text.

- **Expected:** One action copies the whole answer's text to the clipboard.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:656; apps/extension-vscode/package.json:891; apps/extension-vscode/src/core/chatSetup.ts:48
- **Where to find it:** AGI Code sidebar > send a message > hover the answer > click the copy icon (tooltip 'Copy') (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.19 Regenerate answer.

- **Expected:** A completed answer can be regenerated in place, producing a new attempt for the same prompt.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4819; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1811
- **Where to find it:** AGI Code sidebar > send a message > wait for the answer to finish > hover the latest answer > click the refresh icon (tooltip 'Regenerate') (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.20 Retry failed answer.

- **Expected:** A failed answer shows a Retry control that re-runs the turn and replaces the failure with the new outcome.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3343 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4666
- **Where to find it:** AGI Code sidebar > cause a failed answer (for example, turn off the internet and press Send) > click 'Retry' in the error block (labels found in the code)
- **Needs:** a way to make the next answer fail (for example, turn off the internet)

## S17.27 Branch from answer.

- **Expected:** From any answer, the user can branch a new conversation that keeps history up to that point and leaves the original unchanged.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4053 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5540
- **Where to find it:** AGI Code sidebar > send a message > hover an answer > click the fork icon 'Branch from here' (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.29 Positive feedback.

- **Expected:** A thumbs-up on an answer records positive feedback tied to that message.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:680; apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:282; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4713; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2130; apps/extension-vscode/src/features/feedback/submitFeedback.ts:97
- **Where to find it:** AGI Code sidebar > send a message > hover the answer > click the thumbs-up icon 'Good response' (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.30 Negative feedback.

- **Expected:** A thumbs-down on an answer records negative feedback tied to that message.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:680; apps/extension-vscode/src/features/feedback/answerRating.ts:103; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4713; apps/extension-vscode/src/features/feedback/answerRating.ts:75; apps/extension-vscode/src/features/feedback/submitFeedback.ts:97
- **Where to find it:** AGI Code sidebar > send a message > hover the answer > click the thumbs-down icon 'Bad response' (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.36 Actual-model and usage details.

- **Expected:** For each answer the user can see which model actually answered and its usage (tokens/cost/time).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4941; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6833
- **Where to find it:** AGI Code sidebar > send a message > look at the small line under the answer (the model name), then hover it (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.37 Partial-result state.

- **Expected:** When an answer fails after producing some output, the partial output is kept and visibly marked incomplete, with the reason.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/errorPresentation.ts:318 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7980
- **Where to find it:** AGI Code sidebar > send a message > the answer stops partway (for example, the connection drops while it streams) > read the error block below the partial answer (labels found in the code)
- **Needs:** a way to cut the connection while an answer streams (for example, turn off the internet)

## S17.38 Refusal state.

- **Expected:** When the model/safety layer refuses, the answer shows a distinct refusal state (not a generic error or a normal answer), with a next step.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/errorPresentation.ts:324 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7980
- **Where to find it:** AGI Code sidebar > send a message that the safety system refuses > read the error block (labels found in the code)
- **Needs:** a request the safety system refuses

## S17.39 Interrupted state.

- **Expected:** An answer the user stopped (or that was interrupted) is marked as stopped, keeps what arrived, and offers to try again.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/errorPresentation.ts:330 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7980
- **Where to find it:** AGI Code sidebar > send a message > click the 'Stop response' button while the answer streams > read the note on the answer (labels found in the code)
- **Needs:** an account or local runtime that can answer

## S17.40 Empty-output error state.

- **Expected:** A turn that returns nothing shows an explicit 'no response' error with retry, not an empty bubble.
- **Code:** done. Evidence moved: apps/cli/src/errors.rs:140; apps/extension-vscode/src/features/sidebar-webview/errorPresentation.ts:316 (quoted code not found in the file now)
- **Where to find it:** AGI Code sidebar > send a message that gets no reply from the model > read the error block (labels found in the code)
- **Needs:** a turn that returns no output (hard to trigger on demand)
