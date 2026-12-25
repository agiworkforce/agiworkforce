---
id: "PLAN-vscode-064"
type: "test-plan"
title: "VS Code · 64. Browser-assistant experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "64"
---
# VS Code · 64. Browser-assistant experience

10 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S64.01 Current-page context.

- **Expected:** The assistant reads the page open in the user's browser and answers with it as context.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8805; apps/extension-vscode/src/integrations/localRuntimeClient.ts:948 (quoted code not found in the file now); apps/cli/src/agent/chat.rs:1152; apps/cli/src/agent/mod.rs:1110; apps/cli/src/features/exec/tools/mod.rs:565 (quoted code not found in the file now)
- **Where to find it:** Chat composer > plus menu > Web page (the link box says "Attach a web page") (labels found in the code)

## S64.02 Selected-text context.

- **Expected:** Text the user highlights on a web page reaches the assistant as context for a question.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/context-handoff/index.ts:322; apps/extension/src/side_panel.ts:16711
- **Where to find it:** Chrome extension side panel > select text on a web page > send it to "VS Code" (the VS Code chat composer then gets the text) (labels found in the code)
- **Needs:** a Chrome browser with the AGI extension, and VS Code open with the AGI extension

## S64.06 Question about page.

- **Expected:** The user asks a free-form question and the answer uses the current page's content.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8805; apps/extension-vscode/src/integrations/localRuntimeClient.ts:948 (quoted code not found in the file now); apps/cli/src/agent/chat.rs:1152; apps/cli/src/agent/mod.rs:1110; apps/cli/src/features/exec/tools/mod.rs:565 (quoted code not found in the file now)
- **Where to find it:** Chat composer > plus menu > Web page, then type a free-form question (labels found in the code)

## S64.10 Open URL.

- **Expected:** The assistant opens a web address in the browser for the user.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8805; apps/extension-vscode/src/integrations/localRuntimeClient.ts:948 (quoted code not found in the file now); apps/cli/src/agent/chat.rs:1152; apps/cli/src/agent/mod.rs:1110; apps/cli/src/features/exec/tools/mod.rs:565 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No control in the VS Code chat lets the assistant open a web address. Searched apps/extension-vscode/src for openExternal (only used for app links such as upgrade, help and artifact pages) and found browser_navigate only in apps/cli/src/platform/runtime/tool_catalog.rs, which is not part of the VS Code panel.

## S64.14 Website search.

- **Expected:** The assistant runs a search on a website and reads the results back.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:53; apps/extension/src/features/content/pageElements.ts:144
- **Where to find it:** not found in the code. No website search control was found in the VS Code app. The nearest control is the plus menu item "Browse the web" (apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts), which is a general web search through the CLI and not a search on a site. Website search tools (browser_find in apps/cli/src/platform/runtime/tool_catalog.rs) are not in the VS Code panel.

## S64.15 Form filling.

- **Expected:** The assistant fills in a web form on the user's behalf.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:56; apps/extension/src/features/content/pageElements.ts:225
- **Where to find it:** not found in the code. No form-filling control found in apps/extension-vscode/src. browser_fill_form exists only in the CLI tool list (apps/cli/src/platform/runtime/tool_catalog.rs) and the Chrome extension, not the VS Code panel.

## S64.16 Multi-step website task.

- **Expected:** The user gives a goal and the assistant carries it out over several steps on websites.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:58; apps/extension/src/features/native-bridge/desktopCommands.ts:202
- **Where to find it:** not found in the code. No multi-step website task control found in apps/extension-vscode/src. The browser tool list (browser_navigate, browser_click, browser_type and others) is in apps/cli/src/platform/runtime/tool_catalog.rs, not the VS Code panel. Searched apps/extension-vscode/src for browser and web terms.

## S64.18 Visible action timeline.

- **Expected:** Each browser action the assistant takes is listed for the user as it happens.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8805; apps/extension-vscode/src/integrations/localRuntimeClient.ts:948 (quoted code not found in the file now); apps/cli/src/agent/chat.rs:1152; apps/cli/src/agent/mod.rs:1110; apps/cli/src/features/exec/tools/mod.rs:565 (quoted code not found in the file now)
- **Where to find it:** Chat panel > send a message that makes the assistant use a tool > tool rows in the reply (path not confirmed in the code; trust the screen)
- **Needs:** a working local runtime, and a request that uses a browser tool, which depends on the runtime and route

## S64.25 Pause/stop.

- **Expected:** The user can pause or stop the assistant's browser task at any moment.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1049
- **Where to find it:** Chat panel > send a message > Stop response button shown at the composer while the reply is running (labels found in the code)

## S64.32 Browser-task result summary.

- **Expected:** When a browser task ends the assistant reports what it did and what still needs the user.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8805; apps/extension-vscode/src/integrations/localRuntimeClient.ts:948 (quoted code not found in the file now); apps/cli/src/agent/chat.rs:1152; apps/cli/src/agent/mod.rs:1110; apps/cli/src/features/exec/tools/mod.rs:565 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No browser-task summary screen found in apps/extension-vscode/src. The turn ends with the normal reply in the chat. The closest summary code is the session receipt (apps/extension-vscode/src/features/sidebar-webview/sessionReceipt.ts), which lists file changes and approvals, not browser actions.
