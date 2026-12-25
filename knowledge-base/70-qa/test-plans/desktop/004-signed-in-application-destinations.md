---
id: "PLAN-desktop-004"
type: "test-plan"
title: "Desktop · 4. Signed-in application destinations"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "4"
---
# Desktop · 4. Signed-in application destinations

40 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S4.01 New-chat home.

- **Expected:** Signed-in user lands on (or opens) an empty new-chat screen with a ready composer from which a new conversation starts.
- **Code:** done. Evidence present: apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/features/chat/pages/WebChatPage.tsx:7635; apps/web/features/chat/pages/WebChatPage.tsx:6651
- **Where to find it:** Sidebar > New chat (labels found in the code)

## S4.02 Existing conversation.

- **Expected:** Opening a past conversation (from the list or a link) shows its transcript and lets the user continue it.
- **Code:** done. Evidence present: apps/web/app/chat/[sessionId]/page.tsx:14; apps/web/features/chat/pages/WebChatPage.tsx:1141; apps/web/features/chat/pages/WebChatPage.tsx:2369
- **Where to find it:** Sidebar > Recents > a conversation title (labels found in the code)
- **Needs:** a past conversation in the sidebar

## S4.03 Conversation search.

- **Expected:** A search destination where the user types a keyword, gets past conversations matching titles or message text, and opens one.
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:7115; packages/ui/ui/src/sidebar/Sidebar.tsx:518; apps/web/features/chat/components/dialogs/GlobalSearchDialog.tsx:378 (quoted code not found in the file now); apps/web/features/chat/components/dialogs/GlobalSearchDialog.tsx:267; apps/web/features/chat/services/global-search-service.ts:189
- **Where to find it:** Sidebar > Search (labels found in the code)
- **Needs:** a past conversation with a known word in it

## S4.04 Archived conversations.

- **Expected:** A destination lists the user's archived conversations and lets them open, restore or delete them.
- **Code:** done. Evidence moved: apps/web/app/settings/archived/page.tsx:6; apps/web/features/settings/components/WebSettingsModal.tsx:200 (quoted code not found in the file now); apps/web/features/settings/sections/ArchivedChatsSection.tsx:59 (quoted code not found in the file now); apps/web/features/settings/sections/ArchivedChatsSection.tsx:110 (quoted code not found in the file now); packages/ui/ui/src/sidebar/Sidebar.tsx:610 (quoted code not found in the file now)
- **Where to find it:** Settings > Privacy > Archived chats > Manage (labels found in the code)
- **Needs:** at least one archived chat (archive one from its row menu first)

## S4.05 Pinned conversations.

- **Expected:** Conversations the user pinned are shown together in a pinned section or filter and open from there.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/Sidebar.tsx:770; packages/ui/ui/src/sidebar/SessionItem.tsx:353; apps/web/features/chat/pages/WebChatPage.tsx:5369; apps/web/features/chat/pages/WebChatPage.tsx:7175
- **Where to find it:** Sidebar > Pinned section, set from a chat row's menu > Pin (labels found in the code)
- **Needs:** at least two chats

## S4.06 Projects index.

- **Expected:** A Projects destination lists the user's projects and lets them open or create one.
- **Code:** done. Evidence present: apps/web/shared/components/layout/app-nav-items.ts:106; apps/web/app/chat/projects/page.tsx:368; apps/web/features/projects/hooks/use-managed-cloud-projects.ts:36
- **Where to find it:** Sidebar > Projects (left rail item "Projects") (labels found in the code)
- **Needs:** none (one project helps)

## S4.07 Project overview.

- **Expected:** Opening a project shows its home: name, description/instructions summary, and entry points to its chats and files.
- **Code:** done. Evidence present: apps/web/app/chat/projects/[id]/page.tsx:1010; apps/web/app/chat/projects/[id]/page.tsx:1072; apps/web/app/chat/projects/[id]/page.tsx:112
- **Where to find it:** Projects > a project card (labels found in the code)
- **Needs:** a project

## S4.08 Project conversations.

- **Expected:** Within a project, a list of the project's conversations that open when selected.
- **Code:** done. Evidence present: apps/web/app/chat/projects/[id]/page.tsx:1170; apps/web/app/chat/projects/[id]/page.tsx:1232; apps/web/app/chat/projects/[id]/page.tsx:130
- **Where to find it:** Projects > a project > Chats tab (labels found in the code)
- **Needs:** a project with at least one chat in it

