---
id: "PLAN-vscode-065"
type: "test-plan"
title: "VS Code · 65. Computer-use experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "65"
---
# VS Code · 65. Computer-use experience

1 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S65.12 Local-folder permission.

- **Expected:** The user grants the agent specific local folders and can revoke them.
- **Code:** done. Evidence present: apps/extension-vscode/src/extension.ts:353; apps/extension-vscode/src/integrations/localRuntimePool.ts:79; apps/cli/src/path_security.rs:648
- **Where to find it:** Command Palette (Cmd+Shift+P) > "AGI Code: Permissions" (or type "/permissions" in the chat box) > "Trusted folders" section > trash icon on a folder > "Stop Trusting" (labels found in the code)
- **Needs:** A paid or Free account that can sign in, a folder that is trusted in VS Code, and an AGI CLI that offers trusted folders (the "Trusted folders" section only appears when the CLI reports it)
