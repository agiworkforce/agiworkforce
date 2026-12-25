---
id: "PLAN-vscode-010"
type: "test-plan"
title: "VS Code · 10. Modal and dialog inventory"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "10"
---
# VS Code · 10. Modal and dialog inventory

14 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S10.01 Create Project.

- **Expected:** A create-project dialog (or command) asks for a name and creates the project in the account.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2606; apps/extension-vscode/src/features/projects/projectActions.ts:460
- **Where to find it:** Command palette (Cmd+Shift+P) > "Code: New Project" (labels found in the code)
- **Needs:** a signed-in account

## S10.04 Duplicate resource.

- **Expected:** A duplicate action creates an independent copy of a conversation or project and says where the copy is.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1452; apps/extension-vscode/src/core/commandSetup.ts:1462
- **Where to find it:** Command palette (Cmd+Shift+P) > "Code: Fork Conversation" (labels found in the code)
- **Needs:** an existing developer session to copy

## S10.05 Archive confirmation.

- **Expected:** Archiving asks to confirm, or confirms afterwards with a way to undo, and says where archived items can be found.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1406; apps/extension-vscode/src/core/commandSetup.ts:1412
- **Where to find it:** Command palette (Cmd+Shift+P) > "Code: Archive Conversation" (labels found in the code)
- **Needs:** an existing developer session

## S10.06 Delete confirmation.

- **Expected:** Deleting asks for confirmation that names the item before anything is removed.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1431; apps/extension-vscode/src/core/commandSetup.ts:1441
- **Where to find it:** Command palette (Cmd+Shift+P) > "Code: Archive Conversation" (labels found in the code)
- **Needs:** an existing developer session

## S10.07 Permanent-delete confirmation.

- **Expected:** An irreversible delete says plainly that it cannot be undone and needs an explicit second confirmation.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1435; apps/extension-vscode/src/core/commandSetup.ts:1441
- **Where to find it:** Command palette (Cmd+Shift+P) > "Code: Permanently Delete Conversation" (labels found in the code)
- **Needs:** an existing developer session you can afford to lose in a test

## S10.17 Upload from device.

- **Expected:** Choosing upload opens the device file chooser and the picked files attach to the message.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3200; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2171; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6601
- **Where to find it:** Chat: the + button in the message box > "Attach workspace files" (labels found in the code)
- **Needs:** a file to upload and a trusted workspace (the picker does nothing in an untrusted one)

## S10.26 Model incompatibility warning.

- **Expected:** Switching to a model that cannot handle the conversation (images, tools, context) warns and asks before switching.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:347; apps/extension-vscode/src/core/commandSetup.ts:1359
- **Where to find it:** Command palette (Cmd+Shift+P) > "Code: Select Model" (labels found in the code)
- **Needs:** a conversation that uses tools or images, and a model without those capabilities in the list

## S10.27 Context-limit warning.

- **Expected:** As a conversation nears or passes the model's context limit, the user gets a clear warning with what to do (trim, compact, new chat).
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3564 (quoted code not found in the file now)
- **Where to find it:** Chat: the context counter ("x / y") near the message box; an inline notice appears above the message box at the warning level (labels found in the code)
- **Needs:** a long conversation that reaches the warning threshold

## S10.28 Usage-limit notice.

- **Expected:** When a usage limit is reached, the user sees which limit, when it resets, and what they can do.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4166; apps/extension-vscode/src/core/cloudUtilityErrorActions.ts:270; apps/extension-vscode/src/utils/api.ts:1544
- **Where to find it:** Chat: the usage banner or the error message in the chat when a usage limit is hit ("Managed Cloud quota exhausted" or "You have reached a usage limit on your account.") (labels found in the code)
- **Needs:** an account that has hit a usage limit (hard to reach in a test; a Free or near-limit account)

## S10.37 Folder-access permission.

- **Expected:** Before the assistant reads or writes a local folder, the user is asked to grant access to that folder.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7033; apps/extension-vscode/src/features/permissions/approvalScope.ts:21
- **Where to find it:** Sidebar AGI chat in an untrusted workspace > "Manage trust" (labels found in the code)
- **Needs:** an untrusted folder (a folder not yet trusted in VS Code)

## S10.38 Tool-action approval.

- **Expected:** When a tool action needs approval, a prompt shows the action and the user approves or denies that one call.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7033; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3398
- **Where to find it:** Chat: send a request that makes the agent run a shell command or edit a file; an approval card appears in the chat (labels found in the code)
- **Needs:** a trusted workspace and a model that can use tools

## S10.40 Remote-device pairing.

- **Expected:** A pairing dialog links a phone or another device to this machine by code or QR, bound to the signed-in account.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/remote-control/index.ts:156; apps/extension-vscode/src/features/remote-control/remoteControlService.ts:173 (quoted code not found in the file now)
- **Where to find it:** Command palette (Cmd+Shift+P) > "Code: Remote Control" (labels found in the code)
- **Needs:** a phone with the Mobile app signed in to the same account, and a signed-in desktop account

## S10.45 Feedback submission.

- **Expected:** A feedback dialog, reachable product-wide, sends the user's message to the team's feedback store.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/feedback/submitFeedback.ts:30
- **Where to find it:** Command palette (Cmd+Shift+P) > "Code: Send Feedback" (labels found in the code)
- **Needs:** a signed-in account (feedback is refused when signed out)

## S10.46 Diagnostic-sharing consent.

- **Expected:** Before diagnostics or crash reports leave the device, the user is told what is included and chooses (or sets a preference that is honoured).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1969
- **Where to find it:** Command palette (Cmd+Shift+P) > "Code: Export Diagnostics" (labels found in the code)
- **Needs:** a signed-in account
