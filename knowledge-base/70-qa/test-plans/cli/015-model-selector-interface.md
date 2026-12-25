---
id: "PLAN-cli-015"
type: "test-plan"
title: "CLI · 15. Model-selector interface"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "15"
---
# CLI · 15. Model-selector interface

27 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S15.01 Current-model label.

- **Expected:** The composer always shows the name of the model the next message will use.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3406 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:2035; apps/cli/src/tui/widgets/model_picker.rs:786
- **Where to find it:** agi (start, then read the top header line); or /statusline, then turn on the model item to see model: in the status bar (labels found in the code)

## S15.02 Provider label.

- **Expected:** Each model in the selector shows which provider or developer makes it.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:544; apps/cli/src/tui/tui_app.rs:2035; apps/cli/src/tui/widgets/model_picker.rs:786
- **Where to find it:** /model (opens the Models picker); provider name is the heading above each group under a section such as Bring your own key (labels found in the code)

## S15.03 Model-family grouping.

- **Expected:** Models are grouped by family (e.g. all versions of one model line together) so related models sit side by side.
- **Code:** done. Evidence present: crates/agiworkforce-model-registry/src/lib.rs:542; apps/cli/src/tui/widgets/model_picker.rs:165
- **Where to find it:** /model, then scroll inside one provider section (labels found in the code)

## S15.04 Searchable model list.

- **Expected:** The user can type to filter the model list by name.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:109; apps/cli/src/tui/widgets/model_picker.rs:493; apps/cli/src/tui/tui_app.rs:2035
- **Where to find it:** /model, then type in the search line (labels found in the code)

## S15.08 Automatic-selection option.

- **Expected:** The user can choose Auto so the product picks a model per message.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:477; apps/cli/src/lib.rs:8004; apps/cli/src/lib.rs:8037
- **Where to find it:** Start a terminal command: agi --auto (not in the /model picker) (labels found in the code)
- **Needs:** a signed-in AGI account (managed cloud)

## S15.09 Default-profile option.

- **Expected:** The user can set which model or profile new chats start with, as a lasting default.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1880; apps/cli/src/lib.rs:4778
- **Where to find it:** Terminal command: agi models set <model-id>, then start agi (labels found in the code)

## S15.10 Explicit model selection.

- **Expected:** The user can pick a specific model and the next message uses it.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:568; apps/cli/src/tui/widgets/model_picker.rs:786; apps/cli/src/tui/tui_app.rs:2035
- **Where to find it:** /model, pick a row, press Enter (labels found in the code)

## S15.11 Model description.

- **Expected:** Each model in the selector has a short description of what it is good for.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:424; apps/cli/src/tui/widgets/model_picker.rs:438; apps/cli/src/model_catalog.rs:1395
- **Where to find it:** /model, then move the cursor over a model row (labels found in the code)

## S15.12 Input-modality badges.

- **Expected:** Models show which inputs they accept (e.g. images, audio) as badges.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5859; apps/cli/src/tui/tui_app.rs:5851
- **Where to find it:** /models (type it and press Enter); flags are in the text list, not in the /model picker (labels found in the code)

## S15.14 Tool-support badge.

- **Expected:** Models show whether they can use tools.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5859; apps/cli/src/tui/tui_app.rs:5851
- **Where to find it:** /models (type it and press Enter) (labels found in the code)

## S15.15 Context-capacity information.

- **Expected:** The selector shows how much context each model can hold.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:657; apps/cli/src/tui/widgets/model_picker.rs:568; apps/cli/src/tui/tui_app.rs:5851
- **Where to find it:** /model, read the right side of each model row (labels found in the code)

## S15.16 Relative speed information.

- **Expected:** The selector tells the user which models are faster or slower.
- **Code:** done. Evidence present: apps/cli/src/design_system.rs:355; apps/cli/src/tui/widgets/model_picker.rs:568; apps/cli/src/tui/widgets/model_picker.rs:786
- **Where to find it:** /model, read the tier word in the middle of each model row (labels found in the code)

## S15.17 Relative usage or cost information.

- **Expected:** The selector shows how much each model costs or how fast it uses up the allowance.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:5851; apps/cli/src/tui/tui_app.rs:3465 (quoted code not found in the file now)
- **Where to find it:** /models (prices); or /models <model-id> for one model's Pricing line (labels found in the code)

## S15.18 Plan-eligibility information.

- **Expected:** Models the user's plan cannot use are marked with the plan that unlocks them.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:627
- **Where to find it:** /model, under the Managed section (tagline managed by AGI subscription), on a dimmed row (labels found in the code)
- **Needs:** a Free account

