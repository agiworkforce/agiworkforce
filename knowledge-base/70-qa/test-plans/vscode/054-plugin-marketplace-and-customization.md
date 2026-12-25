---
id: "PLAN-vscode-054"
type: "test-plan"
title: "VS Code · 54. Plugin marketplace and customization"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "54"
---
# VS Code · 54. Plugin marketplace and customization

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S54.01 Unified Customize destination.

- **Expected:** One Customize destination gathers skills, connectors and plugins.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:470; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:793; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:1013
- **Where to find it:** not found in the code. No 'Customize' wording exists anywhere in apps/extension-vscode (searched case-insensitively). Skills, Connectors and Plugins are separate rows in the sidebar More menu (apps/extension-vscode/src/features/surfaces/surfaceMenu.ts), and Connectors is not in the Settings nav. The closest single place is Settings > Integrations, which holds Plugins and Skills but not Connectors.
- **Needs:** the AGI CLI connected to this window

## S54.02 Plugins tab.

- **Expected:** A Plugins section lists available and installed plugins.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:483
- **Where to find it:** More > Plugins (labels found in the code)
- **Needs:** the AGI CLI connected to this window; an installed plugin to see rows (otherwise it reads 'No plugins are installed yet')

## S54.03 Skills tab.

- **Expected:** A Skills section sits beside plugins in the customization area.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:283
- **Where to find it:** More > Skills (the Skills row sits directly above Plugins) (labels found in the code)
- **Needs:** the AGI CLI connected to this window

## S54.14 Included Skills.

- **Expected:** A plugin shows the skills it includes, and they become usable when installed.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:456
- **Where to find it:** More > Plugins, then read the Skills: line under an installed plugin; then More > Skills (labels found in the code)
- **Needs:** an installed plugin that includes skills; the AGI CLI connected to this window

## S54.24 Enable/disable.

- **Expected:** A user can turn an installed plugin off and on without uninstalling it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:483
- **Where to find it:** More > Plugins > click the installed plugin row > Turn off (or Turn on) (labels found in the code)
- **Needs:** an installed plugin; the AGI CLI connected to this window
