# AGI Code: settings for voice, read aloud, microphones and screen capture

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings pages "Voice" and "SnapShots". Dictating into the message box is in `agi-code/composer.md`. Screen capture works only in the desktop app. Downloads and real keys are in the last section.

## Covers

- `agi-code:/settings/snap-shot`
- `agi-code:/settings/voice`
- `dialog:agi-code/cloud-voice-configuration`
- `dialog:agi-code/read-aloud-key`
- `dialog:agi-code/snap-shot-setup`
- `menu:agi-code/snap-shot-settings`
- `panel:agi-code/capture-shortcut-config`
- `panel:agi-code/microphone-order-list`
- `panel:agi-code/microphone-test`
- `panel:agi-code/read-aloud-settings-section`
- `panel:agi-code/speech-language-select`
- `panel:agi-code/use-snap-shot-shortcut-recorder`
- `panel:agi-code/voice-settings-panel`

## Set up for this file

Use the shared steps in the README (AGI-START, AGI-PAUSE, AGI-RESUME, AGI-SECOND, AGI-SIGNOUT, AGI-SIGNIN).

- **AGI-VOICE.** Click the gear (Settings) at the bottom left, then "Voice" in the list.

"The machine name" is the name this Mac shows under Settings, "Sharing & access". Many choices here are kept in this browser, not on the server.

## Flow CODE-SVOI-01: Choose where speech becomes text and write your own words

