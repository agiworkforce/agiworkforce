---
id: "PLAN-chrome-014"
type: "test-plan"
title: "Chrome · 14. Attachment intake components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "14"
---
# Chrome · 14. Attachment intake components

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S14.01 Device file picker.

- **Expected:** The composer opens the device file chooser and the chosen file is attached to the next message.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:10064; apps/extension/src/side_panel.ts:14680; apps/extension/src/side_panel.ts:10368
- **Where to find it:** Composer > + button (its tooltip is "Add attachment") > Upload from device (path not confirmed in the code; trust the screen)
- **Needs:** a file to upload, and an account where file uploads are allowed (the Upload from device item is hidden otherwise)

## S14.02 Drag-and-drop intake.

- **Expected:** Dropping files onto the chat attaches them to the next message.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:15818; apps/extension/src/side_panel.ts:15822; apps/extension/src/side_panel.ts:10368
- **Where to find it:** Composer > drag a file from Finder onto the message box (path not confirmed in the code; trust the screen)
- **Needs:** a file to drag, and an account where file uploads are allowed

## S14.03 Paste-image intake.

- **Expected:** Pasting an image from the clipboard into the composer attaches it as an image.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14584; apps/extension/src/side_panel.ts:10343
- **Where to find it:** Composer > click the message box and press Command-V after copying an image (path not confirmed in the code; trust the screen)
- **Needs:** an image on the clipboard, and an account where file uploads are allowed

## S14.05 Photo-library selection.

- **Expected:** The user can pick one or more photos from the photo library and attach them.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:9843 (quoted code not found in the file now); apps/extension/src/side_panel.ts:10343
- **Where to find it:** not found in the code. Searched for "photo" and "library" in apps/extension/src and apps/extension/_locales/en. No photo-library control was found; the only file route is Upload from device, which opens the file chooser.

## S14.06 Screenshot capture.

- **Expected:** A composer control captures the screen and attaches the screenshot to the next message.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14630; apps/extension/src/background.ts:5610; apps/extension/src/side_panel.ts:5238 (quoted code not found in the file now)
- **Where to find it:** Composer > + button > Take a screenshot (labels found in the code)
- **Needs:** a regular website open in the active tab, and an account where file uploads are allowed (the item is disabled otherwise)

## S14.08 URL attachment.

- **Expected:** The user can attach a web page by its URL so its content is used as context for the message.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14832; apps/extension/src/side_panel.ts:14892; apps/extension/src/side_panel.ts:5834 (quoted code not found in the file now)
- **Where to find it:** Composer > + button > Add a web page by link (path not confirmed in the code; trust the screen)
- **Needs:** a web address on a site the extension has approved

## S14.15 Multiple-file selection.

- **Expected:** One pick action can select several files, and all of them are attached.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14681
- **Where to find it:** Composer > + button > Upload from device (path not confirmed in the code; trust the screen)
- **Needs:** two or three files to upload, and an account where file uploads are allowed

## S14.16 Attachment thumbnail.

- **Expected:** An attached image shows a small visual thumbnail in the composer before sending.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:10426; apps/extension/src/side_panel.ts:10716; apps/extension/src/side_panel.ts:5238 (quoted code not found in the file now)
- **Where to find it:** Composer > + button > Upload from device (path not confirmed in the code; trust the screen)
- **Needs:** an image file, and an account where file uploads are allowed

## S14.22 Ready-to-use state.

- **Expected:** The composer makes clear when an attachment is ready and the message can be sent with it.
- **Code:** done. Evidence present: apps/extension/_locales/en/messages.json:332; apps/extension/src/side_panel.ts:10787; apps/extension/src/side_panel.ts:10343
- **Where to find it:** Composer > + button > Upload from device, then look under the file name in the attachment bar (path not confirmed in the code; trust the screen)
- **Needs:** a file to upload, and an account where file uploads are allowed

## S14.24 Unsupported-file notice.

- **Expected:** Adding a file type the chat cannot read shows a notice naming the file and why.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:10356
- **Where to find it:** Composer > + button > Upload from device (path not confirmed in the code; trust the screen)
- **Needs:** a file the chat cannot read, such as a .zip or .docx file

## S14.28 Attachment removal.

- **Expected:** Each attachment can be removed before sending, and a removed file is not sent.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:5325 (quoted code not found in the file now); apps/extension/src/side_panel.ts:10716
- **Where to find it:** Composer > attachment chip > its remove control (tooltip "Remove <file name>") (path not confirmed in the code; trust the screen)
- **Needs:** two files to upload, and an account where file uploads are allowed

## S14.32 Per-file error display.

- **Expected:** When a file fails, the error is shown against that file (name and reason), not as one generic message.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:10356; apps/extension/src/side_panel.ts:10192; apps/extension/src/side_panel.ts:10779
- **Where to find it:** Composer > + button > Upload from device (path not confirmed in the code; trust the screen)
- **Needs:** a file over the size limit, and a way to make an upload fail (for example turning Wi-Fi off)

## S14.34 File-retention explanation.

- **Expected:** The composer explains whether and how long attached files are kept.
- **Code:** done. Evidence moved: apps/extension/_locales/en/messages.json:593 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5376 (quoted code not found in the file now); apps/extension/src/side_panel.ts:10716; apps/extension/src/side_panel.ts:10343
- **Where to find it:** Composer > + button > Temporary chat (hover for the full text) (path not confirmed in the code; trust the screen)
- **Needs:** an account that can use Temporary chat
