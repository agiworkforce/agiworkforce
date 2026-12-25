---
id: "PLAN-mobile-025"
type: "test-plan"
title: "Mobile · 25. File previews and readers"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "25"
---
# Mobile · 25. File previews and readers

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S25.05 Image viewer.

- **Expected:** Images open in a viewer.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:1117; apps/mobile/src/features/chat/components/ImageFullScreen.tsx:50 (quoted code not found in the file now); apps/mobile/src/features/library/index.tsx:374
- **Where to find it:** Open navigation drawer > Library > tap an image tile (labels found in the code)
- **Needs:** an image in Library (generated or uploaded)

## S25.07 Video player.

- **Expected:** Video files play in an in-product player.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:1144; apps/mobile/src/features/library/index.tsx (text found, layout changed)
- **Where to find it:** Open navigation drawer > Library > tap a video file card (labels found in the code)
- **Needs:** a video in Library

## S25.14 Zoom controls.

- **Expected:** Viewers offer zoom controls.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ImageFullScreen.tsx:50 (quoted code not found in the file now); apps/mobile/src/features/library/index.tsx:1117; apps/mobile/src/features/library/index.tsx:374
- **Where to find it:** Open navigation drawer > Library > tap an image tile (labels found in the code)
- **Needs:** an image in Library, and a phone or touch screen for pinch and double-tap

## S25.25 Full-screen mode.

- **Expected:** Viewers offer a full-screen mode.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:1117; apps/mobile/src/features/chat/components/ImageFullScreen.tsx:50 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:3204; apps/mobile/src/features/library/index.tsx:374
- **Where to find it:** not found in the code. No full-screen toggle was found: the image viewer always opens as a full-screen modal, and the only 'full screen' wording is the fallback label 'Full screen generated image' in apps/mobile/src/features/chat/components/ImageFullScreen.tsx. I searched apps/mobile/src for 'full screen', 'fullscreen' and 'Full-screen' in the library, chat and file viewer folders.

## S25.26 Download original.

- **Expected:** Users can download the original file.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:140 (quoted code not found in the file now); apps/mobile/services/fileCreation.ts:364
- **Where to find it:** Open navigation drawer > Library > long-press a file > Share (labels found in the code)
- **Needs:** a file in Library (an uploaded or generated file)

## S25.28 Copy selected content.

- **Expected:** Users can copy selected content from a preview.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** Open navigation drawer > Library > tap a CSV file > tap a cell > Copy cell (labels found in the code)
- **Needs:** a device, and a CSV file in Library

## S25.29 Open in native application.

- **Expected:** Users can open a file in its native application.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:140 (quoted code not found in the file now); apps/mobile/services/fileCreation.ts:364
- **Where to find it:** Open navigation drawer > Library > tap an Office file > Share (labels found in the code)
- **Needs:** an Office document in Library

## S25.30 Unsupported-preview fallback.

- **Expected:** When a file cannot be previewed, the product says so and offers download/open.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:140 (quoted code not found in the file now); apps/mobile/services/fileCreation.ts:364
- **Where to find it:** Open navigation drawer > Library > tap a file the viewer cannot render (labels found in the code)
- **Needs:** a file in Library of a type with no in-app preview