Covers: `agi-code:/settings/voice`, `panel:agi-code/voice-settings-panel`, `panel:agi-code/speech-language-select`, `dialog:agi-code/cloud-voice-configuration`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app, window 1280 by 800.
- State: "Transcribe with" was never chosen in this browser. No speech key is saved. Download no model and type no real key. AGI-SECOND is done.
- Anchors: the headings "Transcription" and "Read aloud".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-VOICE | "Transcription" with "Transcribe with" showing the machine name and "Your first dictation uses " the machine name ", so audio stays on this computer." | 10 s |
| 2 | Click "Transcribe with" | "Off", a group "On an environment" with the machine name, and a group "Cloud via " the machine name with cloud services. No "On this Mac" in a browser | 5 s |
| 3 | Choose "OpenAI" under "Cloud via " | A dialog "Use OpenAI for dictation?" with "API key" (grey "Enter API key"), "Cancel" and a greyed "Save and enable" | 10 s |
| 4 | Type `https://qa.invalid` into "API key" | "Enter an API key, not a URL or secret reference." and "Save and enable" stays greyed | 3 s |
| 5 | Click "Cancel" | The dialog closes and "Transcribe with" still shows the machine name | 3 s |
| 6 | Click "Transcribe with" | The list | 3 s |
| 7 | Choose "Off" | The list reads "Off"; the row "Language" is gone; "Your dictionary" stays | 5 s |
| 8 | Click "Transcribe with" | The list | 3 s |
| 9 | Choose the machine name under "On an environment" | The list shows the machine name, "Where your speech is turned into text." and, after "Checking which languages the model supports…", a row "Language" | 30 s |
| 10 | Click the list beside "Language" ("Transcription language") | "Auto" and languages in alphabetical order | 5 s |
| 11 | Press Escape | The list closes and Settings stays | 3 s |
| 12 | Type `QA Vela` into "Add words, separated by commas" | The words stand in the field and "Add" can be clicked | 2 s |
| 13 | Click "Add" | A chip "QA Vela" with "Alias" and an x; the field (named "Add a word or phrase to the dictionary") is empty | 3 s |
| 14 | Click "Alias" ("Add an alias for QA Vela") | A small field with grey "Misspelling" (named "Alias for QA Vela") | 3 s |
| 15 | Type `QA Weela` into it | The words stand in the field | 2 s |
| 16 | Press Return | The chip reads "QA Vela" with an arrow and "QA Weela" | 3 s |
| 17 | Click the x ("Remove QA Vela") | The chip is gone at once, with no question | 3 s |
| 18 | Click the switch "Clean up transcripts" | It is on. Its row says "Off by default. Sends the transcript and nearby draft text, never audio, to the cleanup model." | 5 s |
| 19 | Click the switch "Raw audio" | It is on | 3 s |
| 20 | Click the switch "Raw audio" | It is off | 3 s |
| 21 | Click "Advanced" under "Transcription" | Groups "Microphone", "Recognition", "Models", "Dictionary" and "Cleanup" | 10 s |
| 22 | Click the switch "Silence filtering" | It changes | 3 s |
| 23 | Click the switch "Silence filtering" | It is as before | 3 s |
| 24 | Click the switch "Remove filler words" | It changes. Its row says "Drop “um” and “uh” from transcripts." | 3 s |
| 25 | Click the switch "Remove filler words" | It is as before | 3 s |
| 26 | Look for "Translate to English" | The row is there only for a model that can translate. Write whether it shows | 3 s |
| 27 | Scroll to "Shared dictionary" | "Used by everyone who dictates on this environment." with a box (for the "shared dictionary"; a single project shows "project dictionary"), "Add words, separated by commas" and "Add" | 3 s |
| 28 | Scroll to "Cleanup" | "Instructions" reading "Built-in", "Cleanup model" and "Correction cue" (grey "sorry") with "The phrase you say to fix a mistake, like “scratch that”." | 3 s |
| 29 | Click "Built-in" beside "Instructions" | "Built-in" and "Custom" | 3 s |
| 30 | Choose "Custom" | A box "Custom cleanup instructions", already filled with the built-in text | 3 s |
| 31 | Click "Custom" beside "Instructions" | The two choices | 3 s |
| 32 | Choose "Built-in" | The box is gone | 3 s |
| 33 | Click the switch "Use a separate cleanup model" | A model list appears under "Cleanup model" | 5 s |
| 34 | Click the switch "Use a separate cleanup model" | The list is gone | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 35 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 36 | Loading | Reload | Only the start screen with the logo | 20 s |
| 37 | Loading | Set up AGI-RESUME | The page "Voice" with the machine name | 30 s |
| 38 | Repeated press | Type `QA Twice` into the box under "Your dictionary" | The words stand in the field | 2 s |
| 39 | Repeated press | Rapid-click "Add" | Exactly one chip "QA Twice" | 5 s |
| 40 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Voice"; no pairing page | 30 s |
| 41 | Session ends while idle | Type `QA Offline` into the box under "Your dictionary" | The words stand in the field | 2 s |
| 42 | Session ends while idle | Press Return | A chip "QA Offline": this list is kept in this browser | 3 s |
| 43 | Session ends mid-action | Type `half` into that box | The word stands in the field | 2 s |
| 44 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 45 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 46 | Input limits | Set up AGI-VOICE | Chips "QA Twice" and "QA Offline"; the box is empty, `half` was not kept | 20 s |
| 47 | Input limits | Type three spaces into the box under "Your dictionary" | "Add" stays greyed | 2 s |
| 48 | Input limits | Clear the box | It is empty | 2 s |
| 49 | Input limits | Type `QA Twice` | "Add" stays greyed: the word is there already | 2 s |
| 50 | Input limits | Clear the box | It is empty | 2 s |
| 51 | Input limits | Paste 51 letters `a` | "Add" stays greyed: a word may have 50 | 2 s |
| 52 | Input limits | Clear the box | It is empty | 2 s |
| 53 | Input limits | Type `a, <b> 😀 سلام` | The words stand in the field and "Add" can be clicked | 2 s |
| 54 | Input limits | Click "Add" | Two chips, "a" and "<b> 😀 سلام", shown as text | 3 s |
| 55 | Input limits | Run `python3 -c 'print(",".join("w%d"%i for i in range(101)))' \| pbcopy` in Terminal | The command returns without words | 5 s |
| 56 | Input limits | Switch to Chrome | The page "Voice" | 3 s |
| 57 | Input limits | Paste into the box under "Your dictionary" | "Add" stays greyed: the list holds 100 words | 3 s |
| 58 | Input limits | Clear the box | It is empty | 2 s |
| 59 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 60 | Error | Wait 30 seconds | Under "Shared dictionary" the box and "Add" are greyed out | 40 s |
| 61 | Offline | Click the x ("Remove a") | The chip "a" is gone | 3 s |
| 62 | Offline | Set up AGI-RESUME | The box under "Shared dictionary" can be used again | 30 s |
| 63 | Refresh | Reload | "Transcribe with" shows the machine name and the chips are as you left them | 30 s |
| 64 | Empty | Click the x ("Remove QA Twice") | The chip is gone | 3 s |
| 65 | Empty | Click the x ("Remove QA Offline") | The chip is gone | 3 s |
| 66 | Empty | Click the x of the last chip | Only the box and "Add" | 3 s |

### Pass

Each choice was kept, a word was added once and removed, no key was saved and nothing was downloaded.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the choices of "Transcribe with".

### Reset

1. "Transcribe with" is the machine name and both switches "Clean up transcripts" and "Raw audio" are off.
2. No chip is left under "Your dictionary".

## Flow CODE-SVOI-02: Order the microphones, test one and set the dictation key

