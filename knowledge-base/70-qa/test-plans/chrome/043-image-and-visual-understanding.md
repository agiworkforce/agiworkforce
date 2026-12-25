---
id: "PLAN-chrome-043"
type: "test-plan"
title: "Chrome · 43. Image and visual understanding"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "43"
---
# Chrome · 43. Image and visual understanding

11 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S43.01 Single-image questions.

- **Expected:** User attaches one image and asks a question about it; the image reaches a vision-capable model with the question.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Upload from device, then type the question in the message box and send (labels found in the code)
- **Needs:** a PNG, JPEG, WebP or GIF file to upload; an account where file uploads are on

## S43.02 Multiple-image comparison.

- **Expected:** User attaches two or more images to one message and the model receives all of them to compare.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:103
- **Where to find it:** Chat screen: + (attach button) > Upload from device, pick several files, then send (labels found in the code)
- **Needs:** two or more image files; an account where file uploads are on

## S43.03 Screenshot interpretation.

- **Expected:** User shares a screenshot (captured or pasted) and the model explains what it shows.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Take a screenshot, or paste a screenshot into the message box (labels found in the code)
- **Needs:** a normal website open in the current tab; a screenshot on the clipboard for the paste route

## S43.04 Document-image interpretation.

- **Expected:** User attaches a photo or scan of a document (incl. a scanned PDF) and the model reads and explains it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Upload from device, choose a photo or a scanned PDF, then send (labels found in the code)
- **Needs:** a photo or scan of a document, or a scanned PDF; an account where file uploads are on

## S43.05 Chart interpretation.

- **Expected:** User attaches a chart image and the model interprets its data and trends.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Upload from device, choose a chart image, then send (labels found in the code)
- **Needs:** a chart image file; an account where file uploads are on

## S43.06 Diagram interpretation.

- **Expected:** User attaches a diagram image and the model explains its structure.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Upload from device, choose a diagram image, then send (labels found in the code)
- **Needs:** a diagram image file; an account where file uploads are on

## S43.07 Handwriting recognition.

- **Expected:** User attaches handwritten notes and the model transcribes or answers about them.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Upload from device, choose a photo of handwritten notes, then send (labels found in the code)
- **Needs:** a photo of handwritten notes; an account where file uploads are on

## S43.08 Visual text extraction.

- **Expected:** User extracts the text in an image (OCR) and can copy or reuse it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Upload from device, send a request to extract the text, then hover over the reply and click Copy response (labels found in the code)
- **Needs:** an image that contains text; an account where file uploads are on

## S43.12 Object counting.

- **Expected:** User asks how many of something appear in an image and the vision model answers.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Upload from device, choose a picture with items to count, then ask how many (labels found in the code)
- **Needs:** an image with countable objects; an account where file uploads are on

## S43.13 Scene comparison.

- **Expected:** User attaches two scenes and the model describes the differences between them.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Upload from device, pick two scene images at once, then ask for the differences (labels found in the code)
- **Needs:** two scene image files; an account where file uploads are on

## S43.14 Visual troubleshooting.

- **Expected:** User shares a photo or screenshot of a problem (device, error, setup) and gets troubleshooting steps.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14635; apps/extension/src/side_panel.ts:5237 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:371 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:569
- **Where to find it:** Chat screen: + (attach button) > Take a screenshot, or Upload from device for a photo, then describe the problem and send (labels found in the code)
- **Needs:** a normal website open in the current tab, or a photo of the problem; an account where file uploads are on
