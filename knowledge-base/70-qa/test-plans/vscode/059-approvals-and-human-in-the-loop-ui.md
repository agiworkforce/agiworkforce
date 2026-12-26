---
id: "PLAN-vscode-059"
type: "test-plan"
title: "VS Code · 59. Approvals and human-in-the-loop UI"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "59"
---
# VS Code · 59. Approvals and human-in-the-loop UI

28 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S59.01 One-action approval.

- **Expected:** When a single tool call needs approval, the user can approve or deny that one call and the run continues accordingly.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7033; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** AGI Code panel (activity bar) > chat > the question above the message box > "Allow" or "Deny" (labels found in the code)
- **Needs:** An AGI account signed in, and a request that needs a permission in the mode Ask first.

## S59.02 Batch approval.

- **Expected:** The user can approve or deny several pending tool calls of a run in one action.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunApproval.ts:24; apps/extension-vscode/src/features/cloud-tasks/cloudRunApproval.ts:38
- **Where to find it:** Command Palette > "AGI Code: Show Cloud Tasks" > click a task row with the check icon (tooltip "Approve this run") (labels found in the code)
- **Needs:** Signed in to AGI Cloud, and a cloud task waiting on several pending tool calls.

## S59.03 Per-session approval.

- **Expected:** The user can allow a tool for the rest of the current session so it stops asking until the session ends.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7033; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2879 (quoted code not found in the file now)
- **Where to find it:** AGI Code panel > the question above the message box > the arrow beside "Allow" ("More ways to allow") > "Allow all edits in this chat" (labels found in the code)
- **Needs:** An AGI account signed in, and a request that triggers a tool approval.

## S59.04 Per-application permission.

- **Expected:** The user can set allow/ask/deny per connected app (and per tool within it), and the runtime enforces it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:1263; apps/cli/src/app_server/surfaces.rs:1382
- **Where to find it:** Command Palette > "AGI Code: Permissions" > "Add a rule" > "MCP server or tool" (labels found in the code)
- **Needs:** An MCP server connected to the agent.

## S59.05 Per-folder permission.

- **Expected:** The agent can touch only folders the user granted, and the user grants or revokes each folder.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:1288; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:1316
- **Where to find it:** Command Palette > "AGI Code: Permissions" > "Trusted folders" section (labels found in the code)
- **Needs:** At least one trusted folder already granted.

## S59.06 Per-domain permission.

- **Expected:** The user can allow or block specific websites/domains the agent may act on or fetch, and it is enforced.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:1263; apps/cli/src/app_server/surfaces.rs:1407
- **Where to find it:** Command Palette > "AGI Code: Permissions" > "Add a rule" > "Website" (labels found in the code)
- **Needs:** A request that makes the agent reach a website.

## S59.07 Persistent permission settings.

- **Expected:** Permission choices (policy and per-tool rules) persist across sessions and devices until changed.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3549 (quoted code not found in the file now); apps/cli/src/app_server/surfaces.rs:511
- **Where to find it:** Command Palette > "AGI Code: Permissions" (rules list) (labels found in the code)
- **Needs:** Nothing beyond an AGI account; a second device to check the cross-device part.

## S59.08 Permission-mode selector.

- **Expected:** The user can pick a permission mode (ask every time / auto for low risk / skip approvals) that governs how every tool runs.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3549 (quoted code not found in the file now); apps/cli/src/app_server/surfaces.rs:497
- **Where to find it:** AGI Code panel > mode button in the message box, or Command Palette > "AGI Code: Choose Agent Mode" (labels found in the code)
- **Needs:** An AGI account signed in.

## S59.09 Read-only mode.

- **Expected:** The user can switch the agent into a read-only mode in which write, send and execute tools are refused.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3549 (quoted code not found in the file now); apps/cli/src/app_server/surfaces.rs:497
- **Where to find it:** not found in the code. No read-only mode that refuses write, send and execute tools was found. The closest is Plan, described as "Plans first, changes nothing until you agree", which does not say sends or commands are refused.

## S59.10 Ask-before-writing mode.

- **Expected:** A mode lets reads run automatically but stops and asks before any write, send or execute action.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3549 (quoted code not found in the file now); apps/cli/src/app_server/surfaces.rs:497
- **Where to find it:** AGI Code panel > mode button in the message box > Ask first (labels found in the code)
- **Needs:** An AGI account signed in.

## S59.11 Automatic low-risk approval mode.

- **Expected:** A mode auto-approves low-risk actions (reads, searches) while riskier actions still ask.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3549 (quoted code not found in the file now); apps/cli/src/app_server/surfaces.rs:497
- **Where to find it:** AGI Code panel > mode button in the message box > Edit and run (labels found in the code)
- **Needs:** An AGI account signed in.

## S59.12 Approval summary.

- **Expected:** An approval request shows a plain summary of what the tool will do and why it needs approval.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6765; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** AGI Code panel > the question above the message box (its title, the change or command, and the line that says why AGI asks) (labels found in the code)
- **Needs:** An AGI account signed in, and a request that triggers a tool approval.

## S59.13 Exact recipients.

- **Expected:** Before a send is approved, the approval names exactly who will receive it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7101; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7106
- **Where to find it:** AGI Code panel > the question above the message box for a send action > "Sends to:" line (labels found in the code)
- **Needs:** A send-type connector tool and a request that uses it.

