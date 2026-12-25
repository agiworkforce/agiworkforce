---
id: "PLAN-mobile-042"
type: "test-plan"
title: "Mobile · 42. Proactive assistance, briefings, and reflection"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "42"
---
# Mobile · 42. Proactive assistance, briefings, and reflection

10 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S42.01 Daily briefing setup.

- **Expected:** The user sets up a recurring daily briefing that is generated and delivered to them.
- **Code:** done. Evidence moved: apps/mobile/src/features/schedules/templates.ts:22 (quoted code not found in the file now); apps/web/lib/services/scheduled-agent-executor.ts:926
- **Where to find it:** Side menu > Settings > Notifications > Daily brief (turn the switch on) (labels found in the code)
- **Needs:** A signed-in AGI Cloud account, on a plan that allows scheduled tasks.

## S42.04 Delivery time and timezone.

- **Expected:** The user sets the delivery time and timezone of the briefing.
- **Code:** done. Evidence moved: apps/mobile/src/features/schedules/components/ScheduleForm.tsx:264 (quoted code not found in the file now); apps/mobile/src/features/schedules/components/ScheduleForm.tsx:66; apps/mobile/src/features/schedules/service.ts:150 (quoted code not found in the file now)
- **Where to find it:** Side menu > Schedules > Create Schedule (form) > Preferred time and Time zone (labels found in the code)
- **Needs:** A signed-in AGI Cloud account, on a plan that allows scheduled tasks.

## S42.15 Pause briefings.

- **Expected:** The user can pause and resume briefings.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/schedules/index.tsx:165; apps/mobile/src/features/schedules/service.ts:150 (quoted code not found in the file now)
- **Where to find it:** Side menu > Schedules > (a schedule card) > switch on the card, or More actions > Pause / Resume (labels found in the code)
- **Needs:** A schedule already set up (for example Daily brief) on a signed-in AGI Cloud account.

## S42.16 Quiet hours.

- **Expected:** During quiet hours the product holds proactive notifications and nudges.
- **Code:** done. Evidence moved: apps/web/lib/services/push-notification-service.ts:190 (quoted code not found in the file now); apps/web/lib/services/quiet-hours-service.ts:77; apps/web/lib/jobs/job-handlers.ts:93 (quoted code not found in the file now)
- **Where to find it:** Side menu > Settings > General > Time and focus > Quiet hours > Enable quiet hours (labels found in the code)
- **Needs:** None for the setting. Holding push notifications needs a second device or push delivery, which the tester cannot see from the app.

## S42.17 Work-completion notifications.

- **Expected:** The user is notified when background work (a scheduled run or agent task) completes.
- **Code:** done. Evidence present: apps/mobile/stores/notificationPrefsStore.ts:118; apps/mobile/services/notifications.ts:101; apps/web/lib/services/schedule-notification-service.ts:173
- **Where to find it:** Side menu > Settings > Notifications > Scheduled tasks (and Task and approval updates) (labels found in the code)
- **Needs:** A phone that allows notifications for the app, and a schedule to run (or an agent task).

## S42.19 Personal usage reflection.

- **Expected:** The user can see a reflection on how they use the product.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/reflect.tsx:83; apps/mobile/src/features/reflect/service.ts:39; apps/web/app/api/reflect/route.ts:32
- **Where to find it:** Side menu > Settings > Customize > Reflect (shows the page titled Reflect, with range choices 30 days, 3 months, 6 months, 1 year) (labels found in the code)
- **Needs:** A signed-in AGI Cloud account. Reflect may ask for memory to be on (ReflectMemoryRequiredError).

## S42.21 Annual recap.

- **Expected:** The user can see a recap of their past year.
- **Code:** done. Evidence present: apps/mobile/src/features/reflect/service.ts:17; apps/mobile/app/(app)/settings/reflect.tsx:83; apps/mobile/src/features/reflect/service.ts:39; apps/web/app/api/reflect/route.ts:32
- **Where to find it:** Side menu > Settings > Customize > Reflect > 1 year (labels found in the code)
- **Needs:** A signed-in AGI Cloud account with enough chat history for the past year.

## S42.22 Break reminders.

- **Expected:** The product reminds the user to take a break after a chosen amount of use.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/notifications/TimeFocusReminder.tsx:55; apps/mobile/app/(app)/(tabs)/_layout.tsx:7
- **Where to find it:** Side menu > Settings > General > Time and focus > Break reminders (labels found in the code)
- **Needs:** None. Use the app for the full chosen time, or pick 30 minutes to shorten the test.

## S42.23 Time-and-focus settings.

- **Expected:** A Time & focus settings page holds break reminders and quiet hours.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/notifications/TimeFocusReminder.tsx:36; apps/mobile/src/features/settings/notifications/TimeFocusReminder.tsx:66; apps/web/lib/services/push-notification-service.ts:190 (quoted code not found in the file now)
- **Where to find it:** Side menu > Settings > General > Time and focus (labels found in the code)
- **Needs:** None.

## S42.25 Proactive-feature history and saved editions.

- **Expected:** Past briefings and proactive outputs are kept as a browsable history.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleCard.tsx:381; apps/mobile/src/features/schedules/components/ScheduleRunHistory.tsx:226
- **Where to find it:** Side menu > Schedules > Scheduled runs (header button); or on a schedule card, More actions > Show history (labels found in the code)
- **Needs:** A schedule that has already run at least once (use Run now on a schedule card).
