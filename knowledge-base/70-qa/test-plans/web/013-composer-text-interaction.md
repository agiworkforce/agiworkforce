---
id: "PLAN-web-013"
type: "test-plan"
title: "Web · 13. Composer text interaction"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "13"
---
# Web · 13. Composer text interaction

34 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S13.01 Plain-text entry.

- **Expected:** The user can type a plain-text message into the composer and send it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2858; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Earlier check in the running app:** PASS: E036 [PASS; send and generating UI]: Model changed to an available free-pool route; sent project context question; user message persisted into new chat and Thinking state appeared. Project chip correctly names selected project.
- **Where to find it:** Chat page, first screen after sign-in > the composer box that reads 'Ask anything. Type / for commands' > the 'Send message' button (labels found in the code)
- **Needs:** a signed-in account that can chat (for example a Free account)

## S13.02 Multiline entry.

- **Expected:** The composer accepts multi-line text (line breaks are kept in the sent message).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3517 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** Chat page > the composer box (accessible name 'Message input') (labels found in the code)
- **Needs:** a signed-in account that can chat

## S13.03 Automatic height growth.

- **Expected:** The composer grows taller automatically as the text grows, up to a cap, then scrolls.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2441; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** no screen of its own. Automatic height is a layout rule with no control of its own. The maximum height value was not read.

## S13.04 Manual expansion.

- **Expected:** The user can manually enlarge the composer (an expand control or resize handle) beyond its automatic height.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5901; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4703; apps/web/features/chat/components/Composer/ComposerInput.tsx:54
- **Where to find it:** Chat page > the 'Expand message input' button at the top-right corner of the composer (it shows only when the text is tall enough) (labels found in the code)

## S13.05 Full-screen prompt editing.

- **Expected:** The user can open the draft in a full-screen (or external) editor and return it to the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5901; apps/web/features/chat/components/Composer/ComposerInput.tsx:66; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4669
- **Where to find it:** not found in the code. Searched apps/web/features/chat/components/Composer for 'Full screen', 'Fullscreen', 'Open in' and 'Edit in' and found no such control. The only control is the in-place expand toggle 'Expand message input' (ChatComposerNew.tsx), which does not open a full-screen or external editor.

## S13.06 Send button.

- **Expected:** A visible send button submits the composed message (and is disabled with a reason when sending is blocked).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6958; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2706 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Earlier check in the running app:** PASS: E036 [PASS; send and generating UI]: Model changed to an available free-pool route; sent project context question; user message persisted into new chat and Thinking state appeared. Project chip correctly names selected project.
- **Where to find it:** Chat page > the 'Send message' button at the right end of the composer (labels found in the code)
- **Needs:** a signed-in account that can chat

## S13.07 Stop button.

- **Expected:** While a reply is generating, a stop control ends it (keeping what was produced).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6977; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3443; apps/web/features/chat/pages/WebChatPage.tsx:7674; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Earlier check in the running app:** UI_ONLY: E036 [UI_ONLY; stop control visible]: Model changed to an available free-pool route; sent project context question; user message persisted into new chat and Thinking state appeared. Project chip correctly names selected project.
- **Where to find it:** Chat page > after sending a message, the 'Stop the current response' button replaces Send while the reply is streaming (labels found in the code)
- **Needs:** a signed-in account with a working chat model

## S13.09 Newline shortcut.

- **Expected:** A keyboard shortcut (e.g. Shift+Enter) inserts a newline without sending.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3517 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** Chat page > the 'Message input' box (labels found in the code)
- **Needs:** a signed-in account that can chat

## S13.10 Undo and redo.

- **Expected:** Standard undo/redo shortcuts (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z) revert and reapply edits in the composer.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/composer-editor/extensions/index.ts:25; apps/web/features/chat/lib/composer-editor-gate.ts:46
- **Needs:** live-web
- **Where to find it:** Chat page > the 'Message input' box (labels found in the code)

## S13.11 Clipboard paste.

- **Expected:** Pasting from the clipboard inserts text into the composer and turns pasted files/images into attachments.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerInput.tsx:141; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2372; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** Chat page > the 'Message input' box for text; the '+' button next to the composer > 'Attach clipboard' for clipboard files (labels found in the code)
- **Needs:** text and a file or image copied to the clipboard

## S13.12 Rich-text paste normalization.

- **Expected:** Pasting formatted (HTML/rich) text yields clean plain text in the composer, without styling or markup.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; packages/platform/utils/src/composerPaste.ts:131; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** Chat page > the 'Message input' box (labels found in the code)
- **Needs:** a web page or document with formatted text to copy

## S13.13 Code-paste formatting.

- **Expected:** Pasted source code is recognized and wrapped in a code block (with a way to paste it as plain text).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4983; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2383; packages/platform/utils/src/composerPaste.ts:212; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat page > the 'Message input' box > paste multi-line source code (labels found in the code)
- **Needs:** a few lines of source code copied to the clipboard

## S13.14 Long-prompt handling.

