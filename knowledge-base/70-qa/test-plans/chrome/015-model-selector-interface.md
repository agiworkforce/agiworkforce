---
id: "PLAN-chrome-015"
type: "test-plan"
title: "Chrome · 15. Model-selector interface"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "15"
---
# Chrome · 15. Model-selector interface

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S15.01 Current-model label.

- **Expected:** The composer always shows the name of the model the next message will use.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:10914; apps/extension/src/side_panel.ts:6045 (quoted code not found in the file now)
- **Where to find it:** Side panel > model button at the right end of the message box bar (shows AI Assistant until a model is resolved, then the model name) (labels found in the code)

## S15.02 Provider label.

- **Expected:** Each model in the selector shows which provider or developer makes it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:11363; apps/extension/src/side_panel.ts:11215; apps/extension/src/side_panel.ts:6045 (quoted code not found in the file now)
- **Where to find it:** Side panel > model button > All models ($COUNT$) (labels found in the code)
- **Needs:** a signed-in account

## S15.03 Model-family grouping.

- **Expected:** Models are grouped by family (e.g. all versions of one model line together) so related models sit side by side.
- **Code:** done. Evidence present: apps/extension/src/features/cloud-bridge/managedModelPicker.ts:113
- **Where to find it:** Side panel > model button > All models ($COUNT$) (labels found in the code)
- **Needs:** a signed-in account

## S15.07 Recommended models.

- **Expected:** The selector highlights a short list of recommended models for the user.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:11219; apps/extension/src/side_panel.ts:7930 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedModelPicker.ts:147
- **Where to find it:** Side panel > model button > Recommended (labels found in the code)
- **Needs:** a signed-in account

## S15.08 Automatic-selection option.

- **Expected:** The user can choose Auto so the product picks a model per message.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6173 (quoted code not found in the file now); apps/extension/src/side_panel.ts:6045 (quoted code not found in the file now); apps/extension/_locales/en/messages.json:1229 (quoted code not found in the file now)
- **Where to find it:** Side panel > model button > Auto (first row) (labels found in the code)

## S15.09 Default-profile option.

- **Expected:** The user can set which model or profile new chats start with, as a lasting default.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:1792; apps/extension/src/side_panel.ts:1826; apps/extension/src/side_panel.ts:6028; apps/extension/src/side_panel.ts:11496
- **Where to find it:** Side panel > model button > pick a model > New chat icon in the side panel header (title New chat) (labels found in the code)

## S15.10 Explicit model selection.

- **Expected:** The user can pick a specific model and the next message uses it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:10967; apps/extension/src/side_panel.ts:6045 (quoted code not found in the file now); apps/extension/src/side_panel.ts:11215
- **Where to find it:** Side panel > model button > Recommended or All models ($COUNT$) > click a model (labels found in the code)
- **Needs:** a signed-in account

## S15.11 Model description.

- **Expected:** Each model in the selector has a short description of what it is good for.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6035 (quoted code not found in the file now); apps/extension/src/side_panel.ts:10967; apps/extension/src/side_panel.ts:6045 (quoted code not found in the file now)
- **Where to find it:** Side panel > model button > All models ($COUNT$) (or Recommended) (labels found in the code)
- **Needs:** a signed-in account

## S15.16 Relative speed information.

- **Expected:** The selector tells the user which models are faster or slower.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:1116; apps/extension/src/features/cloud-bridge/managedModelPicker.ts:94
- **Where to find it:** Side panel > model button > Recommended or All models ($COUNT$) (labels found in the code)
- **Needs:** a signed-in account

## S15.18 Plan-eligibility information.

- **Expected:** Models the user's plan cannot use are marked with the plan that unlocks them.
- **Code:** done. Evidence present: apps/extension/src/features/cloud-bridge/managedModelPicker.ts:137; apps/extension/src/features/cloud-bridge/managedModelPicker.ts:141; apps/extension/src/side_panel.ts:10987; apps/extension/src/side_panel.ts:11047
- **Where to find it:** Side panel > model button > All models ($COUNT$) (labels found in the code)
- **Needs:** a signed-in account on a lower plan

## S15.22 Reasoning-effort selector.

- **Expected:** For reasoning models the user can choose how hard the model thinks (effort level).
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:11088; apps/extension/src/side_panel.ts:11109
- **Where to find it:** Side panel > model button > pick a reasoning model > Effort heading (labels found in the code)
- **Needs:** a signed-in account

## S15.29 Sticky model preference.

- **Expected:** The chosen model is remembered for the next session.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6045 (quoted code not found in the file now); apps/extension/src/side_panel.ts:11495; apps/extension/src/side_panel.ts:10967
- **Where to find it:** Side panel > model button > Recommended > pick a model; then close and reopen the side panel (labels found in the code)

## S15.30 Conversation-specific override.

- **Expected:** A conversation can keep its own model, separate from the default used elsewhere.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6045 (quoted code not found in the file now); apps/extension/src/side_panel.ts:10967; apps/extension/src/side_panel.ts:1638; apps/extension/src/side_panel.ts:1306
- **Where to find it:** Side panel > Recent chats (clock icon in the header) > open a chat; New chat icon in the header (labels found in the code)
