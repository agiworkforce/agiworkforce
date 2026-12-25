---
id: "PLAN-web-015"
type: "test-plan"
title: "Web · 15. Model-selector interface"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "15"
---
# Web · 15. Model-selector interface

31 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S15.01 Current-model label.

- **Expected:** The composer always shows the name of the model the next message will use.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1324 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:1143; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6734
- **Earlier check in the running app:** PASS: E001 [PASS; visible UI]: New chat renders personalized greeting, composer, and default model. Ordinary Project chip and recurring provider banner are absent. A draft-conflict toast was also visible and is tracked separately. | E035 [PASS; picker interaction]: Picker shows OpenRouter Free Auto and free-pool models; unavailable routes disabled with explanation, available routes show quota expiration. No claim those routes generate successfully.
- **Where to find it:** New chat > composer footer model button. The button shows the name of the selected model, with "Change model" as its accessible name. (labels found in the code)

## S15.02 Provider label.

- **Expected:** Each model in the selector shows which provider or developer makes it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:517; apps/web/features/chat/components/Composer/ComposerFooter.tsx:742; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1171
- **Earlier check in the running app:** UI_ONLY: E035 [UI_ONLY; labels and badges]: Picker shows OpenRouter Free Auto and free-pool models; unavailable routes disabled with explanation, available routes show quota expiration. No claim those routes generate successfully.
- **Where to find it:** New chat > composer footer model button > model list. Each row shows a provider logo and a developer name line. (labels found in the code)

## S15.03 Model-family grouping.

- **Expected:** Models are grouped by family (e.g. all versions of one model line together) so related models sit side by side.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:80; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:737 (quoted code not found in the file now); packages/ai/routing/src/model-picker.ts:232; packages/ai/routing/src/__tests__/model-picker.test.ts:41
- **Where to find it:** New chat > composer footer model button > model list > "About" button on a model row (accessible name "About <model name>") > Family line. (labels found in the code)

## S15.04 Searchable model list.

- **Expected:** The user can type to filter the model list by name.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:640; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:380; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571
- **Earlier check in the running app:** PASS: E095 [PASS; search interaction]: Search (model name).8-max narrowed Free models list to two matching routes. Other provider group remains separately displayed.
- **Where to find it:** New chat > composer footer model button > search field labelled "Search models". (labels found in the code)

## S15.05 Favorite models.

- **Expected:** The user can mark models as favourites and see them together at the top.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:619; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1284; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:24
- **Where to find it:** New chat > composer footer model button > More models > star button (accessible name "Add <model name> to favourites"). Favourites appear in the "Favourites" rail. (labels found in the code)

## S15.06 Recently used models.

- **Expected:** The selector lists the models the user used most recently.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:439; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1146; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571
- **Where to find it:** New chat > composer footer model button > "Recent" rail in the model list. (labels found in the code)

## S15.07 Recommended models.

- **Expected:** The selector highlights a short list of recommended models for the user.
- **Code:** not applicable on Web. D-2026-12-02-25: the first level is Auto, Fast and More models, so there is no Recommended list.
- **Where to find it:** not found in the code. The web picker has no Recommended section: its first level is Auto, Fast and More models (D-2026-12-02-25). Chrome still lists Recommended.
- **Needs:** none

## S15.08 Automatic-selection option.

- **Expected:** The user can choose Auto so the product picks a model per message.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1636; apps/web/features/chat/components/Composer/ComposerFooter.tsx:205; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1171
- **Earlier check in the running app:** UI_ONLY: E035 [UI_ONLY; labels and badges]: Picker shows OpenRouter Free Auto and free-pool models; unavailable routes disabled with explanation, available routes show quota expiration. No claim those routes generate successfully.
- **Where to find it:** New chat > composer footer model button > first row "Auto" in the list (guidance text "Picks the best model for each message"). (path not confirmed in the code; trust the screen)

## S15.09 Default-profile option.

- **Expected:** The user can set which model or profile new chats start with, as a lasting default.
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:371; apps/web/features/settings/sections/GeneralSection.tsx:405; apps/web/features/chat/lib/default-model-preference.ts:95; apps/web/features/chat/hooks/use-new-chat-default-model.ts:37
- **Where to find it:** Settings > General > "Default model". (labels found in the code)
- **Needs:** a paid account for models outside the Free plan

## S15.10 Explicit model selection.

- **Expected:** The user can pick a specific model and the next message uses it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:736; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1171; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1143; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6734
- **Earlier check in the running app:** PASS: E036 [PASS; send and generating UI]: Model changed to an available free-pool route; sent project context question; user message persisted into new chat and Thinking state appeared. Project chip correctly names selected project.
- **Where to find it:** New chat > composer footer model button > model row. (labels found in the code)

## S15.11 Model description.

