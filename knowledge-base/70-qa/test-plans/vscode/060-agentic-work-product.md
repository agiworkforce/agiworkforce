---
id: "PLAN-vscode-060"
type: "test-plan"
title: "VS Code · 60. Agentic work product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "60"
---
# VS Code · 60. Agentic work product

21 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S60.01 Work-task composer.

- **Expected:** The user can open a dedicated entry to describe and start an agentic work task (not a plain chat turn) and it starts a real agent run.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5811; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523
- **Where to find it:** Message box > type /cloud (or + > Commands > /cloud), or Command Palette > AGI Code: Continue in the Cloud (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a checked-out branch that is pushed to GitHub

## S60.02 Task title.

- **Expected:** Each work task shows a readable title in the task list, and the user can set or change it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:287
- **Where to find it:** More actions > Tasks > Cloud tasks > pick a task > Rename task (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a cloud task that has a conversation

## S60.03 Objective.

- **Expected:** The user states the objective of the task, and the objective is stored with the run and shown back.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5811; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523
- **Where to find it:** Message box > type /cloud (or + > Commands > /cloud), then type the objective in the "Continue in the cloud" box (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a pushed branch

## S60.05 Source selection.

- **Expected:** While composing a task the user can choose which sources it may use (project, files, connectors).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2176
- **Where to find it:** Message box > "+" (Attach or use tools) > Add context (labels found in the code)
- **Needs:** none for the menu; an open project folder for workspace files

## S60.06 Tool selection.

- **Expected:** The user can choose which tools the task may use before it runs.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:1125; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5402
- **Where to find it:** Command Palette > AGI Code: Choose Tools for This Session (labels found in the code)
- **Needs:** a local runtime that supports tool filters; otherwise an error message appears

## S60.08 Model/profile selection.

- **Expected:** The user can pick the model (or profile) the task runs on, and the run records it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6966; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2150
- **Where to find it:** Message box > model button (shows "Auto") > pick a model in the list (labels found in the code)

## S60.09 Effort selection.

- **Expected:** The user can set reasoning effort for the task and it is sent with the run.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3555 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1961
- **Where to find it:** Message box > model button > "Reasoning effort" at the bottom of the menu, or Command Palette > AGI Code: Set Reasoning Effort (labels found in the code)

## S60.13 Reviewable task plan.

- **Expected:** A task's plan is shown in the thread, and an action that needs the user's permission pauses for approval there. No separate plan review comes first (D-2026-12-24-01).
- **Code:** done. Evidence present: apps/cli/src/app_server/developer_host.rs:5845; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8743
- **Where to find it:** Message box > mode button > Plan, then send a task (labels found in the code)

## S60.14 Step list.

- **Expected:** The task view lists its steps with an accurate per-step status.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7938; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8637; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6677
- **Where to find it:** Chat > card titled "Plan" (in the mode Plan); for cloud runs: More actions > Tasks > Cloud tasks > pick a task > Progress (labels found in the code)
- **Needs:** a turn in the mode Plan for the chat card, or a cloud task for the Progress list

## S60.16 Running-step indicator.

- **Expected:** While a task runs, the view marks which step is currently executing.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8637; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7943; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:666
- **Where to find it:** More actions > Tasks > Cloud tasks > Working > pick a running task > Progress (labels found in the code)
- **Needs:** a cloud task that is running

## S60.19 Approval request.

- **Expected:** When the agent needs permission for an action, the task pauses and the user can approve or deny it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:160; apps/extension-vscode/src/core/commandSetup.ts:2561; apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:216
- **Where to find it:** More actions > Tasks > Cloud tasks > Needs you > pick a task > Actions > Approve (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a cloud task waiting for a tool approval

## S60.20 Task steering.

- **Expected:** The user can redirect a running task with new guidance without starting over.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:168; apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:279; apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:99
- **Where to find it:** More actions > Tasks > Cloud tasks > pick a working task > Message the agent (labels found in the code)
- **Needs:** a cloud task in the state queued, planning, running or resuming

## S60.22 Resume.

- **Expected:** The user can resume a paused or stopped task from where it left off.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** not found in the code. Searched features/cloud-tasks (cloudRunDetail.ts, cloudRunApproval.ts, cloudTasksTree.ts) for resume. The only resumeRun call is inside approve or reject. No Resume control was found, and paused tasks are not steerable.
- **Needs:** a paused or stopped cloud task

## S60.23 Cancel.

- **Expected:** The user can stop a running task and the run is cancelled on the server.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:177; apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:216
- **Where to find it:** More actions > Tasks > Cloud tasks > pick a running task > Stop this task (labels found in the code)
- **Needs:** a cloud task that is still running

## S60.25 Restart task.

- **Expected:** The user can restart a finished task with the same inputs.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/chat/retry.ts:59; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4666
- **Where to find it:** not found in the code. Searched features/cloud-tasks, features/surfaces, core/commandSetup.ts and features/chat/retry.ts for restart. The only match is "AGI Code: Retry Last Message", which resends the last chat message. No restart control for a finished cloud task was found.
- **Needs:** a finished cloud task

## S60.26 Duplicate task.

- **Expected:** The user can duplicate a task into a new editable task.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1452; apps/extension-vscode/src/core/commandSetup.ts:1462
- **Where to find it:** not found in the code. Searched features/cloud-tasks, features/surfaces and core/commandSetup.ts for duplicate. None for cloud tasks. The closest is "AGI Code: Fork Conversation", which forks a local session, not a cloud task.

## S60.29 Results summary.

- **Expected:** When a task ends the user sees a summary of the result.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:120; apps/extension-vscode/src/features/cloud-tasks/cloudRunPresentation.ts:180
- **Where to find it:** More actions > Tasks > Cloud tasks > Done > pick a task > Result (labels found in the code)
- **Needs:** a finished cloud task (completed, ready for review or archived)

## S60.30 Generated deliverables.

- **Expected:** Files the task produced are listed and can be opened or downloaded.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:143; apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:216
- **Where to find it:** More actions > Tasks > Cloud tasks > pick a task > Outputs (labels found in the code)
- **Needs:** a cloud task linked to a conversation that produced an artifact

## S60.31 Partial-outcome summary.

- **Expected:** When a task stops short, the user sees what was done and what remains.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:113; apps/extension-vscode/src/features/cloud-tasks/cloudRunPresentation.ts:191
- **Where to find it:** More actions > Tasks > Cloud tasks > Stopped > pick a task > Outcome (labels found in the code)
- **Needs:** a cloud task that ended as partial, failed, cancelled or timed out, with steps

## S60.32 Task history.

- **Expected:** The user can browse past tasks with their state and open any of them.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:146; apps/extension-vscode/src/core/commandSetup.ts:2702; apps/extension-vscode/src/features/cloud-tasks/cloudRunClient.ts:27
- **Where to find it:** More actions > Tasks, or Command Palette > AGI Code: Show Cloud Tasks (labels found in the code)
- **Needs:** a signed-in AGI Cloud account that has cloud tasks

## S60.34 Cross-device task continuation.

- **Expected:** A task started on one device can be followed and acted on from another device.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:146; apps/extension-vscode/src/features/cloud-tasks/cloudRunClient.ts:27; apps/extension-vscode/src/core/commandSetup.ts:2561
- **Where to find it:** More actions > Tasks > Cloud tasks (tasks from other devices appear here), then pick a task (labels found in the code)
- **Needs:** a second device or the web, signed into the same AGI Cloud account