## S4.09 Project files and sources.

- **Expected:** Within a project, a files/sources view lists the project's knowledge files and lets the user add and remove them.
- **Code:** done. Evidence moved: apps/web/app/api/projects/[id]/knowledge-files/route.ts:227 (quoted code not found in the file now); apps/web/lib/services/entitlement-resolution.ts:431
- **Where to find it:** Projects > a project > Sources tab > Add sources (some labels not found in the code; trust the screen)
- **Needs:** a file to upload

## S4.10 Project instructions.

- **Expected:** A place to view and edit a project's instructions, which then apply to chats in that project.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectSettingsDialog.tsx:321; apps/web/features/projects/components/ProjectSettingsDialog.tsx:189; apps/web/app/chat/projects/[id]/page.tsx:664
- **Where to find it:** Projects > a project > Project options > Project settings > Instructions (labels found in the code)
- **Needs:** a project

## S4.11 Project members.

- **Expected:** A project members view shows who has access to a project and lets the owner add or remove people.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectSharingControls.tsx:175; apps/web/features/projects/components/ProjectSharingControls.tsx:243; apps/web/lib/services/org-sharing-service.ts:91; apps/web/db/neon/0316_project_owner_sharing.sql:76
- **Where to find it:** Projects > a project > Project options > Share (labels found in the code)
- **Needs:** a second account in the same workspace

## S4.12 Project Memory.

- **Expected:** A project memory view shows what has been remembered for that project, with scope controls, separately from account memory.
- **Code:** done. Evidence moved: apps/web/features/projects/components/ProjectSettingsDialog.tsx:387; apps/web/features/projects/components/ProjectSettingsDialog.tsx:404; apps/web/features/projects/components/ProjectMemoryPanel.tsx:17 (quoted code not found in the file now)
- **Where to find it:** Projects > a project > Project options > Project settings > Memory (labels found in the code)
- **Needs:** a project

## S4.13 Work-task home.

- **Expected:** A home for tasks where the user states a goal for an autonomous multi-step run and can reach their recent work.
- **Code:** done. Evidence present: apps/web/app/chat/page.tsx:14; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2806; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1066; apps/web/features/tasks/components/TasksPage.tsx:43
- **Where to find it:** Chat screen > message box > mode "Work" (labels found in the code)
- **Needs:** a paid account (the code hides Work on a free trial)

## S4.14 Active-task dashboard.

- **Expected:** A dashboard lists the user's active/running work tasks with their live status, filterable from finished ones.
- **Code:** done. Evidence present: apps/web/app/tasks/page.tsx:16; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:555; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:247; apps/web/shared/components/CommandPalette/CommandPalette.tsx:230
- **Where to find it:** Tasks (command palette "Tasks", or the "Tasks" link on the home screen when there are many runs) (labels found in the code)
- **Needs:** none (a work task helps)

## S4.15 Task details and transcript.

- **Expected:** Opening one task shows its status, step-by-step activity/transcript, outputs, and any pending decision.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:651; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:129; packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:404
- **Where to find it:** Tasks > a task row (labels found in the code)
- **Needs:** a work task

## S4.16 Approvals inbox.

- **Expected:** An approvals inbox gathers every pending approval across the user's tasks and lets them approve or reject each.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:60; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:72
- **Where to find it:** Tasks > filter "Needs you" (labels found in the code)
- **Needs:** a work task that is waiting for approval

## S4.17 Scheduled-task manager.

- **Expected:** A scheduled-task manager lists the user's schedules with cadence/status and lets them create, edit, pause/resume, run now and delete.
- **Code:** done. Evidence moved: apps/web/shared/components/layout/app-nav-items.ts:156; apps/web/app/chat/schedules/page.tsx:15; apps/web/features/schedules/components/SchedulesPage.tsx:683 (quoted code not found in the file now); apps/web/features/schedules/components/SchedulesPage.tsx:334
- **Where to find it:** Sidebar > Scheduled (labels found in the code)

## S4.18 Routine details.

