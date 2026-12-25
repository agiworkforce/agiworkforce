---
id: "PLAN-desktop-027"
type: "test-plan"
title: "Desktop · 27. Document and writing editor"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "27"
---
# Desktop · 27. Document and writing editor

14 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S27.01 Document title.

- **Expected:** A document shows its title in its card and viewer, falling back to a default when it has none.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1399; apps/web/features/chat/stores/artifacts-store.ts:160
- **Where to find it:** Chat > open a conversation that has a document > the document card in the reply shows its title. Open it: the viewer header shows the same title. (labels found in the code)
- **Needs:** a signed-in account and a document made in chat

## S27.03 Markdown editing mode.

- **Expected:** The user can switch a document to a Markdown source mode, edit the text and save it back as a new version.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1342 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:485 (quoted code not found in the file now)
- **Where to find it:** Chat > open a document > Preview tab > Edit (Edit document). Or More menu > Edit source. Then Save or Cancel. (labels found in the code)
- **Needs:** a signed-in account and a document made in chat (not a code artifact)

## S27.06 Bold, italic, underline, and links.

- **Expected:** The user can make text bold, italic or underlined and add links in a document.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:387; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:674 (quoted code not found in the file now)
- **Where to find it:** Chat > open a document > Preview tab > Edit > select text > formatting toolbar: Bold, Italic, Link. (labels found in the code)
- **Needs:** a signed-in account and a document made in chat

## S27.07 Lists and checklists.

- **Expected:** The user can create bulleted, numbered and checklist items in a document.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/taskList.ts:34; packages/ui/unified-chat/src/components/markdown/taskList.ts:40; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:438; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:501; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1162; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1183; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1934
- **Where to find it:** Chat > open a document > Preview tab > Edit > formatting toolbar: Bulleted list, Numbered list, Checklist. (labels found in the code)
- **Needs:** a signed-in account and a document made in chat

## S27.08 Tables.

- **Expected:** The user can insert and edit tables in a document.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:72; apps/web/lib/services/managed-office-file-service.ts:452
- **Where to find it:** Chat > open a document > Preview tab > Edit > formatting toolbar: Insert table. (labels found in the code)
- **Needs:** a signed-in account and a document made in chat

## S27.09 Images.

- **Expected:** The user can insert images into a document and see them rendered.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:72
- **Where to find it:** not found in the code. Images render in the Markdown preview (MarkdownContent.tsx renders img and asks approval for external hosts), but no insert-image control was found in DocumentFormattingToolbar.tsx or ArtifactPreview.tsx; searched for Insert image and label="Image" under apps/web/features/chat/components/artifacts and packages/ui/unified-chat.
- **Needs:** a document that has an image link

## S27.11 Code and equation blocks.

- **Expected:** The user can add code blocks and math equations to a document and see them rendered.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:73; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:822
- **Where to find it:** Chat > open a document > Preview tab > Edit > formatting toolbar: Code block (also under the Text style menu). (labels found in the code)
- **Needs:** a signed-in account and a document made in chat

## S27.12 Outline panel.

- **Expected:** A document view offers an outline of its headings that jumps to each section.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:202 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:327
- **Where to find it:** Chat > open a document with 3 or more headings > Preview tab > Outline. (labels found in the code)
- **Needs:** a document with 3 or more headings

## S27.27 Autosave indicator.

- **Expected:** While editing, the document saves automatically and shows its save state (saving / saved).
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1086; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:669 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2733
- **Where to find it:** Chat > open a document > Preview tab > Edit > type text > look at the header next to Save. (labels found in the code)
- **Needs:** a signed-in account and a document made in chat

## S27.28 Undo and redo.

- **Expected:** Undo and redo work while editing a document.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1864 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:485 (quoted code not found in the file now)
- **Where to find it:** Chat > open a document with more than one version > side panel header: Undo last change and Redo change buttons (also in the More menu as Undo and Redo). (labels found in the code)
- **Needs:** a signed-in account and a document with more than one saved version

## S27.29 Revision history.

- **Expected:** The user can browse a document's past revisions with their times and open or restore one.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2672; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2981; apps/web/features/chat/components/artifacts/ArtifactVersionHistory.tsx:69; apps/web/features/chat/components/artifacts/ArtifactVersionHistory.tsx:152; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1022
- **Where to find it:** Chat > open a document with more than one version > Version history button in the header > click Version 1 (or any version) > Restore. (labels found in the code)
- **Needs:** a signed-in account and a document with several versions

## S27.35 Export to document formats.

- **Expected:** A document can be exported to office document formats (e.g. Word/DOCX).
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1655; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:3504
- **Where to find it:** Chat > open a document > Download (the Download artifact button) > Download as Word (.docx). (labels found in the code)
- **Needs:** a signed-in account and a document made in chat

## S27.36 Export to PDF.

- **Expected:** A document can be exported as a PDF.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1655; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:3504
- **Where to find it:** Chat > open a document > Download (the Download artifact button) > Download as PDF. (labels found in the code)
- **Needs:** a signed-in account and a document made in chat

## S27.37 Export to Markdown.

- **Expected:** A document can be exported as a Markdown file.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2394; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1396
- **Where to find it:** Chat > open a document > Download (the Download artifact button) > Download as Markdown. (labels found in the code)
- **Needs:** a signed-in account and a document made in chat
