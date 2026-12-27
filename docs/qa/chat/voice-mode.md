# Voice mode

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Talking with the assistant: the sound-bars button, the call screen, its settings and samples, the microphone and camera questions, and leaving. Dictation into the message box is in `chat/composer-drafts-queue-and-files.md`. Live voice does not go through the test model, so every step that needs a working call is written and marked BLOCKED.

## Covers

- `panel:web/voice-entry-button`
- `dialog:web/voice-mode-surface`
- `panel:web/voice-composer`
- `panel:web/voice-header-label`
- `outside:browser/microphone-permission`
- `shortcut:web/toggle-voice`
- `panel:web/voice-orb`
- `dialog:web/voice-settings`
- `panel:web/voice-sample-button`
- `menu:web/audio-route-picker`
- `menu:web/voice-chat-dock`
- `panel:web/voice-activity-panel`
- `panel:web/voice-activity-affordance`
- `outside:browser/camera-and-screen-permission`

## Flow VOICE-01: Start voice mode, answer the microphone question and leave

Covers: `panel:web/voice-entry-button`, `dialog:web/voice-mode-surface`, `panel:web/voice-composer`, `panel:web/voice-header-label`, `outside:browser/microphone-permission`, `shortcut:web/toggle-voice`, `panel:web/voice-orb`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: Chrome has not decided about the microphone for this address (the padlock in the address bar shows no microphone line). The message box is empty.
- Anchors: at the right end of the message box sound bars ("Start voice mode"); the question "What do you want to get done?" above; the sidebar on the left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the sound bars ("Start voice mode") | The message box is replaced by the voice screen (an orb, a field "Type" and "End"), and Chrome asks to use the microphone | 10 s |
| 2 | Click "Block" in the browser's question | The screen says "Microphone access was denied. Allow the microphone for this site in your browser settings, then try again." with "Try again" | 15 s |
| 3 | Click "End" (read aloud "End voice session") | The message box is back and can be typed in | 5 s |
| 4 | Click the padlock in the address bar and set the microphone to "Ask" | The setting is saved; Chrome may ask to reload | 10 s |
| 5 | Reload | The chat page with the sound bars | 15 s |
| 6 | Press Command Shift Y | The voice screen opens ("Toggle voice") and Chrome asks for the microphone | 10 s |
| 7 | Click "Allow" | The screen tries to connect, then shows an error line, because the test stack has no voice service: with "Try again", or with "Continue in text" where the service is missing altogether (at the plan's minute limit "Upgrade" and "Continue in text"). Write the line's words | 30 s |
| 8 | Look at the top | The word "Voice" with a button "Voice settings" | 5 s |
| 9 | Look at the bottom | A row with "Add photos and files" (a plus), a field whose grey words are "Type" (read aloud "Type a message to send as a normal turn"), a microphone button ("Turn off microphone" or "Turn on microphone") and "End" (read aloud "End voice session") | 5 s |
| 10 | Click the orb in the middle | The transcript hides and the orb stays; its name changes from "Hide the transcript and focus the orb" to "Show the transcript again" | 3 s |
| 11 | Type `QA short` in the field | The typed words stand in the field | 5 s |
| 12 | Press Return | "QA short" is sent as a normal turn and "Short answer from the test model." comes back, with the voice screen still open | 20 s |
| 13 | Press Space in the empty "Type" field | The microphone button changes between on and off | 3 s |
| 14 | Press Escape | The voice screen closes at once, without a question, and the message box is back | 5 s |
| 15 | Click the sound bars again | The voice screen opens, with "End" | 5 s |
| 16 | Click "End" | The voice screen closes and the chat is back | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Click the sound bars | A connecting orb, then the error line; never a frozen screen with no words | 40 s |
| 19 | Loading | Click "End" while it connects | The screen closes; no microphone mark stays on the browser tab | 10 s |
| 20 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Repeated press | Rapid-click the sound bars | At most one voice screen. "End" stands where the sound bars were, so a later press may close it again; no microphone mark stays on the tab | 15 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 23 | Session ends while idle | Click the sound bars | A voice screen with an error line, or the sign-in page; no call starts | 20 s |
| 24 | Session ends while idle | Set up SIGN-IN premium | The chat page again | 30 s |
| 25 | Session ends mid-action | Click "Start voice mode" | The voice screen is open | 5 s |
| 26 | Session ends mid-action | Set up SESSION-END | The voice screen ends; the sign-in page or words; the tab shows no recording mark | 30 s |
| 27 | Session ends mid-action | Set up SIGN-IN premium | The chat; the voice screen is closed | 30 s |
| 28 | Input limits | Press Return in the empty "Type" field of the voice screen | Nothing is sent | 3 s |
| 29 | Input limits | Type `<b>😀 سلام` in the field | The characters stand as typed | 3 s |
| 30 | Empty | Look at the voice screen before anything is said | No words and no call time: the time shows only while a call runs | 5 s |
| 31 | Empty | Click "End" | The chat is back | 10 s |
| 32 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 33 | Error | Click the sound bars ("Start voice mode") | An error line with "Try again" or "Continue in text" | 30 s |
| 34 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Error | Click "Try again" | It connects again and ends on the error line again; the screen stays usable | 30 s |
| 36 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 37 | Offline | Click the sound bars ("Start voice mode") | Failure words, not an endless spinner | 30 s |
| 38 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 39 | Offline | Click "Try again" | It tries again | 30 s |
| 40 | Refresh | Reload | The chat page without the voice screen; the microphone is not in use | 15 s |

### Pass

Refusing and allowing the microphone each gave the right words, the screen could always be left, and nothing kept recording.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the browser's question and the microphone mark on the tab.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. In the padlock menu set the microphone back to "Ask"; delete the chats made here.

## Flow VOICE-02: Choose a voice, language and pace

Covers: `dialog:web/voice-settings`, `panel:web/voice-sample-button`, `panel:web/voice-header-label`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Open Settings (account button at the bottom of the sidebar, "Settings"), then "Voice".
- Anchors: the heading "Voice"; the words "Choose your voice and dictate with the microphone button."; a voice name with arrows on both sides; a language box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the right arrow ("Next voice") | Another voice name shows | 3 s |
| 2 | Click the left arrow ("Previous voice") | The first voice again | 3 s |
| 3 | Look beside the voice name for "Play sample" | No such button: this build ships no voice samples (the next two steps are for a build that has them) | 3 s |
| 4 | Click "Play sample" (read aloud "Play a sample of" and the name) | BLOCKED: no sample files. With them, a sample is heard and the button reads "Stop" (read aloud "Stop the" and the name, "sample") | 10 s |
| 5 | Click "Stop" | BLOCKED for the same reason. With samples, the sound stops | 3 s |
| 6 | Look for the language list | A box named "Language" holding "Auto-detect" and languages | 3 s |
| 7 | Choose another language | The box shows that language | 5 s |
| 8 | Choose "Auto-detect" | The box shows "Auto-detect" | 5 s |
| 9 | Look at "Dictation", "Microphone" and "Dictation language" | A switch "Dictation", a list "Microphone" with "System default", and "Dictation language" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 11 | Loading | Reload | The settings fill in; the voice name is the one chosen before | 30 s |
| 12 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 13 | Repeated press | Rapid-click "Next voice" | The name moves five places, one for each press, and goes round the list | 10 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 15 | Session ends while idle | Click "Next voice" | The choice moves on screen or the sign-in page shows | 20 s |
| 16 | Session ends while idle | Set up SIGN-IN premium | Settings, Voice again | 30 s |
| 17 | Session ends mid-action | Click "Next voice" | The next name shows | 5 s |
| 18 | Session ends mid-action | Set up SESSION-END | The first tab moves to the sign-in page | 30 s |
| 19 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen; open Voice settings and write which voice is chosen | 30 s |
| 20 | Input limits | Not applicable: this screen has only lists, arrows and switches, nothing to type. | - | - |
| 21 | Empty | Click the "Dictation" switch to turn it off | "Microphone" and "Dictation language" are greyed out; turn it on again | 5 s |
| 22 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 23 | Error | Click "Next voice" | The name changes: the choice is kept on this computer, so a failing server changes nothing | 10 s |
| 24 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 25 | Error | Click "Next voice" | The next name | 10 s |
| 26 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 27 | Offline | Click "Next voice" | Another voice name shows | 5 s |
| 28 | Offline | Click the language box | The list of languages opens without a connection | 10 s |
| 29 | Offline | Press Escape | The list closes. If a sample button exists and it cannot play, it reads "The sample could not play. Try again later." | 3 s |
| 30 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 31 | Offline | Click "Previous voice" | The name before | 10 s |
| 32 | Refresh | Reload | The chosen voice and language are still shown | 15 s |

### Pass

Voices, samples, language and dictation could be chosen and were kept after a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the voice name shown.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Set the voice, "Language" and "Dictation" back to what they were at the start.

## Flow VOICE-03: Needs more than this Mac, the controls of a working call

Covers: `dialog:web/voice-mode-surface`, `menu:web/audio-route-picker`, `menu:web/voice-chat-dock`, `panel:web/voice-activity-panel`, `panel:web/voice-activity-affordance`, `outside:browser/camera-and-screen-permission`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, microphone allowed.
- State: A working live voice provider. The test stack has none, so write BLOCKED for steps 1 to 11 and run the edge rows that do not need a call.
- Anchors: the orb in the middle; the bar with "Voice"; the buttons at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the sound bars and speak a question | BLOCKED without a provider: the answer is spoken and words show; "Working on your request" while it works | 30 s |
| 2 | Click "Audio output" (the list of speakers) | BLOCKED: "Audio output device" with "System default" and each speaker | 5 s |
| 3 | Click the panel button for "In this chat" | BLOCKED: "New chat", "Add photos & files", "Open from Library", "Connectors", then "This call" with "Captions" and "Pause call" | 5 s |
| 4 | Click "Pause call" | BLOCKED: "Paused. The call is closed and nothing is being used. Resume to pick up this conversation." and "Resume" | 10 s |
| 5 | Click "Share your camera" | BLOCKED: the browser asks for the camera; after allowing, a preview, "Your camera is being shared with this call." and "Stop sharing your camera" | 10 s |
| 6 | Click "Stop sharing your camera" | BLOCKED: the preview closes | 5 s |
| 7 | Click "Do not send that" while it shows "Sending" after you speak | BLOCKED: the words are not sent | 5 s |
| 8 | Click "Stop the task" during an action ("Stops the running action and keeps the call open.") | BLOCKED: the action stops and the call stays | 5 s |
| 9 | Click "Open the activity panel for this reply" under a reply | BLOCKED: a reply made in a call is needed. The button then reads "Close the activity panel" | 5 s |
| 10 | Click "Close the activity panel" | BLOCKED: a panel "Activity", or "This reply came back with nothing to trace." | 5 s |
| 11 | Click the sound bars in a chat that already has a voice session | BLOCKED: "This chat already has an open voice session" with "Continue that session" and "Use my settings"; a shared file offers "Open" and its name; a silent browser shows "Tap to hear the assistant" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 13 | Loading | Click the sound bars | A connecting state with "End" available | 30 s |
| 14 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 15 | Repeated press | Rapid-click "End" | The screen closes once | 10 s |
| 16 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 17 | Session ends while idle | Click the sound bars | The sign-in page or an error; no call starts | 20 s |
| 18 | Session ends while idle | Set up SIGN-IN premium | The chat again | 30 s |
| 19 | Session ends mid-action | Click "Start voice mode" | The voice screen is open | 5 s |
| 20 | Session ends mid-action | Set up SESSION-END | The screen closes and nothing is recording | 30 s |
| 21 | Session ends mid-action | Set up SIGN-IN premium | The chat; no screen | 30 s |
| 22 | Input limits | Not applicable: the call controls take no typing; the field is checked in flow VOICE-01. | - | - |
| 23 | Empty | Look at a new call with nothing said | BLOCKED without a provider; without one the failure words show | 30 s |
| 24 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 25 | Error | Click the sound bars | "The voice session could not be started." or another of the failure sentences, with "Try again" | 30 s |
| 26 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 27 | Error | Click "Try again" | It tries again | 30 s |
| 28 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 29 | Offline | Click the sound bars | Failure words | 30 s |
| 30 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 31 | Offline | Click "Try again" | It tries again | 30 s |
| 32 | Refresh | Reload | No voice screen and no microphone use | 15 s |

### Pass

Each control either worked with a provider or was marked BLOCKED, and leaving always ended the call.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the last words on the voice screen.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here.

## Flow VOICE-04: Needs more than this Mac

Covers: `dialog:web/voice-settings`, `panel:web/voice-sample-button`, `panel:web/voice-header-label`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, inside a working voice screen.
- State: Needs a live voice provider.
- Anchors: the word "Voice" and the button "Voice settings" at the top.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Voice settings" at the top of the voice screen | BLOCKED without a working call: a box "Voice settings" with "Choose the voice, its reasoning, language and pace" and "Voice reasoning" ("Instant", "Thinking"), "Speaking pace" ("Slower", "Normal", "Faster", "Fastest"), "Language" and "Chat intelligence" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 2 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 3 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 4 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 5 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 6 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 7 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 8 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 9 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 10 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was either run where the missing service exists, or written as BLOCKED with what is missing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Nothing was made. Close the panel or window you opened.
