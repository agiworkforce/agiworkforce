---
id: "PLAN-web-062"
type: "test-plan"
title: "Web · 62. Multi-agent and multi-model interfaces"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "62"
---
# Web · 62. Multi-agent and multi-model interfaces

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S62.09 Concurrent task view.

- **Expected:** The user can watch several running tasks or agents at once in one view.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:71; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:247; apps/web/app/api/llm/v1/chat/completions/runs/route.ts:120 (quoted code not found in the file now)
- **Where to find it:** Settings > Notifications > Manage tasks (opens Tasks, the /tasks page). The page title is Tasks; the default filter is Active and the default layout is List. Home > Tasks appears only when there are more than 5 active runs. (labels found in the code)
- **Needs:** An account with two or more Cloud work sessions running or active at the same time.

## S62.10 Needs-input prioritization.

- **Expected:** Tasks or agents that need the user's input are surfaced first.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:72; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:235
- **Where to find it:** Tasks > filter Needs you (also: the Active list puts sessions that need input first). (labels found in the code)
- **Needs:** At least one session that is waiting for input or approval, and one that is running, if possible.

## S62.11 Inline unblock response.

- **Expected:** The user can unblock a waiting task or agent inline without leaving the overview.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:891; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:477; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/resume/route.ts:140
- **Where to find it:** Tasks > click a session row (View details for <title>) > Approve or Deny in the Waiting for your approval card. A paused session shows a Resume button in the same panel. (labels found in the code)
- **Needs:** A Cloud work session that is waiting for a tool approval, or is paused.

## S62.12 Full-transcript drill-down.

- **Expected:** From an overview the user can drill into the full transcript of a task.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:789; apps/web/features/tasks/components/TasksPage.tsx:39
- **Where to find it:** Tasks > click a session row > Open source chat, in the details panel. (labels found in the code)
- **Needs:** A Cloud work session that was started from a chat (so it has a source chat).

## S62.17 Interactive branch.

- **Expected:** The user can branch the conversation from a point and continue interactively in the branch.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3932; apps/web/features/chat/pages/WebChatPage.tsx:7752; apps/web/features/chat/hooks/use-conversation-branches.ts:109
- **Where to find it:** Chat > open an existing chat > move the pointer over an assistant reply and click the Branch conversation from here icon (tooltip Branch conversation: this chat stays unchanged). User messages have the same action in More message actions. (labels found in the code)
- **Needs:** A Free or paid account with a chat that has at least one reply.
