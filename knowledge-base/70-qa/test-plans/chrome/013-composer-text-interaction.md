---
id: "PLAN-chrome-013"
type: "test-plan"
title: "Chrome · 13. Composer text interaction"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "13"
---
# Chrome · 13. Composer text interaction

21 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S13.01 Plain-text entry.

- **Expected:** The user can type a plain-text message into the composer and send it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14171; apps/extension/src/side_panel.ts:9750 (quoted code not found in the file now); apps/extension/manifest.json:84
- **Where to find it:** Side panel (after sign-in) > message box "How can I help you today?" > type text > press Enter or click the "Send message" button (labels found in the code)
- **Needs:** a signed-in account

## S13.02 Multiline entry.

- **Expected:** The composer accepts multi-line text (line breaks are kept in the sent message).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14171; apps/extension/src/side_panel.ts:9750 (quoted code not found in the file now); apps/extension/manifest.json:84
- **Where to find it:** Side panel > message box "How can I help you today?" > Shift+Enter for a new line (labels found in the code)
- **Needs:** a signed-in account

## S13.03 Automatic height growth.

- **Expected:** The composer grows taller automatically as the text grows, up to a cap, then scrolls.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14171; apps/extension/src/side_panel.ts:5406 (quoted code not found in the file now); apps/extension/manifest.json:84
- **Where to find it:** Side panel > message box "How can I help you today?" > keep typing (labels found in the code)
- **Needs:** a signed-in account

## S13.06 Send button.

- **Expected:** A visible send button submits the composed message (and is disabled with a reason when sending is blocked).
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14592; apps/extension/src/side_panel.ts:14598; apps/extension/manifest.json:84
- **Where to find it:** Side panel > message box > "Send message" button (arrow icon at the right of the box) (labels found in the code)
- **Needs:** a signed-in account

## S13.07 Stop button.

- **Expected:** While a reply is generating, a stop control ends it (keeping what was produced).
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:9915; apps/extension/src/side_panel.ts:12096; apps/extension/manifest.json:84
- **Where to find it:** Side panel > message box > send button becomes "Stop response" while a reply is generating (labels found in the code)
- **Needs:** a signed-in account

## S13.09 Newline shortcut.

- **Expected:** A keyboard shortcut (e.g. Shift+Enter) inserts a newline without sending.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14593; apps/extension/src/side_panel.ts:9750 (quoted code not found in the file now); apps/extension/manifest.json:84
- **Where to find it:** Side panel > message box > Shift+Enter (labels found in the code)
- **Needs:** a signed-in account

## S13.10 Undo and redo.

- **Expected:** Standard undo/redo shortcuts (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z) revert and reapply edits in the composer.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/composerText.ts:1; apps/extension/src/features/side-panel/voice.ts:223; apps/extension/src/side_panel.ts:14228
- **Needs:** live-web
- **Where to find it:** Side panel > message box "How can I help you today?" > Cmd+Z and Shift+Cmd+Z (labels found in the code)

## S13.11 Clipboard paste.

- **Expected:** Pasting from the clipboard inserts text into the composer and turns pasted files/images into attachments.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14171; apps/extension/src/side_panel.ts:14584; apps/extension/manifest.json:84
- **Where to find it:** Side panel > message box "How can I help you today?" > Cmd+V (labels found in the code)
- **Needs:** a copied image or file for the second half

## S13.12 Rich-text paste normalization.

- **Expected:** Pasting formatted (HTML/rich) text yields clean plain text in the composer, without styling or markup.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14171; apps/extension/src/side_panel.ts:14584; apps/extension/manifest.json:84
- **Where to find it:** Side panel > message box "How can I help you today?" > Cmd+V (labels found in the code)
- **Needs:** a web page with formatted text to copy

## S13.16 Draft autosave.

- **Expected:** The unsent composer text is saved automatically while typing, so it survives a reload or crash.
- **Code:** partial. Evidence present: apps/extension/src/side_panel.ts:14570
- **Known to be unfinished:** Chrome keeps text in the current browser session. Recovery after Chrome restarts and across devices is open.
- **Where to find it:** no screen of its own. Marked unfinished in the plan: text is kept for the current browser session only, so restart and other devices are not covered.

## S13.17 Draft recovery.

- **Expected:** After a reload, crash or failed send, the unsent text is put back in the composer (with a notice).
- **Code:** partial. Evidence present: apps/extension/src/side_panel.ts:10148; apps/extension/src/side_panel.ts:9556
- **Known to be unfinished:** Same-session panel reopen, reload, and delayed-read handling verified with a Chromium extension fixture. Authenticated side-panel acceptance and recovery after Chrome restarts remain open.
- **Where to find it:** no screen of its own. Plan says Chrome restart and authenticated side-panel acceptance are still open.

