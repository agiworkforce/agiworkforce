---
id: "PLAN-mobile-034"
type: "test-plan"
title: "Mobile · 34. Search experiences"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "34"
---
# Mobile · 34. Search experiences

14 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S34.02 Search conversation history.

- **Expected:** The user can search past conversations by title and message text and open a matching chat; only conversations the user can see in history are returned.
- **Code:** done. Evidence present: apps/mobile/stores/chat/chatViewStore.ts:287; apps/web/app/api/search/route.ts:324
- **Where to find it:** Open navigation drawer > Search (icon at the top of the menu) > type in the Search box (labels found in the code)
- **Needs:** a Free account or a paid account with at least two saved chats that contain a shared word

## S34.03 Search Projects.

- **Expected:** The user can search their Projects by name or description and open a match.
- **Code:** done. Evidence present: apps/mobile/app/(app)/(tabs)/projects.tsx:451; apps/mobile/app/(app)/(tabs)/projects.tsx:163; apps/mobile/src/features/search/mobileGlobalSearch.ts:95
- **Where to find it:** Open navigation drawer > Projects > type in the Search projects box (labels found in the code)
- **Needs:** a Cloud account with at least one project that has a description

## S34.04 Search Library.

- **Expected:** The Library (saved files, images, documents, artifacts) has a search box that filters its items by name/prompt.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:1109; apps/mobile/src/features/library/index.tsx:70 (quoted code not found in the file now); apps/mobile/src/features/library/index.tsx:330
- **Where to find it:** Open navigation drawer > Library > Search library (labels found in the code)
- **Needs:** a Library with at least two saved files or images with different names

## S34.05 Search artifacts.

- **Expected:** The user can search their artifacts by title/content and open a match.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:926; apps/mobile/src/features/library/index.tsx:330; apps/mobile/src/features/library/index.tsx:1109
- **Where to find it:** Open navigation drawer > Library > Artifacts (filter chip) > Search library (labels found in the code)
- **Needs:** at least one saved artifact (for example a code file or a chart made in chat)

## S34.06 Search connected company sources.

- **Expected:** The assistant can search the user's connected work sources (Drive, Slack, Notion...) during a chat once they are connected.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/index.tsx:1219; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/app/api/llm/v1/chat/completions/route.ts:686 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Connectors (connect a source), then Add to chat > Connectors (turn it on in a chat) (labels found in the code)
- **Needs:** a Cloud account and an outside account for the work source (for example Google)

## S34.07 Public web search.

- **Expected:** A chat can search the public web and answer from the results.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/capabilities/index.tsx:210; apps/mobile/stores/chat/chatExecutionStore.ts:1741 (quoted code not found in the file now); apps/web/lib/web-search/required-search.ts:248
- **Where to find it:** Add to chat > Web search (turn on), then ask a question in the chat; or Settings > Customize > Capabilities > AGI Cloud > Web search (labels found in the code)
- **Needs:** a Cloud account whose plan allows web search, on a model that supports it

## S34.19 User-selected source collections.

- **Expected:** The user can put chosen sources into a named collection (e.g. a project's knowledge) and have chats search only/also that collection.
- **Code:** done. Evidence present: apps/mobile/src/features/projects/components/ProjectSourcesTab.tsx:283; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3855
- **Where to find it:** Open navigation drawer > Projects > open a project > Open project sources (folder icon) > Add sources (labels found in the code)
- **Needs:** a Cloud account, a project, and one file to upload

## S34.23 Result previews.

- **Expected:** Search results show a preview (title, snippet or matched text) before the user opens them.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:83; apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:448; apps/mobile/stores/chat/chatExecutionStore.ts:1741 (quoted code not found in the file now)
- **Where to find it:** Chat with Web search on (see S34.07), then look under the answer at the "Searching for" line and the result cards (labels found in the code)
- **Needs:** a Cloud account with Web search on

## S34.24 Source cards.

- **Expected:** Sources behind an answer are shown as cards with at least title, site and link.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:32; apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:81; apps/mobile/stores/chat/chatExecutionStore.ts:1741 (quoted code not found in the file now)
- **Where to find it:** Chat with Web search on (see S34.07) > tap the "Sources" pill under the answer (labels found in the code)
- **Needs:** a Cloud account with Web search on

## S34.25 Citation hover/tap preview.

- **Expected:** Hovering or tapping a citation shows a preview of the source (title, site, snippet) without leaving the answer.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/CitationChip.tsx:29 (quoted code not found in the file now)
- **Where to find it:** Chat with an answer that has citations > tap a numbered citation chip in the answer (labels found in the code)
- **Needs:** a chat answer with citations (Web search on)

## S34.26 Source list expansion.

- **Expected:** A compact source summary can be expanded to the full list of sources used and consulted.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/CollapsibleSources.tsx:34 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:1004 (quoted code not found in the file now); apps/mobile/src/features/chat/components/CollapsibleSources.tsx:57 (quoted code not found in the file now)
- **Where to find it:** Chat with sources > tap the "Sources" pill under the answer; the full list opens with the heading "Sources" (or "Sources so far" while the answer is still running) (labels found in the code)
- **Needs:** a chat answer with at least four sources (Web search on)

## S34.27 Open original source.

- **Expected:** From a citation or source card the user can open the original page/document.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:29 (quoted code not found in the file now); apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:39 (quoted code not found in the file now)
- **Where to find it:** Chat with sources > tap a source card in the "Sources" list, or tap a citation chip then "Open page" (labels found in the code)
- **Needs:** a chat answer with sources (Web search on)

## S34.31 Search-result freshness information.

- **Expected:** Search results and sources show how fresh they are (publication or retrieval date).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/utils/toolCallAccumulator.ts:162; apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:36 (quoted code not found in the file now)
- **Where to find it:** Chat with Web search on > tap the "Sources" pill under the answer; the date sits under each card's site name (labels found in the code)
- **Needs:** a Cloud account with Web search on

## S34.32 Empty-results and unavailable-source states.

- **Expected:** Searches that find nothing, or whose source/provider is unavailable, show a clear empty or unavailable state instead of silence.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/WebSearchToolCard.tsx:100
- **Where to find it:** Chat with Web search on > ask a question that finds nothing, or where the search fails; read the line under the search and the notice under the answer (labels found in the code)
- **Needs:** a Cloud account with Web search on; a query with no results (a provider outage is hard to trigger)
