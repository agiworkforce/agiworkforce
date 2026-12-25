---
id: "PLAN-desktop-026"
type: "test-plan"
title: "Desktop · 26. Artifact container and panel"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "26"
---
# Desktop · 26. Artifact container and panel

31 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S26.01 Artifact launch card inside chat.

- **Expected:** An assistant reply that produces an artifact shows a card in the transcript; activating it opens that artifact.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3207; apps/web/features/chat/components/artifacts/InlineArtifactCards.tsx:28; apps/web/features/chat/components/artifacts/InlineArtifactCards.tsx:235 (quoted code not found in the file now)
- **Where to find it:** Chat > send a prompt that asks for a document or an HTML page > the card in the assistant reply > "Open artifact" (labels found in the code)
- **Needs:** a Free account or a paid account

## S26.02 Artifact title.

- **Expected:** The artifact's title is shown on its card and in the viewer, with a fallback when the artifact has none.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1399; apps/web/features/chat/stores/artifacts-store.ts:160
- **Where to find it:** Chat > open an artifact card > read the title at the top of the viewer header (labels found in the code)
- **Needs:** a Free account or a paid account

## S26.03 Artifact type.

- **Expected:** The artifact's kind (HTML, React, diagram, document, code, spreadsheet...) is shown on its card and in the viewer.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/InlineArtifactCards.tsx:306 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/InlineArtifactCards.tsx:37 (quoted code not found in the file now)
- **Where to find it:** Chat > open an artifact card > the muted line under the viewer title (labels found in the code)
- **Needs:** a Free account or a paid account

## S26.04 Artifact status.

- **Expected:** The artifact shows its lifecycle state: being written, finished, stopped before it finished, or failed.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/StreamingArtifactView.tsx:49; apps/web/features/chat/hooks/use-streaming-artifact.ts:77
- **Where to find it:** Chat > ask for an artifact > watch the card and viewer while the reply is still streaming > "Writing…" (labels found in the code)
- **Needs:** a Free account or a paid account

## S26.05 Open artifact.

- **Expected:** User can open an artifact from the chat or from an artifact list into a view that shows its content.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/InlineArtifactCards.tsx:235 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/InlineArtifactCards.tsx:28
- **Where to find it:** Chat > an assistant reply with an artifact card > "Open artifact" (labels found in the code)
- **Needs:** a conversation with an artifact

## S26.06 Close artifact without deleting it.

- **Expected:** Closing the artifact viewer hides it without deleting the artifact, which stays available to reopen.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2953; apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:845
- **Where to find it:** Chat > open an artifact > top-right X "Close artifact viewer" (labels found in the code)
- **Needs:** a conversation with an artifact

## S26.07 Reopen artifact.

- **Expected:** After closing, the user can reopen the same artifact later (from the chat, a toggle, or a list), including after a reload.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:865; apps/web/features/chat/pages/WebChatPage.tsx:5956
- **Where to find it:** Chat > "Artifacts" button (panel toggle) or the artifact card in the reply > "Open artifact" (labels found in the code)
- **Needs:** a conversation with an artifact

## S26.08 Docked side panel.

- **Expected:** The artifact opens in a panel docked beside the conversation, so both are visible at once.
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:5834 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:1201
- **Where to find it:** Chat > open an artifact (card "Open artifact" or the "Artifacts" button) > the panel appears to the right of the conversation (labels found in the code)
- **Needs:** a wide window (desktop layout)

## S26.09 Resizable panel.

- **Expected:** The user can change the width of the docked artifact panel (pointer drag or keyboard), and the width is kept.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:468 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:407 (quoted code not found in the file now)
- **Where to find it:** Chat > docked artifact panel > the left edge handle "Resize artifacts panel" (labels found in the code)
- **Needs:** a wide window (desktop layout)

## S26.10 Full-screen artifact.

- **Expected:** The user can expand any open artifact to fill the screen and return from it.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2939; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2939
- **Where to find it:** Chat > open an artifact > header button "Expand" (labels found in the code)
- **Needs:** an artifact open in the viewer

## S26.11 Detached artifact window where supported.

- **Expected:** Where the platform allows it, the artifact can be popped out into its own window or tab that shows the rendered artifact.
- **Code:** done. Evidence present: apps/desktop/electron/windowPolicy.ts:252; apps/desktop/electron/windowPolicy.ts:330; apps/desktop/electron/windowPolicy.ts:292
- **Where to find it:** Chat > open an HTML or SVG artifact > More artifact actions > "Open in new tab" (labels found in the code)
- **Needs:** an HTML or SVG artifact

