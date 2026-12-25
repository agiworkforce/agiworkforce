---
id: "PLAN-mobile-023"
type: "test-plan"
title: "Mobile · 23. Project workspace"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "23"
---
# Mobile · 23. Project workspace

11 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S23.01 Project creation.

- **Expected:** A signed-in user can create a named project that is saved to their account and opens as its own workspace.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/projects.tsx:441; apps/mobile/app/(app)/(tabs)/projects.tsx:186 (quoted code not found in the file now); apps/mobile/src/features/projects/store.ts:416; apps/web/app/api/projects/sync/route.ts:104
- **Where to find it:** Drawer (menu button, top left) > Projects > New project (bottom pill). Fill Name, then tap Create project. (labels found in the code)
- **Needs:** a signed-in account to save to the account; the project must appear after a sync

## S23.02 Project name and description.

- **Expected:** A project has a name and an optional description that the user can set at creation and edit later.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/projects.tsx:232 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/projects.tsx:548 (quoted code not found in the file now); apps/mobile/src/features/projects/store.ts:447
- **Where to find it:** Projects > long-press a project card > Edit project. Or open the project and use the More project actions button (three dots, top right) > Edit project. (labels found in the code)
- **Needs:** a project you can edit (not archived or shared with you)

## S23.03 Project icon and color.

- **Expected:** The user can choose a project's icon and colour, and the choice is shown wherever the project appears.
- **Code:** done. Evidence moved: apps/mobile/src/features/projects/components/CloudProjectOverview.tsx:177; apps/mobile/src/features/projects/components/ProjectCard.tsx:30; apps/mobile/src/features/projects/service.ts:66 (quoted code not found in the file now)
- **Where to find it:** Projects > open a cloud project > tap the coloured project icon at the top left of the project header. The sheet shows Icon and Colour. (labels found in the code)
- **Needs:** a cloud project on a signed-in account (Cloud mode)

## S23.05 Project overview.

- **Expected:** Opening a project shows an overview: its name, description, counts and its main sections (chats, files, instructions).
- **Code:** done. Evidence present: apps/mobile/src/features/projects/components/CloudProjectOverview.tsx:68; apps/mobile/src/features/projects/components/CloudProjectOverview.tsx:132
- **Where to find it:** Projects > tap a project card. The header shows the name, description and a line with chat and file counts; the tabs below are Chats, Work, Sources (and Artifacts, Routines on cloud projects). (labels found in the code)
- **Needs:** a project that has at least one chat or file (for counts)

## S23.06 Project conversations.

- **Expected:** A project lists its conversations, opens them, and starts new chats that are filed under the project.
- **Code:** done. Evidence moved: apps/mobile/src/features/projects/components/ProjectChatsTab.tsx:110; apps/mobile/src/features/projects/components/ProjectChatsTab.tsx:71; apps/mobile/src/features/projects/components/ProjectChatsTab.tsx:86 (quoted code not found in the file now)
- **Where to find it:** Projects > tap a project card > Chats tab > New chat. Existing chats are listed in the same tab. (labels found in the code)
- **Needs:** a project with chats; a second chat is useful

## S23.07 Project files.

- **Expected:** Users can upload files to a project, see them listed, preview/download and remove them, and project chats can use them.
- **Code:** done. Evidence moved: apps/web/app/api/projects/[id]/knowledge-files/route.ts:227 (quoted code not found in the file now)
- **Where to find it:** Projects > tap a project card > Sources tab > Add sources. Tap a file row to preview it. The remove icon on a row deletes it. (labels found in the code)
- **Needs:** a file to upload; a signed-in account for cloud projects

## S23.08 Project sources.

- **Expected:** A project's Sources tab lets the user add files, text or connected-service content that project chats use as reference.
- **Code:** partial. Evidence present: apps/mobile/src/features/projects/components/ProjectSourcesTab.tsx:607
- **Known to be unfinished:** owner: files and text work on the phone; a Google Drive source waits on the owner's Google connector keys (Drive entry and GOOGLE_PICKER_API_KEY/APP_ID). Plan storage caps come from knowledgeStorageBytes in the billing catalog, which Team seats share as the team allowance (billing-catalog.ts:619, :693).
- **Where to find it:** Projects > tap a project card > Sources tab > Add sources (files) or Add text (typed text). (labels found in the code)
- **Needs:** a file to upload; a signed-in account for cloud projects

## S23.09 Project instructions.

- **Expected:** Instructions saved on a project are applied to every chat in that project.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/projects.tsx:565 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2773; apps/mobile/services/cloudSyncEngine.ts:786
- **Where to find it:** Projects > tap a project card > Instructions (the button under the header, next to the quick actions). Type in the box, then tap the check button at the top right. (labels found in the code)
- **Needs:** a project you can edit (not archived or shared with you)

## S23.14 Project work tasks.

- **Expected:** Autonomous work tasks can be started in a project and the project lists their state.
- **Code:** done. Evidence present: apps/mobile/app/(app)/projects/[id].tsx:548; apps/mobile/src/features/projects/components/ProjectWorkTab.tsx:48; apps/mobile/src/features/tasks/components/StartWorkSheet.tsx:192
- **Where to find it:** A project > write a goal that needs several steps in a chat > Send. The project's Work tab lists its runs. (labels found in the code)
- **Needs:** a cloud account on a plan that includes multi-step tasks (the page says so if not)

## S23.20 Project search.

- **Expected:** Users can search their projects by name or description.
- **Code:** done. Evidence present: apps/mobile/app/(app)/(tabs)/projects.tsx:451; apps/mobile/app/(app)/(tabs)/projects.tsx:162
- **Where to find it:** Projects (drawer) > Search projects bar at the bottom of the list. Type part of a name or description. (labels found in the code)
- **Needs:** a few projects with different names and descriptions

## S23.32 Delete.

- **Expected:** A project owner can delete a project after confirming; its files are removed and its chats are kept (unfiled).
- **Code:** done. Evidence moved: apps/web/app/api/projects/sync/route.ts:212 (quoted code not found in the file now); apps/web/lib/server/project-deletion.ts:93
- **Where to find it:** Projects > tap and hold a project card > Delete. Or open the project, tap More project actions (three dots, top right) > Delete. Confirm with Delete. (labels found in the code)
- **Needs:** a project you own, and a test chat inside it
