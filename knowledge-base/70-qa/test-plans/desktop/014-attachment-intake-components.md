---
id: "PLAN-desktop-014"
type: "test-plan"
title: "Desktop · 14. Attachment intake components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "14"
---
# Desktop · 14. Attachment intake components

27 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S14.01 Device file picker.

- **Expected:** The composer opens the device file chooser and the chosen file is attached to the next message.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:892; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7011; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2301; apps/web/features/chat/pages/WebChatPage.tsx (text found, layout changed); apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/hooks/use-attachments.ts:407; packages/contracts/cloud-contracts/src/chat-attachments.ts:321
- **Where to find it:** More composer options (+ button in the message box) > Add photos & files (labels found in the code)
- **Needs:** a file to upload

## S14.02 Drag-and-drop intake.

- **Expected:** Dropping files onto the chat attaches them to the next message.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3651 (quoted code not found in the file now); apps/web/features/chat/components/Composer/DragDropOverlay.tsx:45; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2301; apps/web/features/chat/pages/WebChatPage.tsx:7670
- **Where to find it:** Drag a file from Finder onto the chat window (overlay reads Drop files here) (labels found in the code)
- **Needs:** a file to drag from Finder

## S14.03 Paste-image intake.

- **Expected:** Pasting an image from the clipboard into the composer attaches it as an image.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5870; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2372; apps/web/features/chat/pages/WebChatPage.tsx:7670
- **Where to find it:** Message box in the chat composer, then Command+V after copying an image (path not confirmed in the code; trust the screen)
- **Needs:** an image on the clipboard

## S14.05 Photo-library selection.

- **Expected:** The user can pick one or more photos from the photo library and attach them.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:147; apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:892; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7011; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2301; apps/web/features/chat/pages/WebChatPage.tsx:7670
- **Where to find it:** More composer options > Add photos & files (labels found in the code)
- **Needs:** two or more photos

## S14.06 Screenshot capture.

- **Expected:** A composer control captures the screen and attaches the screenshot to the next message.
- **Code:** done. Evidence moved: apps/desktop/electron/main.ts:851; apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:857 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4461 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1827 (quoted code not found in the file now)
- **Where to find it:** Desktop menu File > Screenshot to Chat (or its keyboard shortcut) (labels found in the code)
- **Needs:** the Electron desktop app and Screen Recording permission for the app on macOS

## S14.07 Window capture.

- **Expected:** The user can pick a single application window and attach a capture of it.
- **Code:** done. Evidence moved: apps/desktop/electron/main.ts:851; apps/desktop/electron/main.ts:862; apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:857 (quoted code not found in the file now)
- **Where to find it:** Keyboard shortcut Window to Chat (no menu item) (labels found in the code)
- **Needs:** the Electron desktop app, Screen Recording permission, and a second app window in front

## S14.10 Library-file picker.

- **Expected:** The user can pick a file already in their product Library and attach it to a message.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7094; apps/web/features/chat/components/Composer/ComposerFilesMenu.tsx:261; apps/web/features/library/components/LibraryView.tsx:217; apps/web/features/chat/pages/WebChatPage.tsx:1541
- **Where to find it:** More composer options > Add from library (labels found in the code)
- **Needs:** a file already in the Library

## S14.11 Repository attachment.

- **Expected:** The user can attach a code repository (e.g. a GitHub repo) as the context for a task.
- **Code:** done. Evidence moved: apps/web/features/code/components/CodeComposer.tsx:687; apps/web/features/code/components/CodeComposer.tsx:718; apps/web/features/code/services/cloud-code-api.ts:363 (quoted code not found in the file now)
- **Where to find it:** Code page > Select repository (repository chip in the code composer) (labels found in the code)
- **Needs:** a connected code account with at least one repository (not checked)

## S14.15 Multiple-file selection.

- **Expected:** One pick action can select several files, and all of them are attached.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7012; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:7011; apps/web/features/chat/hooks/use-attachments.ts:524; apps/web/features/chat/pages/WebChatPage.tsx:7670
- **Where to find it:** More composer options > Add photos & files (labels found in the code)
- **Needs:** several files

