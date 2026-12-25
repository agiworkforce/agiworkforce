---
id: "PLAN-desktop-058"
type: "test-plan"
title: "Desktop · 58. MCP and interactive extension products"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "58"
---
# Desktop · 58. MCP and interactive extension products

19 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S58.01 MCP server list.

- **Expected:** The user can see a list of the MCP servers configured for their account or workspace.
- **Code:** done. Evidence moved: packages/ui/ui/src/directory/DirectoryPanel.tsx:955; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:343 (quoted code not found in the file now); apps/web/app/api/connectors/custom/route.ts:68
- **Where to find it:** Settings > Plugins > Connectors (the list shows the section heading "Your custom connectors" and the Installed and Popular sections). Also: Workspace console > MCP servers, which lists "Published MCP servers". (labels found in the code)
- **Needs:** a Free or paid account; a workspace admin account for the workspace MCP list

## S58.03 Add remote server.

- **Expected:** The user can add a remote MCP server by URL (with optional credentials) and it becomes available to the assistant.
- **Code:** done. Evidence present: apps/desktop/src/features/settings/DesktopCloudSettingsModal.tsx:979; apps/desktop/src/api/cloudConnectors.ts:242
- **Where to find it:** Settings > Plugins > Connectors > Add > Add custom connector (labels found in the code)
- **Needs:** a remote MCP server URL

## S58.06 Credential configuration.

- **Expected:** The user can supply credentials (token or OAuth sign-in) for an MCP server and they are stored securely.
- **Code:** done. Evidence present: apps/desktop/src/features/settings/DesktopCloudSettingsModal.tsx:1088; apps/desktop/src/features/settings/DesktopCloudSettingsModal.tsx:897; apps/desktop/src/services/desktopCloudConnectorInstall.ts:9; apps/desktop/src/api/cloudConnectors.ts:107
- **Where to find it:** Settings > Plugins > Connectors > Add > Add custom connector (token or OAuth client fields); for an API-key connector, Settings > Plugins > Connectors > [connector] > Test and save (labels found in the code)
- **Needs:** a token or an OAuth client from the server owner; a sign-in window is opened for OAuth

## S58.07 Connection test.

- **Expected:** The user can test the connection to an MCP server and see whether it succeeded.
- **Code:** done. Evidence moved: apps/web/app/api/connectors/custom/route.ts:130 (quoted code not found in the file now); apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx:179; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:786 (quoted code not found in the file now); apps/web/app/api/connectors/[connectorId]/capabilities/route.ts:31 (quoted code not found in the file now)
- **Where to find it:** Settings > Plugins > Connectors > [connector] > Test and save (labels found in the code)
- **Needs:** a key or token for the server, or an OAuth sign-in

## S58.08 Tool discovery.

- **Expected:** Connecting an MCP server discovers its tools and the user can see them.
- **Code:** done. Evidence moved: apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx (text found, layout changed); apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:786 (quoted code not found in the file now); apps/web/app/api/connectors/[connectorId]/capabilities/route.ts:31 (quoted code not found in the file now)
- **Where to find it:** Settings > Plugins > Connectors > [connected connector] > Tools (labels found in the code)
- **Needs:** a connected MCP server that has tools

## S58.09 Resource discovery.

- **Expected:** The product discovers an MCP server's resources and lets the user browse or attach them.
- **Code:** done. Evidence moved: apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx:227; apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx:233; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:786 (quoted code not found in the file now); apps/web/app/api/connectors/[connectorId]/capabilities/route.ts:31 (quoted code not found in the file now)
- **Where to find it:** Settings > Plugins > Connectors > [connected connector] > Resources (labels found in the code)
- **Needs:** a connected MCP server that offers resources

## S58.10 Prompt discovery where supported.

- **Expected:** Where a server offers prompts, the product lists them and lets the user run one.
- **Code:** done. Evidence moved: apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx:251; apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx:345; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:786 (quoted code not found in the file now); apps/web/app/api/connectors/[connectorId]/capabilities/route.ts:31 (quoted code not found in the file now)
- **Where to find it:** Settings > Plugins > Connectors > [connected connector] > Prompts (labels found in the code)
- **Needs:** a connected MCP server that offers prompts

## S58.11 Server capability inspector.

- **Expected:** The user can inspect a server's capabilities (protocol, tools, resources, prompts, extensions).
- **Code:** done. Evidence moved: apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx:114 (quoted code not found in the file now); apps/web/app/api/connectors/[connectorId]/capabilities/route.ts:83; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:786 (quoted code not found in the file now)
- **Where to find it:** Settings > Plugins > Connectors > [connected connector] (labels found in the code)
- **Needs:** a connected MCP server

## S58.12 Server health and logs.

