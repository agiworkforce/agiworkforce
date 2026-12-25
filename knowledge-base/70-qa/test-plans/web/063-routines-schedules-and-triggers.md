---
id: "PLAN-web-063"
type: "test-plan"
title: "Web · 63. Routines, schedules, and triggers"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "63"
---
# Web · 63. Routines, schedules, and triggers

27 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S63.01 Routine gallery.

- **Expected:** A browsable gallery of ready-made routines the user can start from at any time.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/SchedulesPage.tsx:845 (quoted code not found in the file now); apps/web/features/schedules/components/SchedulesPage.tsx:1157
- **Where to find it:** Sidebar > Scheduled > More ways to create a task (chevron beside New task) > Start from a template (labels found in the code)
- **Needs:** a Premium or higher paid plan (the create controls are hidden otherwise) and at least one existing routine, because the gallery panel only shows when the list is not empty

## S63.02 Create routine from a prompt.

- **Expected:** The user writes a prompt (instructions or a plain-language request) and a saved routine is created from it.
- **Code:** done. Evidence present: apps/web/features/schedules/components/SchedulesPage.tsx:1016; apps/web/features/schedules/components/ScheduleForm.tsx:208; apps/web/features/schedules/components/SchedulesPage.tsx:511; apps/web/app/api/schedules/route.ts:128
- **Earlier check in the running app:** BLOCKED: E054 [BLOCKED; Basic plan required]: Schedules loaded no schedules yet; creation requires Basic or higher. No automation created.
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch, then fill Task Instructions and click Create Schedule (some labels not found in the code; trust the screen)
- **Needs:** a Premium or higher paid plan; a Free account sees Scheduled tasks are available on Premium and higher plans.

## S63.03 Create routine from a completed task.

- **Expected:** From a finished task or chat turn, one action turns that work into a saved routine.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:4053; apps/web/features/schedules/components/SchedulesPage.tsx:824
- **Where to find it:** Chat > an assistant reply's more-actions menu > Run this on a schedule (labels found in the code)
- **Needs:** a Premium or higher paid plan and a finished chat reply

## S63.04 Routine name and description.

- **Expected:** A routine has a user-set name and an optional description, both editable.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:173; apps/web/features/schedules/components/ScheduleForm.tsx:189; apps/web/features/schedules/components/SchedulesPage.tsx:511; apps/web/app/api/schedules/route.ts:128
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch (Schedule Name and Description fields); to edit later, Scheduled > Edit <routine name> (some labels not found in the code; trust the screen)
- **Needs:** a Premium or higher paid plan

## S63.05 Prompt editor.

- **Expected:** A multi-line editor to write and later edit the routine's instructions.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:210; apps/web/features/schedules/components/ScheduleForm.tsx:215; apps/web/features/schedules/components/SchedulesPage.tsx:510; apps/web/app/api/schedules/[id]/route.ts:75
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch (Task Instructions box); edit later with Scheduled > Edit <routine name> (path not confirmed in the code; trust the screen)
- **Needs:** a Premium or higher paid plan

## S63.06 Source selection.

- **Expected:** The user chooses which sources (project files, instructions, docs, web) a routine run may read.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleAccessFields.tsx:55; apps/web/features/schedules/components/ScheduleForm.tsx:731; apps/web/lib/services/scheduled-agent-executor.ts:1003
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch > Sources (labels found in the code)
- **Needs:** a Premium or higher paid plan; a project may be needed for project-file sources (the code passes a hasProject flag)

## S63.08 Connector selection.

- **Expected:** Per routine, the user chooses which connectors/tools the run may use.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleAccessFields.tsx:55; apps/web/lib/services/scheduled-agent-executor.ts:363
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch > Connectors (labels found in the code)
- **Needs:** a Premium or higher paid plan and at least one connected connector account to see options

## S63.09 Agent selection.

- **Expected:** The user picks which agent (custom agent/persona) runs the routine.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:254; apps/web/lib/services/schedule-service.ts:1006
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch > Run as agent (labels found in the code)
- **Needs:** a Premium or higher paid plan and at least one custom agent; the field appears only when agents exist

## S63.11 One-time schedule.

- **Expected:** A routine can be set to run once at a chosen future date and time.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:306; apps/web/features/schedules/components/ScheduleForm.tsx:325; apps/web/lib/services/schedule-service.ts:798; apps/web/app/api/schedules/route.ts:128
- **Earlier check in the running app:** BLOCKED: E054 [BLOCKED; Basic plan required]: Schedules loaded no schedules yet; creation requires Basic or higher. No automation created.
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch > Frequency > One Time, then Run At (some labels not found in the code; trust the screen)
- **Needs:** a Premium or higher paid plan

