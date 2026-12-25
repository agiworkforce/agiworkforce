---
id: "PLAN-chrome-034"
type: "test-plan"
title: "Chrome · 34. Search experiences"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "34"
---
# Chrome · 34. Search experiences

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S34.02 Search conversation history.

- **Expected:** The user can search past conversations by title and message text and open a matching chat; only conversations the user can see in history are returned.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6700 (quoted code not found in the file now); apps/extension/src/side_panel.ts:6720 (quoted code not found in the file now); apps/extension/src/features/background/conversation-history.ts:1597
- **Where to find it:** Header clock icon (Recent chats) > Search recent chats (labels found in the code)
- **Needs:** a Free or paid account with more than 10 saved chats (the search box is hidden below 10)

## S34.06 Search connected company sources.

- **Expected:** The assistant can search the user's connected work sources (Drive, Slack, Notion...) during a chat once they are connected.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:8133 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/route.ts:847
- **Where to find it:** Add attachment (+ button) > Connectors (labels found in the code)
- **Needs:** an outside account (Google, Slack or Notion) and a signed-in cloud account (connectors are on every cloud plan, Free included, D-2026-12-07-04) with that connector released

## S34.07 Public web search.

- **Expected:** A chat can search the public web and answer from the results.
- **Code:** done. Evidence moved: apps/extension/src/features/cloud-bridge/managedChatHandler.ts:756; apps/extension/src/features/cloud-bridge/managedChatHandler.ts:538 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:1603
- **Where to find it:** no screen of its own. No web-search toggle was found in the extension; web search is turned on by the routed model's capability (managedChatHandler.ts:781), and the "Web search" label is only a model-list filter.
- **Needs:** a signed-in account whose routed model supports web search (which plans get it is unknown from the code)

## S34.23 Result previews.

- **Expected:** Search results show a preview (title, snippet or matched text) before the user opens them.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/sources.ts:19; apps/extension/src/features/side-panel/sources.ts:33
- **Where to find it:** Answer text > source chip (site name with +N) > hover or tap (labels found in the code)
- **Needs:** a chat answer that has citations (web search or connected sources)

## S34.24 Source cards.

- **Expected:** Sources behind an answer are shown as cards with at least title, site and link.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/sources.ts:19; apps/extension/src/features/side-panel/sources.ts:136
- **Where to find it:** Answer > "N sources" (under the answer) > source rows (labels found in the code)
- **Needs:** a chat answer that has sources

## S34.26 Source list expansion.

- **Expected:** A compact source summary can be expanded to the full list of sources used and consulted.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/sources.ts:136; apps/extension/src/features/side-panel/sources.ts:138
- **Where to find it:** Answer > "N sources" (under the answer) (labels found in the code)
- **Needs:** a chat answer that has sources

## S34.27 Open original source.

- **Expected:** From a citation or source card the user can open the original page/document.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:866; apps/extension/src/features/side-panel/markdown.ts:122 (quoted code not found in the file now)
- **Where to find it:** Answer > "N sources" > source title, or a citation chip (labels found in the code)
- **Needs:** a chat answer that has sources

## S34.32 Empty-results and unavailable-source states.

- **Expected:** Searches that find nothing, or whose source/provider is unavailable, show a clear empty or unavailable state instead of silence.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6722 (quoted code not found in the file now); apps/extension/src/side_panel.ts:6720 (quoted code not found in the file now)
- **Where to find it:** Recent chats (clock icon) > Search recent chats (labels found in the code)
- **Needs:** a Free or paid account; the unavailable-source case needs an organisation site policy that cannot be read, which a tester cannot set up
