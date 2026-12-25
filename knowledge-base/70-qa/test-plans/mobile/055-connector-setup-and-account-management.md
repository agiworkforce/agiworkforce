---
id: "PLAN-mobile-055"
type: "test-plan"
title: "Mobile · 55. Connector setup and account management"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "55"
---
# Mobile · 55. Connector setup and account management

14 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S55.01 Connector directory.

- **Expected:** A signed-in user can browse a catalogue of connectors they could add, with each entry's name, publisher and state.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/index.tsx:53; apps/mobile/services/connectors.ts:198
- **Where to find it:** Settings > Customize > Connectors. The screen opens with the title Connectors and the line Connect your tools to AGI Cloud. Each card shows name and publisher. (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with connector access (the screen says Connectors are not available for this account otherwise)

## S55.02 Connector search.

- **Expected:** Typing in a connector search box narrows the catalogue by name, publisher, tools or description.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/index.tsx:1219; apps/mobile/src/features/settings/cloud-connectors/index.tsx:750 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Connectors > Search connectors box at the bottom of the screen. (labels found in the code)
- **Needs:** none beyond the Connectors screen

## S55.03 Connector categories.

- **Expected:** The catalogue can be filtered by category (e.g. Productivity, Developer, Communication).
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/index.tsx:754; apps/mobile/src/features/settings/cloud-connectors/index.tsx:750 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Connectors > the row of filter chips under the Add custom MCP box (chips All, Connected, Custom, and category names). (labels found in the code)
- **Needs:** none beyond the Connectors screen; a category chip appears only when the directory has connectors in that category

## S55.04 Connector detail page.

- **Expected:** Selecting a connector opens a detail page with its description, publisher, sign-in requirement, tools and links.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:888; apps/mobile/app/(app)/connectors/[id].tsx:15
- **Where to find it:** Settings > Customize > Connectors > tap a connector card. The detail screen shows the name, By publisher, the description, the Sign-in row, What it can do, and the link rows. (labels found in the code)
- **Needs:** none beyond the Connectors screen

## S55.07 Connect action.

- **Expected:** A Connect action on a connector starts its real authorization or credential flow.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/index.tsx:517 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-connectors/index.tsx:676 (quoted code not found in the file now); apps/mobile/services/connectors.ts:149; packages/client/client-runtime/src/connectors/runtime.ts:264 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Connectors > tap a connector that is not connected > Connect. (labels found in the code)
- **Needs:** a connector that is not connected and is released (Coming soon connectors have no Connect button); for a real sign-in step, an outside account for that provider

## S55.08 OAuth authorization.

- **Expected:** Connecting an OAuth provider opens the provider consent page and stores the returned grant.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/index.tsx:517 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-connectors/index.tsx:676 (quoted code not found in the file now); apps/mobile/services/connectors.ts:149; packages/client/client-runtime/src/connectors/runtime.ts:264 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Connectors > tap a connector whose Sign-in row reads Account sign-in > Connect > Allow. (labels found in the code)
- **Needs:** an outside account for that provider (the account to approve the grant)

## S55.09 API-key authorization.

- **Expected:** A connector that needs an API key offers a form to enter it, stores it encrypted, and connects.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:1320; apps/mobile/services/connectors.ts:261
- **Where to find it:** Settings > Customize > Connectors > tap a connector whose Sign-in row reads API key > Connect > Allow > API key form. (labels found in the code)
- **Needs:** an API key for that provider

## S55.17 Granted-scope display.

- **Expected:** After connecting, the user can see which scopes/permissions were actually granted.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** Settings > Customize > Connectors > tap a connected connector > Connected to AGI Cloud > Granted access section. (labels found in the code)
- **Needs:** a connected connector (a connector that has granted permissions or scopes)

## S55.18 Connection health.

- **Expected:** Each connector shows whether it is healthy, needs reauthorization or is not responding.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:820; apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:968
- **Where to find it:** Settings > Customize > Connectors: the state text on each card. On a connector detail page: the Not responding box, Authorization expired, and the Connection health card. (labels found in the code)
- **Needs:** a connected connector; the not-responding and expired states depend on the provider and cannot be set up from the app

## S55.20 Reconnect/reauthorize.

- **Expected:** An expired or revoked connection offers a Reconnect action that re-runs authorization.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/index.tsx:430 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:626
- **Where to find it:** Settings > Customize > Connectors: a card at the top with a Reconnect button, or a connector detail page with Reauthorize (under Authorization expired). (labels found in the code)
- **Needs:** an account-sign-in (OAuth) connector whose grant has expired or been revoked, and an outside account for that provider

## S55.22 Disconnect.

- **Expected:** The user can disconnect a connector and it stops being available to the assistant.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:1180; apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:666; apps/mobile/services/connectors.ts:79 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Connectors > tap a connected connector > scroll to the bottom > Disconnect > Disconnect (in the alert). (labels found in the code)
- **Needs:** a connected connector you can reconnect afterwards

## S55.23 Revoke permission.

- **Expected:** Revoking removes the stored grant and asks the provider to revoke the token.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:1180; apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:666; apps/web/app/api/connectors/route.ts:880; apps/web/lib/connectors/oauth-access.ts:193 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No Revoke wording exists in the mobile connector screens or services/connectors.ts (searched rg -i revoke in apps/mobile/src/features/settings/cloud-connectors and services/connectors.ts). The nearest control is Disconnect, whose alert does not say the provider token is revoked; whether the provider is asked to revoke is not shown in mobile code.
- **Needs:** a connected connector, and an outside account for the provider to check the provider side

## S55.25 Folder or repository selection.

- **Expected:** The user limits a connector to chosen folders or repositories.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/index.tsx:676 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No folder or repository selection for a connector was found in apps/mobile (searched rg -i for repositor and folder in apps/mobile/src and app, filtered for connector, mcp, scope, github and drive). Only unrelated hits came back, such as GitHub repository URLs in the cloud code session sheet and src/features/settings/code/GitHubConnections.tsx, which was not checked as a connector control.

## S55.27 Write-action settings.

- **Expected:** The user controls whether a connector's write actions run automatically, need approval, or are blocked.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:513; apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:122
- **Where to find it:** Settings > Customize > Connectors > tap a connected connector > Tool permissions > Write and delete tools > tap a tool's Allow, Ask or Block choice. (labels found in the code)
- **Needs:** a connected connector that has write tools
