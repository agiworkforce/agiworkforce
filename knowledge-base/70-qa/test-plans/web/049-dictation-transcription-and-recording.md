---
id: "PLAN-web-049"
type: "test-plan"
title: "Web · 49. Dictation, transcription, and recording"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "49"
---
# Web · 49. Dictation, transcription, and recording

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S49.01 Composer dictation.

- **Expected:** A microphone control in the composer turns speech into text in the message field.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6942; apps/web/features/chat/hooks/use-dictation.ts:101 (quoted code not found in the file now); apps/web/features/chat/stores/voice-input-store.ts:150 (quoted code not found in the file now); apps/web/app/api/voice/transcribe/route.ts:29
- **Earlier check in the running app:** UI_ONLY: E027 [UI_ONLY; scoped settings observation]: Dictation switch and language selector visible; no microphone recording.
- **Where to find it:** Message box > microphone button (no visible text; its label is "Start voice input"), then "Stop recording and edit the transcript" (labels found in the code)
- **Needs:** a microphone

## S49.02 Editable transcription before send.

- **Expected:** The dictated transcript lands in the message field where the user can edit it before sending.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/DictationStrip.tsx:20; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2033
- **Where to find it:** Message box > microphone button "Start voice input", then "Stop recording and edit the transcript" (labels found in the code)
- **Needs:** a microphone

## S49.03 Dictation language selection.

- **Expected:** The user can choose the dictation language, and recognition uses it.
- **Code:** done. Evidence present: apps/web/features/settings/sections/VoiceSection.tsx:189; apps/web/features/chat/stores/voice-input-store.ts:229
- **Earlier check in the running app:** UI_ONLY: E027 [UI_ONLY; scoped settings observation]: Dictation switch and language selector visible; no microphone recording.
- **Where to find it:** Settings > Capabilities > Voice > "Dictation language" (dropdown under the Dictation switch) (labels found in the code)
- **Needs:** a microphone

## S49.05 Final transcript.

- **Expected:** When dictation ends, the final transcript is produced and delivered.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/DictationStrip.tsx:101; apps/web/features/chat/hooks/use-dictation.ts:139 (quoted code not found in the file now); apps/web/app/api/voice/transcribe/route.ts:29
- **Where to find it:** Message box > "Start voice input" microphone button, then "Stop recording and edit the transcript" (labels found in the code)
- **Needs:** a microphone

## S49.06 Retry failed transcription.

- **Expected:** After a failed transcription the user can retry without starting over.
- **Code:** done. Evidence moved: apps/web/features/chat/stores/voice-input-store.ts:269 (quoted code not found in the file now); apps/web/features/chat/stores/voice-input-store.ts:278 (quoted code not found in the file now); apps/web/features/chat/hooks/use-dictation.ts:227
- **Where to find it:** Message box > "Start voice input" microphone button; on failure the strip shows "Try again" (labels found in the code)
- **Needs:** a microphone; a way to make transcription fail (the code does not say how a tester should cause a failure)

## S49.07 Discard recording.

- **Expected:** The user can discard a recording without inserting or sending anything.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/DictationStrip.tsx:18; apps/web/features/chat/hooks/use-dictation.ts:152 (quoted code not found in the file now)
- **Where to find it:** Message box > "Start voice input" microphone button, then the round "Discard recording" button at the left of the strip (labels found in the code)
- **Needs:** a microphone

## S49.09 Batch transcription.

- **Expected:** A whole recording or file can be transcribed in one non-streaming (batch) request.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6942; apps/web/features/chat/hooks/use-dictation.ts:101 (quoted code not found in the file now); apps/web/features/chat/stores/voice-input-store.ts:150 (quoted code not found in the file now); apps/web/app/api/voice/transcribe/route.ts:29
- **Where to find it:** no screen of its own. The transcription handler file does not name its mode; batch behaviour is inferred from the single POST and the Transcribing state, not verified against a running request.
- **Needs:** a microphone

## S49.10 Streaming transcription.

- **Expected:** Speech is transcribed as it streams, with text arriving during speech.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceComposer.tsx:146 (quoted code not found in the file now); apps/web/features/chat/lib/live-voice-session.ts:1011
- **Where to find it:** Message box (empty) > "Start voice mode" button, then the live call screen with "End voice session" (labels found in the code)
- **Needs:** a microphone

## S49.17 Recording notice and consent interface.

- **Expected:** Before audio is captured, the user sees a notice of what is recorded and where it goes, and must agree.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. Searched apps/web for notice, agree, consent and recorded in the voice, composer, dictation and live-voice files; found no recording notice. The only consent code is for named model providers (apps/web/features/models), which is unrelated.
- **Needs:** a microphone

## S49.25 Transcript export.

- **Expected:** The user can export a recording transcript as a file.
- **Code:** done. Evidence present: apps/web/features/chat/lib/live-voice-session.ts:1
- **Where to find it:** not found in the code. No transcript-only export found. The nearest is "Export…" in the conversation title menu (apps/web/features/chat/components/ConversationTitleMenu.tsx), which exports the whole conversation, not a recording transcript.
- **Needs:** a conversation with dictated or voice text

## S49.27 Retention and deletion controls.

- **Expected:** Recordings and transcripts have retention settings and can be deleted.
- **Code:** done. Evidence present: apps/web/features/chat/stores/voice-input-store.ts:1
- **Where to find it:** not found in the code. No retention or delete control for voice recordings or transcripts found. The only retention control is the workspace "Retention window" in apps/web/features/settings/sections/WorkspacePolicySection.tsx, which is not shown to be about voice. The store has an internal clearTranscript (apps/web/features/chat/stores/voice-input-store.ts), with no button found.

## S49.30 Undo inserted text.

- **Expected:** Text inserted by dictation can be undone with the normal undo action.
- **Code:** unverified. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2026
- **Needs:** live-web
- **Where to find it:** no screen of its own. Dictated text is added with appendText (ChatComposerNew.tsx ~line 1996), and clear and setText purge undo history (ChatComposerNew.tsx ~line 1968); whether this insert joins undo history was not verified in a running app.
- **Needs:** a microphone