- **Expected:** Very long input is handled deliberately (turned into an attachment, collapsed, or clearly limited with feedback) instead of flooding the composer.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3665 (quoted code not found in the file now); packages/platform/utils/src/composerPaste.ts:45; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:294; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat page > the 'Message input' box > paste a very long text (labels found in the code)
- **Needs:** a text longer than 10,000 characters to copy

## S13.15 Character or token indicators where useful.

- **Expected:** Where length matters, the composer shows a character or token/context indicator before sending.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5926; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4761; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat page > the 'Message input' box > the counter under it (labels found in the code)
- **Needs:** a long text to paste, to reach about 75 percent of the message limit

## S13.16 Draft autosave.

- **Expected:** The unsent composer text is saved automatically while typing, so it survives a reload or crash.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4124; apps/web/features/chat/components/Composer/composer-draft-storage.ts:188; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4157
- **Earlier check in the running app:** FAIL: E057 [FAIL; reproduced navigation loss]: Typed unique DRAFT_5182 in ordinary new chat (draft-before.txt), navigated Projects, then Chat. Composer returned empty and two draft-conflict toasts claimed text is still here. No other editing tab active; stale error tab existed. Reproduces data-loss behavior without source inspection.
- **Where to find it:** no screen of its own. Drafts are saved in browser storage (apps/web/features/chat/components/Composer/composer-draft-storage.ts). This item covers reload only; the plan's earlier run recorded text lost after moving to another page and back, which a reload test does not cover.

## S13.17 Draft recovery.

- **Expected:** After a reload, crash or failed send, the unsent text is put back in the composer (with a notice).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4157; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:689; apps/web/features/chat/hooks/use-conversation-draft-sync.ts:246
- **Earlier check in the running app:** FAIL: E057 [FAIL; reproduced navigation loss]: Typed unique DRAFT_5182 in ordinary new chat (draft-before.txt), navigated Projects, then Chat. Composer returned empty and two draft-conflict toasts claimed text is still here. No other editing tab active; stale error tab existed. Reproduces data-loss behavior without source inspection.
- **Where to find it:** no screen of its own. When the device is offline the app shows a different notice, 'You are offline. Your draft is saved here and can be sent after you reconnect.' (ChatComposerNew.tsx). The restore notice is for a failed send, so the test may need a server-side failure instead.
- **Needs:** a way to make a send fail, such as turning Wi-Fi off

## S13.18 Draft isolation by conversation.

- **Expected:** Each conversation keeps its own unsent draft; switching chats never carries text into another chat.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerInput.tsx:47; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3158 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5863
- **Where to find it:** no screen of its own. The name of the chat list (sidebar) was not verified in the code read.
- **Needs:** two chats in the account

## S13.20 Prompt suggestions.

- **Expected:** The product offers prompt suggestions (e.g. follow-up questions) that the user can pick to fill or send the next message.
- **Code:** partial. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:1093
- **Known to be unfinished:** switch-on (deploy step 'follow-ups on'): change FOLLOW_UP_SUGGESTIONS_ENABLED_DEFAULT to true at apps/web/features/chat/components/messages/ChatMessageList.tsx:1223 (a turn that searched the web shows follow-ups without it); generator and settings toggle are built
- **Where to find it:** Settings > General > 'Suggest follow-ups after web searches' (labels found in the code)
- **Needs:** a signed-in account

## S13.21 Prompt-template insertion.

- **Expected:** The user can insert a saved prompt template (e.g. a custom command) into the composer, filling in their own text.
- **Code:** done. Evidence present: apps/web/features/settings/components/CustomCommandsSettings.tsx:95; apps/web/features/chat/components/Composer/SlashCommandMenu.tsx:211; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3183; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1925; apps/web/features/settings/sections/GeneralSection.tsx:337; apps/web/features/settings/components/WebSettingsModal.tsx:262
- **Where to find it:** Settings > General > 'Custom commands' to save a command; then the composer > type '/' and choose it under 'Commands' (labels found in the code)

## S13.22 Slash-command autocomplete.

- **Expected:** Typing "/" opens a filtered list of commands that can be chosen with keyboard or pointer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1925; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2818; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat page > the 'Message input' box, type '/' (labels found in the code)

## S13.23 Skill invocation.

- **Expected:** The user can explicitly invoke a Skill from the composer so the next message runs with it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5163; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3381; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3925; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat page > the 'Message input' box, type '/' and choose a skill under 'Skills' (labels found in the code)
- **Needs:** at least one skill in the account

## S13.25 Project mention.

- **Expected:** Typing a mention in the composer can reference a project, scoping the message to it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5606; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3043; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat page > the 'Message input' box, type '@' (labels found in the code)
- **Needs:** at least one project in the account

## S13.26 File mention.

- **Expected:** Typing a mention in the composer can reference a file, whose contents are included with the message.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2960; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:778; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2535; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5891
- **Where to find it:** Chat page > the 'Message input' box, type '@' and part of a file name (labels found in the code)
- **Needs:** a file already in your file library

## S13.30 Connected-app mention.

- **Expected:** The user can reference a connected app (connector/MCP server) or one of its resources inline in the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2922; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3052; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2995; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5654
- **Where to find it:** Chat page > the 'Message input' box, type '@' > the 'Connected apps' group (labels found in the code)
- **Needs:** a connected app with resources set up in the account