- **Expected:** Opening one routine/schedule shows its configuration (prompt, cadence, next run) and its run history.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:395; apps/web/features/schedules/components/SchedulesPage.tsx:554; apps/web/features/schedules/components/ScheduleRunHistory.tsx:178
- **Where to find it:** Sidebar > Scheduled > a schedule card > Run History (some labels not found in the code; trust the screen)
- **Needs:** a schedule that has run at least once

## S4.19 Coding-session home.

- **Expected:** A coding home lists the user's coding sessions and starts a new one on a repository or runtime.
- **Code:** done. Evidence moved: apps/web/app/code/page.tsx:11; packages/ui/ui/src/sidebar/Sidebar.tsx:516; apps/web/features/code/CloudCodePage.tsx:972 (quoted code not found in the file now); apps/web/features/code/services/cloud-code-api.ts:356 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Code (surface switch: "Home" / "Code") > New (labels found in the code)
- **Needs:** a paid account

## S4.20 Coding-session workspace.

- **Expected:** A coding-session workspace shows the session transcript, file changes/diffs and a composer to steer the next turn.
- **Code:** done. Evidence moved: apps/web/app/code/[sessionId]/page.tsx:16; apps/web/features/code/CloudCodePage.tsx:2646; apps/web/features/code/CloudCodePage.tsx:2886; apps/web/features/code/services/cloud-code-api.ts:364 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Code > Cloud sessions > a session (some labels not found in the code; trust the screen)
- **Needs:** a Code session that has run

## S4.21 Remote devices.

- **Expected:** A devices destination lists the user's linked devices with status/last activity and lets them manage (rename, unlink, pair) them.
- **Code:** done. Evidence present: apps/web/features/settings/sections/AccountSection.tsx:629; apps/web/features/settings/components/LinkedDevicesPanel.tsx:154; apps/web/features/settings/components/LinkedDevicesPanel.tsx:107
- **Where to find it:** Settings > Account > Linked devices (labels found in the code)
- **Needs:** at least one linked device

## S4.23 Library.

- **Expected:** A Library destination lists everything the account produced or uploaded (files, images, videos, documents, artifacts) with filters and open/download actions.
- **Code:** done. Evidence present: apps/web/shared/components/layout/app-nav-items.ts:118; apps/web/app/chat/library/page.tsx:17; packages/ui/unified-chat/src/components/library/LibraryView.tsx:94; apps/web/features/library/components/LibraryView.tsx:155
- **Where to find it:** Sidebar > Library (labels found in the code)
- **Needs:** some uploaded or generated files

## S4.24 Shared-with-me resources.

- **Expected:** A destination lists resources (projects, conversations, artifacts, connectors) that other people shared with the user, and opens them.
- **Code:** done. Evidence moved: apps/web/app/workspace/sharing/page.tsx:17; apps/web/features/settings/sections/OrganizationSharingSection.tsx:440; apps/web/app/api/settings/organization/shared/route.ts:54 (quoted code not found in the file now); apps/web/app/chat/projects/[id]/page.tsx:1025
- **Where to find it:** not found in the code. Found only the workspace console page "Sharing" (apps/web/features/workspace-console/components/WorkspaceConsoleNav.tsx), which lists what the workspace shares, not what others share with the user. Shared projects show the label "Shared with you" on the project page (apps/web/app/chat/projects/[id]/page.tsx). No list of items shared with the user was found.
- **Needs:** a second account in the same workspace

## S4.25 Artifact gallery.

- **Expected:** An artifact gallery lists the user's generated artifacts and opens any of them.
- **Code:** done. Evidence present: apps/web/app/chat/artifacts/page.tsx:8; packages/ui/unified-chat/src/components/library/LibraryView.tsx:97; apps/web/features/library/components/LibraryView.tsx:155
- **Where to find it:** Sidebar > Library > Artifacts (labels found in the code)
- **Needs:** at least one artifact

## S4.26 Artifact editor.

- **Expected:** An artifact editor lets the user edit an artifact's content directly and saves the result as a new version.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1340 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1124
- **Where to find it:** A chat > artifact side panel > more menu (...) > Edit source (labels found in the code)
- **Needs:** a chat with a text document artifact

## S4.27 Image studio.

- **Expected:** A dedicated image studio where the user writes a prompt, picks style/size options, generates images and sees results/history in one place.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat > the + button in the composer > Generate image (no separate studio page) (labels found in the code)
- **Needs:** a signed-in account; image generation may depend on plan (not verified)

