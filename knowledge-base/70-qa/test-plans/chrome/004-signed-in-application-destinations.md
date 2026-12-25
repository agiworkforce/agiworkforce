---
id: "PLAN-chrome-004"
type: "test-plan"
title: "Chrome · 4. Signed-in application destinations"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "4"
---
# Chrome · 4. Signed-in application destinations

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S4.01 New-chat home.

- **Expected:** Signed-in user lands on (or opens) an empty new-chat screen with a ready composer from which a new conversation starts.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13656; apps/extension/src/side_panel.ts:11533; apps/extension/src/side_panel.ts:8968
- **Where to find it:** Side panel header > New chat (pen icon) (labels found in the code)
- **Needs:** a signed-in account

## S4.02 Existing conversation.

- **Expected:** Opening a past conversation (from the list or a link) shows its transcript and lets the user continue it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6728 (quoted code not found in the file now); apps/extension/src/side_panel.ts:12901
- **Where to find it:** Side panel header > Recent chats (clock icon) (labels found in the code)
- **Needs:** a signed-in account with at least one saved chat

## S4.03 Conversation search.

- **Expected:** A search destination where the user types a keyword, gets past conversations matching titles or message text, and opens one.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6700 (quoted code not found in the file now); apps/extension/src/features/background/conversation-history.ts:1597
- **Where to find it:** Side panel header > Recent chats (clock icon) > Search recent chats (labels found in the code)
- **Needs:** a signed-in account with several saved chats

## S4.06 Projects index.

- **Expected:** A Projects destination lists the user's projects and lets them open or create one.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. No Projects index screen found in apps/extension. Project choices appear only in the chat history menu (Move to project, Add to project) and as a Projects group when typing @ in the composer. Searched the locale file and src for Projects, project list and project keys.
- **Needs:** a signed-in account with projects

## S4.07 Project overview.

- **Expected:** Opening a project shows its home: name, description/instructions summary, and entry points to its chats and files.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. No project overview screen found in apps/extension. The only project element is the chip that reads "Project · NAME" with a clear button, shown after a project is selected. Searched the locale file and src for project keys.
- **Needs:** a signed-in account with a project

## S4.08 Project conversations.

- **Expected:** Within a project, a list of the project's conversations that open when selected.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. No list of project conversations found in apps/extension. Searched the locale file and src for project keys.
- **Needs:** a signed-in account with a project that has chats

## S4.10 Project instructions.

- **Expected:** A place to view and edit a project's instructions, which then apply to chats in that project.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. No project instructions editor found in apps/extension. Searched the locale file for instruction and project keys and src for project screens.
- **Needs:** a signed-in account with a project

## S4.13 Work-task home.

- **Expected:** A home for tasks where the user states a goal for an autonomous multi-step run and can reach their recent work.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:11163; apps/extension/src/features/cloud-bridge/managedChatHandler.ts:776
- **Where to find it:** New chat > write a goal that needs several steps > Send (no switch: the server decides); recent tasks under More (...) > Tasks (labels found in the code)
- **Needs:** a paid account with the multi-step task capability (a Free account sees a gated note instead)

## S4.14 Active-task dashboard.

- **Expected:** A dashboard lists the user's active/running work tasks with their live status, filterable from finished ones.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** More (...) > Tasks (labels found in the code)
- **Needs:** a signed-in account with at least one running or finished task

## S4.15 Task details and transcript.

- **Expected:** Opening one task shows its status, step-by-step activity/transcript, outputs, and any pending decision.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** More (...) > Tasks > Open on a task row (labels found in the code)
- **Needs:** a signed-in account with a task that has a conversation

## S4.16 Approvals inbox.

- **Expected:** An approvals inbox gathers every pending approval across the user's tasks and lets them approve or reject each.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. No approvals inbox found in apps/extension. Approvals appear inside a chat (Approve / Decline) and in the Schedules list for paused steps (Approve / Deny). Searched the locale file and src for approval and inbox keys.
- **Needs:** a signed-in account with pending approvals

## S4.17 Scheduled-task manager.

- **Expected:** A scheduled-task manager lists the user's schedules with cadence/status and lets them create, edit, pause/resume, run now and delete.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:9190 (quoted code not found in the file now); apps/extension/src/side_panel.ts:9283 (quoted code not found in the file now); apps/extension/src/features/side-panel/schedulesSection.ts:916; apps/extension/src/features/side-panel/schedulesSection.ts:1195
- **Where to find it:** More (...) > Shortcuts > Schedules (labels found in the code)
- **Needs:** a signed-in account

## S4.18 Routine details.

- **Expected:** Opening one routine/schedule shows its configuration (prompt, cadence, next run) and its run history.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/schedulesSection.ts:1090; apps/extension/src/features/side-panel/schedulesSection.ts:1118; apps/extension/src/features/side-panel/schedulesSection.ts:876; apps/extension/src/features/side-panel/schedulesSection.ts:893
- **Where to find it:** More (...) > Shortcuts > Schedules > a schedule row > Runs (labels found in the code)
- **Needs:** a schedule that has at least one run

## S4.25 Artifact gallery.

- **Expected:** An artifact gallery lists the user's generated artifacts and opens any of them.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. No artifact gallery found in apps/extension. Artifacts appear as cards inside a chat reply (Artifacts in this reply, with Open and Hide). Searched the locale file and src for gallery and artifact list keys.
- **Needs:** a signed-in account with generated artifacts

## S4.39 Usage dashboard.

- **Expected:** Judged by the account's plan. Paid plan: the usage destination shows each plan usage window as the percentage used with its reset time, plus recent usage history; purchased and bonus credits appear only as their own balance, and plan usage is never shown in credits or as an allowance (D-2026-12-01-09). Free plan: the usage screen or widget shows only the Upgrade action (or the paid-plan waitlist while checkout is closed), with no meters, balances, allowances or limit lines (R-05, D-2026-12-02-06); a limit notice still names when usage resets (D-2026-12-01-06). A Free build that sells nothing (Mobile v1) is judged against audit/decisions/open-questions.md item 14 once the founder settles it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:678 (quoted code not found in the file now); apps/extension/src/side_panel.ts:11238 (quoted code not found in the file now); apps/extension/src/side_panel.ts:13377
- **Where to find it:** More (...) > Usage, or Options > Account > Plan and usage > Open (labels found in the code)
- **Needs:** a seeded Free account and a seeded paid account; on Free the Usage row is hidden and only Upgrade may show

## S4.41 Personal settings.

- **Expected:** A personal settings destination lets the signed-in user view and change their own preferences (profile, appearance, personalization, notifications) and saves them.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6590 (quoted code not found in the file now); apps/extension/src/side_panel.ts:7392 (quoted code not found in the file now)
- **Where to find it:** More (...) > Extension settings > Options (left menu); Account for the autofill profile (labels found in the code)

## S4.44 Help and feedback.

- **Expected:** A help-and-feedback destination links to help/docs/status and lets the user send product feedback or a bug report from inside the product.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** More (...) > Help (labels found in the code)
