---
id: "PLAN-desktop-062"
type: "test-plan"
title: "Desktop · 62. Multi-agent and multi-model interfaces"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "62"
---
# Desktop · 62. Multi-agent and multi-model interfaces

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S62.09 Concurrent task view.

- **Expected:** The user can watch several running tasks or agents at once in one view.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:71; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:247; apps/web/app/api/llm/v1/chat/completions/runs/route.ts:120 (quoted code not found in the file now)
- **Where to find it:** Command+K (Ctrl+K on Windows) > type "Tasks" > Tasks. Then look at the list (the default filter is "Active"); "Board" is the second layout button, next to the "List" one. (labels found in the code)
- **Needs:** two or more Work tasks running or queued at the same time

## S62.10 Needs-input prioritization.

- **Expected:** Tasks or agents that need the user's input are surfaced first.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:72; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:235
- **Where to find it:** Tasks > filter "Needs you" (or the unfiltered list, where these tasks are placed first) (labels found in the code)
- **Needs:** one Work task that is waiting for approval and one that is still running

## S62.11 Inline unblock response.

- **Expected:** The user can unblock a waiting task or agent inline without leaving the overview.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:891; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:477; apps/web/app/api/llm/v1/chat/completions/runs/[runId]/resume/route.ts:140
- **Where to find it:** Tasks > a task card showing "Waiting for your approval" > Approve or Deny buttons on that card (labels found in the code)
- **Needs:** a Work task that is waiting for your approval

## S62.12 Full-transcript drill-down.

- **Expected:** From an overview the user can drill into the full transcript of a task.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:789; apps/web/features/tasks/components/TasksPage.tsx:39
- **Where to find it:** Tasks > click a task row > "Task details" panel > "Open source chat" (labels found in the code)
- **Needs:** a Work task that has already run, ideally one with more than 4,000 events

## S62.17 Interactive branch.

- **Expected:** The user can branch the conversation from a point and continue interactively in the branch.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3932; apps/web/features/chat/pages/WebChatPage.tsx:7752; apps/web/features/chat/hooks/use-conversation-branches.ts:109
- **Where to find it:** Chat > open a conversation with an answer > hover under an assistant reply and click the branch icon (tooltip "Branch conversation: this chat stays unchanged"); or the conversation's "Conversation options" menu > "Duplicate as branch" (labels found in the code)
- **Needs:** a conversation with at least one reply
