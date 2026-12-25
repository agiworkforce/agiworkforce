---
id: "PLAN-desktop-081"
type: "test-plan"
title: "Desktop · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "81"
---
# Desktop · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure

27 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S81.01 Versioned plan catalog.

- **Expected:** One plan catalog with a version number drives pricing and checkout, and each subscription records the catalog version it was sold under.
- **Code:** done. Evidence present: apps/web/lib/services/entitlement-resolution.ts:305; apps/web/app/api/stripe-webhook/lib/db.ts:835
- **Where to find it:** no screen of its own. The recorded catalog version has no visible screen. The resolver is apps/web/lib/services/entitlement-resolution.ts.

## S81.02 Free-plan feature bundle.

- **Expected:** The Free plan has a defined bundle (capabilities and limits) that is shown to users and enforced server-side.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:1170 (quoted code not found in the file now); apps/web/features/chat/components/dialogs/UpgradePlanDialog.tsx:79 (quoted code not found in the file now); apps/web/app/api/media/image/generate/route.ts:223 (quoted code not found in the file now)
- **Where to find it:** Settings > Usage (Free account) and the Pricing page > Compare plans, Free column (labels found in the code)
- **Needs:** a Free account

## S81.03 Basic-plan feature bundle.

- **Expected:** Retired on 2026-12-24 (D-2026-12-24-05): there is no Basic plan. Before that: a defined, priced bundle shown on pricing and in-app and enforced from the catalog.
- **Code:** does not apply (D-2026-12-24-05).
- **Where to find it:** none: the Basic plan ended on 2026-12-24 (D-2026-12-24-05)


## S81.04 Pro-plan feature bundle.

- **Expected:** The Pro plan has a defined, priced bundle (capabilities and limits) shown on pricing and in-app and enforced from the catalog.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:793 (quoted code not found in the file now); packages/contracts/types/src/billing-catalog.ts:191; packages/contracts/types/src/billing-catalog.ts:343; apps/web/features/chat/components/dialogs/UpgradePlanDialog.tsx:92 (quoted code not found in the file now); apps/web/app/api/media/image/generate/route.ts:224 (quoted code not found in the file now)
- **Where to find it:** Pricing page > Premium card (monthly $20) (some labels not found in the code; trust the screen)
- **Needs:** none to read; a Premium account to test enforcement

## S81.05 Max 5x feature bundle.

- **Expected:** The Max 5x plan has a defined, priced bundle (capabilities and limits) shown on pricing and in-app and enforced from the catalog.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:811 (quoted code not found in the file now); packages/contracts/types/src/billing-catalog.ts:197; packages/contracts/types/src/billing-catalog.ts:343; apps/web/features/chat/components/dialogs/UpgradePlanDialog.tsx:92 (quoted code not found in the file now)
- **Where to find it:** Pricing page > Max card (monthly $100) (labels found in the code)
- **Needs:** none to read; a Max account to test enforcement

## S81.06 Max 15x feature bundle.

- **Expected:** The Max 15x plan has a defined, priced bundle (capabilities and limits) shown on pricing and in-app and enforced from the catalog.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:818 (quoted code not found in the file now); packages/contracts/types/src/billing-catalog.ts:203; packages/contracts/types/src/billing-catalog.ts:343; apps/web/features/chat/components/dialogs/UpgradePlanDialog.tsx:92 (quoted code not found in the file now)
- **Where to find it:** Pricing page > Ultra card (monthly $200) (labels found in the code)
- **Needs:** none to read; an Ultra account to test enforcement

## S81.07 Explicit definition of the baseline behind “5x” and “15x.”

- **Expected:** Pricing states what "1x" means: the baseline plan behind 5x/15x and its concrete allowance.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:741 (quoted code not found in the file now); apps/web/app/pricing/page.tsx:774 (quoted code not found in the file now); packages/contracts/types/src/managed-usage-limits.ts:158
- **Where to find it:** Pricing page > usage sentence on the Max card and the Ultra card (labels found in the code)

## S81.08 Explicit identification of the allowance being multiplied.

- **Expected:** Plan copy names exactly which allowance a multiplier scales (e.g. managed-usage credits per 5-hour, weekly and monthly window).
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:741 (quoted code not found in the file now); apps/web/app/pricing/page.tsx:774 (quoted code not found in the file now); packages/contracts/types/src/managed-usage-limits.ts:179
- **Where to find it:** Pricing page > usage sentence on the Max card, and Settings > Usage > Plan usage limits (labels found in the code)
- **Needs:** a paid account for Settings > Usage bars (a Free account sees the Upgrade card)

## S81.09 Separate feature-access differences.

- **Expected:** Plans differ in feature access (not just usage), the differences are listed, and each gate is enforced server-side.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:139 (quoted code not found in the file now)
- **Where to find it:** Pricing page > Compare plans (labels found in the code)
- **Needs:** a Free or Premium account for the gate test

## S81.11 Separate storage limits.

