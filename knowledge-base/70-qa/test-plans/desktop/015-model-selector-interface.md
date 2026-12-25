---
id: "PLAN-desktop-015"
type: "test-plan"
title: "Desktop · 15. Model-selector interface"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "15"
---
# Desktop · 15. Model-selector interface

32 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S15.01 Current-model label.

- **Expected:** The composer always shows the name of the model the next message will use.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1324 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:1143; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6734
- **Where to find it:** New chat screen > the composer at the bottom > the model button beside the send button (its name shows the current model); tap it to open the Models panel (labels found in the code)
- **Needs:** a signed-in account

## S15.02 Provider label.

- **Expected:** Each model in the selector shows which provider or developer makes it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:517; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1171
- **Where to find it:** New chat > composer model button > Models panel > More models > model developer rail (labels found in the code)
- **Needs:** a signed-in account

## S15.03 Model-family grouping.

- **Expected:** Models are grouped by family (e.g. all versions of one model line together) so related models sit side by side.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:80; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:737 (quoted code not found in the file now); packages/ai/routing/src/model-picker.ts:232; packages/ai/routing/src/__tests__/model-picker.test.ts:41
- **Where to find it:** New chat > composer model button > Models panel > More models > model developer rail, and the About card's Family line (labels found in the code)
- **Needs:** a signed-in account

## S15.04 Searchable model list.

- **Expected:** The user can type to filter the model list by name.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:640; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:380; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571
- **Where to find it:** New chat > composer model button > Models panel > More models > Search models box (labels found in the code)
- **Needs:** a signed-in account

## S15.05 Favorite models.

- **Expected:** The user can mark models as favourites and see them together at the top.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:619; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1284
- **Where to find it:** New chat > composer model button > Models panel > More models > star button on a model row, then the Favourites rail (labels found in the code)
- **Needs:** a signed-in account

## S15.06 Recently used models.

- **Expected:** The selector lists the models the user used most recently.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:439; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1146
- **Where to find it:** New chat > composer model button > Models panel > More models > Recent rail (labels found in the code)
- **Needs:** a signed-in account with some past model use

## S15.07 Recommended models.

- **Expected:** The selector highlights a short list of recommended models for the user.
- **Code:** not applicable on Desktop (it shows the hosted web app). D-2026-12-02-25: the first level is Auto, Fast and More models, so there is no Recommended list.
- **Where to find it:** not found in the code. The web picker has no Recommended section: its first level is Auto, Fast and More models (D-2026-12-02-25). Chrome still lists Recommended.
- **Needs:** none

## S15.08 Automatic-selection option.

