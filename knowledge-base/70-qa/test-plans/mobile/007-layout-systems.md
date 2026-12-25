---
id: "PLAN-mobile-007"
type: "test-plan"
title: "Mobile · 7. Layout systems"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "7"
---
# Mobile · 7. Layout systems

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S7.01 Centered new-chat layout.

- **Expected:** An empty new chat shows its start view (greeting, prompt entry or suggestions) centred in the available area rather than an empty transcript.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:1283; apps/mobile/src/features/chat/components/ChatEmptyState.tsx:55 (quoted code not found in the file now); apps/mobile/app/(app)/chat/[id].tsx:2282
- **Where to find it:** First screen after sign-in (the new chat). On a phone, tap "Open menu" then "New chat" from a conversation. (labels found in the code)
- **Needs:** a signed-in account

## S7.02 Reading-width conversation layout.

- **Expected:** Message text is constrained to a readable column width that stays centred when the window is wide.
- **Code:** done. Evidence moved: apps/mobile/src/shared/layout/contentColumn.ts:5; apps/mobile/src/features/chat/components/MessageList.tsx:90 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No reading-width cap found for chat messages. MessageBubble.tsx uses maxWidth '85%' (lines 686, 2301), and MessageList.tsx does not use contentColumn. contentColumn('reading') in apps/mobile/src/shared/layout/contentColumn.ts is used only by other screens (Toast, ApprovalModal, AgentsScreen, CustomizeScreen and similar) and MemoryUsedChip/ConversationExportSheet. Searched apps/mobile for contentColumn( and READING_COLUMN_MAX_WIDTH.

## S7.12 Collapsible secondary navigation.

- **Expected:** Secondary navigation (conversation list, menus) can be collapsed out of the way and reopened.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2314; apps/mobile/app/(app)/chat/[id].tsx:1659; apps/mobile/src/features/shell/drawerGestures.ts:39
- **Where to find it:** Conversation screen on a phone-width window: tap "Open menu" at the top left to open the sidebar, and close it again. (labels found in the code)

## S7.15 Full-screen editor.

- **Expected:** An editor (prompt, document or source) can take over the whole screen for focused editing and return to the chat.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:2151; apps/mobile/src/features/chat/components/ChatInput.tsx:2399; apps/mobile/src/features/chat/components/ChatInput.tsx:2406
- **Where to find it:** Chat message box: tap "Expand message" at its top right corner after typing a long message. (labels found in the code)

## S7.16 Full-screen report reader.

- **Expected:** A long report (e.g. a research report) can be read in a full-screen reading view.
- **Code:** done. Evidence present: apps/mobile/src/features/research/ReportsScreen.tsx:616; apps/mobile/src/features/research/ReportsScreen.tsx:278; apps/mobile/src/features/drawer/components/DrawerContent.tsx:565; apps/mobile/src/features/research/ReportsScreen.tsx:291
- **Where to find it:** Sidebar > Reports > tap a report in the list. (labels found in the code)
- **Needs:** a saved research report on the account

## S7.17 Full-screen media viewer.

- **Expected:** An image or video in the conversation can be opened in a full-screen viewer and dismissed back to the chat.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:3217; apps/mobile/src/features/chat/components/ImageFullScreen.tsx:609; apps/mobile/src/features/chat/components/ImageFullScreen.tsx:29 (quoted code not found in the file now)
- **Where to find it:** A chat that contains an image: tap the image in the message. (path not confirmed in the code; trust the screen)
- **Needs:** a chat with an image in it

## S7.20 Persistent bottom composer.

- **Expected:** The composer stays anchored at the bottom of the chat while the transcript scrolls above it.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:1004; apps/mobile/app/(app)/chat/[id].tsx:2577; apps/mobile/app/(app)/chat/[id].tsx:2282
- **Where to find it:** no screen of its own.
- **Needs:** a chat with enough messages to scroll

## S7.21 Composer expansion for long prompts.

- **Expected:** The composer grows (or opens a larger editor) as a long prompt is typed, instead of staying one line.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:2149; apps/mobile/src/features/chat/components/ChatInput.tsx:1059 (quoted code not found in the file now)
- **Where to find it:** Chat message box: type a long prompt; the box grows and shows "Expand message" at its top right. (labels found in the code)

## S7.22 Scrollable transcript independent from side panels.

- **Expected:** The transcript scrolls in its own region, so scrolling it does not move side panels, header or composer (and vice versa).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageList.tsx:239; apps/mobile/src/features/chat/components/MessageList.tsx:239
- **Where to find it:** no screen of its own.
- **Needs:** a chat with a long transcript

## S7.23 Sticky artifact toolbar.

- **Expected:** The artifact toolbar (copy, download, view toggles, close) stays visible while the artifact content scrolls.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:340 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1080; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:373
- **Where to find it:** An artifact card in a chat reply: tap the card, then look at the toolbar at the top of the full-screen artifact. (labels found in the code)
- **Needs:** a chat that has an artifact in it

## S7.25 Responsive panel stacking.

- **Expected:** On narrow windows, side panels stop sitting beside the conversation and stack over it (overlay or sheet), then return beside it when wide.
- **Code:** done. Evidence present: apps/mobile/app/(app)/_layout.tsx:58; apps/mobile/src/features/shell/drawerGestures.ts:36; apps/mobile/src/shared/hooks/useResponsiveLayout.ts:23
- **Where to find it:** no screen of its own. The threshold is in apps/mobile/src/shared/hooks/useResponsiveLayout.ts (280 sidebar plus 720 content). The app's _layout.tsx uses useTabletLayout, which was not opened.
- **Needs:** a window that can be resized (tablet or wide simulator)

## S7.26 Mobile bottom-sheet adaptation.

- **Expected:** On phone-sized screens, menus and pickers open as bottom sheets instead of desktop popovers.
- **Code:** done. Evidence present: apps/mobile/src/features/model-picker/components/ModelPickerSheet.tsx:13; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:14; apps/mobile/app/(app)/chat/[id].tsx:1111
- **Where to find it:** Chat message box: tap "Add to chat" to open a bottom sheet. (labels found in the code)

## S7.27 Tablet two-column adaptation.

- **Expected:** On tablet widths the app shows two columns (navigation plus content) instead of the phone single column.
- **Code:** done. Evidence present: apps/mobile/app/(app)/_layout.tsx:44; apps/mobile/src/features/shell/drawerGestures.ts:36
- **Where to find it:** no screen of its own. Threshold in apps/mobile/src/shared/hooks/useResponsiveLayout.ts. The sidebar is a permanent drawer in apps/mobile/app/(app)/_layout.tsx.
- **Needs:** a tablet-width window

## S7.28 Safe-area and virtual-keyboard accommodation.

- **Expected:** Content and the composer stay clear of notches/home indicators, and the layout adjusts when the on-screen keyboard opens.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2278; apps/mobile/app/(app)/chat/[id].tsx:2287; apps/mobile/app/(app)/chat/[id].tsx:1649
- **Where to find it:** no screen of its own.
- **Needs:** a phone-size simulator

## S7.29 Minimum and maximum panel widths.

- **Expected:** Resizable or responsive panels enforce minimum and maximum widths so neither the panel nor the conversation collapses.
- **Code:** done. Evidence present: apps/mobile/src/shared/hooks/useResponsiveLayout.ts:3; apps/mobile/src/shared/hooks/useResponsiveLayout.ts:28; apps/mobile/app/(app)/_layout.tsx:63; apps/mobile/src/shared/layout/contentColumn.ts:26
- **Where to find it:** no screen of its own. Limits are constants in apps/mobile/src/shared/hooks/useResponsiveLayout.ts. A minimum width for the chat column is not a separate control.
- **Needs:** a window that can be resized

## S7.32 Print-specific layouts.

- **Expected:** Printing a conversation or report produces a print-specific layout: no app chrome, the whole content, paper-friendly colours and sensible page breaks.
- **Code:** done. Evidence present: apps/mobile/services/fileCreation.ts:825; apps/mobile/src/features/chat/components/ConversationExportSheet.tsx:55; apps/mobile/services/exportMarkdownHtml.ts:60
- **Where to find it:** Conversation menu > Export > Print (top right of a chat). (labels found in the code)
- **Needs:** a chat with messages (a printer is optional)
