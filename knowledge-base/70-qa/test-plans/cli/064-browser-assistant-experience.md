---
id: "PLAN-cli-064"
type: "test-plan"
title: "CLI · 64. Browser-assistant experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "64"
---
# CLI · 64. Browser-assistant experience

9 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S64.01 Current-page context.

- **Expected:** The assistant reads the page open in the user's browser and answers with it as context.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:1048; apps/cli/src/features/exec/tools/mod.rs:2252; apps/cli/src/platform/runtime/tool_catalog.rs:201
- **Where to find it:** Terminal: run agi, then type /chrome. Or in Chrome, right-click the page background > Ask AGI about this page (side panel). (some labels not found in the code; trust the screen)
- **Needs:** AGI Desktop paired with Chrome through the extension, and a signed-in account

## S64.02 Selected-text context.

- **Expected:** Text the user highlights on a web page reaches the assistant as context for a question.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:8675; apps/extension/src/side_panel.ts:16719
- **Where to find it:** Chrome: select text on a web page > right-click the selection > Send selected text to a local app… > Copy CLI command. Then paste the copied command in a terminal. (labels found in the code)
- **Needs:** a web page with text to select, the AGI Chrome extension, the AGI CLI installed

## S64.06 Question about page.

- **Expected:** The user asks a free-form question and the answer uses the current page's content.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:1048; apps/cli/src/features/exec/tools/mod.rs:2252; apps/cli/src/platform/runtime/tool_catalog.rs:201
- **Where to find it:** Chrome: right-click the background of a web page > Ask AGI about this page, then type a question in the side panel. (labels found in the code)
- **Needs:** a Chrome with the AGI extension, a signed-in account

## S64.10 Open URL.

- **Expected:** The assistant opens a web address in the browser for the user.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:1048; apps/cli/src/features/exec/tools/mod.rs:2252; apps/cli/src/platform/runtime/tool_catalog.rs:201
- **Where to find it:** Terminal: run agi, then ask the assistant at the prompt to open a web address, for example: Open https://example.com in my browser. (labels found in the code)
- **Needs:** AGI Desktop paired with Chrome, a signed-in Chrome

## S64.14 Website search.

- **Expected:** The assistant runs a search on a website and reads the results back.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:53; apps/extension/src/features/content/pageElements.ts:144
- **Where to find it:** Terminal: run agi, then ask the assistant at the prompt to search a site, for example: Search the site for pricing and tell me the results. (labels found in the code)
- **Needs:** AGI Desktop paired with Chrome, a site with a search box

## S64.15 Form filling.

- **Expected:** The assistant fills in a web form on the user's behalf.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:56; apps/extension/src/features/content/pageElements.ts:225
- **Where to find it:** Terminal: run agi, then ask the assistant at the prompt to fill a form on the open page, for example: Fill in the form on this page with my name and email. (labels found in the code)
- **Needs:** AGI Desktop paired with Chrome, a web form open in a signed-in Chrome

## S64.16 Multi-step website task.

- **Expected:** The user gives a goal and the assistant carries it out over several steps on websites.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:58; apps/extension/src/features/native-bridge/desktopCommands.ts:202
- **Where to find it:** Terminal: run agi, then type a multi-step goal at the prompt, for example: Open https://example.com, find the contact page and read me the email address. (labels found in the code)
- **Needs:** AGI Desktop paired with Chrome, a signed-in Chrome

## S64.18 Visible action timeline.

- **Expected:** Each browser action the assistant takes is listed for the user as it happens.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:201; apps/cli/src/features/exec/tools/mod.rs:2252
- **Where to find it:** Terminal: run agi, then give a browser task at the prompt; each browser action appears as a terminal line. (labels found in the code)
- **Needs:** AGI Desktop paired with Chrome, a signed-in Chrome

## S64.32 Browser-task result summary.

- **Expected:** When a browser task ends the assistant reports what it did and what still needs the user.
- **Code:** done. Evidence present: apps/cli/src/features/exec/tools/mod.rs:2252; apps/cli/src/platform/runtime/tool_catalog.rs:201
- **Where to find it:** Terminal: run agi, give a browser task at the prompt, and read the final reply after the task ends. (path not confirmed in the code; trust the screen)
- **Needs:** AGI Desktop paired with Chrome, a signed-in Chrome