- **Expected:** Each model in the selector has a short description of what it is good for.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:717; apps/web/features/chat/components/Composer/ComposerFooter.tsx:346; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1171
- **Earlier check in the running app:** UI_ONLY: E035 [UI_ONLY; labels and badges]: Picker shows OpenRouter Free Auto and free-pool models; unavailable routes disabled with explanation, available routes show quota expiration. No claim those routes generate successfully.
- **Where to find it:** New chat > composer footer model button > model row guidance line under the model name. Full card: "About <model name>" button. (labels found in the code)

## S15.12 Input-modality badges.

- **Expected:** Models show which inputs they accept (e.g. images, audio) as badges.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:129; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:301; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:380
- **Earlier check in the running app:** UI_ONLY: E035 [UI_ONLY; labels and badges]: Picker shows OpenRouter Free Auto and free-pool models; unavailable routes disabled with explanation, available routes show quota expiration. No claim those routes generate successfully.
- **Where to find it:** New chat > composer footer model button > model row or "About <model name>" card > capability chips. (labels found in the code)

## S15.13 Output-modality badges.

- **Expected:** Models show which outputs they produce (e.g. image, video, audio) as badges.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:144; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:301; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:380
- **Where to find it:** New chat > composer footer model button > model row or "About <model name>" card > capability chips. (labels found in the code)

## S15.14 Tool-support badge.

- **Expected:** Models show whether they can use tools.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:135; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:301; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:380
- **Earlier check in the running app:** UI_ONLY: E035 [UI_ONLY; labels and badges]: Picker shows OpenRouter Free Auto and free-pool models; unavailable routes disabled with explanation, available routes show quota expiration. No claim those routes generate successfully.
- **Where to find it:** New chat > composer footer model button > model row or "About <model name>" card > capability chips. (labels found in the code)

## S15.15 Context-capacity information.

- **Expected:** The selector shows how much context each model can hold.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:185 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ModelCatalogue.tsx:114 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571
- **Where to find it:** New chat > composer footer model button > "About <model name>" button > "Context ceiling" line. (labels found in the code)

## S15.16 Relative speed information.

- **Expected:** The selector tells the user which models are faster or slower.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/lib/modelPicker.ts:164 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:333 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ModelCatalogue.tsx:516 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No relative speed label found. Searched for speed, faster, slower and latency in packages/ui/unified-chat/src/lib/modelPicker.ts, packages/ai/routing/src/model-picker.ts, ModelCatalogue.tsx and ComposerFooter.tsx. The only match is the Fast mode text "Faster answers at ... the usage" (ComposerFooter.tsx:2034), which is not a speed comparison between models.

## S15.17 Relative usage or cost information.

- **Expected:** The selector shows how much each model costs or how fast it uses up the allowance.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:759; apps/web/features/chat/components/Composer/ComposerFooter.tsx:307; apps/web/features/chat/components/Composer/ComposerFooter.tsx:700
- **Earlier check in the running app:** UI_ONLY: E035 [UI_ONLY; labels and badges]: Picker shows OpenRouter Free Auto and free-pool models; unavailable routes disabled with explanation, available routes show quota expiration. No claim those routes generate successfully.
- **Where to find it:** New chat > composer footer model button > price bars on a model row (accessible text "Price band X of Y") and the "About <model name>" card > "Credits per 1M tokens" and "Typical message". (labels found in the code)

## S15.18 Plan-eligibility information.

- **Expected:** Models the user's plan cannot use are marked with the plan that unlocks them.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:805; apps/web/features/chat/components/Composer/ComposerFooter.tsx:671; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:222 (quoted code not found in the file now)
- **Earlier check in the running app:** PASS: E035 [PASS; picker interaction]: Picker shows OpenRouter Free Auto and free-pool models; unavailable routes disabled with explanation, available routes show quota expiration. No claim those routes generate successfully.
- **Where to find it:** New chat > composer footer model button > model row marked "Upgrade" (locked rows show the plan that unlocks them). (labels found in the code)
- **Needs:** a Free account

## S15.19 Preview or experimental badge.

- **Expected:** Preview or experimental models carry a visible badge in the selector.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/lib/modelPicker.ts:198 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:776; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:532
- **Where to find it:** New chat > composer footer model button > model row badge (Preview, Experimental, Beta or Alpha). (labels found in the code)
- **Needs:** a preview or experimental model in the catalogue

## S15.20 Deprecated-model notice.

- **Expected:** A model scheduled for retirement shows a notice with its leaving date before it disappears.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:353; apps/web/features/chat/components/Composer/ComposerFooter.tsx:323; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1171
- **Where to find it:** New chat > composer footer model button > model row guidance reads "Leaving <date>". (labels found in the code)
- **Needs:** a model with a retirement date in the catalogue

## S15.21 Temporary-unavailability state.

