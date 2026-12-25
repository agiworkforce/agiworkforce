---
id: "PLAN-desktop-059"
type: "test-plan"
title: "Desktop · 59. Approvals and human-in-the-loop UI"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "59"
---
# Desktop · 59. Approvals and human-in-the-loop UI

29 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S59.01 One-action approval.

- **Expected:** When a single tool call needs approval, the user can approve or deny that one call and the run continues accordingly.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/ToolCallCard.tsx:415; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566; apps/desktop/electron/runtime/permissionManager.ts:292 (quoted code not found in the file now)
- **Where to find it:** Chat > a tool step that shows "This tool requires approval before execution." > Allow or Deny on that one card (labels found in the code)
- **Needs:** a connected app or the Ask before every action setting

## S59.02 Batch approval.

- **Expected:** The user can approve or deny several pending tool calls of a run in one action.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:899; apps/web/lib/services/cloud-agent-run-service.ts:1917
- **Where to find it:** Tasks page > a run under "Waiting for your approval" > Approve or Deny (one button decides every request in that run) (labels found in the code)
- **Needs:** a task run that asks for several approvals

## S59.03 Per-session approval.

- **Expected:** The user can allow a tool for the rest of the current session so it stops asking until the session ends.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:428; apps/web/features/chat/components/messages/MessageBubble.tsx:2343; apps/web/features/chat/components/messages/MessageBubble.tsx:2373; apps/web/features/chat/components/messages/MessageBubble.tsx:2679
- **Where to find it:** Chat > a tool step that shows "This tool requires approval before execution." > Allow for this chat (labels found in the code)
- **Needs:** a tool that asks for approval

## S59.04 Per-application permission.

- **Expected:** The user can set allow/ask/deny per connected app (and per tool within it), and the runtime enforces it.
- **Code:** done. Evidence present: apps/web/features/connectors/components/ToolPermissionsPanel.tsx:76; apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts:71
- **Where to find it:** Settings > Plugins > Connectors > (connector row) > Tool permissions > Allow, Ask or Deny for each tool or group (labels found in the code)
- **Needs:** a connected app with tools

## S59.05 Per-folder permission.

- **Expected:** The agent can touch only folders the user granted, and the user grants or revokes each folder.
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/LocalFolderAttachDialog.tsx:104; apps/desktop/electron/runtime/dispatcher.ts:2312
- **Where to find it:** Desktop app > chat composer > attach a local folder > "Attach from a local folder" dialog (grant); revoke under Settings > Desktop app > Permissions (labels found in the code)
- **Needs:** the Desktop app and a local folder

## S59.06 Per-domain permission.

- **Expected:** The user can allow or block specific websites/domains the agent may act on or fetch, and it is enforced.
- **Code:** partial. Evidence moved: apps/desktop/src/api/cloudApi.ts:884; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1521; apps/desktop/src-tauri/src/core/llm/server_tools.rs:207 (quoted code not found in the file now)
- **Known to be unfinished:** Desktop cloud chats send web_search and web_fetch to the server, so the workspace site rules bind them. BYOK and local desktop turns attach the provider's hosted web_search and web_fetch in the Tauri client (server_tools.rs), which does not read the workspace lists; the client would have to withhold hosted search or pass the lists as allowed_domains or blocked_domains. The native browser gate still asks per command and reads no site rule.
- **Where to find it:** Workspace console > Connectors > Websites > type a site in the field and click Allow site (owners and admins only) (labels found in the code)
- **Needs:** a workspace owner or admin account

## S59.07 Persistent permission settings.

- **Expected:** Permission choices (policy and per-tool rules) persist across sessions and devices until changed.
- **Code:** done. Evidence moved: apps/desktop/electron/runtime/permissionManager.ts:363; apps/desktop/electron/runtime/permissionManager.ts:292 (quoted code not found in the file now)
- **Where to find it:** Settings > Capabilities > Tool approvals > pick one option (labels found in the code)
- **Needs:** a signed-in account

## S59.08 Permission-mode selector.

- **Expected:** The user can pick a permission mode (ask every time / auto for low risk / skip approvals) that governs how every tool runs.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5309; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4573 (quoted code not found in the file now); apps/web/lib/voice/live-voice-tools.ts:315; apps/web/lib/services/scheduled-agent-executor.ts:305
- **Where to find it:** Settings > Capabilities > Tool approvals > radio buttons: Ask before every action, Run read-only actions without asking, Run actions without asking (labels found in the code)
- **Needs:** a Free or paid account; a tool that needs approval

## S59.09 Read-only mode.

