---
id: "PLAN-desktop-063"
type: "test-plan"
title: "Desktop · 63. Routines, schedules, and triggers"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "63"
---
# Desktop · 63. Routines, schedules, and triggers

27 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S63.01 Routine gallery.

- **Expected:** A browsable gallery of ready-made routines the user can start from at any time.
- **Code:** done. Evidence present: apps/desktop/src/features/schedules/DesktopCloudSchedules.tsx:928; apps/desktop/src/features/schedules/DesktopCloudSchedules.tsx:1031
- **Where to find it:** Scheduled > More ways to create a task (arrow next to New task) > Start from a template (labels found in the code)
- **Needs:** a plan that can create schedules (otherwise the button reads Upgrade plan); at least one saved routine, because the gallery only shows when the list is not empty

## S63.02 Create routine from a prompt.

- **Expected:** The user writes a prompt (instructions or a plain-language request) and a saved routine is created from it.
- **Code:** done. Evidence present: apps/web/features/schedules/components/SchedulesPage.tsx:1016; apps/web/features/schedules/components/ScheduleForm.tsx:208; apps/web/features/schedules/components/SchedulesPage.tsx:511; apps/web/app/api/schedules/route.ts:128
- **Where to find it:** Scheduled > New task (some labels not found in the code; trust the screen)
- **Needs:** a plan that can create schedules

## S63.03 Create routine from a completed task.

- **Expected:** From a finished task or chat turn, one action turns that work into a saved routine.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:4053; apps/web/features/schedules/components/SchedulesPage.tsx:824
- **Where to find it:** Chat > a finished reply's menu > Run this on a schedule (labels found in the code)
- **Needs:** a finished assistant reply in a chat

## S63.04 Routine name and description.

- **Expected:** A routine has a user-set name and an optional description, both editable.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:173; apps/web/features/schedules/components/ScheduleForm.tsx:189; apps/web/features/schedules/components/SchedulesPage.tsx:511; apps/web/app/api/schedules/route.ts:128
- **Where to find it:** Scheduled > New task > Schedule Name and Description (edit later with Scheduled > routine card > Edit Schedule) (some labels not found in the code; trust the screen)
- **Needs:** a plan that can create schedules

## S63.05 Prompt editor.

- **Expected:** A multi-line editor to write and later edit the routine's instructions.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:210; apps/web/features/schedules/components/ScheduleForm.tsx:215; apps/web/features/schedules/components/SchedulesPage.tsx:510; apps/web/app/api/schedules/[id]/route.ts:75
- **Where to find it:** Scheduled > New task > Task Instructions (later: routine card > Edit Schedule > Task Instructions) (path not confirmed in the code; trust the screen)
- **Needs:** a plan that can create schedules

## S63.06 Source selection.

- **Expected:** The user chooses which sources (project files, instructions, docs, web) a routine run may read.
- **Code:** done. Evidence moved: apps/desktop/electron/config.ts:39 (quoted code not found in the file now); packages/contracts/types/src/product-routes.ts:20; apps/web/app/chat/schedules/page.tsx:15; apps/web/features/schedules/components/ScheduleForm.tsx:731; apps/web/lib/services/scheduled-agent-executor.ts:1003
- **Where to find it:** Scheduled > New task > Sources (labels found in the code)
- **Needs:** a plan that can create schedules; a project with files if you want to test project files

## S63.08 Connector selection.

- **Expected:** Per routine, the user chooses which connectors/tools the run may use.
- **Code:** done. Evidence moved: apps/desktop/electron/config.ts:39 (quoted code not found in the file now); packages/contracts/types/src/product-routes.ts:20; apps/web/app/chat/schedules/page.tsx:15; apps/web/features/schedules/components/ScheduleAccessFields.tsx:55; apps/web/lib/services/scheduled-agent-executor.ts:363
- **Where to find it:** Scheduled > New task > Connectors (labels found in the code)
- **Needs:** a plan that can create schedules; connectors set up in the account to see choices

## S63.09 Agent selection.

- **Expected:** The user picks which agent (custom agent/persona) runs the routine.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:254; apps/web/lib/services/schedule-service.ts:1006
- **Where to find it:** Scheduled > New task > Run as agent (labels found in the code)
- **Needs:** a plan that can create schedules; at least one custom agent created to see choices beyond No agent

## S63.11 One-time schedule.