## S4.28 Image collection.

- **Expected:** An image collection view shows all images the user generated or uploaded, with open/download/remix actions.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/library/LibraryView.tsx:94; packages/ui/unified-chat/src/components/library/LibraryView.tsx:110; apps/web/features/library/components/LibraryView.tsx:155
- **Where to find it:** Library > Images (labels found in the code)
- **Needs:** a few generated or uploaded images in the account

## S4.30 Media job history.

- **Expected:** A media job history lists image/video generation jobs with their status (queued, running, failed, done) and links to results.
- **Code:** done. Evidence present: apps/web/app/api/media/jobs/route.ts:20; apps/web/lib/server/media-job-history.ts:185; packages/ui/unified-chat/src/components/library/LibraryView.tsx:974; packages/ui/unified-chat/src/components/library/MediaJobsSection.tsx:49; apps/web/features/library/components/LibraryView.tsx:242; apps/desktop/src/features/library/DesktopLibrary.tsx:186
- **Where to find it:** Library > Generations (section above the tabs) (labels found in the code)
- **Needs:** at least one image or video generation job in the account

## S4.31 Notebook workspace.

- **Expected:** A notebook workspace holds a set of sources and notes that the user reads, annotates and chats over, with generated outputs (NotebookLM-style).
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectSourcesPanel.tsx:20; apps/web/features/chat/pages/web-chat-layout.ts:3; apps/web/features/projects/components/ProjectStudio.tsx:37; apps/web/features/projects/components/AddSourcesModal.tsx:114
- **Where to find it:** Projects > (open a project) > Sources (labels found in the code)
- **Needs:** a project; a file to upload (optional)

## S4.32 Research report reader.

- **Expected:** A research report reader lists the user's research reports and opens one with its sections and cited sources.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:7873; apps/web/features/chat/components/research/ResearchReportsGallery.tsx:142; apps/web/features/chat/components/research/ResearchPanel.tsx:475
- **Where to find it:** Chat > a conversation with research sources > Open sources panel (title Research sources) > Library tab (labels found in the code)
- **Needs:** a conversation that has run Deep Research

## S4.35 Skills manager.

- **Expected:** A skills manager lists installed and available skills and lets the user install, enable/disable, author and remove them.
- **Code:** done. Evidence present: apps/web/app/skills/page.tsx:44; apps/web/features/directory/hooks/useDirectoryAdapter.ts:1407; apps/web/features/directory/hooks/useDirectoryAdapter.ts:1508
- **Where to find it:** Account menu > Settings > Plugins > Skills (labels found in the code)
- **Needs:** a signed-in account; skills may be limited by plan

## S4.36 Plugins manager.

- **Expected:** A plugins manager lists installed and available plugins and lets the user install, configure, update and remove them.
- **Code:** done. Evidence present: apps/web/app/chat/customize/page.tsx:5; apps/web/features/directory/hooks/useDirectoryAdapter.ts:1509; apps/web/features/directory/services/plugins-directory.ts:1433
- **Where to find it:** Account menu > Settings > Plugins (labels found in the code)
- **Needs:** a signed-in account

## S4.37 Connected accounts.

- **Expected:** A connected-accounts destination lists the third-party services the user has connected and lets them connect, reconnect and disconnect each.
- **Code:** done. Evidence moved: apps/web/app/settings/connections/page.tsx:13; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:998; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:686 (quoted code not found in the file now)
- **Where to find it:** Account menu > Settings > Plugins > Connectors (labels found in the code)
- **Needs:** an outside account for the service to connect

## S4.38 Model catalog.

- **Expected:** A model catalog lists the models the user can reach with capabilities/context/price and lets them pick one or set a default.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1733; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:324; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:494; apps/web/features/models/components/ModelCard.tsx:135; apps/web/lib/server/model-catalogue.ts:242 (quoted code not found in the file now); apps/web/features/settings/sections/GeneralSection.tsx:416; apps/web/features/settings/sections/GeneralSection.tsx:416
- **Where to find it:** Composer model picker (Models panel) and Settings > General > Preferences > Default model (labels found in the code)
- **Needs:** a signed-in account

## S4.39 Usage dashboard.

