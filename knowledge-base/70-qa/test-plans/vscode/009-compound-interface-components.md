---
id: "PLAN-vscode-009"
type: "test-plan"
title: "VS Code · 9. Compound interface components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "9"
---
# VS Code · 9. Compound interface components

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S9.01 Searchable resource picker.

- **Expected:** A picker lists selectable resources (files, projects, models, skills) and narrows the list as the user types a query.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8545; apps/extension-vscode/src/data/mentionSearch.ts:138
- **Where to find it:** AGI Code sidebar > click the message box > type @ and a few letters of a file or symbol name (labels found in the code)
- **Needs:** a workspace folder open in VS Code

## S9.02 Model picker.

- **Expected:** A control lists the available models and switches the conversation to the one the user picks.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5286; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2150
- **Where to find it:** AGI Code sidebar > model button in the message box (shows "Auto" by default) > pick a model in the list (labels found in the code)

## S9.06 Project picker.

- **Expected:** The user can pick one of their projects so the chat or task runs in that project.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectActions.ts:230; apps/extension-vscode/src/features/projects/projectActions.ts:362; apps/extension-vscode/src/core/commandSetup.ts:2618
- **Where to find it:** Command Palette > "AGI Code: Show Projects" > pick a project > "Use in this chat" (labels found in the code)
- **Needs:** a cloud account with at least one project

## S9.07 Repository picker.

- **Expected:** The user can choose which code repository a coding session works in, from a list or by URL/path.
- **Code:** done. Evidence present: apps/extension-vscode/src/platform/workspaceFolders.ts:21; apps/extension-vscode/src/platform/workspaceFolders.ts:3
- **Where to find it:** Two or more folders open in one VS Code window with no file open > an AGI Code action that needs a folder > list "Select a workspace folder for this operation" (labels found in the code)
- **Needs:** two folders open in one VS Code window

## S9.10 Permission-scope picker.

- **Expected:** When granting access (an API key, tool approvals or site automation), the user chooses how far the permission reaches: which capabilities, or once versus always.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7035; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1833 (quoted code not found in the file now)
- **Where to find it:** AGI Code sidebar > chat asks to run a shell command (the question above the message box) > "Allow" or "Deny"; or Command Palette > "AGI Code: Permissions" > "Add a rule" (labels found in the code)
- **Needs:** a task that asks for approval (shell commands ask first in the mode described in the Mode list)

## S9.19 Timeline.

- **Expected:** The steps of a run are shown in time order, each with its state and (where known) how long it took.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7968; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7955
- **Where to find it:** AGI Code sidebar > send a task that uses tools > the one-line summary of the steps under your message > click it to open the list (labels found in the code)
- **Needs:** a sign-in or setup that lets AGI run tools

## S9.21 Task board.

- **Expected:** Tasks are laid out as a board with a column per status so the user sees and manages work by stage.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:45
- **Where to find it:** Command Palette > "AGI Code: Show Cloud Tasks" (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one cloud task

## S9.22 Stepper.

- **Expected:** A multi-step flow shows which step the user is on out of how many (e.g. dots or "Step 2 of 4") and advances or goes back with it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2274 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2653 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2650 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Searched apps/extension-vscode/src for "Step N of", "Step " with a value, "stepper", "step-dot", "steps-indicator" and "wizard". No step indicator or stepper was found; the only related item is onboarding inline actions in the sidebar CSS.

## S9.24 Split-pane container.

- **Expected:** Two panes sit side by side (e.g. chat and artifact) and the user can resize the split, by pointer and by keyboard.
- **Code:** done. Evidence present: apps/extension-vscode/src/platform/applyEdit.ts:104; apps/extension-vscode/src/core/commandSetup.ts:1150
- **Where to find it:** not found in the code. The code opens results beside the current editor (showLlmResultInNewTab in apps/extension-vscode/src/platform/applyEdit.ts), but no app control to resize that split was found; the resize is VS Code's own editor divider. Not confirmed that the pane pairing matches Expected.

## S9.25 Docking layout manager.

- **Expected:** The user can move panels to different positions (left, right, bottom, floating) and the layout keeps that arrangement.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:966; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** not found in the code. Searched apps/extension-vscode for docking, left, right, bottom, floating and layout code. The app registers one sidebar view (apps/extension-vscode/package.json, views agi-workforce.sidebar); moving it is done by VS Code, and no layout-saving code was found.

## S9.27 Diff viewer.

- **Expected:** Changes to a file are shown as a diff (added and removed lines marked) that the user can read before accepting.
- **Code:** done. Evidence moved: apps/extension-vscode/src/providers/diffDecorationProvider.ts:252 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2250; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2281
- **Where to find it:** AGI Code sidebar > a reply with a code block > "Apply" button on the block > the editor shows the proposed change with "Accept" and "Reject" links above it (labels found in the code)
- **Needs:** a file open in the editor and a reply with a code block

## S9.29 Usage meter.

- **Expected:** A meter shows how much of the plan allowance is used (per window) with the reset time, readable by assistive tech.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3140; apps/extension-vscode/src/utils/api.ts:845 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3383
- **Where to find it:** Command Palette > "AGI Code: Account & Usage" > "Cloud usage: N% used" row; the sidebar usage bar is labelled "AGI Managed Cloud plan usage" (labels found in the code)
- **Needs:** a paid AGI Cloud plan (Free accounts do not get this meter in the code path checked)

## S9.30 Credit-balance card.

- **Expected:** The user sees their purchased credit balance in one place, next to a way to add credits.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4070; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4077; apps/extension-vscode/src/utils/api.ts:1394
- **Where to find it:** Command Palette > "AGI Code: Account & Usage" > "Add credits" (shown only when the account has a credit balance) (labels found in the code)
- **Needs:** a paid account that has a credit balance

## S9.31 Permission summary.

- **Expected:** One view states in plain language what the assistant or a connected app is allowed to do (scopes, autonomy, allowed sites or tools).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:1220; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:1263; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:1288
- **Where to find it:** Command Palette > "AGI Code: Permissions" (labels found in the code)

## S9.32 Approval card.

- **Expected:** When an action needs consent, an inline card names the action and offers approve and deny, and the choice resumes or stops the run.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7135; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7213; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1840
- **Where to find it:** AGI Code sidebar > send a task that needs a permission > the question above the message box with "Allow" and "Deny" (labels found in the code)
- **Needs:** a task that triggers an approval (a shell command)

## S9.35 Task-progress card.

- **Expected:** A running task shows a card with its current state and progress (steps done, latest action) that updates while it runs.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:57; apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:59; apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:146
- **Where to find it:** Command Palette > "AGI Code: Show Cloud Tasks" > group "Working" > pick a running task (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with a running cloud task

## S9.38 Keyboard-command palette.

- **Expected:** A keyboard shortcut opens a searchable list of commands and destinations; typing filters it and Enter runs the choice.
- **Code:** done. Evidence moved: apps/extension-vscode/package.json:753; apps/extension-vscode/src/core/commandSetup.ts:2309 (quoted code not found in the file now)
- **Where to find it:** AGI Code sidebar > + button (Attach or use tools) > "Commands", or type / in the empty message box > type part of a name > press Enter on a choice (labels found in the code)
