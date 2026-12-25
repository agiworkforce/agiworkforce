---
id: "PLAN-desktop-009"
type: "test-plan"
title: "Desktop · 9. Compound interface components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "9"
---
# Desktop · 9. Compound interface components

36 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S9.01 Searchable resource picker.

- **Expected:** A picker lists selectable resources (files, projects, models, skills) and narrows the list as the user types a query.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFilesMenu.tsx:298; apps/web/features/chat/components/Composer/ComposerFilesMenu.tsx:88; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7094; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5612
- **Where to find it:** Message box > plus button > 'Add from library'; or type @ and part of a file name (labels found in the code)
- **Needs:** a paid account with Work available (not a Free trial) and at least two library files

## S9.02 Model picker.

- **Expected:** A control lists the available models and switches the conversation to the one the user picks.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:736; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1171; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6734
- **Where to find it:** Chat composer, bottom row > the model name button (screen-reader name ends "Change model") > "Models" list > "Search models" (labels found in the code)

## S9.03 Source picker.

- **Expected:** Before or while asking, the user can choose which sources (specific sites, files, connected apps) the answer may draw on.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchActivity.tsx:690; apps/web/features/chat/components/research/ResearchActivity.tsx:808; apps/web/features/chat/components/messages/MessageBubble.tsx:2626
- **Where to find it:** Chat composer > plus button (screen-reader name "More composer options") > "Deep Research" > "Research plan" panel > "Add a source" (labels found in the code)
- **Needs:** a paid account with Deep Research; a connected app for the Connected app option

## S9.04 Connected-account picker.

- **Expected:** When a connector has more than one linked account, the user can pick which account a task or chat uses.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. Searched for account pickers ("Choose account", "Select account", "accounts.map", "Connected account") under apps/web/features and packages/ui. Found only a read-only list of accounts, "Connected account" heading, in apps/web/features/connectors/components/ConnectorAccountSummary.tsx, with no control to pick one.
- **Needs:** a connector with two linked accounts

## S9.05 Workspace picker.

- **Expected:** The user can see their personal and team workspaces in a list and switch the active one.
- **Code:** done. Evidence present: apps/web/features/workspaces/components/WorkspaceMenuItems.tsx:180; apps/web/features/workspaces/components/WorkspaceMenuItems.tsx:102; apps/web/shared/components/layout/AccountMenuItems.tsx:82
- **Where to find it:** Account menu for your name (sidebar) > "Workspace" > "Personal" or a team workspace name (labels found in the code)
- **Needs:** a team workspace on the account

## S9.06 Project picker.

- **Expected:** The user can pick one of their projects so the chat or task runs in that project.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7055; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2782
- **Where to find it:** Message box > 'Project' > 'Search projects...' (labels found in the code)
- **Needs:** a paid account with Work available and at least one project

## S9.07 Repository picker.

- **Expected:** The user can choose which code repository a coding session works in, from a list or by URL/path.
- **Code:** done. Evidence present: apps/web/features/code/components/CodeComposer.tsx:431; apps/desktop/electron/runtime/dispatcher.ts:2312
- **Where to find it:** Code (sidebar) > composer > "Select repository" chip > "Search repositories" or the URL box (labels found in the code)
- **Needs:** a connected GitHub account with repositories, or a public repository URL

## S9.08 Branch picker.

- **Expected:** The user can pick the branch a coding session starts from or works on from a list of the repository's branches.
- **Code:** done. Evidence present: apps/web/features/code/components/CodeComposer.tsx:1182; apps/web/features/code/components/CodeComposer.tsx:1205; apps/web/features/code/components/CodeComposer.tsx:1225; apps/desktop/electron/runtime/gitService.ts:681; apps/desktop/electron/runtime/gitService.ts:712; apps/desktop/electron/runtime/dispatcher.ts:918
- **Where to find it:** Code (sidebar) > choose a repository > branch chip (screen-reader name "Change the branch") > "Search or type a branch name" (labels found in the code)
- **Needs:** a repository with more than one branch

## S9.09 Device picker.

- **Expected:** The user can pick which device is used (microphone, speaker, camera or paired computer) from a list.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/AudioRoutePicker.tsx:12; apps/web/features/chat/components/Voice/AudioRoutePicker.tsx:92; apps/web/features/chat/components/Voice/VoiceComposer.tsx:139 (quoted code not found in the file now)
- **Where to find it:** Chat > "Start voice mode" > "Audio output" button in the voice screen (labels found in the code)
- **Needs:** a microphone and a second audio output device to see a real choice

## S9.10 Permission-scope picker.

