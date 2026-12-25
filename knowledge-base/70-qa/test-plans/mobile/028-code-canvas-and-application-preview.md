---
id: "PLAN-mobile-028"
type: "test-plan"
title: "Mobile · 28. Code Canvas and application preview"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "28"
---
# Mobile · 28. Code Canvas and application preview

4 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S28.10 HTML preview.

- **Expected:** HTML artifacts render as a live, interactive preview.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/SafeArtifactPreview.tsx:280; apps/mobile/src/features/chat/components/sandboxedArtifactHtml.ts:202
- **Where to find it:** Chat > tap an HTML artifact card (opens the full-screen artifact view) > tab "Preview" (labels found in the code)
- **Needs:** an HTML artifact in a chat (ask the assistant to make a small HTML page with a button if none exists)

## S28.16 Runtime-error overlay.

- **Expected:** Runtime errors in the preview appear as an overlay with a way to recover.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/SafeArtifactPreview.tsx:69 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1718
- **Where to find it:** Chat > tap an HTML artifact card > tab "Preview" > error box with "Retry" and "View source" buttons (labels found in the code)
- **Needs:** an HTML artifact that throws a JavaScript error (ask the assistant to make one on purpose)

## S28.24 Download source.

- **Expected:** The user can download the app's source code.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1339; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:228 (quoted code not found in the file now)
- **Where to find it:** Chat > tap an HTML artifact card > header icon "Download artifact" (down-arrow icon) > share sheet or "Download" choices (labels found in the code)
- **Needs:** an HTML artifact in a chat

## S28.27 Publish preview.

- **Expected:** The user can publish the app to a shareable preview link.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1324; apps/mobile/src/features/chat/services/artifactPublishing.ts:13 (quoted code not found in the file now)
- **Where to find it:** Chat > "Cloud" mode (top mode toggle) > tap an HTML artifact card > header icon "Publish artifact to a public link" (globe icon) > alert "Publish to a public link?" > "Publish" (labels found in the code)
- **Needs:** a signed-in AGI Cloud account in Cloud mode (a Local-only device shows "Switch to AGI Cloud to publish"; a signed-out one shows "Sign in to AGI Cloud to publish")
