---
id: "PLAN-web-059"
type: "test-plan"
title: "Web · 59. Approvals and human-in-the-loop UI"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "59"
---
# Web · 59. Approvals and human-in-the-loop UI

27 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S59.01 One-action approval.

- **Expected:** When a single tool call needs approval, the user can approve or deny that one call and the run continues accordingly.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:415; apps/web/lib/hooks/useChatStream.ts:5513; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > send a message that makes the agent use a tool that needs approval > on the tool card, click Allow or Deny (labels found in the code)
- **Needs:** a Free account or a paid account that can use tools

## S59.02 Batch approval.

- **Expected:** The user can approve or deny several pending tool calls of a run in one action.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:899; apps/web/lib/services/cloud-agent-run-service.ts:1917
- **Where to find it:** not found in the code. Tasks page (packages/ui/unified-chat/src/components/tasks/TasksPage.tsx) has Approve and deny actions per run, not per call; the code does not show several calls approved in one click. Each request in the Approvals popover has its own Approve and Deny.
- **Needs:** two or more pending tool calls in one run

## S59.03 Per-session approval.

- **Expected:** The user can allow a tool for the rest of the current session so it stops asking until the session ends.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:428; apps/web/features/chat/components/messages/MessageBubble.tsx:2343; apps/web/features/chat/components/messages/MessageBubble.tsx:2373; apps/web/features/chat/components/messages/MessageBubble.tsx:2679
- **Where to find it:** Chat > send a request that needs a tool > on the tool card, click Allow for this chat (labels found in the code)
- **Needs:** a Free account or a paid account that can use tools

## S59.04 Per-application permission.

- **Expected:** The user can set allow/ask/deny per connected app (and per tool within it), and the runtime enforces it.
- **Code:** done. Evidence present: apps/web/features/connectors/components/ToolPermissionsPanel.tsx:76; apps/web/app/api/connectors/permissions/route.ts:61; apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts:71
- **Where to find it:** Connectors > choose a connector > tool permissions panel (heading text 'Control which tools this connector can run automatically.') (labels found in the code)
- **Needs:** a connected app (connector) on the account

## S59.06 Per-domain permission.

- **Expected:** The user can allow or block specific websites/domains the agent may act on or fetch, and it is enforced.
- **Code:** done. Evidence moved: apps/web/features/workspace-console/components/WorkspaceConnectorPolicy.tsx:296; apps/web/app/api/settings/organization/connector-policy/route.ts:138; apps/web/lib/services/connector-policy-service.ts:83; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1521; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6313; apps/web/lib/web-search/web-search-tool.ts:464; apps/web/lib/url-fetch/url-fetch-tool.ts:556; apps/web/lib/url-fetch/url-fetch-tool.ts:572; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2735; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:880; apps/web/lib/services/scheduled-agent-executor.ts:261 (quoted code not found in the file now); apps/web/app/api/voice/live/sessions/route.ts:518; apps/web/db/neon/0336_workspace_web_domain_policy.sql:26
- **Where to find it:** Workspace console (organization settings) > web domain policy section ('Allow site' and 'Block site' buttons) (labels found in the code)
- **Needs:** a workspace admin account in a workspace

## S59.07 Persistent permission settings.

- **Expected:** Permission choices (policy and per-tool rules) persist across sessions and devices until changed.
- **Code:** done. Evidence present: apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx:151; apps/web/app/api/llm/v1/chat/completions/lib/tool-approval-policy.ts:48; apps/web/app/api/connectors/permissions/route.ts:61
- **Earlier check in the running app:** UI_ONLY: E024 [UI_ONLY; settings controls]: Code execution, approval radios, and lockdown switch visible. Run actions without asking is selected but disabled; text says workspace enforcement asks every action. No permissions changed or enforcement tested.
- **Where to find it:** Settings > Capabilities > Tool approvals (radio group 'Default approval for tool actions') (labels found in the code)
- **Needs:** a signed-in account and a second device for the cross-device check

## S59.08 Permission-mode selector.

- **Expected:** The user can pick a permission mode (ask every time / auto for low risk / skip approvals) that governs how every tool runs.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5309; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4573 (quoted code not found in the file now); apps/web/lib/voice/live-voice-tools.ts:315; apps/web/lib/services/scheduled-agent-executor.ts:305
- **Earlier check in the running app:** UI_ONLY: E024 [UI_ONLY; settings controls]: Code execution, approval radios, and lockdown switch visible. Run actions without asking is selected but disabled; text says workspace enforcement asks every action. No permissions changed or enforcement tested. | E056 [UI_ONLY; mode choices]: Isolated, Trusted hosts and Full internet choices visible. Kept Isolated; no security setting changed and no network isolation enforcement claim.
- **Where to find it:** Settings > Capabilities > Tool approvals (radio group 'Default approval for tool actions') (labels found in the code)
- **Needs:** a signed-in account; 'Run actions without asking' may be disabled when the workspace requires asking every action

