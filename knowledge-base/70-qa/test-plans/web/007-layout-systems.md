---
id: "PLAN-web-007"
type: "test-plan"
title: "Web · 7. Layout systems"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "7"
---
# Web · 7. Layout systems

25 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S7.01 Centered new-chat layout.

- **Expected:** An empty new chat shows its start view (greeting, prompt entry or suggestions) centred in the available area rather than an empty transcript.
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:7637; apps/web/features/chat/pages/WebChatPage.tsx:5653 (quoted code not found in the file now); apps/web/app/chat/page.tsx:16
- **Earlier check in the running app:** PASS: E092 [PASS; New-chat layout and visible composer at tested mobile width]: 390×844 CSS viewport: chat composer fits, no horizontal document overflow (scrollWidth 390), hamburger opens drawer and Projects navigation closes it. Projects lists QA project with three conversations. Evidence mobile-chat.png and mobile-projects.png. Desktop browser emulation only.
- **Where to find it:** Sidebar or command palette > New chat, then look at the empty start screen (labels found in the code)

## S7.02 Reading-width conversation layout.

- **Expected:** Message text is constrained to a readable column width that stays centred when the window is wide.
- **Code:** done. Evidence present: apps/web/app/globals.css:842; apps/web/features/chat/components/messages/MessageBubble.tsx:2595; apps/web/app/chat/page.tsx:16
- **Where to find it:** no screen of its own. Width rule is in apps/web/app/globals.css and apps/web/features/chat/components/messages/MessageBubble.tsx; the exact max width value was not read.
- **Needs:** a conversation with long messages

## S7.03 Full-width data-analysis layout.

- **Expected:** Data work (tables, charts, spreadsheets) can be viewed in a layout that uses the full window width instead of the reading column.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/MarkdownTable.tsx:91; packages/ui/unified-chat/src/components/markdown/MarkdownTable.tsx:170; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:801
- **Where to find it:** not found in the code. Found the table components in packages/ui/unified-chat/src/components/markdown/MarkdownTable.tsx and MarkdownContent.tsx, but found no control that switches to a full-width data layout. Searched for full-width and data-view toggles in the chat folders.
- **Needs:** a conversation with a wide table

## S7.04 Conversation plus artifact split view.

- **Expected:** An artifact opens in its own pane beside the conversation so both are visible and usable at once.
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:5831 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:686; apps/web/features/chat/pages/WebChatPage.tsx:1226
- **Where to find it:** not found in the code. The artifact panel code exists (ArtifactsPanel.tsx), but the control that opens an artifact beside the conversation was not traced to a visible label.
- **Needs:** a conversation that produces an artifact

## S7.05 Conversation plus source-inspector split view.

- **Expected:** Sources behind an answer open in an inspector pane beside the conversation, so the reader can check a source without leaving the transcript.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:7872; apps/web/features/chat/components/research/ResearchPanel.tsx:407; apps/web/features/chat/pages/WebChatPage.tsx:1224
- **Where to find it:** not found in the code. ResearchPanel.tsx has a Sources heading and empty state, but the control that opens the inspector beside the conversation was not found.
- **Needs:** a conversation with sources

## S7.07 Conversation plus code workspace.

- **Expected:** A coding session shows the conversation alongside the code workspace (changes, diffs, terminal or editor) in one view.
- **Code:** done. Evidence present: apps/web/features/code/CloudCodePage.tsx:2646; apps/web/features/code/CloudCodePage.tsx:2886; apps/web/features/chat/pages/WebChatPage.tsx:7140
- **Where to find it:** not found in the code. The code workspace panels (CodeChangesPanel and the draft terminal or side panel) exist in apps/web/features/code/CloudCodePage.tsx, but the entry path from the chat screen was not confirmed.
- **Needs:** a Free or paid account with a code session

## S7.08 Multi-session tiled layout.

- **Expected:** Two or more live sessions are visible side by side in one window, each independently usable.
- **Code:** done. Evidence present: apps/web/features/code/components/CodeRail.tsx:530; apps/web/features/code/CloudCodePage.tsx:1800; apps/web/features/code/CloudCodePage.tsx:1853; apps/web/features/code/CloudCodePage.tsx:2423; apps/web/features/code/CloudCodePage.tsx:2914; apps/web/features/code/hooks/use-code-panes.ts:86; apps/web/features/code/hooks/use-code-panes.ts:93; apps/web/features/code/hooks/use-code-panes.ts:105; apps/web/features/code/components/CodePanes.tsx:25; apps/web/features/code/components/CodePanes.tsx:60
- **Where to find it:** Code session list: Cmd-click (Ctrl-click) a second session, then use the pane button Place panes side by side (labels found in the code)
- **Needs:** two code sessions

