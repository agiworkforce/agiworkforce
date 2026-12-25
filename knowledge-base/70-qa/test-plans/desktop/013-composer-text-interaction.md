---
id: "PLAN-desktop-013"
type: "test-plan"
title: "Desktop · 13. Composer text interaction"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "13"
---
# Desktop · 13. Composer text interaction

36 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S13.01 Plain-text entry.

- **Expected:** The user can type a plain-text message into the composer and send it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2858; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** Chat home (first screen after sign-in) > message box that says "Ask anything. Type / for commands" > "Send message" button (labels found in the code)

## S13.02 Multiline entry.

- **Expected:** The composer accepts multi-line text (line breaks are kept in the sent message).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3517 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** Chat home > message box "Ask anything. Type / for commands" > press Shift+Enter between lines (labels found in the code)

## S13.03 Automatic height growth.

- **Expected:** The composer grows taller automatically as the text grows, up to a cap, then scrolls.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2441; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** Chat home > message box "Ask anything. Type / for commands" (the box grows as you type) (labels found in the code)

## S13.04 Manual expansion.

- **Expected:** The user can manually enlarge the composer (an expand control or resize handle) beyond its automatic height.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5901; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4703; apps/web/features/chat/components/Composer/ComposerInput.tsx:54
- **Where to find it:** Chat home > message box > "Expand message input" button at the top-right corner of the box (appears once the text is long) (labels found in the code)

## S13.05 Full-screen prompt editing.

- **Expected:** The user can open the draft in a full-screen (or external) editor and return it to the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5901; apps/web/features/chat/components/Composer/ComposerInput.tsx:66; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4669
- **Where to find it:** not found in the code. Only the inline expand control (S13.04) was found. No full-screen or external-editor control exists in the code: searched apps/web and packages/ui for "Exit full", "fullscreen", "full screen", "Open in" and "Edit in" in the composer files; the only hits are the map and artifact preview.

## S13.06 Send button.

- **Expected:** A visible send button submits the composed message (and is disabled with a reason when sending is blocked).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6958; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2706 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat home > message box > round "Send message" button at the right end of the box (after you type) (labels found in the code)

## S13.07 Stop button.

- **Expected:** While a reply is generating, a stop control ends it (keeping what was produced).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6977; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3443; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat home > send a message that needs a long answer > the same round button at the right end of the box, now a Stop control (labels found in the code)
- **Needs:** a reply that takes several seconds to generate

## S13.09 Newline shortcut.

- **Expected:** A keyboard shortcut (e.g. Shift+Enter) inserts a newline without sending.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3517 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** Chat home > message box > press Shift+Enter (Enter alone sends) (labels found in the code)

## S13.10 Undo and redo.

- **Expected:** Standard undo/redo shortcuts (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z) revert and reapply edits in the composer.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/composer-editor/extensions/index.ts:25; apps/web/features/chat/lib/composer-editor-gate.ts:46
- **Needs:** live-web
- **Where to find it:** no screen of its own. Undo comes from the composer editor extension in packages/ui/unified-chat/src/composer-editor/extensions/index.ts, but which composer arm is used depends on apps/web/features/chat/lib/composer-editor-gate.ts; the tester should check the behaviour in the running app.

## S13.11 Clipboard paste.

- **Expected:** Pasting from the clipboard inserts text into the composer and turns pasted files/images into attachments.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerInput.tsx:141; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2372; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** Chat home > message box > paste with Cmd+V (text, and copied files or images) (labels found in the code)
- **Needs:** a copied image or file on the Mac

## S13.12 Rich-text paste normalization.

- **Expected:** Pasting formatted (HTML/rich) text yields clean plain text in the composer, without styling or markup.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; packages/platform/utils/src/composerPaste.ts:131; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** no screen of its own. The paste decision reads the plain-text clipboard data in packages/platform/utils/src/composerPaste.ts; the rendered result was not verified.
- **Needs:** formatted text copied from another app

## S13.13 Code-paste formatting.

- **Expected:** Pasted source code is recognized and wrapped in a code block (with a way to paste it as plain text).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4983; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2383; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat home > message box > paste source code with Cmd+V > notice "Paste as plain text" (labels found in the code)
- **Needs:** a copied piece of source code

