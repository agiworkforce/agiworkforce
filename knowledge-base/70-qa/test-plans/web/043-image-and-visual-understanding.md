---
id: "PLAN-web-043"
type: "test-plan"
title: "Web · 43. Image and visual understanding"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "43"
---
# Web · 43. Image and visual understanding

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S43.01 Single-image questions.

- **Expected:** User attaches one image and asks a question about it; the image reaches a vision-capable model with the question.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose one image > type a question > send (labels found in the code)
- **Needs:** an image file

## S43.02 Multiple-image comparison.

- **Expected:** User attaches two or more images to one message and the model receives all of them to compare.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose two or more images > type a comparison question > send (labels found in the code)
- **Needs:** two image files

## S43.03 Screenshot interpretation.

- **Expected:** User shares a screenshot (captured or pasted) and the model explains what it shows.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Attach clipboard (after copying a screenshot), or Chat > Add photos & files > choose a screenshot file (labels found in the code)
- **Needs:** a screenshot

## S43.04 Document-image interpretation.

- **Expected:** User attaches a photo or scan of a document (incl. a scanned PDF) and the model reads and explains it.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose a photo or scanned PDF > type "Read this document and explain it" > send (labels found in the code)
- **Needs:** a photo or scanned PDF of a document

## S43.05 Chart interpretation.

- **Expected:** User attaches a chart image and the model interprets its data and trends.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose a chart image > type a question about trends > send (labels found in the code)
- **Needs:** a chart image

## S43.06 Diagram interpretation.

- **Expected:** User attaches a diagram image and the model explains its structure.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose a diagram image > type "Explain the structure of this diagram" > send (labels found in the code)
- **Needs:** a diagram image

## S43.07 Handwriting recognition.

- **Expected:** User attaches handwritten notes and the model transcribes or answers about them.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose a photo of handwritten notes > type "Transcribe these notes" > send (labels found in the code)
- **Needs:** a photo of handwritten notes

## S43.08 Visual text extraction.

- **Expected:** User extracts the text in an image (OCR) and can copy or reuse it.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose an image with text > type "Extract the text in this image" > send, then copy the reply (labels found in the code)
- **Needs:** an image with text

## S43.12 Object counting.

- **Expected:** User asks how many of something appear in an image and the vision model answers.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose an image with several items > type "How many are there?" > send (labels found in the code)
- **Needs:** an image with countable objects

## S43.13 Scene comparison.

- **Expected:** User attaches two scenes and the model describes the differences between them.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose two scene images > type "Describe the differences" > send (labels found in the code)
- **Needs:** two scene images

## S43.14 Visual troubleshooting.

- **Expected:** User shares a photo or screenshot of a problem (device, error, setup) and gets troubleshooting steps.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** Chat > composer plus menu > Add photos & files > choose a photo or screenshot of the problem > type "What is wrong and what should I try?" > send (labels found in the code)
- **Needs:** a photo or screenshot of a problem

## S43.17 Reference-image selection for another task.

- **Expected:** User picks an existing image (upload, library item or earlier output) as the reference input for a generation or edit.
- **Code:** done. Evidence moved: apps/web/features/library/components/LibraryView.tsx:230; apps/web/features/library/lib/library-chat-handoff.ts:75; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3792; apps/web/app/api/media/image/generate/route.ts:300 (quoted code not found in the file now)
- **Where to find it:** Library > open an image item > Remix (then the composer opens with the image attached); or Chat > plus menu > Add from library > pick the image > Edit or Variation (labels found in the code)
- **Needs:** a previously saved image in the library
