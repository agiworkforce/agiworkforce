---
id: "PLAN-vscode-004"
type: "test-plan"
title: "VS Code · 4. Signed-in application destinations"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "4"
---
# VS Code · 4. Signed-in application destinations

20 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S4.01 New-chat home.

- **Expected:** Signed-in user lands on (or opens) an empty new-chat screen with a ready composer from which a new conversation starts.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3168; apps/extension-vscode/src/core/commandSetup.ts:1725
- **Where to find it:** AGI Code sidebar > New chat (+ button in the header, tooltip "New chat"); command palette: AGI Code: New Conversation (labels found in the code)
- **Needs:** a signed-in account

## S4.02 Existing conversation.

- **Expected:** Opening a past conversation (from the list or a link) shows its transcript and lets the user continue it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1243 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:1399
- **Where to find it:** AGI Code sidebar > Chats (history icon in the header) > click a session row; command palette: AGI Code: Open Conversation (labels found in the code)
- **Needs:** a signed-in account with at least one past session

## S4.03 Conversation search.

- **Expected:** A search destination where the user types a keyword, gets past conversations matching titles or message text, and opens one.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/trees/sessionPickers.ts:60; apps/cli/src/app_server/developer_host.rs:3578
- **Where to find it:** AGI Code sidebar > Chats (history icon) > Search chats box; also command palette: AGI Code: Show Sessions History (labels found in the code)
- **Needs:** a signed-in account with several past sessions

## S4.04 Archived conversations.

- **Expected:** A destination lists the user's archived conversations and lets them open, restore or delete them.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/trees/sessionPickers.ts:134
- **Where to find it:** AGI Code sidebar > Chats (history icon) > Archived sessions (archive icon); command palette: AGI Code: Archived Sessions (labels found in the code)
- **Needs:** a signed-in account with at least one archived session

## S4.06 Projects index.

- **Expected:** A Projects destination lists the user's projects and lets them open or create one.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:2593; apps/extension-vscode/src/features/surfaces/index.ts:270 (quoted code not found in the file now); apps/extension-vscode/src/features/projects/projectsTree.ts:87 (quoted code not found in the file now)
- **Where to find it:** AGI Code header > More (…) > Projects; command palette: AGI Code: Show Projects (labels found in the code)
- **Needs:** a signed-in account

## S4.07 Project overview.

- **Expected:** Opening a project shows its home: name, description/instructions summary, and entry points to its chats and files.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2603; apps/extension-vscode/src/features/projects/projectActions.ts:96; apps/extension-vscode/src/features/projects/projectActions.ts:182
- **Where to find it:** AGI Code header > More > Projects > click a project (labels found in the code)
- **Needs:** a signed-in account with at least one project

## S4.08 Project conversations.

- **Expected:** Within a project, a list of the project's conversations that open when selected.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectActions.ts:124; apps/extension-vscode/src/features/projects/projectActions.ts:246
- **Where to find it:** AGI Code header > More > Projects > click a project > "Recent conversations" section > click a conversation (labels found in the code)
- **Needs:** a signed-in account with a project that has conversations

## S4.10 Project instructions.

- **Expected:** A place to view and edit a project's instructions, which then apply to chats in that project.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1710; apps/extension-vscode/src/features/settings/SettingsPanel.ts:389
- **Where to find it:** AGI Code header > More > Projects > click a project > Edit > Instructions (labels found in the code)
- **Needs:** a signed-in account with a project

## S4.14 Active-task dashboard.

- **Expected:** A dashboard lists the user's active/running work tasks with their live status, filterable from finished ones.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2549; apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:59; apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:146
- **Where to find it:** AGI Code header > More > Tasks (labels found in the code)
- **Needs:** a signed-in account with cloud tasks

## S4.15 Task details and transcript.

- **Expected:** Opening one task shows its status, step-by-step activity/transcript, outputs, and any pending decision.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunDetail.ts:86; apps/extension-vscode/src/core/commandSetup.ts:2709
- **Where to find it:** AGI Code header > More > Tasks > click a cloud task row (labels found in the code)
- **Needs:** a signed-in account with a cloud task

## S4.16 Approvals inbox.

- **Expected:** An approvals inbox gathers every pending approval across the user's tasks and lets them approve or reject each.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:132 (quoted code not found in the file now); apps/extension-vscode/src/features/surfaces/treeQuickPick.ts:155
- **Where to find it:** AGI Code header > More > Tasks > "Needs you" group; approve or reject on the row, or open the task > Actions (labels found in the code)
- **Needs:** a signed-in account with a cloud task waiting for approval

