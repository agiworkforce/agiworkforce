---
id: "PLAN-mobile-026"
type: "test-plan"
title: "Mobile · 26. Artifact container and panel"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "26"
---
# Mobile · 26. Artifact container and panel

20 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S26.01 Artifact launch card inside chat.

- **Expected:** An assistant reply that produces an artifact shows a card in the transcript; activating it opens that artifact.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:2807; apps/mobile/src/features/chat/components/MessageBubble.tsx:1388; apps/mobile/src/features/chat/components/InlineArtifactCard.tsx:154 (quoted code not found in the file now)
- **Where to find it:** Chat > open a reply that writes an artifact > tap the card under that reply (it shows the artifact title and type in capitals) (labels found in the code)
- **Needs:** an account that can chat

## S26.02 Artifact title.

- **Expected:** The artifact's title is shown on its card and in the viewer, with a fallback when the artifact has none.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/InlineArtifactCard.tsx:153 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:310 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:1240
- **Where to find it:** Chat > tap an artifact card > read the title at the top of the viewer (it reads 'title · TYPE') (labels found in the code)
- **Needs:** an artifact with a name and one without (for example a diagram or web page without a title)

## S26.03 Artifact type.

- **Expected:** The artifact's kind (HTML, React, diagram, document, code, spreadsheet...) is shown on its card and in the viewer.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/InlineArtifactCard.tsx:192 (quoted code not found in the file now); apps/mobile/src/features/chat/components/InlineArtifactCard.tsx:221
- **Where to find it:** Chat > tap an artifact card > read the capital-letter type word in the viewer header; the card shows the same word under its title (labels found in the code)
- **Needs:** artifacts of two different kinds

## S26.04 Artifact status.

- **Expected:** The artifact shows its lifecycle state: being written, finished, stopped before it finished, or failed.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/StreamingArtifactCard.tsx:65
- **Where to find it:** Chat > send a request that makes an artifact > while the reply is still writing, the card shows 'Writing…'; a stopped or failed write shows 'Stopped' or 'Failed' on the card (labels found in the code)
- **Needs:** a model reply long enough to watch while it writes

## S26.05 Open artifact.

- **Expected:** User can open an artifact from the chat or from an artifact list into a view that shows its content.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/InlineArtifactCard.tsx:154 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:1388; apps/mobile/src/features/artifacts/index.tsx:166; apps/mobile/src/features/artifacts/index.tsx:312 (quoted code not found in the file now)
- **Where to find it:** Menu (side drawer) > Library > 'Artifacts' filter chip > tap an artifact; or in chat, tap an artifact card (labels found in the code)
- **Needs:** at least one saved artifact

## S26.06 Close artifact without deleting it.

- **Expected:** Closing the artifact viewer hides it without deleting the artifact, which stays available to reopen.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1391; apps/mobile/src/features/chat/components/MessageBubble.tsx:1395
- **Where to find it:** Chat > tap an artifact card > tap the X (accessibility name 'Close') at the top right of the viewer (labels found in the code)

## S26.07 Reopen artifact.

- **Expected:** After closing, the user can reopen the same artifact later (from the chat, a toggle, or a list), including after a reload.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/InlineArtifactCard.tsx:154 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:1388; apps/mobile/src/features/artifacts/store.ts:314
- **Where to find it:** Chat > tap the same artifact card again; or Menu > Library > 'Artifacts' > tap the artifact (labels found in the code)
- **Needs:** an account with a saved artifact; a way to restart the app

## S26.10 Full-screen artifact.

- **Expected:** The user can expand any open artifact to fill the screen and return from it.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1281; apps/mobile/src/features/chat/components/MessageBubble.tsx:1388
- **Where to find it:** Chat > tap an artifact card; the viewer opens over the whole screen and closes with the X (labels found in the code)

## S26.12 Multiple-artifact switching.

- **Expected:** When a conversation has several artifacts, the user can switch between them without leaving the viewer.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:3206; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1537
- **Where to find it:** Chat > a reply or conversation with two or more artifacts > tap one artifact card > use the row of artifact titles under the viewer header to switch (path not confirmed in the code; trust the screen)
- **Needs:** a conversation with two or more artifacts

## S26.14 Source/preview toggle.

- **Expected:** For a renderable artifact the user can switch between the rendered preview and its source.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:353 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:638 (quoted code not found in the file now); apps/mobile/src/features/chat/components/SafeArtifactPreview.tsx:20 (quoted code not found in the file now)
- **Where to find it:** Chat > tap an artifact card > tap 'Preview' or 'Source' in the tab row under the viewer header (shown only for artifacts that can be previewed) (labels found in the code)
- **Needs:** a previewable artifact (for example an HTML page)

