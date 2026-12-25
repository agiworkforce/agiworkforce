---
id: "PLAN-web-048"
type: "test-plan"
title: "Web · 48. Voice conversation interface"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "48"
---
# Web · 48. Voice conversation interface

28 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S48.01 Voice entry from an existing chat.

- **Expected:** From an open existing chat, a control starts a voice conversation bound to that chat.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6956; apps/web/features/chat/pages/WebChatPage.tsx:5778 (quoted code not found in the file now); apps/web/features/chat/hooks/use-voice-session.ts:837; apps/web/app/api/voice/live/sessions/route.ts:331 (quoted code not found in the file now)
- **Where to find it:** Open an existing chat from the sidebar > empty message box > round button 'Start voice mode' (waveform icon, right end of the box) (labels found in the code)
- **Needs:** a signed-in account with voice access; a microphone; a cloud model selected

## S48.02 Start a new voice conversation.

- **Expected:** A control starts a brand-new voice conversation (a new chat is created for it).
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:5670 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:4959 (quoted code not found in the file now); apps/web/app/api/voice/live/sessions/route.ts:331 (quoted code not found in the file now)
- **Where to find it:** Sidebar > 'New chat' > empty message box > round button 'Start voice mode' (right end of the box) (labels found in the code)
- **Needs:** a signed-in account with voice access; a microphone; a cloud model selected

## S48.03 Integrated voice-and-text layout.

