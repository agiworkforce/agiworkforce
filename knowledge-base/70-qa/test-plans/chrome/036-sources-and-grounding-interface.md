---
id: "PLAN-chrome-036"
type: "test-plan"
title: "Chrome · 36. Sources and grounding interface"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "36"
---
# Chrome · 36. Sources and grounding interface

3 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S36.02 Source title.

- **Expected:** Each cited source shows its title.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/sources.ts:31
- **Where to find it:** Chat answer with web sources > click the "$COUNT$ sources" button under the answer (shows as e.g. "5 sources") > list of sources; also hover or tap an inline citation chip to see its card (labels found in the code)
- **Needs:** an answer that uses web search; a network connection

## S36.03 Publisher or provider.

- **Expected:** Each cited source shows its publisher or provider (site name/domain).
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/sources.ts:11; apps/extension/src/features/side-panel/sources.ts:28
- **Where to find it:** Chat answer with web sources > inline citation chip (site name with "+N" when grouped) > hover or tap the chip; also the "$COUNT$ sources" button under the answer (labels found in the code)
- **Needs:** an answer that uses web search; a network connection

## S36.04 Source URL or resource identifier.

- **Expected:** Each cited source exposes its URL or resource identifier and can be opened.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:866; apps/extension/src/features/side-panel/bubbles.ts:872
- **Where to find it:** Chat answer with web sources > click the "$COUNT$ sources" button under the answer > click a source title (opens in a new tab). Also Activity step "Sources for $QUERY$" in the agent steps (click the step row to expand it, then click a source) (labels found in the code)
- **Needs:** an answer that uses web search; a network connection