## S26.12 Multiple-artifact switching.

- **Expected:** When a conversation has several artifacts, the user can switch between them without leaving the viewer.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:782; apps/web/features/chat/stores/artifacts-store.ts:803
- **Where to find it:** Chat > a conversation with two or more artifacts > the "Artifacts" panel > click another artifact (labels found in the code)
- **Needs:** a conversation with two artifacts

## S26.13 Artifact tabs.

- **Expected:** The open artifacts of a conversation are shown as tabs in the viewer, one per artifact, including one being written.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:61; apps/web/features/chat/stores/artifacts-store.ts:872
- **Where to find it:** Chat > a conversation with two or more artifacts > the tab row above the viewer (each tab shows its title) (labels found in the code)
- **Needs:** a conversation with two or more artifacts

## S26.14 Source/preview toggle.

- **Expected:** For a renderable artifact the user can switch between the rendered preview and its source.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2600; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2260
- **Where to find it:** Chat > open an HTML, React or SVG artifact > the two icon buttons "Preview" and "Source" in the viewer header (labels found in the code)
- **Needs:** an HTML, React or SVG artifact

## S26.15 Direct-edit mode.

- **Expected:** The user can edit an artifact's content directly in the viewer and save it as a new version.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1341 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1124
- **Where to find it:** Chat > open a document or code artifact (latest version) > header "Edit" button, or More artifact actions > "Edit source" (labels found in the code)
- **Needs:** a Free account or a paid account, an artifact written in chat

## S26.16 Read-only mode.

- **Expected:** An artifact can be viewed in a read-only state where its content cannot be changed (e.g. a viewer, an older version, or a shared copy).
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1041; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1873 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The rule is in ArtifactPreview.tsx (canEditSource: panel variant, stored, latest version, not PDF, DOCX or image). Shared-copy read-only was not traced.
- **Needs:** an artifact with at least two versions

## S26.20 Version selector.

- **Expected:** The viewer shows which version of the artifact is displayed and lets the user pick any other version directly.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactVersionHistory.tsx:76; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2981
- **Where to find it:** Chat > open an artifact with edits > the version chip in the muted line under the title > "Version history" (labels found in the code)
- **Needs:** an artifact with several versions (edit it first)

## S26.21 Previous/next version.

- **Expected:** The user can step to the previous and next version of an artifact and see which version is shown.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2652; apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:844
- **Where to find it:** Chat > open an artifact with several versions > "Previous version" and "Next version" arrow buttons beside the version chip (labels found in the code)
- **Needs:** an artifact with several versions (edit it first)

## S26.23 Restore version.

- **Expected:** The user can restore an earlier version so it becomes the current one, without losing the versions in between.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1294 (quoted code not found in the file now); apps/web/features/chat/stores/artifacts-store.ts:976
- **Where to find it:** Chat > open an older version (Previous version) > More artifact actions > "Restore version" with the number, then confirm "Restore" (labels found in the code)
- **Needs:** an artifact with several versions (edit it first)

## S26.24 Duplicate artifact.

- **Expected:** The user can duplicate an artifact into an independent copy that can change without touching the original.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1475 (quoted code not found in the file now); apps/web/features/chat/stores/artifacts-store.ts:929
- **Where to find it:** Chat > open an artifact in the panel > More artifact actions > "Duplicate" (labels found in the code)
- **Needs:** a stored artifact in the panel

## S26.26 Save to Library.

- **Expected:** The user can save an artifact into their Library so it lives with their other files outside the chat.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1443; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1815 (quoted code not found in the file now); apps/web/app/api/library/route.ts:234; apps/web/app/api/library/route.ts:277
- **Where to find it:** Chat > open a text or code artifact > More artifact actions > "Save to Library" (labels found in the code)
- **Needs:** a Free account or a paid account

## S26.27 Associate with Project.

- **Expected:** From the artifact viewer the user can attach the artifact to a chosen project, and it then shows up in that project.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1528 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:358
- **Where to find it:** Chat > open an artifact > More artifact actions > heading "Save" > pick "Save to project: <project name>" (labels found in the code)
- **Needs:** a paid account or a Free account with a project

## S26.28 Continue from another chat.