- **Expected:** The user can choose Auto so the product picks a model per message.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1636; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1171
- **Where to find it:** New chat > composer model button > Models panel > top row Auto (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account; a Free account sees Auto (free) instead

## S15.09 Default-profile option.

- **Expected:** The user can set which model or profile new chats start with, as a lasting default.
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:371; apps/web/features/settings/sections/GeneralSection.tsx:405; apps/web/features/chat/lib/default-model-preference.ts:95; apps/web/features/chat/hooks/use-new-chat-default-model.ts:37
- **Where to find it:** Settings > General > Default model (labels found in the code)
- **Needs:** a signed-in account

## S15.10 Explicit model selection.

- **Expected:** The user can pick a specific model and the next message uses it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:736; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1171; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1143; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6734
- **Where to find it:** New chat > composer model button > More models > tap a model row (labels found in the code)
- **Needs:** a signed-in account

## S15.11 Model description.

- **Expected:** Each model in the selector has a short description of what it is good for.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:717; apps/web/features/chat/components/Composer/ComposerFooter.tsx:346
- **Where to find it:** New chat > composer model button > More models > each model row, and the About button on a row (labels found in the code)
- **Needs:** a signed-in account

## S15.12 Input-modality badges.

- **Expected:** Models show which inputs they accept (e.g. images, audio) as badges.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:129; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:301; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:380
- **Where to find it:** New chat > composer model button > Models panel > More models > Filter by capability chips (Vision, Audio in) (labels found in the code)
- **Needs:** a signed-in account

## S15.13 Output-modality badges.

- **Expected:** Models show which outputs they produce (e.g. image, video, audio) as badges.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:144; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:301; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:380
- **Where to find it:** New chat > composer model button > Models panel > More models > Filter by capability chips (Image out, Video out, Audio out) (labels found in the code)
- **Needs:** a signed-in account

## S15.14 Tool-support badge.

- **Expected:** Models show whether they can use tools.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:135; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:301; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:380
- **Where to find it:** New chat > composer model button > Models panel > More models > Tools chip (labels found in the code)
- **Needs:** a signed-in account

## S15.15 Context-capacity information.

- **Expected:** The selector shows how much context each model can hold.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:185 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ModelCatalogue.tsx:114 (quoted code not found in the file now)
- **Where to find it:** New chat > composer model button > Models panel > More models > About button on a model row > Context ceiling (labels found in the code)
- **Needs:** a signed-in account

## S15.16 Relative speed information.

- **Expected:** The selector tells the user which models are faster or slower.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/lib/modelPicker.ts:164 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:333 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ModelCatalogue.tsx:516 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No visible wording about relative speed (faster or slower) was found in ModelCatalogue.tsx, ComposerFooter.tsx or packages/ui/unified-chat/src/lib/modelPicker.ts; the only speed text found is the Fast mode toggle (see S15.23). The cited lines are no longer there.
- **Needs:** a signed-in account

## S15.17 Relative usage or cost information.

- **Expected:** The selector shows how much each model costs or how fast it uses up the allowance.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:759; apps/web/features/chat/components/Composer/ComposerFooter.tsx:307
- **Where to find it:** New chat > composer model button > Models panel > More models > About button on a model row > Credits per 1M tokens and Typical message (labels found in the code)
- **Needs:** a signed-in account

## S15.18 Plan-eligibility information.

- **Expected:** Models the user's plan cannot use are marked with the plan that unlocks them.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:805; apps/web/features/chat/components/Composer/ComposerFooter.tsx:671
- **Where to find it:** New chat > composer model button > More models > a model above the plan shows "Upgrade to use" with the plan name (labels found in the code)
- **Needs:** a Free account

## S15.19 Preview or experimental badge.

- **Expected:** Preview or experimental models carry a visible badge in the selector.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/lib/modelPicker.ts:198 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:776; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:532
- **Where to find it:** New chat > composer model button > Models panel > a model row with a stage badge (Preview, Experimental) or the Beta or Coming soon tag (labels found in the code)
- **Needs:** a signed-in account; whether a Preview model is listed depends on the catalogue

## S15.20 Deprecated-model notice.

- **Expected:** A model scheduled for retirement shows a notice with its leaving date before it disappears.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:353; apps/web/features/chat/components/Composer/ComposerFooter.tsx:323
- **Where to find it:** New chat > composer model button > Models panel > a model row within 30 days of retirement shows Leaving on <date> (labels found in the code)
- **Needs:** a model whose retirement date is within 30 days (a test or live catalogue entry)

## S15.21 Temporary-unavailability state.

- **Expected:** A model that is temporarily unavailable is marked as such in the selector and cannot be picked by mistake.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:320; apps/web/features/chat/components/Composer/ComposerFooter.tsx:223
- **Where to find it:** New chat > composer model button > Models panel > a model row marked Temporarily unavailable or Unavailable right now (labels found in the code)
- **Needs:** a model that is marked unavailable in the live catalogue (may not occur in a normal account)

## S15.22 Reasoning-effort selector.

- **Expected:** For reasoning models the user can choose how hard the model thinks (effort level).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1964; apps/web/features/chat/components/Composer/ComposerFooter.tsx:912 (quoted code not found in the file now)
- **Where to find it:** New chat > pick a reasoning model in the composer model button > the composer control labelled Reasoning effort (its slider shows Off or the level) (labels found in the code)
- **Needs:** a reasoning-capable model; a paid plan may be needed for higher levels

## S15.23 Fast-serving option where supported.

- **Expected:** Where a model offers a faster serving tier, the user can turn it on.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1322; apps/web/features/chat/components/Composer/ComposerFooter.tsx:2027; apps/web/features/chat/hooks/use-fast-mode-availability.ts:18
- **Where to find it:** New chat > pick a model that offers a fast tier > the Reasoning effort control > the Fast mode switch (labels found in the code)
- **Needs:** a model with a fast tier and an account allowed to use it (a paid plan is likely)

## S15.24 Response-length preference.

- **Expected:** The user can set a preferred response length (shorter or longer answers).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/StyleMenu.tsx; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3923
- **Where to find it:** plus button in the message box > More > Style > "Response length" (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account

## S15.27 Local-model selection.

- **Expected:** The user can pick a model that runs on their own device.
- **Code:** done. Evidence moved: apps/desktop/electron/runtime/dispatcher.ts:799 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:1722; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1133
- **Where to find it:** Desktop app > New chat > composer model button > Models panel > section On this device (Use models on this device; Manage local models) (labels found in the code)
- **Needs:** the Desktop app; a paid account (the section is hidden on Free); Ollama or LM Studio with a model loaded

## S15.29 Sticky model preference.

- **Expected:** The chosen model is remembered for the next session.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1324 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:1143; apps/web/shared/stores/model-store.ts:376
- **Where to find it:** Composer, model button (shows the model name) > pick a model in the list (under "Models") (labels found in the code)
- **Needs:** a Free account or a paid account; the model must be one your plan can use

## S15.30 Conversation-specific override.

- **Expected:** A conversation can keep its own model, separate from the default used elsewhere.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1324 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerFooter.tsx:1157
- **Where to find it:** Open a chat > Composer, model button (ends in "change model") > pick a model in the "Models" list (labels found in the code)
- **Needs:** a Free account or a paid account; two chats

## S15.31 Per-turn model override.

- **Expected:** The user can run a single turn with a different model without changing the conversation's model.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3895; apps/web/features/chat/pages/WebChatPage.tsx:4869 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:5707
- **Where to find it:** Chat > under an answer, hover it and click "Regenerate response" (the arrow icon) > "Try again with" list (labels found in the code)
- **Needs:** a chat with an answer; a Free account or a paid account

## S15.32 Actual-serving-model disclosure.

- **Expected:** Each answer shows which model actually produced it.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:4127; apps/web/features/chat/components/messages/MessageBubble.tsx:2397
- **Where to find it:** Chat > hover an answer from the assistant > small line under the answer that names the model (for example "Auto chose" followed by the model name) (labels found in the code)
- **Needs:** none beyond a Free account or a paid account; a message that has an answer

## S15.33 Fallback disclosure.

- **Expected:** When a different model answered because the chosen one failed or was unavailable, the answer says so and why.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3527; apps/web/lib/chat-fallback-reason.ts:79 (quoted code not found in the file now)
- **Where to find it:** Chat > under an answer, a grey notice box that says why another model answered (with a "Dismiss" button) (labels found in the code)
- **Needs:** a situation where the chosen model fails and another model answers; a tester cannot force this from the menus alone

## S15.34 Model-switch incompatibility dialog.

- **Expected:** Switching to a model that cannot handle the current conversation (images, tools, context) asks for confirmation and explains what will be lost.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1536; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1181
- **Where to find it:** Composer, model button (ends in "change model") > pick a model that cannot read the current chat (such as a text-only model when an image is attached) > the box that says "Switch to <model name>?" (labels found in the code)
- **Needs:** a Free account or a paid account; an image file to upload; a model in the list that cannot read images

## S15.35 Preserve-or-remove incompatible attachments choice.

- **Expected:** When the chosen model cannot read attached files, the user can choose to keep them (switching to a model that can) or remove them.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5258; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5425
- **Where to find it:** Composer, a red-grey box above the message box after you attach a file a model cannot read > buttons "Use Auto" or "Choose a compatible model" or "Remove attachments" (labels found in the code)
- **Needs:** a Free account or a paid account; an image or document file to upload; a model in the list that cannot read it
