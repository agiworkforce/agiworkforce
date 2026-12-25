---
id: "PLAN-desktop-023"
type: "test-plan"
title: "Desktop · 23. Project workspace"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "23"
---
# Desktop · 23. Project workspace

23 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S23.01 Project creation.

- **Expected:** A signed-in user can create a named project that is saved to their account and opens as its own workspace.
- **Code:** done. Evidence present: apps/web/app/chat/projects/page.tsx:373; apps/web/features/chat/components/dialogs/CreateProjectDialog.tsx:71; apps/web/app/api/projects/route.ts:162
- **Where to find it:** Projects (sidebar) > New project > Create project (labels found in the code)
- **Needs:** a signed-in account

## S23.02 Project name and description.

- **Expected:** A project has a name and an optional description that the user can set at creation and edit later.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectSettingsDialog.tsx:294; apps/web/features/projects/components/ProjectSettingsDialog.tsx:189
- **Where to find it:** Projects > open a project > Project settings (labels found in the code)

## S23.03 Project icon and color.

- **Expected:** The user can choose a project's icon and colour, and the choice is shown wherever the project appears.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ProjectGallery.tsx:313; packages/ui/unified-chat/src/components/ProjectGallery.tsx:341; packages/ui/unified-chat/src/components/ProjectCard.tsx:185
- **Where to find it:** Projects > New project > Project icon and Project colour (labels found in the code)

## S23.05 Project overview.

- **Expected:** Opening a project shows an overview: its name, description, counts and its main sections (chats, files, instructions).
- **Code:** done. Evidence present: apps/web/app/chat/projects/[id]/page.tsx:1072; apps/web/app/chat/projects/[id]/page.tsx:302
- **Where to find it:** Projects > open a project (labels found in the code)
- **Needs:** a project with a few chats and files

## S23.06 Project conversations.

- **Expected:** A project lists its conversations, opens them, and starts new chats that are filed under the project.
- **Code:** done. Evidence present: apps/web/app/chat/projects/[id]/page.tsx:1232; apps/web/app/chat/projects/[id]/page.tsx:240
- **Where to find it:** Projects > open a project > Chats (labels found in the code)
- **Needs:** a project with at least one chat

## S23.07 Project files.

- **Expected:** Users can upload files to a project, see them listed, preview/download and remove them, and project chats can use them.
- **Code:** done. Evidence moved: apps/web/app/api/projects/[id]/knowledge-files/route.ts:227 (quoted code not found in the file now)
- **Where to find it:** Projects > open a project > Sources > Add sources > Upload (labels found in the code)
- **Needs:** a file to upload (for example a PDF or text file)

## S23.08 Project sources.

- **Expected:** A project's Sources tab lets the user add files, text or connected-service content that project chats use as reference.
- **Code:** partial. Evidence present: apps/web/app/api/connectors/google-drive/picker/route.ts:23
- **Known to be unfinished:** owner: set GOOGLE_PICKER_API_KEY and GOOGLE_PICKER_APP_ID (same GCP project as the Drive client; apps/web/app/api/connectors/google-drive/picker/route.ts:17); then live-check the Picker, including inside Electron
- **Where to find it:** Projects > open a project > Sources > Add sources > Google Drive (labels found in the code)
- **Needs:** a Google account connected to the Drive connector for the Google Drive step

## S23.09 Project instructions.

- **Expected:** Instructions saved on a project are applied to every chat in that project.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectSettingsDialog.tsx:321; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3855
- **Where to find it:** Projects > open a project > Project settings > Instructions (labels found in the code)

## S23.11 Project Memory.

- **Expected:** A project keeps its own memories, and the user can choose whether the project also draws on account-wide memory.
- **Code:** done. Evidence present: packages/contracts/cloud-contracts/src/projects.ts:45; apps/web/features/projects/services/managed-cloud-projects.ts:30
- **Where to find it:** Projects > open a project > Project settings > Memory (labels found in the code)
- **Needs:** a signed-in account with cloud memory ready

## S23.12 Project artifacts.

- **Expected:** A project shows the artifacts produced in its chats, and each opens from there.
- **Code:** done. Evidence present: apps/web/app/chat/projects/[id]/page.tsx:1316; apps/web/features/chat/hooks/use-artifact-index.ts:77
- **Where to find it:** Projects > open a project > Artifacts (labels found in the code)
- **Needs:** a chat in the project that has produced an artifact

## S23.14 Project work tasks.

- **Expected:** Autonomous work tasks can be started in a project and the project lists their state.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectWorkPanel.tsx:55
- **Where to find it:** Projects > open a project > Work (labels found in the code)
- **Needs:** a project with a chat that can run Work

## S23.15 Project routines.

- **Expected:** Scheduled routines can be created inside a project and are listed on the project.
- **Code:** done. Evidence present: apps/web/app/chat/projects/[id]/page.tsx:1345; apps/web/features/schedules/components/SchedulesPage.tsx:449
- **Where to find it:** Projects > open a project > Scheduled (labels found in the code)
- **Needs:** a signed-in account

