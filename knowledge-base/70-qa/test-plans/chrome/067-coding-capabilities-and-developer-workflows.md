---
id: "PLAN-chrome-067"
type: "test-plan"
title: "Chrome · 67. Coding capabilities and developer workflows"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "67"
---
# Chrome · 67. Coding capabilities and developer workflows

3 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S67.16 Inspect browser behavior.

- **Expected:** The agent opens the app in a browser and inspects how it behaves (navigate, click, read, screenshot).
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:1102; apps/extension/src/features/computer-use/agentLoop.ts:965
- **Where to find it:** Side panel > Computer Use tab > Task box > Start (labels found in the code)
- **Needs:** A signed-in AGI Cloud account and a site you can approve for browser control.

## S67.17 Inspect console errors.

- **Expected:** The agent reads the browser console errors of the app under test.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:1102; apps/extension/src/features/computer-use/agentLoop.ts:965; apps/extension/src/features/browser-tools/consoleCapture.ts:6
- **Where to find it:** Side panel > Computer Use tab > Task box > Start > Assistant steps (labels found in the code)
- **Needs:** A signed-in AGI Cloud account, an approved site, and a page that produces console errors.

## S67.18 Inspect network failures.

- **Expected:** The agent inspects failed network requests of the app under test.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:1102; apps/extension/src/features/computer-use/agentLoop.ts:986
- **Where to find it:** Side panel > Computer Use tab > Task box > Start > Assistant steps (labels found in the code)
- **Needs:** A signed-in AGI Cloud account, an approved site, and a page that makes failing requests.
