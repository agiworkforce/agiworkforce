---
id: "PLAN-mobile-036"
type: "test-plan"
title: "Mobile · 36. Sources and grounding interface"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "36"
---
# Mobile · 36. Sources and grounding interface

10 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S36.01 Citation marker.

- **Expected:** Claims in an answer carry an inline citation marker that identifies the source.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1972; apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:218 (quoted code not found in the file now)
- **Where to find it:** First screen after sign-in > start a chat > ask a question that needs current web facts > read the answer > find the small teal bracket markers such as [1] placed after claims > tap one (labels found in the code)
- **Needs:** a Free or paid account with web search available for the chat

## S36.02 Source title.

- **Expected:** Each cited source shows its title.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:81; apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:31 (quoted code not found in the file now)
- **Where to find it:** First screen after sign-in > start a chat > ask a question that uses web search > under the answer tap the Sources pill > read the rows in the sheet (labels found in the code)
- **Needs:** a chat answer that used web search, so the answer has cited sources

## S36.03 Publisher or provider.

- **Expected:** Each cited source shows its publisher or provider (site name/domain).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:43; apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:27 (quoted code not found in the file now)
- **Where to find it:** First screen after sign-in > start a chat > ask a question that uses web search > under the answer tap the Sources pill > read the small grey first line of each row (labels found in the code)
- **Needs:** a chat answer that used web search

## S36.04 Source URL or resource identifier.

- **Expected:** Each cited source exposes its URL or resource identifier and can be opened.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:39 (quoted code not found in the file now); apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:31 (quoted code not found in the file now)
- **Where to find it:** First screen after sign-in > start a chat > ask a question that uses web search > under the answer tap the Sources pill > tap a source row (labels found in the code)
- **Needs:** a chat answer that used web search and a network connection

## S36.05 Publication date.

- **Expected:** Cited sources show their publication date when known.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/CitationChip.tsx:34 (quoted code not found in the file now); apps/mobile/src/features/research/ReportsScreen.tsx:298
- **Where to find it:** First screen after sign-in > start a chat > ask a question that uses web search > under the answer tap the Sources pill > read the grey first line of a row, or tap a bracket marker and read the dialog (labels found in the code)
- **Needs:** a chat answer that used web search, where the source reports a publication date

## S36.06 Retrieval date.

- **Expected:** Cited sources show when they were retrieved/accessed.
- **Code:** done. Evidence present: apps/mobile/src/features/research/ReportsScreen.tsx:493; apps/mobile/src/features/research/service.ts:52
- **Where to find it:** Tap a bracket marker in a web-search answer and read the dialog for a line starting with Retrieved; or open the side drawer > Reports > open a saved report > scroll to the bottom (labels found in the code)
- **Needs:** a chat answer with a source that has a retrieval time; for the report path, a saved research report

## S36.07 Source-type icon.

- **Expected:** Each source shows an icon for its type (web page, file, chat, connector...).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:43; apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:94
- **Where to find it:** First screen after sign-in > start a chat > ask a question that uses web search > under the answer tap the Sources pill > look at the mark at the left of each row (labels found in the code)
- **Needs:** a chat answer that used web search; for the file icon, a project with a file that a chat cites

## S36.08 Quoted supporting excerpt.

- **Expected:** A cited source shows the quoted excerpt that supports the claim.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:83; apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:31 (quoted code not found in the file now)
- **Where to find it:** First screen after sign-in > start a chat > ask a question that uses web search > under the answer tap the Sources pill > read the grey text under a row title, or tap a bracket marker and read the dialog body (labels found in the code)
- **Needs:** a chat answer that used web search and whose sources include snippets

## S36.16 Claim-to-source relationship.

- **Expected:** Each citation sits at the claim it supports so the user can tell which source backs which claim.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1972; apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:218 (quoted code not found in the file now)
- **Where to find it:** First screen after sign-in > start a chat > ask a question that uses web search > read the answer and compare each bracket marker with the sentence before it (labels found in the code)
- **Needs:** a chat answer that used web search with several sources

## S36.19 Unavailable-source notice.

- **Expected:** When a cited source cannot be opened or was not captured, the product says so instead of showing a dead link.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/WebSearchResultCard.tsx:30 (quoted code not found in the file now); apps/mobile/src/features/chat/components/CitationChip.tsx:17 (quoted code not found in the file now)
- **Where to find it:** First screen after sign-in > start a chat > ask a question that uses web search > under the answer tap the Sources pill > look at a source row that has no web address (labels found in the code)
- **Needs:** a chat answer with a source that has no valid web address, which is rare, so the tester may not find one
