---
id: "PLAN-vscode-023"
type: "test-plan"
title: "VS Code · 23. Project workspace"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "23"
---
# VS Code · 23. Project workspace

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S23.01 Project creation.

- **Expected:** A signed-in user can create a named project that is saved to their account and opens as its own workspace.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2606; apps/extension-vscode/src/features/projects/projectActions.ts:460
- **Where to find it:** Sidebar > More > Projects > New project (or Command Palette > AGI Code: New Project) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S23.02 Project name and description.

- **Expected:** A project has a name and an optional description that the user can set at creation and edit later.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectActions.ts:143; apps/extension-vscode/src/features/projects/projectActions.ts:148; apps/extension-vscode/src/features/projects/projectActions.ts:359
- **Where to find it:** Sidebar > More > Projects > pick a project > Edit > Rename or Description (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a project you can edit

## S23.05 Project overview.

- **Expected:** Opening a project shows an overview: its name, description, counts and its main sections (chats, files, instructions).
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2600; apps/extension-vscode/src/features/projects/projectActions.ts:100; apps/extension-vscode/src/features/projects/projectActions.ts:182
- **Where to find it:** Sidebar > More > Projects > pick a project (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a project with a description, instructions, files and conversations

## S23.06 Project conversations.

- **Expected:** A project lists its conversations, opens them, and starts new chats that are filed under the project.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectActions.ts:256
- **Where to find it:** Sidebar > More > Projects > pick a project > Recent conversations > pick a conversation (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a project that already has chats

## S23.09 Project instructions.

- **Expected:** Instructions saved on a project are applied to every chat in that project.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectActions.ts:153; apps/extension-vscode/src/features/projects/projectActions.ts:359
- **Where to find it:** Sidebar > More > Projects > pick a project > Edit > Instructions (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a project you can edit

## S23.16 Default model/profile.

- **Expected:** A project can set a default model (or profile) that new chats in it start with.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectActions.ts:160; apps/extension-vscode/src/features/projects/projectActions.ts:411
- **Where to find it:** Sidebar > More > Projects > pick a project > Edit > Default model (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S23.18 Local-folder association.

- **Expected:** A project can be associated with a local folder so work in that folder uses the project.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/activeProject.ts:30; apps/extension-vscode/src/core/commandSetup.ts:2618
- **Where to find it:** Sidebar > More > Projects > pick a project > Use in this chat (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a local folder open in VS Code

## S23.32 Delete.

- **Expected:** A project owner can delete a project after confirming; its files are removed and its chats are kept (unfiled).
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:2611; apps/extension-vscode/src/features/projects/projectActions.ts:497; packages/contracts/cloud-contracts/src/managed-cloud-projects-client.ts:246; apps/web/app/api/projects/[id]/route.ts:326 (quoted code not found in the file now)
- **Where to find it:** Sidebar > More > Projects > pick a project > Delete project (labels found in the code)
- **Needs:** a signed-in AGI Cloud account, a project you own, and a chat that was in it
