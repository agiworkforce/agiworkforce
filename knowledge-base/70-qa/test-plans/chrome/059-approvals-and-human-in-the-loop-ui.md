---
id: "PLAN-chrome-059"
type: "test-plan"
title: "Chrome · 59. Approvals and human-in-the-loop UI"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "59"
---
# Chrome · 59. Approvals and human-in-the-loop UI

24 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S59.01 One-action approval.

- **Expected:** When a single tool call needs approval, the user can approve or deny that one call and the run continues accordingly.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:489 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:1260
- **Where to find it:** Side panel > chat > approval card > Approve or Decline. During a browser task the same card shows Allow or Skip. (labels found in the code)
- **Needs:** a signed-in account and an approved site for a browser task

## S59.02 Batch approval.

- **Expected:** The user can approve or deny several pending tool calls of a run in one action.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. No batch control found. Searched apps/extension/src for approve all, decline all, allow all and batch; each pending call has only its own buttons in bubbles.ts and computerUsePanel.ts.
- **Needs:** a run with several pending tool calls

## S59.03 Per-session approval.

- **Expected:** The user can allow a tool for the rest of the current session so it stops asking until the session ends.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:1011; apps/extension/src/features/side-panel/bubbles.ts:1019; apps/extension/src/side_panel.ts:5543; apps/extension/src/side_panel.ts:13899 (quoted code not found in the file now); apps/extension/src/background.ts:4198 (quoted code not found in the file now); apps/extension/src/features/side-panel/computerUsePanel.ts:907
- **Where to find it:** Side panel > browser task > approval card > Allow for this task (chat cards use Allow for this chat). (labels found in the code)
- **Needs:** a browser task on an approved site

## S59.06 Per-domain permission.

- **Expected:** The user can allow or block specific websites/domains the agent may act on or fetch, and it is enforced.
- **Code:** done. Evidence present: apps/extension/src/features/options/site-allowlist.ts:34; apps/extension/src/features/computer-use/approvalPolicy.ts:353
- **Where to find it:** Extension settings > Permissions > Approved sites (Add or Remove for the current site). (labels found in the code)
- **Needs:** a website open in a tab

## S59.07 Persistent permission settings.

- **Expected:** Permission choices (policy and per-tool rules) persist across sessions and devices until changed.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/computerUsePanel.ts:613 (quoted code not found in the file now); apps/extension/src/features/options/site-allowlist.ts:34
- **Where to find it:** Extension settings > Permissions > Approved sites list. (labels found in the code)
- **Needs:** a website open in a tab

## S59.08 Permission-mode selector.

- **Expected:** The user can pick a permission mode (ask every time / auto for low risk / skip approvals) that governs how every tool runs.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/computerUsePanel.ts:607 (quoted code not found in the file now); apps/extension/src/features/computer-use/approvalPolicy.ts:353
- **Where to find it:** Side panel > the mode chip beside the + button in the composer > pick Ask first, Auto, Full access or YOLO. (labels found in the code)

## S59.09 Read-only mode.

- **Expected:** The user can switch the agent into a read-only mode in which write, send and execute tools are refused.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14829; apps/web/app/connectors/page.tsx:23; apps/web/features/connectors/components/ToolPermissionsPanel.tsx:179; apps/web/app/api/llm/v1/chat/completions/route.ts:847
- **Where to find it:** not found in the code. No read-only mode found. Searched apps/extension for read-only, readonly and read only; only unrelated hits (for example the card text This card is read-only in Chrome). The four modes in S59.08 have no read-only option.

## S59.10 Ask-before-writing mode.

- **Expected:** A mode lets reads run automatically but stops and asks before any write, send or execute action.
- **Code:** done. Evidence moved: apps/extension/src/background.ts:4200 (quoted code not found in the file now); apps/extension/src/features/computer-use/approvalPolicy.ts:169; apps/extension/src/background.ts:4198 (quoted code not found in the file now)
- **Where to find it:** Side panel > the mode chip beside the + button > Ask first. (labels found in the code)
- **Needs:** an approved site for a browser task

## S59.11 Automatic low-risk approval mode.

- **Expected:** A mode auto-approves low-risk actions (reads, searches) while riskier actions still ask.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/computerUsePanel.ts:607 (quoted code not found in the file now); apps/extension/src/features/computer-use/approvalPolicy.ts:408
- **Where to find it:** Side panel > the mode chip beside the + button > Auto. (labels found in the code)
- **Needs:** an approved site for a browser task

## S59.12 Approval summary.

- **Expected:** An approval request shows a plain summary of what the tool will do and why it needs approval.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:467 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:1260
- **Where to find it:** Side panel > browser task > approval card (title Approve action: followed by the tool name). (labels found in the code)
- **Needs:** an approved site for a browser task

## S59.13 Exact recipients.

- **Expected:** Before a send is approved, the approval names exactly who will receive it.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:926; packages/contracts/types/src/tool-approval-stakes.ts:129
- **Where to find it:** Side panel > chat > approval card for a send tool (the stakes list shows the recipient fields). (labels found in the code)
- **Needs:** a signed-in account and a send-capable connector

## S59.14 Exact destination.

