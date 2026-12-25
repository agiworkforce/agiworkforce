---
id: "PLAN-mobile-040"
type: "test-plan"
title: "Mobile · 40. Instructions, preferences, and personal style"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "40"
---
# Mobile · 40. Instructions, preferences, and personal style

19 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S40.01 Preferred name or form of address.

- **Expected:** The user can tell the assistant what to call them, and replies address them that way.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:530; apps/mobile/app/(app)/profile/index.tsx:197; apps/mobile/src/features/memory/services/personalContext.ts:39; apps/mobile/services/cloudSettingsMapping.ts:137
- **Where to find it:** Open menu > Settings > Customize > Personalization > Nickname (labels found in the code)
- **Needs:** a signed-in account

## S40.02 Background information.

- **Expected:** The user can give the assistant background about themselves that it keeps in mind.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:554; apps/mobile/services/cloudSettingsMapping.ts:154
- **Where to find it:** Open menu > Settings > Customize > Personalization > More about you (labels found in the code)
- **Needs:** a signed-in account

## S40.03 Role or profession.

- **Expected:** The user can state their role or profession and replies are tailored to it.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:542; apps/mobile/app/(app)/profile/index.tsx:197; apps/mobile/src/features/memory/services/personalContext.ts:39; apps/mobile/services/cloudSettingsMapping.ts:137
- **Where to find it:** Open menu > Settings > Customize > Personalization > Occupation (labels found in the code)
- **Needs:** a signed-in account

## S40.05 Desired response style.

- **Expected:** The user can choose the response style they want, and replies follow that one choice.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/StyleSelector.tsx:30; apps/mobile/stores/chat/chatExecutionStore.ts:1187
- **Where to find it:** Chat screen > Add to chat (+ button by the message box) > Choose style (labels found in the code)
- **Needs:** a signed-in account and a chat

## S40.06 Response-length preference.

- **Expected:** The user can set how long replies should be, and replies follow it.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:604; apps/mobile/src/features/memory/services/personalization.ts:30
- **Where to find it:** Open menu > Settings > Customize > Personalization > Response Length (labels found in the code)
- **Needs:** a signed-in account

## S40.07 Formality preference.

- **Expected:** The user can choose a more or less formal register and replies follow it.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/personalization/index.tsx:380 (quoted code not found in the file now); apps/mobile/src/features/settings/personalization/constants.ts:15; apps/mobile/app/(app)/profile/index.tsx:197; apps/mobile/src/features/memory/services/personalContext.ts:39
- **Where to find it:** Open menu > Settings > Customize > Personalization > Style Preset > Formal (labels found in the code)
- **Needs:** a signed-in account

## S40.08 Tone presets.

- **Expected:** The user can pick from named tone/style presets, and one chosen preset governs replies.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/StyleSelector.tsx:30; apps/mobile/stores/chat/chatExecutionStore.ts:1187
- **Where to find it:** Open menu > Settings > Customize > Personalization > Style Preset (or Chat > Add to chat > Choose style) (labels found in the code)
- **Needs:** a signed-in account

## S40.09 Warmth preference.

- **Expected:** The user can ask for warmer or cooler tone and replies follow it.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/personalization/index.tsx:400 (quoted code not found in the file now); apps/mobile/app/(app)/profile/index.tsx:197; apps/mobile/src/features/memory/services/personalContext.ts:39; apps/mobile/services/cloudSettingsMapping.ts:137
- **Where to find it:** Open menu > Settings > Customize > Personalization > Response Style > Warmth (labels found in the code)
- **Needs:** a signed-in account

## S40.10 Enthusiasm preference.

- **Expected:** The user can ask for more or less enthusiasm and replies follow it.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/personalization/index.tsx:400 (quoted code not found in the file now); apps/mobile/app/(app)/profile/index.tsx:197; apps/mobile/src/features/memory/services/personalContext.ts:39; apps/mobile/services/cloudSettingsMapping.ts:137
- **Where to find it:** Open menu > Settings > Customize > Personalization > Response Style > Enthusiasm (labels found in the code)
- **Needs:** a signed-in account