- **Expected:** Each plan has its own storage limit, stated to users and enforced when files are added.
- **Code:** done. Evidence moved: apps/web/app/api/projects/[id]/knowledge-files/route.ts:227 (quoted code not found in the file now)
- **Where to find it:** Projects > open a project > Project settings > Files (labels found in the code)
- **Needs:** a Free account and a file larger than the remaining storage

## S81.12 Separate context limits.

- **Expected:** Each plan has its own context-size limit, stated to users and enforced per request.
- **Code:** done. Evidence moved: packages/contracts/types/src/model-catalog.ts:3077; apps/web/app/pricing/page.tsx:229 (quoted code not found in the file now); apps/web/app/pricing/page.tsx:140 (quoted code not found in the file now)
- **Where to find it:** Pricing page > Compare plans > Context window row (labels found in the code)

## S81.13 Separate concurrency limits.

- **Expected:** Each plan has its own limit on simultaneous responses, stated to users and enforced per turn.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:1258 (quoted code not found in the file now); apps/web/lib/rate-limit.ts:1372; apps/web/app/api/llm/v1/chat/completions/lib/turn-slot.ts:39
- **Where to find it:** Pricing page card line ("chats at once") and sending chats at the same time (some labels not found in the code; trust the screen)
- **Needs:** a Premium account and three chats

## S81.14 Separate generation settings.

- **Expected:** Plans differ in generation settings (e.g. reasoning effort, manual model choice), the UI shows the gated options, and the server clamps requests to the plan.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1314; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1840
- **Where to find it:** Chat composer footer > Reasoning effort control (labels found in the code)
- **Needs:** a Free account

## S81.15 Separate per-model caps.

- **Expected:** Plans carry caps specific to a model class (flagship models get their own weekly cap), shown to users and enforced on admission.
- **Code:** done. Evidence present: apps/web/features/settings/sections/UsageSection.tsx:1383; apps/web/lib/services/managed-usage-request-service.ts:454
- **Where to find it:** Settings > Usage > Plan usage limits > Most capable models (some labels not found in the code; trust the screen)
- **Needs:** a paid account (the bar appears only when the plan has a flagship weekly cap)

## S81.16 Shared versus dedicated usage pools.

- **Expected:** The plan structure states whether usage is pooled across members or dedicated per seat, and the ledger follows that choice.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:1021 (quoted code not found in the file now); apps/web/lib/services/entitlement-resolution.ts:169
- **Known to be unfinished:** ['handler']
- **Owner decision is open on this item.**
- **Where to find it:** Pricing page > Business audience > Team Premium card ("Higher usage than a Standard seat") (labels found in the code)
- **Needs:** none to read

## S81.17 Monthly and annual billing choices.

- **Expected:** Users can choose monthly or annual billing where a plan offers both, with the annual saving shown and checkout charging the chosen cadence.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:882 (quoted code not found in the file now); apps/web/app/pricing/page.tsx:1056; apps/web/app/pricing/page.tsx:493 (quoted code not found in the file now); apps/web/app/pricing/page.tsx:690
- **Where to find it:** Pricing page > Team card > Monthly / Annual toggle (labels found in the code)
- **Needs:** none to read; do not complete checkout

## S81.18 Trial entitlements.

- **Expected:** A plan can be granted as a time-limited trial that is shown as a trial and ends (reverts or bills) when its period is over.
- **Code:** done. Evidence moved: apps/web/app/api/checkout/route.ts:73; apps/web/app/api/checkout/route.ts:439; apps/web/lib/services/code-trial-expiry.ts:36; apps/web/features/settings/sections/BillingSection.tsx:544 (quoted code not found in the file now)
- **Where to find it:** Settings > Billing (status "Free trial" and "Trial ends on") (labels found in the code)
- **Needs:** an account with an active trial

## S81.19 Promotional entitlements.

- **Expected:** Promotional entitlements (promo codes, bonus credits, invite grants) exist, are applied to the account and are visible to the user.
- **Code:** done. Evidence present: apps/web/app/api/checkout/route.ts:522; apps/web/app/api/upgrade/route.ts:266; apps/web/features/billing/components/UpgradePromotionCode.tsx:37; apps/web/features/settings/sections/BillingSection.tsx:111; apps/web/features/admin/services/operator-metrics.ts:421
- **Where to find it:** Account menu > Upgrade > choose a plan > Promotion code field; and Settings > Usage > Credit balances > Bonus credits (labels found in the code)
- **Needs:** a paid-eligible account and a promotion code

## S81.20 Purchased credit balances.

- **Expected:** Users can buy credit top-ups that form a separate purchased balance, which carries over and is shown apart from the plan allowance.
- **Code:** done. Evidence present: apps/web/features/settings/sections/BillingSection.tsx:454; apps/web/features/settings/sections/BillingSection.tsx:1183; apps/web/app/api/billing/top-up/route.ts:156; apps/web/app/api/billing/top-up/route.ts:170; apps/web/features/settings/sections/UsageSection.tsx:388
- **Where to find it:** Settings > Billing > "Buy credits" panel, then Settings > Usage > Credit balances > Purchased credits (labels found in the code)
- **Needs:** a Free or paid account; a payment method to complete a purchase