## S4.18 Routine details.

- **Expected:** Opening one routine/schedule shows its configuration (prompt, cadence, next run) and its run history.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2588; apps/extension-vscode/src/features/schedules/scheduleActions.ts:211
- **Where to find it:** Command palette > AGI Code: Show Schedules; then hover a schedule row, or use its "Show recent runs" icon (labels found in the code)
- **Needs:** a signed-in account with at least one schedule

## S4.19 Coding-session home.

- **Expected:** A coding home lists the user's coding sessions and starts a new one on a repository or runtime.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/chatSetup.ts:62; apps/extension-vscode/src/core/commandSetup.ts:1243 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5386
- **Where to find it:** not found in the code. No dedicated coding-session home found. Closest: the Chats sheet with its Local and Cloud tabs plus the + New chat button (webviewContent.ts), and AGI Code: Session Worktrees > New session in a worktree (apps/extension-vscode/src/features/surfaces/sessionWorktrees.ts). Searched the app folder for a coding home, coding sessions and repository-start screens.
- **Needs:** a signed-in account

## S4.20 Coding-session workspace.

- **Expected:** A coding-session workspace shows the session transcript, file changes/diffs and a composer to steer the next turn.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3168; apps/extension-vscode/src/core/commandSetup.ts:1034; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5386
- **Where to find it:** AGI Code header > Chats > open a session row (the chat panel is the workspace) (labels found in the code)
- **Needs:** a signed-in account with a coding session that changed files

## S4.25 Artifact gallery.

- **Expected:** An artifact gallery lists the user's generated artifacts and opens any of them.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2638; apps/extension-vscode/src/features/artifacts/artifactsTree.ts:112
- **Where to find it:** AGI Code header > More > Artifacts; command palette: AGI Code: Show Artifacts (labels found in the code)
- **Needs:** a signed-in account with at least one artifact

## S4.35 Skills manager.

- **Expected:** A skills manager lists installed and available skills and lets the user install, enable/disable, author and remove them.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:245; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:295
- **Where to find it:** AGI Code header > More > Customize > Skills; also Settings > Integrations > Skills (labels found in the code)

## S4.36 Plugins manager.

- **Expected:** A plugins manager lists installed and available plugins and lets the user install, configure, update and remove them.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:503; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:360; apps/extension-vscode/src/integrations/localRuntimeClient.ts:2227
- **Where to find it:** AGI Code header > More > Customize > Plugins; also Settings > Integrations > Plugins (labels found in the code)
- **Needs:** a signed-in account to browse the marketplace

## S4.39 Usage dashboard.

- **Expected:** Judged by the account's plan. Paid plan: the usage destination shows each plan usage window as the percentage used with its reset time, plus recent usage history; purchased and bonus credits appear only as their own balance, and plan usage is never shown in credits or as an allowance (D-2026-12-01-09). Free plan: the usage screen or widget shows only the Upgrade action (or the paid-plan waitlist while checkout is closed), with no meters, balances, allowances or limit lines (R-05, D-2026-12-02-06); a limit notice still names when usage resets (D-2026-12-01-06). A Free build that sells nothing (Mobile v1) is judged against audit/decisions/open-questions.md item 14 once the founder settles it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:2144 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2361
- **Where to find it:** AGI Code header > More > Account & usage; command palette: AGI Code: Account & Usage (labels found in the code)
- **Needs:** a seeded Free account and a seeded paid account; run the steps once with each

## S4.41 Personal settings.

- **Expected:** A personal settings destination lets the signed-in user view and change their own preferences (profile, appearance, personalization, notifications) and saves them.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:740 (quoted code not found in the file now); apps/extension-vscode/src/features/settings/SettingsPanel.ts:363
- **Where to find it:** AGI Code header > More > Customize > Personalization; command palette: AGI Code: Personalization (labels found in the code)
- **Needs:** a signed-in account

## S4.44 Help and feedback.

- **Expected:** A help-and-feedback destination links to help/docs/status and lets the user send product feedback or a bug report from inside the product.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/help/helpMenu.ts:19; apps/extension-vscode/src/features/help/helpMenu.ts:24; apps/extension-vscode/src/features/help/helpMenu.ts:34; apps/extension-vscode/src/features/help/helpMenu.ts:40; apps/extension-vscode/src/features/feedback/submitFeedback.ts:27 (quoted code not found in the file now)
- **Where to find it:** AGI Code header > More > Help (labels found in the code)
- **Needs:** a signed-in account to send feedback
