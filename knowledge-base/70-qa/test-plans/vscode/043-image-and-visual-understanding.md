---
id: "PLAN-vscode-043"
type: "test-plan"
title: "VS Code · 43. Image and visual understanding"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "43"
---
# VS Code · 43. Image and visual understanding

11 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S43.01 Single-image questions.

- **Expected:** User attaches one image and asks a question about it; the image reaches a vision-capable model with the question.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > click the message box and paste (Cmd+V) an image, drag an image file onto it, or + (Attach or use tools) > Picture (labels found in the code)
- **Needs:** an image file; a signed-in account

## S43.02 Multiple-image comparison.

- **Expected:** User attaches two or more images to one message and the model receives all of them to compare.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/cli/src/app_server/developer_host.rs:132; apps/cli/src/app_server/developer_host.rs:1672; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212
- **Where to find it:** AGI Code: Open Chat > drag several image files onto the composer, or paste several images into the message box (labels found in the code)
- **Needs:** two or more image files; a signed-in account

## S43.03 Screenshot interpretation.

- **Expected:** User shares a screenshot (captured or pasted) and the model explains what it shows.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > click the message box and paste (Cmd+V) a screenshot (labels found in the code)
- **Needs:** a screenshot on the clipboard; a signed-in account

## S43.04 Document-image interpretation.

- **Expected:** User attaches a photo or scan of a document (incl. a scanned PDF) and the model reads and explains it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > click the message box and paste (Cmd+V) a photo, or drag a photo file onto the composer (labels found in the code)
- **Needs:** a photo or scan saved as JPG or PNG; a signed-in account

## S43.05 Chart interpretation.

- **Expected:** User attaches a chart image and the model interprets its data and trends.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > drag a chart image onto the composer, or paste it into the message box (labels found in the code)
- **Needs:** a chart image file; a signed-in account

## S43.06 Diagram interpretation.

- **Expected:** User attaches a diagram image and the model explains its structure.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > drag a diagram image onto the composer, or paste it into the message box (labels found in the code)
- **Needs:** a diagram image file; a signed-in account

## S43.07 Handwriting recognition.

- **Expected:** User attaches handwritten notes and the model transcribes or answers about them.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > drag a photo of handwritten notes onto the composer, or paste it into the message box (labels found in the code)
- **Needs:** a photo of handwriting saved as JPG or PNG; a signed-in account

## S43.08 Visual text extraction.

- **Expected:** User extracts the text in an image (OCR) and can copy or reuse it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > attach an image, ask for its text, then copy the text from the reply (labels found in the code)
- **Needs:** an image with readable text; a signed-in account

## S43.12 Object counting.

- **Expected:** User asks how many of something appear in an image and the vision model answers.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > attach an image, then ask how many items appear in it (labels found in the code)
- **Needs:** a photo with countable objects; a signed-in account

## S43.13 Scene comparison.

- **Expected:** User attaches two scenes and the model describes the differences between them.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > drag two scene images onto the composer, or paste them into the message box (labels found in the code)
- **Needs:** two scene photos as image files; a signed-in account

## S43.14 Visual troubleshooting.

- **Expected:** User shares a photo or screenshot of a problem (device, error, setup) and gets troubleshooting steps.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7703; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2212; apps/cli/src/app_server/developer_host.rs:1672
- **Where to find it:** AGI Code: Open Chat > drag a screenshot or photo of the problem onto the composer, or paste it into the message box (labels found in the code)
- **Needs:** a screenshot or photo of a problem as an image file; a signed-in account
