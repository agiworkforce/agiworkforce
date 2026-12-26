---
id: "PLAN-vscode-041"
type: "test-plan"
title: "VS Code · 41. Temporary and private experiences"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "41"
---
# VS Code · 41. Temporary and private experiences

4 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S41.14 Local-only conversation.

- **Expected:** The user can keep conversations only on their device, never uploaded to the account.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1627; apps/extension-vscode/src/features/trees/conversationTreeProvider.ts:105 (quoted code not found in the file now)
- **Where to find it:** AGI Code: Open Settings > Runtime > Where your data goes > Session history (labels found in the code)

## S41.18 Separate history, training, and retention controls.

- **Expected:** History, model training and data retention each have their own clearly separate control or statement.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1604; apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1612
- **Where to find it:** AGI Code: Open Settings > Runtime > Where your data goes (Session history, Memory, AGI Cloud rows; buttons Privacy settings and Memory) (labels found in the code)
- **Needs:** none to read the panel; a web browser for the "Privacy settings" button, which opens a Web page

## S41.19 Privacy-setting education.

- **Expected:** The product explains, in context, what each privacy setting does.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1596
- **Where to find it:** AGI Code: Open Settings > Runtime > Where your data goes (labels found in the code)

## S41.20 Per-feature processing-location disclosure.

- **Expected:** For each feature the product says where the data is processed (on device, AGI cloud, a named provider).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1596; apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1604
- **Where to find it:** AGI Code: Open Settings > Runtime > Where your data goes (labels found in the code)
