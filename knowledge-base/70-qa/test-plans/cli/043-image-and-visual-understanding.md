---
id: "PLAN-cli-043"
type: "test-plan"
title: "CLI · 43. Image and visual understanding"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "43"
---
# CLI · 43. Image and visual understanding

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S43.01 Single-image questions.

- **Expected:** User attaches one image and asks a question about it; the image reaches a vision-capable model with the question.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then type /attach <path to image>, then type your question and send (labels found in the code)
- **Needs:** a vision-capable model selected with /model, an image file

## S43.02 Multiple-image comparison.

- **Expected:** User attaches two or more images to one message and the model receives all of them to compare.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then /attach <image 1>, then /attach <image 2>, then /attach list to check (labels found in the code)
- **Needs:** a vision-capable model selected with /model, two image files

## S43.03 Screenshot interpretation.

- **Expected:** User shares a screenshot (captured or pasted) and the model explains what it shows.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then Ctrl+V in the message box (or /attach clipboard after copying a screenshot) (labels found in the code)
- **Needs:** a vision-capable model selected with /model, a screenshot on the clipboard

## S43.04 Document-image interpretation.

- **Expected:** User attaches a photo or scan of a document (incl. a scanned PDF) and the model reads and explains it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then /attach <photo or scan path> (labels found in the code)
- **Needs:** a vision-capable model for a photo, a document file (PDF or Office) or a scanned PDF

## S43.05 Chart interpretation.

- **Expected:** User attaches a chart image and the model interprets its data and trends.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then /attach <chart image path> (labels found in the code)
- **Needs:** a vision-capable model selected with /model, a chart image file

## S43.06 Diagram interpretation.

- **Expected:** User attaches a diagram image and the model explains its structure.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then /attach <diagram image path> (labels found in the code)
- **Needs:** a vision-capable model selected with /model, a diagram image file

## S43.07 Handwriting recognition.

- **Expected:** User attaches handwritten notes and the model transcribes or answers about them.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then /attach <photo of handwritten notes path> (labels found in the code)
- **Needs:** a vision-capable model selected with /model, a photo of handwritten notes

## S43.08 Visual text extraction.

- **Expected:** User extracts the text in an image (OCR) and can copy or reuse it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then /attach <image path}, then ask for the text (labels found in the code)
- **Needs:** a vision-capable model selected with /model, an image containing text

## S43.12 Object counting.

- **Expected:** User asks how many of something appear in an image and the vision model answers.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then /attach <image path>, then ask how many items (labels found in the code)
- **Needs:** a vision-capable model selected with /model, an image with countable items

## S43.13 Scene comparison.

- **Expected:** User attaches two scenes and the model describes the differences between them.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then /attach <scene 1 path>, then /attach <scene 2 path>, then a question (labels found in the code)
- **Needs:** a vision-capable model selected with /model, two scene images

## S43.14 Visual troubleshooting.

- **Expected:** User shares a photo or screenshot of a problem (device, error, setup) and gets troubleshooting steps.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:6263; apps/cli/src/lib.rs:8379
- **Where to find it:** agi, then /attach <photo or screenshot of the problem path>, then describe the problem (labels found in the code)
- **Needs:** a vision-capable model selected with /model, a photo or screenshot of a problem

## S43.18 High-resolution versus reduced-resolution handling.

- **Expected:** Images are processed at a resolution suited to the task, with a high-detail vs reduced-detail choice honoured end to end.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:8383; apps/cli/src/tui/tui_app.rs:6251; apps/cli/src/tui/tui_app.rs:872
- **Where to find it:** agi, then /attach --full <image path> and compare with /attach <image path> (labels found in the code)
- **Needs:** a vision-capable model selected with /model, a large detailed image
