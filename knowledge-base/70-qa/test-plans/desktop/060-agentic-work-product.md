---
id: "PLAN-desktop-060"
type: "test-plan"
title: "Desktop · 60. Agentic work product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "60"
---
# Desktop · 60. Agentic work product

28 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S60.01 Work-task composer.

- **Expected:** The user can open a dedicated entry to describe and start an agentic work task (not a plain chat turn) and it starts a real agent run.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6173; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1066; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3937; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1463
- **Where to find it:** New chat > write a goal that needs several steps > Send (no switch: the server decides) (labels found in the code)
- **Needs:** a paid account with Work access, a project available

## S60.02 Task title.

- **Expected:** Each work task shows a readable title in the task list, and the user can set or change it.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:728; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:500; apps/web/app/api/llm/v1/chat/completions/runs/route.ts:120 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Task titles come from the goal summary in TasksPage.tsx and TaskDetailPanel.tsx, but I found no control to set or change a task title in those files.

## S60.03 Objective.

- **Expected:** The user states the objective of the task, and the objective is stored with the run and shown back.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3937; apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts:27; packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:552
- **Where to find it:** Tasks (desktop: Sidebar > Tasks; web: "Tasks" link on Home) > click a task (labels found in the code)
- **Needs:** a paid account with at least one Work task

## S60.04 Deliverable selection.

- **Expected:** The user can specify what deliverable the task should produce (e.g. a report or file) and the run receives it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7258; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3937; apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts:27
- **Where to find it:** Composer > "Work" > "Add scope (optional)" > "Deliverable" field (labels found in the code)
- **Needs:** a paid account with Work access

## S60.05 Source selection.

- **Expected:** While composing a task the user can choose which sources it may use (project, files, connectors).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2765; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5266 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3927
- **Where to find it:** not found in the code. The composer has a "Work tools" palette with "Connected apps", "Folders" and "Skills" headings (packages/ui/i18n/locales/en/v3.json), but I did not find the control that opens it.

## S60.06 Tool selection.

- **Expected:** The user can choose which tools the task may use before it runs.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7296; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1468; apps/desktop/electron/windowPolicy.ts:174
- **Where to find it:** Composer > "Work" > "Add scope (optional)" > "Tools this task may use" (labels found in the code)
- **Needs:** a paid account with Work access

## S60.07 Execution-location selection.

- **Expected:** The user can choose where the task executes (cloud sandbox versus this computer or another device).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:1293; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6033; apps/web/lib/device-steps/host-headers.ts:40; apps/web/lib/hooks/useChatStream.ts:4542
- **Where to find it:** not found in the code. Searched ComposerPlusMenu.tsx and ChatComposerNew.tsx: the only location-like control is the desktop-only "Device steps" toggle, not a cloud-versus-computer choice with visible words.

## S60.08 Model/profile selection.

- **Expected:** The user can pick the model (or profile) the task runs on, and the run records it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6734; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:746; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3937
- **Where to find it:** Composer footer > model selector (at the bottom of the composer) (path not confirmed in the code; trust the screen)
- **Needs:** a paid account with Work access

## S60.09 Effort selection.

- **Expected:** The user can set reasoning effort for the task and it is sent with the run.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1889; apps/web/lib/hooks/useChatStream.ts:3466 (quoted code not found in the file now)
- **Where to find it:** Composer footer > "Reasoning effort" button (brain icon) (labels found in the code)
- **Needs:** a paid account, and a model that supports effort control

## S60.13 Reviewable task plan.

- **Expected:** A task's plan is shown in the thread, and an action that needs the user's permission pauses for approval there. No separate plan review comes first (D-2026-12-24-01).
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:6257; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:6187; apps/web/lib/hooks/useChatStream.ts:4669; apps/web/features/chat/components/work-session/AgiWorkPlanReview.tsx:88; apps/web/features/chat/pages/WebChatPage.tsx:6304
- **Where to find it:** Composer > "Work" > send a task > "Review the plan" panel (labels found in the code)
- **Needs:** a paid account with Work access

## S60.14 Step list.

- **Expected:** The task view lists its steps with an accurate per-step status.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:832
- **Where to find it:** Tasks > click a task > step list (labels found in the code)
- **Needs:** a paid account with a Work task that has steps

## S60.16 Running-step indicator.

- **Expected:** While a task runs, the view marks which step is currently executing.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:6298; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:7017; apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts:192
- **Where to find it:** Tasks > click a running task > step marked "In progress" (labels found in the code)
- **Needs:** a paid account

## S60.17 Parallel-work indicator.

- **Expected:** When the agent works on several things at once, the view shows the parallel work.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:5422; apps/web/features/chat/components/messages/ToolTimeline.tsx:737; apps/desktop/electron/windowPolicy.ts:174
- **Where to find it:** not found in the code. Parallel tool calls are grouped by parallelGroup in apps/web/features/chat/components/messages/ToolTimeline.tsx, but I found no visible words for a parallel-work indicator.

## S60.18 Clarification request.

- **Expected:** The agent can pause a task to ask the user a clarifying question and continue with the answer.
- **Code:** done. Evidence moved: apps/web/lib/services/clarify-tool-service.ts:55 (quoted code not found in the file now); apps/desktop/electron/windowPolicy.ts:174
- **Where to find it:** not found in the code. Server code exists in apps/web/lib/services/clarify-tool-service.ts; I found no visible UI text for a clarifying question in the Work history or task components.

## S60.19 Approval request.