- **Expected:** When granting access (an API key, tool approvals or site automation), the user chooses how far the permission reaches: which capabilities, or once versus always.
- **Code:** done. Evidence moved: apps/web/features/settings/components/Settings/ApiKeys.tsx:354; apps/web/features/settings/services/user-preferences.ts:541 (quoted code not found in the file now); apps/web/features/settings/sections/AccountSection.tsx:40
- **Where to find it:** Settings > Account > "API keys" > "Generate Key" (scope checkboxes); also chat composer > plus button > "Tool approvals" (labels found in the code)
- **Needs:** a signed-in account; creating a key is only needed to see the result

## S9.11 Member and recipient picker.

- **Expected:** The user can pick one or more people (workspace members or recipients) by name or email to share with, invite or assign.
- **Code:** done. Evidence present: apps/web/features/workspace-console/components/WorkspaceDataControls.tsx:407; apps/web/features/workspace-console/components/WorkspaceDataControls.tsx:230; apps/web/app/chat/projects/[id]/page.tsx:626; apps/web/features/projects/components/ProjectSharingControls.tsx:243
- **Where to find it:** Projects (sidebar) > open a project > the more-options menu > "Share" > "Share <project name>" dialog (labels found in the code)
- **Needs:** a second account in the same workspace

## S9.12 Recurrence editor.

- **Expected:** When creating a scheduled task, the user sets how it repeats (once, daily, weekly, monthly or a custom rule) and the schedule runs on that cadence.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:312; apps/web/lib/services/schedule-service.ts:807; apps/web/features/schedules/components/SchedulesPage.tsx:278
- **Where to find it:** Scheduled (sidebar) > "New task" > "Frequency" (labels found in the code)

## S9.13 File browser.

- **Expected:** The user can browse their stored files (uploads and generated outputs) in a list or grid, open one, and filter or search it.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/library/LibraryView.tsx:1003; apps/web/app/api/library/route.ts:148; apps/web/app/chat/library/page.tsx:17
- **Where to find it:** Library (sidebar) > "All" tab (labels found in the code)
- **Needs:** a few uploaded or generated files

## S9.14 Folder tree.

- **Expected:** Files are shown in a nested folder tree the user can expand and collapse to reach a file.
- **Code:** done. Evidence present: packages/ui/ui/src/directory/SkillFileViewer.tsx:124; packages/ui/ui/src/directory/SkillFileViewer.tsx:99; packages/ui/ui/src/directory/SkillDetailView.tsx:256; packages/ui/ui/src/settings-modal/SettingsModal.tsx:2250
- **Where to find it:** Settings > Plugins > Skills (the Skills filter of the Plugins entry) > open a skill > "Skill files" tree (labels found in the code)
- **Needs:** a skill with folders in its files

## S9.15 Data table.

- **Expected:** Tabular data is shown in a table with column headers that the user can sort (and scroll) to inspect the rows.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/artifact-components/SpreadsheetArtifact.tsx:242; packages/ui/unified-chat/src/components/artifact-components/SpreadsheetArtifact.tsx:32 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1947; apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:200
- **Where to find it:** Chat > open a spreadsheet artifact ("Open artifacts panel") > click a column heading (some labels not found in the code; trust the screen)
- **Needs:** a spreadsheet artifact

## S9.16 Resource grid.

- **Expected:** Resources (files, artifacts, projects) are shown as a grid of cards the user can scan and open.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/library/LibraryView.tsx:1048; packages/ui/unified-chat/src/components/library/LibraryView.tsx:1109; apps/web/app/api/library/route.ts:148; apps/web/app/chat/library/page.tsx:17
- **Where to find it:** Library (sidebar) > "Grid view" button in the toolbar (labels found in the code)
- **Needs:** a few library items

## S9.17 Media gallery.

- **Expected:** The user can browse their images and videos as a gallery and open one in a larger viewer.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/library/LibraryView.tsx:94; packages/ui/unified-chat/src/components/library/LibraryView.tsx:810; packages/ui/unified-chat/src/components/library/LibraryView.tsx:930; apps/web/app/chat/library/page.tsx:17
- **Where to find it:** Library (sidebar) > "Images" tab (or "Videos") (labels found in the code)
- **Needs:** at least one image in the library

## S9.19 Timeline.

- **Expected:** The steps of a run are shown in time order, each with its state and (where known) how long it took.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:978; apps/web/features/chat/components/messages/MessageBubble.tsx:2664; apps/web/lib/hooks/useChatStream.ts:2107
- **Where to find it:** Chat > run a task > "Agent activity" section (labels found in the code)
- **Needs:** a paid account with Work available

## S9.20 Activity feed.

