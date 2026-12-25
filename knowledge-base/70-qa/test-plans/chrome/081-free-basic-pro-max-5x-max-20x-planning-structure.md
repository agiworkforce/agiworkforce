---
id: "PLAN-chrome-081"
type: "test-plan"
title: "Chrome · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "81"
---
# Chrome · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S81.07 Explicit definition of the baseline behind “5x” and “15x.”

- **Expected:** Pricing states what "1x" means: the baseline plan behind 5x/15x and its concrete allowance.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Settings > Billing > Upgrade plan (on a Free account; a paid account shows Adjust plan). The sentence sits under the Recommended card on the Upgrade page. (labels found in the code)
- **Needs:** a Free account

## S81.08 Explicit identification of the allowance being multiplied.

- **Expected:** Plan copy names exactly which allowance a multiplier scales (e.g. managed-usage credits per 5-hour, weekly and monthly window).
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Settings > Billing > Upgrade plan, then the line under the Recommended card. Usage windows are at Settings > Usage. (labels found in the code)
- **Needs:** a Free account

## S81.09 Separate feature-access differences.

- **Expected:** Plans differ in feature access (not just usage), the differences are listed, and each gate is enforced server-side.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** More (menu button) > Upgrade plan. It opens the web pricing page; scroll to Compare plans. (labels found in the code)
- **Needs:** a Free account

## S81.14 Separate generation settings.

- **Expected:** Plans differ in generation settings (e.g. reasoning effort, manual model choice), the UI shows the gated options, and the server clamps requests to the plan.
- **Code:** done. Evidence present: apps/extension/src/features/cloud-bridge/managedModelPicker.ts:308
- **Where to find it:** Chat composer > model button (shows the model name and an effort badge) > Effort section of the menu. (labels found in the code)
- **Needs:** a Free account (to see gated options) and a paid account (to see unlocked ones)

## S81.18 Trial entitlements.

- **Expected:** A plan can be granted as a time-limited trial that is shown as a trial and ends (reverts or bills) when its period is over.
- **Code:** done. Evidence present: apps/web/lib/services/code-trial-expiry.ts:36; apps/web/app/api/cron/expire-code-trials/route.ts:16
- **Where to find it:** Settings > Billing, on an account that is on a trial. The trial notice shows at the top of the plan section. (some labels not found in the code; trust the screen)
- **Needs:** a trial account (the app does not show how a trial is started; not verified)

## S81.25 Grace-period behavior.

- **Expected:** When a renewal payment fails, the plan follows a defined grace rule and the user is told what access remains and how to fix it.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13434; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:269
- **Where to find it:** Settings > Billing on a paid account whose renewal failed. In the side panel, the composer shows the same account state. (labels found in the code)
- **Needs:** a paid account with a failed renewal (past_due), for example a Stripe test account

## S81.27 Cross-platform entitlement sharing.

- **Expected:** One account plan applies on every signed-in surface: each surface reads the same server-side entitlement and the server enforces it per surface.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:8325 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:269
- **Where to find it:** Chrome side panel > More (menu button) > account header (plan name). Compare with the web app at Settings > Billing. (labels found in the code)
- **Needs:** a paid account, and the same account signed in on the web app

## S81.28 Plan-specific feature explanations.

- **Expected:** Each plan explains its own features (what it adds over the current plan, and why a blocked feature needs a given plan).
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Settings > Billing > Upgrade plan on a Free or lower plan account. The Recommended card lists what changes. Blocked items in the side panel name the plan needed. (labels found in the code)
- **Needs:** a Free account (a top plan has no next tier, so no Recommended card)