- **Expected:** When the agent needs permission for an action, the task pauses and the user can approve or deny it.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:891; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:477; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/resume/route.ts:140
- **Where to find it:** Tasks > "Needs you" filter > task card showing "Wants to run ..." > Approve or Deny (labels found in the code)
- **Needs:** a paid account and a Work task that asks for a tool permission

## S60.20 Task steering.

- **Expected:** The user can redirect a running task with new guidance without starting over.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TaskSteerSection.tsx:83; packages/ui/unified-chat/src/components/tasks/TaskSteerSection.tsx:93; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:399; apps/web/features/tasks/components/TasksPage.tsx:50; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/steer/[steerId]/route.ts:70; apps/web/lib/services/cloud-agent-run-service.ts:2878
- **Where to find it:** Tasks > click a running task > "Message the agent" box > Send (labels found in the code)
- **Needs:** a paid account and a running Work task

## S60.21 Pause.

- **Expected:** The user can pause a running task at a step boundary and it keeps its work.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:619 (quoted code not found in the file now); packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:368; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/pause/route.ts:30
- **Where to find it:** Tasks > running task card > "Pause" (labels found in the code)
- **Needs:** a paid account and a running Work task

## S60.22 Resume.

- **Expected:** The user can resume a paused or stopped task from where it left off.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:636 (quoted code not found in the file now); packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:411; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/resume/route.ts:140
- **Where to find it:** Tasks > paused task card > "Resume" (labels found in the code)
- **Needs:** a paid account and a paused Work task

## S60.23 Cancel.

- **Expected:** The user can stop a running task and the run is cancelled on the server.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:653 (quoted code not found in the file now); packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:340; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/route.ts:69
- **Where to find it:** Tasks > running task card > "Stop" (labels found in the code)
- **Needs:** a paid account and a running Work task

## S60.24 Retry failed step.

- **Expected:** After a step fails, the user can retry just that step and the task continues.
- **Code:** done. Evidence present: apps/web/features/chat/components/work-session/AgiWorkPlanReview.tsx:62; apps/web/features/chat/pages/WebChatPage.tsx:6363; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:6187
- **Where to find it:** Work session in chat > plan review > step marked "Failed" > "Retry from this step" (labels found in the code)
- **Needs:** a paid account and a Work task that fails a step

## S60.25 Restart task.

- **Expected:** The user can restart a finished task with the same inputs.
- **Code:** done. Evidence present: apps/desktop/src/features/tasks/DesktopTasks.tsx:24; apps/desktop/src/features/v3/DesktopShellV3.tsx:801
- **Where to find it:** Tasks > click a finished task > "Re-run this task" (labels found in the code)
- **Needs:** a paid account and a finished Work task

## S60.26 Duplicate task.

- **Expected:** The user can duplicate a task into a new editable task.
- **Code:** done. Evidence present: apps/web/features/tasks/components/TasksPage.tsx:59; apps/desktop/src/features/tasks/DesktopTasks.tsx:24
- **Where to find it:** Tasks > click a finished task > "Re-run this task" (labels found in the code)
- **Needs:** a paid account and a finished Work task

## S60.29 Results summary.

- **Expected:** When a task ends the user sees a summary of the result.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:678
- **Where to find it:** Tasks > click a finished task > "Result" section (labels found in the code)
- **Needs:** a paid account and a finished Work task with a result

## S60.30 Generated deliverables.

- **Expected:** Files the task produced are listed and can be opened or downloaded.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:307; packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:750; apps/web/app/api/files/[id]/route.ts:194
- **Where to find it:** Tasks > click a finished task > "Outputs" section > "Download and open" (labels found in the code)
- **Needs:** a paid account and a finished Work task that produced a file

## S60.31 Partial-outcome summary.

- **Expected:** When a task stops short, the user sees what was done and what remains.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:5224; packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:634
- **Where to find it:** Tasks > click a task that stopped short > plan section with "Remaining:" (labels found in the code)
- **Needs:** a paid account and a Work task that stopped short

## S60.32 Task history.

- **Expected:** The user can browse past tasks with their state and open any of them.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx (text found, layout changed); packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:247; apps/web/app/api/llm/v1/chat/completions/runs/route.ts:120 (quoted code not found in the file now)
- **Where to find it:** Desktop: Sidebar > Tasks (opens the "Tasks" page). Web: Command palette > "Tasks". (labels found in the code)
- **Needs:** a signed-in account with past work tasks; on desktop, privacy mode must not be Local

## S60.33 Task sharing.

- **Expected:** The user can share a task (its plan, steps and results) with someone else.
- **Code:** done. Evidence present: apps/web/features/tasks/components/TasksPage.tsx:40; packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:804; packages/contracts/types/src/product-routes.ts:28
- **Where to find it:** Web only: Tasks > open a finished task > "Share task" (opens "Share conversation"). On the desktop Work page the button is not passed in, so it does not appear there. (some labels not found in the code; trust the screen)
- **Needs:** a signed-in web account with a finished task that has a source conversation

## S60.34 Cross-device task continuation.

- **Expected:** A task started on one device can be followed and acted on from another device.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:247; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:178; apps/web/app/api/llm/v1/chat/completions/runs/route.ts:120 (quoted code not found in the file now)
- **Where to find it:** Sign in to the same account on a second device or browser, then Sidebar > Tasks (web: Tasks) and look for the task under "Active" or "Needs you". (labels found in the code)
- **Needs:** two devices or two browsers signed into the same account, and a running task
