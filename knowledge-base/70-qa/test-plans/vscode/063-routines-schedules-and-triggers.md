---
id: "PLAN-vscode-063"
type: "test-plan"
title: "VS Code · 63. Routines, schedules, and triggers"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "63"
---
# VS Code · 63. Routines, schedules, and triggers

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S63.19 Manual run.

- **Expected:** A "Run now" control starts the routine immediately and the run completes with a result.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:2583; apps/extension-vscode/src/features/schedules/scheduleActions.ts:150; apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now)
- **Where to find it:** AGI Code sidebar > More > Tasks > Schedules row, click the play icon tooltipped "Run now" (also in the Command Palette as "AGI Code: Run Schedule Now") (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with an active, enabled schedule

## S63.20 Next-run display.

- **Expected:** Each routine shows when it will next run.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/schedules/schedulePresentation.ts:70; apps/extension-vscode/src/features/schedules/schedulesTree.ts:33; apps/extension-vscode/src/core/commandSetup.ts:2563
- **Where to find it:** AGI Code sidebar > More > Tasks > Schedules (each row's description line) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one schedule

## S63.21 Last-run display.

- **Expected:** Each routine shows when it last ran and whether that run failed.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/schedules/schedulePresentation.ts:82; apps/extension-vscode/src/features/schedules/schedulesTree.ts:33; apps/extension-vscode/src/core/commandSetup.ts:2563
- **Where to find it:** AGI Code sidebar > More > Tasks > Schedules (each row's description line) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with a schedule that has run at least once, and ideally one whose last run failed

## S63.22 Run-history list.

- **Expected:** A list of a routine's past runs with status and time.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2588; apps/extension-vscode/src/features/schedules/scheduleActions.ts:211
- **Where to find it:** AGI Code sidebar > More > Tasks > Schedules row, click the history icon "Show recent runs" (also "AGI Code: Show Schedule Runs" in the Command Palette) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with a schedule that has past runs

## S63.23 Per-run results.

- **Expected:** Opening a run shows what that run produced (its output text), not just its status.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/schedules/scheduleActions.ts:73; apps/extension-vscode/src/features/schedules/scheduleActions.ts:241; apps/extension-vscode/src/features/schedules/schedulePresentation.ts:132; apps/extension-vscode/src/features/schedules/scheduleRunOutput.ts:28
- **Where to find it:** AGI Code sidebar > More > Tasks > Schedules row, click "Show recent runs", then pick a run in the list (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with a schedule that has a run with output

## S63.24 Enable/disable.

- **Expected:** A routine can be paused and resumed without deleting it.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2573; apps/extension-vscode/src/core/commandSetup.ts:2578; apps/extension-vscode/src/features/schedules/scheduleActions.ts:121
- **Where to find it:** AGI Code sidebar > More > Tasks > Schedules row, click the icon "Pause this schedule" or "Resume this schedule" (also "AGI Code: Pause Schedule" and "AGI Code: Resume Schedule" in the Command Palette) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with an active schedule

## S63.32 Required-approval behavior.

- **Expected:** When an unattended run needs approval for an action, it pauses and asks the user, and resumes once approved.
- **Code:** done. Evidence present: apps/web/lib/services/scheduled-agent-executor.ts:620; apps/web/lib/services/scheduled-agent-executor.ts:644; apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts:152
- **Where to find it:** AGI Code sidebar > More > Tasks > Schedules row, click "Show recent runs", then pick the run labelled "Waiting for approval" (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a schedule whose run has stopped to ask for a tool approval (produced by the server, not by a button in the app)

## S63.33 Missed-run explanation.

- **Expected:** When a scheduled occurrence is missed or skipped, the run history says so and why.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/schedules/schedulePresentation.ts:119; apps/extension-vscode/src/features/schedules/schedulePresentation.ts:154
- **Where to find it:** AGI Code sidebar > More > Tasks > Schedules row, click "Show recent runs" (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with a schedule that has missed or skipped a run (not something the app can create on demand)
