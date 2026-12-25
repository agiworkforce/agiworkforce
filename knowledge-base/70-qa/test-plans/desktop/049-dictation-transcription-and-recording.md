---
id: "PLAN-desktop-049"
type: "test-plan"
title: "Desktop · 49. Dictation, transcription, and recording"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "49"
---
# Desktop · 49. Dictation, transcription, and recording

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S49.01 Composer dictation.

- **Expected:** A microphone control in the composer turns speech into text in the message field.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6942; apps/web/features/chat/hooks/use-dictation.ts:101 (quoted code not found in the file now); apps/web/features/chat/stores/voice-input-store.ts:150 (quoted code not found in the file now); apps/web/app/api/voice/transcribe/route.ts:29; apps/desktop/electron/permissionPolicy.ts:56
- **Where to find it:** Chat message box (composer) > Start voice input (microphone button beside the send button) (labels found in the code)
- **Needs:** a microphone; a browser that supports voice input (Chrome or Edge per the button hint)

## S49.02 Editable transcription before send.

- **Expected:** The dictated transcript lands in the message field where the user can edit it before sending.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/DictationStrip.tsx:20; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2033
- **Where to find it:** Chat message box (composer) > Start voice input > Stop recording and edit the transcript (labels found in the code)
- **Needs:** a microphone

## S49.03 Dictation language selection.

- **Expected:** The user can choose the dictation language, and recognition uses it.
- **Code:** done. Evidence present: apps/web/features/settings/sections/VoiceSection.tsx:189; apps/web/features/chat/stores/voice-input-store.ts:229
- **Where to find it:** Settings > Capabilities > Voice > Dictation language (dropdown; the Settings path to the Voice section was not traced) (labels found in the code)
- **Needs:** a microphone; a second language you can speak

## S49.05 Final transcript.

- **Expected:** When dictation ends, the final transcript is produced and delivered.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/DictationStrip.tsx:101; apps/web/features/chat/hooks/use-dictation.ts:139 (quoted code not found in the file now)
- **Where to find it:** Chat message box (composer) > Start voice input > Stop recording and edit the transcript (labels found in the code)
- **Needs:** a microphone

## S49.06 Retry failed transcription.

- **Expected:** After a failed transcription the user can retry without starting over.
- **Code:** done. Evidence moved: apps/web/features/chat/stores/voice-input-store.ts:269 (quoted code not found in the file now); apps/web/features/chat/stores/voice-input-store.ts:278 (quoted code not found in the file now); apps/web/features/chat/hooks/use-dictation.ts:227; apps/web/features/desktop-host/hooks/use-desktop-voice-hotkey.ts:19
- **Where to find it:** Chat message box (composer) > Start voice input > Stop recording and edit the transcript > Try again (shown after an error) (labels found in the code)
- **Needs:** a microphone; a way to switch off the internet (for example Wi-Fi off)

## S49.07 Discard recording.

- **Expected:** The user can discard a recording without inserting or sending anything.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/DictationStrip.tsx:18; apps/web/features/chat/hooks/use-dictation.ts:152 (quoted code not found in the file now)
- **Where to find it:** Chat message box (composer) > Start voice input > Discard recording (round X button at the left of the strip) (labels found in the code)
- **Needs:** a microphone

## S49.09 Batch transcription.

- **Expected:** A whole recording or file can be transcribed in one non-streaming (batch) request.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6942; apps/web/features/chat/hooks/use-dictation.ts:101 (quoted code not found in the file now); apps/web/features/chat/stores/voice-input-store.ts:150 (quoted code not found in the file now); apps/web/app/api/voice/transcribe/route.ts:29
- **Where to find it:** no screen of its own. The batch request is transcribeViaServer in apps/web/features/chat/stores/voice-input-store.ts, posting to apps/web/app/api/voice/transcribe/route.ts; I did not read the route body.
- **Needs:** a microphone

## S49.10 Streaming transcription.

- **Expected:** Speech is transcribed as it streams, with text arriving during speech.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceComposer.tsx:146 (quoted code not found in the file now); apps/web/features/chat/lib/live-voice-session.ts:1011
- **Where to find it:** Chat message box (composer) with empty text > Start voice mode (voice entry button on the right) (labels found in the code)
- **Needs:** a microphone; a plan that allows voice mode (not checked)

## S49.17 Recording notice and consent interface.

- **Expected:** Before audio is captured, the user sees a notice of what is recorded and where it goes, and must agree.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. Searched apps/web/features/chat/components/Voice, apps/web/features/chat/components/Composer and VoiceSection.tsx for consent, recorded and notice; no pre-capture consent screen found. The only related text is the microphone purpose Dictation and voice conversations in packages/contracts/local-runtime/src/desktop-privacy.ts, which is a system permission review line, not a shown notice.
- **Needs:** a microphone; a fresh start of voice capture

## S49.25 Transcript export.

- **Expected:** The user can export a recording transcript as a file.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:7934
- **Where to find it:** Open a conversation > conversation title menu > Export… (some labels not found in the code; trust the screen)
- **Needs:** a conversation with dictated text

## S49.27 Retention and deletion controls.

- **Expected:** Recordings and transcripts have retention settings and can be deleted.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:6770; apps/web/app/api/chat/conversations/[id]/route.ts:592
- **Where to find it:** Open a conversation > conversation title menu > Delete (retention window is in the workspace policy settings and needs a workspace admin) (labels found in the code)
- **Needs:** a conversation; a workspace admin account to see retention settings

## S49.30 Undo inserted text.

- **Expected:** Text inserted by dictation can be undone with the normal undo action.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. Dictated text is added through appendComposerMessage in apps/web/features/chat/components/Composer/ChatComposerNew.tsx; I searched ChatComposerNew.tsx and use-dictation.ts for undo and found no dictation-specific undo handling, so Cmd+Z behaviour is unverified.
- **Needs:** a microphone; a chat message box