## S7.09 Stacked-session layout.

- **Expected:** Several live sessions can be stacked one above another in one window, each independently usable.
- **Code:** done. Evidence present: apps/web/features/code/components/CodeRail.tsx:530; apps/web/features/code/CloudCodePage.tsx:1800; apps/web/features/code/CloudCodePage.tsx:1853; apps/web/features/code/CloudCodePage.tsx:2423; apps/web/features/code/CloudCodePage.tsx:2914; apps/web/features/code/hooks/use-code-panes.ts:86; apps/web/features/code/hooks/use-code-panes.ts:93; apps/web/features/code/hooks/use-code-panes.ts:105; apps/web/features/code/components/CodePanes.tsx:25; apps/web/features/code/hooks/use-code-panes.ts:128; apps/web/features/code/CloudCodePage.module.css:2639; apps/web/features/code/CloudCodePage.module.css:2652
- **Where to find it:** Code session list: Cmd-click (Ctrl-click) several sessions, then use the pane button Stack panes (labels found in the code)
- **Needs:** two or more code sessions

## S7.11 Resizable right inspector.

- **Expected:** The right-hand inspector pane can be resized by drag or keyboard, and the conversation reflows.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:690; apps/web/features/chat/components/research/ResearchPanel.tsx:340 (quoted code not found in the file now); apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:627 (quoted code not found in the file now)
- **Where to find it:** Open the artifacts panel or the research panel, then drag its left edge labelled Resize artifacts panel or Resize research panel (labels found in the code)
- **Needs:** an artifact or research panel open

## S7.12 Collapsible secondary navigation.

- **Expected:** Secondary navigation (conversation list, menus) can be collapsed out of the way and reopened.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:7228; apps/web/features/chat/pages/WebChatPage.tsx:4789; apps/web/shared/stores/layout-store.ts:114
- **Where to find it:** Sidebar > Collapse sidebar (or Toggle sidebar); on narrow screens, Open navigation (labels found in the code)

## S7.15 Full-screen editor.

- **Expected:** An editor (prompt, document or source) can take over the whole screen for focused editing and return to the chat.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5901; apps/web/features/chat/components/Composer/ComposerInput.tsx:66; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4669
- **Where to find it:** Chat composer > Expand message input (labels found in the code)

## S7.16 Full-screen report reader.

- **Expected:** A long report (e.g. a research report) can be read in a full-screen reading view.
- **Code:** done. Evidence moved: apps/web/features/chat/components/research/ResearchReportView.tsx:376 (quoted code not found in the file now); apps/web/features/chat/components/research/ResearchReportView.tsx:699; apps/desktop/src/features/research/DeepResearchPage.tsx:181
- **Where to find it:** Research report > Full screen (exit with Exit full screen) (labels found in the code)
- **Needs:** a research report

## S7.17 Full-screen media viewer.

- **Expected:** An image or video in the conversation can be opened in a full-screen viewer and dismissed back to the chat.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3187; apps/web/features/chat/components/ImageLightbox.tsx:105; apps/web/features/chat/components/ImageLightbox.tsx:26
- **Where to find it:** Chat > click an image in a message to open it in the viewer; close it from the chat (labels found in the code)
- **Needs:** a conversation with an image

## S7.20 Persistent bottom composer.

- **Expected:** The composer stays anchored at the bottom of the chat while the transcript scrolls above it.
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:5759 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4881; apps/web/features/chat/pages/WebChatPage.tsx:7716
- **Earlier check in the running app:** PASS: E092 [PASS; New-chat layout and visible composer at tested mobile width]: 390×844 CSS viewport: chat composer fits, no horizontal document overflow (scrollWidth 390), hamburger opens drawer and Projects navigation closes it. Projects lists QA project with three conversations. Evidence mobile-chat.png and mobile-projects.png. Desktop browser emulation only.
- **Where to find it:** no screen of its own. Layout is in apps/web/features/chat/pages/WebChatPage.tsx and ChatComposerNew.tsx.
- **Needs:** a long conversation

## S7.21 Composer expansion for long prompts.

- **Expected:** The composer grows (or opens a larger editor) as a long prompt is typed, instead of staying one line.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2461; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:665
- **Where to find it:** Chat composer > type a long prompt > Expand message input (labels found in the code)