- **Expected:** The user can see a feed of recent account events (sign-ins, changes, runs), newest first.
- **Code:** done. Evidence moved: apps/web/features/settings/components/RecentActivityPanel.tsx:63 (quoted code not found in the file now); apps/web/features/settings/components/RecentActivityPanel.tsx:123; apps/web/features/settings/hooks/use-settings-queries.ts:1419; apps/web/features/settings/sections/AccountSection.tsx:883
- **Where to find it:** Settings > Account > "Recent activity" (labels found in the code)
- **Needs:** an account with some activity

## S9.21 Task board.

- **Expected:** Tasks are laid out as a board with a column per status so the user sees and manages work by stage.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:84; packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:617; packages/ui/unified-chat/src/components/tasks/TasksBoard.tsx:50
- **Where to find it:** Work (sidebar) > "Tasks" > "Task layout" > "Board" (labels found in the code)
- **Needs:** a few work runs in different states

## S9.22 Stepper.

- **Expected:** A multi-step flow shows which step the user is on out of how many (e.g. dots or "Step 2 of 4") and advances or goes back with it.
- **Code:** done. Evidence present: apps/web/app/gallery/GalleryClient.tsx:712; apps/web/app/gallery/GalleryClient.tsx:751; apps/web/app/gallery/GalleryClient.tsx:650; apps/web/app/gallery/GalleryClient.tsx:1727
- **Where to find it:** Gallery page (/gallery) > "Create artifact" > pick a type > "Next" steps (labels found in the code)

## S9.23 Multi-step setup wizard.

- **Expected:** A guided setup runs as ordered steps that collect the user's choices (name, model, sign-in) and saves them when it finishes.
- **Code:** done. Evidence present: apps/web/features/onboarding/components/OnboardingWizard.tsx:125; apps/web/features/onboarding/components/OnboardingWizard.tsx:153; apps/web/features/onboarding/components/OnboardingWizard.tsx:89; apps/web/features/onboarding/lib/onboarding-preferences.ts:65; apps/web/app/welcome/page.tsx:32
- **Where to find it:** New account sign-up > welcome page (/welcome) > "What should we call you?" (labels found in the code)
- **Needs:** a new account

## S9.24 Split-pane container.

- **Expected:** Two panes sit side by side (e.g. chat and artifact) and the user can resize the split, by pointer and by keyboard.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:471 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:412 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:428 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:5834 (quoted code not found in the file now)
- **Where to find it:** Chat > "Open artifacts panel" > separator "Resize artifacts panel" between chat and artifact (labels found in the code)
- **Needs:** a desktop-width window and an artifact

## S9.26 Version-history panel.

- **Expected:** A panel lists a resource's saved versions (when, what) and lets the user open or restore one.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactVersionHistory.tsx:76; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2672
- **Where to find it:** Chat > open an artifact > version counter "Version <n> of <total>" > "Version history" (labels found in the code)
- **Needs:** an artifact with at least two versions

## S9.27 Diff viewer.

- **Expected:** Changes to a file are shown as a diff (added and removed lines marked) that the user can read before accepting.
- **Code:** done. Evidence moved: apps/web/features/code/components/CodeChangesPanel.tsx:39 (quoted code not found in the file now); apps/web/features/code/components/CodeChangesPanel.tsx:273; apps/web/features/code/services/cloud-code-api.ts:398 (quoted code not found in the file now); apps/web/features/code/CloudCodePage.tsx:2886
- **Where to find it:** Code > a coding session with file changes > "Changes" in the header (labels found in the code)
- **Needs:** a coding session with uncommitted or committed changes

## S9.28 Source inspector.

- **Expected:** The user can open an answer's sources and see each one's title, origin and the excerpt it contributed, then open it.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3595; apps/web/features/chat/components/research/ResearchPanel.tsx:556 (quoted code not found in the file now); apps/web/features/chat/components/research/ResearchPanel.tsx:141 (quoted code not found in the file now); packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:115
- **Where to find it:** Chat > send a question that uses web search > under the answer, click Sources > click a source row (labels found in the code)
- **Needs:** a web-search answer (a question that triggers web sources)

## S9.29 Usage meter.

- **Expected:** A meter shows how much of the plan allowance is used (per window) with the reset time, readable by assistive tech.
- **Code:** done. Evidence present: apps/web/features/settings/sections/UsageSection.tsx:326; apps/web/lib/hooks/useManagedUsageSummary.ts:73; apps/web/app/settings/usage/page.tsx:6
- **Where to find it:** Account menu > Settings > Usage > Plan usage limits (labels found in the code)
- **Needs:** a paid account (a Free account sees Upgrade for more models and features instead)

## S9.30 Credit-balance card.

- **Expected:** The user sees their purchased credit balance in one place, next to a way to add credits.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/UsageSection.tsx:500 (quoted code not found in the file now); apps/web/lib/hooks/useManagedUsageSummary.ts:73; apps/web/features/settings/sections/BillingSection.tsx:988 (quoted code not found in the file now)
- **Where to find it:** Account menu > Settings > Usage > Credit balances (labels found in the code)
- **Needs:** a paid account (the card is hidden on Free plans and on contract-priced accounts)

