---
id: "PLAN-desktop-018"
type: "test-plan"
title: "Desktop · 18. Conversation-level controls"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "18"
---
# Desktop · 18. Conversation-level controls

22 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S18.01 Automatic title.

- **Expected:** A new conversation gets a meaningful title automatically without the user naming it.
- **Code:** done. Evidence present: apps/web/app/api/chat/conversations/[id]/messages/lib/persist-message.ts:200; apps/web/features/chat/pages/WebChatPage.tsx:5040
- **Where to find it:** no screen of its own. The title is generated in apps/web/app/api/chat/conversations/[id]/messages/lib/persist-message.ts; there is no visible control for it, so the tester only sees the result.

## S18.02 Manual rename.

- **Expected:** The user can rename a conversation and the new title persists.
- **Code:** done. Evidence present: apps/web/features/chat/components/ConversationTitleMenu.tsx:153; apps/web/shared/components/layout/WebAppShell.tsx:345
- **Where to find it:** Chat screen > conversation title at the top > Rename (labels found in the code)

## S18.03 Pin and unpin.

- **Expected:** A conversation can be pinned so it stays at the top of the list, and unpinned.
- **Code:** done. Evidence present: apps/web/app/api/chat/conversations/[id]/route.ts:359; apps/web/app/api/chat/conversations/bulk/route.ts:74
- **Where to find it:** Sidebar > the row's More options button (three dots, hover the row) > Pin; later the same menu > Unpin (labels found in the code)

## S18.04 Archive and restore.

- **Expected:** A conversation can be archived (hidden, kept) and later restored.
- **Code:** done. Evidence moved: packages/ui/ui/src/sidebar/SessionItem.tsx:386; apps/web/shared/components/layout/WebAppShell.tsx:322 (quoted code not found in the file now)
- **Where to find it:** Sidebar > a row's More options button > Archive; to bring it back open Show archived chats and use the row's More options > Restore (labels found in the code)

## S18.05 Delete.

- **Expected:** A conversation can be deleted, with confirmation, and it disappears everywhere.
- **Code:** done. Evidence present: apps/web/app/api/chat/conversations/[id]/route.ts:501; apps/web/app/api/chat/conversations/[id]/restore/route.ts:27; apps/web/app/api/chat/conversations/bulk/route.ts:63
- **Where to find it:** Sidebar > a row's More options button > Delete, or chat screen > conversation title > Delete (some labels not found in the code; trust the screen)

## S18.06 Duplicate.

- **Expected:** A conversation can be duplicated into a new, independent conversation.
- **Code:** done. Evidence present: apps/web/features/chat/components/ConversationTitleMenu.tsx:209; apps/web/features/chat/pages/WebChatPage.tsx:7422
- **Where to find it:** Chat screen > conversation title at the top > Duplicate as branch (labels found in the code)

## S18.07 Move to Project.

- **Expected:** An existing conversation can be moved into a Project.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/SessionItem.tsx:414; apps/web/shared/components/layout/WebAppShell.tsx:379
- **Where to find it:** Sidebar > a row's More options button > Move to project > the project name; or chat screen > conversation title > Move to project (labels found in the code)
- **Needs:** a project created first

## S18.09 Change conversation mode.

- **Expected:** Where the agent works on the user's own files (CLI and VS Code), the user can switch its mode (such as plan or ask first) within a conversation and later turns follow it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6182; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2808; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1112
- **Where to find it:** none: no app has a Chat or Work switch since 2026-12-24

## S18.10 Change privacy mode through an explicit flow.

- **Expected:** The user switches a conversation's privacy mode (e.g. temporary/incognito, local-only) through an explicit flow that explains the consequence.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:356 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1829
- **Where to find it:** Composer + button > Use incognito (switch to Exit incognito); the same menu shows End temporary chat (labels found in the code)

## S18.11 Conversation search.

- **Expected:** The user can search within the open conversation's messages.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageSearch.tsx:96; apps/web/features/chat/components/messages/ChatMessageList.tsx:1541; apps/web/features/chat/components/messages/ChatMessageList.tsx:2093
- **Where to find it:** Keyboard: Command+F (Ctrl+F on Windows/Linux) in an open chat > Search messages box (labels found in the code)
- **Needs:** a conversation with repeated words

## S18.12 Jump between search matches.

- **Expected:** In-conversation search moves between matches (next/previous) and scrolls to each.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageSearch.tsx:132; apps/web/features/chat/components/messages/ChatMessageList.tsx:1518
- **Where to find it:** Search messages box (after Command+F) > Next match and Previous match arrows (labels found in the code)
- **Needs:** a conversation with repeated words

