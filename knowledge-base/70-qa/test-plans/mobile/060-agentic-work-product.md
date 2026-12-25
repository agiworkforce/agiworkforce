---
id: "PLAN-mobile-060"
type: "test-plan"
title: "Mobile · 60. Agentic work product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "60"
---
# Mobile · 60. Agentic work product

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S60.01 Work-task composer.

- **Expected:** The user can open a dedicated entry to describe and start an agentic work task (not a plain chat turn) and it starts a real agent run.
- **Code:** done. Evidence moved: apps/mobile/src/features/tasks/CloudTasksScreen.tsx:93 (quoted code not found in the file now); apps/mobile/src/features/tasks/components/StartWorkSheet.tsx:135; apps/mobile/src/features/tasks/CloudTasksScreen.tsx:574; apps/mobile/src/features/tasks/startWork.ts:44
- **Where to find it:** Open menu > Tasks > New chat > write a goal that needs several steps > Send (labels found in the code)
- **Needs:** A signed-in account that has multi-step tasks (the capability canUseAgiWork); the plan that grants it was not verified from the code.

## S60.02 Task title.

- **Expected:** Each work task shows a readable title in the task list, and the user can set or change it.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunCard.tsx:63; apps/mobile/src/features/tasks/startWork.ts:33; apps/mobile/src/features/tasks/CloudTasksScreen.tsx:574
- **Where to find it:** Open menu > Tasks (labels found in the code)
- **Needs:** A signed-in account with at least one task.

## S60.03 Objective.

- **Expected:** The user states the objective of the task, and the objective is stored with the run and shown back.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/StartWorkSheet.tsx:135; apps/mobile/src/features/tasks/startWork.ts:44
- **Where to find it:** Open menu > Tasks > New chat > write the goal > Send; or a past task > Run again (labels found in the code)
- **Needs:** A signed-in account that has multi-step tasks.

## S60.04 Deliverable selection.

- **Expected:** The user can specify what deliverable the task should produce (e.g. a report or file) and the run receives it.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/StartWorkSheet.tsx:178; apps/mobile/src/features/tasks/startWork.ts:44
- **Where to find it:** Open menu > Tasks > a past task > Run again (constraints and deliverable are fields there) (labels found in the code)
- **Needs:** A signed-in account that has multi-step tasks.

## S60.13 Reviewable task plan.

- **Expected:** A task's plan is shown in the thread, and an action that needs the user's permission pauses for approval there. No separate plan review comes first (D-2026-12-24-01).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2381; apps/mobile/stores/chat/chatExecutionStore.ts:5932
- **Where to find it:** New chat > write a goal that needs several steps > Send (no switch: the server decides); the plan shows as progress (labels found in the code)
- **Needs:** A signed-in account with multi-step tasks, on Cloud mode (the plan card is shown only when the app mode is cloud).

## S60.14 Step list.

- **Expected:** The task view lists its steps with an accurate per-step status.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/runPresentation.ts:340; apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:505
- **Where to find it:** Open menu > Tasks > tap a task card > Plan section (labels found in the code)
- **Needs:** A signed-in account with a task that has a plan.

## S60.16 Running-step indicator.

- **Expected:** While a task runs, the view marks which step is currently executing.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:505
- **Where to find it:** Open menu > Tasks > tap a running task card > Plan section (labels found in the code)
- **Needs:** A task that is still running.

## S60.18 Clarification request.

- **Expected:** The agent can pause a task to ask the user a clarifying question and continue with the answer.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:456; apps/mobile/src/features/tasks/store.ts:356; packages/contracts/cloud-contracts/src/managed-cloud-agent-runs-client.ts:437; apps/web/app/api/llm/v1/chat/completions/resume-input/route.ts:538
- **Where to find it:** Open menu > Tasks > Needs you > tap the task > answer the form (labels found in the code)
- **Needs:** A task where the agent asked a question. The tester cannot force this.

## S60.19 Approval request.

- **Expected:** When the agent needs permission for an action, the task pauses and the user can approve or deny it.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:428; apps/mobile/src/features/tasks/service.ts:64
- **Where to find it:** Open menu > Tasks > Needs you > tap the task > Approve or Deny (labels found in the code)
- **Needs:** A task that is waiting for approval. The tester cannot force this.

## S60.20 Task steering.

- **Expected:** The user can redirect a running task with new guidance without starting over.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunSteerSection.tsx:18; apps/mobile/src/features/tasks/components/CloudRunSteerSection.tsx:54; packages/contracts/cloud-contracts/src/cloud-agent-runs.ts:246
- **Where to find it:** Open menu > Tasks > tap a running task > Message the agent (labels found in the code)
- **Needs:** A task that is still running, queued or paused.

## S60.23 Cancel.

- **Expected:** The user can stop a running task and the run is cancelled on the server.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:640; apps/mobile/src/features/tasks/service.ts:77
- **Where to find it:** Open menu > Tasks > tap a running task > Stop this task (labels found in the code)
- **Needs:** A task that is still running.

## S60.29 Results summary.

- **Expected:** When a task ends the user sees a summary of the result.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:544; apps/mobile/src/features/tasks/runPresentation.ts:240
- **Where to find it:** Open menu > Tasks > Finished > tap a finished task > Latest output (labels found in the code)
- **Needs:** A finished task.

## S60.30 Generated deliverables.

- **Expected:** Files the task produced are listed and can be opened or downloaded.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:36
- **Where to find it:** Open menu > Tasks > tap a task with files > Files section (labels found in the code)
- **Needs:** A task that produced a file. A file to produce one may need to be asked for in the task.

## S60.31 Partial-outcome summary.

- **Expected:** When a task stops short, the user sees what was done and what remains.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:536
- **Where to find it:** Open menu > Tasks > Finished > tap a stopped task > plan list (labels found in the code)
- **Needs:** A task that was stopped before it finished.

## S60.32 Task history.

- **Expected:** The user can browse past tasks with their state and open any of them.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/CloudTasksScreen.tsx:695; apps/mobile/src/features/tasks/service.ts:45
- **Where to find it:** Open menu > Tasks (labels found in the code)
- **Needs:** A signed-in account with several past tasks.

## S60.34 Cross-device task continuation.

- **Expected:** A task started on one device can be followed and acted on from another device.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:368; apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:428; apps/mobile/src/features/tasks/service.ts:45
- **Where to find it:** Open menu > Tasks > tap the task > Resume this task (on the second device) (labels found in the code)
- **Needs:** Two devices (or a phone and the web or desktop app) signed in to the same account.
