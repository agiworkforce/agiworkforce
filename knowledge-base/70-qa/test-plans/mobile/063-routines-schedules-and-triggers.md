---
id: "PLAN-mobile-063"
type: "test-plan"
title: "Mobile · 63. Routines, schedules, and triggers"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "63"
---
# Mobile · 63. Routines, schedules, and triggers

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S63.01 Routine gallery.

- **Expected:** A browsable gallery of ready-made routines the user can start from at any time.
- **Code:** done. Evidence present: apps/mobile/app/(app)/schedules/index.tsx:396; apps/mobile/app/(app)/schedules/index.tsx:538
- **Where to find it:** Open menu > Schedules > scroll to the bottom > Try a template (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.02 Create routine from a prompt.

- **Expected:** The user writes a prompt (instructions or a plain-language request) and a saved routine is created from it.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/schedules/index.tsx:209 (quoted code not found in the file now); apps/mobile/src/features/schedules/components/QuickSchedule.tsx:71 (quoted code not found in the file now); apps/mobile/app/(app)/schedules/create.tsx:83 (quoted code not found in the file now); apps/mobile/src/features/schedules/service.ts:185
- **Where to find it:** Open menu > Schedules > Schedule a task box at the bottom > Continue scheduling task (arrow) > Create Schedule (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.05 Prompt editor.

- **Expected:** A multi-line editor to write and later edit the routine's instructions.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleForm.tsx:243; apps/mobile/src/features/schedules/components/ScheduleForm.tsx:250; apps/mobile/app/(app)/schedules/create.tsx:127; apps/mobile/src/features/schedules/service.ts:202
- **Where to find it:** Open menu > Schedules > + (Create schedule) > Prompt (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.11 One-time schedule.

- **Expected:** A routine can be set to run once at a chosen future date and time.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleForm.tsx:190; apps/mobile/src/features/schedules/policy.ts:4; apps/mobile/src/features/schedules/service.ts:185
- **Where to find it:** Open menu > Schedules > + (Create schedule) > Recurrence > Once > Date (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.12 Recurring schedule.

- **Expected:** A routine can repeat on a cadence (daily/weekly/monthly or similar) and fires on each occurrence.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleForm.tsx:285; apps/mobile/src/features/schedules/policy.ts:6; apps/mobile/src/features/schedules/service.ts:185
- **Where to find it:** Open menu > Schedules > + (Create schedule) > Recurrence > Daily, Weekly or Monthly (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.13 Timezone control.

- **Expected:** The user sets the time zone a routine's times are interpreted in.
- **Code:** done. Evidence moved: apps/mobile/src/features/schedules/components/ScheduleForm.tsx:264 (quoted code not found in the file now); apps/mobile/src/features/schedules/components/ScheduleForm.tsx:80; apps/mobile/src/features/schedules/service.ts:185
- **Where to find it:** Open menu > Schedules > + (Create schedule) > scroll down to Time zone (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.19 Manual run.

- **Expected:** A "Run now" control starts the routine immediately and the run completes with a result.
- **Code:** done. Evidence moved: apps/mobile/src/features/schedules/components/ScheduleCard.tsx:278 (quoted code not found in the file now); apps/mobile/src/features/schedules/components/ScheduleCard.tsx:190
- **Where to find it:** Open menu > Schedules > card's More actions (...) button > Run now (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on and a routine that is switched on

## S63.20 Next-run display.

- **Expected:** Each routine shows when it will next run.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleCard.tsx:342; apps/mobile/src/features/schedules/service.ts:148
- **Where to find it:** Open menu > Schedules > card, line Next run (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.21 Last-run display.

- **Expected:** Each routine shows when it last ran and whether that run failed.
- **Code:** done. Evidence moved: apps/mobile/src/features/schedules/components/ScheduleCard.tsx:238 (quoted code not found in the file now)
- **Where to find it:** Open menu > Schedules > card, line under the prompt (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on and a routine that has run at least once

## S63.22 Run-history list.

- **Expected:** A list of a routine's past runs with status and time.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleCard.tsx:381; apps/mobile/src/features/schedules/store.ts:393; apps/mobile/src/features/schedules/service.ts:246
- **Where to find it:** Open menu > Schedules > card > History > Run History (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on and a routine that has runs

## S63.23 Per-run results.

- **Expected:** Opening a run shows what that run produced (its output text), not just its status.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleRunHistory.tsx:219
- **Where to find it:** Open menu > Schedules > card > History > run row text (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on and a routine with a finished run that has output

## S63.24 Enable/disable.

- **Expected:** A routine can be paused and resumed without deleting it.
- **Code:** done. Evidence moved: apps/mobile/src/features/schedules/components/ScheduleCard.tsx:189 (quoted code not found in the file now); apps/mobile/src/features/schedules/store.ts:358; apps/mobile/src/features/schedules/service.ts:152 (quoted code not found in the file now)
- **Where to find it:** Open menu > Schedules > card switch (top right) or More actions (...) > Pause / Resume (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.26 Edit schedule.

- **Expected:** An existing routine's timing and settings can be edited and saved.
- **Code:** done. Evidence present: apps/mobile/app/(app)/schedules/index.tsx:149; apps/mobile/app/(app)/schedules/create.tsx:127; apps/mobile/src/features/schedules/service.ts:202
- **Where to find it:** Open menu > Schedules > tap the card (or More actions (...) > Edit) > Save Changes (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.27 Delete routine.

- **Expected:** A routine can be deleted, after a confirmation, and stops running.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/schedules/index.tsx:144 (quoted code not found in the file now); apps/mobile/src/features/schedules/store.ts:312; apps/mobile/src/features/schedules/service.ts:147 (quoted code not found in the file now)
- **Where to find it:** Open menu > Schedules > card's More actions (...) > Delete > Delete schedule? (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on

## S63.32 Required-approval behavior.

- **Expected:** When an unattended run needs approval for an action, it pauses and asks the user, and resumes once approved.
- **Code:** done. Evidence present: apps/web/lib/services/scheduled-agent-executor.ts:620; apps/web/lib/services/scheduled-agent-executor.ts:644; apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts:152
- **Where to find it:** Open menu > Schedules > card text Paused for your approval > History > Needs approval > Approve or Deny (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on and a scheduled run that is waiting for approval

## S63.33 Missed-run explanation.

- **Expected:** When a scheduled occurrence is missed or skipped, the run history says so and why.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/service.ts:142; apps/mobile/src/features/schedules/components/ScheduleRunHistory.tsx:215
- **Where to find it:** Open menu > Schedules > card > History > Run History row note (labels found in the code)
- **Needs:** a paid account (Premium or above) with AGI Cloud switched on and a routine whose run was missed or skipped by the server
