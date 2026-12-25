---
id: "PLAN-chrome-042"
type: "test-plan"
title: "Chrome · 42. Proactive assistance, briefings, and reflection"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "42"
---
# Chrome · 42. Proactive assistance, briefings, and reflection

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S42.01 Daily briefing setup.

- **Expected:** The user sets up a recurring daily briefing that is generated and delivered to them.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/schedulesSection.ts:683; apps/extension/src/features/side-panel/schedulesSection.ts:799; apps/extension/src/features/cloud-bridge/schedulesClient.ts:260
- **Where to find it:** Side panel > More > Shortcuts (opens Options page on Shortcuts) > Schedules > New schedule > Start from a template > Daily briefing > Create schedule (labels found in the code)
- **Needs:** a signed-in account

## S42.04 Delivery time and timezone.

- **Expected:** The user sets the delivery time and timezone of the briefing.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/schedulesSection.ts:515; apps/extension/src/features/side-panel/schedulesSection.ts:520; apps/extension/src/features/side-panel/schedulesSection.ts:799
- **Where to find it:** Side panel > More > Shortcuts > Schedules > New schedule > Repeat, Time and Time zone fields > Create schedule (labels found in the code)
- **Needs:** a signed-in account

## S42.10 Follow-up questions on a briefing item.

- **Expected:** The user can ask a follow-up question about a briefing item.
- **Code:** done. Evidence present: apps/extension/src/background.ts:3436; apps/extension/src/background.ts:2527
- **Where to find it:** Chrome notification "Task Completed" > click it > side panel opens the conversation > type in the message box "How can I help you today?" and send (labels found in the code)
- **Needs:** a signed-in account with a finished scheduled run that produced an answer, and Task completion notifications turned on

## S42.15 Pause briefings.

- **Expected:** The user can pause and resume briefings.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:10574 (quoted code not found in the file now); apps/extension/src/side_panel.ts:10577 (quoted code not found in the file now)
- **Where to find it:** Side panel > More > Shortcuts > Schedules > [schedule row] > Pause, then Resume (labels found in the code)
- **Needs:** a signed-in account with at least one schedule in the list

## S42.17 Work-completion notifications.

- **Expected:** The user is notified when background work (a scheduled run or agent task) completes.
- **Code:** done. Evidence present: apps/extension/src/background.ts:3436; apps/extension/src/background.ts:2482
- **Where to find it:** Side panel > More > Extension settings > Options > Task completion notifications (toggle on); then Shortcuts > Schedules > [schedule row] > Run now and wait for the Chrome notification Task Completed (labels found in the code)
- **Needs:** a signed-in account with at least one schedule, and Chrome notifications allowed for the browser
