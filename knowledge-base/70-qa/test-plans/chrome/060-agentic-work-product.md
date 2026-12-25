---
id: "PLAN-chrome-060"
type: "test-plan"
title: "Chrome · 60. Agentic work product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "60"
---
# Chrome · 60. Agentic work product

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S60.02 Task title.

- **Expected:** Each work task shows a readable title in the task list, and the user can set or change it.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** More > Tasks (the task list shows each title; titles are read-only there). To change a title, use Recent chats > More actions > Rename (labels found in the code)
- **Needs:** a paid account with multi-step tasks (the Tasks menu row appears only when signed in)

## S60.13 Reviewable task plan.

- **Expected:** A task's plan is shown in the thread, and an action that needs the user's permission pauses for approval there. No separate plan review comes first (D-2026-12-24-01).
- **Code:** done. Evidence present: apps/extension/src/features/cloud-bridge/managedChatHandler.ts:767; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:1594; apps/extension/src/features/side-panel/agiWorkPlanReview.ts:108; apps/extension/src/features/side-panel/agiWorkPlanReview.ts:137; apps/extension/src/side_panel.ts:9614; apps/extension/src/side_panel.ts:9637
- **Where to find it:** New chat > write a goal that needs several steps > Send (no switch: the server decides) (labels found in the code)
- **Needs:** a paid account with multi-step tasks

## S60.14 Step list.

- **Expected:** The task view lists its steps with an accurate per-step status.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat > the activity line under the reply (e.g. "Working for …" with "N steps") > click it to expand the step list (labels found in the code)
- **Needs:** a Free or paid account; a task that uses tools

## S60.16 Running-step indicator.

- **Expected:** While a task runs, the view marks which step is currently executing.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat > the activity line "Working for …" > expand; the step that is executing shows a spinning icon on its row (labels found in the code)
- **Needs:** a Free or paid account; a task that uses tools

## S60.18 Clarification request.

- **Expected:** The agent can pause a task to ask the user a clarifying question and continue with the answer.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/interactiveCards.ts:394
- **Where to find it:** Chat > a clarifying question card inside the reply, answered with the "Send answers" button or "I'll just type it" (labels found in the code)
- **Needs:** a Free or paid account; an ambiguous request the agent chooses to clarify

## S60.19 Approval request.

- **Expected:** When the agent needs permission for an action, the task pauses and the user can approve or deny it.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat > the activity line "Needs your approval · …" > expand > the approval card with "Approve" or "Decline" (labels found in the code)
- **Needs:** a Free or paid account; a request that triggers an approval

## S60.20 Task steering.

- **Expected:** The user can redirect a running task with new guidance without starting over.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. The only guidance box found is "Add guidance to steer the run (optional)", shown on an approval card (apps/extension/src/features/side-panel/bubbles.ts), not as a mid-run control; I searched apps/extension/src for steer, redirect and guidance and found no free-text redirect while a run is going.
- **Needs:** a running task

## S60.23 Cancel.

- **Expected:** The user can stop a running task and the run is cancelled on the server.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** More > Tasks > "Stop" on a running task > "Stop" in the confirmation ("Keep running" to cancel) (labels found in the code)
- **Needs:** a paid account with a long-running task

## S60.29 Results summary.

- **Expected:** When a task ends the user sees a summary of the result.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat > the final reply after the activity line "Worked for …" (labels found in the code)
- **Needs:** a Free or paid account; a task that finishes

## S60.30 Generated deliverables.

- **Expected:** Files the task produced are listed and can be opened or downloaded.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat > the reply's file list > "Download" button on each file (labels found in the code)
- **Needs:** a Free or paid account; a task that generates a file

## S60.31 Partial-outcome summary.

- **Expected:** When a task stops short, the user sees what was done and what remains.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat > the activity line "Finished with errors · …" or "Worked for … · N failed attempts", and Tasks > the row state "Partially completed" (labels found in the code)
- **Needs:** a task that ends partly done

## S60.32 Task history.

- **Expected:** The user can browse past tasks with their state and open any of them.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** More > Tasks (lists tasks with state and time; "Open" on each row) (labels found in the code)
- **Needs:** at least one past task on the account

## S60.34 Cross-device task continuation.

- **Expected:** A task started on one device can be followed and acted on from another device.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** More > Tasks (runs from every app are listed; "Open" and "Stop" work on them), plus "All tasks on the web" at the bottom of the sheet (labels found in the code)
- **Needs:** a second device or the web app with the same account