## S18.15 Jump to latest.

- **Expected:** After scrolling up, one control returns the view to the latest message.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:384; apps/web/features/chat/components/messages/ChatMessageList.tsx:1582
- **Where to find it:** Chat screen > round down-arrow button labelled Scroll to bottom (appears when you scroll up) (labels found in the code)
- **Needs:** a long conversation

## S18.17 Branch-tree navigation.

- **Expected:** A conversation with branches lets the user see and switch between branches.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2614; apps/web/features/chat/pages/WebChatPage.tsx:7753
- **Where to find it:** Hover an assistant reply > Branch conversation from here; then the branch arrows on that message (Previous branch, Next branch) (labels found in the code)

## S18.18 Conversation export.

- **Expected:** The whole conversation can be exported to a file (e.g. Markdown, PDF, JSON).
- **Code:** done. Evidence present: apps/web/features/chat/components/ConversationTitleMenu.tsx:198; apps/web/features/chat/pages/WebChatPage.tsx:7938
- **Where to find it:** Chat screen > conversation title at the top > Export… (some labels not found in the code; trust the screen)

## S18.19 Conversation sharing.

- **Expected:** The user can share a conversation (e.g. a read-only link) from the conversation.
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:7502; apps/web/features/chat/components/share/ShareConversationDialog.tsx:444; apps/web/features/chat/hooks/use-share-conversation.ts:177 (quoted code not found in the file now)
- **Where to find it:** Chat screen > conversation title at the top > Share…, or the header button Share conversation (some labels not found in the code; trust the screen)

## S18.20 Shared-link management.

- **Expected:** The user can see and revoke links they have shared.
- **Code:** done. Evidence moved: apps/web/features/chat/components/share/ShareConversationDialog.tsx:223; apps/web/features/chat/hooks/use-share-conversation.ts:212 (quoted code not found in the file now)
- **Where to find it:** Share conversation dialog (open it again from Share…) > Revoke share (some labels not found in the code; trust the screen)
- **Needs:** a shared conversation

## S18.21 Conversation details inspector.

- **Expected:** A conversation details view shows its metadata (created/updated, model, message count, id, project).
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:6614; apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:1115; apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:942; apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:558
- **Where to find it:** Panels button (top right of the chat) > Open Chat details; the Details section is at the bottom of the panel (labels found in the code)
- **Needs:** a conversation with messages

## S18.22 Context and source inspector.

- **Expected:** The user can inspect what context and sources the conversation is using (files, instructions, memory, token budget).
- **Code:** done. Evidence present: apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:1113; apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:1023; apps/web/features/chat/pages/WebChatPage.tsx:6614
- **Where to find it:** Panels button (top right of the chat) > Open Chat details > Context and Sources sections (some labels not found in the code; trust the screen)
- **Needs:** a conversation that used files or web search

## S18.25 Conversation-level enabled tools.

- **Expected:** Tool enablement (web search, code, etc.) can be set for this conversation and persists across its turns.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:1903; apps/web/features/chat/pages/WebChatPage.tsx:1925
- **Where to find it:** Composer + button > Deep Research (a switch); Web search is automatic for models that support it (labels found in the code)

## S18.26 Conversation-level connected accounts.

- **Expected:** The user can choose which connected accounts/connectors this conversation may use.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1007; apps/web/features/chat/pages/WebChatPage.tsx:2763
- **Known to be unfinished:** ['ui']
- **Where to find it:** Composer + button > Connectors > a connector name (switch per connector); Manage in Settings for the full list (labels found in the code)
- **Needs:** a connected connector account

## S18.27 Active tasks associated with the conversation.

- **Expected:** The conversation shows the active tasks/runs started from it and their status.
- **Code:** done. Evidence moved: apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:295 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7844; apps/web/features/chat/pages/WebChatPage.tsx:6971
- **Where to find it:** A task that runs > open its details beside the chat; they list Progress, Outputs and the run status (labels found in the code)
- **Needs:** a Work task that runs

## S18.28 Continuation on another device.

- **Expected:** A conversation started on one device can be continued on another.
- **Code:** done. Evidence present: apps/web/app/api/chat/conversations/[id]/messages/lib/persist-message.ts:200; packages/ui/ui/src/sidebar/SessionItem.tsx:266
- **Where to find it:** no screen of its own. The code shows server-side saving only (persist-message.ts and the sidebar row); no visible continue control was found.
- **Needs:** a second device or browser signed into the same account
