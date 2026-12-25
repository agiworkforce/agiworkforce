---
id: "PLAN-mobile-004"
type: "test-plan"
title: "Mobile · 4. Signed-in application destinations"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "4"
---
# Mobile · 4. Signed-in application destinations

32 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S4.01 New-chat home.

- **Expected:** Signed-in user lands on (or opens) an empty new-chat screen with a ready composer from which a new conversation starts.
- **Code:** done. Evidence present: apps/mobile/app/(app)/(tabs)/chat.tsx:1283; apps/mobile/app/(app)/(tabs)/chat.tsx:1408; apps/mobile/src/features/drawer/components/DrawerContent.tsx:425
- **Where to find it:** Side menu > New chat (labels found in the code)

## S4.02 Existing conversation.

- **Expected:** Opening a past conversation (from the list or a link) shows its transcript and lets the user continue it.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:476; apps/mobile/src/features/drawer/components/DrawerContent.tsx:509
- **Where to find it:** Side menu > Recents > tap a conversation title (labels found in the code)
- **Needs:** an existing conversation

## S4.03 Conversation search.

- **Expected:** A search destination where the user types a keyword, gets past conversations matching titles or message text, and opens one.
- **Code:** done. Evidence moved: apps/mobile/src/features/drawer/components/DrawerContent.tsx:304 (quoted code not found in the file now); apps/mobile/src/features/chat/ChatsListScreen.tsx:231
- **Where to find it:** Side menu > Search icon (Search) (labels found in the code)
- **Needs:** at least one past conversation containing the word

## S4.04 Archived conversations.

- **Expected:** A destination lists the user's archived conversations and lets them open, restore or delete them.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/archived-chats.tsx:49 (quoted code not found in the file now); apps/mobile/src/features/settings/index.tsx:559 (quoted code not found in the file now); apps/mobile/src/features/archived-chats/service.ts:44 (quoted code not found in the file now)
- **Where to find it:** Settings > Data controls > Archived chats (labels found in the code)
- **Needs:** a signed-in Cloud account with at least one archived chat

## S4.05 Pinned conversations.

- **Expected:** Conversations the user pinned are shown together in a pinned section or filter and open from there.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/ChatsListScreen.tsx:135; apps/mobile/src/features/chat/ChatsListScreen.tsx:269; apps/mobile/src/features/conversation-actions/useConversationActions.ts:124 (quoted code not found in the file now)
- **Where to find it:** Side menu > Recents (pinned rows show a pin icon) (labels found in the code)
- **Needs:** a pinned conversation

## S4.06 Projects index.

- **Expected:** A Projects destination lists the user's projects and lets them open or create one.
- **Code:** done. Evidence present: apps/mobile/src/features/drawer/components/DrawerContent.tsx:109; apps/mobile/app/(app)/(tabs)/projects.tsx:397; apps/mobile/app/(app)/(tabs)/projects.tsx:73
- **Where to find it:** Side menu > Projects (labels found in the code)

## S4.07 Project overview.

- **Expected:** Opening a project shows its home: name, description/instructions summary, and entry points to its chats and files.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/projects/[id].tsx:99 (quoted code not found in the file now); apps/mobile/app/(app)/projects/[id].tsx:111 (quoted code not found in the file now)
- **Where to find it:** Side menu > Projects > tap a project (labels found in the code)
- **Needs:** a project

## S4.08 Project conversations.

- **Expected:** Within a project, a list of the project's conversations that open when selected.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/projects/[id].tsx:546; apps/mobile/src/features/projects/components/ProjectChatsTab.tsx:64 (quoted code not found in the file now)
- **Where to find it:** Side menu > Projects > tap a project > Chats (labels found in the code)
- **Needs:** a project with at least one conversation

## S4.09 Project files and sources.

- **Expected:** Within a project, a files/sources view lists the project's knowledge files and lets the user add and remove them.
- **Code:** done. Evidence moved: apps/web/app/api/projects/[id]/knowledge-files/route.ts:227 (quoted code not found in the file now); apps/web/lib/services/entitlement-resolution.ts:431
- **Where to find it:** Side menu > Projects > tap a project > Sources (labels found in the code)
- **Needs:** a project and a file to upload