Covers: `panel:agi-code/microphone-order-list`, `panel:agi-code/microphone-test`, `panel:agi-code/voice-settings-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app, window 1280 by 800.
- State: The Mac has its built-in microphone. Chrome was never asked about the microphone for this address. A person answers Chrome's question. AGI-SECOND is done.
- Anchors: "Advanced" under "Transcription".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-VOICE | "Transcription" | 10 s |
| 2 | Click "Advanced" under "Transcription" | "Microphone" with "Voice input uses the first connected microphone in this list.", a list with "System default" marked "In use", and "Test microphone" with "Record ten seconds and play it back. The audio stays on this device." | 10 s |
| 3 | Click "Record" | "Opening microphone…" and Chrome's question about the microphone | 10 s |
| 4 | Click Chrome's button that allows the microphone | A red dot, a moving wave, "0:00 / 0:10" counting up and a button "Stop" ("Stop recording") | 10 s |
| 5 | Say "one two three" | The wave moves | 5 s |
| 6 | Click "Stop" | "Play recording", a time bar ("Recording playback position"), "Record again" and an x | 5 s |
| 7 | Click "Play recording" | Your words play and the button reads "Pause recording" | 10 s |
| 8 | Click "Record again" | A new count from "0:00 / 0:10" | 5 s |
| 9 | Wait 10 seconds | The recording stops by itself and "Play recording" shows | 15 s |
| 10 | Click the x ("Discard recording") | Only "Record" | 3 s |
| 11 | Click the refresh button ("Refresh microphones") | The list now also names the Mac's microphone, with arrows | 5 s |
| 12 | Click the down arrow of "System default" ("Move System default down") | It is second and the other microphone is marked "In use" | 3 s |
| 13 | Click the up arrow of "System default" ("Move System default up") | It is first and "In use" again | 3 s |
| 14 | Click the list beside "Dictation shortcut" | "Auto" ("Tap to toggle, hold to talk"), "Hold" ("Record while held") and "Toggle" ("Tap to start, tap to stop") | 3 s |
| 15 | Choose "Hold" | The list reads "Hold" and the row says "Record while held." | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 17 | Loading | Click "Record" | The count starts: the test needs no server | 10 s |
| 18 | Loading | Click the x ("Cancel microphone test") | Only "Record" | 3 s |
| 19 | Loading | Set up AGI-RESUME | The page | 30 s |
| 20 | Repeated press | Rapid-click "Record" | One count and one "Stop" button | 10 s |
| 21 | Repeated press | Click the x ("Cancel microphone test") | Only "Record" | 3 s |
| 22 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Voice"; no pairing page | 30 s |
| 23 | Session ends while idle | Click "Record" | The count starts in this browser | 10 s |
| 24 | Session ends mid-action | Reload | The page "Pair with this environment" and no microphone mark on the tab | 20 s |
| 25 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 26 | Input limits | Set up AGI-VOICE | "Transcription" | 10 s |
| 27 | Input limits | Click "Advanced" under "Transcription" | "Hold" is still chosen and no recording is kept | 5 s |
| 28 | Input limits | Click "Record" | The count | 5 s |
| 29 | Input limits | Wait 15 seconds | It stopped at 0:10, the longest test | 20 s |
| 30 | Empty | Click the x ("Discard recording") | No "Play recording" | 3 s |
| 31 | Error | Switch to the private window | The app is open there | 5 s |
| 32 | Error | Set up AGI-VOICE | "Transcription" | 10 s |
| 33 | Error | Click "Advanced" under "Transcription" | The microphone rows | 5 s |
| 34 | Error | Click "Record" | Chrome asks about the microphone | 10 s |
| 35 | Error | Click Chrome's button that blocks the microphone | "Microphone access is required for voice input. Allow access in your browser or system settings and try again." with an x, and "Record" | 10 s |
| 36 | Error | Click the x ("Cancel microphone test") | The line is gone | 3 s |
| 37 | Offline | Switch to the first window | The page "Voice" | 5 s |
| 38 | Offline | Set up AGI-PAUSE | The command returns without words | 10 s |
| 39 | Offline | Click the list beside "Dictation shortcut" | The three choices | 3 s |
| 40 | Offline | Choose "Auto" | The list reads "Auto": the choice is kept in this browser | 3 s |
| 41 | Offline | Set up AGI-RESUME | The page | 30 s |
| 42 | Refresh | Reload | "Auto" is chosen, the microphones keep their order and there is no old recording | 30 s |

### Pass

A recording was made, played and thrown away, a refusal said how to allow the microphone, and the key mode was kept.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the microphone name and what you heard.

### Reset

1. Choose "Auto".
2. Close the private window.

## Flow CODE-SVOI-03: Set how replies are read aloud

Covers: `panel:agi-code/read-aloud-settings-section`, `dialog:agi-code/read-aloud-key`, `agi-code:/settings/voice`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app, window 1280 by 800.
- State: One thread has an answered `QA short`. "Speech provider" was never changed. No speech key is saved. The Mac's sound is on. AGI-SECOND is done.
- Anchors: the heading "Read aloud" under "Transcription".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-VOICE | "Transcription" | 10 s |
| 2 | Scroll to "Read aloud" | "Speech provider" reading "Off", with "Read completed replies with the play button beside Copy." at its start and no other row | 5 s |
| 3 | Click the list beside "Speech provider" ("Read-aloud provider") | "Off", "On this device" with "System voices", "On an environment" with the machine name, and "Cloud via " the machine name | 5 s |
| 4 | Choose "OpenAI" under "Cloud via " | A dialog "Read replies aloud with OpenAI?" with "API key" (grey "Enter API key"), "Cancel" and a greyed "Save and enable" | 10 s |
| 5 | Click "Cancel" | The dialog closes and "Speech provider" reads "Off" | 3 s |
| 6 | Click the list beside "Speech provider" | The choices | 3 s |
| 7 | Choose "System voices" | Rows "Voice", "Speed" (1×), "Skip code blocks" (on) and "Preview" with "Play preview" | 10 s |
| 8 | Click the list beside "Voice" ("Read-aloud voice") | "Default" (the voice called "Default voice" elsewhere) and the Mac's voices with a box "Search voices" | 10 s |
| 9 | Type `zzzz` into "Search voices" | "No voice matches." | 3 s |
| 10 | Press Escape | The list closes | 3 s |
| 11 | Click the list beside "Speed" | "0.75×", "1×", "1.25×" and "1.5×" | 3 s |
| 12 | Choose "1.5×" | The list reads "1.5×" | 3 s |
| 13 | Click "Play preview" | A voice says "This is AGI Code. Your agent’s response is ready to read aloud." and the button reads "Stop preview" | 15 s |
| 14 | Click "Stop preview" | Silence, and the button reads "Play preview" | 3 s |
| 15 | Click the switch "Skip code blocks when reading" | It is off | 3 s |
| 16 | Press Escape | Settings closes | 3 s |
| 17 | Click the thread with `QA short` in the sidebar | The answer "Short answer from the test model." | 10 s |
| 18 | Hover the answer | A button "Read aloud" beside Copy | 3 s |
| 19 | Click "Read aloud" | The answer is spoken and a small bar "Read aloud" shows above the message box | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 21 | Loading | Set up AGI-VOICE | "Read aloud" still shows "System voices": it belongs to this browser | 10 s |
| 22 | Loading | Set up AGI-RESUME | The page | 30 s |
| 23 | Repeated press | Rapid-click "Play preview" | Five presses end with one voice speaking and the button "Stop preview" | 15 s |
| 24 | Repeated press | Click "Stop preview" | The voice stops | 3 s |
| 25 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Voice"; no pairing page | 30 s |
| 26 | Session ends while idle | Click "Play preview" | The system voice still speaks | 15 s |
| 27 | Session ends mid-action | Reload | The page "Pair with this environment" and silence | 20 s |
| 28 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 29 | Input limits | Set up AGI-VOICE | "System voices", "1.5×" and the switch off | 20 s |
| 30 | Input limits | Click the list beside "Voice" | The voices | 5 s |
| 31 | Input limits | Type `<b> 😀 سلام` into "Search voices" | The characters show as text and "No voice matches." | 3 s |
| 32 | Input limits | Clear "Search voices" | Every voice | 3 s |
| 33 | Input limits | Paste 300 letters `a` into "Search voices" | "No voice matches." and the box stays inside the list | 3 s |
| 34 | Empty | Press Escape | The list closes with the same voice chosen | 3 s |
| 35 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 36 | Error | Click the list beside "Speech provider" | The list opens | 3 s |
| 37 | Offline | Press Escape | The list closes, still "System voices" | 3 s |
| 38 | Offline | Set up AGI-RESUME | The page | 30 s |
| 39 | Refresh | Reload | "System voices", "1.5×" and the switch off | 30 s |

### Pass

A reply was read with a system voice, the sound could be stopped, and no key was saved.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the voice and what you heard.

### Reset

1. Choose "1×", switch "Skip code blocks" on and set "Speech provider" to "Off".

## Flow CODE-SVOI-04: SnapShots in a web browser

Covers: `agi-code:/settings/snap-shot`, `menu:agi-code/snap-shot-settings`, `panel:agi-code/use-snap-shot-shortcut-recorder`, `dialog:agi-code/snap-shot-setup`, `panel:agi-code/capture-shortcut-config`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app, window 1280 by 800.
- State: The app runs in Chrome, not in the desktop app. AGI-SECOND is done.
- Anchors: "SnapShots" in the Settings list.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "SnapShots" | "Only available in the desktop app." above greyed rows; "Capture a window and attach it to your current draft." and the switch "Enable snapshots", off | 5 s |
| 3 | Click the switch "Enable snapshots" | Nothing changes: it is greyed out | 3 s |
| 4 | Look at the second row | "Include app text" with "Include text and controls when the app makes them available." and a greyed switch ("Include app text in snapshots") | 3 s |
| 5 | Look at "Capture sound" | "Whoosh (Default)", greyed, so its list does not open | 3 s |
| 6 | Look at the last rows | "Capture flash" and "Capture animations" with greyed switches ("Flash captured window", "Animate snapshots") | 3 s |
| 7 | Look for a row to set a shortcut | None: there is no "Capture shortcut" row and no "Record snapshot shortcut, currently " button in a browser | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Reload | The greyed rows, never a switch that can be clicked first | 10 s |
| 9 | Repeated press | Rapid-click the switch "Enable snapshots" | It stays off | 3 s |
| 10 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "SnapShots" | 30 s |
| 11 | Session ends while idle | Click the switch "Enable snapshots" | It stays off | 3 s |
| 12 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 13 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 14 | Input limits | Press Command Shift 2 | Nothing is captured and nothing is attached | 3 s |
| 15 | Empty | Click the gear (Settings) | The Settings window | 5 s |
| 16 | Empty | Click "SnapShots" | Only the greyed rows with their reason | 5 s |
| 17 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 18 | Error | Click "Voice" | The page "Voice" | 10 s |
| 19 | Offline | Click "SnapShots" | The same greyed rows | 10 s |
| 20 | Offline | Set up AGI-RESUME | The same page | 30 s |
| 21 | Refresh | Reload | The same page | 20 s |

### Pass

The browser said that capture needs the desktop app, and no control worked by mistake.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write any control that could be pressed.

### Reset

1. Close the Settings window.

## Needs more than this Mac

These cannot be produced by the steps above. Downloading a model or saving a key needs a person's yes. Never type a real key into a test.

- Speech models, under "Advanced", "Models": "Search transcription models" with "No models match.", the sorts "Recommended", "Smallest", "Most accurate" and "Fastest", "Download", "Cancel", "Verifying download…", "downloaded", "Not downloaded", "Ready", "Use model", "Selected", "Delete " and a model, "Already downloaded elsewhere? Paste the model file or folder path" with "Use existing", "Test model", "Close model test", "Streaming transcription", "Hardware" ("Auto", "CPU", "Selected GPU"), "Unload model", "Unload now".
- Read-aloud models on the machine: the list "Read-aloud model", "Search speech models", "Path to a model file or folder already on this environment", "Word timing", "Download", "Delete the word timing model", "Cancel word timing download".
- A saved cloud key: "Manage OpenAI key", "Save key", "Remove key…", "Remove the OpenAI key?", "Remove key", "Use OpenAI", "Manage read-aloud key", "Retry loading API key", "Checking for an API key…", "API key reference".
- OpenRouter: "OpenRouter model", "Retry loading models", "Save and enable" after signing in.
- A saved microphone that is not plugged in: "Not connected" and "Forget " with its name.
- The desktop app on macOS: "Change snapshot shortcut", "Press your shortcut. Esc cancels.", "Save", "Cancel", "Change shortcut", "Shortcut permissions", "Play Whoosh", "Play Click", "Click", "Off", and the setup window with "Install helper", "Installing…", "Check again", "Checking…", "Update helper", "Reinstall helper", "Remove capture helper", "Install extension", "Enable extension", "Enabling…", "Update extension", "Disable extension", "Allow capture", "Test capture and continue", "Continue", "Continue setup", "Manage capture", "Save and finish", "Saving…", "Done", "Back", "Close", "Finish later", "Try again", "Working…", "Advanced", "Choose shortcut", "Press shortcut…", "Save shortcut", "Remove shortcut", "Remove shortcut…", "Review changes", "Preparing changes…", "Copy shortcut", "Copied", "I've added the shortcut" and "Choose a different file…".