## S81.21 Optional overage.

- **Expected:** Users can opt in to spending purchased credits past a plan limit (overage), off by default, and overage use is accounted separately from the plan windows.
- **Code:** done. Evidence present: apps/web/features/settings/sections/BillingSection.tsx:1233; apps/web/app/api/billing/overage/route.ts:99; apps/web/db/neon/0281_managed_usage_overage_classification.sql:7
- **Where to find it:** Settings > Billing > "Keep going after a usage limit" switch (labels found in the code)
- **Needs:** a paid account with purchased credits

## S81.22 Grandfathered plan versions.

- **Expected:** Subscribers on a retired plan or price keep what they bought (price, plan and allowances) while new buyers are sent to the successor.
- **Code:** done. Evidence present: packages/contracts/types/src/managed-usage-limits.ts:107; apps/web/app/api/stripe-webhook/lib/db.ts:838
- **Where to find it:** no screen of its own. No retired-plan screen found. Version tables in packages/contracts/types/src/managed-usage-limits.ts currently map every version to the same limits, so no difference is visible today.
- **Needs:** a subscriber on a retired plan (not available in a normal test account)

## S81.23 Upgrade effective time.

- **Expected:** An upgrade takes effect at a stated time (immediately), with the charge and the new renewal date shown before confirming.
- **Code:** done. Evidence moved: apps/web/app/upgrade/UpgradeChooser.tsx:99 (quoted code not found in the file now); apps/web/features/billing/components/UpgradeConfirmDialog.tsx:280; apps/web/features/billing/components/UpgradeConfirmDialog.tsx:339 (quoted code not found in the file now); apps/web/features/billing/components/UpgradeOrderPanel.tsx:491
- **Where to find it:** Settings > Billing > "Adjust plan" (or "Upgrade plan" on Free), then choose a higher plan and the "Upgrade to {planLabel}" dialog (labels found in the code)
- **Needs:** a paid or Free account; do not confirm the charge

## S81.24 Downgrade effective time.

- **Expected:** A downgrade takes effect at a stated time (e.g. end of period), shown to the user before they confirm, with access kept until then.
- **Code:** done. Evidence present: apps/web/features/billing/components/DowngradeReviewDialog.tsx:167
- **Where to find it:** Settings > Billing > "Switch to a smaller plan" (labels found in the code)
- **Needs:** a paid Stripe account with a smaller plan available

## S81.25 Grace-period behavior.

- **Expected:** When a renewal payment fails, the plan follows a defined grace rule and the user is told what access remains and how to fix it.
- **Code:** done. Evidence present: apps/web/features/billing/components/BillingPlanNotices.tsx:152
- **Where to find it:** Settings > Billing (notice after a failed renewal) (labels found in the code)
- **Needs:** an account with a failed renewal

## S81.26 API/programmatic use treated explicitly.

- **Expected:** Programmatic/API use is an explicit plan capability: which plans include it, what it consumes, and API calls are gated by it.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:214 (quoted code not found in the file now); apps/web/lib/free-chat-surface-policy.ts:97
- **Where to find it:** Settings > Account > "API keys"; Pricing page > Compare plans > "Cloud API access" (labels found in the code)
- **Needs:** a Free account and a Premium or higher account

## S81.27 Cross-platform entitlement sharing.

- **Expected:** One account plan applies on every signed-in surface: each surface reads the same server-side entitlement and the server enforces it per surface.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/BillingSection.tsx:671 (quoted code not found in the file now); apps/web/lib/free-chat-surface-policy.ts:81
- **Where to find it:** no screen of its own. The server-side per-surface enforcement is inner behaviour with no control of its own; the tester can only see it by comparing the plan shown on two surfaces. The desktop app shows the hosted web app, so the Billing pane is the same screen there. The surface mapping is in apps/web/lib/free-chat-surface-policy.ts (web, mobile, desktop and chrome map to managed_chat), and the quoted code at BillingSection.tsx:671 has moved, so the exact line was not confirmed.
- **Needs:** a paid account and a Free account, both signed in on the web and the desktop app

## S81.28 Plan-specific feature explanations.

- **Expected:** Each plan explains its own features (what it adds over the current plan, and why a blocked feature needs a given plan).
- **Code:** done. Evidence moved: apps/web/app/upgrade/UpgradeChooser.tsx:213; apps/web/features/billing/lib/plan-display.ts:36 (quoted code not found in the file now); apps/web/app/api/media/image/generate/route.ts:223 (quoted code not found in the file now)
- **Where to find it:** Chat composer > Upgrade (the badge on a locked option) > Upgrade page (labels found in the code)
- **Needs:** a Free account