## S63.12 Recurring schedule.

- **Expected:** A routine can repeat on a cadence (daily/weekly/monthly or similar) and fires on each occurrence.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:308; apps/web/lib/services/schedule-service.ts:807; apps/web/app/api/cron/run-schedules/route.ts:47
- **Earlier check in the running app:** BLOCKED: E054 [BLOCKED; Basic plan required]: Schedules loaded no schedules yet; creation requires Basic or higher. No automation created.
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch > Frequency > Daily (or Weekly, Monthly, Interval) (some labels not found in the code; trust the screen)
- **Needs:** a Premium or higher paid plan; a long wait is needed to see a scheduled fire

## S63.13 Timezone control.

- **Expected:** The user sets the time zone a routine's times are interpreted in.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleForm.tsx:428 (quoted code not found in the file now); apps/web/lib/services/schedule-service.ts:716; apps/web/app/api/schedules/route.ts:128
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch > Time Zone (path not confirmed in the code; trust the screen)
- **Needs:** a Premium or higher paid plan

## S63.14 Advanced recurrence.

- **Expected:** Beyond simple daily/weekly, a routine accepts advanced recurrence (cron, intervals, iCalendar rules, run windows).
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:311; apps/web/features/schedules/components/ScheduleForm.tsx:312; apps/web/lib/services/schedule-service.ts:786; apps/web/app/api/schedules/route.ts:128
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch > Frequency > Custom Cron, Recurrence Rule or Interval; Only Run During is under When It May Run, And What Happens If It Fails (path not confirmed in the code; trust the screen)
- **Needs:** a Premium or higher paid plan

## S63.15 Event-trigger selection.

- **Expected:** A routine can be set to run when an external event happens (GitHub, Slack, Gmail, Calendar, webhook) and it runs when the event arrives.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleForm.tsx:313; apps/web/features/schedules/components/ScheduleTriggersPanel.tsx:397; apps/web/lib/triggers/trigger-fire.ts:135 (quoted code not found in the file now); apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Scheduled > routine card > History button (title Run History) > Triggers for <routine name> > Add trigger (some labels not found in the code; trust the screen)
- **Needs:** a Premium or higher paid plan, the matching connector account for the source, and an outside account for the event source

## S63.16 Event filters.

- **Expected:** Event triggers can be narrowed (event types, account, field conditions, repeat suppression) so only matching events start the routine.
- **Code:** done. Evidence present: apps/web/features/schedules/components/TriggerConditionsEditor.tsx:27; apps/web/features/schedules/components/ScheduleTriggersPanel.tsx:540
- **Where to find it:** Sidebar > Scheduled > routine card > History button > Triggers for <routine name> > Add trigger > Only when and Event types (labels found in the code)
- **Needs:** a Premium or higher paid plan and an event source connected to send events

## S63.17 Webhook trigger.

- **Expected:** A routine gets a webhook URL (with a secret); a signed POST to it starts a run.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleTriggersPanel.tsx:91; apps/web/features/schedules/components/ScheduleTriggersPanel.tsx:252 (quoted code not found in the file now); apps/web/app/api/webhooks/connectors/[triggerId]/route.ts:66; apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Scheduled > routine card > History button > Triggers for <routine name> > Add trigger > Anything else (signed webhook) (labels found in the code)
- **Needs:** a Premium or higher paid plan, a command-line tool or script that can sign a POST (the panel shows an openssl example)

## S63.19 Manual run.

- **Expected:** A "Run now" control starts the routine immediately and the run completes with a result.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleCard.tsx:448; apps/web/features/schedules/components/SchedulesPage.tsx:639; apps/web/app/api/schedules/[id]/runs/route.ts:94; apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now); packages/platform/context-engine/src/manifest-store.ts:57
- **Where to find it:** Sidebar > Scheduled > More actions for <routine name> > Run now (labels found in the code)
- **Needs:** a Premium or higher paid plan

## S63.20 Next-run display.

- **Expected:** Each routine shows when it will next run.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleCard.tsx:209 (quoted code not found in the file now); apps/web/features/schedules/components/ScheduleCard.tsx:235 (quoted code not found in the file now); apps/web/app/api/schedules/route.ts:92
- **Where to find it:** Sidebar > Scheduled > each routine card (Next Run row) (path not confirmed in the code; trust the screen)
- **Needs:** a Premium or higher paid plan and a routine that has a future run

## S63.21 Last-run display.

- **Expected:** Each routine shows when it last ran and whether that run failed.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleCard.tsx:243 (quoted code not found in the file now); apps/web/features/schedules/components/ScheduleCard.tsx:367; apps/web/app/api/schedules/route.ts:92
- **Where to find it:** Sidebar > Scheduled > each routine card (Last Run row) (path not confirmed in the code; trust the screen)
- **Needs:** a Premium or higher paid plan and a routine that has run at least once, ideally one that failed