- **Expected:** The user can take an existing artifact into a different (e.g. new) chat and keep working on it there.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1443; apps/web/features/library/lib/library-chat-handoff.ts:56
- **Where to find it:** not found in the code. Searched the artifact viewer, artifacts panel and apps/web/features/library for a continue, handoff or new-chat control on an artifact; found only stageLibraryItemForNewChat in apps/web/features/library/lib/library-chat-handoff.ts used by the Library view, and no label that matches an artifact taking a new chat.
- **Needs:** a Free account or a paid account

## S26.29 Export menu.

- **Expected:** The artifact viewer offers a menu of export formats and each choice saves a file in that format.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2789; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1381
- **Where to find it:** Chat > open an artifact > header "Download" button > pick a format such as "Download as HTML" (labels found in the code)
- **Needs:** a Free account or a paid account

## S26.30 Copy content.

- **Expected:** A copy control puts the artifact's own content on the clipboard and confirms it.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2900; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1213
- **Where to find it:** Chat > open an artifact > header "Copy" button (labels found in the code)
- **Needs:** a Free account or a paid account

## S26.31 Share controls.

- **Expected:** The user can publish an artifact to a link, copy/share the link, choose who can open it, and take it down.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2924; apps/web/features/chat/components/artifacts/publishArtifactClient.ts:88
- **Where to find it:** Open an artifact in the chat artifact viewer > click the Publish button (globe icon) in the viewer header, or open the More menu > Publish. After publishing, the bar under the header shows the link, a Copy link button, and a Who can open this menu. To take a link down: Settings > Shared links > Published artifacts > Unpublish artifact. (labels found in the code)
- **Needs:** a signed-in account and an artifact that can be published (not a file type that is blocked from publishing); a second workspace member if testing Everyone in this workspace

## S26.32 Public/private state.

- **Expected:** Wherever an artifact is shown, the user can see whether it is private, published to anyone, or shared with the workspace.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/publishArtifactClient.ts:132; apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:520; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:375 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:3007; apps/web/app/api/artifacts/publish/route.ts:450 (quoted code not found in the file now)
- **Where to find it:** Settings > Shared links > Published artifacts. Each row shows its audience label. The same audience choice also appears in the artifact viewer under Who can open this after publishing. (labels found in the code)
- **Needs:** a signed-in account with at least one published artifact; a workspace for the Everyone in this workspace choice

## S26.35 Runtime error panel.

- **Expected:** When an artifact fails while rendering or running, the viewer replaces it with an error panel that explains the failure and offers source/retry.
- **Code:** done. Evidence present: infrastructure/sandbox/index.html:920; infrastructure/sandbox/index.html:926
- **Where to find it:** Open an artifact that fails when it runs (for example an HTML artifact whose script throws an error) in the artifact viewer. The viewer replaces the preview with an error panel with the buttons View source and Retry. (labels found in the code)
- **Needs:** an artifact that fails to render (you must make one in the chat)

## S26.36 Dependency-loading state.

- **Expected:** While an artifact's runtime or libraries load, the viewer shows a loading state, and a failed load is reported.
- **Code:** done. Evidence present: infrastructure/sandbox/index.html:700; infrastructure/sandbox/index.html:920
- **Where to find it:** Open a React artifact in the artifact viewer. While the runtime loads, the preview shows the text Loading React… and a spinner with the label Loading the preview. (some labels not found in the code; trust the screen)
- **Needs:** a React artifact; a network blocker or an offline setting to see a failed load

## S26.38 Open originating session.

- **Expected:** From an artifact seen outside its chat (gallery, list, library), the user can jump to the conversation that produced it.
- **Code:** done. Evidence present: apps/web/app/gallery/GalleryClient.tsx:836; apps/web/app/gallery/GalleryClient.tsx:933
- **Where to find it:** Gallery (public route /gallery): click an artifact card to open its drawer, then click Open chat. The Open chat link appears only when the artifact has a source conversation. (labels found in the code)
- **Needs:** a signed-in account and a gallery artifact that came from a conversation

## S26.39 Live updates from ongoing work.

- **Expected:** While a reply or run is still producing an artifact, the artifact view updates live as content arrives.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx:838; apps/web/features/chat/hooks/use-streaming-artifact.ts:102
- **Where to find it:** Chat: send a message that asks for an artifact (for example an HTML page). The artifact panel opens while the reply is still writing, shows the status Writing… and the title Generating artifact, and the code updates as it arrives. (labels found in the code)
- **Needs:** a signed-in account that can send chat messages
