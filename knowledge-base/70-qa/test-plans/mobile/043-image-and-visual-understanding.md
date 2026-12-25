---
id: "PLAN-mobile-043"
type: "test-plan"
title: "Mobile · 43. Image and visual understanding"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "43"
---
# Mobile · 43. Image and visual understanding

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S43.01 Single-image questions.

- **Expected:** User attaches one image and asks a question about it; the image reaches a vision-capable model with the question.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > Photos (labels found in the code)
- **Needs:** a signed-in account, a photo file

## S43.02 Multiple-image comparison.

- **Expected:** User attaches two or more images to one message and the model receives all of them to compare.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > Photos (labels found in the code)
- **Needs:** a signed-in account, two photo files

## S43.03 Screenshot interpretation.

- **Expected:** User shares a screenshot (captured or pasted) and the model explains what it shows.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > Paste image (or Photos for a saved screenshot) (labels found in the code)
- **Needs:** a signed-in account, a screenshot

## S43.04 Document-image interpretation.

- **Expected:** User attaches a photo or scan of a document (incl. a scanned PDF) and the model reads and explains it.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > File (Cloud mode only) or Photos (labels found in the code)
- **Needs:** a signed-in account, a scanned PDF or a document photo

## S43.05 Chart interpretation.

- **Expected:** User attaches a chart image and the model interprets its data and trends.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > Photos (labels found in the code)
- **Needs:** a signed-in account, a chart image file

## S43.06 Diagram interpretation.

- **Expected:** User attaches a diagram image and the model explains its structure.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > Photos (labels found in the code)
- **Needs:** a signed-in account, a diagram image file

## S43.07 Handwriting recognition.

- **Expected:** User attaches handwritten notes and the model transcribes or answers about them.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > Photos (labels found in the code)
- **Needs:** a signed-in account, a photo of handwriting

## S43.08 Visual text extraction.

- **Expected:** User extracts the text in an image (OCR) and can copy or reuse it.
- **Code:** done. Evidence gone: apps/mobile/src/features/shell/capabilityShortcuts.ts:19 (file no longer exists); apps/mobile/app/(app)/scan.tsx:94; apps/mobile/app/(app)/scan.tsx:392; apps/mobile/src/features/image/services/ocr.ts:16
- **Where to find it:** Siri or Shortcuts (iPhone): Scan with AGI; then the Scan Text screen > Copy text (labels found in the code)
- **Needs:** an iPhone with AGI installed, a page with printed text

## S43.12 Object counting.

- **Expected:** User asks how many of something appear in an image and the vision model answers.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > Photos (labels found in the code)
- **Needs:** a signed-in account, an image with several countable objects

## S43.13 Scene comparison.

- **Expected:** User attaches two scenes and the model describes the differences between them.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > Photos (labels found in the code)
- **Needs:** a signed-in account, two scene photos

## S43.14 Visual troubleshooting.

- **Expected:** User shares a photo or screenshot of a problem (device, error, setup) and gets troubleshooting steps.
- **Code:** partial. Evidence present: apps/web/lib/security/upload-scan.ts:409; apps/mobile/services/api.ts:771
- **Known to be unfinished:** live check (owner): provision the upload scanner and set UPLOAD_SCAN_WEBHOOK_URL in production, then attach a photo on the phone in a Cloud chat and ask the question this cell names; the code path is the web's (presigned upload to file part)
- **Where to find it:** Chat screen > Add to chat > Camera (or Photos) (labels found in the code)
- **Needs:** a signed-in account, a device or error to photograph

## S43.17 Reference-image selection for another task.

- **Expected:** User picks an existing image (upload, library item or earlier output) as the reference input for a generation or edit.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:705; apps/mobile/src/features/chat/actions/resolveMobileImageGenerationRequest.ts:235 (quoted code not found in the file now); apps/mobile/src/features/chat/actions/runImageGenerationTurn.ts:312
- **Where to find it:** Chat screen > Add to chat > Create image > Attach from Library (or Photos); or open a generated image > Change this image (labels found in the code)
- **Needs:** a signed-in account, an image to use as reference, an image-capable model
