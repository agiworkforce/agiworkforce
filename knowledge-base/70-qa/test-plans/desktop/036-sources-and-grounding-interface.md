---
id: "PLAN-desktop-036"
type: "test-plan"
title: "Desktop · 36. Sources and grounding interface"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "36"
---
# Desktop · 36. Sources and grounding interface

14 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S36.01 Citation marker.

- **Expected:** Claims in an answer carry an inline citation marker that identifies the source.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:124; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:366; apps/web/features/chat/components/messages/MessageBubble.tsx:2897
- **Where to find it:** Chat screen > ask a question that needs current web sources > read the answer; a small chip with a site name or domain sits right after the claim (labels found in the code)
- **Needs:** a question that needs current web sources (web search must be on for the chat)

## S36.02 Source title.

- **Expected:** Each cited source shows its title.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:84; apps/web/features/chat/components/research/ResearchPanel.tsx:137; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:366
- **Where to find it:** Answer with web sources > hover a source chip > tooltip shows the source title; or Sources > Research sources panel > Sources tab (labels found in the code)
- **Needs:** a question that needs current web sources; a mouse for hover

## S36.03 Publisher or provider.

- **Expected:** Each cited source shows its publisher or provider (site name/domain).
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:49; packages/ui/unified-chat/src/components/markdown/citationPublisher.ts:48; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:366
- **Where to find it:** Answer with web sources > hover a source chip > tooltip line under the title; or Research sources panel > Sources tab > line under each title (labels found in the code)
- **Needs:** a question that needs current web sources

## S36.04 Source URL or resource identifier.

- **Expected:** Each cited source exposes its URL or resource identifier and can be opened.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:148; apps/web/features/chat/components/research/ResearchPanel.tsx:106; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:366
- **Where to find it:** Research sources panel > Sources tab > click a source row, which opens in a new tab; or click a source chip in an answer (labels found in the code)
- **Needs:** a question that needs current web sources; a browser that allows new tabs

## S36.05 Publication date.

- **Expected:** Cited sources show their publication date when known.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:58 (quoted code not found in the file now); apps/web/features/chat/components/research/ResearchPanel.tsx:86 (quoted code not found in the file now); apps/web/lib/web-search/web-search-tool.ts:377
- **Where to find it:** Research sources panel > Sources tab > grey line under a source title; or hover a source chip and read the tooltip (labels found in the code)
- **Needs:** a question that needs current web sources, with sources that have a date

## S36.06 Retrieval date.

- **Expected:** Cited sources show when they were retrieved/accessed.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:986; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:1008; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:746; apps/web/lib/hooks/useChatStream.ts:4624
- **Where to find it:** Research sources panel > Sources tab > grey line starting with Retrieved; or hover a source chip and read the tooltip (labels found in the code)
- **Needs:** a question that needs current web sources

## S36.07 Source-type icon.

- **Expected:** Each source shows an icon for its type (web page, file, chat, connector...).
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:53; packages/ui/unified-chat/src/components/markdown/ProjectFileCitationChip.tsx:21; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:366
- **Where to find it:** Answer that used a project file > look at the icon before the file name in the chip; a web source chip shows a globe icon (path not confirmed in the code; trust the screen)
- **Needs:** a project with at least one indexed knowledge file; a question the file can answer

## S36.08 Quoted supporting excerpt.

- **Expected:** A cited source shows the quoted excerpt that supports the claim.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:115; packages/contracts/types/src/project-file-citations.ts:22; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:366
- **Where to find it:** Answer with web sources > hover a source chip > grey excerpt text at the bottom of the tooltip; or Research sources panel > Sources tab > two-line grey text under a source (labels found in the code)
- **Needs:** a question that needs current web sources where the source gives a snippet

## S36.09 Page-number locator.

- **Expected:** Citations to paginated documents name the page and open the source at that page.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/markdown/ProjectFileCitationChip.tsx:15 (quoted code not found in the file now); apps/web/features/projects/components/SourcesPanel.tsx:168; packages/contracts/types/src/project-file-citations.ts:86
- **Where to find it:** Answer that used a project file > click a project-file chip that shows p. and a page number; the project Sources preview opens at that page (path not confirmed in the code; trust the screen)
- **Needs:** a project with a paginated knowledge file (PDF); a question the file can answer

## S36.14 Message/thread locator.

- **Expected:** Citations to earlier chats/messages link to the exact message.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/CitationPastChats.tsx:11; apps/web/features/chat/components/messages/CitationPastChats.tsx:27; apps/web/features/chat/pages/WebChatPage.tsx:5100
- **Where to find it:** Answer that used earlier chats > look for a row of chips above or below the answer with a past chat title and date > click one to open that chat at its message (labels found in the code)
- **Needs:** an account with an earlier saved chat that the answer can recall

## S36.16 Claim-to-source relationship.

- **Expected:** Each citation sits at the claim it supports so the user can tell which source backs which claim.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:310; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:366; packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:151
- **Where to find it:** Answer with web sources > read a sentence > the source chip sits right after the sentence it supports (path not confirmed in the code; trust the screen)
- **Needs:** a question that needs current web sources

## S36.17 Multiple sources per claim.

- **Expected:** A single claim can cite several sources and the user can see all of them.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:165; packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:178; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:366
- **Where to find it:** Answer with web sources > a source chip that shows +N after the site name > hover it to see every source in the tooltip (path not confirmed in the code; trust the screen)
- **Needs:** a question that needs current web sources where one claim cites several sources

## S36.19 Unavailable-source notice.

- **Expected:** When a cited source cannot be opened or was not captured, the product says so instead of showing a dead link.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchReportView.tsx:634; apps/web/features/chat/components/research/ResearchReportView.tsx:217; apps/web/features/chat/components/messages/MessageBubble.tsx:3657
- **Where to find it:** Research sources panel > Report tab > open a saved report whose text has numbers like [1] but no captured links; the Sources heading shows the notice (labels found in the code)
- **Needs:** a saved research report whose sources were not captured (rare; may need a seeded report)

## S36.25 Citation-preserving export.

- **Expected:** Exporting an answer/report keeps its citations and source list.
- **Code:** done. Evidence moved: apps/web/features/chat/components/research/ResearchReportView.tsx:68 (quoted code not found in the file now); apps/web/features/chat/components/research/ResearchReportView.tsx:264; apps/web/features/chat/components/research/ResearchReportView.tsx:134
- **Where to find it:** Research sources panel > Report tab > open a saved report > click Markdown, PDF or Word in the top bar (labels found in the code)
- **Needs:** a saved research report with sources
