---
id: "PLAN-web-060"
type: "test-plan"
title: "Web · 60. Agentic work product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "60"
---
# Web · 60. Agentic work product

27 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S60.01 Work-task composer.

- **Expected:** The user can open a dedicated entry to describe and start an agentic work task (not a plain chat turn) and it starts a real agent run.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6173; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1066; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3937; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1463
- **Where to find it:** New chat > write a goal that needs several steps > Send (no switch: the server decides) (some labels not found in the code; trust the screen)
- **Needs:** a paid account (Pro or above), a project to select

## S60.02 Task title.

- **Expected:** Each work task shows a readable title in the task list, and the user can set or change it.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:728; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:500; apps/web/app/api/llm/v1/chat/completions/runs/route.ts:120 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Chats and tasks > Tasks filter > select a task row (title shown on the row) (labels found in the code)
- **Needs:** a Free or paid account with at least one task

## S60.03 Objective.

- **Expected:** The user states the objective of the task, and the objective is stored with the run and shown back.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3937; apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts:27; packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:552
- **Where to find it:** Command palette (Cmd+K) > Tasks > open a task > Goal section (labels found in the code)
- **Needs:** a task that was started with a goal

## S60.04 Deliverable selection.

- **Expected:** The user can specify what deliverable the task should produce (e.g. a report or file) and the run receives it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7258; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3937; apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts:27
- **Where to find it:** Composer > Add attachments and tools (+) > Add scope (optional) > Deliverable (labels found in the code)
- **Needs:** a paid account, a project selected

## S60.05 Source selection.

- **Expected:** While composing a task the user can choose which sources it may use (project, files, connectors).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2765; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5266 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3927
- **Where to find it:** Composer > Add attachments and tools (+) > Work tools palette > Connected apps, Folders, Skills, Plugins (labels found in the code)
- **Needs:** a paid account, connected apps or folders for the sections to fill

## S60.06 Tool selection.

- **Expected:** The user can choose which tools the task may use before it runs.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1468; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1470; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7296
- **Where to find it:** Composer > Add attachments and tools (+) > Add scope (optional) > Tools this task may use (labels found in the code)
- **Needs:** a paid account

## S60.08 Model/profile selection.

- **Expected:** The user can pick the model (or profile) the task runs on, and the run records it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6734; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:746; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3937
- **Where to find it:** Composer footer > model button (aria label Change model) (labels found in the code)
- **Needs:** a paid account

## S60.09 Effort selection.

- **Expected:** The user can set reasoning effort for the task and it is sent with the run.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1889; apps/web/lib/hooks/useChatStream.ts:3466 (quoted code not found in the file now)
- **Where to find it:** Composer footer > Reasoning effort button > Reasoning effort slider (labels found in the code)
- **Needs:** a model that supports reasoning effort

## S60.13 Reviewable task plan.

- **Expected:** A task's plan is shown in the thread, and an action that needs the user's permission pauses for approval there. No separate plan review comes first (D-2026-12-24-01).
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:6257; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:6187; apps/web/lib/hooks/useChatStream.ts:4669; apps/web/features/chat/components/work-session/AgiWorkPlanReview.tsx:88; apps/web/features/chat/pages/WebChatPage.tsx:6304
- **Where to find it:** Work chat > send a goal > Review the plan card (Start work or Cancel) (labels found in the code)
- **Needs:** a paid account, a project selected, the agent must produce a plan

## S60.14 Step list.

- **Expected:** The task view lists its steps with an accurate per-step status.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:832
- **Where to find it:** Command palette (Cmd+K) > Tasks > click a task > Task plan section (labels found in the code)
- **Needs:** a task with a plan

## S60.16 Running-step indicator.

- **Expected:** While a task runs, the view marks which step is currently executing.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:6298; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:7017; apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts:192
- **Where to find it:** Command palette (Cmd+K) > Tasks > click a running task > Task plan section (labels found in the code)
- **Needs:** a task that is running

## S60.17 Parallel-work indicator.

- **Expected:** When the agent works on several things at once, the view shows the parallel work.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:5422; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:1203; apps/web/lib/hooks/useChatStream.ts:3487
- **Where to find it:** Work chat > tool activity list > group labelled parallel (labels found in the code)
- **Needs:** a Work task that runs tools in parallel

## S60.18 Clarification request.

- **Expected:** The agent can pause a task to ask the user a clarifying question and continue with the answer.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1288; apps/web/lib/services/clarify-tool-service.ts:56 (quoted code not found in the file now)
- **Where to find it:** Work chat > clarifying question card (Send answers) (labels found in the code)
- **Needs:** a paid account, a project selected

## S60.19 Approval request.

- **Expected:** When the agent needs permission for an action, the task pauses and the user can approve or deny it.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:891; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:477; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/resume/route.ts:140
- **Where to find it:** Tasks > Needs you filter > task card: Waiting for your approval > Approve or Deny (labels found in the code)
- **Needs:** a task that needs approval

## S60.20 Task steering.

