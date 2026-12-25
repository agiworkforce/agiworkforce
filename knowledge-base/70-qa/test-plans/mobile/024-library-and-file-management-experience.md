---
id: "PLAN-mobile-024"
type: "test-plan"
title: "Mobile · 24. Library and file-management experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "24"
---
# Mobile · 24. Library and file-management experience

11 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S24.02 Uploaded-files view.

- **Expected:** A view shows only the files the user uploaded.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:138; apps/mobile/src/features/library/index.tsx:914
- **Where to find it:** Menu (button at top left) > Library > Uploads (labels found in the code)
- **Needs:** a signed-in account with at least one uploaded file

## S24.03 Generated-files view.

- **Expected:** A view shows only files the assistant generated.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:139; apps/mobile/src/features/library/index.tsx:919
- **Where to find it:** Menu (button at top left) > Library > Generated files (labels found in the code)
- **Needs:** a signed-in account with at least one generated file

## S24.04 Artifact view.

- **Expected:** A view lists the user's artifacts and opens each one.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:924; apps/mobile/src/features/library/index.tsx:337
- **Where to find it:** Menu (button at top left) > Library > Artifacts (labels found in the code)
- **Needs:** a signed-in account with at least one artifact

## S24.05 Image collection.

- **Expected:** An Images view collects the user's images and opens each in a viewer.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:924; apps/mobile/src/features/library/index.tsx:205 (quoted code not found in the file now); apps/mobile/src/features/library/index.tsx:1117; apps/mobile/src/features/library/libraryClient.ts:107
- **Where to find it:** Menu (button at top left) > Library > Images (labels found in the code)
- **Needs:** a signed-in account with at least one image

## S24.06 Video collection.

- **Expected:** A Videos view collects the user's videos and plays them.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:924; apps/mobile/src/features/library/index.tsx:337; apps/mobile/src/features/library/index.tsx:218 (quoted code not found in the file now)
- **Where to find it:** Menu (button at top left) > Library > Videos (labels found in the code)
- **Needs:** a signed-in account with at least one video

## S24.08 Recent-files view.

- **Expected:** A recent-files view surfaces the files used or added most recently.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:86; apps/mobile/src/features/library/libraryClient.ts:106
- **Where to find it:** Library > Library options (the ... button at top right) > Sort saved files > Recently added (labels found in the code)
- **Needs:** a signed-in account with several files

## S24.13 Search.

- **Expected:** Users can search the Library by name.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:1109; apps/mobile/src/features/library/libraryClient.ts:107
- **Where to find it:** Library > search field at the bottom labelled Search library (labels found in the code)
- **Needs:** a signed-in account with several named files

## S24.14 File-type filters.

- **Expected:** Users can filter the Library by file type.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:924; apps/mobile/src/features/library/index.tsx:337
- **Where to find it:** Library > filter chips row under the Library title: Images, Videos, Documents, Code, Charts, Research (labels found in the code)
- **Needs:** a signed-in account with files of more than one type

## S24.28 Attach to conversation.

- **Expected:** Users can attach a Library file to a conversation.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:385 (quoted code not found in the file now); apps/mobile/src/features/library/index.tsx:528
- **Where to find it:** Library > long press a file card > Add to chat (labels found in the code)
- **Needs:** a signed-in account with a document file

## S24.33 Storage-consumption display.

- **Expected:** The product shows how much storage the user's files consume against their allowance.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:667 (quoted code not found in the file now); apps/mobile/src/features/library/index.tsx:661 (quoted code not found in the file now)
- **Where to find it:** Library > top of the file grid (text ending in file storage used); and Settings > Storage (labels found in the code)
- **Needs:** a signed-in account

## S24.34 Trash and restore.

- **Expected:** Deleted files go to a trash from which they can be restored.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:168 (quoted code not found in the file now); apps/mobile/src/features/library/index.tsx:580; apps/mobile/src/features/library/libraryClient.ts:170
- **Where to find it:** Library > Library options (... at top right) > Recently deleted; to delete: long press a file > Delete (labels found in the code)
- **Needs:** a signed-in account with at least one file
