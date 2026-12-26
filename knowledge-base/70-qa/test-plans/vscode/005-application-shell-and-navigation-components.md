---
id: "PLAN-vscode-005"
type: "test-plan"
title: "VS Code · 5. Application shell and navigation components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "5"
---
# VS Code · 5. Application shell and navigation components

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S5.01 Application header.

- **Expected:** A persistent top header shows where the user is (brand/conversation title) and the primary actions for the current view.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2910; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6571
- **Where to find it:** Sidebar header at the top of the AGI Code panel: the name of the chat (or "Chat"), then the buttons Chats, New chat and More and the account button; Open Settings (gear) stands above them in the title bar of the view (labels found in the code)

## S5.07 Sidebar search input.

- **Expected:** The navigation sidebar has a search entry that filters or searches conversations.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3044; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6206
- **Where to find it:** Chats (clock icon in the header) > Search chats (labels found in the code)
- **Needs:** a few saved sessions in this workspace

## S5.08 New-chat action.

- **Expected:** A persistent New chat action starts a fresh conversation from anywhere in the shell.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2934; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6571
- **Where to find it:** Header "+" button, title "New chat" (labels found in the code)

## S5.10 Recent-item section.

- **Expected:** Navigation shows a list of recent conversations that open on selection.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2928; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6344
- **Where to find it:** Start screen of an empty chat > "Recent chats" section (labels found in the code)
- **Needs:** at least one saved conversation

## S5.13 Conversation row.

- **Expected:** Each conversation row shows its title, indicates the active one, and opens the conversation.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6296; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6344
- **Where to find it:** Chats (clock icon in the header) > any session row (labels found in the code)
- **Needs:** at least two saved sessions

## S5.14 Project row.

- **Expected:** Navigation shows project rows that open the project (and expose its actions).
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2593; apps/extension-vscode/src/features/projects/projectsTree.ts:40
- **Where to find it:** More (...) > Projects, then pick a project row (labels found in the code)
- **Needs:** a project in the workspace

## S5.15 Task row.

- **Expected:** Background work/tasks appear as rows marked as tasks (distinct from chats) with their state, and open on selection.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2549; apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:59
- **Where to find it:** More (...) > Tasks, then the "Cloud tasks" section (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one cloud task

## S5.17 Running-task indicator.

- **Expected:** Navigation marks items whose task or response is still running, visually and for screen readers.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2549; apps/extension-vscode/src/features/cloud-tasks/cloudRunPresentation.ts:26
- **Where to find it:** More (...) > Tasks, then the "Working" group under "Cloud tasks" (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with a running cloud task

## S5.18 Needs-input indicator.

- **Expected:** Navigation marks items that are blocked waiting for the user (approval or input).
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2549; apps/extension-vscode/src/features/cloud-tasks/cloudRunPresentation.ts:32; apps/extension-vscode/src/features/cloud-tasks/cloudTasksTree.ts:60
- **Where to find it:** More (...) > Tasks, then the "Needs you" group (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with a cloud task that is waiting for approval or input

## S5.26 Global command palette.

- **Expected:** A global command palette (keyboard-invoked) searches and runs app commands and destinations.
- **Code:** done. Evidence moved: apps/extension-vscode/package.json:627 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2309 (quoted code not found in the file now)
- **Where to find it:** VS Code Command Palette, type "AGI Code:" (for example "AGI Code: Show Cloud Tasks") (labels found in the code)

## S5.27 Keyboard-shortcut help.

- **Expected:** A keyboard-shortcut help view lists the available shortcuts and is reachable from the app.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:1488; apps/extension-vscode/src/core/commandSetup.ts:1302
- **Where to find it:** More (...) > Help > Keyboard shortcuts (labels found in the code)

## S5.29 User/profile menu.

- **Expected:** A user/profile menu shows who is signed in and offers account actions (settings, plan, sign out).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2989; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2992
- **Where to find it:** More (...) menu, account block near the end ("Not signed in" or the account name) with "Sign in" or "Sign out" and "Account & usage"; "Settings" and "Help" stand above it in the same menu (labels found in the code)
- **Needs:** none (a signed-in account to see the name and plan)

## S5.30 Help menu.

- **Expected:** A help menu gathers help centre, support contact, feedback and shortcuts in one place.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/help/helpMenu.ts:13; apps/extension-vscode/src/features/surfaces/surfaceMenu.ts:55
- **Where to find it:** More (...) > Help, a list titled "AGI Code, Help" (labels found in the code)
- **Needs:** none; a browser for the web pages

## S5.31 Upgrade entry.

- **Expected:** A visible Upgrade entry in the shell takes an eligible user into the plan upgrade flow.
- **Code:** partial. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3150; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4229
- **Known to be unfinished:** Upgrade button opens web pricing, where checkout sits behind the beta_redemptions waitlist gate.
- **Where to find it:** Usage meter banner in the sidebar > "Upgrade" button (shown only in some usage states) (labels found in the code)
- **Needs:** an account whose usage meter shows the Upgrade button (I did not check which plan or state)

## S5.32 Connection-status indicator.

- **Expected:** A status indicator shows whether the app is connected to its backend/runtime and offers reconnect when not.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3122; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3614
- **Where to find it:** Status box under the panel header, shown when the developer runtime is not ready: "Try again" (also "Open setup" and "Get help") (labels found in the code)
- **Needs:** a state where the developer runtime is not ready (for example, no workspace folder)

## S5.38 Resource deep links.

- **Expected:** Each resource (conversation, project, task) has a stable link that opens it directly in the app.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/sessionReceipt.ts:83
- **Where to find it:** VS Code Command Palette > "AGI Code: Show Session Activity" > "Copy a link to this session" (labels found in the code)
- **Needs:** an open or started session
