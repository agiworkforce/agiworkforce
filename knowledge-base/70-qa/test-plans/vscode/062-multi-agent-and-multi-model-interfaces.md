---
id: "PLAN-vscode-062"
type: "test-plan"
title: "VS Code · 62. Multi-agent and multi-model interfaces"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "62"
---
# VS Code · 62. Multi-agent and multi-model interfaces

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S62.09 Concurrent task view.

- **Expected:** The user can watch several running tasks or agents at once in one view.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:146; apps/extension-vscode/src/features/cloud-tasks/cloudRunClient.ts:27
- **Where to find it:** Command Palette > "AGI Code: Show Cloud Tasks" (quick pick ending in "Cloud tasks"; the runs sit under group headings such as "Working") (labels found in the code)
- **Needs:** a signed-in AGI account with two or more cloud tasks running

## S62.10 Needs-input prioritization.

- **Expected:** Tasks or agents that need the user's input are surfaced first.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:27 (quoted code not found in the file now); apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:110 (quoted code not found in the file now)
- **Where to find it:** Command Palette > "AGI Code: Show Cloud Tasks", then the first group "Needs you" (labels found in the code)
- **Needs:** a signed-in AGI account with a cloud task waiting for input or approval, and one running task

## S62.11 Inline unblock response.

- **Expected:** The user can unblock a waiting task or agent inline without leaving the overview.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2561; apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:216
- **Where to find it:** Command Palette > "AGI Code: Show Cloud Tasks", then a row under "Needs you" with the check and x row buttons (labels found in the code)
- **Needs:** a signed-in AGI account with a cloud task that has a pending approval

## S62.14 Agent handoff.

- **Expected:** Work can be handed from one agent to another, and the receiving agent continues it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudCodeSessions.ts:184
- **Where to find it:** Command Palette > "AGI Code: Continue in the Cloud" (hands the current branch to a cloud session; the cloud session then continues the work and shows under "AGI Code: Show Cloud Tasks") (labels found in the code)
- **Needs:** a signed-in AGI Cloud account, a workspace with a GitHub remote, and a pushed branch

## S62.17 Interactive branch.

- **Expected:** The user can branch the conversation from a point and continue interactively in the branch.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1452; apps/extension-vscode/src/core/commandSetup.ts:1462
- **Where to find it:** Chat: type /rewind (or + > Commands > /rewind) > pick a prompt under "Checkpoints" > "Fork conversation and rewind code"; or Command Palette > "AGI Code: Fork Conversation" (labels found in the code)
- **Needs:** a developer session with a prompt that changed tracked files; the fork option appears only when the runtime offers it
