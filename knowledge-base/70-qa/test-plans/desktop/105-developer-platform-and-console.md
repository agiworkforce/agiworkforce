---
id: "PLAN-desktop-105"
type: "test-plan"
title: "Desktop · 105. Developer platform and console"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "105"
---
# Desktop · 105. Developer platform and console

18 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S105.01 Developer organization/project creation.

- **Expected:** A developer can create an organization and projects that scope API keys, usage and limits.
- **Code:** done. Evidence present: apps/web/features/developers/components/ProjectsPanel.tsx:153; apps/web/features/developers/components/ProjectsPanel.tsx:97; apps/web/lib/developer-api/project-spend.ts:27; apps/web/app/api/llm/v1/chat/completions/lib/auth-gate.ts:291; apps/web/app/api/llm/v1/audio/transcriptions/route.ts:302; apps/web/lib/services/managed-usage-request-service.ts:699
- **Where to find it:** Type /developers after the site address (no menu link found) > Projects > New project (labels found in the code)
- **Needs:** a paid account with API access (other plans get no keys)

## S105.02 API-key management.

- **Expected:** A developer can create scoped API keys (with expiry), see them masked with last-used time, and revoke them.
- **Code:** done. Evidence present: apps/web/features/settings/components/Settings/ApiKeys.tsx:416; apps/web/features/settings/components/Settings/ApiKeys.tsx:389; apps/web/app/api/settings/api-keys/route.ts:35; apps/web/features/settings/components/Settings/ApiKeys.tsx:272
- **Where to find it:** Settings > Account > API keys > New Key (labels found in the code)
- **Needs:** a plan with API access (other plans see an upgrade message instead of the form)

## S105.03 Service-account management.

- **Expected:** A workspace admin can create non-human service identities with scoped keys, list them and disable or revoke them.
- **Code:** done. Evidence present: apps/web/app/workspace/identity/page.tsx:17; apps/web/features/workspace-console/components/WorkspaceServicePrincipals.tsx:82; apps/web/app/api/settings/organization/admin-api-keys/route.ts:298
- **Where to find it:** Settings > Workspace > Workspace administration > Audit (Workspace API keys) and Identity (Service principals) (labels found in the code)
- **Needs:** a workspace owner or admin on a Team or Enterprise plan (the create form shows only for accounts that can manage keys)

## S105.04 Model catalog.

- **Expected:** Developers can browse the models their key can call, with capabilities and context size.
- **Code:** done. Evidence moved: apps/web/features/developers/components/DeveloperConsolePage.tsx:38; apps/web/shared/components/layout/AccountMenuItems.tsx:117 (quoted code not found in the file now)
- **Where to find it:** Developer console (/developers) > Reference > Models (labels found in the code)
- **Needs:** a signed-in account

## S105.12 Prompt templates.

- **Expected:** Developers can save reusable prompt templates (with arguments) and invoke them.
- **Code:** done. Evidence present: apps/web/features/settings/components/CloudSettingsSync.tsx:210; apps/web/features/settings/components/CloudSettingsSync.tsx:224; apps/web/features/settings/components/CloudSettingsSync.tsx:303; apps/web/features/settings/lib/custom-commands-namespace.ts:52
- **Where to find it:** Settings > General > Custom commands > New command (labels found in the code)
- **Needs:** a signed-in account (commands sync to the account)

## S105.18 Usage and cost dashboards.

- **Expected:** Developers can see usage and cost over time, broken down by model.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/UsageSection.tsx:1451; apps/web/features/settings/sections/UsageSection.tsx:218 (quoted code not found in the file now); apps/web/app/api/usage/history/route.ts:63
- **Where to find it:** Settings > Usage > Where your usage went (labels found in the code)
- **Needs:** a paid plan (the history section is hidden on the Free plan)

## S105.19 Rate-limit inspection.

- **Expected:** Developers can see their rate limits and how close they are to them.
- **Code:** done. Evidence present: apps/web/features/developers/components/RateLimitsPanel.tsx:27; apps/web/lib/developer-api/rate-limit-summary.ts:18; apps/web/features/developers/components/RequestPlayground.tsx:210
- **Where to find it:** Developer console (/developers) > Rate limits (labels found in the code)
- **Needs:** an AGI API key and any HTTP client, to see the per-response headers

## S105.20 Budget controls.

- **Expected:** An owner can set a spend cap that the API enforces.
- **Code:** done. Evidence moved: apps/web/features/workspace-console/components/WorkspaceUsageAnalytics.tsx:377; apps/web/features/workspace-console/components/WorkspaceSpendLimit.tsx:60 (quoted code not found in the file now); apps/web/app/api/settings/organization/spend-limit/route.ts:183
- **Where to find it:** Settings > Workspace > Workspace administration > Usage (Monthly spend limit); personal cap at Settings > Usage > Monthly spend limit (labels found in the code)
- **Needs:** a workspace owner or admin account for the workspace cap; a paid plan for the personal cap

## S105.21 Webhook configuration.