## S15.19 Preview or experimental badge.

- **Expected:** Preview or experimental models carry a visible badge in the selector.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:438
- **Where to find it:** /model, highlight a model, read the single detail line under the list (labels found in the code)

## S15.20 Deprecated-model notice.

- **Expected:** A model scheduled for retirement shows a notice with its leaving date before it disappears.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:438; apps/cli/src/provider.rs:224
- **Where to find it:** /model, highlight a model; or /models <model-id> (labels found in the code)

## S15.22 Reasoning-effort selector.

- **Expected:** For reasoning models the user can choose how hard the model thinks (effort level).
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:603; apps/cli/src/tui/tui_app.rs:6452; apps/cli/src/tui/widgets/model_picker.rs:786
- **Where to find it:** /model, highlight a reasoning model, then Left or Right arrow; or /effort (labels found in the code)

## S15.23 Fast-serving option where supported.

- **Expected:** Where a model offers a faster serving tier, the user can turn it on.
- **Code:** partial. Evidence moved: apps/cli/src/tui/tui_app.rs:5825; apps/cli/src/agent/mod.rs:2903; apps/cli/src/tui/tui_app.rs:3433 (quoted code not found in the file now)
- **Known to be unfinished:** Waits on the c-platform fast tier (per-model fast tier and price in the registry, speed or service_tier in the gateway, provider payloads and billing); then /fast switches to that tier of the same model.
- **Where to find it:** Type /fast in the chat and press Enter (labels found in the code)

## S15.24 Response-length preference.

- **Expected:** The user can set a preferred response length (shorter or longer answers).
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:5724; apps/cli/src/output_styles.rs:36 (quoted code not found in the file now)
- **Where to find it:** Type /output-style in the chat and press Enter (labels found in the code)

## S15.25 Advanced sampling controls where exposed.

- **Expected:** Where sampling settings are exposed, the user can set them (temperature, top-p).
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:252; apps/cli/src/lib.rs:4303 (quoted code not found in the file now)
- **Where to find it:** Terminal command: agi --help, then agi -t <value> (temperature flag) (labels found in the code)

## S15.26 Provider-route selection where exposed.

- **Expected:** Where a model is offered by several providers, the user can choose which provider serves it.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:194; apps/cli/src/tui/widgets/model_picker.rs:786
- **Where to find it:** Terminal command: agi --provider <name> -m <model>, or agi --help for the flag text (labels found in the code)
- **Needs:** a key or local server for the chosen provider

## S15.27 Local-model selection.

- **Expected:** The user can pick a model that runs on their own device.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:535; apps/cli/src/tui/widgets/model_picker.rs:786
- **Where to find it:** /model, top section Local (tagline on-device · private · free) (labels found in the code)
- **Needs:** a local model server (Ollama or LM Studio) with a model installed

## S15.28 BYOK route selection.

- **Expected:** The user can choose to send turns through their own provider key, supplied in the product.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:535; apps/cli/src/auth.rs:120
- **Where to find it:** /model, section Bring your own key (tagline your own provider keys) (labels found in the code)
- **Needs:** a provider key saved in the product

## S15.29 Sticky model preference.

- **Expected:** The chosen model is remembered for the next session.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1880; apps/cli/src/lib.rs:4778
- **Where to find it:** Terminal command: agi models set <model-id> (persists), then a new agi session (labels found in the code)

## S15.30 Conversation-specific override.

- **Expected:** A conversation can keep its own model, separate from the default used elsewhere.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:786; apps/cli/src/tui/tui_app.rs:2035
- **Where to find it:** /model in one session, then resume a conversation with its stored model (entry point not traced) (labels found in the code)
- **Needs:** a signed-in AGI account to store conversations

## S15.32 Actual-serving-model disclosure.

- **Expected:** Each answer shows which model actually produced it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2133; apps/cli/src/tui/tui_app.rs:8650; apps/cli/src/agent/chat.rs:921
- **Where to find it:** Type `agi` to open the chat screen, send any message, then look at the line under the answer (the line starts with "↳"). (path not confirmed in the code; trust the screen)

## S15.33 Fallback disclosure.

- **Expected:** When a different model answered because the chosen one failed or was unavailable, the answer says so and why.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3324; apps/cli/src/tui/tui_app.rs:1018
- **Where to find it:** Type `agi` to open the chat screen, send a message while a fallback model is in use, then look at the banner above the composer and the "↳" line under the answer. (labels found in the code)
- **Needs:** a setup where the chosen model fails (for example a fallback chain set with --fallback-model or -m a,b,c, or a rate-limited account)