## S13.14 Long-prompt handling.

- **Expected:** Very long input is handled deliberately (turned into an attachment, collapsed, or clearly limited with feedback) instead of flooding the composer.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3665 (quoted code not found in the file now); packages/platform/utils/src/composerPaste.ts:45; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat home > message box > paste a very long text with Cmd+V > notice with "Put it back in the message" (labels found in the code)
- **Needs:** a long text copied to the clipboard (over 10,000 characters)

## S13.15 Character or token indicators where useful.

- **Expected:** Where length matters, the composer shows a character or token/context indicator before sending.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5926; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4761; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat home > message box > character counter under the box (shows only when the text is long) (labels found in the code)
- **Needs:** a very long text (about 75,000 characters)

## S13.16 Draft autosave.

- **Expected:** The unsent composer text is saved automatically while typing, so it survives a reload or crash.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4124; apps/web/features/chat/components/Composer/composer-draft-storage.ts:188; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4157
- **Where to find it:** no screen of its own. Drafts are written to browser storage (apps/web/features/chat/components/Composer/composer-draft-storage.ts), so they stay per browser. Temporary (incognito) chats do not save drafts.

## S13.17 Draft recovery.

- **Expected:** After a reload, crash or failed send, the unsent text is put back in the composer (with a notice).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4157; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:689; apps/web/features/chat/hooks/use-conversation-draft-sync.ts:246
- **Where to find it:** Chat home > message box; failed send shows the notice "Couldn't send. Restored here so you can try again." (labels found in the code)
- **Needs:** a way to turn off the internet connection

## S13.18 Draft isolation by conversation.

- **Expected:** Each conversation keeps its own unsent draft; switching chats never carries text into another chat.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3158 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** no screen of its own. The sidebar label was not traced; the parking logic is in ChatComposerNew.tsx around the conversation-change effect.
- **Needs:** two conversations

## S13.20 Prompt suggestions.

- **Expected:** The product offers prompt suggestions (e.g. follow-up questions) that the user can pick to fill or send the next message.
- **Code:** partial. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:1093
- **Known to be unfinished:** switch-on (deploy step 'follow-ups on'): change FOLLOW_UP_SUGGESTIONS_ENABLED_DEFAULT to true at apps/web/features/chat/components/messages/ChatMessageList.tsx:1223 (a turn that searched the web shows follow-ups without it); generator and settings toggle are built
- **Where to find it:** Settings > General > "Suggest follow-ups after web searches" switch; suggestions then appear under a chat reply (labels found in the code)

## S13.21 Prompt-template insertion.

- **Expected:** The user can insert a saved prompt template (e.g. a custom command) into the composer, filling in their own text.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/SlashCommandMenu.tsx:211; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3183; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1925
- **Where to find it:** Settings > General > Custom commands > New command; then chat message box > type "/" and choose the command (labels found in the code)

## S13.22 Slash-command autocomplete.

- **Expected:** Typing "/" opens a filtered list of commands that can be chosen with keyboard or pointer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1925; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2818; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat home > message box > type "/" (labels found in the code)

## S13.23 Skill invocation.

- **Expected:** The user can explicitly invoke a Skill from the composer so the next message runs with it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5163; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3381; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat home > message box > "Add attachments and tools" (+ button) > Skills (or type "/" and choose a skill) (labels found in the code)
- **Needs:** a skill available in your account

## S13.25 Project mention.

- **Expected:** Typing a mention in the composer can reference a project, scoping the message to it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5606; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3043; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat home > message box > type "@" then a project name (list labelled "Mentions") (labels found in the code)
- **Needs:** at least one project in your account

## S13.26 File mention.

- **Expected:** Typing a mention in the composer can reference a file, whose contents are included with the message.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2960; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:778; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2535; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5891
- **Where to find it:** Chat home > message box > type "@" then a file name (list labelled "Mentions") (labels found in the code)
- **Needs:** a file already in your library (upload one first with "Add from library" or the + menu)

## S13.27 Folder mention.

