---
id: "PLAN-desktop-020"
type: "test-plan"
title: "Desktop · 20. Markdown and text rendering"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "20"
---
# Desktop · 20. Markdown and text rendering

29 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S20.01 Paragraphs.

- **Expected:** Assistant text separated by blank lines renders as distinct paragraphs with spacing.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:392
- **Where to find it:** Chat > type "Write two short paragraphs about the sea" in the box that shows "How can I help you today?" > send (path not confirmed in the code; trust the screen)

## S20.02 Headings.

- **Expected:** ATX headings (# to ######) render as styled headings, not literal hash marks.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:775
- **Where to find it:** Chat > type "Answer with a heading and a smaller sub-heading" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.03 Bold, italic, and strikethrough.

- **Expected:** **bold**, *italic* and ~~strikethrough~~ render with the matching text styles.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:72
- **Where to find it:** Chat > type "Write one sentence with **bold**, *italic* and ~~strikethrough~~ words" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.04 Ordered lists.

- **Expected:** Numbered lists render with their numbers (respecting the start value) and list indentation.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:473
- **Where to find it:** Chat > type "List 3 tips as a numbered list starting at 3" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.05 Unordered lists.

- **Expected:** Bulleted lists render with bullet markers and indentation.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:456
- **Where to find it:** Chat > type "List 3 fruits using dash bullets" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.06 Nested lists.

- **Expected:** Indented sub-lists render nested under their parent item with deeper indentation.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:349 (quoted code not found in the file now)
- **Where to find it:** Chat > type "Give a list with one sub-list nested under an item" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.07 Task lists.

- **Expected:** GFM task items (- [ ] / - [x]) render as checkboxes reflecting their state.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:419
- **Where to find it:** Chat > type "Make a checklist with - [ ] and - [x] items" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.08 Blockquotes.

- **Expected:** Lines starting with > render as an indented, visually distinct quotation block.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:796
- **Where to find it:** Chat > type "Quote a short line of a poem using >" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.09 Horizontal rules.

- **Expected:** A thematic break (---, ***) renders as a horizontal divider.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2029 (quoted code not found in the file now); packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:943
- **Where to find it:** Chat > type "Write one line, then a line of three dashes, then one more line" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.10 Inline code.

- **Expected:** `inline code` renders in a monospace style distinct from prose.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:71 (quoted code not found in the file now)
- **Where to find it:** Chat > type "Use the word `inline code` in one sentence" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.11 Fenced code blocks.

- **Expected:** Fenced code blocks render as a monospace block preserving whitespace.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:78 (quoted code not found in the file now)
- **Where to find it:** Chat > type "Show a short Python function in a code block" in the chat box > send (labels found in the code)

## S20.12 Links.

- **Expected:** [text](url) renders as a link the reader can see and follow.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:345
- **Where to find it:** Chat > type "Give me a link to the Wikipedia page on the sea, with the link text 'Sea'" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.13 Autolinks.

- **Expected:** A bare URL in the answer (https://…, www.…) becomes a clickable link.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:72
- **Where to find it:** Chat > type "Include the full web address https://example.com in your reply" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.14 Footnotes where supported.

- **Expected:** Footnote references ([^1]) render as superscript markers linked to a footnotes section.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:72; packages/ui/unified-chat/src/components/markdown/StreamingMarkdownContent.tsx:22
- **Where to find it:** Chat > type "Answer with one footnote reference and its footnote at the end" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.15 Tables.

- **Expected:** GFM pipe tables render as a grid with a header row and aligned cells.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:549
- **Where to find it:** Chat > type "Make a table comparing 3 fruits by price and colour" in the chat box > send (labels found in the code)

## S20.16 Wide-table scrolling.

- **Expected:** A table wider than the answer column scrolls horizontally instead of overflowing or being cut off.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:460 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Rule is in packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx (markdownTableWrapClass comment). Code audit did not confirm the exact scroll behaviour.
- **Needs:** a wide table in an answer

## S20.18 Download-table action.

- **Expected:** A rendered table offers a download (CSV/XLSX) of its contents.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/MarkdownTable.tsx:122; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:801
- **Where to find it:** Chat > answer with a table > hover over the table > Download as CSV (labels found in the code)

## S20.19 Inline mathematical notation.

- **Expected:** Inline LaTeX ($…$ or \(…\)) renders as typeset math inside the sentence.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:73; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:822
- **Where to find it:** Chat > type "Write the formula $E=mc^2$ inside a sentence" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.20 Block mathematical notation.

- **Expected:** Display LaTeX ($$…$$ or \[…\]) renders as a centred typeset block.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/preprocessMath.ts:6; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:822
- **Where to find it:** Chat > type "Show the formula $$E=mc^2$$ on its own line" in the chat box > send (path not confirmed in the code; trust the screen)

## S20.21 Escaped delimiters.

- **Expected:** Backslash-escaped Markdown/math delimiters (\*, \$, \_) display as the literal character without the backslash.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/platform/utils/src/markdownSource.ts:216; packages/ui/unified-chat/src/components/markdown/preprocessMath.ts:10
- **Where to find it:** no screen of its own. Code is in packages/platform/utils/src/markdownSource.ts and preprocessMath.ts; whether the model keeps the backslashes is not controlled by the app.

## S20.22 Partially streamed Markdown.

- **Expected:** While a reply streams, the partial text renders as formatted Markdown progressively rather than raw syntax until completion.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2884; packages/ui/unified-chat/src/components/markdown/StreamingMarkdownContent.tsx:106
- **Where to find it:** no screen of its own. Streaming renderer is in packages/ui/unified-chat/src/components/markdown/StreamingMarkdownContent.tsx; the reply is only partial for a short time.

## S20.23 Incomplete code-fence handling.

- **Expected:** An unclosed ``` fence mid-stream renders as a code block (not prose) until the closing fence arrives.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2884; packages/ui/unified-chat/src/components/markdown/completeInlineTokens.ts:37
- **Where to find it:** no screen of its own. Hard to time by hand; the completion code is in packages/ui/unified-chat/src/components/markdown/completeInlineTokens.ts.

## S20.24 Sanitized embedded markup.

- **Expected:** Raw HTML/script embedded in model output is sanitized or shown inertly; nothing executes.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2900; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:821
- **Where to find it:** no screen of its own. Sanitizing is in packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx and the message code in MessageBubble.tsx.

## S20.25 Safe external-link handling.

- **Expected:** External links open outside the app with safe attributes and unsafe schemes (javascript:, data:) are refused.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2895; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:378
- **Where to find it:** Chat > click a link in an answer, such as the one from "Give me a link to the Wikipedia page on the sea" (path not confirmed in the code; trust the screen)

## S20.26 Text selection across rendered blocks.

- **Expected:** A reader can drag-select text continuously across paragraphs, lists and code in one answer.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2029 (quoted code not found in the file now); packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:943
- **Where to find it:** Chat > in one answer, drag the mouse from the first paragraph down through a list and a code block (path not confirmed in the code; trust the screen)

## S20.27 Find-in-answer highlighting.

- **Expected:** Searching finds text inside an answer and highlights the matching words in the rendered answer.
- **Code:** done. Evidence present: apps/web/features/chat/hooks/use-text-match-highlight.ts:90; apps/web/features/chat/components/messages/MessageSearch.tsx:32; apps/web/features/chat/services/global-search-service.ts:47; apps/web/features/chat/pages/WebChatPage.tsx:1143
- **Where to find it:** Open a conversation with answers > press Cmd+F > the "Search messages..." bar opens at the top of the messages. On the desktop app, Edit > Find > Find… opens the "Find in page" bar instead (the desktop find bar also highlights text in answers). (labels found in the code)
- **Needs:** a conversation with answers that contain the searched word

## S20.28 Print and export rendering.

- **Expected:** Printing or exporting an answer/conversation keeps the rendered formatting (headings, lists, tables, code, math).
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/markdown/markdownDocument.ts:295 (quoted code not found in the file now); apps/web/features/chat/services/export-pdf.ts:379; apps/web/features/chat/services/export-pdf.ts:295; apps/web/features/chat/services/export-docx.ts:84
- **Where to find it:** Open a conversation > click the "Conversation options" button > Print (prints the whole transcript, expanded). Or "Conversation options" > Export… > Export Chat History > choose PDF or Word Document > Export. (some labels not found in the code; trust the screen)
- **Needs:** a conversation with formatted answers (headings, lists, a table, code, math)

## S20.29 Right-to-left content.

- **Expected:** Right-to-left text (Arabic, Hebrew) renders right-aligned in the correct direction.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2839; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:943
- **Where to find it:** no screen of its own. Direction comes from the browser's dir="auto" on the message text, not from a visible setting. Per-paragraph direction was not found in MarkdownContent.tsx; a mixed-language answer may take its direction from the whole message. Not verified by running the app.
- **Needs:** none (a keyboard that can type Arabic or Hebrew helps)

## S20.30 Fallback rendering for unsupported blocks.

- **Expected:** A block the renderer cannot draw (unknown card, failed diagram, unknown language) degrades to a readable fallback instead of vanishing or breaking the message.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:229; packages/ui/unified-chat/src/components/markdown/MermaidDiagram.tsx:368
- **Where to find it:** New chat > ask the assistant for a Mermaid diagram (a ```mermaid block). If the diagram fails to draw, the message shows "This diagram could not be drawn" with the source kept below. (labels found in the code)
- **Needs:** none; a failed diagram depends on the assistant's output and cannot be forced from the UI