- **Expected:** The user can switch the agent into a read-only mode in which write, send and execute tools are refused.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/connector-tool-permissions.ts:82; apps/web/app/api/connectors/permissions/route.ts:80; apps/web/features/connectors/components/ToolPermissionsPanel.tsx:179; apps/web/public/openapi.json:5618
- **Where to find it:** not found in the code. No single read-only mode that refuses writes was found in the UI; the nearest control is Settings > Plugins > Connectors > Tool permissions, where a whole write category can be set to Deny. Searched for read-only mode and read-only tools in ToolPermissionsPanel.tsx and tool-approval-policy.ts.
- **Needs:** a connected app with write tools

## S59.10 Ask-before-writing mode.

- **Expected:** A mode lets reads run automatically but stops and asks before any write, send or execute action.
- **Code:** done. Evidence present: apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx:151; apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts:1083
- **Where to find it:** Settings > Capabilities > Tool approvals > Run read-only actions without asking (labels found in the code)
- **Needs:** a connected app or a tool that writes

## S59.11 Automatic low-risk approval mode.

- **Expected:** A mode auto-approves low-risk actions (reads, searches) while riskier actions still ask.
- **Code:** done. Evidence present: apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx:151; apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts:1083
- **Where to find it:** Settings > Capabilities > Tool approvals > Run read-only actions without asking (labels found in the code)
- **Needs:** a tool that can read and one that can write

## S59.12 Approval summary.

- **Expected:** An approval request shows a plain summary of what the tool will do and why it needs approval.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:409; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > a tool step waiting for approval > the card and the Approvals button in the chat header (labels found in the code)
- **Needs:** a tool that asks for approval

## S59.13 Exact recipients.

- **Expected:** Before a send is approved, the approval names exactly who will receive it.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:302; packages/ui/unified-chat/src/components/ToolCallCard.tsx:446; packages/contracts/types/src/tool-approval-stakes.ts:129
- **Where to find it:** Chat > a send tool step (email, message or invite) waiting for approval > the card shows the recipient rows (labels found in the code)
- **Needs:** a connected messaging or email app

## S59.14 Exact destination.

- **Expected:** Before an outbound action is approved, the approval shows the exact destination (URL, host or target).
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:473; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > an outbound tool step waiting for approval > the card's parameters block (labels found in the code)
- **Needs:** a tool that sends data outside the app

## S59.15 Exact amount or purchase.

- **Expected:** Before a payment or purchase is approved, the approval shows the exact amount and what is bought.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:302; packages/contracts/types/src/tool-approval-stakes.ts:130
- **Where to find it:** Chat > a payment or purchase tool step waiting for approval > the card shows amount and item rows (labels found in the code)
- **Needs:** a connected payment or store app

## S59.16 Exact command.

- **Expected:** Before a command runs, the approval shows the exact command line (and where it will run).
- **Code:** done. Evidence present: apps/desktop/electron/runtime/dispatcher.ts:2017; apps/desktop/electron/runtime/dispatcher.ts:2071
- **Where to find it:** Desktop app > agent runs a local command > native dialog "Run a local command?" (labels found in the code)
- **Needs:** the Desktop app and a granted folder

## S59.17 Exact files or records affected.

- **Expected:** Before a write, the approval shows exactly which files or records will change.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ToolTimeline.tsx:477; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > a file-changing tool step waiting for approval > the card shows the file and its change (labels found in the code)
- **Needs:** a granted folder or a connected files app

## S59.18 Proposed-diff preview.

- **Expected:** Before a file edit is approved, the user sees the proposed diff.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:466; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > a file edit tool step waiting for approval > the card shows the diff block (labels found in the code)
- **Needs:** a file edit request

## S59.19 Allow action.

- **Expected:** The user can allow a pending action and it then runs.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:415; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > a tool step waiting for approval > Allow (labels found in the code)
- **Needs:** a tool that asks for approval

## S59.20 Deny action.

- **Expected:** The user can deny a pending action; it does not run and the model is told it was denied.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:415; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > a tool step waiting for approval > Deny (labels found in the code)
- **Needs:** a tool that asks for approval

## S59.22 Ask for an alternative.

- **Expected:** Instead of just denying, the user can tell the agent what to do instead, and the agent continues with that guidance.
- **Code:** done. Evidence present: apps/web/features/chat/components/approvals/ApprovalInbox.tsx:238; apps/web/lib/hooks/useChatStream.ts:5513
- **Where to find it:** Chat header > Approvals > pick a request > type in "Add guidance to steer the run (optional)" > Deny or Approve (labels found in the code)
- **Needs:** a tool that asks for approval

