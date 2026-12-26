---
id: "PLAN-vscode-037"
type: "test-plan"
title: "VS Code · 37. Notebook and knowledge-workspace product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "37"
---
# VS Code · 37. Notebook and knowledge-workspace product

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S37.01 Notebook index.

- **Expected:** The user sees a list of their notebooks (knowledge workspaces) and can open one.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectsTree.ts:87; apps/extension-vscode/src/features/projects/projectActions.ts:182
- **Where to find it:** AGI Code sidebar > More > Projects (or Command Palette > AGI Code: Show Projects) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one project

## S37.02 Notebook creation.

- **Expected:** The user can create a new notebook that is saved to the account.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2606; apps/extension-vscode/src/features/projects/projectActions.ts:460
- **Where to find it:** AGI Code sidebar > More > Projects > New project (or Command Palette > AGI Code: New Project) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S37.03 Notebook title and description.

- **Expected:** A notebook has a title and description the user can set and later edit.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectActions.ts:143; apps/extension-vscode/src/features/projects/projectActions.ts:359
- **Where to find it:** AGI Code sidebar > More > Projects > [project name] > Rename or Description (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one project

## S37.15 Notebook instructions.

- **Expected:** The notebook has instructions that apply to every chat in it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectActions.ts:153; apps/extension-vscode/src/features/projects/projectActions.ts:359
- **Where to find it:** AGI Code sidebar > More > Projects > [project name] > Instructions (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one project

## S37.37 Notebook-to-main-chat context handoff.

- **Expected:** From the main chat the user can bring a notebook's context into the conversation.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5403; apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:602
- **Where to find it:** AGI Code chat start screen > Projects group > Use in this chat (then Use in this chat in the project menu) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one project
