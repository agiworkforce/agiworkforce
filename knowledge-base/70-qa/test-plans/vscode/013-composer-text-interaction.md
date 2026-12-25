---
id: "PLAN-vscode-013"
type: "test-plan"
title: "VS Code · 13. Composer text interaction"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "13"
---
# VS Code · 13. Composer text interaction

23 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S13.01 Plain-text entry.

- **Expected:** The user can type a plain-text message into the composer and send it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3344; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4008 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar (activity bar) > composer box with placeholder "Describe a task…" > Send (Enter) button (labels found in the code)

## S13.02 Multiline entry.

- **Expected:** The composer accepts multi-line text (line breaks are kept in the sent message).
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3344; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4008 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer box "Describe a task…" (labels found in the code)

## S13.03 Automatic height growth.

- **Expected:** The composer grows taller automatically as the text grows, up to a cap, then scrolls.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3344; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5140; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** no screen of its own. The growth is a layout rule in autoResize (height capped at 140px); the cap is in code, not a visible setting.

## S13.06 Send button.

- **Expected:** A visible send button submits the composed message (and is disabled with a reason when sending is blocked).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3366; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5858; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer > send button at the bottom right (tooltip "Send (Enter)") (labels found in the code)

## S13.07 Stop button.

- **Expected:** While a reply is generating, a stop control ends it (keeping what was produced).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3365; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1537; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer, while a reply is generating > Stop response button (labels found in the code)
- **Needs:** a reply that takes a few seconds to generate

## S13.09 Newline shortcut.

- **Expected:** A keyboard shortcut (e.g. Shift+Enter) inserts a newline without sending.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3522 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4008 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer box "Describe a task…" > Shift+Enter (default). Setting: Settings > Session behavior > Send key (labels found in the code)

## S13.10 Undo and redo.

- **Expected:** Standard undo/redo shortcuts (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z) revert and reapply edits in the composer.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** AGI Code sidebar > composer box "Describe a task…" > Cmd+Z and Shift+Cmd+Z (labels found in the code)
- **Needs:** a Mac with the keyboard (device)

## S13.11 Clipboard paste.

- **Expected:** Pasting from the clipboard inserts text into the composer and turns pasted files/images into attachments.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3344; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7730; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer box "Describe a task…" > paste (Cmd+V) (labels found in the code)
- **Needs:** a file or an image on the clipboard

## S13.12 Rich-text paste normalization.

- **Expected:** Pasting formatted (HTML/rich) text yields clean plain text in the composer, without styling or markup.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3344; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7730; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer box "Describe a task…" > paste (Cmd+V) formatted text (labels found in the code)
- **Needs:** a web page or document with formatted text

## S13.15 Character or token indicators where useful.

- **Expected:** Where length matters, the composer shows a character or token/context indicator before sending.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3359; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4478; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer bottom row, small counter beside the Auto model button, shown after a turn finishes (labels found in the code)
- **Needs:** a finished reply

## S13.20 Prompt suggestions.

- **Expected:** The product offers prompt suggestions (e.g. follow-up questions) that the user can pick to fill or send the next message.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:685
- **Where to find it:** AGI Code sidebar > empty chat (start screen) > Skills rows. Also VS Code Chat view > @agi answer > follow-up buttons (labels found in the code)
- **Needs:** a skill available to the account for the sidebar rows; the VS Code Chat view for the follow-up buttons

## S13.21 Prompt-template insertion.

- **Expected:** The user can insert a saved prompt template (e.g. a custom command) into the composer, filling in their own text.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2054 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2077 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:4919; apps/extension-vscode/src/integrations/localRuntimeClient.ts:995
- **Where to find it:** AGI Code sidebar > composer > Commands button (/) > pick a prompt command (labels found in the code)
- **Needs:** a saved prompt command in your account or CLI (not confirmed which exist)

## S13.22 Slash-command autocomplete.

- **Expected:** Typing "/" opens a filtered list of commands that can be chosen with keyboard or pointer.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6738; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6801; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer box "Describe a task…" > type / (labels found in the code)

## S13.23 Skill invocation.

- **Expected:** The user can explicitly invoke a Skill from the composer so the next message runs with it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1685 (quoted code not found in the file now)
- **Where to find it:** AGI Code sidebar > empty chat (start screen) > Skills > click a skill (labels found in the code)
- **Needs:** a skill listed under Skills on the start screen

## S13.24 Agent or assistant mention.

- **Expected:** The user can address a message to a specific agent or assistant by mentioning or selecting it in the composer.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:891; apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:651; apps/extension-vscode/src/core/chatSetup.ts:48
- **Where to find it:** VS Code Chat view (the native chat, not the AGI Code sidebar) > type @ > AGI Code (labels found in the code)
- **Needs:** a VS Code build with the Chat view

## S13.26 File mention.

- **Expected:** Typing a mention in the composer can reference a file, whose contents are included with the message.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8545; apps/extension-vscode/src/data/mentionSearch.ts:138; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer box "Describe a task…" > type @ then part of a file name (labels found in the code)
- **Needs:** a workspace folder open in VS Code

## S13.31 Context chips.

- **Expected:** Context attached to the next message (skill, project, folder, files, page) shows as removable chips in the composer.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3330; apps/extension-vscode/src/data/composerContext.ts:394; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > + (Attach or use tools) > Add context > Selection, Open editors, Problems, Git changes, Terminal output or Web page (labels found in the code)
- **Needs:** an open editor or a selection in VS Code for some items

## S13.32 Selected-source chips.

- **Expected:** Sources chosen for the next message (e.g. web search, connector resources, a page) are shown as chips before sending.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3320; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5010; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > + (Attach or use tools) > Tools > Browse the web (labels found in the code)
- **Needs:** a signed-in account; Browse the web is greyed out when web search is denied

## S13.33 Selected-tool chips.

- **Expected:** Tools switched on for the next message (e.g. research, code, office files) are shown as chips near the composer.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3320; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5112; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > + (Attach or use tools) > Tools > Plan mode or Browse the web (labels found in the code)

## S13.35 Attachment menu.

- **Expected:** A "+" (attach) menu in the composer lists the ways to add files, media and context.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3198; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6874; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > + button (tooltip "Attach or use tools") at the bottom left of the composer (labels found in the code)

## S13.38 Queued next prompt.

- **Expected:** While a reply is still generating, the user can type and queue the next message, which sends when the reply finishes.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5112; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:4702; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > composer, while a reply is generating > type in the box > send button labelled Queue (labels found in the code)
- **Needs:** a reply that takes a few seconds to generate

## S13.39 Edit or cancel queued prompt.

- **Expected:** A queued message can be edited or cancelled before it is sent.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5554; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1802
- **Where to find it:** AGI Code sidebar > chat > the queued message shows Edit and Cancel buttons under it (labels found in the code)
- **Needs:** a reply that is still streaming

## S13.40 Mid-task steering input.

- **Expected:** While an agent is working, the user can send guidance that steers the running task without stopping it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3522 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:4853; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code sidebar > gear (Code: Open Settings) > Session behavior > Active-turn send > Steer current turn (labels found in the code)
- **Needs:** a reply that is still running
