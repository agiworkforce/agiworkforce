---
id: "PLAN-desktop-043"
type: "test-plan"
title: "Desktop · 43. Image and visual understanding"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "43"
---
# Desktop · 43. Image and visual understanding

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S43.01 Single-image questions.

- **Expected:** User attaches one image and asks a question about it; the image reaches a vision-capable model with the question.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files (labels found in the code)
- **Needs:** an image file to upload; a Free account must use a model that accepts images

## S43.02 Multiple-image comparison.

- **Expected:** User attaches two or more images to one message and the model receives all of them to compare.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files (labels found in the code)
- **Needs:** two image files to upload

## S43.03 Screenshot interpretation.

- **Expected:** User shares a screenshot (captured or pasted) and the model explains what it shows.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** File > Screenshot to Chat (desktop app), then the message box (labels found in the code)
- **Needs:** the desktop app; macOS may ask for screen recording permission (unknown)

## S43.04 Document-image interpretation.

- **Expected:** User attaches a photo or scan of a document (incl. a scanned PDF) and the model reads and explains it.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files (labels found in the code)
- **Needs:** a photo or scan of a document, or a PDF

## S43.05 Chart interpretation.

- **Expected:** User attaches a chart image and the model interprets its data and trends.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files (labels found in the code)
- **Needs:** a chart image file

## S43.06 Diagram interpretation.

- **Expected:** User attaches a diagram image and the model explains its structure.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files (labels found in the code)
- **Needs:** a diagram image file

## S43.07 Handwriting recognition.

- **Expected:** User attaches handwritten notes and the model transcribes or answers about them.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files (labels found in the code)
- **Needs:** a photo of handwritten notes

## S43.08 Visual text extraction.

- **Expected:** User extracts the text in an image (OCR) and can copy or reuse it.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files, then the reply (labels found in the code)
- **Needs:** an image with readable text

## S43.12 Object counting.

- **Expected:** User asks how many of something appear in an image and the vision model answers.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files (labels found in the code)
- **Needs:** an image with countable objects

## S43.13 Scene comparison.

- **Expected:** User attaches two scenes and the model describes the differences between them.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files (labels found in the code)
- **Needs:** two scene images

## S43.14 Visual troubleshooting.

- **Expected:** User shares a photo or screenshot of a problem (device, error, setup) and gets troubleshooting steps.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:419
- **Known to be unfinished:** live-check after the website deploy: attach the image(s) in production chat (web, and in the Electron app) and ask the question this cell names; expect no upload_scanner refusal (UPLOAD_SCAN_WEBHOOK_URL is read at apps/web/lib/security/upload-scan.ts:274) and an answer read from the image by a vision model
- **Where to find it:** New chat > round + button beside the message box > Add photos & files (labels found in the code)
- **Needs:** a photo or screenshot of a problem

## S43.17 Reference-image selection for another task.

- **Expected:** User picks an existing image (upload, library item or earlier output) as the reference input for a generation or edit.
- **Code:** done. Evidence moved: apps/web/features/library/components/LibraryView.tsx:230; apps/web/features/library/lib/library-chat-handoff.ts:75; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3792; apps/web/app/api/media/image/generate/route.ts:300 (quoted code not found in the file now)
- **Where to find it:** Library > image item > Remix (a new chat opens with the image attached and Image mode on) (labels found in the code)
- **Needs:** an image in the Library; an account that can create images (plan limits unknown)