- **Expected:** Developers can register a webhook endpoint and choose which events it receives.
- **Code:** done. Evidence moved: apps/web/features/developers/components/WebhooksPanel.tsx:916; apps/web/app/api/developers/webhooks/route.ts:59; apps/web/lib/developer-api/webhook-signature.ts:15; apps/web/lib/services/developer-webhook-service.ts:119; apps/web/lib/services/developer-webhook-service.ts:420 (quoted code not found in the file now); apps/web/lib/services/developer-webhook-service.ts:339
- **Where to find it:** Developer console (/developers) > Webhooks > Add endpoint (labels found in the code)
- **Needs:** a paid account with API access, and an HTTPS address you control to receive events

## S105.22 Webhook event history.

- **Expected:** Developers can see a history of webhook deliveries with status and can redeliver.
- **Code:** done. Evidence present: apps/web/features/developers/components/WebhooksPanel.tsx:385; apps/web/features/developers/components/WebhooksPanel.tsx:404; apps/web/app/api/developers/webhooks/[endpointId]/deliveries/route.ts:25; apps/web/app/api/developers/webhooks/[endpointId]/deliveries/[deliveryId]/redeliver/route.ts:29; apps/web/lib/services/developer-webhook-service.ts:389
- **Where to find it:** Developer console (/developers) > Webhooks > endpoint row > Deliveries (labels found in the code)
- **Needs:** a registered endpoint that can receive HTTPS requests

## S105.23 SDK documentation.

- **Expected:** There is documentation for official client SDKs.
- **Code:** done. Evidence present: apps/web/app/api-docs/page.tsx:215; apps/web/app/api-docs/page.tsx:234; apps/web/app/api-docs/page.tsx:243
- **Where to find it:** API (site menu, apps/web/features/marketing/components/system/nav.ts) > SDKs. (labels found in the code)

## S105.24 API reference.

- **Expected:** A published API reference documents every public endpoint, credential and scope.
- **Code:** done. Evidence present: apps/web/app/api-docs/page.tsx:388; apps/web/app/api/llm/v1/models/route.ts:225
- **Where to find it:** API docs page > Reference. > OpenAPI bundle (labels found in the code)

## S105.25 Integration examples.

- **Expected:** Docs include copyable integration examples (curl, Python, TypeScript).
- **Code:** done. Evidence present: apps/web/app/api-docs/page.tsx:62; apps/web/app/api/llm/v1/models/route.ts:225
- **Where to find it:** API docs page > code tabs curl, Python, TypeScript (labels found in the code)

## S105.26 Migration guides.

- **Expected:** Developers get migration guides for API/model changes and from other providers.
- **Code:** done. Evidence moved: apps/web/app/api-docs/page.tsx:290 (quoted code not found in the file now); apps/web/app/api-docs/page.tsx:292; apps/web/app/api-docs/page.tsx:311; apps/web/app/api-docs/page.tsx:329
- **Where to find it:** API docs page > Moving to the gateway. > From the OpenAI API / From the Anthropic API / Between models (labels found in the code)

## S105.27 Deprecation notices.

- **Expected:** Developers are told ahead of time when a model or API is deprecated.
- **Code:** done. Evidence moved: apps/web/app/api-docs/page.tsx:352 (quoted code not found in the file now); apps/web/app/api-docs/page.tsx:358
- **Where to find it:** API docs page > Deprecations. ; model cards on Developer console > Reference > Models (labels found in the code)

## S105.28 Developer support.

- **Expected:** Developers have a support channel (tickets or contact) reachable from the product.
- **Code:** done. Evidence moved: apps/web/app/support/page.tsx:105; apps/web/features/support/lib/ticket-client.ts:1 (quoted code not found in the file now)
- **Where to find it:** Settings > Help > Contact support, then Settings > Help > Your support tickets > Raise ticket (labels found in the code)
- **Needs:** a signed-in account

## S105.29 Custom app/Plugin testing.

- **Expected:** A developer can load an unpublished custom plugin into their own account to try it.
- **Code:** done. Evidence moved: packages/ui/ui/src/directory/DirectoryPanel.tsx:1031; apps/web/features/directory/hooks/useDirectoryAdapter.ts:1193 (quoted code not found in the file now); apps/web/app/api/plugins/uploads/route.ts:32
- **Where to find it:** Settings > Plugins > Add > Upload plugin (labels found in the code)
- **Needs:** a plugin .zip file with a skills folder (a manifest folder is optional)

## S105.30 Publishing workflow.

- **Expected:** A developer can submit a plugin/app for review and publish versions to users.
- **Code:** done. Evidence present: apps/web/app/api/plugins/submissions/route.ts:49; apps/web/lib/services/plugin-submission-service.ts:169; apps/web/app/api/admin/plugin-submissions/[id]/route.ts:79; apps/web/features/admin/pages/PluginModerationPage.tsx:804; apps/web/features/directory/services/plugins-directory.ts:1320
- **Where to find it:** Settings > Plugins > open your plugin > Submit to the directory (labels found in the code)
- **Needs:** a plugin you created; an admin must approve it in the plugin moderation page before it is listed
