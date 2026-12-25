---
id: "PLAN-mobile-059"
type: "test-plan"
title: "Mobile · 59. Approvals and human-in-the-loop UI"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "59"
---
# Mobile · 59. Approvals and human-in-the-loop UI

25 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S59.01 One-action approval.

- **Expected:** When a single tool call needs approval, the user can approve or deny that one call and the run continues accordingly.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:307 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** Chat > the tool call card in the transcript > Allow once or Deny (labels found in the code)
- **Needs:** a signed-in account that can use tools

## S59.02 Batch approval.

- **Expected:** The user can approve or deny several pending tool calls of a run in one action.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/CloudTasksScreen.tsx:840; apps/mobile/src/features/tasks/store.ts:330
- **Where to find it:** Drawer > Tasks > open a run labelled Waiting for your approval > Approve (labels found in the code)
- **Needs:** a Cloud task run paused for approval with several pending calls

## S59.03 Per-session approval.

- **Expected:** The user can allow a tool for the rest of the current session so it stops asking until the session ends.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:690 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:719 (quoted code not found in the file now)
- **Where to find it:** Chat > the tool call card > Allow for this chat (labels found in the code)
- **Needs:** a Cloud account with a tool that asks for approval

## S59.04 Per-application permission.

- **Expected:** The user can set allow/ask/deny per connected app (and per tool within it), and the runtime enforces it.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:278 (quoted code not found in the file now); apps/mobile/services/connectors.ts:173
- **Where to find it:** Settings > Customize > Connectors > open a connector > Tool permissions (labels found in the code)
- **Needs:** a Cloud account with a connected app

## S59.07 Persistent permission settings.

- **Expected:** Permission choices (policy and per-tool rules) persist across sessions and devices until changed.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/auto-approve.tsx:74; apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:278 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Capabilities > Action approvals (labels found in the code)
- **Needs:** a signed-in Cloud account; a second device for the cross-device check

## S59.08 Permission-mode selector.

- **Expected:** The user can pick a permission mode (ask every time / auto for low risk / skip approvals) that governs how every tool runs.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5309; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4573 (quoted code not found in the file now); apps/web/lib/voice/live-voice-tools.ts:315; apps/web/lib/services/scheduled-agent-executor.ts:305
- **Where to find it:** Settings > Customize > Capabilities > Action approvals (labels found in the code)
- **Needs:** a signed-in Cloud account

## S59.10 Ask-before-writing mode.

- **Expected:** A mode lets reads run automatically but stops and asks before any write, send or execute action.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/auto-approve.tsx:74; apps/mobile/app/(app)/settings/auto-approve.tsx:34 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Capabilities > Action approvals > Run read-only actions without asking (labels found in the code)
- **Needs:** a signed-in Cloud account with a tool that reads and one that writes

## S59.11 Automatic low-risk approval mode.

- **Expected:** A mode auto-approves low-risk actions (reads, searches) while riskier actions still ask.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/auto-approve.tsx:74; apps/mobile/app/(app)/settings/auto-approve.tsx:34 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Capabilities > Action approvals > Run read-only actions without asking (labels found in the code)
- **Needs:** a signed-in Cloud account

## S59.12 Approval summary.

- **Expected:** An approval request shows a plain summary of what the tool will do and why it needs approval.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:307 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** Chat > the tool call card (above the Allow once and Deny buttons) (labels found in the code)
- **Needs:** a signed-in Cloud account with a tool that asks for approval

## S59.13 Exact recipients.

- **Expected:** Before a send is approved, the approval names exactly who will receive it.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/CloudToolApprovalControls.tsx:207; apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:403; apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:526
- **Where to find it:** Chat > the approval card for a send (email, message or invite) > read the To row above Allow once (labels found in the code)
- **Needs:** a signed-in account with a send tool that needs approval

## S59.14 Exact destination.

- **Expected:** Before an outbound action is approved, the approval shows the exact destination (URL, host or target).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:382 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** Chat > the approval card for an outbound action > read the parameter rows above Allow once (labels found in the code)
- **Needs:** a signed-in account with a tool that reaches an outside service

## S59.15 Exact amount or purchase.

- **Expected:** Before a payment or purchase is approved, the approval shows the exact amount and what is bought.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/CloudToolApprovalControls.tsx:78; apps/mobile/src/features/chat/components/CloudToolApprovalControls.tsx:207
- **Where to find it:** Chat > the approval card for a payment or purchase > read the amount row above Allow once (labels found in the code)
- **Needs:** a signed-in account with a payment tool that needs approval

## S59.16 Exact command.

