---
id: "PLAN-mobile-016"
type: "test-plan"
title: "Mobile · 16. User-message components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "16"
---
# Mobile · 16. User-message components

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S16.01 User identity/avatar.

- **Expected:** The author of each turn is distinguishable visually (avatar, name, alignment/bubble style or terminal marker) AND announced to assistive tech (R-n).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:672 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:686; apps/mobile/src/features/chat/components/MessageList.tsx:377; apps/mobile/app/(app)/chat/[id].tsx:2577
- **Where to find it:** Chat > send any message > look at your message and the reply (labels found in the code)
- **Needs:** a Free or paid account

## S16.02 Message text.

- **Expected:** The text the user sent is shown in their message in the transcript.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:659 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:1691; apps/mobile/app/(app)/chat/[id].tsx:2577; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat > send any message > your message in the transcript (path not confirmed in the code; trust the screen)
- **Needs:** a Free or paid account

## S16.03 Attachment group.

- **Expected:** Files and images sent with a user turn are listed on that message (thumbnail or named chip) after sending.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:727 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:760 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2616; apps/mobile/app/(app)/chat/[id].tsx:2577; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat > attach a file or image in the message box > send > the sent message (labels found in the code)
- **Needs:** a file or image to upload

## S16.04 Source and context chips.

- **Expected:** A sent user message shows chips for the non-file context it carried (quoted text, connector/MCP resources, page, editor selection, @mentions).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2290
- **Where to find it:** not found in the code. Searched MessageBubble.tsx: the only chips on a sent user message are a quoted-text chip (text starting with "> " then a blank line) and a "Skill: " chip. No code adds connector, page, editor-selection or @mention chips to a sent message.

## S16.07 Copy action.

- **Expected:** A sent user message offers a Copy action that puts its text on the clipboard.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:528 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:589 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:1759; apps/mobile/app/(app)/chat/[id].tsx:2577; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat > long-press your sent message > Copy Message (labels found in the code)
- **Needs:** a sent message

## S16.08 Edit action.

- **Expected:** A sent user message can be edited in place and resubmitted, producing a new reply.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1643; apps/mobile/src/features/chat/components/MessageBubble.tsx:3315; apps/mobile/stores/chat/chatExecutionStore.ts:3138 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:6127; apps/mobile/app/(app)/chat/[id].tsx:2577; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat > long-press your sent message > Edit Message (labels found in the code)
- **Needs:** a sent message in a chat

## S16.09 Resend action.

- **Expected:** A sent user message can be re-sent unchanged from the message itself to get a fresh reply.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:847 (quoted code not found in the file now)
- **Where to find it:** Chat > long-press your sent message > Resend (labels found in the code)
- **Needs:** a sent message in a chat

## S16.11 Message-version navigation.

- **Expected:** When a user message has several revisions the user can page between them (n of m) and the thread follows the chosen revision.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:3200
- **Where to find it:** Chat > Edit Message on a sent message (S16.08) > version pager under your message (labels found in the code)
- **Needs:** a sent message that has been edited

## S16.15 Delivery-failed state.

- **Expected:** When a user message fails to deliver, the transcript shows a clear failed state for that turn.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/chat/[id].tsx:1477 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:1045 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:1751; apps/mobile/app/(app)/chat/[id].tsx:2577; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat > send a message with the network off > the failed message bubble (labels found in the code)
- **Needs:** a way to turn the network off on the test device

## S16.16 Retry-send action.

- **Expected:** A failed send offers Retry that re-sends the same turn (text and attachments) and replaces the failure with the new outcome.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2023; apps/mobile/stores/chat/chatExecutionStore.ts:5603; apps/mobile/app/(app)/chat/[id].tsx:2577; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat > failed message bubble > Retry (labels found in the code)
- **Needs:** a way to turn the network off on the test device

## S16.17 Queued-message state.

- **Expected:** A message sent while a reply is still running is shown as queued (not yet sent) until it goes out.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:1902; apps/mobile/src/features/chat/components/ChatInput.tsx:952; apps/mobile/src/features/chat/components/MessageBubble.tsx:2240; apps/mobile/app/(app)/chat/[id].tsx:2577; apps/mobile/src/features/chat/components/MessageList.tsx:377; apps/mobile/services/offlineQueue.ts:305; apps/mobile/__tests__/network-status-late-restore.test.ts:101; apps/mobile/stores/chat/chatMessageStore.ts:1144
- **Where to find it:** Chat > send a second message while a reply is still running > the row above the message box (labels found in the code)
- **Needs:** a chat where a reply is still running (or the network off for the offline badge)

## S16.18 Draft versus submitted distinction.

- **Expected:** Unsent composer text is kept as a draft per conversation, separate from sent messages, and a failed send returns to the composer as an unsent draft.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:1037; apps/mobile/src/features/chat/draftStore.ts:137; apps/mobile/app/(app)/chat/[id].tsx:2759; apps/mobile/app/(app)/chat/[id].tsx:2577; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat > type in the message box without sending > switch chats and come back; and a failed send (labels found in the code)
- **Needs:** a way to turn the network off on the test device
