---
id: "PLAN-mobile-058"
type: "test-plan"
title: "Mobile · 58. MCP and interactive extension products"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "58"
---
# Mobile · 58. MCP and interactive extension products

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S58.01 MCP server list.

- **Expected:** The user can see a list of the MCP servers configured for their account or workspace.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/index.tsx:757 (quoted code not found in the file now); apps/mobile/services/connectors.ts:61 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Connectors (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with Connectors access (tier-dependent) and at least one connector or custom MCP server added

## S58.03 Add remote server.

- **Expected:** The user can add a remote MCP server by URL (with optional credentials) and it becomes available to the assistant.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/index.tsx:981; apps/mobile/src/features/settings/cloud-connectors/AddCustomConnectorModal.tsx:109; apps/mobile/services/connectors.ts:183
- **Where to find it:** Settings > Customize > Connectors > Add custom MCP (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with Connectors access, and a remote MCP server HTTPS URL to test with

## S58.06 Credential configuration.

- **Expected:** The user can supply credentials (token or OAuth sign-in) for an MCP server and they are stored securely.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/index.tsx:981; apps/mobile/src/features/settings/cloud-connectors/AddCustomConnectorModal.tsx:109; apps/mobile/services/connectors.ts:183
- **Where to find it:** Settings > Customize > Connectors > Add custom MCP (Auth token field); for a listed connector, Settings > Customize > Connectors > [connector name] > Connect (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with Connectors access, and a valid token or API key or an outside account to sign in to

## S58.08 Tool discovery.

- **Expected:** Connecting an MCP server discovers its tools and the user can see them.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:388; apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:1030
- **Where to find it:** Settings > Customize > Connectors > [a connected connector] > Tool permissions (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with Connectors access and a connected MCP server or connector

## S58.12 Server health and logs.

- **Expected:** Each server shows its health and the user can read recent logs or call history.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:1164
- **Where to find it:** Settings > Customize > Connectors > [a connected connector] > Connection health (then Recent calls below it) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with Connectors access, a connected connector, and ideally a few tool calls made in chat first
