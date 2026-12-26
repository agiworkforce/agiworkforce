---
id: "PLAN-vscode-066"
type: "test-plan"
title: "VS Code · 66. Coding-workspace frontend"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "66"
---
# VS Code · 66. Coding-workspace frontend

23 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S66.01 Repository picker.

- **Expected:** The user chooses which repository or folder a coding session works on before it starts.
- **Code:** done. Evidence present: apps/extension-vscode/src/platform/workspaceFolders.ts:21; apps/extension-vscode/src/platform/workspaceFolders.ts:3
- **Where to find it:** AGI Code sidebar (activity bar icon) > Open folder (labels found in the code)

## S66.02 Branch picker.

- **Expected:** The user chooses the git branch a coding session starts from or works on.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/trees/conversationTreeProvider.ts:29; apps/cli/src/app_server/developer_host.rs:2815; apps/cli/src/app_server/developer_host.rs:7842
- **Where to find it:** not found in the code. Searched apps/extension-vscode for branch pickers. The branch is only shown on session rows and tooltips (conversationTreeProvider.ts) and recorded by the CLI at start (apps/cli/src/app_server/developer_host.rs). Worktree creation takes only a name. No control to choose a branch was found.
- **Needs:** a git repository with more than one branch

## S66.05 Coding-session list.

- **Expected:** The user sees a list of their coding sessions and can open one.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1243 (quoted code not found in the file now); apps/extension-vscode/src/integrations/localRuntimeClient.ts:1655
- **Where to find it:** AGI Code sidebar > Chats (history icon in the chat header) (labels found in the code)
- **Needs:** at least one earlier session

## S66.06 Coding-session title.

- **Expected:** Each coding session shows a readable title, and the user can rename it where the surface offers renaming.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1259 (quoted code not found in the file now); apps/extension-vscode/src/integrations/localRuntimeClient.ts:1655
- **Where to find it:** AGI Code sidebar > Chats (session rows) (labels found in the code)
- **Needs:** at least one earlier session

## S66.07 Session status.

- **Expected:** Each coding session shows whether it is running, waiting for approval, idle, failed or closed.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1260 (quoted code not found in the file now); apps/extension-vscode/src/integrations/localRuntimeClient.ts:342
- **Where to find it:** not found in the code. Status values in code are idle, running, awaiting_approval, archived, failed and unknown (localRuntimeClient.ts). The session list shows only a spinner for running (conversationTreeProvider.ts) and a notice for running or awaiting approval elsewhere (ChatStateManager.ts). No visible words for idle, failed or closed were found.
- **Needs:** sessions in more than one state (running, waiting for approval)

## S66.09 File search.

- **Expected:** The user searches the workspace for files by name from inside the coding surface.
- **Code:** done. Evidence moved: apps/extension-vscode/src/data/mentionSearch.ts:41 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:197
- **Where to find it:** AGI Code chat composer > type @ > file names (labels found in the code)
- **Needs:** a workspace folder open

## S66.10 Symbol search.

- **Expected:** The user searches for code symbols (functions, classes) by name from the coding surface.
- **Code:** done. Evidence moved: apps/extension-vscode/src/data/mentionSearch.ts:60 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:197
- **Where to find it:** AGI Code chat composer > type @ > symbol names (labels found in the code)
- **Needs:** a project with a language that has a symbol provider

## S66.11 Code editor.

- **Expected:** The user can open and edit a source file inside the coding surface.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:992; apps/extension-vscode/src/platform/applyEdit.ts:59 (quoted code not found in the file now); apps/extension-vscode/src/providers/diffDecorationProvider.ts:388
- **Where to find it:** Command Palette > AGI Code: Open File Reference, or a file reference in a chat answer (labels found in the code)
- **Needs:** a file in the workspace

## S66.13 Selected-code context.

- **Expected:** The user selects code in the workspace and sends that selection to the agent as context.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1145; apps/extension-vscode/src/core/commandSetup.ts:906; apps/extension-vscode/src/data/contextExclusion.ts:89; apps/extension-vscode/src/__tests__/contextExclusion.test.ts:19
- **Where to find it:** Editor: select code > AGI Code chat > + (Attach or use tools) > Selection (labels found in the code)
- **Needs:** an open file with a selection

## S66.14 Diagnostics panel.

- **Expected:** The workspace shows compiler/linter diagnostics and lets the user act on them.
- **Code:** done. Evidence present: apps/extension-vscode/src/providers/errorExplainerProvider.ts:11; apps/extension-vscode/src/features/editor-utilities/editorUtilities.ts:77
- **Where to find it:** AGI Code chat > + (Attach or use tools) > Problems (labels found in the code)
- **Needs:** a file with an error

## S66.15 Integrated terminal.

