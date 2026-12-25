# Phone: voice conversation, voices and languages

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Dictation, the voice companion, live voice, and the voice settings on AGI Mobile. Speaking needs a real phone or a person at a simulator with a microphone. The phone turns speech into text by itself, so the words are the words you say. Live voice needs a live provider and is BLOCKED with the test model.

## Covers

- `mobile:/settings/voice`
- `mobile:/settings/voice-language`
- `panel:mobile/voice-language-index`
- `dialog:mobile/voice-index`
- `sheet:mobile/voice-onboarding`
- `sheet:mobile/voice-picker`
- `mobile:/voice`
- `panel:mobile/voice-inline-bar`
- `panel:mobile/live-voice-bar`
- `menu:mobile/audio-route-picker`
- `panel:mobile/voice-tool-files`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Open AGI Mobile. When a chat shows, tap the menu button at the top left, then "Settings", and use the row that signs in to AGI Cloud. On the screen "Log in or sign up", tap "Email address", type the account's address and tap "Continue". If "Enter your password" shows, tap "Use an email code instead". Type `424242`. If asked, finish "Your age" with `30` and agree to the Terms.
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- **PHONE-BACKGROUND.** iPhone: swipe up from the bottom edge. Android: tap the home button. Tap the AGI icon to return.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`. An Android older than the one with on-device speech recognition opens a new chat instead of the voice screen.
- If "Share with AI providers?" shows after a first send, tap "Allow".
- GATE steps cut only the traffic to the test server. They work for the phone too, after `adb reverse` on Android.
- When a session is ended from outside, AGI Mobile moves to "Log in or sign up" by itself. After you sign in again it shows the start chat, not the screen you were on.

## Flow MOBILE-VOICE-01: Set up voice, language and speed

Covers: `mobile:/settings/voice`, `mobile:/settings/voice-language`, `panel:mobile/voice-language-index`, `dialog:mobile/voice-index`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode: menu button, "Settings", "Voice".
- State: Voice settings at their first values.
- Anchors: the title "Voice"; "Voice on this device"; "Foreground conversations only"; switches "Voice Input", "Auto-listen", "Start with Voice".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Voice on this device" with "Choose how AGI listens and speaks on this device.", and "Voice stops when AGI leaves the screen or the device locks." | 5 s |
| 2 | Tap the "Voice Input" switch | It turns off | 3 s |
| 3 | Tap the "Voice Input" switch again | It turns on; under it "Use the microphone for dictation and voice conversations." | 3 s |
| 4 | Tap the "Auto-listen" switch | It changes position; under it "Start listening again after AGI finishes speaking." | 3 s |
| 5 | Tap the "Auto-listen" switch again | It is back as before | 3 s |
| 6 | Tap the "Start with Voice" switch | It turns on; under it "Open AGI in a voice conversation at launch." | 3 s |
| 7 | Tap the "Start with Voice" switch again | It is off | 3 s |
| 8 | Look at "Answer model" | A model name | 3 s |
| 9 | Tap "Speech language" | A sheet with "Automatic" ("Uses your device language"), the other languages by their own names, and an x | 5 s |
| 10 | Tap a language other than "Automatic" | The sheet closes by itself and the row "Speech language" shows that language | 5 s |
| 11 | Tap "Speech language" | The sheet, with the chosen language marked | 5 s |
| 12 | Tap the x ("Close speech language picker") | The sheet closes and nothing changed | 3 s |
| 13 | Scroll to the two ways of talking | "Hands free" ("Listening restarts on its own. Best for quiet places.") and "Push to talk" ("Hold the orb to speak, release to send.") | 3 s |
| 14 | Tap "Push to talk" | "Push to talk" is marked; the row is read "Set Voice Companion to Push to talk" | 3 s |
| 15 | Tap "Hands free" | "Hands free" is marked | 3 s |
| 16 | Drag the "Speed" slider to the right | The value beside "Speed" goes up | 5 s |
| 17 | Drag the "Pitch" slider to the right | The value beside "Pitch" goes up | 5 s |
| 18 | Tap the row "Voice" | The screen "Voice & Language" with "Voice mode" ("The voice AGI speaks with in live voice conversations.") and "Speaking style" ("An AGI preset or a voice installed on this device.") | 8 s |
| 19 | Tap a voice under "Voice mode" | A tick moves to it; the row is read as the name and "voice for voice mode" | 3 s |
| 20 | Tap a preset under "Speaking style" | A tick moves to it; the row is read as the name and "voice preset" | 3 s |
| 21 | Scroll to "System default" | "System default" (read "System default voice") with "Use the default voice on this device", and the phone's voices with quality and language | 5 s |
| 22 | Tap the play mark of one phone voice | The phone speaks a sample; the mark, read "Preview" and the name before, is now "Stop preview of" the name | 8 s |
| 23 | Tap the same mark again | The sample stops at once | 3 s |
| 24 | Tap "System default" | A tick is beside it | 3 s |
| 25 | Tap the back arrow | The "Voice" screen; "Voice" reads "System default" and "Speed" and "Pitch" are back at their first values | 5 s |
| 26 | Tap "How voice works" | Help about voice opens | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Tap "Voice" in Settings after leaving the help | The "Voice" screen | 5 s |
| 28 | Loading | Tap the row "Voice" | The list of voices; until the phone has listed them the phone's voices are not there yet | 10 s |
| 29 | Repeated press | Rapid-tap the play mark of one phone voice | At most one sample sounds; the mark ends as play or stop to match it | 8 s |
| 30 | Repeated press | Tap the back arrow | The "Voice" screen, and no sample keeps sounding | 5 s |
| 31 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 32 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 33 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 34 | Session ends mid-action | Tap the menu button | The drawer | 3 s |
| 35 | Session ends mid-action | Tap "Settings" | The "Settings" screen | 3 s |
| 36 | Session ends mid-action | Tap "Voice" | The "Voice" screen | 5 s |
| 37 | Session ends mid-action | Tap "Speech language" | The language sheet | 5 s |
| 38 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 39 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the sheet is gone | 90 s |
| 40 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 41 | Input limits | Tap the menu button | The drawer | 3 s |
| 42 | Input limits | Tap "Settings" | The "Settings" screen | 3 s |
| 43 | Input limits | Tap "Voice" | The "Voice" screen | 5 s |
| 44 | Input limits | Drag the "Speed" slider past its left end | The value stops at its lowest, half speed | 5 s |
| 45 | Input limits | Drag the "Speed" slider past its right end | The value stops at its highest, double speed | 5 s |
| 46 | Input limits | Drag the "Pitch" slider past its right end | The value stops at its highest | 5 s |
| 47 | Empty | Look at the voices on a phone with none for the chosen language | "No installed voices returned" with "AGI uses the device default." | 10 s |
| 48 | Error | Look at the voices when the phone cannot list them | "Couldn't load installed voices" with "Try again" ("Try loading installed voices again"); BLOCKED unless this happens | 10 s |
| 49 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 50 | Offline | Tap the "Auto-listen" switch | It changes at once: the setting is kept on the phone | 3 s |
| 51 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 52 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 53 | Refresh | Tap the AGI icon | AGI Mobile opens | 15 s |
| 54 | Refresh | Open "Voice" again from Settings by tapping the menu button first | The drawer | 5 s |
| 55 | Refresh | Tap "Settings" | The "Settings" screen | 3 s |
| 56 | Refresh | Tap "Voice" | The switches, speed, pitch and language are as you left them | 10 s |

### Pass

Settings stay after a restart and a sample can always be stopped.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the voices listed and the language.

### Reset

1. Set "Speech language" to "Automatic", "Hands free", "Auto-listen" as before, and tap "System default" under "Voice".

## Flow MOBILE-VOICE-02: Dictate and hold a voice conversation

Covers: `mobile:/voice`, `panel:mobile/voice-inline-bar`, `sheet:mobile/voice-onboarding`

First run: to confirm

### Preconditions and visual anchors

- Start: A real phone, or a simulator with a person speaking, signed in as `lane-mobile`, on a new chat.
- State: Microphone access not yet answered. The dictation introduction never shown. "Voice Input" on.
- Anchors: the microphone at the right of the message box; the voice screen with a large round orb, "Tap to speak" and an x ("Close voice companion").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the microphone beside the box ("Tap to record, hold for push-to-talk") | "Dictation" with "Speak instead of typing. Your words appear as text in your message.", "Continue" ("Continue to dictation") and a close button ("Close dictation introduction") | 8 s |
| 2 | Tap "Continue" | The phone asks for the microphone | 8 s |
| 3 | Tap the phone's allow button for the microphone, and for speech recognition if asked | A recording bar with a wave, "Cancel recording", "Stop recording" and "Send recording" | 10 s |
| 4 | Say `what is five plus six` | The words appear as you speak and the wave moves | 5 s |
| 5 | Tap "Stop recording" | The words are in the message box, not sent | 10 s |
| 6 | Clear the box | The box is empty | 5 s |
| 7 | Hold the microphone for 2 seconds | A recording bar while you hold ("Release to transcribe"); on release what you said is in the box, not sent. Voice mode does not open | 8 s |
| 8 | Clear the box | The box is empty | 5 s |
| 9 | Set up PHONE-LINK voice | A screen with an orb, "Tap to speak", "Speech stays on this device" and "Replies from AGI Cloud" | 10 s |
| 10 | Tap the orb | "Listening..." and "Speak naturally" | 5 s |
| 11 | Say `what is five plus six` | "Thinking..." with "Sending to AGI Cloud", then "Speaking..." with "AI is responding", and your words with "You" and the answer with "AGI" | 60 s |
| 12 | Look under the orb | A small line "Transcribed in" a number "ms" | 3 s |
| 13 | Tap the flag beside the answer ("Report this response") | The report sheet | 5 s |
| 14 | Tap "Cancel" | The sheet closes and nothing was sent | 5 s |
| 15 | Tap "Mute microphone" | "Microphone is muted" and "Unmute to talk" | 3 s |
| 16 | Tap "Unmute" | The muted words are gone | 3 s |
| 17 | Tap "Switch to push-to-talk mode" | "Hold to talk" | 3 s |
| 18 | Hold the orb while you say `two words` | "Release to send" while held; on release "Thinking...", then an answer | 40 s |
| 19 | Tap "Switch to hands-free mode" | "Tap to speak" | 3 s |
| 20 | Type `QA short` in "Type a message" | The words are in the field and the send button can be tapped | 5 s |
| 21 | Tap "Send typed message" | "Short answer from the test model." under "AGI", read aloud | 30 s |
| 22 | Tap the x ("Close voice companion") | The screen you were on before, not the voice chat | 5 s |
| 23 | Tap the menu button | The drawer lists the voice chat as a new chat | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up PHONE-LINK voice | The orb and "Tap to speak" | 10 s |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 26 | Loading | Type `QA wait` in "Type a message" | The words are in the field | 5 s |
| 27 | Loading | Tap "Send typed message" | "Thinking..." stands until the answer, about 15 seconds | 40 s |
| 28 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 29 | Repeated press | Triple-tap the orb | One listening at a time: the screen ends on "Listening..." or "Tap to speak", never two answers | 8 s |
| 30 | Repeated press | Type `QA echo once` in "Type a message" | The words are in the field | 5 s |
| 31 | Repeated press | Rapid-tap "Send typed message" | One line "QA echo once" under "You" and one line in Terminal 1 | 30 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 33 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 34 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 35 | Session ends mid-action | Set up PHONE-LINK voice | The voice screen with the orb | 10 s |
| 36 | Session ends mid-action | Tap the orb | "Listening..." | 5 s |
| 37 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 38 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the phone's microphone mark is gone | 90 s |
| 39 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 40 | Input limits | Set up PHONE-LINK voice | The voice screen with the orb | 10 s |
| 41 | Input limits | Look at "Send typed message" with the field empty | It is greyed out | 3 s |
| 42 | Input limits | Type three spaces in "Type a message" | It stays greyed out | 3 s |
| 43 | Input limits | Tap the x ("Close voice companion") | The chat | 5 s |
| 44 | Input limits | Tap the microphone beside the box | The recording bar | 8 s |
| 45 | Input limits | Wait 60 s while staying silent | The recording ends by itself with "Didn't catch that", "Audio isn't saved, so say it again.", "Cancel" and "Try again" | 75 s |
| 46 | Input limits | Tap "Cancel" | The chat with an empty box | 3 s |
| 47 | Empty | Tap the menu button | The drawer | 3 s |
| 48 | Empty | Tap "Settings" | The "Settings" screen | 3 s |
| 49 | Empty | Tap "Voice" | The "Voice" screen | 5 s |
| 50 | Empty | Tap the "Voice Input" switch off | The switch is off | 3 s |
| 51 | Empty | Tap "Open Voice Companion" | "Voice Input is off" and "Turn Voice Input on in Settings, Voice to speak to AGI." | 8 s |
| 52 | Empty | Tap the x ("Close voice companion") | The "Voice" screen | 5 s |
| 53 | Empty | Tap the "Voice Input" switch on | The switch is on | 3 s |
| 54 | Error | Set up PHONE-LINK voice | The voice screen with the orb | 10 s |
| 55 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 56 | Error | Type `QA short` in "Type a message" | The words are in the field | 5 s |
| 57 | Error | Tap "Send typed message" | No spoken answer; the orb returns to "Tap to speak" and your words stay on the screen or in the field | 30 s |
| 58 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 59 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 60 | Offline | Tap the orb | "Listening...": the phone hears without the server | 5 s |
| 61 | Offline | Say `hello` | "Thinking...", then no answer and "Tap to speak" again | 60 s |
| 62 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 63 | Refresh | Tap the orb | "Listening..." | 5 s |
| 64 | Refresh | Set up PHONE-BACKGROUND | The voice screen is back and it is not listening | 10 s |

### Pass

Speech becomes text once, a typed line is never lost on failure, and the microphone stops when you leave.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the words under the orb and whether a person spoke.

### Reset

1. Delete the voice chats.

## Flow MOBILE-VOICE-03: Needs more than this Mac

Covers: `mobile:/voice`, `panel:mobile/live-voice-bar`, `menu:mobile/audio-route-picker`, `panel:mobile/voice-tool-files`, `sheet:mobile/voice-picker`, `sheet:mobile/voice-onboarding`, `panel:mobile/voice-inline-bar`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile on a real phone, signed in as `lane-mobile` in Cloud mode, with a live voice provider. The voice introduction never shown (in flow 02 do not tap "Continue" on it).
- State: With the test model, write every step that needs the call BLOCKED with "no live voice provider".
- Anchors: the round button with sound bars ("Start voice mode") at the right of the empty message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the sound bars ("Start voice mode") | "Meet Voice" with "Talk with AGI the way you'd talk to anyone.", a line that says your audio streams to the named place, "Continue" and a close button | 8 s |
| 2 | Tap "Continue" | A chooser "Choose your voice" with "Play sample" ("Play a sample of" the name), "Start Voice" and an x ("Close voice picker") | 8 s |
| 3 | Tap "Play sample" | The voice speaks and the button reads "Stop sample" ("Stop the" name "sample") | 10 s |
| 4 | Tap "Stop sample" | The voice stops | 3 s |
| 5 | Tap "Start Voice" (read "Start voice with" and the name) | "Connecting live voice...", then "Listening" | 20 s |
| 6 | Tap "Show captions" | Captions with "You" and "AGI" appear and the button becomes "Hide captions" | 5 s |
| 7 | Tap "Hide captions" | The captions are gone | 5 s |
| 8 | Say something while it speaks | "Speaking, talk any time to interrupt" changes to "Go ahead" | 10 s |
| 9 | Tap "Mute microphone" | "Muted, tap the mic to talk" | 5 s |
| 10 | Tap "Unmute microphone" | "Listening" | 5 s |
| 11 | Tap "Audio route" | A list of places to hear the call, with a close button ("Close audio route picker") | 5 s |
| 12 | Tap "Close audio route picker" | The call screen | 3 s |
| 13 | Tap "Voice settings" | "Changing voice settings ends this call." with "New settings apply to your next call.", "Cancel" and "Continue" | 5 s |
| 14 | Tap "Cancel" | The call goes on | 3 s |
| 15 | Say a request that needs a tool with approval | "Waiting for your approval" with "Allow" and "Deny"; while it works "Working on your request" and "Stop the task" ("Stop the task and keep talking") | 20 s |
| 16 | Tap "Deny" | The request is not carried out | 20 s |
| 17 | Look after a tool ran | "What the actions returned", with "Open" and a file name for a made file, or "Did not complete" for a failed one | 20 s |
| 18 | Tap "Switch to text for this chat" | The chat with the message box; the call is over. The button shows the words "Type instead", and "Use the keyboard" when the call could not start | 8 s |
| 19 | Tap the sound bars | "Connecting live voice...", without the introduction this time | 20 s |
| 20 | Tap "End live voice" | The call ends and the chat is shown | 5 s |
| 21 | Tap the sound bars in Local mode with a downloaded model | A voice bar with "Add attachment", "Ask AGI", "Type a message instead", a microphone and "Exit voice mode" | 10 s |
| 22 | Tap "Exit voice mode" | The normal message box | 5 s |
| 23 | Look at the voice screen after a recording handed to AGI could not be sent | "The recording was transcribed, but could not be sent." with "Retry sending" ("Retry sending transcription"), which reads "Sending…" while it works | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Look while connecting | "Connecting live voice..." until "Listening" | 30 s |
| 25 | Repeated press | Triple-tap "End live voice" | One call ends; no second screen | 5 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED before starting a call | The second browser has logged the account out of all devices | 30 s |
| 27 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; no call can be started | 90 s |
| 28 | Input limits | Look at the call after a minute of silence | It still reads "Listening" | 70 s |
| 29 | Empty | Look at a call where no tool ran | There is no "What the actions returned" | 5 s |
| 30 | Error | Tap the phone's refusal when the microphone is asked | "Open Settings to allow the microphone" is offered | 10 s |
| 31 | Offline | Look at a call after the phone lost its connection | "Reconnecting live voice...", then "Live voice stopped" with "Try again" ("Try live voice again") | 60 s |
| 32 | Refresh | Set up PHONE-KILL during a call | The call ends; the phone's microphone mark is gone | 10 s |

### Pass

Audio leaves the phone only during a call, approvals are asked, and ending stops it.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the status words.

### Reset

1. End the call; delete the chat.