## S14.16 Attachment thumbnail.

- **Expected:** An attached image shows a small visual thumbnail in the composer before sending.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/AttachmentPreview.tsx:225; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5769; apps/web/features/chat/hooks/use-attachments.ts:524; apps/web/features/chat/pages/WebChatPage.tsx:7670
- **Where to find it:** More composer options > Add photos & files (choose an image) (labels found in the code)
- **Needs:** an image file

## S14.17 File-type icon.

- **Expected:** Each non-image attachment shows an icon matching its file type (PDF, spreadsheet, code, other).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/AttachmentPreview.tsx:38 (quoted code not found in the file now); apps/web/features/chat/components/Composer/AttachmentPreview.tsx:226 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5769; apps/web/features/chat/hooks/use-attachments.ts:524
- **Where to find it:** More composer options > Add photos & files (choose a PDF, spreadsheet, code or other file) (labels found in the code)
- **Needs:** a PDF, a spreadsheet and a code file

## S14.18 Filename and file-size metadata.

- **Expected:** Each attachment shows its file name and size before sending.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/AttachmentPreview.tsx:222; apps/web/features/chat/components/Composer/AttachmentPreview.tsx:222
- **Where to find it:** More composer options > Add photos & files (labels found in the code)
- **Needs:** any file

## S14.19 Upload progress.

- **Expected:** While a file uploads, its chip shows that the upload is in progress.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/AttachmentPreview.tsx:138; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5769; apps/web/features/chat/pages/WebChatPage.tsx:2694
- **Where to find it:** More composer options > Add photos & files (choose a large file) (labels found in the code)
- **Needs:** a large file, and a slow connection helps the status stay visible

## S14.21 Indexing progress.

- **Expected:** A file added to searchable knowledge shows indexing progress and whether indexing finished or failed.
- **Code:** done. Evidence moved: apps/web/features/projects/components/KnowledgeFilesPanel.tsx:557 (quoted code not found in the file now); apps/web/features/projects/components/KnowledgeFilesPanel.tsx:121; apps/web/features/projects/components/ProjectSettingsDialog.tsx:414
- **Where to find it:** Projects > open a project > project settings > Files (Indexing for search status on each file) (labels found in the code)
- **Needs:** a project you own

## S14.22 Ready-to-use state.

- **Expected:** The composer makes clear when an attachment is ready and the message can be sent with it.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1904 (quoted code not found in the file now); apps/web/features/chat/components/Composer/AttachmentPreview.tsx:147; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5769
- **Where to find it:** no screen of its own. Code hides the progress line when a chip is ready, and no Ready word is shown; the tester can only see the absence of progress text.
- **Needs:** any file

## S14.23 Partial-extraction notice.

- **Expected:** When only part of a file could be read or it was cut to a size limit, the user is told.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/chat-attachment-hydration.ts:699; apps/web/app/api/llm/v1/chat/completions/lib/chat-attachment-hydration.ts:769; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4167; apps/web/app/api/llm/v1/chat/completions/lib/stream-transform.ts:969; apps/web/lib/hooks/useChatStream.ts:4705; apps/web/features/chat/components/messages/MessageBubble.tsx:3141
- **Where to find it:** Under your sent message (notice reads Only part of NAME was read because it is too long to read in full.) (labels found in the code)
- **Needs:** a long file (text or PDF)

## S14.24 Unsupported-file notice.

- **Expected:** Adding a file type the chat cannot read shows a notice naming the file and why.
- **Code:** done. Evidence present: apps/web/features/chat/hooks/use-attachments.ts:179; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:953; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4938; apps/web/features/chat/pages/WebChatPage.tsx:7670
- **Where to find it:** More composer options > Add photos & files (choose a file type the chat cannot read) (labels found in the code)
- **Needs:** a file the chat cannot read (for example an unusual binary type)

## S14.25 Password-protected-file notice.

- **Expected:** A password-protected file produces a notice that says it is locked and how to fix it.
- **Code:** done. Evidence moved: apps/web/lib/server/pdf-attachment-content.ts:264 (quoted code not found in the file now); apps/web/lib/server/pdf-attachment-content.ts:46; apps/web/app/api/llm/v1/chat/completions/lib/chat-attachment-hydration.ts:524
- **Where to find it:** More composer options > Add photos & files (choose a password-protected PDF), then send (labels found in the code)
- **Needs:** a password-protected PDF

