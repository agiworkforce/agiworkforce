---
id: "PLAN-vscode-034"
type: "test-plan"
title: "VS Code · 34. Search experiences"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "34"
---
# VS Code · 34. Search experiences

7 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S34.02 Search conversation history.

- **Expected:** The user can search past conversations by title and message text and open a matching chat; only conversations the user can see in history are returned.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6480; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2649; apps/extension-vscode/src/features/trees/sessionPickers.ts:89; apps/extension-vscode/src/features/trees/conversationTreeProvider.ts:323
- **Where to find it:** Command Palette > "AGI Code: Show Sessions History", then type in the box titled "Sessions history" (labels found in the code)
- **Needs:** a past conversation with a known word in its title or messages

## S34.03 Search Projects.

- **Expected:** The user can search their Projects by name or description and open a match.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Command Palette > "AGI Code: Show Projects", then type in the box that says "Open a project…" (labels found in the code)
- **Needs:** an account with at least one project

## S34.05 Search artifacts.

- **Expected:** The user can search their artifacts by title/content and open a match.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Command Palette > "AGI Code: Show Artifacts", then type in the box that says "Open an artifact…" (labels found in the code)
- **Needs:** an account with at least one artifact

## S34.06 Search connected company sources.

- **Expected:** The assistant can search the user's connected work sources (Drive, Slack, Notion...) during a chat once they are connected.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:787
- **Where to find it:** not found in the code. The search happens on the server when a chat request is made (apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts). The extension has a start-screen group named "Connected apps" with an "Ask with it" action (apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts), but I found no control in the extension to connect Drive, Slack or Notion. I searched for "connector", "knowledge" and "collection" in apps/extension-vscode/src.
- **Needs:** a work source connected to the account, such as Drive, Slack or Notion

## S34.07 Public web search.

- **Expected:** A chat can search the public web and answer from the results.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:343; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4755
- **Where to find it:** Sidebar chat > "+" button (title "Attach or use tools") > "Browse the web" (labels found in the code)
- **Needs:** a search key if the account is in Local or BYOK mode ("Set up web search" in the same menu)

## S34.19 User-selected source collections.

- **Expected:** The user can put chosen sources into a named collection (e.g. a project's knowledge) and have chats search only/also that collection.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5403; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5358; apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:602; apps/extension-vscode/src/features/instructions/customInstructions.ts:104
- **Where to find it:** not found in the code. I found no control in apps/extension-vscode to put chosen sources into a named collection or to limit a chat's search to one. The only related screen is the read-only "Knowledge files" list in a project (apps/extension-vscode/src/features/projects/projectActions.ts), whose description reads "Knowledge files are added and removed there", meaning on the web. I searched for "collection", "knowledge" and "source" in apps/extension-vscode/src.
- **Needs:** a project with knowledge files, if testing project knowledge

## S34.27 Open original source.

- **Expected:** From a citation or source card the user can open the original page/document.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4755; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4769; apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:449
- **Where to find it:** Sidebar chat > an answer's "{count} sources" disclosure > click a source link (labels found in the code)
- **Needs:** a web-sourced answer with at least one source ("Browse the web" turned on)
