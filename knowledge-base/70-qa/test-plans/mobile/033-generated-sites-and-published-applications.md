---
id: "PLAN-mobile-033"
type: "test-plan"
title: "Mobile · 33. Generated Sites and published applications"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "33"
---
# Mobile · 33. Generated Sites and published applications

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S33.04 Prompt-based creation.

- **Expected:** The user creates a site by prompting the assistant, then hosts the result.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1324; apps/mobile/src/features/chat/services/artifactPublishing.ts:13 (quoted code not found in the file now)
- **Where to find it:** Chat > ask the assistant for a small web page > open the page it makes > tap the globe icon 'Publish artifact to a public link' in the top bar (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S33.07 Preview deployment.

- **Expected:** The site can be deployed to a shareable preview URL.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1324; apps/mobile/src/features/chat/services/artifactPublishing.ts:13 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No separate preview deployment was found. The only publish action creates a shared link (shareUrl in apps/mobile/src/features/chat/services/artifactPublishing.ts); 'Preview' in ArtifactFullScreen.tsx is an in-app view, not a shareable URL. Searched rg -i 'preview|deploy' in ArtifactFullScreen.tsx and artifactPublishing.ts, and rg -i 'deploy' across apps/mobile/src.
- **Needs:** a signed-in AGI Cloud account

## S33.10 Public URL.

- **Expected:** The published site is reachable at a public URL.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:605 (quoted code not found in the file now); apps/mobile/src/features/chat/services/artifactPublishing.ts:13 (quoted code not found in the file now)
- **Where to find it:** Artifact screen > globe icon 'Publish artifact to a public link' > 'Publish' > 'Open in Safari' (iPhone) or 'Open in browser' (Android) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S33.23 Rollback.

- **Expected:** The owner can roll the live site back to an earlier version.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1517; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:756
- **Where to find it:** not found in the code. No control to roll a live published site back was found. The nearest control is 'Restore version N' with 'Version history' (ArtifactFullScreen.tsx and ArtifactVersionHistorySheet.tsx), but restoreArtifactVersion in apps/mobile/src/features/artifacts/store.ts only changes the local artifact and queues an artifact sync; it does not republish the live site. Searched rg -i 'rollback|roll back|rolled back' in apps/mobile/src and found only test comments.
- **Needs:** a signed-in AGI Cloud account

## S33.26 Download source.

- **Expected:** The owner can download the app's source.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/utils/artifactExport.ts:100 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1339
- **Where to find it:** Artifact screen > download icon 'Download artifact' (top bar) (labels found in the code)
