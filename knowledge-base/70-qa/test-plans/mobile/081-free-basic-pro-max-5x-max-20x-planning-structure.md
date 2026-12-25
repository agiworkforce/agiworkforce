---
id: "PLAN-mobile-081"
type: "test-plan"
title: "Mobile · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "81"
---
# Mobile · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S81.02 Free-plan feature bundle.

- **Expected:** The Free plan has a defined bundle (capabilities and limits) that is shown to users and enforced server-side.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-billing/index.tsx:51 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-billing/index.tsx:327 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/auth-gate.ts:71 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Plan > What your plan includes (labels found in the code)
- **Needs:** a Free account

## S81.03 Basic-plan feature bundle.

- **Expected:** Retired on 2026-12-24 (D-2026-12-24-05): there is no Basic plan. Before that: a defined, priced bundle shown on pricing and in-app and enforced from the catalog.
- **Code:** does not apply (D-2026-12-24-05).
- **Where to find it:** none: the Basic plan ended on 2026-12-24 (D-2026-12-24-05)


## S81.04 Pro-plan feature bundle.

- **Expected:** The Pro plan has a defined, priced bundle (capabilities and limits) shown on pricing and in-app and enforced from the catalog.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/plans/index.tsx:95; apps/mobile/src/features/settings/cloud-billing/index.tsx:550
- **Where to find it:** Settings > Account > Plan > What your plan includes (labels found in the code)
- **Needs:** a Premium account

## S81.05 Max 5x feature bundle.

- **Expected:** The Max 5x plan has a defined, priced bundle (capabilities and limits) shown on pricing and in-app and enforced from the catalog.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/plans/index.tsx:95; apps/mobile/src/features/settings/cloud-billing/index.tsx:550
- **Where to find it:** not found in the code. No Max 5x tier exists in the code; the only Max tier is labelled Max (packages/contracts/types/src/billing-catalog.ts). I searched for 5x in packages/contracts/types/src, apps/mobile/src and apps/web/lib.

## S81.06 Max 15x feature bundle.

- **Expected:** The Max 15x plan has a defined, priced bundle (capabilities and limits) shown on pricing and in-app and enforced from the catalog.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/plans/index.tsx:95; apps/mobile/src/features/settings/cloud-billing/index.tsx:550
- **Where to find it:** Settings > Account > Plan > What your plan includes (labels found in the code)
- **Needs:** an Ultra account

## S81.09 Separate feature-access differences.

- **Expected:** Plans differ in feature access (not just usage), the differences are listed, and each gate is enforced server-side.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/plans/index.tsx:77; apps/mobile/src/features/settings/plans/index.tsx:70 (quoted code not found in the file now); apps/mobile/src/features/chat/components/PaywallBottomSheet.tsx:199; packages/contracts/types/src/billing-catalog.ts:402
- **Where to find it:** Settings > Account > Plan > Compare plans (labels found in the code)
- **Needs:** a Free account

## S81.14 Separate generation settings.

- **Expected:** Plans differ in generation settings (e.g. reasoning effort, manual model choice), the UI shows the gated options, and the server clamps requests to the plan.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelPickerSheet.tsx:660; apps/mobile/src/features/model-picker/components/ModelPickerSheet.tsx:58 (quoted code not found in the file now)
- **Where to find it:** Chat > Model button (shows Model: and the model name) > model picker (labels found in the code)
- **Needs:** a Free account and a paid account to compare

## S81.15 Separate per-model caps.

- **Expected:** Plans carry caps specific to a model class (flagship models get their own weekly cap), shown to users and enforced on admission.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Settings > Account > Plan > Usage > Weekly limits (labels found in the code)
- **Needs:** a Cloud account; reaching the cap needs heavy use

## S81.23 Upgrade effective time.

- **Expected:** An upgrade takes effect at a stated time (immediately), with the charge and the new renewal date shown before confirming.
- **Code:** partial. Evidence present: apps/mobile/lib/v1FeatureFlags.ts:6; apps/web/lib/server/mobile-iap-catalog.ts:54
- **Known to be unfinished:** switch-on (owner): set FEATURES.billing true in apps/mobile/lib/v1FeatureFlags.ts and MOBILE_IAP_ENABLED on the server, with the App Store and Play products live; purchase, receipt, confirmation and restore code is built
- **Where to find it:** Settings > Account > Plan > Upgrade plan (labels found in the code)
- **Needs:** a Free account

## S81.25 Grace-period behavior.

- **Expected:** When a renewal payment fails, the plan follows a defined grace rule and the user is told what access remains and how to fix it.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-billing/index.tsx:167; apps/mobile/src/features/billing/store.ts:79
- **Where to find it:** Settings > Account > Plan (status card), and the Update billing paywall (labels found in the code)
- **Needs:** a test account with a failed renewal

## S81.27 Cross-platform entitlement sharing.

- **Expected:** One account plan applies on every signed-in surface: each surface reads the same server-side entitlement and the server enforces it per surface.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-billing/index.tsx:298 (quoted code not found in the file now); apps/mobile/src/features/billing/store.ts:79; apps/web/app/api/llm/v1/chat/completions/lib/auth-gate.ts:71 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The per-surface gate is enforced by the web gateway and was not checked here; the web comparison page was not located in this pass.
- **Needs:** a second surface signed in to the same account

## S81.28 Plan-specific feature explanations.

- **Expected:** Each plan explains its own features (what it adds over the current plan, and why a blocked feature needs a given plan).
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/plans/index.tsx:77; apps/mobile/src/features/settings/plans/index.tsx:31 (quoted code not found in the file now); apps/mobile/src/features/chat/components/PaywallBottomSheet.tsx:199
- **Where to find it:** Settings > Account > Plan > Compare plans (labels found in the code)
- **Needs:** a Free account
