---
id: "PLAN-vscode-084"
type: "test-plan"
title: "VS Code · 84. General and appearance settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "84"
---
# VS Code · 84. General and appearance settings

4 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S84.10 Default model.

- **Expected:** The user can set a default model that new conversations start with.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:1219; apps/extension-vscode/src/core/commandSetup.ts:1302
- **Where to find it:** Settings (gear icon, title "Open Settings", in the title bar of the AGI Code view) > General > Model preference > Choose. Also the command "AGI Code: Select Model". (labels found in the code)

## S84.11 Default effort.

- **Expected:** The user can set a default reasoning effort used for new turns.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:1428; apps/extension-vscode/src/features/settings/SettingsPanel.ts:363
- **Where to find it:** Settings (gear icon, title "Open Settings") > General > Reasoning effort. Also the slash command /effort in the composer. (labels found in the code)

## S84.12 Default mode.

- **Expected:** The user can choose the default mode new conversations start in (e.g. chat vs agent/work, ask vs auto).
- **Code:** done. Evidence present: apps/extension-vscode/package.json:1404; apps/extension-vscode/src/features/settings/SettingsPanel.ts:363
- **Where to find it:** Settings (gear icon, title "Open Settings") > General > Approval mode. (labels found in the code)

## S84.15 Keyboard shortcuts.

- **Expected:** Settings let the user view and customise (disable or rebind) keyboard shortcuts.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:1488; apps/extension-vscode/src/core/commandSetup.ts:1302
- **Where to find it:** More (ellipsis icon, title "More", at the top of the AGI Code panel) > Help > Keyboard shortcuts. The item opens VS Code's own Keyboard Shortcuts editor filtered to AGI Code. (labels found in the code)
