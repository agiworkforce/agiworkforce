---
id: "PLAN-mobile-082"
type: "test-plan"
title: "Mobile · 82. Usage dashboard and limit UI"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "82"
---
# Mobile · 82. Usage dashboard and limit UI

24 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S82.01 Current plan.

- **Expected:** Every signed-in surface shows the account's current plan, read from the server.
- **Code:** done. Evidence moved: apps/web/app/api/me/route.ts:139 (quoted code not found in the file now)
- **Where to find it:** Side menu > Settings > Account > Plan (row shows the plan name); on the Plan screen, the "Current plan" row (labels found in the code)
- **Needs:** a signed-in cloud account

## S82.02 Billing period.

- **Expected:** Users can see the current billing period: when it renews or ends.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-billing/index.tsx:318 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-usage/index.tsx:1236; apps/mobile/src/features/billing/store.ts:79
- **Where to find it:** Side menu > Settings > Account > Plan > "Renews" row (or "Access ends" / "Trial ends") (labels found in the code)
- **Needs:** a paid account (the row is hidden on Free)

## S82.03 Overall usage meter.

- **Expected:** An overall usage meter shows how much of the plan allowance is used.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:1236; apps/mobile/src/features/settings/cloud-usage/index.tsx:167; apps/mobile/services/usage.ts:89
- **Where to find it:** Settings > Account > Usage > "Plan usage" section: bars "Current session", "Weekly limits" and "This billing period" (labels found in the code)
- **Needs:** a paid account (a Free account sees only the "Free plan" screen with an Upgrade button)

## S82.04 Per-model usage.

- **Expected:** Users can see usage broken down by model (at least the flagship-model cap and per-model spend).
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:718; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "Where your usage went" > "By model" list (labels found in the code)
- **Needs:** a paid account with usage in the period

## S82.05 Per-feature usage.

- **Expected:** Users can see usage broken down by feature/product area (chat, work, research, code, browser).
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:713; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "Where your usage went" > "By product area" list (labels found in the code)
- **Needs:** a paid account with usage

## S82.06 Voice usage.

- **Expected:** Users can see their voice usage (minutes used against any voice allowance).
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-usage/index.tsx:348 (quoted code not found in the file now); apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "This month" card > "Voice" row (labels found in the code)
- **Needs:** a paid account with a voice allowance

## S82.07 Image usage.

- **Expected:** Users can see their image-generation usage.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:561; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "This month" card > "Images" row (labels found in the code)
- **Needs:** a paid account that has generated images this period

## S82.08 Video usage.

- **Expected:** Users can see their video-generation usage (seconds used against the allowance).
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-usage/index.tsx:348 (quoted code not found in the file now); apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "This month" card > "Video" row (labels found in the code)
- **Needs:** a paid account with a video allowance

## S82.09 Research usage.

- **Expected:** Users can see how much of their usage went to research (Deep Research).
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:713; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "Where your usage went" > "By product area" > "Deep Research" row (labels found in the code)
- **Needs:** a paid account that has run Deep Research

## S82.10 Coding/work usage.

- **Expected:** Users can see how much of their usage went to coding and agentic work.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:713; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "Where your usage went" > "By product area" > "Tasks" and "AGI Code" rows (labels found in the code)
- **Needs:** a paid account that has used multi-step tasks or AGI Code

## S82.11 Storage usage.

- **Expected:** Users can see storage used against their plan storage limit.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-usage/index.tsx:403 (quoted code not found in the file now); apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "File storage" card (labels found in the code)
- **Needs:** a paid account with a storage limit

## S82.12 Active-job count.

- **Expected:** Users can see how many jobs/responses are running now, ideally against their plan's concurrent limit.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:567; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "This month" card > "Responses running now" row (labels found in the code)
- **Needs:** a paid account, and a response that is still running

## S82.13 Remaining credits.

- **Expected:** Users can see how many credits remain (plan windows and purchased balance).
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:420; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "Credit balances" card ("Included in your plan" row, with "left" amount) (labels found in the code)
- **Needs:** a paid account

## S82.14 Purchased versus included credits.

