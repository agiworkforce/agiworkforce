---
id: "PLAN-vscode-068"
type: "test-plan"
title: "VS Code · 68. Session continuity and remote-session product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "68"
---
# VS Code · 68. Session continuity and remote-session product

18 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S68.01 Shared session identifier across supported clients.

- **Expected:** One session identifier names the same coding session on every supported client.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:340
- **Where to find it:** no screen of its own. The Code line cites ChatStateManager.ts:340, which now holds the sendMessage type, not the identifier logic; the session identifier itself has no visible text.
- **Needs:** a second client signed in to the same account

## S68.02 Same conversation history.

- **Expected:** Opening the session on any client shows the same conversation history.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1365
- **Where to find it:** Chats icon in the sidebar header > Local tab > click a session row (labels found in the code)
- **Needs:** a second client (VS Code, CLI or desktop) signed in to the same account and the same workspace

## S68.03 Same active branch.

- **Expected:** Every client shows and works on the same active git branch for the session.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2488
- **Where to find it:** Chats icon in the sidebar header > Cloud tab > look at the branch line under a session row (labels found in the code)
- **Needs:** a cloud session that has a working branch, and a second client on the same account

## S68.04 Same repository association.

- **Expected:** Every client associates the session with the same repository.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2574
- **Where to find it:** Command palette > AGI Code: Continue in the Cloud > type a goal > review dialog line Repository: (labels found in the code)
- **Needs:** a folder with a GitHub git remote and a pushed branch

## S68.05 Same worktree association.

- **Expected:** Every client associates the session with the same git worktree.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/surfaces/sessionWorktrees.ts:14 (quoted code not found in the file now); apps/extension-vscode/src/features/surfaces/sessionWorktrees.ts:48 (quoted code not found in the file now)
- **Where to find it:** Command palette > AGI Code: Session Worktrees (labels found in the code)
- **Needs:** a git repository with at least one session worktree

## S68.06 Same model and instruction configuration.

- **Expected:** Every client runs the session with the same model and the same instruction files.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2625; apps/extension-vscode/src/features/cloud-tasks/cloudCodeSessions.ts:280
- **Where to find it:** no screen of its own. No screen was found that shows the instruction files a session uses.
- **Needs:** a folder with a GitHub git remote and a pushed branch

## S68.07 Same task plan and checkpoints.

- **Expected:** Every client shows the same task plan and the same checkpoints for the session.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1907 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6095 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3705
- **Where to find it:** Command palette > AGI Code: Checkpoints (labels found in the code)
- **Needs:** a session that already has at least one prompt

## S68.08 Same pending approvals.

- **Expected:** An approval pending in the session shows on every attached client and can be answered from any of them.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudCodeSessions.ts:280; apps/extension-vscode/src/features/cloud-tasks/cloudCodeSessions.ts:256
- **Where to find it:** Chats icon in the sidebar header > Cloud tab > click a session row > Approval required (labels found in the code)
- **Needs:** a cloud session with a pending approval, and a second client on the same account

## S68.09 Same tool activity.

- **Expected:** Tool activity of a running turn streams to every attached client.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudCodeSessions.ts:179
- **Where to find it:** no screen of its own. No separate view of tool activity was found in this app.
- **Needs:** a cloud session that is running a turn, and a second client on the same account

## S68.13 Transfer control between clients.

- **Expected:** The user hands control of a session from one client to another explicitly.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudCodeSessions.ts:303; apps/extension-vscode/src/features/cloud-tasks/cloudCodeSessions.ts:107; apps/extension-vscode/src/extension.ts:246
- **Where to find it:** Chats icon in the sidebar header > Cloud tab > click a session row > Continue here (labels found in the code)
- **Needs:** a cloud session on the same account

## S68.14 Continue local execution from mobile.

