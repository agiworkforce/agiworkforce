---
id: "PLAN-chrome-049"
type: "test-plan"
title: "Chrome · 49. Dictation, transcription, and recording"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "49"
---
# Chrome · 49. Dictation, transcription, and recording

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S49.01 Composer dictation.

- **Expected:** A microphone control in the composer turns speech into text in the message field.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:10170 (quoted code not found in the file now); apps/extension/src/features/side-panel/voice.ts:81 (quoted code not found in the file now)
- **Where to find it:** Side panel > composer at the bottom of the chat > microphone button labelled "Voice input" (path not confirmed in the code; trust the screen)
- **Needs:** a microphone and Chrome microphone permission for the extension. The button is hidden unless the account's voice capability allows it; that capability source was not in apps/extension, so a Free or other plan may not show it.

## S49.02 Editable transcription before send.

- **Expected:** The dictated transcript lands in the message field where the user can edit it before sending.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:10170 (quoted code not found in the file now); apps/extension/src/features/side-panel/voice.ts:96 (quoted code not found in the file now)
- **Where to find it:** Side panel > composer at the bottom of the chat > microphone button labelled "Voice input" (path not confirmed in the code; trust the screen)
- **Needs:** a microphone and Chrome microphone permission

## S49.03 Dictation language selection.

- **Expected:** The user can choose the dictation language, and recognition uses it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:7466 (quoted code not found in the file now); apps/extension/src/features/side-panel/voice.ts:82 (quoted code not found in the file now)
- **Where to find it:** Side panel > More button > "Extension settings" (opens the options page) > left navigation "Options" > "Dictation" row, select box below it (path not confirmed in the code; trust the screen)
- **Needs:** none (a microphone only to test that recognition uses the chosen language)

## S49.05 Final transcript.

- **Expected:** When dictation ends, the final transcript is produced and delivered.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:10170 (quoted code not found in the file now); apps/extension/src/features/side-panel/voice.ts:81 (quoted code not found in the file now)
- **Where to find it:** Side panel > composer at the bottom of the chat > microphone button labelled "Voice input" (path not confirmed in the code; trust the screen)
- **Needs:** a microphone and Chrome microphone permission

## S49.30 Undo inserted text.

- **Expected:** Text inserted by dictation can be undone with the normal undo action.
- **Code:** unverified. Evidence moved: apps/extension/src/features/side-panel/voice.ts:96 (quoted code not found in the file now)
- **Needs:** live-web
- **Where to find it:** Side panel > composer at the bottom of the chat > microphone button "Voice input" > then click into the message field and press Command+Z (path not confirmed in the code; trust the screen)
- **Needs:** a microphone and Chrome microphone permission
