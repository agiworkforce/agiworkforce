---
id: "PLAN-mobile-018"
type: "test-plan"
title: "Mobile · 18. Conversation-level controls"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "18"
---
# Mobile · 18. Conversation-level controls

15 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S18.01 Automatic title.

- **Expected:** A new conversation gets a meaningful title automatically without the user naming it.
- **Code:** done. Evidence present: apps/mobile/app/(app)/(tabs)/chat.tsx:569; apps/mobile/src/features/chat/ChatsListScreen.tsx:124
- **Where to find it:** no screen of its own. The code sets the title to the first 40 characters of the first message (chat.tsx around line 762), with 'New chat' as fallback. No AI-generated summary title was found in apps/mobile; a server-side title step is unknown.

## S18.02 Manual rename.

- **Expected:** The user can rename a conversation and the new title persists.
- **Code:** done. Evidence moved: apps/mobile/src/features/conversation-actions/useConversationActions.ts:267; apps/mobile/app/(app)/chat/[id].tsx:1195 (quoted code not found in the file now)
- **Where to find it:** Open a chat > Conversation menu > Rename (labels found in the code)

## S18.03 Pin and unpin.

- **Expected:** A conversation can be pinned so it stays at the top of the list, and unpinned.
- **Code:** done. Evidence moved: apps/mobile/src/features/conversation-actions/useConversationActions.ts:124 (quoted code not found in the file now); apps/mobile/stores/chat/chatMessageStore.ts:965; apps/mobile/src/features/chat/ChatsListScreen.tsx:148
- **Where to find it:** See all chats > long-press a chat row > Pin (or Unpin) (labels found in the code)

## S18.04 Archive and restore.

- **Expected:** A conversation can be archived (hidden, kept) and later restored.
- **Code:** done. Evidence present: apps/mobile/services/cloudSyncEngine.ts:128
- **Where to find it:** Open a chat > Conversation menu > Archive; restore at Settings > Data controls > Archived chats (labels found in the code)
- **Needs:** a signed-in account with a Cloud chat

## S18.05 Delete.

- **Expected:** A conversation can be deleted, with confirmation, and it disappears everywhere.
- **Code:** done. Evidence moved: apps/mobile/src/features/conversation-actions/useConversationActions.ts:160 (quoted code not found in the file now)
- **Where to find it:** Open a chat > Conversation menu > Delete (labels found in the code)
- **Needs:** a chat you can delete

## S18.07 Move to Project.

- **Expected:** An existing conversation can be moved into a Project.
- **Code:** done. Evidence present: apps/mobile/src/features/conversation-actions/useConversationActions.ts:279
- **Where to find it:** Open a chat > Conversation menu > Move to project (labels found in the code)
- **Needs:** at least one Project

## S18.09 Change conversation mode.

- **Expected:** Where the agent works on the user's own files (CLI and VS Code), the user can switch its mode (such as plan or ask first) within a conversation and later turns follow it.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2387
- **Where to find it:** none: no app has a Chat or Work switch since 2026-12-24
- **Needs:** a signed-in account whose plan includes multi-step tasks and Cloud mode; the switch is hidden on a chat that already started

## S18.10 Change privacy mode through an explicit flow.

- **Expected:** The user switches a conversation's privacy mode (e.g. temporary/incognito, local-only) through an explicit flow that explains the consequence.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/TemporaryChatToggle.tsx:21 (quoted code not found in the file now); apps/mobile/src/features/chat/components/TemporaryChatToggle.tsx:8 (quoted code not found in the file now)
- **Where to find it:** Chat tab > top-right eye-off button (Enable temporary chat) > Turn on temporary chat? (labels found in the code)

## S18.15 Jump to latest.

- **Expected:** After scrolling up, one control returns the view to the latest message.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageList.tsx:528; apps/mobile/src/features/chat/components/MessageList.tsx:264
- **Where to find it:** Open a long chat > scroll up > round down-arrow button (Scroll to bottom) (labels found in the code)
- **Needs:** a conversation long enough to scroll

## S18.17 Branch-tree navigation.

- **Expected:** A conversation with branches lets the user see and switch between branches.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:3133
- **Where to find it:** Open a chat > long-press a message > Branch Conversation from Here (labels found in the code)
- **Needs:** a chat with messages; not available in temporary chats

## S18.18 Conversation export.

- **Expected:** The whole conversation can be exported to a file (e.g. Markdown, PDF, JSON).
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2837; apps/mobile/app/(app)/chat/[id].tsx:1790
- **Where to find it:** Open a chat > Conversation menu > Export > Export as Markdown (labels found in the code)

## S18.19 Conversation sharing.

- **Expected:** The user can share a conversation (e.g. a read-only link) from the conversation.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/chat/[id].tsx:1535 (quoted code not found in the file now)
- **Where to find it:** Open a chat > Conversation menu > Share (labels found in the code)
- **Needs:** a signed-in account and a Cloud chat

## S18.20 Shared-link management.

- **Expected:** The user can see and revoke links they have shared.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/shared-links.tsx:48 (quoted code not found in the file now); apps/mobile/app/(app)/settings/shared-links.tsx:92 (quoted code not found in the file now); apps/mobile/src/features/shared-links/service.ts:43 (quoted code not found in the file now); apps/mobile/src/features/settings/index.tsx:443 (quoted code not found in the file now)
- **Where to find it:** Open menu > Settings > Data controls > Shared links (labels found in the code)
- **Needs:** a Cloud account with at least one shared link

## S18.22 Context and source inspector.

- **Expected:** The user can inspect what context and sources the conversation is using (files, instructions, memory, token budget).
- **Code:** done. Evidence moved: apps/mobile/app/(app)/chat/[id].tsx:1554 (quoted code not found in the file now)
- **Where to find it:** Open a chat > Conversation menu > What is in context (labels found in the code)

## S18.28 Continuation on another device.

- **Expected:** A conversation started on one device can be continued on another.
- **Code:** done. Evidence moved: apps/mobile/stores/chat/chatExecutionStore.ts:1484; apps/mobile/src/features/chat/ChatsListScreen.tsx:330 (quoted code not found in the file now)
- **Where to find it:** Second device: Open menu > See all chats > open the same chat (labels found in the code)
- **Needs:** two devices signed in to the same account