## S4.10 Project instructions.

- **Expected:** A place to view and edit a project's instructions, which then apply to chats in that project.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/projects.tsx:565 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/projects.tsx:170 (quoted code not found in the file now); apps/mobile/src/features/projects/store.ts:416
- **Where to find it:** Side menu > Projects > tap a project > instructions entry (labels found in the code)
- **Needs:** a project the account can edit (not archived or shared with it)

## S4.13 Work-task home.

- **Expected:** A home for tasks where the user states a goal for an autonomous multi-step run and can reach their recent work.
- **Code:** done. Evidence moved: apps/mobile/src/features/drawer/components/DrawerContent.tsx:142; apps/mobile/src/features/tasks/CloudTasksScreen.tsx:437 (quoted code not found in the file now); apps/mobile/src/features/tasks/startWork.ts:65
- **Where to find it:** Side menu > Tasks (labels found in the code)
- **Needs:** a plan that includes multi-step tasks

## S4.14 Active-task dashboard.

- **Expected:** A dashboard lists the user's active/running work tasks with their live status, filterable from finished ones.
- **Code:** done. Evidence moved: apps/mobile/src/features/tasks/CloudTasksScreen.tsx:695; apps/mobile/src/features/tasks/runPresentation.ts:26; apps/mobile/src/features/tasks/service.ts:29 (quoted code not found in the file now)
- **Where to find it:** Side menu > Tasks > filter Running (labels found in the code)
- **Needs:** a running task

## S4.15 Task details and transcript.

- **Expected:** Opening one task shows its status, step-by-step activity/transcript, outputs, and any pending decision.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:544; apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:428; apps/mobile/src/features/tasks/service.ts:61
- **Where to find it:** Side menu > Tasks > tap a task (labels found in the code)
- **Needs:** a task

## S4.16 Approvals inbox.

- **Expected:** An approvals inbox gathers every pending approval across the user's tasks and lets them approve or reject each.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/runPresentation.ts:23; apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:428; apps/mobile/src/features/tasks/service.ts:70
- **Where to find it:** not found in the code. No separate approvals inbox found. The nearest candidate is the Needs you filter in AGI Work (apps/mobile/src/features/tasks/runPresentation.ts), and approvals are resolved from the task sheet. I did not confirm that the filter gathers every pending approval.
- **Needs:** a task waiting for approval

## S4.17 Scheduled-task manager.

- **Expected:** A scheduled-task manager lists the user's schedules with cadence/status and lets them create, edit, pause/resume, run now and delete.
- **Code:** done. Evidence present: apps/mobile/src/features/drawer/components/DrawerContent.tsx:134; apps/mobile/app/(app)/schedules/index.tsx:83; apps/mobile/src/features/schedules/service.ts:148
- **Where to find it:** Side menu > Schedules (labels found in the code)
- **Needs:** a schedule (create one first if none exists)

## S4.18 Routine details.

- **Expected:** Opening one routine/schedule shows its configuration (prompt, cadence, next run) and its run history.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleCard.tsx:354; apps/mobile/src/features/schedules/service.ts:244
- **Where to find it:** Side menu > Schedules > tap a schedule (labels found in the code)
- **Needs:** a schedule that has run at least once

## S4.19 Coding-session home.

- **Expected:** A coding home lists the user's coding sessions and starts a new one on a repository or runtime.
- **Code:** done. Evidence present: apps/mobile/src/features/cloud-code/components/NewCloudCodeSessionSheet.tsx:403
- **Where to find it:** Side menu > AGI Code (labels found in the code)
- **Needs:** a Cloud account allowed to use AGI Code

## S4.20 Coding-session workspace.