- **Expected:** Before a command runs, the approval shows the exact command line (and where it will run).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:382 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** Chat > the approval card for a command > read the parameter rows above Allow once (labels found in the code)
- **Needs:** a signed-in account with a command or code tool that needs approval

## S59.17 Exact files or records affected.

- **Expected:** Before a write, the approval shows exactly which files or records will change.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:382 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** Chat > the approval card for a write > read the parameter rows and any stakes above Allow once (labels found in the code)
- **Needs:** a signed-in account with a write tool that needs approval

## S59.18 Proposed-diff preview.

- **Expected:** Before a file edit is approved, the user sees the proposed diff.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/CloudToolApprovalControls.tsx:153 (quoted code not found in the file now); apps/mobile/src/features/chat/components/CloudToolApprovalControls.tsx:78
- **Where to find it:** Chat > the approval card for a file edit > the diff block above Allow once (labels found in the code)
- **Needs:** a signed-in account with a file edit tool that needs approval

## S59.19 Allow action.

- **Expected:** The user can allow a pending action and it then runs.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:307 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** Chat > the approval card > Allow once (labels found in the code)
- **Needs:** a signed-in Cloud account with a tool that asks for approval

## S59.20 Deny action.

- **Expected:** The user can deny a pending action; it does not run and the model is told it was denied.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:307 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** Chat > the approval card > Deny (labels found in the code)
- **Needs:** a signed-in Cloud account with a tool that asks for approval

## S59.22 Ask for an alternative.

- **Expected:** Instead of just denying, the user can tell the agent what to do instead, and the agent continues with that guidance.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/CloudToolApprovalControls.tsx:305; apps/mobile/stores/chat/chatExecutionStore.ts:743
- **Where to find it:** Chat > the approval card > Add guidance > type in the box > Allow once or Deny (labels found in the code)
- **Needs:** a signed-in Cloud account with a tool that asks for approval

## S59.23 Approval expiration.

- **Expected:** A pending approval expires after a set time, the UI shows it expired, and the action cannot run from it.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1431; apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. I did not find a fixed time limit in the code read; expiry looks tied to the turn no longer being live (isApprovalTurnLive in stores/chat/chatExecutionStore.ts). Unverified.
- **Needs:** a pending approval that is left unanswered

## S59.24 Approval history.

- **Expected:** The user can review a history of past approval requests and their decisions.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/auto-approve.tsx:82 (quoted code not found in the file now); apps/mobile/src/features/settings/tool-approvals/ApprovalHistory.tsx:46
- **Where to find it:** Settings > Customize > Capabilities > Action approvals > Approval history (labels found in the code)
- **Needs:** a signed-in Cloud account with past approvals

## S59.25 Revoke saved permission.

- **Expected:** The user can revoke a saved "always allow" (or folder/site grant) so the action asks again.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:302 (quoted code not found in the file now); apps/mobile/services/connectors.ts:180
- **Where to find it:** Settings > Customize > Connectors > open a connector > Tool permissions > reset a tool (labels found in the code)
- **Needs:** a Cloud account with a connector tool set to Allow or an always-allow grant

## S59.26 Approval from another device.

- **Expected:** An approval raised on one device can be answered from another signed-in device, and the first device sees the result.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/CloudTasksScreen.tsx:840; apps/mobile/src/features/tasks/store.ts:328
- **Where to find it:** Drawer > Tasks > open a run labelled Waiting for your approval > Approve (on a second device) (labels found in the code)
- **Needs:** two signed-in devices on the same account and a paused task

## S59.28 Stronger confirmation for sensitive operations.

- **Expected:** Sensitive or irreversible actions get a stronger confirmation than routine ones (warning, no permanent allow, re-ask).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/CloudToolApprovalControls.tsx:200; apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:526
- **Where to find it:** Chat > the approval card for a destructive tool > Always allow or Allow for this chat > confirmation dialog (labels found in the code)
- **Needs:** a signed-in account with a destructive tool that asks for approval

## S59.30 Resume after user intervention.

- **Expected:** After the user intervenes (approves, answers a question, or hands control back), the same run resumes where it stopped.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:307 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Resume behaviour is in apps/mobile/stores/chat/chatExecutionStore.ts; I did not trace it fully.
- **Needs:** a signed-in Cloud account with a multi-step task that asks for approval

## S59.31 Action receipt and outcome display.

- **Expected:** After an approval decision the transcript shows what was decided and what happened (ran, result, or denied).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:307 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2519 (quoted code not found in the file now)
- **Where to find it:** Chat > the approval card after a decision (the transcript row keeps the decision) (labels found in the code)
- **Needs:** a signed-in Cloud account with two approval requests
