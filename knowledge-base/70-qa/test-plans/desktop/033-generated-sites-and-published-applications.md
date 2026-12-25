---
id: "PLAN-desktop-033"
type: "test-plan"
title: "Desktop · 33. Generated Sites and published applications"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "33"
---
# Desktop · 33. Generated Sites and published applications

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S33.01 Generated-site dashboard.

- **Expected:** A dashboard lists the user's generated/published sites with their state and actions.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/PublishedArtifactsSection.tsx:38; apps/web/features/settings/sections/PublishedArtifactsSection.tsx:137 (quoted code not found in the file now); apps/web/features/settings/sections/PublishedArtifactsSection.tsx:584; apps/web/features/settings/services/conversation-data-service.ts:224 (quoted code not found in the file now)
- **Where to find it:** Settings > Shared links > Published artifacts (labels found in the code)
- **Needs:** a signed-in account with at least one published artifact

## S33.04 Prompt-based creation.

- **Expected:** The user creates a site by prompting the assistant, then hosts the result.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2924; apps/web/features/chat/components/artifacts/publishArtifactClient.ts:88; apps/web/app/api/artifacts/publish/route.ts:42
- **Where to find it:** Chat > ask the assistant for a web page or app > artifact panel > Publish (labels found in the code)
- **Needs:** a signed-in account

## S33.07 Preview deployment.

- **Expected:** The site can be deployed to a shareable preview URL.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2924; apps/web/features/chat/components/artifacts/publishArtifactClient.ts:88; apps/web/app/api/artifacts/publish/route.ts:42; apps/web/app/shared-artifact/[token]/page.tsx:32
- **Where to find it:** Chat > artifact panel > Publish (labels found in the code)
- **Needs:** a signed-in account

## S33.10 Public URL.

- **Expected:** The published site is reachable at a public URL.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2924; apps/web/app/api/artifacts/publish/route.ts:42; apps/web/app/shared-artifact/[token]/page.tsx:32; apps/web/app/shared-artifact/[token]/PublishedArtifactView.tsx:322
- **Where to find it:** Chat > artifact panel > Publish, then Settings > Shared links > Published artifacts > Open (labels found in the code)
- **Needs:** a signed-in account and a private browser window

## S33.12 Workspace-only access.

- **Expected:** The owner can restrict a site to members of their workspace.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:3056; apps/web/app/api/artifacts/publish/[token]/route.ts:106 (quoted code not found in the file now); apps/web/app/shared-artifact/[token]/page.tsx:31 (quoted code not found in the file now)
- **Where to find it:** Chat > artifact panel > Publish > audience menu > Everyone in this workspace (labels found in the code)
- **Needs:** a workspace with a second member account

## S33.23 Rollback.

- **Expected:** The owner can roll the live site back to an earlier version.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2652; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1235; apps/web/app/api/artifacts/publish/route.ts:42
- **Where to find it:** Settings > Shared links > Published artifacts > History > Put live (labels found in the code)
- **Needs:** a published artifact with at least two published versions

## S33.24 Unpublish.

- **Expected:** The owner can take the site offline (unpublish).
- **Code:** done. Evidence moved: apps/web/features/settings/sections/PublishedArtifactsSection.tsx:100 (quoted code not found in the file now); apps/web/app/api/artifacts/publish/[token]/route.ts:72
- **Where to find it:** Settings > Shared links > Published artifacts > Unpublish (labels found in the code)
- **Needs:** a published artifact

## S33.25 Duplicate/fork.

- **Expected:** The owner can duplicate/fork an app to keep working on a copy.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1476 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2509
- **Where to find it:** Chat > artifact panel > menu > Duplicate (labels found in the code)

## S33.26 Download source.

- **Expected:** The owner can download the app's source.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2392; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1408
- **Where to find it:** Chat > artifact panel > Download > Download source (labels found in the code)

## S33.28 Abuse reporting.

- **Expected:** A visitor can report an abusive published site.
- **Code:** done. Evidence moved: apps/web/app/shared-artifact/[token]/page.tsx:95; apps/web/app/copyright/report/ReportContentLink.tsx:16 (quoted code not found in the file now); apps/web/app/api/admin/takedown/route.ts:23
- **Where to find it:** Open a published link (Settings > Shared links > Published artifacts > Open) > scroll to the bottom > Report infringement or impersonation (labels found in the code)
- **Needs:** a published link opened in a browser

## S33.29 Content moderation.

- **Expected:** Published sites are subject to content moderation (review/takedown).
- **Code:** done. Evidence moved: apps/web/app/api/artifacts/publish/route.ts:65 (quoted code not found in the file now); apps/web/app/api/artifacts/publish/route.ts:220 (quoted code not found in the file now); apps/web/app/api/artifacts/publish/route.ts:372 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The moderation check and its refusal message were found in the server routes (apps/web/app/api/artifacts/publish/route.ts), but no exact error text was confirmed, so the tester may not be able to trigger it.

## S33.30 Deletion of app and associated data.

- **Expected:** Deleting an app removes it and its associated data.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/PublishedArtifactsSection.tsx:100 (quoted code not found in the file now); apps/web/app/api/artifacts/publish/[token]/route.ts:72; apps/web/db/neon/0257_file_versions_and_lineage.sql:56; apps/web/app/api/chat/conversations/[id]/route.ts:545
- **Where to find it:** Settings > Shared links > Published artifacts > Unpublish > Unpublish artifact (labels found in the code)
- **Needs:** a published artifact with saved visitor data, if you want to see that data removed