- **Expected:** A routine can be set to run once at a chosen future date and time.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:306; apps/web/features/schedules/components/ScheduleForm.tsx:325; apps/web/lib/services/schedule-service.ts:798; apps/web/app/api/schedules/route.ts:128
- **Where to find it:** Scheduled > New task > Frequency > One Time > Run At (some labels not found in the code; trust the screen)

## S63.12 Recurring schedule.

- **Expected:** A routine can repeat on a cadence (daily/weekly/monthly or similar) and fires on each occurrence.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:308; apps/web/lib/services/schedule-service.ts:807; apps/web/app/api/cron/run-schedules/route.ts:47
- **Where to find it:** Scheduled > New task > Frequency > Daily, Weekly or Monthly (some labels not found in the code; trust the screen)

## S63.13 Timezone control.

- **Expected:** The user sets the time zone a routine's times are interpreted in.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleForm.tsx:428 (quoted code not found in the file now); apps/web/lib/services/schedule-service.ts:716; apps/web/app/api/schedules/route.ts:128
- **Where to find it:** Scheduled > New task > Time Zone (path not confirmed in the code; trust the screen)

## S63.14 Advanced recurrence.

- **Expected:** Beyond simple daily/weekly, a routine accepts advanced recurrence (cron, intervals, iCalendar rules, run windows).
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:311; apps/web/features/schedules/components/ScheduleForm.tsx:312; apps/web/lib/services/schedule-service.ts:786; apps/web/app/api/schedules/route.ts:128
- **Where to find it:** Scheduled > New task > Frequency > Interval, Custom Cron or Recurrence Rule (path not confirmed in the code; trust the screen)

## S63.15 Event-trigger selection.

- **Expected:** A routine can be set to run when an external event happens (GitHub, Slack, Gmail, Calendar, webhook) and it runs when the event arrives.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleForm.tsx:313; apps/web/features/schedules/components/ScheduleTriggersPanel.tsx:397; apps/web/lib/triggers/trigger-fire.ts:135 (quoted code not found in the file now); apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now)
- **Where to find it:** Scheduled > New task > Frequency > When An Event Happens (some labels not found in the code; trust the screen)
- **Needs:** a connected account for the chosen service (for example GitHub or Gmail) to test a real event

## S63.16 Event filters.

- **Expected:** Event triggers can be narrowed (event types, account, field conditions, repeat suppression) so only matching events start the routine.
- **Code:** done. Evidence moved: apps/desktop/electron/config.ts:39 (quoted code not found in the file now); packages/contracts/types/src/product-routes.ts:20; apps/web/features/schedules/components/TriggerConditionsEditor.tsx:27; apps/web/features/schedules/components/ScheduleTriggersPanel.tsx:540
- **Where to find it:** Scheduled > New task > Frequency > When An Event Happens > Only when (labels found in the code)
- **Needs:** a connected event source to send real events

## S63.17 Webhook trigger.

- **Expected:** A routine gets a webhook URL (with a secret); a signed POST to it starts a run.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleTriggersPanel.tsx:91; apps/web/features/schedules/components/ScheduleTriggersPanel.tsx:252 (quoted code not found in the file now); apps/web/app/api/webhooks/connectors/[triggerId]/route.ts:66; apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now)
- **Where to find it:** Scheduled > New task > Frequency > When An Event Happens > Anything else (signed webhook) (labels found in the code)
- **Needs:** a terminal to send the POST; the signing secret from the panel

## S63.19 Manual run.

- **Expected:** A "Run now" control starts the routine immediately and the run completes with a result.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleCard.tsx:448; apps/web/features/schedules/components/SchedulesPage.tsx:639; apps/web/app/api/schedules/[id]/runs/route.ts:94; apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now); packages/platform/context-engine/src/manifest-store.ts:57
- **Where to find it:** Scheduled > routine card menu > Run now (labels found in the code)
- **Needs:** a saved routine; a routine that is finished or legacy shows Run now disabled

## S63.20 Next-run display.

- **Expected:** Each routine shows when it will next run.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleCard.tsx:209 (quoted code not found in the file now); apps/web/features/schedules/components/ScheduleCard.tsx:235 (quoted code not found in the file now); apps/web/app/api/schedules/route.ts:92
- **Where to find it:** Scheduled > routine card (next-run line) (labels found in the code)
- **Needs:** a routine that is active

## S63.21 Last-run display.