- **Expected:** Typing a mention in the composer can reference a folder, whose contents are made available to the message.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2932; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3073; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5681; apps/web/features/chat/hooks/use-mention-folders.ts:48
- **Where to find it:** AGI Desktop app > chat message box > "Add attachments and tools" (+) > "Add working folder", then type "@" and look for folder rows (labels found in the code)
- **Needs:** the AGI Desktop app and a folder on the Mac

## S13.29 Browser-tab mention.

- **Expected:** The user can reference an open browser tab (choosing which one) as context for the message.
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/BrowserToolsDialog.tsx:351; apps/desktop/electron/browser/commandGate.ts:141
- **Where to find it:** AGI Desktop app > chat message box > "Add attachments and tools" (+) > "Use the browser" > dialog "Use the browser" > "Choose a tab" (labels found in the code)
- **Needs:** the AGI Desktop app, and a Chrome window paired with the extension (Settings > Capabilities)

## S13.30 Connected-app mention.

- **Expected:** The user can reference a connected app (connector/MCP server) or one of its resources inline in the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2922; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3052; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2995; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5654
- **Where to find it:** Message box > type @ > Connected apps > click an app name (labels found in the code)
- **Needs:** a connected app

## S13.31 Context chips.

- **Expected:** Context attached to the next message (skill, project, folder, files, page) shows as removable chips in the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5155; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5161; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Message box > + (Add attachments and tools) > Add photos & files (labels found in the code)
- **Needs:** a file to upload

## S13.32 Selected-source chips.

- **Expected:** Sources chosen for the next message (e.g. web search, connector resources, a page) are shown as chips before sending.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5183; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5188; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** not found in the code. Chips labelled Prompt: and Resource: with Remove selected connector context exist in apps/web/features/chat/components/Composer/ChatComposerNew.tsx (about lines 5170-5190), and a Use prompt button is in apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx (line 345). I could not confirm a path from sign-in to that panel. Web search is automatic and has no chip (ChatComposerNew.tsx line 3409). I searched for a page-source chip and found none.
- **Needs:** a connected app that offers a prompt or a resource

## S13.33 Selected-tool chips.

- **Expected:** Tools switched on for the next message (e.g. research, code, office files) are shown as chips near the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6233; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4850; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Message box > + (Add attachments and tools) > Deep Research (labels found in the code)

## S13.34 Output-format selection.

- **Expected:** Before sending, the user can choose the output format for the reply (e.g. table, document, code, slides).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:958; apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:249; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2571; apps/web/lib/hooks/useChatStream.ts:4642; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6650; apps/web/lib/chat-output-format.ts:23
- **Where to find it:** Message box > + (Add attachments and tools) > Output (labels found in the code)

## S13.35 Attachment menu.

- **Expected:** A "+" (attach) menu in the composer lists the ways to add files, media and context.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6000; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5955; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Message box > + (Add attachments and tools) (labels found in the code)

## S13.36 Dictation control.

- **Expected:** A microphone control dictates speech into the composer text (without sending) for review.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6942; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2048; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Message box > microphone button labelled Start voice input (some labels not found in the code; trust the screen)
- **Needs:** a microphone

## S13.37 Voice-conversation control.

- **Expected:** A control starts a hands-free voice conversation (speak, hear the reply) from the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6956; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2085; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Message box (left empty) > round button labelled Start voice mode (labels found in the code)
- **Needs:** a microphone

## S13.38 Queued next prompt.

- **Expected:** While a reply is still generating, the user can type and queue the next message, which sends when the reply finishes.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5009; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3948; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Message box, while a reply is still generating > type > press Enter (labels found in the code)

## S13.39 Edit or cancel queued prompt.

- **Expected:** A queued message can be edited or cancelled before it is sent.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5045; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4422; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Queued row above the message box > Edit or Cancel (labels found in the code)

## S13.40 Mid-task steering input.

- **Expected:** While an agent is working, the user can send guidance that steers the running task without stopping it.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchActivity.tsx:625; apps/web/features/chat/components/research/ResearchActivity.tsx:638; apps/web/features/chat/pages/WebChatPage.tsx:6105; packages/contracts/cloud-contracts/src/managed-cloud-agent-runs-client.ts:514
- **Where to find it:** Deep Research card in the chat > Steer (labels found in the code)
