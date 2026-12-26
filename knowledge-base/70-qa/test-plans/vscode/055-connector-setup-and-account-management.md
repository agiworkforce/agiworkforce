---
id: "PLAN-vscode-055"
type: "test-plan"
title: "VS Code · 55. Connector setup and account management"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "55"
---
# VS Code · 55. Connector setup and account management

3 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S55.06 Read/write capability explanation.

- **Expected:** Before connecting, the user sees in plain language what the connector can read and what it can change.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/connectors/connectorPresentation.ts:51
- **Where to find it:** Sidebar "More" button (icon only, tooltip "More") > Customize > Connectors, then select a connector row. Or Command Palette > AGI Code: Show Connectors. (labels found in the code)
- **Needs:** a signed-in AGI Cloud account; a connector that is listed but not connected yet (its scopes must come from the server)

## S55.17 Granted-scope display.

- **Expected:** After connecting, the user can see which scopes/permissions were actually granted.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2665; apps/extension-vscode/src/features/connectors/connectorPresentation.ts:62; apps/extension-vscode/src/features/connectors/connectorsClient.ts:33
- **Where to find it:** Sidebar "More" button (icon only, tooltip "More") > Customize > Connectors, then select a connected connector row. Or Command Palette > AGI Code: Show Connectors. (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one connector connected on the web app; a connector that has scopes

## S55.18 Connection health.

- **Expected:** Each connector shows whether it is healthy, needs reauthorization or is not responding.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2665; apps/extension-vscode/src/features/connectors/connectorPresentation.ts:11; apps/extension-vscode/src/features/connectors/connectorPresentation.ts:40; apps/extension-vscode/src/features/connectors/connectorsClient.ts:33
- **Where to find it:** Sidebar "More" button (icon only, tooltip "More") > Customize > Connectors. Each connector row shows its health in the row description, after the connector name. (labels found in the code)
- **Needs:** a signed-in AGI Cloud account; a connector in a "needs reauthorization" or "not responding" state to see those states (they come from the server and are hard to make on demand)