- **Expected:** Each routine shows when it last ran and whether that run failed.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleCard.tsx:243 (quoted code not found in the file now); apps/web/features/schedules/components/ScheduleCard.tsx:367; apps/web/app/api/schedules/route.ts:92
- **Where to find it:** Scheduled > routine card (Last run line) (labels found in the code)
- **Needs:** a routine that has run at least once; a failing run to see the error

## S63.22 Run-history list.

- **Expected:** A list of a routine's past runs with status and time.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:357; apps/web/features/schedules/components/ScheduleRunHistory.tsx:89; apps/web/features/schedules/components/SchedulesPage.tsx:554; apps/web/app/api/schedules/[id]/runs/route.ts:58
- **Where to find it:** Scheduled > routine card > Latest result (run history) (labels found in the code)
- **Needs:** a routine with past runs

## S63.23 Per-run results.

- **Expected:** Opening a run shows what that run produced (its output text), not just its status.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleRunHistory.tsx:73; apps/web/features/schedules/components/SchedulesPage.tsx:1497; apps/web/app/api/schedules/[id]/runs/route.ts:58; apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now)
- **Where to find it:** Scheduled > routine card > Latest result > a run (labels found in the code)
- **Needs:** a routine with a finished run that produced output

## S63.24 Enable/disable.

- **Expected:** A routine can be paused and resumed without deleting it.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:383; apps/web/features/schedules/components/SchedulesPage.tsx:532; apps/web/app/api/schedules/[id]/route.ts:110
- **Where to find it:** Scheduled > routine card > Pause (or Resume) (labels found in the code)
- **Needs:** a saved routine

## S63.26 Edit schedule.

- **Expected:** An existing routine's timing and settings can be edited and saved.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:404; apps/web/features/schedules/components/SchedulesPage.tsx:510; apps/web/app/api/schedules/[id]/route.ts:75
- **Where to find it:** Scheduled > routine card > Edit Schedule (path not confirmed in the code; trust the screen)
- **Needs:** a saved routine

## S63.27 Delete routine.

- **Expected:** A routine can be deleted, after a confirmation, and stops running.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:500; apps/web/features/schedules/components/SchedulesPage.tsx:1402; apps/web/features/schedules/components/SchedulesPage.tsx:726; apps/web/app/api/schedules/[id]/route.ts:91
- **Where to find it:** Scheduled > routine card menu > Delete (path not confirmed in the code; trust the screen)
- **Needs:** a saved routine; the deletion is permanent

## S63.29 Share routine template.

- **Expected:** A routine (or its template) can be shared so another person can create their own copy.
- **Code:** done. Evidence present: apps/desktop/src/features/schedules/DesktopCloudSchedules.tsx:709; apps/desktop/src/features/schedules/DesktopCloudSchedules.tsx:1283
- **Where to find it:** Scheduled > routine card > Share (link dialog Share “<routine name>”) (labels found in the code)
- **Needs:** a second account to open the link

## S63.31 Budget controls.

- **Expected:** Per routine, the user caps what it may spend (cost, credits, or number of runs).
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:763; apps/web/lib/services/schedule-service.ts:1585
- **Where to find it:** Scheduled > New task > Maximum Runs and Credit Cap (path not confirmed in the code; trust the screen)
- **Needs:** a plan that can create schedules

## S63.32 Required-approval behavior.

- **Expected:** When an unattended run needs approval for an action, it pauses and asks the user, and resumes once approved.
- **Code:** done. Evidence present: apps/web/lib/services/scheduled-agent-executor.ts:620; apps/web/lib/services/scheduled-agent-executor.ts:644; apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts:152
- **Where to find it:** Scheduled > (routine card) > Run History (clock icon) > run row shows "Waiting for your approval" with the approve and deny buttons (labels found in the code)
- **Needs:** a routine whose unattended run needs a tool approval (the tool's approval has to be triggered by the run)

## S63.33 Missed-run explanation.

- **Expected:** When a scheduled occurrence is missed or skipped, the run history says so and why.
- **Code:** done. Evidence present: apps/desktop/src/features/schedules/DesktopCloudSchedules.tsx:997; apps/desktop/src/features/schedules/DesktopCloudSchedules.tsx:1016
- **Where to find it:** Scheduled > (routine card) > Run History (clock icon) > run row shows "skipped" and a note such as "Skipped the run scheduled for ..." or "Ran late: scheduled for ..." (labels found in the code)
- **Needs:** a routine with a recurring schedule and a run that was actually missed (the tester cannot force this easily)
