---
id: "PLAN-web-033"
type: "test-plan"
title: "Web · 33. Generated Sites and published applications"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "33"
---
# Web · 33. Generated Sites and published applications

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S33.01 Generated-site dashboard.

- **Expected:** A dashboard lists the user's generated/published sites with their state and actions.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/PublishedArtifactsSection.tsx:38; apps/web/features/settings/sections/PublishedArtifactsSection.tsx:137 (quoted code not found in the file now); apps/web/features/settings/sections/PublishedArtifactsSection.tsx:584; apps/web/features/settings/services/conversation-data-service.ts:224 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Sites (labels found in the code)
- **Needs:** a published site (see S33.04)

## S33.04 Prompt-based creation.

- **Expected:** The user creates a site by prompting the assistant, then hosts the result.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2924; apps/web/features/chat/components/artifacts/publishArtifactClient.ts:88; apps/web/app/api/artifacts/publish/route.ts:42; apps/web/lib/services/published-artifact-service.ts:62
- **Where to find it:** Sidebar > Sites > Create (labels found in the code)
- **Needs:** a chat that runs on the cloud (not Local or BYOK); the Web panel refuses cloud publishing for Local, BYOK or unknown origins

## S33.07 Preview deployment.

- **Expected:** The site can be deployed to a shareable preview URL.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2924; apps/web/features/chat/components/artifacts/publishArtifactClient.ts:88; apps/web/app/api/artifacts/publish/route.ts:42; apps/web/app/shared-artifact/[token]/page.tsx:32
- **Where to find it:** not found in the code. No separate preview deployment or preview URL found; searched 'preview URL', 'preview link' and 'preview deployment' in apps/web/features/chat/components/artifacts, apps/web/features/sites, apps/web/app/shared-artifact and apps/web/lib/services/published-artifact-service.ts. The Publish link (S33.10) is the nearest match.

## S33.10 Public URL.

- **Expected:** The published site is reachable at a public URL.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2924; apps/web/app/api/artifacts/publish/route.ts:42; apps/web/app/shared-artifact/[token]/page.tsx:32; apps/web/app/shared-artifact/[token]/PublishedArtifactView.tsx:322
- **Where to find it:** Sidebar > Sites > open a site > Settings > URL > Copy link (labels found in the code)
- **Needs:** a published site (see S33.04) and a private browser window

## S33.12 Workspace-only access.

- **Expected:** The owner can restrict a site to members of their workspace.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:3056; apps/web/app/api/artifacts/publish/[token]/route.ts:106 (quoted code not found in the file now); apps/web/app/shared-artifact/[token]/page.tsx:31 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Sites > ⋯ on a site card > Sharing > Your workspace (labels found in the code)
- **Needs:** a workspace; a second member account is needed to check that members can open it

## S33.20 Model-call allowance for generated apps.

- **Expected:** Generated apps get an allowance of model calls through the product.
- **Code:** done. Evidence moved: apps/web/lib/services/artifact-runtime-service.ts:682; apps/web/lib/services/artifact-runtime-service.ts:698; apps/web/app/shared-artifact/[token]/PublishedArtifactView.tsx:124 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The allowance is checked on the server per request (managed usage reservation in artifact-runtime-service.ts) and has no screen; the message is the failure text for an unavailable model route, not an allowance counter.

## S33.23 Rollback.

- **Expected:** The owner can roll the live site back to an earlier version.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2652; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1235; apps/web/app/api/artifacts/publish/route.ts:42
- **Where to find it:** Sidebar > Sites > site name > Settings > Versions > Restore (labels found in the code)
- **Needs:** a published site with at least two publishes (republish it once after S33.04)

## S33.24 Unpublish.

- **Expected:** The owner can take the site offline (unpublish).
- **Code:** done. Evidence moved: apps/web/features/settings/sections/PublishedArtifactsSection.tsx:100 (quoted code not found in the file now); apps/web/app/api/artifacts/publish/[token]/route.ts:72
- **Where to find it:** Sidebar > Sites > ⋯ on a site card > Unpublish (labels found in the code)
- **Needs:** a test site you can unpublish; this cannot be undone

## S33.25 Duplicate/fork.

- **Expected:** The owner can duplicate/fork an app to keep working on a copy.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1476 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2509
- **Where to find it:** Chat > open an artifact in the side panel > More (⋯) > Duplicate (labels found in the code)
- **Needs:** a chat with an artifact

## S33.26 Download source.

- **Expected:** The owner can download the app's source.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2392; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1408
- **Where to find it:** Chat > open a text artifact in the side panel > Download > Download source (labels found in the code)
- **Needs:** a text or code artifact

## S33.28 Abuse reporting.

- **Expected:** A visitor can report an abusive published site.
- **Code:** done. Evidence moved: apps/web/app/shared-artifact/[token]/page.tsx:95; apps/web/app/copyright/report/ReportContentLink.tsx:16 (quoted code not found in the file now); apps/web/app/api/admin/takedown/route.ts:23
- **Where to find it:** Open a published site's public link > scroll to the bottom > Report infringement or impersonation (labels found in the code)

## S33.29 Content moderation.

- **Expected:** Published sites are subject to content moderation (review/takedown).
- **Code:** done. Evidence moved: apps/web/app/api/artifacts/publish/route.ts:65 (quoted code not found in the file now); apps/web/app/api/artifacts/publish/route.ts:220 (quoted code not found in the file now); apps/web/app/api/artifacts/publish/route.ts:372 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The rename path that reaches this check was not traced end to end; the refusal text is confirmed in the route, and review and takedown for a published page are operator-side only.
- **Needs:** a test site; do not use real or offensive content beyond what the policy check needs

## S33.30 Deletion of app and associated data.

- **Expected:** Deleting an app removes it and its associated data.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/PublishedArtifactsSection.tsx:100 (quoted code not found in the file now); apps/web/app/api/artifacts/publish/[token]/route.ts:72; apps/web/db/neon/0257_file_versions_and_lineage.sql:56; apps/web/app/api/chat/conversations/[id]/route.ts:545
- **Where to find it:** Sidebar > Sites > ⋯ on a site card > Unpublish (labels found in the code)
- **Needs:** a test site you can unpublish; this cannot be undone
