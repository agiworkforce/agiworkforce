---
id: "PLAN-vscode-058"
type: "test-plan"
title: "VS Code · 58. MCP and interactive extension products"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "58"
---
# VS Code · 58. MCP and interactive extension products

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S58.01 MCP server list.

- **Expected:** The user can see a list of the MCP servers configured for their account or workspace.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/surfaceMenu.ts:167; apps/extension-vscode/src/integrations/localRuntimeClient.ts:2182
- **Where to find it:** Chat panel > More (the "..." button in the panel header) > Customize > MCP servers. Or Command Palette > AGI Code: Show MCP Servers (labels found in the code)
- **Needs:** Signed in, with the AGI CLI available. At least one MCP server configured helps; none shows the empty message.

## S58.07 Connection test.

- **Expected:** The user can test the connection to an MCP server and see whether it succeeded.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:827; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:721
- **Where to find it:** Chat panel > More > Customize > MCP servers > click a server row > Test connection (labels found in the code)
- **Needs:** A configured MCP server. A user-added server is needed for the row to offer actions when its status is not blocked or off.

## S58.08 Tool discovery.

- **Expected:** Connecting an MCP server discovers its tools and the user can see them.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:818; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:670
- **Where to find it:** Chat panel > More > Customize > MCP servers > click a server row > Show tools (labels found in the code)
- **Needs:** A configured MCP server that connects, so its tools can be listed.

## S58.11 Server capability inspector.

- **Expected:** The user can inspect a server's capabilities (protocol, tools, resources, prompts, extensions).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:809; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:750; apps/extension-vscode/src/features/surfaces/mcpServerDetails.ts:42; apps/extension-vscode/src/features/surfaces/mcpServerDetails.ts:47; apps/extension-vscode/src/integrations/localRuntimeClient.ts:1713
- **Where to find it:** Chat panel > More > Customize > MCP servers > click a server row > Server details (labels found in the code)
- **Needs:** A configured MCP server that is not blocked or off, so the details action appears.

## S58.12 Server health and logs.

- **Expected:** Each server shows its health and the user can read recent logs or call history.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/mcpServerDetails.ts:37; apps/extension-vscode/src/features/surfaces/mcpServerDetails.ts:40; apps/extension-vscode/src/features/surfaces/mcpServerDetails.ts:62; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:809
- **Where to find it:** Chat panel > More > Customize > MCP servers > click a server row > Server details (labels found in the code)
- **Needs:** A configured MCP server that is not blocked or off.

## S58.14 Per-Project server configuration.

- **Expected:** MCP servers can be configured per project so they load only in that project.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/surfaceMenu.ts:167; apps/extension-vscode/src/integrations/localRuntimeClient.ts:2182; apps/extension-vscode/src/integrations/localRuntimeClient.ts:794
- **Where to find it:** AGI Code: Show MCP Servers (Chat panel > More > Customize > MCP servers), then read the row description ending in "project"; Settings > MCP servers shows "From this workspace" (labels found in the code)
- **Needs:** A workspace with a project-scoped MCP server already configured outside the extension, since the extension cannot create one.