## S14.26 Upload retry.

- **Expected:** A failed upload offers Retry on that file, which uploads it again.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/AttachmentPreview.tsx:162; apps/web/features/chat/pages/WebChatPage.tsx:2866; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5769
- **Where to find it:** Attachment chip under the message box (Retry on a failed upload) (labels found in the code)
- **Needs:** a way to make an upload fail (for example turning Wi-Fi off)

## S14.27 Upload cancellation.

- **Expected:** While a file is uploading the user can cancel that upload.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:2531; apps/web/features/chat/pages/WebChatPage.tsx:2902; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5774; apps/web/features/chat/components/Composer/AttachmentPreview.tsx:135
- **Where to find it:** Attachment chip under the message box, the X button while Uploading shows (labels found in the code)
- **Needs:** a large file so the upload lasts long enough to cancel

## S14.28 Attachment removal.

- **Expected:** Each attachment can be removed before sending, and a removed file is not sent.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/AttachmentPreview.tsx:185 (quoted code not found in the file now); apps/web/features/chat/hooks/use-attachments.ts:531; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5769
- **Where to find it:** Attachment chip under the message box, the X button (Remove NAME) (labels found in the code)
- **Needs:** two or more files

## S14.31 Duplicate-file treatment.

- **Expected:** Adding the same file twice is detected and handled visibly (skipped, merged or flagged) rather than sent twice silently.
- **Code:** done. Evidence moved: apps/web/features/chat/hooks/use-attachments.ts:258 (quoted code not found in the file now); apps/web/features/chat/hooks/use-attachments.ts:216
- **Where to find it:** More composer options > Add photos & files (choose the same file twice) (labels found in the code)
- **Needs:** one file

## S14.32 Per-file error display.

- **Expected:** When a file fails, the error is shown against that file (name and reason), not as one generic message.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/AttachmentPreview.tsx:152; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5769; apps/web/features/chat/hooks/use-attachments.ts:178 (quoted code not found in the file now)
- **Where to find it:** Attachment chip under the message box (error text under the failed file) (labels found in the code)
- **Needs:** a file that fails (for example an image larger than the image limit)

## S14.33 Batch-upload summary.

- **Expected:** After adding several files at once the user sees one summary of what was attached and what was refused.
- **Code:** done. Evidence present: apps/web/features/chat/hooks/use-attachments.ts:238; apps/web/features/chat/hooks/use-attachments.ts:447
- **Where to find it:** More composer options > Add photos & files (choose several files, with one that is refused) (labels found in the code)
- **Needs:** several files, including one that will be refused

## S14.34 File-retention explanation.

- **Expected:** The composer explains whether and how long attached files are kept.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:899
- **Where to find it:** More composer options > hover Add photos & files (tooltip) (labels found in the code)

## S14.35 Selected-model compatibility warning.

- **Expected:** If the selected model cannot read an attached file type, the composer warns before sending and offers a fix.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5445; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5425; apps/web/features/chat/pages/WebChatPage.tsx:7670
- **Where to find it:** New chat screen > attach a document or image with the attach control in the composer > choose a model that cannot read that file type from the model picker > the alert appears above the text box, with the buttons "Use Auto", "Remove attachments" and "Choose a compatible model" (labels found in the code)
- **Needs:** a Free account or a paid account, a file to upload (PDF for document, PNG or JPG for image), a model that cannot read that file type

## S14.36 Alternative processing-path explanation.

- **Expected:** When a file cannot go the normal way, the user is told the alternative (switch model or mode, convert, or what is sent instead).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5343; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5318; apps/web/features/chat/pages/WebChatPage.tsx:7670
- **Where to find it:** New chat screen > select a local model (on-device) from the model picker > attach a file in the composer > the alert appears above the text box with "Switch to a cloud model" and "Remove attachment" (labels found in the code)
- **Needs:** a local model available on the device (desktop app), a file to upload