- **Expected:** Voice runs inside the chat view: the transcript of spoken turns appears in the same message list as typed turns.
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:7794; apps/web/features/chat/pages/WebChatPage.tsx:6739; apps/web/features/chat/pages/WebChatPage.tsx:5002 (quoted code not found in the file now)
- **Where to find it:** Open a chat that already has messages > round button 'Start voice mode' (right end of the message box) (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access

## S48.04 Separate full-screen voice layout.

- **Expected:** A separate full-screen voice layout exists (voice fills the view, transcript hidden or secondary).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:244 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:7717; apps/web/features/chat/stores/voice-session-store.ts:190
- **Where to find it:** Voice view > round orb in the middle of the screen (its name is 'Hide the transcript and focus the orb') (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access

## S48.05 Listening indicator.

- **Expected:** While the assistant is listening, a visible (and announced) listening state is shown.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/VoiceOrb.tsx:268; packages/ui/unified-chat/src/voice/voice-session-machine.ts:234; apps/web/features/chat/hooks/use-voice-session.ts:269 (quoted code not found in the file now)
- **Where to find it:** Voice view > round orb in the middle of the screen (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access

## S48.06 Speaking indicator.

- **Expected:** While the assistant speaks, a visible speaking state is shown.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/VoiceOrb.tsx:268; packages/ui/unified-chat/src/voice/voice-session-machine.ts:236; apps/web/features/chat/lib/live-voice-session.ts:955
- **Where to find it:** Voice view > round orb in the middle of the screen (labels found in the code)
- **Needs:** a microphone; a speaker or headphones; a signed-in account with voice access

## S48.07 Thinking/working indicator.

- **Expected:** While the assistant is working (thinking or running a tool), a thinking/working state is shown.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceOrb.tsx:27; apps/web/features/chat/components/Voice/voice-announcements.ts:8; apps/web/features/chat/lib/live-voice-session.ts:648 (quoted code not found in the file now)
- **Where to find it:** Voice view > line with a spinner under the orb reading 'Working on your request' (with a 'Stop the task' button) (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access

## S48.08 Waveform or amplitude visualization.

- **Expected:** A waveform or amplitude visual follows the live microphone or reply audio level during voice.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/VoiceOrb.tsx:192; apps/web/features/chat/lib/live-voice-session.ts:436
- **Where to find it:** Voice view > round orb in the middle of the screen (path not confirmed in the code; trust the screen)
- **Needs:** a microphone; a speaker or headphones; a signed-in account with voice access

## S48.09 Microphone mute.

- **Expected:** The user can mute and unmute the microphone without ending the voice conversation.
- **Code:** done. Evidence present: apps/web/features/chat/components/Voice/VoiceComposer.tsx:118; apps/web/features/chat/lib/live-voice-session.ts:786
- **Where to find it:** Voice view > bottom voice bar > round microphone button (named 'Turn off microphone') (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access

## S48.10 End conversation.

- **Expected:** A control ends the voice conversation, closing the session (and settling its usage).
- **Code:** done. Evidence present: apps/web/features/chat/components/Voice/VoiceComposer.tsx:138; apps/web/features/chat/hooks/use-voice-session.ts:504; apps/web/app/api/voice/live/sessions/[sessionId]/close/route.ts:165
- **Where to find it:** Voice view > bottom voice bar > round X button named 'End voice session' (right end) (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access

## S48.11 Pause/resume.

- **Expected:** The user can pause the whole voice conversation (mic and assistant) and resume it later without ending it.
- **Code:** done. Evidence moved: apps/web/features/chat/hooks/use-voice-session.ts:942; apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:445 (quoted code not found in the file now)
- **Where to find it:** Voice view > round '+' button at the left of the bottom bar > menu 'In this chat' > 'Pause call' (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access

## S48.13 Hands-free mode.

- **Expected:** A hands-free mode keeps listening across turns without a button press per turn.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:607; apps/web/features/chat/hooks/use-voice-session.ts:269 (quoted code not found in the file now); apps/web/features/chat/lib/live-voice-session.ts:1011
- **Where to find it:** no screen of its own. No hands-free switch was found in the code. The check is only whether a second turn needs no tap.
- **Needs:** a microphone; a speaker or headphones; a signed-in account with voice access

## S48.14 Interruption/barge-in.

- **Expected:** Speaking while the assistant talks interrupts its spoken reply (barge-in).
- **Code:** unverified. Evidence moved: apps/web/app/api/voice/live/sessions/route.ts:339 (quoted code not found in the file now)
- **Needs:** external-service
- **Where to find it:** no screen of its own. Unverified in the code. It depends on the external voice service, so the result may vary by session.
- **Needs:** a microphone; a speaker or headphones; a signed-in account with voice access; a live voice service

## S48.15 Voice picker.

- **Expected:** The user picks the assistant voice, and the chosen voice is the one the conversation speaks with.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceHeaderLabel.tsx:28; apps/web/features/chat/components/Voice/VoiceSettingsModal.tsx:231; apps/web/features/chat/lib/live-voice-session.ts:359 (quoted code not found in the file now); apps/web/app/api/voice/live/sessions/[sessionId]/settings/route.ts:94
- **Where to find it:** Voice view > gear button 'Voice settings' (next to 'Voice' in the header) > voice name between the arrows 'Previous voice' and 'Next voice' (labels found in the code)
- **Needs:** a microphone; a speaker or headphones; a signed-in account with voice access

## S48.16 Voice preview.

- **Expected:** The user can hear a sample of a voice before choosing it.
- **Code:** partial. Evidence present: apps/web/public/voice-samples/manifest.json:2
- **Known to be unfinished:** owner: run OPENAI_API_KEY=<server key> node scripts/generate-voice-samples.mjs from the repo root and commit apps/web/public/voice-samples (the manifest is empty, so Play sample stays hidden)
- **Where to find it:** Voice view > gear button 'Voice settings' > under the voice name, button 'Play sample' (labels found in the code)
- **Needs:** a signed-in account with voice access; a speaker or headphones

## S48.17 Language selection.

- **Expected:** The user can choose the spoken language of the voice conversation, and it is applied to recognition.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceSettingsModal.tsx:297; apps/web/features/chat/lib/live-voice-session.ts:363 (quoted code not found in the file now); apps/web/app/api/voice/live/sessions/route.ts:340 (quoted code not found in the file now)
- **Where to find it:** Voice view > gear button 'Voice settings' > 'Language' picker (first option 'Auto-detect') (labels found in the code)
- **Needs:** a microphone; a speaker or headphones; a signed-in account with voice access

## S48.19 Output-device selection.

- **Expected:** The user can choose which speaker (output device) voice plays through.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceComposer.tsx:139 (quoted code not found in the file now); apps/web/features/chat/components/Voice/AudioRoutePicker.tsx:90
- **Where to find it:** Voice view > gear button 'Voice settings' > 'Audio output' button (shows 'System default' or a device name) (labels found in the code)
- **Needs:** a browser that can switch speaker output (the code checks for this); a second audio output device

## S48.21 Captions.

- **Expected:** Live captions of both speakers can be shown during voice.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceComposer.tsx:146 (quoted code not found in the file now); apps/web/features/chat/components/Voice/VoiceCaptions.tsx:26; apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:176
- **Where to find it:** Voice view > round '+' button at the left of the bottom bar > 'This call' > 'Captions' (labels found in the code)
- **Needs:** a microphone; a speaker or headphones; a signed-in account with voice access

## S48.22 Transcript display.

- **Expected:** A transcript of the voice conversation is displayed and kept with the chat.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:6739; apps/web/features/chat/pages/WebChatPage.tsx:6770
- **Where to find it:** Open the chat after the voice call (the voice turns are saved as messages in that chat) (labels found in the code)
- **Needs:** a microphone; a speaker or headphones; a signed-in account with voice access

## S48.26 View tool results during Voice.

- **Expected:** Tool activity and results from a voice turn are viewable during the conversation.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:271 (quoted code not found in the file now); apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:304 (quoted code not found in the file now); apps/web/features/chat/hooks/use-voice-session.ts:392 (quoted code not found in the file now)
- **Where to find it:** Voice view > tool row above the orb after a tool runs; then, in the chat above, the 'Stopped thinking' or 'Thought for' link under an assistant reply opens 'Activity' (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access; a task that uses a tool

## S48.27 Approve an action during Voice.

- **Expected:** An action requested by voice that needs approval can be approved or denied without leaving voice.
- **Code:** done. Evidence moved: apps/web/features/chat/lib/live-voice-session.ts:409; apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:258 (quoted code not found in the file now)
- **Where to find it:** Voice view > card above the orb for an action that needs approval, with buttons such as 'Allow once', 'Allow for this chat' and 'Deny' (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access; a task that asks for approval

## S48.28 Open a generated document from Voice.

- **Expected:** A document generated during voice can be opened from the voice view.
- **Code:** done. Evidence moved: apps/web/lib/voice/live-voice-tool-runner.ts:128 (quoted code not found in the file now); apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:502
- **Where to find it:** Voice view > under the tool row, a link 'Open' followed by the file name (images show as a picture link) (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access; a task that creates a file

## S48.36 Reconnection state.

- **Expected:** When the voice connection drops, a reconnecting state is shown and the session reconnects (or says it could not).
- **Code:** done. Evidence present: apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:306; apps/web/features/chat/hooks/use-voice-session.ts:241
- **Where to find it:** Voice view > a line 'Reconnecting, attempt N of M' above the orb when the connection drops (labels found in the code)
- **Needs:** a microphone; a signed-in account with voice access; a way to drop the connection (for example Wi-Fi off)

## S48.37 Usage-limit notice.

- **Expected:** When voice usage is exhausted, the user sees a clear usage-limit notice in voice.
- **Code:** done. Evidence present: apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:349; apps/web/features/chat/lib/live-voice-session.ts:72; apps/web/app/api/voice/live/sessions/route.ts:370
- **Where to find it:** Voice view > notice with 'Upgrade' and 'Continue in text' when voice usage runs out (labels found in the code)
- **Needs:** an account whose voice usage is used up

## S48.38 Continue unfinished work in text.

- **Expected:** The user can leave voice and continue the same unfinished conversation by typing.
- **Code:** done. Evidence present: apps/web/features/chat/components/Voice/VoiceComposer.tsx:138; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/pages/WebChatPage.tsx:6770
- **Where to find it:** Voice view > X button 'End voice session' at the right end of the bottom bar (or Escape), then the normal message box (labels found in the code)
- **Needs:** a signed-in account with voice access; a microphone

## S48.39 Resume a previous voice conversation.

- **Expected:** The user can reopen a previous voice conversation and continue it by voice with its earlier turns as context.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6956; apps/web/app/api/voice/live/sessions/route.ts:494
- **Where to find it:** Open an earlier chat from the sidebar, then with the message field empty click Start voice mode (labels found in the code)
- **Needs:** a paid account

## S48.40 Remote coding-session voice control.

- **Expected:** The user can steer a remote coding session (running on another device) by voice.
- **Code:** done. Evidence moved: apps/web/features/remote-dispatch/components/RemoteComputerPage.tsx:365; apps/web/features/remote-dispatch/components/RemoteComputerPage.tsx:331 (quoted code not found in the file now); apps/web/features/code/components/CodeComposer.tsx:2109
- **Where to find it:** not found in the code. The remote coding page is at the route apps/web/app/code/computer/page.tsx, with a Task box that has a Start voice input button (dictation) and a Send to computer button, but RemoteComputerLink, which should link to it, has no caller in apps or features, so I could not confirm a menu path; the page offers dictated task text, not a voice conversation.
- **Needs:** a computer paired with the Desktop app

## S48.41 Separate spoken-response cancellation from task cancellation.

- **Expected:** The user can stop the spoken reply without cancelling the underlying task, and cancel the task separately.
- **Code:** done. Evidence present: apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:595
- **Where to find it:** Start voice mode, then while a task is running click Stop the task (labels found in the code)
- **Needs:** a paid account
