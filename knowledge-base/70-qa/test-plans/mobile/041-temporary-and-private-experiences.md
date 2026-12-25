---
id: "PLAN-mobile-041"
type: "test-plan"
title: "Mobile · 41. Temporary and private experiences"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "41"
---
# Mobile · 41. Temporary and private experiences

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S41.01 Temporary-chat entry.

- **Expected:** The user can start a temporary chat (or make new chats temporary by default) from the chat surface.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:1255; apps/mobile/src/features/chat/components/TemporaryChatToggle.tsx:28 (quoted code not found in the file now); apps/mobile/stores/chat/chatMessageStore.ts:1974
- **Where to find it:** Chat screen (new chat) > top-right "Temporary" control (eye-off icon) > "Turn on temporary chat?" > Turn on (labels found in the code)

## S41.02 Visible temporary-mode banner.

- **Expected:** While a chat is temporary, a visible indicator says so for as long as the chat is open.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:1255; apps/mobile/src/features/chat/components/TemporaryChatToggle.tsx:28 (quoted code not found in the file now); apps/mobile/src/features/chat/components/TemporaryChatBanner.tsx:40 (quoted code not found in the file now); apps/mobile/app/(app)/chat/[id].tsx:2481; apps/mobile/stores/chat/chatMessageStore.ts:1974
- **Where to find it:** Chat screen > top-right "Temporary" control > Turn on, then open a chat thread: the explainer banner appears under the header (labels found in the code)

## S41.03 History-persistence explanation.

- **Expected:** The product explains accurately what is and is not kept from a temporary chat, and the explanation matches what happens.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/TemporaryChatBanner.tsx:40 (quoted code not found in the file now); apps/mobile/app/(app)/chat/[id].tsx:2481; apps/mobile/src/features/chat/utils/conversationMode.ts:37; apps/mobile/stores/chat/chatMessageStore.ts:1737
- **Where to find it:** Chat screen > top-right "Temporary" control > read the alert text "Turn on temporary chat?"; in a chat thread, tap "Learn more" in the banner (labels found in the code)
- **Needs:** a Free or paid account; the cloud text appears in Cloud mode, the local text in Local mode

## S41.04 Memory-read choice where offered.

- **Expected:** Where offered, the user can choose whether a temporary chat may read saved memory, and the choice is honoured.
- **Code:** done. Evidence moved: apps/mobile/stores/chat/chatExecutionStore.ts:1410 (quoted code not found in the file now); apps/mobile/src/features/chat/components/TemporaryChatBanner.tsx:9 (quoted code not found in the file now)
- **Where to find it:** Chat thread with temporary chat on > banner under header > "Personalized" switch (Cloud mode only) (labels found in the code)
- **Needs:** a signed-in account in Cloud mode; a Free account may not show the switch

## S41.05 Memory-write exclusion.

- **Expected:** Nothing from a temporary chat is saved to memory.
- **Code:** done. Evidence present: apps/mobile/stores/chat/chatExecutionStore.ts:3384
- **Where to find it:** no screen of its own.
- **Needs:** a Free or paid account

## S41.06 Custom-instruction choice.

- **Expected:** The user can choose whether custom instructions apply in a temporary chat.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/TemporaryChatBanner.tsx:17; apps/mobile/stores/chat/chatExecutionStore.ts:3454
- **Where to find it:** Chat thread with temporary chat on > banner under header > "Personalized" switch (Cloud mode only) (labels found in the code)
- **Needs:** a signed-in account in Cloud mode and saved custom instructions

## S41.08 File-retention explanation.

- **Expected:** The product explains what happens to files attached in a temporary chat and for how long they are kept.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/TemporaryChatBanner.tsx:9 (quoted code not found in the file now); apps/mobile/src/features/chat/upload/uploadAttachment.ts:86; apps/mobile/src/features/chat/components/ChatInput.tsx:499 (quoted code not found in the file now)
- **Where to find it:** Settings > Data controls > Privacy > Chat privacy (footnote under the retention group); temporary-chat banner in a chat thread (labels found in the code)
- **Needs:** a file to upload; a Free or paid account

## S41.14 Local-only conversation.

- **Expected:** The user can keep conversations only on their device, never uploaded to the account.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-privacy/index.tsx:38 (quoted code not found in the file now); apps/mobile/stores/chat/chatMessageStore.ts:1737; apps/mobile/src/features/chat/store/appModeStore.ts:62; apps/mobile/src/features/chat/utils/conversationMode.ts:37
- **Where to find it:** Side menu (drawer) or Settings > top segmented control "Local" / "Cloud" > choose Local (labels found in the code)
- **Needs:** none for Local mode; a signed-in account to compare with Cloud

## S41.16 Local-only Memory.

- **Expected:** The user can keep memory only on the device, never stored in the account.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/memory-summary.tsx:44 (quoted code not found in the file now); apps/mobile/storage/memory.ts:39; apps/mobile/src/features/chat/store/appModeStore.ts:62; apps/mobile/src/features/memory/services/consolidation.ts:73
- **Where to find it:** Settings > Customize > Memory > Local segment (Local / Cloud) > Memory summary, which says "Stored on this device only." (labels found in the code)

## S41.17 Clear local data.

- **Expected:** One action clears all data the app keeps on this device.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/storage.tsx:172 (quoted code not found in the file now); apps/mobile/app/(app)/settings/storage.tsx:194 (quoted code not found in the file now)
- **Where to find it:** Settings > Storage > scroll to "Danger Zone" > "Delete everything" (labels found in the code)
- **Needs:** a throwaway install or test account; this is destructive

## S41.18 Separate history, training, and retention controls.

- **Expected:** History, model training and data retention each have their own clearly separate control or statement.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-privacy/index.tsx:32; apps/mobile/src/features/settings/cloud-privacy/index.tsx:43
- **Where to find it:** Settings > Data controls > Privacy: "Model training", "Telemetry off by default", "Data retention" card; "Chat privacy" > "Temporary Chat" and "Delete all chats" (labels found in the code)
- **Needs:** a signed-in account in Cloud mode for the training controls; "Data retention" card only in Cloud mode

## S41.19 Privacy-setting education.

- **Expected:** The product explains, in context, what each privacy setting does.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-privacy/index.tsx:38 (quoted code not found in the file now); apps/mobile/src/features/settings/index.tsx:572 (quoted code not found in the file now); apps/mobile/src/features/chat/utils/conversationMode.ts:37
- **Where to find it:** Settings > Data controls > Privacy: each card under "Our approach to privacy" has its own explanation line; "Chat privacy" > "Temporary Chat" footnote (labels found in the code)
- **Needs:** none for the Privacy cards; a signed-in Cloud account for the personalization switch

## S41.20 Per-feature processing-location disclosure.

- **Expected:** For each feature the product says where the data is processed (on device, AGI cloud, a named provider).
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-privacy/index.tsx:33 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-privacy/index.tsx:123 (quoted code not found in the file now)
- **Where to find it:** Settings > Data controls > Privacy > "Data use & access" > scroll to "Where each feature processes your data" (labels found in the code)