## S9.31 Permission summary.

- **Expected:** One view states in plain language what the assistant or a connected app is allowed to do (scopes, autonomy, allowed sites or tools).
- **Code:** done. Evidence present: apps/web/features/connectors/components/ConnectorScopeList.tsx:49; apps/web/features/connectors/components/ConnectorScopeList.tsx:37; apps/web/features/connectors/components/ConnectorScopeList.tsx:74; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:1256
- **Where to find it:** Settings > Plugins > Connectors > click a connector that uses sign-in > Permissions requested (labels found in the code)
- **Needs:** a connector that uses OAuth permissions; an outside account (for example Google) to finish connecting

## S9.32 Approval card.

- **Expected:** When an action needs consent, an inline card names the action and offers approve and deny, and the choice resumes or stops the run.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:409; packages/ui/unified-chat/src/components/ToolCallCard.tsx:415; apps/web/features/chat/components/messages/MessageBubble.tsx:2678; apps/web/lib/hooks/useChatStream.ts:1676
- **Where to find it:** Settings > Capabilities > Tool approvals > Ask before every action, then in chat send a request that uses a tool (labels found in the code)
- **Needs:** a tool that asks for approval (the policy setting above must be on); a paid account may be needed for some tools

## S9.33 Integration connection card.

- **Expected:** Each integration shows a card with its connection state (connected, expired, not connected) and the action to connect or disconnect.
- **Code:** done. Evidence moved: packages/ui/ui/src/directory/ConnectorDetailView.tsx (text found, layout changed); packages/ui/ui/src/directory/ConnectorDetailView.tsx:323; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:686 (quoted code not found in the file now); packages/ui/ui/src/settings-modal/SettingsModal.tsx:2250
- **Where to find it:** Settings > Plugins > Connectors > click a connector (labels found in the code)
- **Needs:** an outside account for the connector (for example Google)

## S9.34 Capability-warning card.

- **Expected:** Before sending, a visible notice warns when the chosen model cannot handle something in the request (images, tools, attachments, context size).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCompatibilityNotice.tsx:21; apps/web/features/chat/components/Composer/ModelCompatibilityNotice.tsx:28; apps/web/features/chat/components/Composer/model-compatibility.ts:97; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1756
- **Where to find it:** Chat > choose a model that cannot read images (model picker under the message box) > attach an image > read the notice above the message box (labels found in the code)
- **Needs:** a file to upload (an image); a model that cannot read images in your list

## S9.35 Task-progress card.

- **Expected:** A running task shows a card with its current state and progress (steps done, latest action) that updates while it runs.
- **Code:** done. Evidence moved: apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:302 (quoted code not found in the file now); apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:787; apps/web/features/chat/pages/WebChatPage.tsx:7844
- **Where to find it:** Chat > start a task that runs several steps > open the Progress panel at the bottom of the chat (labels found in the code)
- **Needs:** a task that runs several steps (agent or work mode)

## S9.36 Interactive result widget.

- **Expected:** An answer can embed a widget the user operates in place (choices, map, app card), and the choice or state feeds back into the conversation.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:116; apps/web/features/chat/components/messages/MessageBubble.tsx:2020 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7725
- **Where to find it:** Chat > ask a question the assistant needs to clarify > pick options on the card > Send answers (labels found in the code)

## S9.37 Notification inbox.

- **Expected:** An inbox lists the user's notifications newest first, marks which are unread (visibly and for screen readers), and lets them open or mark them read.
- **Code:** done. Evidence present: apps/web/features/notifications/components/NotificationBell.tsx:74; apps/web/features/notifications/components/NotificationBell.tsx:95; apps/web/features/notifications/components/NotificationBell.tsx:103; apps/web/shared/components/layout/SidebarBrandRow.tsx:10
- **Where to find it:** Sidebar > the bell icon next to the app name > Notifications (labels found in the code)
- **Needs:** at least one notification (for example a finished scheduled run)

## S9.38 Keyboard-command palette.

- **Expected:** A keyboard shortcut opens a searchable list of commands and destinations; typing filters it and Enter runs the choice.
- **Code:** done. Evidence present: apps/web/shared/components/CommandPalette/CommandPaletteProvider.tsx:16; apps/web/shared/components/CommandPalette/CommandPalette.tsx:506; apps/web/shared/components/CommandPalette/CommandPalette.tsx:234; apps/web/app/AppRuntimeMounts.tsx:21
- **Where to find it:** Any signed-in screen > press Command+K (Ctrl+K on Windows or Linux) > type in the box Search chats and actions > press Return (labels found in the code)
