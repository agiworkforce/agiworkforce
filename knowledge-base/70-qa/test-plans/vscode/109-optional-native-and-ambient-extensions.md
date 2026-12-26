---
id: "PLAN-vscode-109"
type: "test-plan"
title: "VS Code · 109. Optional native and ambient extensions"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "109"
---
# VS Code · 109. Optional native and ambient extensions

2 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S109.04 Desktop companion.

- **Expected:** A desktop companion pairs with the user's phone so desktop work can be started, watched or approved from the phone.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/remote-control/remoteControlService.ts:236; apps/extension-vscode/src/features/remote-control/remoteControlService.ts:418
- **Where to find it:** Command Palette (Cmd+Shift+P) > AGI Code: Remote Control, or /remote-control in the chat. Today both only show the note "Remote Control is coming soon."; no phone can be paired. (labels found in the code)

## S109.22 Local runtime health.

- **Expected:** The app shows whether the local model runtime is running and healthy, with errors when it is not.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2060; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:7017
- **Where to find it:** Chat panel > model button (shows Auto) > On this device group. Ollama and LM Studio status rows appear in that group. (some labels not found in the code; trust the screen)
- **Needs:** Ollama or LM Studio installed on this computer (to see the running state); with neither installed, the not-running row still appears
