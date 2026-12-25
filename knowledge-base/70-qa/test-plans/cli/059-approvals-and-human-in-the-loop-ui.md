---
id: "PLAN-cli-059"
type: "test-plan"
title: "CLI · 59. Approvals and human-in-the-loop UI"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "59"
---
# CLI · 59. Approvals and human-in-the-loop UI

28 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S59.01 One-action approval.

- **Expected:** When a single tool call needs approval, the user can approve or deny that one call and the run continues accordingly.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:81 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:1596
- **Where to find it:** agi, then ask the agent to create a file; the approval prompt (Tool Approval) appears in the chat (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.02 Batch approval.

- **Expected:** The user can approve or deny several pending tool calls of a run in one action.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/approval_overlay.rs:94; apps/cli/src/tui/widgets/approval_overlay.rs:767; apps/cli/src/tui/approval_broker.rs:401; apps/cli/src/tui/approval_broker.rs:196; apps/cli/src/tui/tui_app.rs:8416
- **Where to find it:** agi, then ask for several file changes in one request; the approval prompt has Allow All and Deny All (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.03 Per-session approval.

- **Expected:** The user can allow a tool for the rest of the current session so it stops asking until the session ends.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:81 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:1596
- **Where to find it:** agi, then at an approval prompt press s (Allow Session) (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.04 Per-application permission.

- **Expected:** The user can set allow/ask/deny per connected app (and per tool within it), and the runtime enforces it.
- **Code:** done. Evidence present: apps/cli/src/agent/tools.rs:77; apps/cli/src/platform/policy/engine.rs:350; apps/cli/src/platform/policy/engine.rs:327
- **Where to find it:** not found in the code. No per-app allow, ask or deny screen was found. MCP tool rules (mcp__<server>__<tool>) are read from a policy.toml file (apps/cli/src/platform/policy/engine.rs lines 357 and 456-464); the in-app /permissions controls cover command prefixes and domain rules only.

## S59.05 Per-folder permission.

- **Expected:** The agent can touch only folders the user granted, and the user grants or revokes each folder.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5891
- **Where to find it:** agi, then type /add-dir <folder> and /remove-dir <folder> in the chat (labels found in the code)
- **Needs:** two test folders, one to grant and one not granted

## S59.06 Per-domain permission.

- **Expected:** The user can allow or block specific websites/domains the agent may act on or fetch, and it is enforced.
- **Code:** done. Evidence moved: apps/cli/src/permissions.rs:180; apps/cli/src/permissions.rs:135; apps/cli/src/features/exec/tools/mod.rs:1349; apps/cli/src/features/exec/tools/web/mod.rs:225; apps/cli/src/features/exec/tools/mod.rs:2274; apps/cli/src/repl/registry.rs:642 (quoted code not found in the file now)
- **Where to find it:** agi, then type /permissions deny domain:example.com in the chat (labels found in the code)
- **Needs:** an internet connection

## S59.07 Persistent permission settings.

- **Expected:** Permission choices (policy and per-tool rules) persist across sessions and devices until changed.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3638 (quoted code not found in the file now); apps/cli/src/permissions.rs:619
- **Where to find it:** agi, then type /permissions allow <command prefix> in the chat; check later with agi approvals list in a terminal (labels found in the code)

## S59.08 Permission-mode selector.

- **Expected:** The user can pick a permission mode (ask every time / auto for low risk / skip approvals) that governs how every tool runs.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:63; apps/cli/src/permissions.rs:307
- **Where to find it:** agi, then press Shift+Tab to cycle the permission modes (labels found in the code)

## S59.09 Read-only mode.

- **Expected:** The user can switch the agent into a read-only mode in which write, send and execute tools are refused.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:63; apps/cli/src/permissions.rs:307
- **Where to find it:** agi, then press Shift+Tab until the badge says Plan (labels found in the code)

## S59.10 Ask-before-writing mode.

- **Expected:** A mode lets reads run automatically but stops and asks before any write, send or execute action.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:63; apps/cli/src/features/exec/tools/mod.rs:500
- **Where to find it:** agi, in the Default mode (the badge says Default when agi starts) (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.11 Automatic low-risk approval mode.

- **Expected:** A mode auto-approves low-risk actions (reads, searches) while riskier actions still ask.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:63; apps/cli/src/features/exec/tools/mod.rs:500
- **Where to find it:** agi, then press Shift+Tab until the badge says Auto (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.12 Approval summary.

- **Expected:** An approval request shows a plain summary of what the tool will do and why it needs approval.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:1616; apps/cli/src/tui/tui_app.rs:1596
- **Where to find it:** agi, then ask for a change that needs approval and read the top of the Tool Approval prompt (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.13 Exact recipients.

- **Expected:** Before a send is approved, the approval names exactly who will receive it.
- **Code:** done. Evidence present: apps/cli/src/approval_details.rs:97; apps/cli/src/agent/tools.rs:151; apps/cli/src/models/managed_approvals.rs:137
- **Where to find it:** not found in the code. A recipients line is built from tool arguments (apps/cli/src/approval_details.rs line 97). The only send tool found in the CLI is send_message for agent teams (apps/cli/src/agent/tools.rs line 10); connector approvals are in apps/cli/src/models/managed_approvals.rs. No send prompt was confirmed in the UI.
- **Needs:** a connected app that can send a message

## S59.14 Exact destination.

- **Expected:** Before an outbound action is approved, the approval shows the exact destination (URL, host or target).
- **Code:** done. Evidence moved: apps/cli/src/features/exec/tools/mod.rs:1532; apps/cli/src/features/exec/tools/mod.rs:708 (quoted code not found in the file now)
- **Where to find it:** agi, then ask the agent to fetch a web page; the approval prompt shows the destination (labels found in the code)
- **Needs:** an internet connection, and a site not already allowed (a prompt appears only then)

## S59.15 Exact amount or purchase.

- **Expected:** Before a payment or purchase is approved, the approval shows the exact amount and what is bought.
- **Code:** done. Evidence present: apps/cli/src/approval_details.rs:99; apps/cli/src/approval_details.rs:100; apps/cli/src/agent/tools.rs:151
- **Where to find it:** not found in the code. No payment or purchase tool was found in apps/cli. Amount and What is bought lines are built from tool arguments in apps/cli/src/approval_details.rs lines 99-100, but no prompt that uses them was confirmed.

## S59.16 Exact command.

- **Expected:** Before a command runs, the approval shows the exact command line (and where it will run).
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/approval_overlay.rs:241; apps/cli/src/features/exec/tools/bash/mod.rs:619
- **Where to find it:** agi, then ask the agent to run a shell command; the approval prompt shows the command line (labels found in the code)
- **Needs:** a working AI sign-in or provider

## S59.17 Exact files or records affected.

- **Expected:** Before a write, the approval shows exactly which files or records will change.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:13 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:1596
- **Where to find it:** agi, then ask the agent to change a file; the approval prompt names the file (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.18 Proposed-diff preview.

- **Expected:** Before a file edit is approved, the user sees the proposed diff.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:12 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:1616
- **Where to find it:** agi, then ask the agent to edit a file that already has lines; the approval shows the change (labels found in the code)
- **Needs:** a working AI sign-in or provider

## S59.19 Allow action.

- **Expected:** The user can allow a pending action and it then runs.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:81 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:1596
- **Where to find it:** agi, then at an approval prompt press y (Yes) (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.20 Deny action.

- **Expected:** The user can deny a pending action; it does not run and the model is told it was denied.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:81 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:1596
- **Where to find it:** agi, then at an approval prompt press n (No) (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.22 Ask for an alternative.

- **Expected:** Instead of just denying, the user can tell the agent what to do instead, and the agent continues with that guidance.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/approval_overlay.rs:317; apps/cli/src/tui/widgets/approval_overlay.rs:367; apps/cli/src/tui/approval_broker.rs:365; apps/cli/src/features/exec/tools/mod.rs:287; apps/cli/src/agent/chat.rs:3316
- **Where to find it:** agi, then at an approval prompt press Tab, type a note and press Enter (labels found in the code)
- **Needs:** a working AI sign-in or provider, and an empty test folder

## S59.23 Approval expiration.

- **Expected:** A pending approval expires after a set time, the UI shows it expired, and the action cannot run from it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:38; apps/cli/src/tui/tui_app.rs:8391; apps/cli/src/tui/tui_app.rs:8396
- **Where to find it:** agi, then leave an approval prompt unanswered for 10 minutes (labels found in the code)
- **Needs:** about 10 minutes of waiting and a pending approval

## S59.24 Approval history.

- **Expected:** The user can review a history of past approval requests and their decisions.
- **Code:** done. Evidence present: apps/cli/src/features/exec/tools/mod.rs:1880; apps/cli/src/lib.rs:5507
- **Where to find it:** a terminal, then agi approvals history (labels found in the code)

## S59.25 Revoke saved permission.

- **Expected:** The user can revoke a saved "always allow" (or folder/site grant) so the action asks again.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3638 (quoted code not found in the file now); apps/cli/src/permissions.rs:674
- **Where to find it:** agi, then type /permissions remove allow <command prefix> in the chat (labels found in the code)
- **Needs:** a saved rule to remove

## S59.26 Approval from another device.

- **Expected:** An approval raised on one device can be answered from another signed-in device, and the first device sees the result.
- **Code:** done. Evidence present: apps/cli/src/cloud/code_sessions.rs:125; apps/cli/src/lib.rs:2985
- **Where to find it:** a terminal, then agi code approvals for cloud Code sessions; the phone path is Remote Control (labels found in the code)
- **Needs:** two signed-in devices and a cloud Code session paused on an approval

## S59.28 Stronger confirmation for sensitive operations.

- **Expected:** Sensitive or irreversible actions get a stronger confirmation than routine ones (warning, no permanent allow, re-ask).
- **Code:** done. Evidence present: apps/cli/src/features/exec/tools/bash/mod.rs:687; apps/cli/src/features/exec/tools/mod.rs:879
- **Where to find it:** agi (start the app), then type a chat request that makes the agent run a shell command, such as "run sudo ls", and look at the approval prompt that opens (buttons: Yes, No, Allow Session, Always allow, Deny All, Allow All) (labels found in the code)
- **Needs:** a Free account or a paid account (no sign-in noted in code); a request that makes the agent run a shell command

## S59.30 Resume after user intervention.

- **Expected:** After the user intervenes (approves, answers a question, or hands control back), the same run resumes where it stopped.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:81 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:1596
- **Where to find it:** agi (start the app), then type a chat request that needs approval, such as "create a file named test.txt", then at the Tool Approval prompt choose Yes and watch the chat (labels found in the code)
- **Needs:** none beyond a request that triggers an approval prompt

## S59.31 Action receipt and outcome display.

- **Expected:** After an approval decision the transcript shows what was decided and what happened (ran, result, or denied).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7945; apps/cli/src/tui/tui_app.rs:1596
- **Where to find it:** agi (start the app), then type a chat request that needs approval, answer the Tool Approval prompt (Yes, No or Deny All), and read the transcript row for the tool (labels found in the code)
- **Needs:** none beyond a request that triggers an approval prompt