## S59.09 Read-only mode.

- **Expected:** The user can switch the agent into a read-only mode in which write, send and execute tools are refused.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/connector-tool-permissions.ts:82; apps/web/app/api/connectors/permissions/route.ts:80; apps/web/features/connectors/components/ToolPermissionsPanel.tsx:179; apps/web/public/openapi.json:5618
- **Earlier check in the running app:** UI_ONLY: E024 [UI_ONLY; settings controls]: Code execution, approval radios, and lockdown switch visible. Run actions without asking is selected but disabled; text says workspace enforcement asks every action. No permissions changed or enforcement tested.
- **Where to find it:** not found in the code. No read-only mode that refuses write, send and execute tools was found in the UI. The closest option, 'Run read-only actions without asking', still asks before writes. Searched the settings panels and tool-approval-policy.ts for a read-only refusal option.
- **Needs:** a Free account or a paid account

## S59.10 Ask-before-writing mode.

- **Expected:** A mode lets reads run automatically but stops and asks before any write, send or execute action.
- **Code:** done. Evidence present: apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx:151; apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts:1083; packages/contracts/types/src/tool-approval-policy.ts:61
- **Earlier check in the running app:** UI_ONLY: E024 [UI_ONLY; settings controls]: Code execution, approval radios, and lockdown switch visible. Run actions without asking is selected but disabled; text says workspace enforcement asks every action. No permissions changed or enforcement tested.
- **Where to find it:** Settings > Capabilities > Tool approvals > 'Run read-only actions without asking' (labels found in the code)
- **Needs:** a signed-in account that can use tools

## S59.11 Automatic low-risk approval mode.

- **Expected:** A mode auto-approves low-risk actions (reads, searches) while riskier actions still ask.
- **Code:** done. Evidence present: apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx:151; apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts:1083
- **Earlier check in the running app:** UI_ONLY: E024 [UI_ONLY; settings controls]: Code execution, approval radios, and lockdown switch visible. Run actions without asking is selected but disabled; text says workspace enforcement asks every action. No permissions changed or enforcement tested.
- **Where to find it:** Settings > Capabilities > Tool approvals > 'Run read-only actions without asking' (labels found in the code)
- **Needs:** a signed-in account that can use tools

## S59.12 Approval summary.

- **Expected:** An approval request shows a plain summary of what the tool will do and why it needs approval.
- **Code:** done. Evidence present: apps/web/features/chat/components/approvals/ApprovalInbox.tsx:209; packages/ui/unified-chat/src/components/ToolCallCard.tsx:409; apps/web/lib/hooks/useChatStream.ts:5513
- **Where to find it:** Top bar of the chat > 'Approvals' button > a request card; the tool card in the conversation shows the same summary (labels found in the code)
- **Needs:** a request that needs approval

## S59.13 Exact recipients.

- **Expected:** Before a send is approved, the approval names exactly who will receive it.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:302; packages/ui/unified-chat/src/components/ToolCallCard.tsx:446; packages/contracts/types/src/tool-approval-stakes.ts:129
- **Where to find it:** Chat > a request that sends a message or email > on the approval card, read the Request and detail rows (labels found in the code)
- **Needs:** a send-type tool connected to the account

## S59.14 Exact destination.

- **Expected:** Before an outbound action is approved, the approval shows the exact destination (URL, host or target).
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:473; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:1063; apps/web/lib/hooks/useChatStream.ts:5513
- **Where to find it:** Chat > a request that opens or sends to an outside destination > on the approval card, read the detail rows (labels found in the code)
- **Needs:** a request that reaches an outside site

## S59.15 Exact amount or purchase.

- **Expected:** Before a payment or purchase is approved, the approval shows the exact amount and what is bought.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:302; packages/contracts/types/src/tool-approval-stakes.ts:130
- **Where to find it:** not found in the code. The approval stakes code has a purchase entry, but no purchase tool was found to test it. The exact wording on screen was not read.
- **Needs:** a purchase-capable tool connected to the account

## S59.16 Exact command.

- **Expected:** Before a command runs, the approval shows the exact command line (and where it will run).
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:469; apps/web/lib/hooks/useChatStream.ts:5513
- **Where to find it:** Chat > a request that runs a command > on the approval card, read the Request block (labels found in the code)
- **Needs:** a tool that runs commands

## S59.17 Exact files or records affected.

- **Expected:** Before a write, the approval shows exactly which files or records will change.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ToolTimeline.tsx:477; packages/ui/unified-chat/src/components/ToolCallCard.tsx:466; apps/web/lib/hooks/useChatStream.ts:5513
- **Where to find it:** Chat > a request that writes a file > on the approval card, read the detail rows and the Request block (labels found in the code)
- **Needs:** a tool that writes files

## S59.18 Proposed-diff preview.