- **Expected:** The user runs shell commands in a terminal attached to the coding session and sees their output.
- **Code:** done. Evidence present: apps/extension-vscode/src/providers/terminalProvider.ts:357; apps/extension-vscode/src/providers/terminalProvider.ts:126
- **Where to find it:** Command Palette > AGI Code: Run Terminal Command (labels found in the code)
- **Needs:** a workspace folder open

## S66.17 Command-history view.

- **Expected:** The user can review the commands run in the session with their output and exit status.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7943; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7955
- **Where to find it:** AGI Code chat > the row "Run" of a command in the transcript (labels found in the code)
- **Needs:** a session where the agent runs a command

## S66.18 Diff viewer.

- **Expected:** The user views a line-level diff of the changes the agent made.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2250; apps/extension-vscode/src/providers/diffDecorationProvider.ts:294
- **Where to find it:** Editor: a file the agent changed > green lines with "Keep", "Undo" and "+1 −1, compare" above them; or Command Palette > AGI Code: Git Diff (labels found in the code)
- **Needs:** an agent edit to a file

## S66.19 File-change summary.

- **Expected:** The user sees a summary of which files the session created, modified or deleted.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/sessionReceipt.ts:47; apps/extension-vscode/src/integrations/localRuntimeClient.ts:472
- **Where to find it:** Command Palette > AGI Code: Show Session Activity (labels found in the code)
- **Needs:** a session that changed files

## S66.21 Hunk acceptance/rejection.

- **Expected:** The user accepts or rejects individual hunks of an agent change.
- **Code:** done. Evidence present: apps/extension-vscode/src/providers/diffDecorationProvider.ts:175; apps/extension-vscode/src/core/commandSetup.ts:1034
- **Where to find it:** Editor: a file with an agent change > "Keep" and "Undo" above each change; with several changes also "Keep all N" and "Undo all N" (labels found in the code)
- **Needs:** an agent edit with at least two changes in one file

## S66.22 Checkpoint list.

- **Expected:** The user sees a list of checkpoints (saved states of code and conversation) for the session.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3692; apps/extension-vscode/src/core/commandSetup.ts:1230 (quoted code not found in the file now)
- **Where to find it:** Command Palette > AGI Code: Checkpoints (labels found in the code)
- **Needs:** a session with checkpoints

## S66.23 Restore checkpoint.

- **Expected:** The user restores the session's code and conversation to an earlier checkpoint.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3760; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3692
- **Where to find it:** Command Palette > AGI Code: Checkpoints > pick a prompt > What goes back to this point > confirm (labels found in the code)
- **Needs:** a session with a checkpoint that tracked files

## S66.24 Plan mode.

- **Expected:** The user switches the agent into a plan mode where it proposes a plan and makes no edits until approved.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1632 (quoted code not found in the file now); apps/cli/src/app_server/developer_host.rs:7736
- **Where to find it:** AGI Code chat > mode button in the message box > Plan; or Command Palette > AGI Code: Choose Agent Mode (labels found in the code)
- **Needs:** a workspace folder open and a signed-in account

## S66.25 Edit/agent mode.

- **Expected:** The user chooses a mode in which the agent may edit files and run tools on its own (edit/agent mode) versus asking first.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1141; apps/cli/src/app_server/developer_host.rs:7742
- **Where to find it:** AGI Code chat > mode button in the message box > Edit and run; or Command Palette > AGI Code: Choose Agent Mode (labels found in the code)
- **Needs:** a workspace folder open

## S66.26 Permission-mode control.

- **Expected:** The user sets how much the agent must ask before acting (ask every time / auto-approve safe / autonomous), and the running session honours it.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1141; apps/cli/src/app_server/developer_host.rs:7724
- **Where to find it:** AGI Code chat > mode button in the message box; or Command Palette > AGI Code: Choose Agent Mode (labels found in the code)
- **Needs:** a workspace folder open

## S66.27 Context-usage indicator.

- **Expected:** The workspace shows how much of the model's context window the session has used.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4478; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3609
- **Where to find it:** AGI Code chat > the small ring under the message box (labels found in the code)
- **Needs:** a long chat

## S66.28 Usage/cost indicator.

- **Expected:** The coding surface shows how much plan usage or money the user has spent.
- **Code:** done. Evidence moved: apps/extension-vscode/src/data/tokenCounter.ts:74 (quoted code not found in the file now); apps/extension-vscode/src/data/tokenCounter.ts:207
- **Where to find it:** AGI Code chat > More > Account & usage; or type /usage; or Command Palette > AGI Code: Account & Usage (labels found in the code)
- **Needs:** a signed-in account

## S66.41 Continue in another client.

- **Expected:** The user moves an ongoing coding session to another client (terminal, editor, desktop, phone) and continues it there.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1494; apps/extension-vscode/src/core/commandSetup.ts:587
- **Where to find it:** AGI Code sidebar > Chats > Continue in the cloud (cloud icon); or Command Palette > AGI Code: Continue This Session in the Terminal (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a second client (terminal, desktop or phone)