- **Expected:** Each server shows its health and the user can read recent logs or call history.
- **Code:** done. Evidence present: apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:1259; apps/web/features/connectors/components/ToolPermissionsPanel.tsx:377; apps/web/app/api/connectors/calls/route.ts:26
- **Where to find it:** Settings > Plugins > Connectors > Connector health; and Settings > Plugins > Connectors > [connector] > Tool permissions > Recent calls (labels found in the code)
- **Needs:** a connected server that has been called for the log to show entries

## S58.13 Enable/disable server.

- **Expected:** The user can disable a configured server without removing it, and re-enable it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerPluginsMenu.tsx:166; apps/web/app/api/settings/organization/mcp/route.ts:257
- **Where to find it:** Chat > composer + menu > Connectors > toggle a connector row (some labels not found in the code; trust the screen)
- **Needs:** at least one connected connector

## S58.15 Organization-approved server catalog.

- **Expected:** An organization admin maintains a catalog of approved MCP servers that members can use.
- **Code:** done. Evidence present: apps/web/app/workspace/mcp/page.tsx:17; apps/web/features/workspace-console/components/WorkspaceMcpServers.tsx:34; apps/web/app/api/settings/organization/mcp/route.ts:131
- **Where to find it:** Workspace console > MCP servers (the approved list uses Publish to everyone, Unpublish and Retire for everyone) (labels found in the code)
- **Needs:** a workspace admin account and a second member account to see the result

## S58.17 Interactive MCP app panel.

- **Expected:** A tool result that ships an MCP App renders as an interactive panel inside the chat.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:48; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2983; apps/web/features/chat/components/messages/cards/McpAppCard.tsx:433
- **Where to find it:** Chat > a reply that shows a connected app card (it appears after the assistant uses an MCP tool that ships an app) (labels found in the code)
- **Needs:** a connected MCP server that ships an app UI

## S58.18 Embedded app initialization.

- **Expected:** The host initializes the embedded app with the standard handshake before it runs.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:48; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2983; apps/web/features/chat/components/messages/cards/McpAppCard.tsx:268; apps/web/features/chat/components/messages/cards/McpAppCard.tsx:371
- **Where to find it:** no screen of its own. The handshake is not visible; only the success or failure of the card is.
- **Needs:** a connected MCP app

## S58.19 Host-to-widget state.

- **Expected:** The host passes the tool input, result and host context (theme, display mode) to the widget.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:48; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2983; apps/web/features/chat/components/messages/cards/McpAppCard.tsx:221 (quoted code not found in the file now); apps/web/features/chat/components/messages/cards/McpAppCard.tsx:274
- **Where to find it:** no screen of its own. Theme and display mode were not confirmed visually.
- **Needs:** a connected MCP app

## S58.20 Widget-to-host actions.

- **Expected:** The widget can call server tools and read resources through the host, with approval for tool calls.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:48; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2983; apps/web/features/chat/components/messages/cards/McpAppCard.tsx:283; apps/web/features/chat/components/messages/cards/McpAppCard.tsx:455
- **Where to find it:** Chat > app card > approval prompt (This App wants to run [tool name]) > Allow once or Deny (labels found in the code)
- **Needs:** a connected MCP app that asks for a tool call

## S58.21 Widget resizing.

- **Expected:** The widget can request a new height and the host resizes it within limits.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:48; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2983; apps/web/features/chat/components/messages/cards/McpAppCard.tsx:329
- **Where to find it:** no screen of its own. The size limits were not confirmed on screen.
- **Needs:** a connected MCP app that asks to resize

## S58.22 Widget authentication.

- **Expected:** The widget acts as the signed-in user without handling credentials itself.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:48; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2983; apps/web/features/chat/components/messages/cards/McpAppCard.tsx:54 (quoted code not found in the file now); apps/web/app/api/connectors/[connectorId]/mcp/route.ts:69 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Credentials are handled by the server route apps/web/app/api/connectors/[connectorId]/mcp/route.ts, not by the card.
- **Needs:** a signed-in account and a connected MCP app

## S58.23 Viewer-specific authorization.

- **Expected:** An app's payload and actions are authorized for the viewing user only.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:48; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2983; apps/web/app/api/mcp-apps/payload/[payloadId]/route.ts:24; apps/web/lib/connectors/mcp-state-store.ts:78
- **Where to find it:** no screen of its own. The payload route is apps/web/app/api/mcp-apps/payload/[payloadId]/route.ts; the viewer check was not traced fully.
- **Needs:** a second account in the same workspace

## S58.28 Schema/version compatibility diagnostics.

- **Expected:** The product reports protocol/schema version mismatches or partial compatibility for a server.
- **Code:** done. Evidence moved: apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx:114 (quoted code not found in the file now); apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx:365; apps/web/app/api/connectors/[connectorId]/capabilities/route.ts:117
- **Where to find it:** Settings > Plugins > Connectors > [connected connector] > the Protocol row in the capabilities panel (labels found in the code)
- **Needs:** a connected MCP server that has a version or schema mismatch, if one is available