- **Expected:** Judged by the account's plan. Paid plan: the usage destination shows each plan usage window as the percentage used with its reset time, plus recent usage history; purchased and bonus credits appear only as their own balance, and plan usage is never shown in credits or as an allowance (D-2026-12-01-09). Free plan: the usage screen or widget shows only the Upgrade action (or the paid-plan waitlist while checkout is closed), with no meters, balances, allowances or limit lines (R-05, D-2026-12-02-06); a limit notice still names when usage resets (D-2026-12-01-06). A Free build that sells nothing (Mobile v1) is judged against audit/decisions/open-questions.md item 14 once the founder settles it.
- **Code:** done. Evidence moved: apps/web/app/settings/usage/page.tsx:6; apps/web/features/settings/components/WebSettingsModal.tsx:291; apps/web/features/settings/sections/UsageSection.tsx:1183; apps/web/features/settings/sections/UsageSection.tsx:218 (quoted code not found in the file now)
- **Where to find it:** Account menu > Settings > Usage (labels found in the code)
- **Needs:** a seeded Free account and a seeded paid account with some usage; run the steps once with each

## S4.40 Billing settings.

- **Expected:** A billing settings destination shows the current plan, renewal, payment method and invoices, and lets the user change or cancel the plan.
- **Code:** partial. Evidence present: apps/web/features/settings/sections/BillingSection.tsx:94
- **Known to be unfinished:** live-check: with a beta_redemptions-granted test account run Stripe test checkout, then /settings/billing on web and in Electron: plan, invoices, portal (opens externally in Electron) and the overage toggle work; migration 0281 is applied
- **Where to find it:** Account menu > Settings > Billing (labels found in the code)
- **Needs:** a paid account for the plan and invoice views (test checkout per the product note)

## S4.41 Personal settings.

- **Expected:** A personal settings destination lets the signed-in user view and change their own preferences (profile, appearance, personalization, notifications) and saves them.
- **Code:** done. Evidence moved: apps/web/app/settings/general/page.tsx:6; apps/web/features/settings/sections/GeneralSection.tsx:320 (quoted code not found in the file now); apps/web/app/settings/_lib/preferences-client.ts:200
- **Where to find it:** Account menu > Settings > General (labels found in the code)
- **Needs:** a signed-in account

## S4.42 Workspace administration.

- **Expected:** A workspace administration destination lets an admin manage members, roles, invitations, policies and workspace settings.
- **Code:** done. Evidence present: apps/web/features/settings/components/WebSettingsModal.tsx:272; apps/web/features/workspace-console/components/WorkspaceConsoleNav.tsx:54; apps/web/app/workspace/people/page.tsx:17; apps/web/features/settings/sections/TeamSection.tsx:636
- **Where to find it:** Account menu > Settings > Workspace (then the workspace console: Members, Roles, Policy) (labels found in the code)
- **Needs:** an admin or owner account; a second account to invite

## S4.43 Developer console.

- **Expected:** A developer console lets the user create/revoke API keys, see API usage per key, read API docs and try requests.
- **Code:** done. Evidence present: apps/web/features/settings/components/Settings/ApiKeys.tsx:257; apps/web/features/settings/components/Settings/ApiKeys.tsx:77; apps/web/app/api/developers/usage/route.ts:20; apps/web/lib/services/developer-usage-service.ts:37; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6170
- **Where to find it:** not found in the code. The page exists at /developers (apps/web/app/developers/page.tsx, heading Developer console in apps/web/features/developers/components/DeveloperConsolePage.tsx) with API keys (apps/web/features/settings/components/Settings/ApiKeys.tsx). Searched for links to /developers and the navDeveloperConsole string in the signed-in nav, Settings and Account menu: none found, so no UI path was confirmed.
- **Needs:** a signed-in account

## S4.44 Help and feedback.

- **Expected:** A help-and-feedback destination links to help/docs/status and lets the user send product feedback or a bug report from inside the product.
- **Code:** done. Evidence present: apps/web/features/settings/components/WebSettingsModal.tsx:301; apps/web/shared/components/layout/AccountMenuItems.tsx:105; apps/web/shared/components/layout/WebAppShell.tsx:515; apps/web/features/chat/components/Composer/ComposerFeedbackDialog.tsx:166
- **Where to find it:** Account menu > Get help > Send feedback; Settings > Help (labels found in the code)
- **Needs:** a signed-in account