- **Expected:** From the phone, the user continues a coding session that runs on their local machine.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/remote-control/remoteControlService.ts:400; apps/extension-vscode/src/features/remote-control/remoteControlService.ts:403; apps/extension-vscode/src/features/remote-control/remoteControlService.ts:404
- **Where to find it:** Command Palette > AGI Code: Remote Control. Today the command only shows the note "Remote Control is coming soon."; a session of this window cannot be continued from a phone. (labels found in the code)

## S68.16 Move work to cloud through an explicit handoff.

- **Expected:** The user explicitly hands a local session over to cloud execution, seeing what moves.
- **Code:** partial. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6432; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1817; apps/extension-vscode/src/extension.ts:246
- **Known to be unfinished:** Continue in the Cloud now also sits in the Sessions sheet header on the Cloud tab (044fdca03). Session creation needs AGI_E2B_EXECUTION on in production.
- **Where to find it:** Chats icon in the sidebar header > Cloud tab > Continue in the cloud icon in the sheet header (labels found in the code)
- **Needs:** a folder with a GitHub git remote and a pushed branch, and a signed-in AGI account

## S68.17 Bring cloud results back to local workspace.

- **Expected:** Results of cloud work come back into the user's local workspace.
- **Code:** done. Evidence present: packages/contracts/types/src/cloud-task-handoff-uri.ts:54; packages/contracts/types/src/cloud-task-handoff-uri.ts:78; apps/extension-vscode/src/features/context-handoff/index.ts:87; apps/extension-vscode/src/features/context-handoff/index.ts:329
- **Where to find it:** Chats icon in the sidebar header > Cloud tab > click a session row > Bring the branch in (labels found in the code)
- **Needs:** a cloud session with a working branch on a GitHub repository, and a local folder with that repository open

## S68.18 File/environment transfer review.

- **Expected:** Before a transfer, the user reviews which files, context and environment will move.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/continueInCloud.ts:126; apps/extension-vscode/src/core/commandSetup.ts:600
- **Where to find it:** Command palette > AGI Code: Continue in the Cloud > type a goal > review dialog lines What moves and What stays here (labels found in the code)
- **Needs:** a folder with a GitHub git remote and a pushed branch

## S68.22 Device pairing.

- **Expected:** The user pairs a phone or another client with a machine so it can reach that machine's sessions.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/remote-control/remoteControlService.ts:154
- **Where to find it:** Command Palette > AGI Code: Remote Control. Today the command only shows the note "Remote Control is coming soon."; "Pair a phone" is not offered. (labels found in the code)

## S68.23 Pairing revocation.

- **Expected:** The user revokes a pairing from either side and it stops working at once.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/remote-control/index.ts:208; packages/platform/utils/src/remoteControl/remoteControlHost.ts:701; packages/platform/utils/src/remoteControl/remoteControlHost.ts:588
- **Where to find it:** Command Palette > AGI Code: Remote Control. Today the command only shows the note "Remote Control is coming soon."; no phone can be paired, so there is no pairing to revoke. Command Palette > AGI Code: Stop Remote Control is listed too and has nothing to stop. (labels found in the code)

## S68.26 Resume after reconnect.

- **Expected:** After a dropped connection, the client reconnects and resumes the same session state.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3048; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3035; apps/cli/src/app_server/developer_host.rs:3943
- **Where to find it:** no screen of its own. A phone cannot be connected today: AGI Code: Remote Control only shows the note "Remote Control is coming soon." The code to reconnect is in the remote control service, and taking up the same chat again is in ChatStateManager, which has no separate screen.

## S68.30 Cross-client activity notifications.

- **Expected:** Activity in a session (approval needed, turn done, failure) notifies the user on their other clients.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/sessionActivityAlert.ts:31; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:149 (quoted code not found in the file now); apps/extension-vscode/src/providers/chatEditorPanel.ts:137 (quoted code not found in the file now)
- **Where to find it:** VS Code notification (shown when the VS Code window is not focused): "AGI Code: Approval needed." and the summary, with the buttons Allow once, Deny and Open chat (labels found in the code)
- **Needs:** VS Code in the background and a session that can ask for approval
