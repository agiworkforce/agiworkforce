---
id: "PLAN-chrome-020"
type: "test-plan"
title: "Chrome · 20. Markdown and text rendering"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "20"
---
# Chrome · 20. Markdown and text rendering

24 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S20.01 Paragraphs.

- **Expected:** Assistant text separated by blank lines renders as distinct paragraphs with spacing.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:687 (quoted code not found in the file now); apps/extension/src/features/side-panel/markdown.ts:138 (quoted code not found in the file now)
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.02 Headings.

- **Expected:** ATX headings (# to ######) render as styled headings, not literal hash marks.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:141; apps/extension/src/side_panel.ts:2942
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.03 Bold, italic, and strikethrough.

- **Expected:** **bold**, *italic* and ~~strikethrough~~ render with the matching text styles.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:141; apps/extension/src/features/side-panel/markdown.ts:81
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.04 Ordered lists.

- **Expected:** Numbered lists render with their numbers (respecting the start value) and list indentation.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/markdown.ts:141; apps/extension/src/features/side-panel/markdown.ts:55 (quoted code not found in the file now)
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.05 Unordered lists.

- **Expected:** Bulleted lists render with bullet markers and indentation.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:687 (quoted code not found in the file now); apps/extension/src/features/side-panel/markdown.ts:117 (quoted code not found in the file now)
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.06 Nested lists.

- **Expected:** Indented sub-lists render nested under their parent item with deeper indentation.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:141
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.07 Task lists.

- **Expected:** GFM task items (- [ ] / - [x]) render as checkboxes reflecting their state.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/markdownItTaskLists.ts:3; apps/extension/src/features/side-panel/markdown.ts:249; apps/extension/__tests__/side-panel-markdown-parity.test.ts:58
- **Earlier check in the running app:** PASS: A 320-pixel browser preview of the Chrome production renderer showed the checked item and two open items with correct nesting. The accessibility tree exposed all three checked states.
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.08 Blockquotes.

- **Expected:** Lines starting with > render as an indented, visually distinct quotation block.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:687 (quoted code not found in the file now); apps/extension/src/features/side-panel/markdown.ts:112 (quoted code not found in the file now)
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.09 Horizontal rules.

- **Expected:** A thematic break (---, ***) renders as a horizontal divider.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:141
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.10 Inline code.

- **Expected:** `inline code` renders in a monospace style distinct from prose.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:141; apps/extension/src/features/side-panel/markdown.ts:253
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.11 Fenced code blocks.

- **Expected:** Fenced code blocks render as a monospace block preserving whitespace.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/markdown.ts:126 (quoted code not found in the file now); apps/extension/src/features/side-panel/markdown.ts:199
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.12 Links.

- **Expected:** [text](url) renders as a link the reader can see and follow.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:687 (quoted code not found in the file now); apps/extension/src/features/side-panel/markdown.ts:128 (quoted code not found in the file now)
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.13 Autolinks.

- **Expected:** A bare URL in the answer (https://…, www.…) becomes a clickable link.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:143
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.15 Tables.

- **Expected:** GFM pipe tables render as a grid with a header row and aligned cells.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/markdown.ts:141; apps/extension/src/features/side-panel/markdown.ts:55 (quoted code not found in the file now)
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.16 Wide-table scrolling.

- **Expected:** A table wider than the answer column scrolls horizontally instead of overflowing or being cut off.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2965
- **Earlier check in the running app:** PASS: At 320 pixels, the Chrome renderer preview kept numbers and text readable. A horizontal scroll revealed Wait time and Notes.
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a narrow side panel

## S20.19 Inline mathematical notation.

- **Expected:** Inline LaTeX ($…$ or \(…\)) renders as typeset math inside the sentence.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:248; apps/extension/__tests__/side-panel-markdown-parity.test.ts:162
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.20 Block mathematical notation.

- **Expected:** Display LaTeX ($$…$$ or \[…\]) renders as a centred typeset block.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:248; apps/extension/__tests__/side-panel-markdown-parity.test.ts:119
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.21 Escaped delimiters.

- **Expected:** Backslash-escaped Markdown/math delimiters (\*, \$, \_) display as the literal character without the backslash.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:255; apps/extension/__tests__/side-panel-markdown-parity.test.ts:83
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.22 Partially streamed Markdown.

- **Expected:** While a reply streams, the partial text renders as formatted Markdown progressively rather than raw syntax until completion.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:4463 (quoted code not found in the file now); apps/extension/src/features/side-panel/markdown.ts:89 (quoted code not found in the file now)
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.23 Incomplete code-fence handling.

- **Expected:** An unclosed ``` fence mid-stream renders as a code block (not prose) until the closing fence arrives.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:687 (quoted code not found in the file now); apps/extension/src/features/side-panel/markdown.ts:89 (quoted code not found in the file now)
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.24 Sanitized embedded markup.

- **Expected:** Raw HTML/script embedded in model output is sanitized or shown inertly; nothing executes.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:687 (quoted code not found in the file now); apps/extension/src/features/side-panel/markdown.ts:109
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.25 Safe external-link handling.

- **Expected:** External links open outside the app with safe attributes and unsafe schemes (javascript:, data:) are refused.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/markdown.ts:41; apps/extension/src/features/side-panel/markdown.ts:150
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.26 Text selection across rendered blocks.

- **Expected:** A reader can drag-select text continuously across paragraphs, lists and code in one answer.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:687 (quoted code not found in the file now); apps/extension/src/features/side-panel/markdown.ts:253
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account

## S20.30 Fallback rendering for unsupported blocks.

- **Expected:** A block the renderer cannot draw (unknown card, failed diagram, unknown language) degrades to a readable fallback instead of vanishing or breaking the message.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:69 (quoted code not found in the file now); apps/extension/src/features/side-panel/bubbles.ts:138
- **Where to find it:** Side panel (signed in) > type in "How can I help you today?" > Send message (labels found in the code)
- **Needs:** a signed-in account
