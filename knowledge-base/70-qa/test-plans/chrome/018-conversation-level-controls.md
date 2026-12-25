---
id: "PLAN-chrome-018"
type: "test-plan"
title: "Chrome · 18. Conversation-level controls"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "18"
---
# Chrome · 18. Conversation-level controls

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S18.01 Automatic title.

- **Expected:** A new conversation gets a meaningful title automatically without the user naming it.
- **Code:** done. Evidence moved: apps/extension/src/features/background/conversation-history.ts:867; apps/extension/src/side_panel.ts:6690 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Code derives the title from the first user message (truncated to 60 characters). It does not generate a summary title, so Expected may not match what a tester sees; the Code line's evidence lines were moved and found in conversation-history.ts, not side_panel.ts.

## S18.05 Delete.

- **Expected:** A conversation can be deleted, with confirmation, and it disappears everywhere.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6756 (quoted code not found in the file now); apps/extension/src/side_panel.ts:12661
- **Where to find it:** Recent chats > More actions for the chat > Delete chat > Delete chat (confirm) (labels found in the code)
- **Needs:** none for a chat saved only on this device; a signed-in account with a synced chat for the account wording and the 'disappears everywhere' check; a second signed-in device to see the chat is gone there

## S18.09 Change conversation mode.

- **Expected:** Where the agent works on the user's own files (CLI and VS Code), the user can switch its mode (such as plan or ask first) within a conversation and later turns follow it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:11163; apps/extension/src/side_panel.ts:11167; apps/extension/src/side_panel.ts:6282 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:776; apps/extension/src/features/cloud-bridge/managedChatHandler.ts:655
- **Where to find it:** none: no app has a Chat or Work switch since 2026-12-24
- **Needs:** a plan that includes multi-step tasks (otherwise the row is shown locked with 'available on' text)

## S18.10 Change privacy mode through an explicit flow.

- **Expected:** The user switches a conversation's privacy mode (e.g. temporary/incognito, local-only) through an explicit flow that explains the consequence.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14937; apps/extension/src/side_panel.ts:8939; apps/extension/src/side_panel.ts:9078; apps/extension/src/side_panel.ts:1134 (quoted code not found in the file now); apps/extension/src/side_panel.ts:8912; apps/extension/src/side_panel.ts:10290
- **Where to find it:** Add attachment button > Temporary chat (labels found in the code)

## S18.28 Continuation on another device.

- **Expected:** A conversation started on one device can be continued on another.
- **Code:** done. Evidence present: apps/extension/src/background.ts:6167; apps/extension/src/side_panel.ts:599
- **Where to find it:** Chat title row > More actions for the chat > Continue on phone (labels found in the code)
- **Needs:** a signed-in account, a chat synced to the account (the item only appears for chats with a cloud conversation), and a second device signed in with the same account
