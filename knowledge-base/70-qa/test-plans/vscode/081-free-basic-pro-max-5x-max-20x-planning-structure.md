---
id: "PLAN-vscode-081"
type: "test-plan"
title: "VS Code · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "81"
---
# VS Code · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S81.07 Explicit definition of the baseline behind “5x” and “15x.”

- **Expected:** Pricing states what "1x" means: the baseline plan behind 5x/15x and its concrete allowance.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/account-auth/planComparison.ts:35; packages/contracts/types/src/managed-usage-limits.ts:197
- **Where to find it:** Command Palette > AGI Code: Compare Plans (labels found in the code)
- **Needs:** a signed-in account (the list also opens signed out)

## S81.08 Explicit identification of the allowance being multiplied.

- **Expected:** Plan copy names exactly which allowance a multiplier scales (e.g. managed-usage credits per 5-hour, weekly and monthly window).
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/account-auth/planComparison.ts:37 (quoted code not found in the file now); packages/contracts/types/src/managed-usage-limits.ts:197
- **Where to find it:** Command Palette > AGI Code: Compare Plans (labels found in the code)
- **Needs:** a signed-in paid account is best to see the usage rows

## S81.09 Separate feature-access differences.

- **Expected:** Plans differ in feature access (not just usage), the differences are listed, and each gate is enforced server-side.
- **Code:** done. Evidence present: packages/contracts/types/src/billing-catalog.ts:402; apps/extension-vscode/src/features/account-auth/planComparison.ts:42
- **Where to find it:** Command Palette > AGI Code: Compare Plans (labels found in the code)
- **Needs:** a signed-in account, ideally on a plan other than the top one, so that the "Adds over" line appears

## S81.14 Separate generation settings.

- **Expected:** Plans differ in generation settings (e.g. reasoning effort, manual model choice), the UI shows the gated options, and the server clamps requests to the plan.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Command Palette > AGI Code: Open Actions > Model > Effort: <level> (labels found in the code)
- **Needs:** a Free account and a paid account, to compare which options are gated

## S81.15 Separate per-model caps.

- **Expected:** Plans carry caps specific to a model class (flagship models get their own weekly cap), shown to users and enforced on admission.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Command Palette > AGI Code: Account & Usage > "Most capable models" row (some labels not found in the code; trust the screen)
- **Needs:** a paid account with a flagship weekly allowance; the cap-used message needs the allowance used up

## S81.25 Grace-period behavior.

- **Expected:** When a renewal payment fails, the plan follows a defined grace rule and the user is told what access remains and how to fix it.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2338; apps/extension-vscode/src/utils/api.ts:1544
- **Where to find it:** Command Palette > AGI Code: Account & Usage > "<plan> subscription: <status>" warning row (labels found in the code)
- **Needs:** a paid account with a subscription that needs attention (for example a failed renewal), which the tester may not be able to create

## S81.27 Cross-platform entitlement sharing.

- **Expected:** One account plan applies on every signed-in surface: each surface reads the same server-side entitlement and the server enforces it per surface.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2305; apps/extension-vscode/src/utils/api.ts:1544
- **Where to find it:** no screen of its own. The extension reads the server plan through /api/usage (apps/extension-vscode/src/utils/api.ts); the sharing itself is inner behaviour seen only as matching values.
- **Needs:** the same account signed in on two surfaces (VS Code and the web)

## S81.28 Plan-specific feature explanations.

- **Expected:** Each plan explains its own features (what it adds over the current plan, and why a blocked feature needs a given plan).
- **Code:** done. Evidence present: packages/contracts/types/src/billing-catalog.ts:402; apps/extension-vscode/src/features/account-auth/planComparison.ts:42
- **Where to find it:** Command Palette > AGI Code: Compare Plans, then the "Adds over" detail of each plan (labels found in the code)
- **Needs:** a signed-in account on a plan below the top plan
