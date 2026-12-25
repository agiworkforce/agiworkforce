---
id: "PLAN-mobile-014"
type: "test-plan"
title: "Mobile · 14. Attachment intake components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "14"
---
# Mobile · 14. Attachment intake components

21 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S14.01 Device file picker.

- **Expected:** The composer opens the device file chooser and the chosen file is attached to the next message.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:722; apps/mobile/app/(app)/(tabs)/chat.tsx:1029; apps/mobile/app/(app)/(tabs)/chat.tsx:1426; apps/mobile/src/features/chat/components/ChatInput.tsx:247 (quoted code not found in the file now); apps/mobile/src/features/chat/utils/runComposerAttachmentPick.ts:19
- **Where to find it:** Chat screen > Add to chat (+) > File (AGI Cloud mode only) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a file on the phone

## S14.04 Camera capture.

- **Expected:** The composer offers a camera control that takes a photo and attaches it.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:697; apps/mobile/app/(app)/(tabs)/chat.tsx:949; apps/mobile/app/(app)/(tabs)/chat.tsx:1426; apps/mobile/src/features/chat/components/ChatInput.tsx:247 (quoted code not found in the file now)
- **Where to find it:** Chat screen > Add to chat (+) > Camera (labels found in the code)
- **Needs:** a phone with a camera; an account that has the camera capability (the Camera card is hidden otherwise)

## S14.05 Photo-library selection.

- **Expected:** The user can pick one or more photos from the photo library and attach them.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:705; apps/mobile/app/(app)/(tabs)/chat.tsx:1003; apps/mobile/app/(app)/(tabs)/chat.tsx:1426; apps/mobile/src/features/chat/components/ChatInput.tsx:247 (quoted code not found in the file now)
- **Where to find it:** Chat screen > Add to chat (+) > Photos (labels found in the code)
- **Needs:** a phone with at least one photo in the library

## S14.10 Library-file picker.

- **Expected:** The user can pick a file already in their product Library and attach it to a message.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:212 (quoted code not found in the file now); apps/mobile/src/features/chat/components/AddToChatSheet.tsx:420; apps/mobile/src/features/chat/components/AttachmentPreview.tsx:111 (quoted code not found in the file now)
- **Where to find it:** Chat screen > Add to chat (+) > Attach from Library (tap a file row) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one image or file already in its Library

## S14.15 Multiple-file selection.

- **Expected:** One pick action can select several files, and all of them are attached.
- **Code:** done. Evidence present: apps/mobile/app/(app)/(tabs)/chat.tsx:1037; apps/mobile/app/(app)/chat/[id].tsx:1609
- **Where to find it:** Chat screen > Add to chat (+) > Photos (select several); AGI Cloud mode > Add to chat (+) > File (select several) (labels found in the code)
- **Needs:** several photos on the phone, and for the File part an AGI Cloud account and several files

## S14.16 Attachment thumbnail.

- **Expected:** An attached image shows a small visual thumbnail in the composer before sending.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AttachmentPreview.tsx:101 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ChatInput.tsx:1665; apps/mobile/src/features/chat/components/ChatInput.tsx:247 (quoted code not found in the file now)
- **Where to find it:** Chat screen > Add to chat (+) > Photos (labels found in the code)
- **Needs:** a phone with a photo in the library

## S14.17 File-type icon.

- **Expected:** Each non-image attachment shows an icon matching its file type (PDF, spreadsheet, code, other).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AttachmentPreview.tsx:85 (quoted code not found in the file now); apps/mobile/src/features/chat/components/AttachmentPreview.tsx:313
- **Where to find it:** Chat screen > Add to chat (+) > File (AGI Cloud mode) (labels found in the code)
- **Needs:** an AGI Cloud account and one PDF, one spreadsheet and one code file

## S14.18 Filename and file-size metadata.

- **Expected:** Each attachment shows its file name and size before sending.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AttachmentPreview.tsx:187 (quoted code not found in the file now); apps/mobile/src/features/chat/components/AttachmentPreview.tsx:240 (quoted code not found in the file now)
- **Where to find it:** Chat screen > Add to chat (+) > File (AGI Cloud mode) (labels found in the code)
- **Needs:** an AGI Cloud account and a non-image file

## S14.19 Upload progress.

- **Expected:** While a file uploads, its chip shows that the upload is in progress.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AttachmentPreview.tsx:332; apps/mobile/src/features/chat/upload/uploadAttachment.ts:59; apps/mobile/src/features/chat/components/ChatInput.tsx:1665
- **Where to find it:** Chat screen > AGI Cloud mode > Add to chat (+) > File (labels found in the code)
- **Needs:** an AGI Cloud account and a large file

## S14.22 Ready-to-use state.

- **Expected:** The composer makes clear when an attachment is ready and the message can be sent with it.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AttachmentPreview.tsx:332; apps/mobile/src/features/chat/components/ChatInput.tsx:874; apps/mobile/src/features/chat/components/ChatInput.tsx:1665
- **Where to find it:** Chat screen > AGI Cloud mode > Add to chat (+) > Photos or File, then wait for the upload (labels found in the code)
- **Needs:** an AGI Cloud account

