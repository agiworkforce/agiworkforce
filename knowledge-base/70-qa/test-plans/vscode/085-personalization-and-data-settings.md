---
id: "PLAN-vscode-085"
type: "test-plan"
title: "VS Code · 85. Personalization and data settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "85"
---
# VS Code · 85. Personalization and data settings

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S85.01 Profile details.

- **Expected:** The user can view and edit their account profile (name, photo, email) on the surface, and the change is saved to the account.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2384
- **Where to find it:** Command Palette > AGI Code: Account & Usage > AGI Cloud connected row > Edit your profile on Web (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S85.02 Custom instructions.

- **Expected:** The user can write custom instructions on the surface and they are applied to that surface's chats until changed or switched off.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1675; apps/extension-vscode/src/features/settings/SettingsPanel.ts:389; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2645 (quoted code not found in the file now)
- **Where to find it:** Command Palette > AGI Code: Open Settings > Instructions & editor > Custom instructions (labels found in the code)

## S85.05 Saved Memory.

- **Expected:** The user can see, add, edit and delete saved memories on the surface and turn memory on or off, and saved memories are used in that surface's chats.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1863 (quoted code not found in the file now); apps/extension-vscode/src/memory/accountMemoryStore.ts:219; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2645 (quoted code not found in the file now)
- **Where to find it:** Command Palette > AGI Code: Memory > List & remove facts (also Add a memory fact and Turn account memory on or off) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S85.14 Diagnostic-sharing choice.

- **Expected:** The user can choose whether crash reports and diagnostics are sent, and the choice is honoured.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1969
- **Where to find it:** not found in the code. No crash-report or diagnostic-sharing choice found: a search for "crash" in apps/extension-vscode/src found nothing. Nearest controls: the Telemetry card in Settings ("Share usage events", apps/extension-vscode/src/features/settings/settingsWebviewContent.ts), which covers usage events only, and the manual "AGI Code: Export Diagnostics" command (apps/extension-vscode/package.json), which creates a redacted report and is not a sharing choice. The cited line 1969 is the usage-events toggle, not crash reports.

## S85.17 Archived-chat management.

- **Expected:** The user can list archived chats, restore them, and delete them.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/trees/conversationTreeProvider.ts:283; apps/extension-vscode/src/features/trees/sessionPickers.ts:202; apps/extension-vscode/src/features/trees/sessionPickers.ts:255
- **Where to find it:** Command Palette > AGI Code: Archived Sessions (labels found in the code)
- **Needs:** a workspace with at least one archived chat