## S40.11 Heading/list preference.

- **Expected:** The user can say whether replies should use headings and lists or prose, and replies follow it.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/personalization/index.tsx:400 (quoted code not found in the file now); apps/mobile/app/(app)/profile/index.tsx:197; apps/mobile/src/features/memory/services/personalContext.ts:39; apps/mobile/services/cloudSettingsMapping.ts:137
- **Where to find it:** Open menu > Settings > Customize > Personalization > Response Style > Headers and lists (labels found in the code)
- **Needs:** a signed-in account

## S40.12 Emoji preference.

- **Expected:** The user can ask for more or less emoji and replies follow it.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/personalization/index.tsx:400 (quoted code not found in the file now); apps/mobile/app/(app)/profile/index.tsx:197; apps/mobile/src/features/memory/services/personalContext.ts:39; apps/mobile/services/cloudSettingsMapping.ts:137
- **Where to find it:** Open menu > Settings > Customize > Personalization > Response Style > Emoji (labels found in the code)
- **Needs:** a signed-in account

## S40.13 Technical-depth preference.

- **Expected:** The user can set how technical replies should be, and replies follow it.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:613; apps/mobile/src/features/memory/services/personalization.ts:30
- **Where to find it:** Open menu > Settings > Customize > Personalization > Technical Level (labels found in the code)
- **Needs:** a signed-in account

## S40.14 Language preference.

- **Expected:** The user can set the language replies are written in (separate from the interface language), and replies follow it.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:622; apps/mobile/src/features/memory/services/personalization.ts:30
- **Where to find it:** Open menu > Settings > Customize > Personalization > Response Language (labels found in the code)
- **Needs:** a signed-in account

## S40.16 Persistent custom instructions.

- **Expected:** The user can save standing custom instructions that apply to every new chat, and switch them off without deleting them.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:566; apps/mobile/app/(app)/profile/index.tsx:197; apps/mobile/src/features/memory/services/personalContext.ts:39; apps/mobile/services/cloudSettingsMapping.ts:137
- **Where to find it:** Open menu > Settings > Customize > Personalization > Custom Instructions (labels found in the code)
- **Needs:** a signed-in account

## S40.17 Project instructions.

- **Expected:** The user can give a project its own instructions that apply to every chat in that project.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/projects.tsx:180 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2773
- **Where to find it:** Open menu > Projects > (a project) > Instructions (labels found in the code)
- **Needs:** a signed-in account and a project

## S40.19 Conversation overrides.

- **Expected:** For one conversation the user can override their standing style/instructions without changing their defaults.
- **Code:** done. Evidence present: apps/mobile/stores/chat/chatViewStore.ts:66; apps/mobile/stores/chat/chatExecutionStore.ts:134; apps/mobile/stores/chat/chatMessageStore.ts:603
- **Where to find it:** Chat screen > Add to chat (+) > Choose style (labels found in the code)
- **Needs:** a signed-in account and a chat

## S40.23 Style reset.

- **Expected:** One action returns the user's style preferences to the defaults.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:394
- **Where to find it:** Open menu > Settings > Customize > Personalization > Reset response style (labels found in the code)
- **Needs:** a signed-in account

## S40.24 Explanatory output style.

- **Expected:** The user can choose an explanatory style that explains reasoning and context, and replies follow it.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/StyleSelector.tsx:30; apps/mobile/stores/chat/chatExecutionStore.ts:1187
- **Where to find it:** Chat screen > Add to chat (+) > Choose style > Explanatory (labels found in the code)
- **Needs:** a signed-in account and a chat

## S40.26 Concise output style.

- **Expected:** The user can choose a concise style and replies are short and direct.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/personalization/index.tsx:380 (quoted code not found in the file now); apps/mobile/app/(app)/profile/index.tsx:197; apps/mobile/src/features/memory/services/personalContext.ts:39; apps/mobile/stores/chat/chatExecutionStore.ts:388 (quoted code not found in the file now)
- **Where to find it:** Chat screen > Add to chat (+) > Choose style > Concise (labels found in the code)
- **Needs:** a signed-in account and a chat
