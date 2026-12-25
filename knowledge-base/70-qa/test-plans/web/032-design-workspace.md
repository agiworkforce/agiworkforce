---
id: "PLAN-web-032"
type: "test-plan"
title: "Web · 32. Design workspace"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "32"
---
# Web · 32. Design workspace

3 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S32.31 Export to HTML.

- **Expected:** The user can export the design as a standalone HTML file.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2388; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:745 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:5834 (quoted code not found in the file now)
- **Where to find it:** Open an artifact in the artifacts panel (title "Artifacts") > Download artifact (title "Download") > Download as HTML (labels found in the code)
- **Needs:** a Free account or a paid account, and a chat with an HTML artifact

## S32.33 Export to image or archive.

- **Expected:** The user can export the design as an image file or as a downloadable archive.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:745; apps/web/features/chat/utils/downloadArtifacts.ts:108; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2385; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1888; apps/web/features/chat/pages/WebChatPage.tsx:5834 (quoted code not found in the file now)
- **Where to find it:** Artifacts panel (title "Artifacts") > Download all (aria-label "Download all artifacts as zip") (labels found in the code)
- **Needs:** a Free account or a paid account, and a chat with two or more artifacts

## S32.34 Version comparison and restoration.

- **Expected:** The user can compare two versions of a design and restore an earlier one.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:994; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:3211; apps/web/features/chat/components/artifacts/ArtifactChangesView.tsx:53; apps/web/features/chat/components/artifacts/ArtifactChangesView.tsx:103; packages/ui/design-tokens/src/foundation.css:232; apps/web/shared/components/__tests__/theme-contrast.test.ts:385
- **Where to find it:** Open an artifact with more than one version > Previous version (aria-label "Previous version") or the version counter "Version N of M" (Version history) > More artifact actions > Show changes or Restore version (labels found in the code)
- **Needs:** a Free account or a paid account, and an artifact with at least two versions
