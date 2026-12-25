---
id: "PLAN-cli-049"
type: "test-plan"
title: "CLI · 49. Dictation, transcription, and recording"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "49"
---
# CLI · 49. Dictation, transcription, and recording

9 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S49.01 Composer dictation.

- **Expected:** A microphone control in the composer turns speech into text in the message field.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** agi, then type /dictate in the message box (labels found in the code)
- **Needs:** a microphone, and a transcription route (a signed-in account, OPENAI_API_KEY, or the whisper program on PATH)

## S49.02 Editable transcription before send.

- **Expected:** The dictated transcript lands in the message field where the user can edit it before sending.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** agi, then type /dictate in the message box (labels found in the code)
- **Needs:** a microphone, and a transcription route (a signed-in account, OPENAI_API_KEY, or the whisper program on PATH)

## S49.03 Dictation language selection.

- **Expected:** The user can choose the dictation language, and recognition uses it.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** agi --voice-lang <code> at startup, or type /dictate <code> in the message box (labels found in the code)
- **Needs:** a microphone, and a transcription route (a signed-in account, OPENAI_API_KEY, or the whisper program on PATH)

## S49.05 Final transcript.

- **Expected:** When dictation ends, the final transcript is produced and delivered.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** agi, then type /dictate in the message box (labels found in the code)
- **Needs:** a microphone, and a transcription route (a signed-in account, OPENAI_API_KEY, or the whisper program on PATH)

## S49.06 Retry failed transcription.

- **Expected:** After a failed transcription the user can retry without starting over.
- **Code:** done. Evidence present: apps/cli/src/voice.rs:357
- **Where to find it:** agi, then type /dictate in the message box (labels found in the code)
- **Needs:** a microphone, and a way to make transcription fail such as no network

## S49.07 Discard recording.

- **Expected:** The user can discard a recording without inserting or sending anything.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** agi, then type /dictate in the message box (labels found in the code)
- **Needs:** a microphone, and a transcription route (a signed-in account, OPENAI_API_KEY, or the whisper program on PATH)

## S49.09 Batch transcription.

- **Expected:** A whole recording or file can be transcribed in one non-streaming (batch) request.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** no screen of its own. The code sends each whole recording as one upload (transcribe_managed and transcribe_openai_api in apps/cli/src/voice.rs), and recording stops at 120 seconds. No batch control is shown to the user.
- **Needs:** a microphone, and a transcription route (a signed-in account, OPENAI_API_KEY, or the whisper program on PATH)

## S49.17 Recording notice and consent interface.

- **Expected:** Before audio is captured, the user sees a notice of what is recorded and where it goes, and must agree.
- **Code:** done. Evidence present: apps/cli/src/voice.rs:379
- **Where to find it:** agi, then type /dictate in the message box (first use only) (labels found in the code)
- **Needs:** a microphone, and a transcription route (a signed-in account, OPENAI_API_KEY, or the whisper program on PATH)

## S49.19 Recording-duration display.

- **Expected:** While recording, the elapsed duration is shown.
- **Code:** done. Evidence moved: .github/workflows/release-cli.yml:229 (quoted code not found in the file now); apps/cli/src/voice.rs:1065
- **Where to find it:** agi, then type /dictate in the message box (labels found in the code)
- **Needs:** a microphone, and a transcription route (a signed-in account, OPENAI_API_KEY, or the whisper program on PATH)
