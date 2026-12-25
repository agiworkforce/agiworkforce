---
id: "PLAN-desktop-041"
type: "test-plan"
title: "Desktop · 41. Temporary and private experiences"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "41"
---
# Desktop · 41. Temporary and private experiences

14 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S41.01 Temporary-chat entry.

- **Expected:** The user can start a temporary chat (or make new chats temporary by default) from the chat surface.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:359 (quoted code not found in the file now); apps/web/features/settings/sections/PrivacySection.tsx:717; apps/web/features/settings/components/WebSettingsModal.tsx:199 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:2666
- **Where to find it:** Composer > + menu > Use incognito (desktop: File > New Temporary Chat) (labels found in the code)

## S41.02 Visible temporary-mode banner.

- **Expected:** While a chat is temporary, a visible indicator says so for as long as the chat is open.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:7358; apps/web/features/chat/pages/WebChatPage.tsx:7349; apps/web/features/chat/pages/WebChatPage.tsx:2211
- **Where to find it:** Top header of a temporary chat: Temporary chat (some labels not found in the code; trust the screen)

## S41.03 History-persistence explanation.

- **Expected:** The product explains accurately what is and is not kept from a temporary chat, and the explanation matches what happens.
- **Code:** done. Evidence present: apps/web/lib/temporary-chat-policy.ts:22
- **Where to find it:** Hover over the Use incognito row in the + menu, or Settings > Privacy > Start new chats as temporary (labels found in the code)

## S41.04 Memory-read choice where offered.

- **Expected:** Where offered, the user can choose whether a temporary chat may read saved memory, and the choice is honoured.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6133
- **Where to find it:** no screen of its own. The code offers no per-chat choice to let a temporary chat read memory. Expected says where offered, so this may not apply.

## S41.05 Memory-write exclusion.

- **Expected:** Nothing from a temporary chat is saved to memory.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:359 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:504; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:2754 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1193; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3919
- **Where to find it:** no screen of its own. The code path that skips memory writes was found, but the exact Settings memory screen was not traced.
- **Needs:** a Free or paid account with Memory turned on

## S41.06 Custom-instruction choice.

- **Expected:** The user can choose whether custom instructions apply in a temporary chat.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:7368; apps/web/lib/hooks/useChatStream.ts:836; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:713
- **Where to find it:** Top header of a temporary chat: the Personalized switch (labels found in the code)

## S41.07 Plugin availability in temporary mode.

- **Expected:** The user can tell which plugins/connectors work in a temporary chat and how they behave there.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:359 (quoted code not found in the file now); apps/web/lib/temporary-chat-policy.ts:25; apps/web/app/api/llm/v1/chat/completions/route.ts:721 (quoted code not found in the file now)
- **Where to find it:** Hover over the Use incognito row in the + menu (the retention note) (labels found in the code)
- **Needs:** a connector set up in the account

## S41.08 File-retention explanation.

- **Expected:** The product explains what happens to files attached in a temporary chat and for how long they are kept.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:504; apps/web/features/settings/sections/PrivacySection.tsx:717; apps/web/features/settings/sections/PrivacySection.tsx:739 (quoted code not found in the file now); apps/web/app/api/cron/purge-temporary-chats/route.ts:43 (quoted code not found in the file now)
- **Where to find it:** Settings > Privacy > How we protect your data (retention paragraph); also the attach note in the + menu (labels found in the code)

## S41.09 Generated-output saving choice.

- **Expected:** In a temporary chat the user can choose to keep a generated output (image, file) even though the chat is not saved.
- **Code:** done. Evidence present: apps/web/lib/server/media-assets.ts:143; apps/web/lib/server/video-generation-jobs.ts:371; apps/web/app/api/media/video/generate/route.ts:172
- **Where to find it:** not found in the code. The code keeps generated media for a temporary chat in media-assets.ts, video-generation-jobs.ts and the video route, but no control for a user to choose to keep the output was found in the chat UI. Searched the chat and library folders for save and keep wording without a match.
- **Needs:** a temporary chat that makes an image or video

## S41.10 Save temporary conversation explicitly.

- **Expected:** The user can explicitly save a temporary conversation, and everything in it is then kept.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:905; apps/web/app/api/chat/conversations/[id]/keep/route.ts:45
- **Where to find it:** Composer > + menu > Exit incognito, then the Save this chat? dialog > Save chat (only when the chat has messages) (labels found in the code)
- **Needs:** a temporary chat with at least one message

## S41.11 Temporary-to-normal conversion review.

- **Expected:** Before a temporary chat becomes a normal one, the user sees what will be kept and confirms.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:4989
- **Where to find it:** Composer > + menu > Exit incognito, then the Save this chat? dialog (before confirming) (labels found in the code)
- **Needs:** a temporary chat with messages

## S41.18 Separate history, training, and retention controls.

- **Expected:** History, model training and data retention each have their own clearly separate control or statement.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/PrivacySection.tsx:743 (quoted code not found in the file now); apps/web/features/settings/sections/PrivacySection.tsx:481 (quoted code not found in the file now); apps/web/features/settings/sections/PrivacySection.tsx:519
- **Where to find it:** Settings > Privacy: Start new chats as temporary, Only use models that do not train on your chats, How we protect your data (labels found in the code)

## S41.19 Privacy-setting education.

- **Expected:** The product explains, in context, what each privacy setting does.
- **Code:** done. Evidence moved: apps/web/lib/temporary-chat-policy.ts:29; apps/web/features/settings/sections/PrivacySection.tsx:738 (quoted code not found in the file now)
- **Where to find it:** Settings > Privacy: the one-line description under each switch (labels found in the code)

## S41.20 Per-feature processing-location disclosure.

- **Expected:** For each feature the product says where the data is processed (on device, AGI cloud, a named provider).
- **Code:** done. Evidence present: apps/web/features/settings/sections/PrivacySection.tsx:117; apps/web/features/settings/sections/PrivacySection.tsx:526
- **Where to find it:** Settings > Privacy > Where each feature processes your data (labels found in the code)
