---
id: "PLAN-mobile-062"
type: "test-plan"
title: "Mobile · 62. Multi-agent and multi-model interfaces"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "62"
---
# Mobile · 62. Multi-agent and multi-model interfaces

11 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S62.04 Model labels.

- **Expected:** Each participating agent or model is labelled with the model it runs on.
- **Code:** done. Evidence moved: apps/mobile/src/features/compare/index.tsx:557; apps/mobile/src/features/compare/index.tsx:497; apps/mobile/src/features/compare/index.tsx:191 (quoted code not found in the file now)
- **Where to find it:** Chat > type "/" in the message box > "compare" > the "Compare Models" screen, read the two model pills at the top (name, then provider name under it) (labels found in the code)
- **Needs:** an AGI Cloud account, signed in, on a plan that has at least two cloud models

## S62.05 Per-agent status.

- **Expected:** The view shows the live status of each participating agent or model.
- **Code:** done. Evidence moved: apps/mobile/src/features/compare/index.tsx:659; apps/mobile/src/features/compare/index.tsx:497; apps/mobile/src/features/compare/index.tsx:191 (quoted code not found in the file now)
- **Where to find it:** Chat > type "/" > "compare" > type a prompt and tap send > watch panel A and panel B on the "Compare Models" screen (labels found in the code)
- **Needs:** an AGI Cloud account, signed in, with two cloud models

## S62.06 Per-agent transcript.

- **Expected:** The user can read each participating agent's own transcript.
- **Code:** done. Evidence moved: apps/mobile/src/features/compare/index.tsx:663; apps/mobile/src/features/compare/index.tsx:191 (quoted code not found in the file now)
- **Where to find it:** Chat > type "/" > "compare" > send a prompt > read the text inside panel A and panel B on the "Compare Models" screen (labels found in the code)
- **Needs:** an AGI Cloud account, signed in, with two cloud models

## S62.07 Per-agent result.

- **Expected:** Each participating agent's result is shown separately.
- **Code:** done. Evidence moved: apps/mobile/src/features/compare/index.tsx:663; apps/mobile/src/features/compare/index.tsx:247 (quoted code not found in the file now)
- **Where to find it:** Chat > type "/" > "compare" > send a prompt > read each panel's result and the "Faster" or "tie" tag on the "Compare Models" screen (labels found in the code)
- **Needs:** an AGI Cloud account, signed in, with two cloud models

## S62.09 Concurrent task view.

- **Expected:** The user can watch several running tasks or agents at once in one view.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/CloudTasksScreen.tsx:695; apps/mobile/src/features/tasks/service.ts:45
- **Where to find it:** Tasks (drawer) > Filter chip "Running" > task cards in one list, grouped under "Today", "Yesterday", "This Week" or "Older" (labels found in the code)
- **Needs:** an AGI Cloud account with multi-step tasks, and two or more tasks running at once

## S62.10 Needs-input prioritization.

- **Expected:** Tasks or agents that need the user's input are surfaced first.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/runPresentation.ts:23; apps/mobile/src/features/tasks/CloudTasksScreen.tsx:695; apps/mobile/src/features/tasks/service.ts:45
- **Where to find it:** Tasks (drawer) > filter chip "Needs you" (labels found in the code)
- **Needs:** an AGI Cloud account with multi-step tasks, and at least one task waiting for input or approval

## S62.11 Inline unblock response.

- **Expected:** The user can unblock a waiting task or agent inline without leaving the overview.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:428; apps/mobile/src/features/tasks/service.ts:64
- **Where to find it:** Tasks (drawer) > tap a task card that is waiting > in the detail sheet, answer with "Send answer" or tap "Approve" or "Deny" (labels found in the code)
- **Needs:** an AGI Cloud account with multi-step tasks, and a task waiting for input or for approval

## S62.12 Full-transcript drill-down.

- **Expected:** From an overview the user can drill into the full transcript of a task.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:583; apps/mobile/src/features/tasks/CloudTasksScreen.tsx:595
- **Where to find it:** Tasks (drawer) > tap a task card > in the detail sheet scroll to "Latest output" and "Activity" (labels found in the code)
- **Needs:** an AGI Cloud account with multi-step tasks, and a task that has run

## S62.19 Model-comparison view.

- **Expected:** The user can open a view that runs one prompt on several models side by side.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:1577; apps/mobile/src/features/compare/index.tsx:497; apps/mobile/src/features/compare/index.tsx:191 (quoted code not found in the file now)
- **Where to find it:** Chat > type "/" in the message box > "compare" > the "Compare Models" screen with two model panels (labels found in the code)
- **Needs:** an AGI Cloud account, signed in

## S62.20 Independent parallel answers.

- **Expected:** Each model answers the same prompt independently and in parallel.
- **Code:** done. Evidence moved: apps/mobile/src/features/compare/index.tsx:497; apps/mobile/src/features/compare/index.tsx:191 (quoted code not found in the file now); apps/mobile/src/features/compare/index.tsx:247 (quoted code not found in the file now)
- **Where to find it:** Chat > type "/" > "compare" > type a prompt and send > both panels show "Generating..." together on the "Compare Models" screen (labels found in the code)
- **Needs:** an AGI Cloud account, signed in; a plan that allows two answers at once to see true parallel answers

## S62.26 Selected model set.

- **Expected:** The user chooses which set of models takes part in the comparison.
- **Code:** done. Evidence present: apps/mobile/src/features/compare/index.tsx:557; apps/mobile/src/features/compare/index.tsx:347
- **Where to find it:** Chat > type "/" > "compare" > tap the model pill A or B on the "Compare Models" screen > choose a model in the picker sheet (labels found in the code)
- **Needs:** an AGI Cloud account, signed in, with at least two cloud models