## S13.31 Context chips.

- **Expected:** Context attached to the next message (skill, project, folder, files, page) shows as removable chips in the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5155; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5161; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Earlier check in the running app:** PASS: E051 [PASS; synthetic attachment intake]: Selecting Free Auto by keyboard worked, then direct Add photos & files accepted synthetic text file, displaying name, 198 B and Managed destination. Earlier compatibility alert cleared. Pointer model selection had inconsistent result; not a confirmed persistence bug.
- **Where to find it:** Chat page > the chips above the 'Message input' box (labels found in the code)
- **Needs:** a skill and a connected app with resources

## S13.32 Selected-source chips.

- **Expected:** Sources chosen for the next message (e.g. web search, connector resources, a page) are shown as chips before sending.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5183; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5188; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Composer > + (Add attachments and tools) > Connectors > choose a connector resource; the chip "Resource: <name>" then shows above the text box (labels found in the code)
- **Needs:** A connected connector account that exposes a resource (connector availability is gated by hasReleasedConnectors()).

## S13.33 Selected-tool chips.

- **Expected:** Tools switched on for the next message (e.g. research, code, office files) are shown as chips near the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6233; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4850; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Composer > + (Add attachments and tools) > Deep Research / Run code / Output; the active tools show in the + menu and as a count badge on the + button (labels found in the code)
- **Needs:** A signed-in account where these tools are offered. Run code and Output depend on account and plan.

## S13.34 Output-format selection.

- **Expected:** Before sending, the user can choose the output format for the reply (e.g. table, document, code, slides).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:958; apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:249; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2571; apps/web/lib/hooks/useChatStream.ts:4642; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6650; apps/web/lib/chat-output-format.ts:23
- **Where to find it:** Composer > + (Add attachments and tools) > Output > Document, Presentation or Spreadsheet (labels found in the code)
- **Needs:** A model that can create office files (office files are on every cloud plan, Free included, D-2026-12-07-04). On a model that cannot, the Output row is disabled and shows a title explaining why.

## S13.35 Attachment menu.

- **Expected:** A "+" (attach) menu in the composer lists the ways to add files, media and context.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6000; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5955; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Earlier check in the running app:** PASS: E051 [PASS; synthetic attachment intake]: Selecting Free Auto by keyboard worked, then direct Add photos & files accepted synthetic text file, displaying name, 198 B and Managed destination. Earlier compatibility alert cleared. Pointer model selection had inconsistent result; not a confirmed persistence bug.
- **Where to find it:** Composer > + (button labelled "Add attachments and tools") > "Add photos & files" and the other rows in the menu (labels found in the code)
- **Needs:** A file to upload. Some rows depend on the surface: "Attach from local folder" only appears in the desktop app, and "Create image" and "Create video" depend on the account.

## S13.36 Dictation control.

- **Expected:** A microphone control dictates speech into the composer text (without sending) for review.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6942; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2048; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Composer > microphone button "Start voice input" (next to the + button); click it, speak, then click "Stop recording and edit the transcript" (labels found in the code)
- **Needs:** A microphone and a browser that supports voice input (the page says Chrome or Edge). Dictation is off in chats that use a local or BYOK provider.

## S13.37 Voice-conversation control.

- **Expected:** A control starts a hands-free voice conversation (speak, hear the reply) from the composer.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6956; apps/web/features/chat/pages/WebChatPage.tsx:7665; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2085; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Composer > "Start voice mode" button at the right end of the composer (shown when the text box is empty) (labels found in the code)
- **Needs:** A microphone, and an account that has the voice capability (canUseVoice). Voice is not offered in a chat that holds Google account data.

## S13.38 Queued next prompt.

- **Expected:** While a reply is still generating, the user can type and queue the next message, which sends when the reply finishes.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5009; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3948; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3349 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Composer > type a message while a reply is still generating > press "Send message"; the message appears in the "Queued messages" list above the text box (labels found in the code)
- **Needs:** A paid or Free account that can get a streamed reply long enough to type during it.

## S13.39 Edit or cancel queued prompt.

- **Expected:** A queued message can be edited or cancelled before it is sent.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5045; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4422; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Composer > "Queued messages" list above the text box > "Edit" or "Cancel" on the queued row (labels found in the code)
- **Needs:** A paid or Free account and a reply still streaming long enough to queue a message.

## S13.40 Mid-task steering input.

- **Expected:** While an agent is working, the user can send guidance that steers the running task without stopping it.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchActivity.tsx:625; apps/web/features/chat/components/research/ResearchActivity.tsx:638; apps/web/features/chat/pages/WebChatPage.tsx:6105; packages/contracts/cloud-contracts/src/managed-cloud-agent-runs-client.ts:514
- **Where to find it:** Deep Research run in the chat > "Steer" button in the research activity header (while the run is planning or searching) > type guidance and submit (labels found in the code)
- **Needs:** A Deep Research run that is still streaming; a Free or paid account where Deep Research is offered.