- **Expected:** A model that is temporarily unavailable is marked as such in the selector and cannot be picked by mistake.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:320; apps/web/features/chat/components/Composer/ComposerFooter.tsx:352; apps/web/features/chat/components/Composer/ComposerFooter.tsx:223; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571
- **Earlier check in the running app:** PASS: E035 [PASS; picker interaction]: Picker shows OpenRouter Free Auto and free-pool models; unavailable routes disabled with explanation, available routes show quota expiration. No claim those routes generate successfully.
- **Where to find it:** New chat > composer footer model button > model row guidance reads "Unavailable right now" and the row cannot be picked. (labels found in the code)
- **Needs:** a provider in a degraded state, which a tester cannot set up

## S15.22 Reasoning-effort selector.

- **Expected:** For reasoning models the user can choose how hard the model thinks (effort level).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1964; apps/web/features/chat/components/Composer/ComposerFooter.tsx:912 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6734
- **Where to find it:** New chat > composer footer reasoning control (the control whose accessible name starts "Reasoning effort:") > effort slider labelled "Reasoning effort". Settings > General > "Reasoning effort". (labels found in the code)
- **Needs:** a reasoning model, and a paid account for the higher levels

## S15.23 Fast-serving option where supported.

- **Expected:** Where a model offers a faster serving tier, the user can turn it on.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1322; apps/web/features/chat/components/Composer/ComposerFooter.tsx:2027; apps/web/features/chat/hooks/use-fast-mode-availability.ts:18
- **Where to find it:** New chat > composer footer reasoning control > "Fast mode" switch. The "Fast" pill appears when it is on. (labels found in the code)
- **Needs:** a paid account and a model with a fast tier

## S15.24 Response-length preference.

- **Expected:** The user can set a preferred response length (shorter or longer answers).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/StyleMenu.tsx; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3923; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1433
- **Where to find it:** plus button in the message box > More > Style > "Response length" (Brief, Default, Thorough). Also Settings > Personalization > "Response length". (path not confirmed in the code; trust the screen)

## S15.29 Sticky model preference.

- **Expected:** The chosen model is remembered for the next session.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1324 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:1143; apps/web/shared/stores/model-store.ts:376
- **Where to find it:** no screen of its own. The choice is saved in localStorage under the key agi-model-store (apps/web/shared/stores/model-store.ts:376); it is per browser, not per account.

## S15.30 Conversation-specific override.

- **Expected:** A conversation can keep its own model, separate from the default used elsewhere.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1324 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:1157; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1143
- **Where to find it:** Composer footer > model name button > Models (pick a model), then send a message in the same conversation (labels found in the code)
- **Needs:** an account with more than one model available

## S15.31 Per-turn model override.

- **Expected:** The user can run a single turn with a different model without changing the conversation's model.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3895; apps/web/features/chat/pages/WebChatPage.tsx:4869 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:5707
- **Where to find it:** Under an answer, click the refresh icon (Regenerate response) > Try again with > pick a model (labels found in the code)
- **Needs:** an account with more than one model available

## S15.32 Actual-serving-model disclosure.

- **Expected:** Each answer shows which model actually produced it.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:4127; apps/web/features/chat/components/messages/MessageBubble.tsx:2397
- **Earlier check in the running app:** PASS: E040 [PASS; live generated answer]: Follow-up on (model name).8-max-0902 returned exact LIVE_QA_20260926_OK; served route labeled via free pool. Renamed own conversation Browser QA, Chat and rendering. The earlier Retry click on failed activity did not visibly restart a request; fresh send succeeded. Sources panel opens empty, no research performed.
- **Where to find it:** Hover over an answer; the model name that answered shows under it (data-testid message-answered-by in MessageBubble) (path not confirmed in the code; trust the screen)

## S15.33 Fallback disclosure.

- **Expected:** When a different model answered because the chosen one failed or was unavailable, the answer says so and why.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3527; apps/web/lib/chat-fallback-reason.ts:79 (quoted code not found in the file now)
- **Where to find it:** A notice appears under an answer when a fallback happened (role status, data-testid fallback-reason-notice) (path not confirmed in the code; trust the screen)
- **Needs:** none; a model failure or outage is needed to trigger the notice, which a tester cannot force from the UI

## S15.34 Model-switch incompatibility dialog.

- **Expected:** Switching to a model that cannot handle the current conversation (images, tools, context) asks for confirmation and explains what will be lost.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1536; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1181
- **Where to find it:** Composer footer > model name button > Models > choose a model that cannot handle the current chat (labels found in the code)
- **Needs:** a file or image to upload, and an account with a model that cannot read it

## S15.35 Preserve-or-remove incompatible attachments choice.

- **Expected:** When the chosen model cannot read attached files, the user can choose to keep them (switching to a model that can) or remove them.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5258; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5425; apps/web/features/chat/pages/WebChatPage.tsx:7670
- **Where to find it:** Attach a file or image, then choose a model that cannot read it; an alert appears above the message box with Use Auto, Remove attachments and Choose a compatible model (labels found in the code)
- **Needs:** a file or image to upload; a Free account shows Use Free Auto instead of Use Auto
