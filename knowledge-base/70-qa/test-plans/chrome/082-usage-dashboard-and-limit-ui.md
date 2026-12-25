---
id: "PLAN-chrome-082"
type: "test-plan"
title: "Chrome · 82. Usage dashboard and limit UI"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "82"
---
# Chrome · 82. Usage dashboard and limit UI

11 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S82.01 Current plan.

- **Expected:** Every signed-in surface shows the account's current plan, read from the server.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:8325 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:352; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:269
- **Where to find it:** More > account header at the top of the menu (the plan name sits beside the account name) (labels found in the code)
- **Needs:** a signed-in account

## S82.02 Billing period.

- **Expected:** Users can see the current billing period: when it renews or ends.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13443; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:269
- **Where to find it:** not found in the code. No renewal or end date text was found in apps/extension. The only period wording is the bucket label 'This billing period' (packages/contracts/types/src/usage-vocabulary.ts) and the reset countdown. Searched apps/extension/src and apps/extension/_locales for renew, billing period, period end and ends on.
- **Needs:** a paid account

## S82.03 Overall usage meter.

- **Expected:** An overall usage meter shows how much of the plan allowance is used.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13443; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:269
- **Where to find it:** More > Usage row (shown only on paid plans, not on Free) (labels found in the code)
- **Needs:** a paid account

## S82.04 Per-model usage.

- **Expected:** Users can see usage broken down by model (at least the flagship-model cap and per-model spend).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:8567 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No per-model usage breakdown was found in apps/extension. The only model-specific wording is the 'most capable models' weekly bucket in the usage banner. Clicking More > Usage opens the web page /settings/usage, which is outside this code folder.
- **Needs:** a paid account

## S82.13 Remaining credits.

- **Expected:** Users can see how many credits remain (plan windows and purchased balance).
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/usageWindows.ts:97
- **Where to find it:** not found in the code. Remaining credit figures are computed in apps/extension/src/features/side-panel/usageWindows.ts (UsageWindowView.detail, PurchasedCreditsView.balance), but no element renders them. Searched apps/extension/src for detail, balance and credits rendering.
- **Needs:** a paid account

## S82.14 Purchased versus included credits.

- **Expected:** Users can tell purchased credits apart from the plan's included allowance.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/usageWindows.ts:97
- **Where to find it:** Composer usage banner (appears above the composer when every plan window is spent and purchased credits are on) (labels found in the code)
- **Needs:** a paid account with purchased credits and overage on, with the plan limit spent

## S82.17 Reset countdown.

- **Expected:** Each usage window shows how long until it resets.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/usageWindows.ts:97
- **Where to find it:** Composer usage banner or the blocked composer message (shown only for a window that is near or at its limit) (labels found in the code)
- **Needs:** a paid account near or at a usage limit

## S82.24 Budget warning.

- **Expected:** Users are warned before they hit a usage limit.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:838
- **Where to find it:** Composer usage banner (appears on a paid plan when a usage window has 25% or less left) (labels found in the code)
- **Needs:** a paid account near a usage limit

## S82.25 Budget-reached state.

- **Expected:** When a limit is reached the user sees a clear blocked state explaining which limit and what they can do.
- **Code:** done. Evidence moved: apps/extension/src/features/cloud-bridge/freeTrialClient.ts:872 (quoted code not found in the file now)
- **Where to find it:** Composer, after you send a message when the usage limit has been reached (Managed Cloud chat gate) (labels found in the code)
- **Needs:** an account at its usage limit (a paid account or a Free account)

## S82.26 Alternative eligible model suggestion.

- **Expected:** When a limit or plan blocks the chosen model, the user is offered an eligible alternative model.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13455
- **Where to find it:** Failed reply in the chat, when the error is quota_exceeded or plan_required: the Switch model button (labels found in the code)
- **Needs:** an account whose plan or limit blocks the selected model

## S82.27 Wait-until-reset option.

- **Expected:** At a limit, the user is offered waiting until the reset, with the reset time, as an alternative to paying.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:854
- **Where to find it:** not found in the code. No wait or wait-until-reset control was found. The blocked message shows the reset time, the recovery button is Add credits, Upgrade or Manage usage, and the side panel refreshes itself at the reset time. Searched apps/extension/src and _locales for wait and reset wording.
- **Needs:** an account at its usage limit