## S59.23 Approval expiration.

- **Expected:** A pending approval expires after a set time, the UI shows it expired, and the action cannot run from it.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:372; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:145
- **Where to find it:** Chat > an approval card whose run has ended > "This approval request expired or is no longer active." (labels found in the code)
- **Needs:** a request left unanswered until it expires

## S59.24 Approval history.

- **Expected:** The user can review a history of past approval requests and their decisions.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/approve/route.ts:631; apps/web/app/api/settings/approvals/route.ts:90; apps/web/features/settings/sections/CapabilitiesSection.tsx:219
- **Where to find it:** Settings > Capabilities > Approval history (labels found in the code)
- **Needs:** at least one past approval decision

## S59.25 Revoke saved permission.

- **Expected:** The user can revoke a saved "always allow" (or folder/site grant) so the action asks again.
- **Code:** done. Evidence present: apps/desktop/electron/runtime/dispatcher.ts:2316; apps/web/features/connectors/components/ToolPermissionsPanel.tsx:52
- **Where to find it:** Settings > Plugins > Connectors > (connector) > Tool permissions > Reset all to default; Desktop: Settings > Desktop app > General > Permissions > Remove or Ask again (labels found in the code)
- **Needs:** a saved always-allow permission

## S59.26 Approval from another device.

- **Expected:** An approval raised on one device can be answered from another signed-in device, and the first device sees the result.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:899; apps/web/lib/services/cloud-agent-run-service.ts:1917
- **Where to find it:** Second signed-in device > open the same chat > Approvals in the chat header (or Tasks > run "Waiting for your approval") (labels found in the code)
- **Needs:** two signed-in devices on the same account

## S59.28 Stronger confirmation for sensitive operations.

- **Expected:** Sensitive or irreversible actions get a stronger confirmation than routine ones (warning, no permanent allow, re-ask).
- **Code:** done. Evidence moved: apps/desktop/electron/runtime/permissionManager.ts:382; apps/desktop/electron/runtime/permissionManager.ts:292 (quoted code not found in the file now)
- **Where to find it:** Desktop app > ask AGI to run a shell command or control another app > the native window titled "Permission required" (its buttons are "Deny", "Allow this session", and "Never allow" for app control only). In the web chat, a high-risk tool card shows the notice and has no "Allow for this chat" button. (labels found in the code)
- **Needs:** a Desktop app and a run that asks for a high-impact permission; the tester cannot choose the trigger directly, so it may take a few tries

## S59.29 User takeover.

- **Expected:** While the agent controls a screen or browser, the user can take over control and later hand it back.
- **Code:** done. Evidence moved: packages/contracts/local-runtime/src/protocol.ts:126 (quoted code not found in the file now); apps/desktop/electron/runtime/computerUseSession.ts:275; apps/desktop/electron/runtime/computerUseSession.ts:357; apps/desktop/electron/runtime/computerUseSession.ts:369; apps/desktop/electron/main.ts:2658; apps/web/features/desktop-host/hooks/use-computer-use-resume.ts:29; apps/web/features/desktop-host/hooks/use-computer-use-resume.ts:39; apps/web/features/desktop-host/components/DesktopChatRunner.tsx:11
- **Where to find it:** Desktop app > File > Take Over Screen Control (also the bar "AGI is using your computer" with the "Take over" button; hand back with File > Hand Back Screen Control or "Hand back"). Computer use must be on in Settings > Computer use. (labels found in the code)
- **Needs:** a Desktop app, computer use turned on, and a task that uses the screen (a Mac with screen permission for the app)

## S59.30 Resume after user intervention.

- **Expected:** After the user intervenes (approves, answers a question, or hands control back), the same run resumes where it stopped.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:415; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > send a request that needs approval > click "Allow" on the tool card (the card text is "This tool requires approval before execution."). For computer use: "Hand back" in the Desktop bar sends a message that makes the run carry on. (labels found in the code)
- **Needs:** none for the approval card (a signed-in account where a tool needs approval); the computer-use hand-back needs the Desktop app and a paused computer-use run

## S59.31 Action receipt and outcome display.

- **Expected:** After an approval decision the transcript shows what was decided and what happened (ran, result, or denied).
- **Code:** done. Evidence present: apps/web/lib/hooks/useChatStream.ts:5601; apps/web/features/chat/components/messages/ToolTimeline.tsx:490
- **Where to find it:** Chat > send a request that needs approval > click "Allow" or "Deny" on the tool card > read the tool summary line in the chat (the timeline). (labels found in the code)
- **Needs:** none beyond a signed-in account where a tool needs approval
