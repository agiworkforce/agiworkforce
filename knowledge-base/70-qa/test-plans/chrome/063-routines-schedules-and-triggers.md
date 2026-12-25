---
id: "PLAN-chrome-063"
type: "test-plan"
title: "Chrome · 63. Routines, schedules, and triggers"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "63"
---
# Chrome · 63. Routines, schedules, and triggers

11 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S63.02 Create routine from a prompt.

- **Expected:** The user writes a prompt (instructions or a plain-language request) and a saved routine is created from it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:9205 (quoted code not found in the file now); apps/extension/src/side_panel.ts:9307 (quoted code not found in the file now); apps/extension/src/features/background/tasks.ts:216; apps/extension/src/features/background/tasks.ts:264
- **Where to find it:** Side panel: More > Shortcuts > Schedules > New schedule (labels found in the code)
- **Needs:** a signed-in AGI account

## S63.04 Routine name and description.

- **Expected:** A routine has a user-set name and an optional description, both editable.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/schedulesSection.ts:546; apps/extension/src/features/side-panel/schedulesSection.ts:711; apps/extension/src/features/side-panel/schedulesSection.ts:1207; apps/extension/src/features/cloud-bridge/schedulesClient.ts:309; apps/extension/src/side_panel.ts:13529 (quoted code not found in the file now); apps/extension/src/side_panel.ts:13598 (quoted code not found in the file now)
- **Where to find it:** Side panel: More > Shortcuts > Schedules > (routine row) Edit (labels found in the code)
- **Needs:** a signed-in AGI account and one saved routine

## S63.05 Prompt editor.

- **Expected:** A multi-line editor to write and later edit the routine's instructions.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:13538 (quoted code not found in the file now); apps/extension/src/side_panel.ts:13653 (quoted code not found in the file now); apps/extension/src/features/side-panel/schedulesSection.ts:1221
- **Where to find it:** Side panel: More > Shortcuts > Schedules > (routine row) Edit > Instructions (labels found in the code)
- **Needs:** a signed-in AGI account and one saved routine

## S63.12 Recurring schedule.

- **Expected:** A routine can repeat on a cadence (daily/weekly/monthly or similar) and fires on each occurrence.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:9235 (quoted code not found in the file now); apps/extension/src/side_panel.ts:9307 (quoted code not found in the file now); apps/extension/src/features/background/tasks.ts:190
- **Where to find it:** Side panel: More > Shortcuts > Schedules > New schedule > Repeat (labels found in the code)
- **Needs:** a signed-in AGI account; waiting past a scheduled time to see a run

## S63.19 Manual run.

- **Expected:** A "Run now" control starts the routine immediately and the run completes with a result.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/schedulesSection.ts:916; apps/extension/src/features/side-panel/schedulesSection.ts:1270; apps/extension/src/features/cloud-bridge/schedulesClient.ts:291; apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now)
- **Where to find it:** Side panel: More > Shortcuts > Schedules > (routine row) Run now (labels found in the code)
- **Needs:** a signed-in AGI account and one saved routine

## S63.20 Next-run display.

- **Expected:** Each routine shows when it will next run.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/schedulesSection.ts:882; apps/extension/src/side_panel.ts:8589 (quoted code not found in the file now); apps/extension/src/features/side-panel/schedulesSection.ts:1329
- **Where to find it:** Side panel: More > Shortcuts > Schedules > (routine row) (labels found in the code)
- **Needs:** a signed-in AGI account and one saved routine

## S63.21 Last-run display.

- **Expected:** Each routine shows when it last ran and whether that run failed.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/schedulesSection.ts:893
- **Where to find it:** Side panel: More > Shortcuts > Schedules > (routine row) (labels found in the code)
- **Needs:** a signed-in AGI account; a routine that has run (a failed run shows the error line)

## S63.23 Per-run results.

- **Expected:** Opening a run shows what that run produced (its output text), not just its status.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/schedulesSection.ts:1065; apps/extension/src/features/side-panel/schedulesSection.ts:722 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/schedulesClient.ts:362
- **Where to find it:** Side panel: More > Shortcuts > Schedules > (routine row) Runs (labels found in the code)
- **Needs:** a signed-in AGI account and a routine that has run at least once

## S63.24 Enable/disable.

- **Expected:** A routine can be paused and resumed without deleting it.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/schedulesSection.ts:905; apps/extension/src/features/side-panel/schedulesSection.ts:1195; apps/extension/src/side_panel.ts:10574 (quoted code not found in the file now)
- **Where to find it:** Side panel: More > Shortcuts > Schedules > (routine row) Pause (labels found in the code)
- **Needs:** a signed-in AGI account and one saved routine

## S63.27 Delete routine.

- **Expected:** A routine can be deleted, after a confirmation, and stops running.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/schedulesSection.ts:1001; apps/extension/src/features/side-panel/schedulesSection.ts:1240; apps/extension/src/features/cloud-bridge/schedulesClient.ts:297; apps/extension/src/side_panel.ts:15649 (quoted code not found in the file now)
- **Where to find it:** Side panel: More > Shortcuts > Schedules > (routine row) Delete (labels found in the code)
- **Needs:** a signed-in AGI account and one saved routine you can afford to delete

## S63.32 Required-approval behavior.

- **Expected:** When an unattended run needs approval for an action, it pauses and asks the user, and resumes once approved.
- **Code:** done. Evidence present: apps/web/lib/services/scheduled-agent-executor.ts:620; apps/web/lib/services/scheduled-agent-executor.ts:644; apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts:152
- **Where to find it:** Side panel: More > Shortcuts > Schedules > (routine row with a waiting run) (labels found in the code)
- **Needs:** a signed-in AGI account and a routine whose unattended run reaches a tool call that needs approval