## S14.23 Partial-extraction notice.

- **Expected:** When only part of a file could be read or it was cut to a size limit, the user is told.
- **Code:** done. Evidence present: apps/mobile/services/streaming.ts:83
- **Where to find it:** Chat screen > AGI Cloud mode > Add to chat (+) > File, then send; read the line under your sent message (labels found in the code)
- **Needs:** an AGI Cloud account and a long document

## S14.24 Unsupported-file notice.

- **Expected:** Adding a file type the chat cannot read shows a notice naming the file and why.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/utils/attachmentValidation.ts:61 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ChatInput.tsx:247 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ChatInput.tsx:235
- **Where to find it:** Chat screen > AGI Cloud mode > Add to chat (+) > File (labels found in the code)
- **Needs:** an AGI Cloud account and a file the chat refuses

## S14.25 Password-protected-file notice.

- **Expected:** A password-protected file produces a notice that says it is locked and how to fix it.
- **Code:** done. Evidence moved: apps/mobile/services/attachmentContext.ts:27 (quoted code not found in the file now)
- **Where to find it:** not found in the code. The notice text is written only into the input sent to the model (apps/mobile/services/attachmentContext.ts:45), so no app-drawn notice was found; the File card that could attach a PDF is shown only in AGI Cloud mode (AddToChatSheet.tsx:720), where the password check runs on the server, which is not in this app's code. Searched apps/mobile for ENCRYPTED_PDF and password protected.
- **Needs:** a password-protected PDF

## S14.26 Upload retry.

- **Expected:** A failed upload offers Retry on that file, which uploads it again.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AttachmentPreview.tsx:393; apps/mobile/src/features/chat/components/ChatInput.tsx:1333; apps/mobile/src/features/chat/components/ChatInput.tsx:1665
- **Where to find it:** Chat screen > AGI Cloud mode > Add to chat (+) > Photos (upload fails), then tap Retry on the chip (labels found in the code)
- **Needs:** an AGI Cloud account and a way to switch the network off and on

## S14.27 Upload cancellation.

- **Expected:** While a file is uploading the user can cancel that upload.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AttachmentPreview.tsx:192; apps/mobile/src/features/chat/components/AttachmentPreview.tsx:476; apps/mobile/src/features/chat/upload/uploadAttachment.ts:59
- **Where to find it:** Chat screen > AGI Cloud mode > Add to chat (+) > File, then tap the small X on the uploading chip (labels found in the code)
- **Needs:** an AGI Cloud account and a large file

## S14.28 Attachment removal.

- **Expected:** Each attachment can be removed before sending, and a removed file is not sent.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AttachmentPreview.tsx:187; apps/mobile/src/features/chat/components/ChatInput.tsx (text found, layout changed); apps/mobile/src/features/chat/components/ChatInput.tsx:1665
- **Where to find it:** Chat screen > Add to chat (+) > Photos, then tap the small X on the chip (labels found in the code)
- **Needs:** a phone with at least two photos

## S14.31 Duplicate-file treatment.

- **Expected:** Adding the same file twice is detected and handled visibly (skipped, merged or flagged) rather than sent twice silently.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:657
- **Where to find it:** Chat screen > Add to chat (+) > Photos (pick the same photo twice) (labels found in the code)
- **Needs:** a phone with a photo in the library

## S14.32 Per-file error display.

- **Expected:** When a file fails, the error is shown against that file (name and reason), not as one generic message.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:235; apps/mobile/src/features/chat/components/AttachmentPreview.tsx:392; apps/mobile/src/features/chat/components/ChatInput.tsx:247 (quoted code not found in the file now)
- **Where to find it:** Chat screen > AGI Cloud mode > Add to chat (+) > File (pick several files, one refused) (labels found in the code)
- **Needs:** an AGI Cloud account and one file the chat refuses

## S14.33 Batch-upload summary.

- **Expected:** After adding several files at once the user sees one summary of what was attached and what was refused.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:235; apps/mobile/src/features/chat/components/ChatInput.tsx:247 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:1003
- **Where to find it:** Chat screen > AGI Cloud mode > Add to chat (+) > File (pick three or more files, one refused) (labels found in the code)
- **Needs:** an AGI Cloud account and three files, one refused

## S14.34 File-retention explanation.

- **Expected:** The composer explains whether and how long attached files are kept.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:461 (quoted code not found in the file now)
- **Where to find it:** Chat screen > Add to chat (+) (read the caption under the Add to Chat title) (labels found in the code)
- **Needs:** an AGI Cloud account; a temporary chat for the second check

## S14.36 Alternative processing-path explanation.

- **Expected:** When a file cannot go the normal way, the user is told the alternative (switch model or mode, convert, or what is sent instead).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/utils/attachmentValidation.ts:47 (quoted code not found in the file now); apps/mobile/src/features/chat/utils/attachmentValidation.ts:55 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ChatInput.tsx:247 (quoted code not found in the file now)
- **Where to find it:** Chat screen > AGI Cloud mode > Add to chat (+) > Photos (pick a HEIC photo) (labels found in the code)
- **Needs:** an AGI Cloud account and a HEIC photo on the phone