## S63.22 Run-history list.

- **Expected:** A list of a routine's past runs with status and time.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:357; apps/web/features/schedules/components/ScheduleRunHistory.tsx:89; apps/web/features/schedules/components/SchedulesPage.tsx:554; apps/web/app/api/schedules/[id]/runs/route.ts:58
- **Where to find it:** Sidebar > Scheduled > History button (title Run History) on a routine card (labels found in the code)
- **Needs:** a Premium or higher paid plan and a routine with past runs

## S63.23 Per-run results.

- **Expected:** Opening a run shows what that run produced (its output text), not just its status.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleRunHistory.tsx:73; apps/web/features/schedules/components/SchedulesPage.tsx:1497; apps/web/app/api/schedules/[id]/runs/route.ts:58; apps/web/lib/services/scheduled-agent-executor.ts:593 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Scheduled > History button > a run row > View Output (path not confirmed in the code; trust the screen)
- **Needs:** a Premium or higher paid plan and a run that produced output

## S63.24 Enable/disable.

- **Expected:** A routine can be paused and resumed without deleting it.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:383; apps/web/features/schedules/components/SchedulesPage.tsx:532; apps/web/app/api/schedules/[id]/route.ts:110
- **Where to find it:** Sidebar > Scheduled > the switch on a routine card (pause or resume) (labels found in the code)
- **Needs:** a Premium or higher paid plan

## S63.26 Edit schedule.

- **Expected:** An existing routine's timing and settings can be edited and saved.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:404; apps/web/features/schedules/components/SchedulesPage.tsx:510; apps/web/app/api/schedules/[id]/route.ts:75
- **Where to find it:** Sidebar > Scheduled > Edit <routine name> (pencil button, title Edit Schedule) (path not confirmed in the code; trust the screen)
- **Needs:** a Premium or higher paid plan and an existing routine

## S63.27 Delete routine.

- **Expected:** A routine can be deleted, after a confirmation, and stops running.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:500; apps/web/features/schedules/components/SchedulesPage.tsx:1402; apps/web/features/schedules/components/SchedulesPage.tsx:726; apps/web/app/api/schedules/[id]/route.ts:91
- **Where to find it:** Sidebar > Scheduled > More actions for <routine name> > Delete (some labels not found in the code; trust the screen)
- **Needs:** a Premium or higher paid plan and an existing routine

## S63.29 Share routine template.

- **Expected:** A routine (or its template) can be shared so another person can create their own copy.
- **Code:** done. Evidence present: apps/web/app/api/schedules/[id]/share/route.ts:49; apps/web/lib/services/schedule-share-service.ts:56; apps/web/features/schedules/components/SchedulesPage.tsx:759; apps/web/features/schedules/components/SharedSchedulePreview.tsx:54; apps/web/features/schedules/components/SchedulesPage.tsx:809
- **Where to find it:** Sidebar > Scheduled > More actions for <routine name> > Share (labels found in the code)
- **Needs:** a Premium or higher paid plan and a second account or private window to view the shared link

## S63.31 Budget controls.

- **Expected:** Per routine, the user caps what it may spend (cost, credits, or number of runs).
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleForm.tsx:763; apps/web/lib/services/schedule-service.ts:1585
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch > Execution Limits > Credit Cap (or Maximum Runs) (some labels not found in the code; trust the screen)
- **Needs:** a Premium or higher paid plan and enough credits to reach the cap

## S63.32 Required-approval behavior.

- **Expected:** When an unattended run needs approval for an action, it pauses and asks the user, and resumes once approved.
- **Code:** done. Evidence present: apps/web/lib/services/scheduled-agent-executor.ts:620; apps/web/lib/services/scheduled-agent-executor.ts:644; apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts:152
- **Where to find it:** Scheduled > (open a schedule's card) > Run History (the clock icon, title "Run History") > run row showing "Waiting for your approval" > Approve (labels found in the code)
- **Needs:** a schedule whose run needs a tool approval (for example one that uses a tool requiring approval)

## S63.33 Missed-run explanation.

- **Expected:** When a scheduled occurrence is missed or skipped, the run history says so and why.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleRunHistory.tsx:156; apps/web/lib/services/schedule-service.ts:2039
- **Where to find it:** Scheduled > (open a schedule's card) > Run History (the clock icon, title "Run History") > run row with the "skipped" status and a note above it (labels found in the code)
- **Needs:** a schedule that has a missed or skipped run (for example a schedule set to skip missed runs whose run was late)
