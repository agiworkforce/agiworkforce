---
id: "PLAN-vscode-020"
type: "test-plan"
title: "VS Code · 20. Markdown and text rendering"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "20"
---
# VS Code · 20. Markdown and text rendering

24 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S20.01 Paragraphs.

- **Expected:** Assistant text separated by blank lines renders as distinct paragraphs with spacing.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:114 (quoted code not found in the file now)
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.02 Headings.

- **Expected:** ATX headings (# to ######) render as styled headings, not literal hash marks.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:16
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.03 Bold, italic, and strikethrough.

- **Expected:** **bold**, *italic* and ~~strikethrough~~ render with the matching text styles.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:16
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.04 Ordered lists.

- **Expected:** Numbered lists render with their numbers (respecting the start value) and list indentation.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1441
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.05 Unordered lists.

- **Expected:** Bulleted lists render with bullet markers and indentation.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:16
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.06 Nested lists.

- **Expected:** Indented sub-lists render nested under their parent item with deeper indentation.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:16
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.07 Task lists.

- **Expected:** GFM task items (- [ ] / - [x]) render as checkboxes reflecting their state.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/markdownItTaskLists.ts:3; apps/extension-vscode/src/webview/render.ts:24; apps/extension-vscode/src/__tests__/sanitizer.webview.test.ts:100
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.08 Blockquotes.

- **Expected:** Lines starting with > render as an indented, visually distinct quotation block.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1442
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.09 Horizontal rules.

- **Expected:** A thematic break (---, ***) renders as a horizontal divider.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:16
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.10 Inline code.

- **Expected:** `inline code` renders in a monospace style distinct from prose.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1420
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.11 Fenced code blocks.

- **Expected:** Fenced code blocks render as a monospace block preserving whitespace.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:59
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.12 Links.

- **Expected:** [text](url) renders as a link the reader can see and follow.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:229
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.13 Autolinks.

- **Expected:** A bare URL in the answer (https://…, www.…) becomes a clickable link.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:18
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.15 Tables.

- **Expected:** GFM pipe tables render as a grid with a header row and aligned cells.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:16
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.16 Wide-table scrolling.

- **Expected:** A table wider than the answer column scrolls horizontally instead of overflowing or being cut off.
- **Code:** done. Evidence present: apps/extension-vscode/src/webview/render.ts:72; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1433
- **Earlier check in the running app:** PASS: Reopened a streamed six-column table in the actual VS Code sidebar. Column labels and numbers stayed intact. Keyboard scrolling revealed Wait time and Notes.
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.19 Inline mathematical notation.

- **Expected:** Inline LaTeX ($…$ or \(…\)) renders as typeset math inside the sentence.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/markdownItMath.ts:14; apps/extension-vscode/src/webview/render.ts:199
- **Earlier check in the running app:** PASS: A local CLI fixture streamed inline area notation into the real VS Code editor. The sidebar reopened the same conversation with typeset superscript and literal code.
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.20 Block mathematical notation.

- **Expected:** Display LaTeX ($$…$$ or \[…\]) renders as a centred typeset block.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/markdownItMath.ts:40; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1427
- **Earlier check in the running app:** PASS: The real VS Code editor and sidebar both typeset a centered fraction and integral from a streamed local fixture.
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.21 Escaped delimiters.

- **Expected:** Backslash-escaped Markdown/math delimiters (\*, \$, \_) display as the literal character without the backslash.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:16
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.22 Partially streamed Markdown.

- **Expected:** While a reply streams, the partial text renders as formatted Markdown progressively rather than raw syntax until completion.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7853
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.23 Incomplete code-fence handling.

- **Expected:** An unclosed ``` fence mid-stream renders as a code block (not prose) until the closing fence arrives.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:59
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.24 Sanitized embedded markup.

- **Expected:** Raw HTML/script embedded in model output is sanitized or shown inertly; nothing executes.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:219
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.25 Safe external-link handling.

- **Expected:** External links open outside the app with safe attributes and unsafe schemes (javascript:, data:) are refused.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:101
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.26 Text selection across rendered blocks.

- **Expected:** A reader can drag-select text continuously across paragraphs, lists and code in one answer.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:114 (quoted code not found in the file now)
- **Where to find it:** AGI Code (activity bar) > an answer with paragraphs, a list and a code block (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key

## S20.30 Fallback rendering for unsupported blocks.

- **Expected:** A block the renderer cannot draw (unknown card, failed diagram, unknown language) degrades to a readable fallback instead of vanishing or breaking the message.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5051 (quoted code not found in the file now); apps/extension-vscode/src/webview/render.ts:59
- **Where to find it:** AGI Code (activity bar) > "Describe a task…" box (labels found in the code)
- **Needs:** a signed-in account or a key set with Code: Set API Key
