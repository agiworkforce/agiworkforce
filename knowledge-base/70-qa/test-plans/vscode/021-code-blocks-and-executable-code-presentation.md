---
id: "PLAN-vscode-021"
type: "test-plan"
title: "VS Code · 21. Code blocks and executable code presentation"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "21"
---
# VS Code · 21. Code blocks and executable code presentation

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S21.03 Copy code.

- **Expected:** Each code block has a copy control that copies exactly its code.
- **Code:** done. Evidence present: apps/extension-vscode/src/webview/render.ts:49; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5503
- **Where to find it:** Chat > a reply that contains a code block > hover the code block > Copy (labels found in the code)
- **Needs:** a reply that contains a code block

## S21.09 Highlighted changed lines.

- **Expected:** Changed lines in a code suggestion are visually highlighted (added/removed).
- **Code:** done. Evidence present: apps/extension-vscode/src/webview/render.ts:51; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2281
- **Where to find it:** Chat > a reply with a code block > Apply > Accept in the editor (labels found in the code)
- **Needs:** a file open in the editor, and a reply with a suggested code change

## S21.10 Diff formatting.

- **Expected:** Diffs render with diff formatting (+/- lines coloured, hunks readable).
- **Code:** done. Evidence present: apps/extension-vscode/src/webview/render.ts:28
- **Where to find it:** Chat > a reply with a code block marked diff or patch (labels found in the code)
- **Needs:** a reply that returns a diff or patch code block

## S21.12 Run-code action.

- **Expected:** The user can have code run (sandbox or local) from the chat and see it execute.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8952; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6765
- **Where to find it:** not found in the code. I found no Run control on code blocks. Code blocks offer only Copy, Explain and Apply. Commands run only when the agent calls a shell tool, shown as activity rows (see S21.15). I searched for run-btn, Run, runCode, executeCode and sandbox in apps/extension-vscode/src.

## S21.15 Output panel.

- **Expected:** Execution stdout is shown in a dedicated output panel under the code.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8954; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8947
- **Where to find it:** Chat > the row "Run" of a command the agent ran > click the row (labels found in the code)
- **Needs:** a workspace the agent can run commands in, and approval to run the command

## S21.17 Execution-duration display.

- **Expected:** Each execution shows how long it took.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7968; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8984
- **Where to find it:** Chat > the row "Run" of a command the agent ran > after it finishes, the time stands at the end of the row (labels found in the code)
- **Needs:** a workspace the agent can run commands in, and approval to run the command

## S21.18 Exit-status display.

- **Expected:** Each execution shows its outcome/exit status (success, failure with code).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8962; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8953
- **Where to find it:** Chat > the row "Run" of a command the agent ran > click the row > the line about the exit status (labels found in the code)
- **Needs:** a workspace the agent can run commands in, and approval to run the command

## S21.19 Generated-file output.

- **Expected:** Files produced by execution are listed and can be opened or downloaded.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5769 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8916
- **Where to find it:** not found in the code. I found no list of files produced by a command run. Write tool rows only show an Open diff button for the file they changed, and apps/extension-vscode/src/features/sidebar-webview/turnChanges.ts handles changed files for a turn, but I did not find a chat control that lists them as generated output. I searched for Generated, downloads and new files in the webview and sidebar folders.

## S21.21 Retry execution.

- **Expected:** A failed or finished execution can be re-run in place.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4515
- **Where to find it:** not found in the code. The only Retry is on an error block for a failed reply. It re-sends the last message and is not attached to a single command row, so no in-place re-run of one execution was found.

## S21.22 Stop execution.

- **Expected:** A running execution can be stopped by the user.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3365; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7037
- **Where to find it:** Composer > Stop response (the square button beside Send while a reply is running) (labels found in the code)
- **Needs:** a workspace the agent can run commands in, and approval to run the command

## S21.23 Reset runtime.

- **Expected:** The user can reset the execution runtime/state.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Command Palette (Cmd+Shift+P) > AGI Code: Restart Local Runtime (labels found in the code)

## S21.24 Explain code.

- **Expected:** A code block offers an Explain action that asks for an explanation of that code.
- **Code:** done. Evidence present: apps/extension-vscode/src/webview/render.ts:50; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5477
- **Where to find it:** Chat > a reply with a code block > hover the code block > Explain (labels found in the code)
- **Needs:** a reply that contains a code block, and a signed-in account that can send chat messages

## S21.26 Open in coding workspace.

- **Expected:** A code block can be sent to/opened in the coding workspace (IDE, AGI Code).
- **Code:** done. Evidence present: apps/extension-vscode/src/webview/render.ts:51; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2250
- **Where to find it:** not found in the code. I found no Open in coding workspace control on code blocks. The code blocks offer only Copy, Explain and Apply, and Apply opens a diff in the editor. I searched for coding workspace and Open in in the webview and chat folders.

## S21.27 Apply to repository.

- **Expected:** Suggested code can be applied to files in the user's repository after review.
- **Code:** done. Evidence present: apps/extension-vscode/src/webview/render.ts:51; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2281
- **Where to find it:** Chat > a reply with a code block > Apply > Accept in the editor (labels found in the code)
- **Needs:** a file open in the editor, and a reply with a suggested code change

## S21.29 Execution-permission explanation.

- **Expected:** Before or when code runs, the user is told what permission it needs/what it can touch and why.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7052; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7057
- **Where to find it:** Chat > the question above the message box when the agent wants to run a command (labels found in the code)
- **Needs:** a workspace where approval is asked for, and a prompt that makes the agent run a command

## S21.30 Unsupported-runtime state.

- **Expected:** If the requested runtime/execution is unavailable, the UI states that clearly instead of failing silently.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Chat > session line (shows the label Runtime unavailable) when the AGI CLI is not connected to the workspace (labels found in the code)
- **Needs:** a workspace where the AGI CLI is not connected