## S59.14 Exact destination.

- **Expected:** Before an outbound action is approved, the approval shows the exact destination (URL, host or target).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6770; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** AGI Code panel > the question above the message box (its title and the text under it) (labels found in the code)
- **Needs:** A request that makes an outbound call.

## S59.15 Exact amount or purchase.

- **Expected:** Before a payment or purchase is approved, the approval shows the exact amount and what is bought.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7101; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7110
- **Where to find it:** AGI Code panel > the question above the message box for a purchase > "Amount:" and "For:" lines (labels found in the code)
- **Needs:** A purchase-type connector tool and a request that uses it.

## S59.16 Exact command.

- **Expected:** Before a command runs, the approval shows the exact command line (and where it will run).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6770; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** AGI Code panel > the question above the message box for a command > the command under the title (labels found in the code)
- **Needs:** A request that runs a shell command.

## S59.17 Exact files or records affected.

- **Expected:** Before a write, the approval shows exactly which files or records will change.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6770; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** AGI Code panel > the question above the message box for a file write > the title with the file, its folder and counts, and the lines of the change (labels found in the code)
- **Needs:** A request that edits files.

## S59.18 Proposed-diff preview.

- **Expected:** Before a file edit is approved, the user sees the proposed diff.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:9160; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** AGI Code panel > the question above the message box for a file edit > the button "Open in the editor, where you can change it first" (labels found in the code)
- **Needs:** A file-edit request that produces a proposed change.

## S59.19 Allow action.

- **Expected:** The user can allow a pending action and it then runs.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7033; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** AGI Code panel > the question above the message box > "Allow" (labels found in the code)
- **Needs:** An AGI account signed in, and a request that triggers a tool approval.

## S59.20 Deny action.

- **Expected:** The user can deny a pending action; it does not run and the model is told it was denied.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7033; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** AGI Code panel > the question above the message box > "Deny" (labels found in the code)
- **Needs:** An AGI account signed in, and a request that triggers a tool approval.

## S59.22 Ask for an alternative.

- **Expected:** Instead of just denying, the user can tell the agent what to do instead, and the agent continues with that guidance.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7238; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1054 (quoted code not found in the file now)
- **Where to find it:** AGI Code panel > the question above the message box > type in the message box (labels found in the code)
- **Needs:** An AGI account signed in, and a request that triggers a tool approval.

## S59.23 Approval expiration.

- **Expected:** A pending approval expires after a set time, the UI shows it expired, and the action cannot run from it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1873 (quoted code not found in the file now); apps/cli/src/app_server/developer_host.rs:6968
- **Where to find it:** no screen of its own. The 10-minute timer is set in apps/cli/src/app_server/developer_host.rs (APPROVAL_TIMEOUT_SECONDS = 600). Whether a timeout reaches the chat as this text was not confirmed.
- **Needs:** A question left unanswered for the full wait.

## S59.24 Approval history.

- **Expected:** The user can review a history of past approval requests and their decisions.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/permissions/approvalHistory.ts:33
- **Where to find it:** Command Palette > "AGI Code: Show Approval History" (labels found in the code)
- **Needs:** Signed in to AGI Cloud, with some past approvals.

## S59.26 Approval from another device.

- **Expected:** An approval raised on one device can be answered from another signed-in device, and the first device sees the result.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/cloud-tasks/cloudRunApproval.ts:38; apps/extension-vscode/src/features/cloud-tasks/cloudRunApproval.ts:32
- **Where to find it:** Command Palette > "AGI Code: Show Cloud Tasks" > task row with the check icon (tooltip "Approve this run") (labels found in the code)
- **Needs:** Two devices signed in to AGI Cloud on the same account, and a cloud task waiting for approval.

## S59.27 Approval via notification.

- **Expected:** When an approval is needed the user is notified and can approve or deny directly from the notification.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/sessionActivityAlert.ts:43
- **Where to find it:** VS Code notification when an approval is needed (buttons "Allow once", "Deny", "Open chat") (labels found in the code)
- **Needs:** Two apps open (VS Code and another), and an AGI account signed in.

## S59.28 Stronger confirmation for sensitive operations.

- **Expected:** Sensitive or irreversible actions get a stronger confirmation than routine ones (warning, no permanent allow, re-ask).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/permissions/agentModeConsent.ts:16; apps/extension-vscode/src/features/permissions/agentModeConsent.ts:132
- **Where to find it:** Chat panel > a request that makes the agent do something serious that cannot be taken back > the question above the message box says "This cannot be undone." and has no arrow beside "Allow" (labels found in the code)
- **Needs:** a signed-in account and a workspace folder open in VS Code

## S59.30 Resume after user intervention.

- **Expected:** After the user intervenes (approves, answers a question, or hands control back), the same run resumes where it stopped.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7033; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** Chat panel > a request that needs a permission > "Allow" in the question above the message box > the same reply continues (labels found in the code)
- **Needs:** a signed-in account and a workspace folder open in VS Code

## S59.31 Action receipt and outcome display.

- **Expected:** After an approval decision the transcript shows what was decided and what happened (ran, result, or denied).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7039; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** Chat panel > the question above the message box > "Allow" or "Deny" > a line in the chat shows the decision ("Allowed once" or "Denied") and the tool result follows (labels found in the code)
- **Needs:** a signed-in account and a workspace folder open in VS Code
