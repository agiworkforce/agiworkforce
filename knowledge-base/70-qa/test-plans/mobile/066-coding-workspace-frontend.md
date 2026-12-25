---
id: "PLAN-mobile-066"
type: "test-plan"
title: "Mobile · 66. Coding-workspace frontend"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "66"
---
# Mobile · 66. Coding-workspace frontend

9 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S66.05 Coding-session list.

- **Expected:** The user sees a list of their coding sessions and can open one.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:74 (quoted code not found in the file now); apps/mobile/src/features/companion/remote-code/service.ts:31
- **Where to find it:** Side menu > AGI Code > tap a session row (labels found in the code)
- **Needs:** a paired computer with at least one coding session, or a cloud session

## S66.06 Coding-session title.

- **Expected:** Each coding session shows a readable title, and the user can rename it where the surface offers renaming.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:105 (quoted code not found in the file now); apps/mobile/src/features/companion/remote-code/service.ts:35
- **Where to find it:** Side menu > AGI Code > tap a session > title at the top of the page (labels found in the code)
- **Needs:** a paired computer with at least one coding session, or a cloud session

## S66.07 Session status.

- **Expected:** Each coding session shows whether it is running, waiting for approval, idle, failed or closed.
- **Code:** done. Evidence present: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:142
- **Where to find it:** Side menu > AGI Code > badge on each row, and the badge next to the title inside a session (labels found in the code)
- **Needs:** a paired computer with coding sessions in different states, or cloud sessions

## S66.17 Command-history view.

- **Expected:** The user can review the commands run in the session with their output and exit status.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:61 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:1166
- **Where to find it:** Side menu > AGI Code > open a cloud session > Changes icon (top right) > Commands. For a computer session, tap the Ran N steps row in the transcript. (labels found in the code)
- **Needs:** a session where commands have run

## S66.18 Diff viewer.

- **Expected:** The user views a line-level diff of the changes the agent made.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:334 (quoted code not found in the file now)
- **Where to find it:** Side menu > AGI Code > open a computer session > Changes pill under the transcript. For a cloud session, Changes icon at the top right. (labels found in the code)
- **Needs:** a session in which the agent changed files

## S66.19 File-change summary.

- **Expected:** The user sees a summary of which files the session created, modified or deleted.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:82 (quoted code not found in the file now)
- **Where to find it:** Side menu > AGI Code > open a computer session > Changes pill > Files (labels found in the code)
- **Needs:** a paired computer with a session in which files were created or changed

## S66.28 Usage/cost indicator.

- **Expected:** The coding surface shows how much plan usage or money the user has spent.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:108 (quoted code not found in the file now); apps/mobile/src/features/cloud-code/components/CloudCodeTaskOptionsSheet.tsx:222
- **Where to find it:** Side menu > AGI Code > open a cloud session > the Task options control under the message box. For a computer session: More about this session (top right) > Plan usage. (labels found in the code)
- **Needs:** a signed-in account with a cloud session

## S66.38 Test-results panel.

- **Expected:** The workspace shows the results of test runs (pass/fail, counts, failing output).
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:272 (quoted code not found in the file now)
- **Where to find it:** Side menu > AGI Code > open a computer session where tests ran > Tests passed or Tests failed pill under the transcript > Test results (labels found in the code)
- **Needs:** a paired computer with a session in which tests were run

## S66.41 Continue in another client.

- **Expected:** The user moves an ongoing coding session to another client (terminal, editor, desktop, phone) and continues it there.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:89 (quoted code not found in the file now); apps/mobile/src/features/companion/remote-code/service.ts:42
- **Where to find it:** not found in the code. Searched apps/mobile for continue, handoff, hand off, open on, pick up and move session in the cloud-code and companion folders. The only match is the text You can continue here, which refers to the same session. The More menu item This computer only opens the companion screen and does not move the session. No way to continue in another client was found.