## S7.22 Scrollable transcript independent from side panels.

- **Expected:** The transcript scrolls in its own region, so scrolling it does not move side panels, header or composer (and vice versa).
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:7716; apps/web/features/chat/components/messages/ChatMessageList.tsx:2111; apps/web/features/chat/pages/WebChatPage.tsx:5831 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Scroll regions are set in apps/web/features/chat/pages/WebChatPage.tsx and apps/web/features/chat/components/messages/ChatMessageList.tsx.
- **Needs:** a long conversation and an open side panel

## S7.23 Sticky artifact toolbar.

- **Expected:** The artifact toolbar (copy, download, view toggles, close) stays visible while the artifact content scrolls.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1194 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1787
- **Where to find it:** Open an artifact > the viewer toolbar with Close artifact viewer; scroll the artifact body (labels found in the code)
- **Needs:** an artifact

## S7.24 Sticky table headers.

- **Expected:** Table headers stay pinned while a long table scrolls.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:584
- **Where to find it:** no screen of its own. The sticky header class is in packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx.
- **Needs:** a conversation with a long table

## S7.25 Responsive panel stacking.

- **Expected:** On narrow windows, side panels stop sitting beside the conversation and stack over it (overlay or sheet), then return beside it when wide.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:460 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:652; apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:617 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The overlay switch is in ArtifactsPanel.tsx and WorkSessionPanel.tsx; the exact width breakpoint was not read.
- **Needs:** an open side panel and a window that can be resized

## S7.26 Mobile bottom-sheet adaptation.

- **Expected:** On phone-sized screens, menus and pickers open as bottom sheets instead of desktop popovers.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1799; apps/web/features/chat/components/Composer/ComposerFooter.tsx:1815; apps/web/features/chat/components/work-session/WorkSessionPanel.tsx:1069
- **Where to find it:** Composer footer model picker at phone width (a menu or picker opens as a bottom drawer) (path not confirmed in the code; trust the screen)
- **Needs:** phone width

## S7.27 Tablet two-column adaptation.

- **Expected:** On tablet widths the app shows two columns (navigation plus content) instead of the phone single column.
- **Code:** done. Evidence present: apps/web/shared/components/layout/app-shell-layout.ts:32; apps/web/features/chat/pages/WebChatPage.tsx:7224
- **Where to find it:** no screen of its own. Breakpoint is in apps/web/shared/components/layout/app-shell-layout.ts and apps/web/features/chat/pages/WebChatPage.tsx.
- **Needs:** a tablet-width window or an iPad

## S7.28 Safe-area and virtual-keyboard accommodation.

- **Expected:** Content and the composer stay clear of notches/home indicators, and the layout adjusts when the on-screen keyboard opens.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4881; apps/web/app/globals.css:1362; apps/web/app/layout.tsx:57
- **Where to find it:** no screen of its own. Safe-area rules are in apps/web/features/chat/components/Composer/ChatComposerNew.tsx, apps/web/app/globals.css and apps/web/app/layout.tsx.
- **Needs:** a phone with a notch or home indicator

## S7.29 Minimum and maximum panel widths.

- **Expected:** Resizable or responsive panels enforce minimum and maximum widths so neither the panel nor the conversation collapses.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/stores/uiStore.ts:6; apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:473 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:686
- **Where to find it:** no screen of its own. The limits are 280 and 900 in packages/ui/unified-chat/src/stores/uiStore.ts.
- **Needs:** an open side panel

## S7.30 Layout restoration between visits.

- **Expected:** Layout choices the user made (sidebar collapsed, panel widths, open panels) come back on the next visit.
- **Code:** done. Evidence moved: apps/web/shared/stores/layout-store.ts:114; packages/ui/unified-chat/src/stores/uiStore.ts:81; apps/web/features/chat/pages/WebChatPage.tsx:7228; apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:468 (quoted code not found in the file now); apps/web/app/chat/page.tsx:16
- **Where to find it:** no screen of its own. Only the sidebar state is persisted under the agi-ui-store key in packages/ui/unified-chat/src/stores/uiStore.ts; panel widths and open panels were not confirmed as persisted.

## S7.32 Print-specific layouts.

- **Expected:** Printing a conversation or report produces a print-specific layout: no app chrome, the whole content, paper-friendly colours and sensible page breaks.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:2110; apps/web/app/globals.css:1882
- **Where to find it:** Conversation title menu > Print (labels found in the code)
- **Needs:** a conversation with messages
