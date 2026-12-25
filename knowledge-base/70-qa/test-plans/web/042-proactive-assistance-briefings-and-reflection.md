---
id: "PLAN-web-042"
type: "test-plan"
title: "Web · 42. Proactive assistance, briefings, and reflection"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "42"
---
# Web · 42. Proactive assistance, briefings, and reflection

10 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S42.01 Daily briefing setup.

- **Expected:** The user sets up a recurring daily briefing that is generated and delivered to them.
- **Code:** done. Evidence present: packages/contracts/cloud-contracts/src/schedules.ts:850; apps/web/lib/services/scheduled-agent-executor.ts:926
- **Where to find it:** Sidebar > Scheduled > New task > (arrow button beside it) > Start from a template > Daily briefing (labels found in the code)
- **Needs:** A paid account (Scheduled tasks are available on Premium and higher plans). A Free account may see the page locked.

## S42.04 Delivery time and timezone.

- **Expected:** The user sets the delivery time and timezone of the briefing.
- **Code:** done. Evidence moved: apps/web/features/schedules/components/ScheduleForm.tsx:428 (quoted code not found in the file now); apps/web/features/schedules/components/ScheduleCard.tsx:245; apps/web/features/schedules/components/SchedulesPage.tsx:443
- **Where to find it:** Sidebar > Scheduled > New task > Create from scratch > Local Time and Time Zone fields (some labels not found in the code; trust the screen)
- **Needs:** A paid account (Premium or higher).

## S42.15 Pause briefings.

- **Expected:** The user can pause and resume briefings.
- **Code:** done. Evidence present: apps/web/features/schedules/components/ScheduleCard.tsx:385; apps/web/features/schedules/components/SchedulesPage.tsx:532
- **Where to find it:** Sidebar > Scheduled > the briefing's card > its on/off switch (labelled Pause or Resume by name) (labels found in the code)
- **Needs:** A paid account with at least one schedule.

## S42.16 Quiet hours.

- **Expected:** During quiet hours the product holds proactive notifications and nudges.
- **Code:** done. Evidence moved: apps/web/lib/services/push-notification-service.ts:190 (quoted code not found in the file now); apps/web/lib/services/quiet-hours-service.ts:77; apps/web/lib/jobs/job-handlers.ts:93 (quoted code not found in the file now)
- **Where to find it:** Account menu > Settings > Wellbeing > Time and focus > Quiet hours (labels found in the code)
- **Needs:** A way to see push notifications (a phone with AGI installed) for the hold to be checked. Web alone only shows the Quiet hours are active banner.

## S42.17 Work-completion notifications.

- **Expected:** The user is notified when background work (a scheduled run or agent task) completes.
- **Code:** done. Evidence present: apps/web/features/settings/sections/NotificationsSection.tsx:53; apps/web/lib/services/schedule-notification-service.ts:139; apps/web/lib/services/agent-notification-service.ts:140
- **Earlier check in the running app:** UI_ONLY: E026 [UI_ONLY; scoped settings observation]: Notification channels visible; delivery not tested.
- **Where to find it:** Account menu > Settings > Notifications > Scheduled task finished (labels found in the code)
- **Needs:** An email inbox and/or a phone with AGI push, plus a scheduled task that can run.

## S42.19 Personal usage reflection.

- **Expected:** The user can see a reflection on how they use the product.
- **Code:** done. Evidence moved: apps/web/features/settings/components/WebSettingsModal.tsx:209 (quoted code not found in the file now); apps/web/features/settings/sections/ReflectSection.tsx:65 (quoted code not found in the file now); apps/web/app/api/reflect/route.ts:32
- **Earlier check in the running app:** BLOCKED: E028 [BLOCKED; scoped settings observation]: Reflect requires Memory and Generate from past chats, currently off.
- **Where to find it:** Account menu > Settings > Wellbeing > Reflect (labels found in the code)
- **Needs:** Memory and Save memories from chats turned on, and a paid or signed-in account with past chats. Without them the page is blocked.

## S42.21 Annual recap.

- **Expected:** The user can see a recap of their past year.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/ReflectSection.tsx:15; apps/web/features/settings/sections/ReflectSection.tsx:65 (quoted code not found in the file now); apps/web/app/api/reflect/route.ts:32
- **Earlier check in the running app:** BLOCKED: E028 [BLOCKED; scoped settings observation]: Reflect requires Memory and Generate from past chats, currently off.
- **Where to find it:** Account menu > Settings > Wellbeing > Reflect > Reflect range > Past year (labels found in the code)
- **Needs:** Memory and Save memories from chats turned on, with a year of chats.

## S42.22 Break reminders.

- **Expected:** The product reminds the user to take a break after a chosen amount of use.
- **Code:** done. Evidence present: apps/web/features/settings/sections/TimeFocusSection.tsx:187; apps/web/features/time-focus/TimeFocusReminder.tsx:197; apps/web/features/chat/pages/WebChatPage.tsx:7987
- **Earlier check in the running app:** UI_ONLY: E029 [UI_ONLY; scoped settings observation]: Break reminders and quiet hours controls visible; not enabled.
- **Where to find it:** Account menu > Settings > Wellbeing > Time and focus > Break reminder (labels found in the code)
- **Needs:** Patience: the reminder needs the chosen amount of visible time in AGI that day.

## S42.23 Time-and-focus settings.

- **Expected:** A Time & focus settings page holds break reminders and quiet hours.
- **Code:** done. Evidence present: apps/web/features/settings/components/WebSettingsModal.tsx:299; apps/web/features/settings/sections/TimeFocusSection.tsx:114
- **Earlier check in the running app:** UI_ONLY: E029 [UI_ONLY; scoped settings observation]: Break reminders and quiet hours controls visible; not enabled.
- **Where to find it:** Account menu > Settings > Wellbeing > Time and focus (labels found in the code)
- **Needs:** A signed-in account.

## S42.25 Proactive-feature history and saved editions.

- **Expected:** Past briefings and proactive outputs are kept as a browsable history.
- **Code:** done. Evidence present: apps/web/lib/services/schedule-service.ts:1418; apps/web/app/api/schedules/runs/route.ts:30; apps/web/features/schedules/components/RecentScheduleResults.tsx:55; apps/desktop/src/features/schedules/DesktopCloudSchedules.tsx:519
- **Where to find it:** Sidebar > Scheduled > the briefing's card > History icon (title Run History) (labels found in the code)
- **Needs:** A schedule that has run at least once.
