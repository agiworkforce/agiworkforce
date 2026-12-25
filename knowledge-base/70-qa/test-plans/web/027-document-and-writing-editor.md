---
id: "PLAN-web-027"
type: "test-plan"
title: "Web · 27. Document and writing editor"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "27"
---
# Web · 27. Document and writing editor

14 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S27.01 Document title.

- **Expected:** A document shows its title in its card and viewer, falling back to a default when it has none.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1399; apps/web/features/chat/components/artifacts/InlineArtifactCards.tsx:297 (quoted code not found in the file now); apps/web/features/chat/stores/artifacts-store.ts:160
- **Where to find it:** Chat > open a Document artifact card > read the title at the top of the viewer; click the title to rename it (labels found in the code)
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.03 Markdown editing mode.

- **Expected:** The user can switch a document to a Markdown source mode, edit the text and save it back as a new version.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1342 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1864 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:485 (quoted code not found in the file now)
- **Where to find it:** Chat > open a Document artifact > Source (header icon) or More > Edit source, type, then Save (labels found in the code)
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.06 Bold, italic, underline, and links.

- **Expected:** The user can make text bold, italic or underlined and add links in a document.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:387; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:674 (quoted code not found in the file now)
- **Where to find it:** Chat > open a Document artifact > Edit source or Formatting toolbar > Bold, Italic, Link (labels found in the code)
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.07 Lists and checklists.

- **Expected:** The user can create bulleted, numbered and checklist items in a document.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/taskList.ts:34; packages/ui/unified-chat/src/components/markdown/taskList.ts:40; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:438; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:501; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1162; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1183; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1934
- **Where to find it:** Chat > open a Document artifact > Formatting toolbar > Bulleted list, Numbered list, Checklist (labels found in the code)
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.08 Tables.

- **Expected:** The user can insert and edit tables in a document.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:72; apps/web/lib/services/managed-office-file-service.ts:452
- **Where to find it:** Chat > open a Document artifact > Formatting toolbar > Insert table (labels found in the code)
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.09 Images.

- **Expected:** The user can insert images into a document and see them rendered.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:72
- **Where to find it:** not found in the code. Searched the artifacts folder for Insert image, Add image, Upload image and Insert: no image button exists in the document toolbar. Images render from Markdown, and the only image-replacement path found is for design artifacts (replaceImage in ArtifactPreview.tsx).
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.11 Code and equation blocks.

- **Expected:** The user can add code blocks and math equations to a document and see them rendered.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/markdown/remarkPlugins.ts:73; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:822
- **Where to find it:** Chat > open a Document artifact > Formatting toolbar > Code block; equations are typed in the Markdown source (labels found in the code)
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.12 Outline panel.

- **Expected:** A document view offers an outline of its headings that jumps to each section.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:202 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:327
- **Where to find it:** Chat > open a Document artifact in Preview > Outline (click to open) > click a heading (labels found in the code)
- **Needs:** a signed-in account and a Document artifact with 3 or more headings

## S27.27 Autosave indicator.

- **Expected:** While editing, the document saves automatically and shows its save state (saving / saved).
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1086; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:669 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2733
- **Where to find it:** Chat > open a Document artifact > Edit source or Formatting view; watch the Save button and the status text (labels found in the code)
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.28 Undo and redo.

- **Expected:** Undo and redo work while editing a document.
- **Code:** done. Evidence moved: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1864 (quoted code not found in the file now); apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:485 (quoted code not found in the file now)
- **Where to find it:** Chat > open a Document artifact > More > Undo / Redo; in the formatting view, Formatting toolbar > Undo / Redo (labels found in the code)
- **Needs:** a signed-in account and a Document artifact with at least two saved versions

## S27.29 Revision history.

- **Expected:** The user can browse a document's past revisions with their times and open or restore one.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2672; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2981; apps/web/features/chat/components/artifacts/ArtifactVersionHistory.tsx:69; apps/web/features/chat/components/artifacts/ArtifactVersionHistory.tsx:152; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1022
- **Where to find it:** Chat > open a Document artifact > Version history (clock icon in the header) > Restore (labels found in the code)
- **Needs:** a signed-in account and a Document artifact with at least two versions

## S27.35 Export to document formats.

- **Expected:** A document can be exported to office document formats (e.g. Word/DOCX).
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1655; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:3504
- **Where to find it:** Chat > open a Document artifact > Download artifact > Download as Word (.docx) (labels found in the code)
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.36 Export to PDF.

- **Expected:** A document can be exported as a PDF.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1655; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:3504
- **Where to find it:** Chat > open a Document artifact > Download artifact > Download as PDF (labels found in the code)
- **Needs:** a signed-in account and a Document artifact from a chat reply

## S27.37 Export to Markdown.

- **Expected:** A document can be exported as a Markdown file.
- **Code:** done. Evidence present: apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:2394; apps/web/features/chat/components/artifacts/ArtifactPreview.tsx:1396
- **Where to find it:** Chat > open an artifact > Download artifact > Download as Markdown (labels found in the code)
- **Needs:** a signed-in account and an artifact from a chat reply