- **Expected:** Before an outbound action is approved, the approval shows the exact destination (URL, host or target).
- **Code:** done. Evidence present: apps/extension/src/features/computer-use/describeAction.ts:106; apps/extension/src/features/side-panel/computerUsePanel.ts:891; apps/extension/src/features/computer-use/approvalPolicy.ts:353
- **Where to find it:** Side panel > browser task > approval card (description line shows the host or URL). (labels found in the code)
- **Needs:** an approved site for a browser task

## S59.15 Exact amount or purchase.

- **Expected:** Before a payment or purchase is approved, the approval shows the exact amount and what is bought.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:926; apps/extension/src/features/computer-use/approvalPolicy.ts:390; apps/extension/src/features/computer-use/agentLoop.ts:1617; apps/extension/src/features/computer-use/agentLoop.ts:1133
- **Where to find it:** Side panel > browser task > the agent reaches a checkout; the agent refuses with a message beginning Not done: this completes a purchase or payment. (labels found in the code)
- **Needs:** an approved shopping site

## S59.19 Allow action.

- **Expected:** The user can allow a pending action and it then runs.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:489 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:1260
- **Where to find it:** Side panel > chat > approval card > Approve (browser task cards use Allow). (labels found in the code)
- **Needs:** a signed-in account

## S59.20 Deny action.

- **Expected:** The user can deny a pending action; it does not run and the model is told it was denied.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:489 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:1260
- **Where to find it:** Side panel > chat > approval card > Decline (browser task cards use Skip). (labels found in the code)
- **Needs:** a signed-in account

## S59.22 Ask for an alternative.

- **Expected:** Instead of just denying, the user can tell the agent what to do instead, and the agent continues with that guidance.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:946; apps/extension/src/side_panel.ts:5642; apps/extension/src/side_panel.ts:5670; apps/extension/src/features/cloud-bridge/managedChatHandler.ts:1270; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:2135
- **Where to find it:** Side panel > chat > approval card > the text box Add guidance to steer the run (optional), typed before Approve or Decline. (labels found in the code)
- **Needs:** a signed-in account

## S59.23 Approval expiration.

- **Expected:** A pending approval expires after a set time, the UI shows it expired, and the action cannot run from it.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/computerUsePanel.ts:1127 (quoted code not found in the file now); apps/extension/src/features/computer-use/agentLoop.ts:624 (quoted code not found in the file now)
- **Where to find it:** Side panel > browser task > approval card left unanswered for 5 minutes. (labels found in the code)
- **Needs:** an approved site for a browser task; a wait of about 5 minutes

## S59.24 Approval history.

- **Expected:** The user can review a history of past approval requests and their decisions.
- **Code:** done. Evidence present: apps/extension/src/options.ts:1614; apps/extension/src/features/options/approval-history-section.ts:196; apps/extension/src/features/options/approval-history-section.ts:162
- **Where to find it:** Extension settings > Permissions > Approval history. (labels found in the code)
- **Needs:** a signed-in account with past approvals

## S59.25 Revoke saved permission.

- **Expected:** The user can revoke a saved "always allow" (or folder/site grant) so the action asks again.
- **Code:** done. Evidence present: apps/extension/src/options.ts:1453; apps/extension/src/features/options/site-allowlist.ts:34
- **Where to find it:** Extension settings > Permissions > Approved sites list > click Remove beside a site. (labels found in the code)
- **Needs:** a site already approved

## S59.26 Approval from another device.

- **Expected:** An approval raised on one device can be answered from another signed-in device, and the first device sees the result.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. No code found that lets a second device answer an approval. Searched the approval history and chat approval code; the only match was the history hint text Tool requests you allowed or denied in chats on every device.
- **Needs:** two signed-in devices

## S59.28 Stronger confirmation for sensitive operations.

- **Expected:** Sensitive or irreversible actions get a stronger confirmation than routine ones (warning, no permanent allow, re-ask).
- **Code:** done. Evidence present: apps/extension/src/features/computer-use/approvalPolicy.ts:358; apps/extension/src/features/side-panel/computerUsePanel.ts:891
- **Where to find it:** Side panel > chat > approval card for a high-risk tool (no Allow for this chat button; warning text shown). (labels found in the code)
- **Needs:** a signed-in account and a high-risk tool

## S59.29 User takeover.

- **Expected:** While the agent controls a screen or browser, the user can take over control and later hand it back.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/computerUsePanel.ts:1227; apps/extension/src/features/side-panel/computerUsePanel.ts:1234; apps/extension/src/features/computer-use/runOwnership.ts:120; apps/extension/src/background.ts:4491 (quoted code not found in the file now)
- **Where to find it:** Side panel > during a browser task, the button Take over (after pausing, the button Continue appears). (labels found in the code)
- **Needs:** an approved site for a browser task

## S59.30 Resume after user intervention.

- **Expected:** After the user intervenes (approves, answers a question, or hands control back), the same run resumes where it stopped.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:489 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:569 (quoted code not found in the file now)
- **Where to find it:** Side panel > browser task > Continue (after Take over). (labels found in the code)
- **Needs:** an approved site for a browser task

## S59.31 Action receipt and outcome display.

- **Expected:** After an approval decision the transcript shows what was decided and what happened (ran, result, or denied).
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:479 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:1260
- **Where to find it:** Side panel > browser task > transcript step titles Completed, Skipped, Not verified or Result, followed by the tool name. (labels found in the code)
- **Needs:** an approved site for a browser task
