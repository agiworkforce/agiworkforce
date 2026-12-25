---
id: "PLAN-mobile-049"
type: "test-plan"
title: "Mobile · 49. Dictation, transcription, and recording"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "49"
---
# Mobile · 49. Dictation, transcription, and recording

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S49.01 Composer dictation.

- **Expected:** A microphone control in the composer turns speech into text in the message field.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:2245; apps/mobile/src/features/voice/components/VoiceInputButton.tsx:139 (quoted code not found in the file now); apps/mobile/src/features/voice/services/voiceInput.ts:438
- **Where to find it:** Settings > Voice > turn on "Voice Input"; then open any chat and tap the microphone button in the message field (labels found in the code)
- **Needs:** a microphone, phone width or Mac/iPhone with mic permission; the mic button only appears when Voice Input is on and the on-device recognizer is available

## S49.02 Editable transcription before send.

- **Expected:** The dictated transcript lands in the message field where the user can edit it before sending.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:2363; apps/mobile/src/features/chat/components/ChatInput.tsx:237 (quoted code not found in the file now)
- **Where to find it:** Open a chat > microphone button > "Stop recording" (square); the text lands in the message field (labels found in the code)
- **Needs:** a microphone; phone width recommended

## S49.03 Dictation language selection.

- **Expected:** The user can choose the dictation language, and recognition uses it.
- **Code:** done. Evidence present: apps/mobile/src/features/voice/services/speechSettings.ts:17; apps/mobile/src/features/settings/voice-language/index.tsx:197
- **Where to find it:** Settings > Voice > "Speech language" (labels found in the code)
- **Needs:** a microphone

## S49.05 Final transcript.

- **Expected:** When dictation ends, the final transcript is produced and delivered.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:2386; apps/mobile/src/features/voice/components/VoiceInputButton.tsx:160 (quoted code not found in the file now)
- **Where to find it:** Open a chat > microphone button > speak > "Stop recording"; the final transcript appears in the message field (labels found in the code)
- **Needs:** a microphone

## S49.06 Retry failed transcription.

- **Expected:** After a failed transcription the user can retry without starting over.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:1377; apps/mobile/src/features/chat/components/ChatInput.tsx:2257
- **Where to find it:** Open a chat > microphone button > stay silent or fail > alert "Didn't catch that" > "Try again" (labels found in the code)
- **Needs:** a microphone

## S49.07 Discard recording.

- **Expected:** The user can discard a recording without inserting or sending anything.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:1948; apps/mobile/src/features/voice/components/VoiceInputButton.tsx:203 (quoted code not found in the file now)
- **Where to find it:** Open a chat > microphone button > while recording tap "Cancel recording" (the X) (labels found in the code)
- **Needs:** a microphone

## S49.09 Batch transcription.

- **Expected:** A whole recording or file can be transcribed in one non-streaming (batch) request.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/voice.tsx:192 (quoted code not found in the file now); apps/mobile/src/features/voice/services/voiceInput.ts:495
- **Where to find it:** not found in the code. Found the batch path: TranscribeIntent.swift (title "Transcribe with AGI") hands an audio file to the app, and app/_layout.tsx (case 'transcribe') opens app/(app)/voice.tsx, which calls transcribeAudioFile in one request (voice.tsx lines 324-358, voiceInput.ts non-streaming path). I could not confirm from the code how a person starts that intent on the phone (the Shortcuts app or the Share sheet), so the path is left empty. Searched: rg for audioUri, transcribe and Transcribe with AGI in apps/mobile.
- **Needs:** an iPhone with a short audio recording saved in the Files app

## S49.10 Streaming transcription.

- **Expected:** Speech is transcribed as it streams, with text arriving during speech.
- **Code:** done. Evidence present: apps/mobile/src/features/voice/components/LiveVoiceBar.tsx:440; apps/mobile/src/features/voice/services/liveVoiceSession.ts:663
- **Where to find it:** Settings > Voice > turn on "Voice Input"; open a chat > microphone button > speak; words appear in the field before you stop (labels found in the code)
- **Needs:** a microphone; an iPhone with on-device speech recognition for the live text

## S49.17 Recording notice and consent interface.

- **Expected:** Before audio is captured, the user sees a notice of what is recorded and where it goes, and must agree.
- **Code:** done. Evidence moved: apps/mobile/src/features/voice/components/VoiceOnboardingSheet.tsx:67; apps/mobile/src/features/voice/components/VoiceInputButton.tsx:298 (quoted code not found in the file now)
- **Where to find it:** Settings > Voice > turn on "Voice Input"; open a chat > tap the microphone button the first time > "Dictation" sheet > "Continue" (labels found in the code)
- **Needs:** a microphone; the sheet only appears the first time, so use an account or device that has not seen dictation yet

## S49.25 Transcript export.

- **Expected:** The user can export a recording transcript as a file.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2837; apps/mobile/src/features/chat/components/ConversationExportSheet.tsx:129
- **Where to find it:** Open a chat that has a dictated message > the chat's action menu > "Export" > "Export as Text" or "Export as Markdown" or "Export as PDF" (labels found in the code)
- **Needs:** a chat with at least one message

## S49.27 Retention and deletion controls.

- **Expected:** Recordings and transcripts have retention settings and can be deleted.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/chat/[id].tsx:1155 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No recording or dictation retention or delete control was found. Audio is not kept (ChatInput.tsx: "Audio isn't saved, so say it again."). Transcripts are chat messages, so they follow chat deletion. The only "Data retention" row is cloud-only (src/features/settings/cloud-privacy/index.tsx:44). Searched rg for retention, recording delete and transcript delete in apps/mobile/app and src.

## S49.30 Undo inserted text.

- **Expected:** Text inserted by dictation can be undone with the normal undo action.
- **Code:** unverified. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:237 (quoted code not found in the file now)
- **Needs:** device
- **Where to find it:** not found in the code. Searched rg -i undo in apps/mobile/src/features/chat/components/ChatInput.tsx and apps/mobile/src/features/voice: no match. The dictated text is inserted by the app's own state update, so whether the normal undo action reverts it was not verified from code.
- **Needs:** a device
