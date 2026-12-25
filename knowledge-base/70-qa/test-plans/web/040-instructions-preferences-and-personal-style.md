---
id: "PLAN-web-040"
type: "test-plan"
title: "Web · 40. Instructions, preferences, and personal style"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "40"
---
# Web · 40. Instructions, preferences, and personal style

23 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S40.01 Preferred name or form of address.

- **Expected:** The user can tell the assistant what to call them, and replies address them that way.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:559 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/features/settings/sections/GeneralSection.tsx:315 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > Personalization > About you > What should AGI call you? (labels found in the code)
- **Needs:** a signed-in account

## S40.02 Background information.

- **Expected:** The user can give the assistant background about themselves that it keeps in mind.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:631 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:163; apps/web/lib/server/user-identity.ts:180
- **Where to find it:** Settings > Personalization > About you > More about you (labels found in the code)
- **Needs:** a signed-in account

## S40.03 Role or profession.

- **Expected:** The user can state their role or profession and replies are tailored to it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:581 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/features/settings/sections/GeneralSection.tsx:315 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > Personalization > About you > What best describes your work? (labels found in the code)
- **Needs:** a signed-in account

## S40.05 Desired response style.

- **Expected:** The user can choose the response style they want, and replies follow that one choice.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/StyleMenu.tsx; apps/web/features/chat/stores/style-store.ts:319; apps/web/lib/prompts/prompt-manifest.ts:170
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** plus button in the message box > More > Style > Response Style (some labels not found in the code; trust the screen)

## S40.06 Response-length preference.

- **Expected:** The user can set how long replies should be, and replies follow it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/StyleMenu.tsx; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1433; apps/web/features/chat/stores/style-store.ts:330; apps/web/lib/hooks/useChatStream.ts:4534
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** plus button in the message box > More > Style > Response Length (Brief, Default, Thorough) (some labels not found in the code; trust the screen)

## S40.07 Formality preference.

- **Expected:** The user can choose a more or less formal register and replies follow it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:608 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/features/settings/sections/GeneralSection.tsx:315 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** plus button in the message box > More > Style > Formal (labels found in the code)

## S40.08 Tone presets.

- **Expected:** The user can pick from named tone/style presets, and one chosen preset governs replies.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/StyleMenu.tsx; apps/web/features/chat/stores/style-store.ts:319
- **Where to find it:** plus button in the message box > More > Style > Response Style (Default, Concise, Explanatory, Learning, Formal) (some labels not found in the code; trust the screen)

## S40.09 Warmth preference.

- **Expected:** The user can ask for warmer or cooler tone and replies follow it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:697 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/features/settings/sections/GeneralSection.tsx:315 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > Personalization > Characteristics > Warmth (labels found in the code)
- **Needs:** a signed-in account

## S40.10 Enthusiasm preference.

- **Expected:** The user can ask for more or less enthusiasm and replies follow it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:697 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/features/settings/sections/GeneralSection.tsx:315 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > Personalization > Characteristics > Enthusiasm (labels found in the code)
- **Needs:** a signed-in account

## S40.11 Heading/list preference.

- **Expected:** The user can say whether replies should use headings and lists or prose, and replies follow it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:652 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/features/settings/sections/GeneralSection.tsx:315 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > Personalization > Characteristics > Headers and lists (labels found in the code)
- **Needs:** a signed-in account

## S40.12 Emoji preference.

- **Expected:** The user can ask for more or less emoji and replies follow it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:697 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/features/settings/sections/GeneralSection.tsx:315 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > Personalization > Characteristics > Emoji (labels found in the code)
- **Needs:** a signed-in account

## S40.13 Technical-depth preference.

- **Expected:** The user can set how technical replies should be, and replies follow it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:630 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/features/settings/sections/GeneralSection.tsx:315 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > Personalization > Style and tone > Technical level (labels found in the code)
- **Needs:** a signed-in account

## S40.14 Language preference.

- **Expected:** The user can set the language replies are written in (separate from the interface language), and replies follow it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:674 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/features/settings/sections/GeneralSection.tsx:315 (quoted code not found in the file now); apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > Personalization > Style and tone > Response language (labels found in the code)
- **Needs:** a signed-in account

## S40.16 Persistent custom instructions.

- **Expected:** The user can save standing custom instructions that apply to every new chat, and switch them off without deleting them.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:721 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/lib/server/user-identity.ts:271; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6460
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > Personalization > Instructions for AGI (labels found in the code)
- **Needs:** a signed-in account

## S40.17 Project instructions.

- **Expected:** The user can give a project its own instructions that apply to every chat in that project.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectSettingsDialog.tsx:321; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4123
- **Where to find it:** Sidebar > Projects > project row menu > Project settings > Instructions (labels found in the code)
- **Needs:** a project

## S40.19 Conversation overrides.

- **Expected:** For one conversation the user can override their standing style/instructions without changing their defaults.
- **Code:** done. Evidence present: apps/web/features/chat/stores/style-store.ts:157; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1859; apps/web/features/chat/pages/WebChatPage.tsx:1977
- **Where to find it:** Composer > Style (in one chat) (some labels not found in the code; trust the screen)

## S40.20 Writing-style examples.

- **Expected:** The user can give samples of their own writing so replies match their voice.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/StyleMenu.tsx; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1433; apps/web/features/chat/stores/style-store.ts:353; apps/web/lib/hooks/useChatStream.ts:4534
- **Where to find it:** plus button in the message box > More > Style > Create Custom Style > Writing sample (labels found in the code)
- **Needs:** a sample of your own writing (paste text)

## S40.23 Style reset.

- **Expected:** One action returns the user's style preferences to the defaults.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:463 (quoted code not found in the file now); apps/web/features/settings/sections/GeneralSection.tsx:808 (quoted code not found in the file now)
- **Where to find it:** Settings > Personalization > Reset response style (labels found in the code)
- **Needs:** a signed-in account

## S40.24 Explanatory output style.

- **Expected:** The user can choose an explanatory style that explains reasoning and context, and replies follow it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/StyleMenu.tsx; apps/web/features/chat/stores/style-store.ts:319
- **Where to find it:** plus button in the message box > More > Style > Explanatory (labels found in the code)

## S40.25 Learning-oriented output style.

- **Expected:** The user can choose a learning-oriented style (teaching, quizzing, step by step), and replies actually follow it.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:2627 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:2710 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:2122; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1214 (quoted code not found in the file now)
- **Where to find it:** plus button in the message box > More > Style > Learning (labels found in the code)

## S40.26 Concise output style.

- **Expected:** The user can choose a concise style and replies are short and direct.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:608 (quoted code not found in the file now); apps/web/features/settings/components/WebSettingsModal.tsx:262; apps/web/lib/server/user-identity.ts:271; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1433; apps/web/lib/hooks/useChatStream.ts:4534
- **Where to find it:** plus button in the message box > More > Style > Concise (labels found in the code)

## S40.27 Custom output-style creation.

- **Expected:** The user can create, name, edit and delete their own output style and use it in chats.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/StyleMenu.tsx; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1433; apps/web/features/chat/stores/style-store.ts:365; apps/web/lib/hooks/useChatStream.ts:4534
- **Where to find it:** plus button in the message box > More > Style > Create Custom Style (edit with the pencil, delete with the trash icon) (some labels not found in the code; trust the screen)

## S40.30 Selective sharing of preferences with a Project.

- **Expected:** For each project the user can choose which of their personal preferences and instructions apply there.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3998
- **Where to find it:** Sidebar > Projects > project row menu > Project settings > Personalization (labels found in the code)
- **Needs:** a project and a saved personal instruction
