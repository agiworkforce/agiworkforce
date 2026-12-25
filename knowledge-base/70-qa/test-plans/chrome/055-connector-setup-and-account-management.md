---
id: "PLAN-chrome-055"
type: "test-plan"
title: "Chrome · 55. Connector setup and account management"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "55"
---
# Chrome · 55. Connector setup and account management

1 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S55.29 Source-provider attribution.

- **Expected:** Answers or steps that used a connector name the provider that supplied the data.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:844; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:1051
- **Where to find it:** Side panel > Plus menu (+) > Connectors to connect an app (it opens the connector directory on the web). Then ask a question that uses the connected app, and read the step row under the answer. (labels found in the code)
- **Needs:** a connected connector (set up from Plus menu > Connectors); an outside account for that app