## S23.16 Default model/profile.

- **Expected:** A project can set a default model (or profile) that new chats in it start with.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectDefaultModelField.tsx:53; apps/web/features/chat/pages/WebChatPage.tsx:2141
- **Where to find it:** Projects > open a project > Project settings > Default model (labels found in the code)

## S23.20 Project search.

- **Expected:** Users can search their projects by name or description.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ProjectGallery.tsx:247; packages/ui/unified-chat/src/components/ProjectGallery.tsx:118
- **Where to find it:** Projects (sidebar) > search box (labels found in the code)
- **Needs:** several projects, one with a description

## S23.21 Project members.

- **Expected:** A project shows who can access it (owner and members) and a member can see a project is shared with them.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectSharingControls.tsx:175; apps/web/features/projects/components/ProjectShareDialog.tsx:86; apps/web/app/api/settings/organization/shared/route.ts:98
- **Where to find it:** Projects > open a project > Share > (member list) (labels found in the code)
- **Needs:** a second account in the same workspace

## S23.22 Member roles.

- **Expected:** Project members hold distinct roles (owner, can edit, can view, no access) that the server enforces.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/OrganizationSharingSection.tsx:317 (quoted code not found in the file now); apps/web/app/api/settings/organization/shared/projects/[projectId]/route.ts:154; apps/web/lib/services/org-sharing-service.ts:295; apps/web/app/api/projects/[id]/route.ts:261
- **Where to find it:** Projects > open a project > Share > member role (labels found in the code)
- **Needs:** a second account in the same workspace

## S23.23 Invite and remove members.

- **Expected:** An owner or manager can add a person to a specific project and remove them from it.
- **Code:** done. Evidence moved: apps/web/db/neon/0315_private_shared_projects.sql:41; apps/web/app/api/settings/organization/shared/projects/[projectId]/route.ts:83; apps/web/features/projects/components/ProjectShareDialog.tsx:120 (quoted code not found in the file now); apps/web/lib/services/org-sharing-service.ts:198
- **Where to find it:** Projects > open a project > Share > Add people (labels found in the code)
- **Needs:** an owner account and a second account in the same workspace

## S23.24 Shared Project links.

- **Expected:** A user can get a link to a project that opens it for the people it is shared with.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectShareDialog.tsx:103; apps/web/features/projects/components/ProjectShareDialog.tsx:163; apps/web/app/chat/projects/[id]/page.tsx:623; apps/web/app/chat/projects/page.tsx:516
- **Where to find it:** Projects > project card menu > Share > Copy link (labels found in the code)
- **Needs:** an owner account and a second account in the same workspace

## S23.29 Duplicate a Project.

- **Expected:** A project owner can duplicate a project, getting a copy with its settings, instructions and files.
- **Code:** done. Evidence present: apps/web/app/api/projects/[id]/duplicate/route.ts:72
- **Where to find it:** Projects > open a project > Project settings > Duplicate (labels found in the code)
- **Needs:** a project owner account

## S23.30 Archive and restore.

- **Expected:** A project can be archived out of the active list and restored later with its contents intact.
- **Code:** done. Evidence moved: apps/web/app/api/projects/[id]/route.ts:246 (quoted code not found in the file now)
- **Where to find it:** Projects > project card menu > Archive; then Archived (n) > Unarchive (labels found in the code)
- **Needs:** a project to archive

## S23.32 Delete.

- **Expected:** A project owner can delete a project after confirming; its files are removed and its chats are kept (unfiled).
- **Code:** done. Evidence moved: apps/web/features/projects/components/ProjectSettingsDialog.tsx:231; packages/ui/unified-chat/src/components/ProjectCard.tsx:327; apps/web/app/chat/projects/page.tsx:144; apps/web/app/api/projects/[id]/route.ts:326 (quoted code not found in the file now)
- **Where to find it:** Projects > project card menu > Delete; or Projects > open a project > Project settings > Delete project (labels found in the code)
- **Needs:** a project owner account and a project you can delete

## S23.33 Project-only context mode.

- **Expected:** A user can switch a project to use only its own context (its memories, chats and files), excluding account-wide memory and other chats.
- **Code:** done. Evidence present: packages/contracts/cloud-contracts/src/projects.ts:45; apps/web/features/projects/services/managed-cloud-projects.ts:30
- **Where to find it:** Projects > open a project > Project settings > Memory > Use memories from outside this project (labels found in the code)
- **Needs:** a signed-in account with some account-wide memories

## S23.34 Shared versus personal-context explanation.

- **Expected:** Where a project is shared, the product explains which context is shared with members (instructions, files) and which stays personal (chats, memories).
- **Code:** done. Evidence present: apps/web/app/chat/projects/[id]/page.tsx:1030
- **Where to find it:** Projects > open a shared project (as a member) (labels found in the code)
- **Needs:** a second account in the same workspace and a project shared with it