- **Expected:** Users can tell purchased credits apart from the plan's included allowance.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:431; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "Credit balances" card > "Included in your plan" and "Purchased credits" rows (labels found in the code)
- **Needs:** a paid account in a build with native purchases; a purchased-credit account to see amounts

## S82.15 Promotional credits.

- **Expected:** Users can see promotional/bonus credits they were given, how much remains and when they lapse.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:430; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "Credit balances" card > "Bonus credits" row (labels found in the code)
- **Needs:** an account that has bonus credits (referral or promotion); native-purchase build

## S82.16 Credit-expiry information.

- **Expected:** Users can see when each kind of credit expires (plan allowance reset, purchased balance lifetime, bonus lapse).
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:388; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "Credit balances" card ("Next expiry" and purchase expiry lines) and "This month" card ("Resets …" note) (labels found in the code)
- **Needs:** an account with bonus or purchased credits

## S82.17 Reset countdown.

- **Expected:** Each usage window shows how long until it resets.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-usage/index.tsx:300 (quoted code not found in the file now); apps/mobile/services/usage.ts:89
- **Where to find it:** Settings > Account > Usage > "Plan usage" section: a "Resets in …" line under each bar ("Current session", "Weekly limits", "This billing period") (labels found in the code)
- **Needs:** a paid account with active windows

## S82.18 Daily/weekly/monthly history.

- **Expected:** Users can review usage history by day, week and month.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:182; apps/mobile/app/(app)/settings/cloud-usage.tsx:1
- **Where to find it:** Settings > Account > Usage > "Where your usage went" > segmented buttons "Days", "Weeks", "Months" (labels found in the code)
- **Needs:** a paid account with usage history

## S82.20 Usage by task.

- **Expected:** Users can see usage per task (agent run / work session).
- **Code:** done. Evidence moved: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:390; apps/mobile/src/features/tasks/service.ts:29 (quoted code not found in the file now)
- **Where to find it:** Side menu > Tasks > open a finished task > details sheet with "Cost" and "Usage" rows (labels found in the code)
- **Needs:** a cloud account with at least one agent run that reported usage

## S82.23 Actual task cost.

- **Expected:** After a task finishes, the user sees what it actually cost.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:378; apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:382
- **Where to find it:** Side menu > Tasks > open a task run > "Cost" row in the details sheet (labels found in the code)
- **Needs:** a cloud account with a finished agent run

## S82.24 Budget warning.

- **Expected:** Users are warned before they hit a usage limit.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/chat/[id].tsx:2708; apps/mobile/src/features/chat/components/UsageLimitBanner.tsx:20 (quoted code not found in the file now)
- **Where to find it:** Chat screen > warning banner above the message box (e.g. "You're close to the Free limit for now" or "You have used … of …") (labels found in the code)
- **Needs:** a cloud account near a usage limit

## S82.25 Budget-reached state.

- **Expected:** When a limit is reached the user sees a clear blocked state explaining which limit and what they can do.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2852; apps/mobile/src/features/chat/components/PaywallBottomSheet.tsx:128; apps/mobile/app/(app)/chat/[id].tsx:699
- **Where to find it:** Chat screen > send a message at the limit > bottom sheet titled "Choose a plan", "Upgrade to …" or "Update billing", with the reset line (labels found in the code)
- **Needs:** an account at a usage limit (or a Free account after its allowance is used)

## S82.26 Alternative eligible model suggestion.

- **Expected:** When a limit or plan blocks the chosen model, the user is offered an eligible alternative model.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/PaywallBottomSheet.tsx:358; apps/mobile/app/(app)/chat/[id].tsx:2860
- **Where to find it:** Chat screen > send at the limit > bottom sheet > "Choose a standard model" button (labels found in the code)
- **Needs:** an account at a limit where the server suggests a standard model

## S82.27 Wait-until-reset option.

- **Expected:** At a limit, the user is offered waiting until the reset, with the reset time, as an alternative to paying.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2858; apps/mobile/src/features/chat/components/PaywallBottomSheet.tsx:323
- **Where to find it:** Chat screen > usage banner ("Notify me when it resets") and the send-time bottom sheet (reset line "Resets in …") (labels found in the code)
- **Needs:** an account at or near a limit; a phone that allows notifications for the reminder
