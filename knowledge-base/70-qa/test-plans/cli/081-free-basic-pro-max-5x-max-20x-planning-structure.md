---
id: "PLAN-cli-081"
type: "test-plan"
title: "CLI · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "81"
---
# CLI · 81. Free / Basic / Pro / Max 5x / Max 20x planning structure

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S81.09 Separate feature-access differences.

- **Expected:** Plans differ in feature access (not just usage), the differences are listed, and each gate is enforced server-side.
- **Code:** done. Evidence present: packages/contracts/types/src/billing-catalog.ts:402; apps/cli/src/plans.rs:198; apps/extension-vscode/src/features/account-auth/planComparison.ts:42
- **Where to find it:** Type "agi plans" in a terminal (prints the plan table). Inside chat, type "/usage" for account usage. (labels found in the code)
- **Needs:** A signed-in account, to see its plan marked. Every row reads the same signed in or out: Free lists what it includes, and each other plan names the plan it builds on ("Everything in") and what it adds.

## S81.14 Separate generation settings.

- **Expected:** Plans differ in generation settings (e.g. reasoning effort, manual model choice), the UI shows the gated options, and the server clamps requests to the plan.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:627
- **Where to find it:** Type "/model" in the chat (the model picker opens). Use Tab or the left and right arrows on the "Effort:" bar. (labels found in the code)
- **Needs:** A signed-in paid account, and a Free or lower-plan account to see the "needs" tags.

## S81.15 Separate per-model caps.

- **Expected:** Plans carry caps specific to a model class (flagship models get their own weekly cap), shown to users and enforced on admission.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Type "agi usage" in a terminal, or "/usage" in the chat. Look for the "Account usage" block. (labels found in the code)
- **Needs:** A Max or Ultra account. The flagship line appears only when the server reports a flagship window. Reaching the cap needs heavy use of a flagship model.

## S81.25 Grace-period behavior.

- **Expected:** When a renewal payment fails, the plan follows a defined grace rule and the user is told what access remains and how to fix it.
- **Code:** done. Evidence present: apps/cli/src/usage_summary.rs:639
- **Where to find it:** Type "agi usage" in a terminal, or "/usage" in the chat. Look under "Account usage" for the "Subscription:" line. (labels found in the code)
- **Needs:** A paid account whose renewal has failed (hard to set up for a tester; a seeded account on the server is needed). Other states: "paused" shows "Resume it at", and ended shows "Choose a plan at".

## S81.27 Cross-platform entitlement sharing.

- **Expected:** One account plan applies on every signed-in surface: each surface reads the same server-side entitlement and the server enforces it per surface.
- **Code:** done. Evidence moved: apps/cli/src/usage_summary.rs:232 (quoted code not found in the file now); apps/cli/src/usage_summary.rs:358
- **Where to find it:** Type "/status" in the chat for the plan name from the local cache. Type "agi usage" in a terminal for the plan the server reports (line "Plan:" under "Account usage"). (labels found in the code)
- **Needs:** A signed-in account, plus a second surface (web or another app) signed in to the same account.

## S81.28 Plan-specific feature explanations.

- **Expected:** Each plan explains its own features (what it adds over the current plan, and why a blocked feature needs a given plan).
- **Code:** done. Evidence present: packages/contracts/types/src/billing-catalog.ts:402; apps/cli/src/plans.rs:240
- **Where to find it:** Type "agi plans" in a terminal (the command is described as "Show what each plan includes and its credits per window"). (labels found in the code)
- **Needs:** A signed-in account; a Free or lower-plan account shows the most "needs" tags.