## S13.18 Draft isolation by conversation.

- **Expected:** Each conversation keeps its own unsent draft; switching chats never carries text into another chat.
- **Code:** partial. Evidence present: apps/extension/src/side_panel.ts:10126
- **Known to be unfinished:** Text is keyed by chat, account, and login session. Chromium verified isolation, including keyboard undo and Temporary Chat, in an extension fixture. Authenticated history navigation in the side panel remains unverified.
- **Where to find it:** no screen of its own. Plan says authenticated history navigation in the side panel is still unverified.
- **Needs:** a signed-in account with two chats

## S13.21 Prompt-template insertion.

- **Expected:** The user can insert a saved prompt template (e.g. a custom command) into the composer, filling in their own text.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/pageCommands.ts:116; apps/extension/src/features/side-panel/pageCommands.ts:144; apps/extension/src/side_panel.ts:8799; apps/extension/src/side_panel.ts:11142 (quoted code not found in the file now); apps/extension/src/features/background/shortcuts.ts:145
- **Where to find it:** More > Shortcuts > Create shortcut (saved prompt), then side panel message box "How can I help you today?" > type "/" and choose the shortcut (labels found in the code)
- **Needs:** a signed-in account

## S13.22 Slash-command autocomplete.

- **Expected:** Typing "/" opens a filtered list of commands that can be chosen with keyboard or pointer.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14233; apps/extension/src/side_panel.ts:14243; apps/extension/manifest.json:84
- **Where to find it:** Side panel > message box "How can I help you today?" > type "/" (labels found in the code)

## S13.25 Project mention.

- **Expected:** Typing a mention in the composer can reference a project, scoping the message to it.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14351; apps/extension/src/side_panel.ts:14496; apps/extension/src/side_panel.ts:14511
- **Where to find it:** Side panel > message box "How can I help you today?" > type "@" > "Tabs and projects" menu > "Projects" > "Start the chat in this project" (labels found in the code)
- **Needs:** a signed-in account with at least one project

## S13.29 Browser-tab mention.

- **Expected:** The user can reference an open browser tab (choosing which one) as context for the message.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14351; apps/extension/src/side_panel.ts:11993 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5791 (quoted code not found in the file now); apps/extension/src/side_panel.ts:11813 (quoted code not found in the file now)
- **Where to find it:** Side panel > message box "How can I help you today?" > type "@" > "Tabs and projects" menu > "Tabs" group (labels found in the code)
- **Needs:** two or more open browser tabs

## S13.31 Context chips.

- **Expected:** Context attached to the next message (skill, project, folder, files, page) shows as removable chips in the composer.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:11579; apps/extension/src/side_panel.ts:11596; apps/extension/manifest.json:84
- **Where to find it:** Side panel > "Add attachment" (+) button > "Add the browser page" (labels found in the code)
- **Needs:** a web page open in the browser

## S13.32 Selected-source chips.

- **Expected:** Sources chosen for the next message (e.g. web search, connector resources, a page) are shown as chips before sending.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6563 (quoted code not found in the file now)
- **Where to find it:** not found in the code. The cited side_panel.ts:6563 no longer holds this. Searched apps/extension for connector or source chips ("resources", "connectorResource", "spConnector" chip keys, "attachment-chip" kinds); only the "Connectors" item in the + menu and the answer-sources list ("Sources used for this answer") were found, not a pre-send source chip.

## S13.35 Attachment menu.

- **Expected:** A "+" (attach) menu in the composer lists the ways to add files, media and context.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14614; apps/extension/src/side_panel.ts:9918 (quoted code not found in the file now); apps/extension/manifest.json:84
- **Where to find it:** Side panel > message box > "+" button ("Add attachment") > menu "Attachment options" (labels found in the code)
- **Needs:** a signed-in account

## S13.36 Dictation control.

- **Expected:** A microphone control dictates speech into the composer text (without sending) for review.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14101; apps/extension/src/features/side-panel/voice.ts:136; apps/extension/manifest.json:84; apps/extension/src/side_panel.ts (text found, layout changed)
- **Where to find it:** Side panel > message box > microphone button "Voice input" > "Before you dictate" > Continue (labels found in the code)
- **Needs:** a microphone and Chrome microphone permission

## S13.40 Mid-task steering input.

- **Expected:** While an agent is working, the user can send guidance that steers the running task without stopping it.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:8701; apps/extension/src/side_panel.ts:8718; apps/extension/src/side_panel.ts:8734
- **Where to find it:** Side panel > message box while a reply is generating (placeholder "Reply to send it after this answer") > Enter (labels found in the code)
- **Needs:** a signed-in account and a reply that is still generating