- **Expected:** A coding-session workspace shows the session transcript, file changes/diffs and a composer to steer the next turn.
- **Code:** done. Evidence present: apps/mobile/app/(app)/companion/code/[threadId].tsx:86; apps/mobile/src/features/companion/components/CodeSessionView.tsx:135
- **Where to find it:** Side menu > AGI Code > tap a session (labels found in the code)
- **Needs:** an existing coding session

## S4.21 Remote devices.

- **Expected:** A devices destination lists the user's linked devices with status/last activity and lets them manage (rename, unlink, pair) them.
- **Code:** done. Evidence moved: apps/mobile/src/features/drawer/components/DrawerContent.tsx:129 (quoted code not found in the file now); apps/mobile/app/(app)/companion/index.tsx:151; apps/mobile/app/(app)/companion/index.tsx:292
- **Where to find it:** AGI Code > Add device (devices section) (labels found in the code)
- **Needs:** a second device or the desktop app to pair

## S4.22 Remote-session viewer.

- **Expected:** A viewer opens a session running on another of the user's devices and shows its live transcript/state with controls.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/companion/code/[threadId].tsx:86; apps/mobile/src/features/companion/remote-code/service.ts:33 (quoted code not found in the file now)
- **Where to find it:** not found in the code. The viewer route is apps/mobile/app/(app)/companion/code/[threadId].tsx, the same as S4.20. I did not find how a remote session is opened from a device.
- **Needs:** a session running on a second linked device

## S4.23 Library.

- **Expected:** A Library destination lists everything the account produced or uploaded (files, images, videos, documents, artifacts) with filters and open/download actions.
- **Code:** done. Evidence moved: apps/mobile/src/features/drawer/components/DrawerContent.tsx:115; apps/mobile/src/features/library/index.tsx:42 (quoted code not found in the file now); apps/mobile/src/features/library/libraryClient.ts:107
- **Where to find it:** Side menu > Library (labels found in the code)
- **Needs:** some generated or uploaded files

## S4.25 Artifact gallery.

- **Expected:** An artifact gallery lists the user's generated artifacts and opens any of them.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:925; apps/mobile/src/features/library/index.tsx:322
- **Where to find it:** Side menu > Library > Artifacts (labels found in the code)
- **Needs:** at least one generated artifact

## S4.27 Image studio.

- **Expected:** A dedicated image studio where the user writes a prompt, picks style/size options, generates images and sees results/history in one place.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ImageFullScreen.tsx:233 (quoted code not found in the file now); apps/mobile/src/features/image/components/ImageAreaEditor.tsx:293; apps/mobile/src/features/image/components/ImageAreaEditor.tsx:147; apps/mobile/src/features/image/services/imageMask.ts:187; apps/mobile/app/(app)/chat/[id].tsx:2106; apps/mobile/app/(app)/chat/[id].tsx:2123; apps/mobile/src/features/library/index.tsx:421; apps/mobile/src/features/chat/components/ImageFullScreen.tsx:271 (quoted code not found in the file now); apps/mobile/services/fileCreation.ts:684
- **Where to find it:** Side menu > Images (labels found in the code)
- **Needs:** a Cloud account allowed to create images

## S4.28 Image collection.

- **Expected:** An image collection view shows all images the user generated or uploaded, with open/download/remix actions.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:337; apps/mobile/src/features/library/libraryClient.ts:107
- **Where to find it:** Side menu > Images (Your images), or Library > Images (labels found in the code)
- **Needs:** some images

## S4.30 Media job history.

- **Expected:** A media job history lists image/video generation jobs with their status (queued, running, failed, done) and links to results.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:1008; apps/mobile/src/features/library/libraryClient.ts:178; apps/mobile/src/features/library/MediaJobsSection.tsx:77
- **Where to find it:** Side menu > Library > Images (media jobs list) (labels found in the code)
- **Needs:** at least one image or video generation job

## S4.32 Research report reader.