## S26.16 Read-only mode.

- **Expected:** An artifact can be viewed in a read-only state where its content cannot be changed (e.g. a viewer, an older version, or a shared copy).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1901; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:152 (quoted code not found in the file now)
- **Where to find it:** Chat > tap an artifact with two or more versions > tap 'Previous version' to an older version > tap the More artifact actions button and look for 'Edit source' (labels found in the code)
- **Needs:** an artifact with two or more versions (made by editing it first)

## S26.20 Version selector.

- **Expected:** The viewer shows which version of the artifact is displayed and lets the user pick any other version directly.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1443; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1929
- **Where to find it:** Chat > tap an artifact with two or more versions > tap the 'Version N of M' button under the viewer header to open 'Version history' (labels found in the code)
- **Needs:** an artifact with two or more versions

## S26.21 Previous/next version.

- **Expected:** The user can step to the previous and next version of an artifact and see which version is shown.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1449; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1486; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:392 (quoted code not found in the file now)
- **Where to find it:** Chat > tap an artifact with two or more versions > use the left and right arrows beside 'Version N of M' under the viewer header (labels found in the code)
- **Needs:** an artifact with two or more versions

## S26.23 Restore version.

- **Expected:** The user can restore an earlier version so it becomes the current one, without losing the versions in between.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:811; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1521
- **Where to find it:** Chat > tap an artifact with two or more versions > step to an older version > tap 'Restore' in the version row under the viewer header (labels found in the code)
- **Needs:** an artifact with two or more versions

## S26.29 Export menu.

- **Expected:** The artifact viewer offers a menu of export formats and each choice saves a file in that format.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1339; apps/mobile/src/features/chat/components/ArtifactExportSheet.tsx:95; apps/mobile/src/features/chat/utils/artifactExport.ts:81
- **Where to find it:** Chat > tap an artifact card > tap 'Download artifact' (download icon) in the top bar; if several formats exist, choose one in the 'Download as' sheet (labels found in the code)
- **Needs:** none; a way to view the saved file

## S26.30 Copy content.

- **Expected:** A copy control puts the artifact's own content on the clipboard and confirms it.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1366; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:643
- **Where to find it:** Chat > tap an artifact card > tap the copy icon ('Copy content') in the top bar, then paste elsewhere (labels found in the code)

## S26.32 Public/private state.

- **Expected:** Wherever an artifact is shown, the user can see whether it is private, published to anyone, or shared with the workspace.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/InlineArtifactCard.tsx:300; apps/mobile/src/features/artifacts/index.tsx:387; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1575
- **Where to find it:** Chat > an artifact card shows a small chip under its title: 'Published', 'Workspace' or 'Invited'; viewer shows 'Private. Only you can open it until you publish it.' in AGI Cloud mode (labels found in the code)
- **Needs:** an AGI Cloud account; a published or workspace-shared artifact; a private one for the private line

## S26.35 Runtime error panel.

- **Expected:** When an artifact fails while rendering or running, the viewer replaces it with an error panel that explains the failure and offers source/retry.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/SafeArtifactPreview.tsx:69 (quoted code not found in the file now); apps/mobile/src/features/chat/components/SafeArtifactPreview.tsx:247; apps/mobile/src/features/chat/components/SafeArtifactPreview.tsx:260; apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1718
- **Where to find it:** Chat > open an HTML or React artifact that fails to render > the viewer shows 'This preview stopped with an error.' with 'Retry' and 'View source' (labels found in the code)
- **Needs:** an artifact that fails to render (made by asking the assistant for a broken page)

## S26.39 Live updates from ongoing work.

- **Expected:** While a reply or run is still producing an artifact, the artifact view updates live as content arrives.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:2816; apps/mobile/src/features/chat/components/StreamingArtifactCard.tsx:114 (quoted code not found in the file now)
- **Where to find it:** Chat > send a request for an artifact > while the reply is writing, tap the card titled 'Generating artifact' (it shows 'Writing…') (labels found in the code)
- **Needs:** a reply that writes an artifact slowly enough to watch

## S26.40 Mobile reader adaptation.

- **Expected:** On a phone-sized screen the artifact reader adapts (full-screen sheet, touch controls) instead of a cramped side panel.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:1281; apps/mobile/src/features/chat/components/MessageBubble.tsx:1388
- **Where to find it:** no screen of its own. This is a layout rule: the viewer is a full-screen Modal (overFullScreen, slide animation) in ArtifactFullScreen.tsx, so its effect is only seen on screen.
- **Needs:** phone width (the iPhone build or a phone-sized simulator)