- **Expected:** Before a file edit is approved, the user sees the proposed diff.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:466; packages/ui/unified-chat/src/components/ToolCallCard.tsx:299; apps/web/lib/hooks/useChatStream.ts:5513
- **Where to find it:** Chat > a request that edits a file > on the approval card, read the Request block (diff view) (labels found in the code)
- **Needs:** a tool that edits files

## S59.19 Allow action.

- **Expected:** The user can allow a pending action and it then runs.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:415; apps/web/lib/hooks/useChatStream.ts:5513; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > send a request that needs a tool > on the approval card, click Allow (labels found in the code)
- **Needs:** a request that needs approval

## S59.20 Deny action.

- **Expected:** The user can deny a pending action; it does not run and the model is told it was denied.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:415; apps/web/lib/hooks/useChatStream.ts:5513; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566
- **Where to find it:** Chat > send a request that needs a tool > on the approval card, click Deny (labels found in the code)
- **Needs:** a request that needs approval

## S59.22 Ask for an alternative.

- **Expected:** Instead of just denying, the user can tell the agent what to do instead, and the agent continues with that guidance.
- **Code:** done. Evidence present: apps/web/features/chat/components/approvals/ApprovalInbox.tsx:238; apps/web/lib/hooks/useChatStream.ts (text found, layout changed)
- **Where to find it:** Top bar > 'Approvals' button > a request > text box 'Add guidance to steer the run (optional)', then Approve or Deny (labels found in the code)
- **Needs:** a request that needs approval

## S59.23 Approval expiration.

- **Expected:** A pending approval expires after a set time, the UI shows it expired, and the action cannot run from it.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:372; apps/web/lib/services/cloud-agent-run-service.ts:457; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:145
- **Where to find it:** Chat > a request that needs approval > leave it waiting until it expires; the card then shows 'This approval request expired or is no longer active.' (labels found in the code)
- **Needs:** a request that needs approval, and patience for the time limit

## S59.24 Approval history.

- **Expected:** The user can review a history of past approval requests and their decisions.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/approve/route.ts:631; apps/web/app/api/settings/approvals/route.ts:90; apps/web/features/settings/sections/CapabilitiesSection.tsx:219
- **Where to find it:** Settings > Capabilities > 'Approval history' (labels found in the code)
- **Needs:** a signed-in account with past approvals

## S59.25 Revoke saved permission.

- **Expected:** The user can revoke a saved "always allow" (or folder/site grant) so the action asks again.
- **Code:** done. Evidence present: apps/web/features/connectors/components/ToolPermissionsPanel.tsx:52; apps/web/app/api/connectors/permissions/route.ts:131
- **Where to find it:** Connectors > choose a connector > tool permissions panel > 'Reset all to default' > 'Reset permissions' (labels found in the code)
- **Needs:** a connected app with saved permission choices

## S59.26 Approval from another device.

- **Expected:** An approval raised on one device can be answered from another signed-in device, and the first device sees the result.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/tasks/TasksPage.tsx:899; apps/web/lib/services/cloud-agent-run-service.ts:1917
- **Where to find it:** Tasks page (run list) > a run waiting for approval; or the card text 'Waiting for [device]. Open the desktop app to continue.' (labels found in the code)
- **Needs:** two signed-in devices with the same account, plus a desktop app

## S59.28 Stronger confirmation for sensitive operations.

- **Expected:** Sensitive or irreversible actions get a stronger confirmation than routine ones (warning, no permanent allow, re-ask).
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/ToolCallCard.tsx:52 (quoted code not found in the file now); packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:974
- **Where to find it:** Chat > a sensitive request that needs approval > the approval card shows a high-risk notice and no 'Allow for this chat' button (some labels not found in the code; trust the screen)
- **Needs:** a request that triggers a high-risk approval

## S59.30 Resume after user intervention.

- **Expected:** After the user intervenes (approves, answers a question, or hands control back), the same run resumes where it stopped.
- **Code:** done. Evidence present: apps/web/lib/hooks/useChatStream.ts:5513; apps/web/app/api/llm/v1/chat/completions/approve/route.ts:566; packages/ui/unified-chat/src/components/ToolCallCard.tsx:415
- **Where to find it:** Chat > send a message that makes the assistant use a tool that needs approval > the tool card shows the text 'This tool requires approval before execution.' > click Allow (or Deny) (labels found in the code)
- **Needs:** a paid account or a Free account that can reach a tool needing approval

## S59.31 Action receipt and outcome display.

- **Expected:** After an approval decision the transcript shows what was decided and what happened (ran, result, or denied).
- **Code:** done. Evidence present: apps/web/lib/hooks/useChatStream.ts:5601; apps/web/features/chat/components/messages/ToolTimeline.tsx:490
- **Where to find it:** Chat > after Allow or Deny on a tool card > look at the tool step in the same assistant message (count line 'You denied 1 tool call' or 'N denied') (labels found in the code)
- **Needs:** a paid account or a Free account that can reach a tool needing approval