- **Expected:** A research report reader lists the user's research reports and opens one with its sections and cited sources.
- **Code:** done. Evidence present: apps/mobile/src/features/drawer/components/DrawerContent.tsx:163; apps/mobile/src/features/research/ReportsScreen.tsx:517; apps/mobile/src/features/research/service.ts:134
- **Where to find it:** Open menu > More > Reports (labels found in the code)
- **Needs:** a signed-in account in Managed Cloud mode, with at least one research report (run Research from the composer first)

## S4.37 Connected accounts.

- **Expected:** A connected-accounts destination lists the third-party services the user has connected and lets them connect, reconnect and disconnect each.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/connectors/index.tsx:4; apps/mobile/src/features/settings/cloud-connectors/index.tsx:695 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:684; apps/mobile/services/connectors.ts:61 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Connectors (labels found in the code)
- **Needs:** a signed-in Managed Cloud account; a third-party account (for example Google) to complete a real connection

## S4.38 Model catalog.

- **Expected:** A model catalog lists the models the user can reach with capabilities/context/price and lets them pick one or set a default.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:880 (quoted code not found in the file now); apps/mobile/app/(app)/models.tsx:100 (quoted code not found in the file now); apps/mobile/app/(app)/models.tsx:244
- **Where to find it:** Settings > General > Models, then "Change model" or "Browse Models" (labels found in the code)
- **Needs:** none for the picker; the Cloud models need a plan that includes them

## S4.39 Usage dashboard.

- **Expected:** Judged by the account's plan. Paid plan: the usage destination shows each plan usage window as the percentage used with its reset time, plus recent usage history; purchased and bonus credits appear only as their own balance, and plan usage is never shown in credits or as an allowance (D-2026-12-01-09). Free plan: the usage screen or widget shows only the Upgrade action (or the paid-plan waitlist while checkout is closed), with no meters, balances, allowances or limit lines (R-05, D-2026-12-02-06); a limit notice still names when usage resets (D-2026-12-01-06). A Free build that sells nothing (Mobile v1) is judged against audit/decisions/open-questions.md item 14 once the founder settles it.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/index.tsx:578 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-usage/index.tsx:176 (quoted code not found in the file now); apps/mobile/services/usage.ts:95
- **Where to find it:** Settings > Account > Usage (labels found in the code)
- **Needs:** a seeded Free account and a seeded paid Managed Cloud account; the Free result waits on open question 14 while this build sells nothing

## S4.40 Billing settings.

- **Expected:** A billing settings destination shows the current plan, renewal, payment method and invoices, and lets the user change or cancel the plan.
- **Code:** partial. Evidence moved: apps/mobile/src/features/settings/index.tsx:434 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-billing/index.tsx:199; apps/mobile/lib/v1FeatureFlags.ts:6
- **Known to be unfinished:** D-2026-09-28-27: web-billed plans are managed on the web; invoices, card and plan change link out. FEATURES.billing and the waitlist are owner-held.
- **Where to find it:** Settings > Account > Plan (labels found in the code)
- **Needs:** a signed-in account; a paid store-billed account to see renewal and manage rows

## S4.41 Personal settings.

- **Expected:** A personal settings destination lets the signed-in user view and change their own preferences (profile, appearance, personalization, notifications) and saves them.
- **Code:** done. Evidence gone: apps/mobile/app/(app)/(tabs)/settings.tsx:1 (file no longer exists); apps/mobile/src/features/settings/index.tsx:476 (quoted code not found in the file now); apps/mobile/src/features/settings/index.tsx:499
- **Where to find it:** Settings > Profile card, or Settings > General > Appearance / Notifications, or Settings > Customize > Personalization (labels found in the code)
- **Needs:** a signed-in account to see cloud rows such as Personalization

## S4.44 Help and feedback.

- **Expected:** A help-and-feedback destination links to help/docs/status and lets the user send product feedback or a bug report from inside the product.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/index.tsx:598 (quoted code not found in the file now); apps/mobile/src/features/feedback/index.tsx:45 (quoted code not found in the file now)
- **Where to find it:** Settings > info button > Report App Issue, and Settings > info button > Help Center (labels found in the code)
- **Needs:** none for the form; a network connection to submit