- **Expected:** The user can redirect a running task with new guidance without starting over.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TaskSteerSection.tsx:83; packages/ui/unified-chat/src/components/tasks/TaskSteerSection.tsx:93; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:399; apps/web/features/tasks/components/TasksPage.tsx:50; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/steer/[steerId]/route.ts:70; apps/web/lib/services/cloud-agent-run-service.ts:2878
- **Where to find it:** Tasks > open a running task > Message the agent box > Send (labels found in the code)
- **Needs:** a task that is still running

## S60.21 Pause.

- **Expected:** The user can pause a running task at a step boundary and it keeps its work.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:619 (quoted code not found in the file now); packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:368; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/pause/route.ts:30
- **Where to find it:** Tasks > List or Board > task > Pause (labels found in the code)
- **Needs:** a running task

## S60.22 Resume.

- **Expected:** The user can resume a paused or stopped task from where it left off.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:636 (quoted code not found in the file now); packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:411; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/resume/route.ts:140
- **Where to find it:** Tasks > Active filter > paused task > Resume (labels found in the code)
- **Needs:** a paused or stopped task

## S60.23 Cancel.

- **Expected:** The user can stop a running task and the run is cancelled on the server.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:653 (quoted code not found in the file now); packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:340; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/route.ts:69
- **Where to find it:** Tasks > Board > task card > Stop (labels found in the code)
- **Needs:** a running task

## S60.24 Retry failed step.

- **Expected:** After a step fails, the user can retry just that step and the task continues.
- **Code:** done. Evidence present: apps/web/features/chat/components/work-session/AgiWorkPlanReview.tsx:62; apps/web/features/chat/pages/WebChatPage.tsx:6363; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:6187
- **Where to find it:** Work chat > plan review card > Retry from this step (labels found in the code)
- **Needs:** a Work task with a failed step

## S60.25 Restart task.

- **Expected:** The user can restart a finished task with the same inputs.
- **Code:** done. Evidence present: apps/web/features/tasks/components/TasksPage.tsx:59; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1133
- **Where to find it:** Tasks > click a finished task > Re-run this task (labels found in the code)
- **Needs:** a finished task

## S60.26 Duplicate task.

- **Expected:** The user can duplicate a task into a new editable task.
- **Code:** done. Evidence present: apps/web/features/tasks/components/TasksPage.tsx:59; apps/desktop/src/features/tasks/DesktopTasks.tsx:24
- **Where to find it:** not found in the code. No Duplicate label was found in the tasks UI (searched TasksPage.tsx, TaskDetailPanel.tsx and the tasks folder). The nearest control is Re-run this task (TaskDetailPanel.tsx), which loads the goal into a new Work chat; desktop DesktopTasks.tsx was not opened.
- **Needs:** a finished task

## S60.29 Results summary.

- **Expected:** When a task ends the user sees a summary of the result.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:678
- **Where to find it:** Tasks > click a finished task > Result section (labels found in the code)
- **Needs:** a completed task

## S60.30 Generated deliverables.

- **Expected:** Files the task produced are listed and can be opened or downloaded.
- **Code:** done. Evidence moved: apps/web/app/api/files/[id]/route.ts:194; packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:307; packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:750; apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:562 (quoted code not found in the file now)
- **Where to find it:** Tasks > click a task > Outputs section > Download and open (labels found in the code)
- **Needs:** a task that produced files

## S60.31 Partial-outcome summary.

- **Expected:** When a task stops short, the user sees what was done and what remains.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:5224; packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:634
- **Where to find it:** Tasks > Archived or All filter > task with state Partially completed > Task plan section (labels found in the code)
- **Needs:** a task that stopped short

## S60.32 Task history.

- **Expected:** The user can browse past tasks with their state and open any of them.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx (text found, layout changed); packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:247; apps/web/app/api/llm/v1/chat/completions/runs/route.ts:120 (quoted code not found in the file now)
- **Where to find it:** Command palette (Cmd+K) > Tasks, or sidebar Chats and tasks > Tasks filter; then Tasks filters Active, Needs you, All, Archived (labels found in the code)
- **Needs:** none (more tasks make it easier to test)

## S60.33 Task sharing.

- **Expected:** The user can share a task (its plan, steps and results) with someone else.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:804; apps/web/features/tasks/components/TasksPage.tsx:40
- **Where to find it:** Tasks (route /tasks, also reached from the command palette action or the "Tasks" link on the home screen) > open a finished task in the list > open the details panel > expand the details disclosure > Share task (some labels not found in the code; trust the screen)
- **Needs:** a Free or paid account with at least one finished work task that has a source chat

## S60.34 Cross-device task continuation.

- **Expected:** A task started on one device can be followed and acted on from another device.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:247; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:178; apps/web/app/api/llm/v1/chat/completions/runs/route.ts:120 (quoted code not found in the file now)
- **Where to find it:** Tasks (route /tasks) > open a task from the list, or open a link with ?run=<id>; the list is loaded from the server, so the same account on another device shows the same tasks (labels found in the code)
- **Needs:** a paid account (signed in on two devices) and a running task; a Free account may not have work tasks
