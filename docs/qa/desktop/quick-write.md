# AGI Desktop: Quick Write, turn it on, dictate, write and change text

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

Quick Write lets a person hold a key in any app of this Mac to dictate there, or to have text written or changed there. This file covers turning it on, dictating, writing and changing selected text. Answers, reading a window, apps that are never typed into and the keys are in `desktop/quick-write-answers-windows-apps-and-keys.md`; the saved list and pasting the last text again are in `desktop/quick-write-list-and-paste-last.md`. What it must do is in `docs/specs/desktop-global-voice/spec.md`.

## Covers

- `native-dialog:desktop/main-confirm-quick-write`
- `notification:desktop/main-start-quick-write`
- `panel:web/quick-write-settings`
- `panel:web/quick-write-model-row`
- `panel:web/quick-write-words`
- `panel:web/quick-write-panel`
- `web:/quick-ask/write`
- `window:desktop/panel-create`

## Set up for this file

DESK-START, DESK-SIGN-IN, DESK-LINK and DESK-FRESH are in `desktop/first-start-sign-in-and-updates.md`. A person sits at the Mac: Quick Write listens and types. The keys are those at the right of the space bar. Two of them held together go down at the same moment. An agent whose tool cannot hold them writes BLOCKED for those steps and may still use Option Shift V, which starts a dictation and ends it.

The test model answers Quick Write only when it is told the answer in the form Quick Write reads: `QA echo`, then `<result use="insert">the text</result>`. The words after `use=` are `insert` (put it at the cursor), `replace` (in place of the marked text), `answer` (only show it) and `window` (ask to read the window). A typed request carries that line itself. A spoken one cannot, so there the line is saved as a word (QW-WORD), which goes with every request. Type straight quotation marks. When it is told nothing, the clean-up fails on purpose.

- **QW-FILES.** In Terminal, Run these lines. They make the files again each time:

  ```bash
  mkdir -p ~/agi-qa-files/quick-write && cd ~/agi-qa-files/quick-write
  printf 'The meeting is on Monday.\n' > note.txt
  printf 'QA echo <result use="insert">Read from the window.</result>\n' > window.txt
  printf '<title>QA page</title><p>QA echo &lt;result use="insert"&gt;Read from the page.&lt;/result&gt;</p><label>Note <input></label> <label>Secret <input type="password"></label>' > page.html
  words=$(printf 'word %.0s' {1..250})
  for use in insert replace answer; do printf 'QA echo <result use="%s">%s</result>' $use "$words" > long-$use.txt; done
  printf 'QA echo <result use="insert">one = 1\342\200\250two = 2</result>' > lines.txt
  printf 'b%.0s' {1..21000} > big.txt
  printf 'a%.0s' {1..20001} > too-long.txt
  ```

- **QW-NOTE.** Quit TextEdit without saving, do QW-FILES again, Run `open -a TextEdit ~/agi-qa-files/quick-write/note.txt` and press Command Down, so that the cursor is under the line.
- **QW-PAGE.** In Terminal 9 Run `python3 -m http.server 8811 --bind 127.0.0.1 --directory ~/agi-qa-files/quick-write`, then open `http://127.0.0.1:8811/page.html` in Chrome.
- **QW-SETTINGS.** In AGI Desktop press Command comma, click "General" under "Desktop app", scroll to the heading "Quick Write" and, when it is there, click "Show" beside "More". A later step that names a row of Settings starts by switching back to AGI Desktop, where this page is still open.
- **QW-START.** Before every flow but the first: DESK-START, signed in as `lane-desktop`, gate on Normal, "Write anywhere" on and Accessibility allowed (DESK-WRITE-01). QW-FILES. QW-SETTINGS, and choose "AGI Cloud" in "Recognize speech": then every recording reads "What is five plus six?". The other rows keep their first value.
- **QW-WORD line.** QW-SETTINGS, remove every word under "Words to recognize", type the line in "Add a word or name" and click "Add".
- **QW-ASK line, over an app.** With that app in front (click in it when it is not; when words are marked in it, do not click), hold Right Option for one second, type the line in the panel and press Return.

## Flow DESK-WRITE-01: Turn it on and allow Accessibility

Covers: `native-dialog:desktop/main-confirm-quick-write`, `panel:web/quick-write-settings`, `panel:web/quick-write-model-row`, `panel:web/quick-write-words`, `notification:desktop/main-start-quick-write`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop` after DESK-FRESH, gate on Normal, window 1280 by 800. A person sits at the Mac.
- State: the program is off or missing under Accessibility in macOS (System Settings, "Privacy & Security"); in this run it is listed there as "Electron" or "Terminal". TextEdit shows an empty document.
- Anchors: in Settings, "General", below "AGI Desktop on macOS", the heading "Quick Write" with "Dictate and write in the app you are using, with a held key."; under it one switch.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up QW-SETTINGS | "Write anywhere" off, with "Hold a key in any app to dictate there, or to have text written for you.", and no other row under "Quick Write" | 10 s |
| 2 | Click the switch "Write anywhere" | A question of the program "Write into other apps with a held key?" with "Cancel" and "Turn On Quick Write". It says that what you type is not kept, what is sent to AGI, and that macOS asks for Accessibility and Microphone | 5 s |
| 3 | Click "Cancel" | The switch is off | 3 s |
| 4 | Click the switch "Write anywhere" | No question. In red "You chose Cancel for this, or for several questions like it, a moment ago, so it was not asked again. Try again in a minute." | 5 s |
| 5 | Wait 60 seconds | The minute in which it is not asked again is over | 65 s |
| 6 | Click the switch "Write anywhere" | The question again | 5 s |
| 7 | Click "Turn On Quick Write" | The switch is on, more rows show, and macOS asks whether the program may control this computer (Accessibility) | 60 s |
| 8 | Click "Deny" in the question of macOS | "macOS does not allow it yet" with "Allow AGI Desktop in System Settings, Privacy & Security, under Accessibility. From macOS 27.3 it also needs System & App Protection Override, for all apps." and "Open System Settings" | 10 s |
| 9 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 10 | Hold Right Command for 3 seconds | Nothing opens and nothing is typed | 5 s |
| 11 | Click "Open System Settings" (read aloud "Open System Settings for Accessibility, for Quick Write") | macOS shows its page "Accessibility" | 10 s |
| 12 | Click the switch of the program on that page | It is on; macOS may ask for the password of this Mac. From macOS 27.3 it may need the second permission too. Only a person does this; an agent writes BLOCKED | 60 s |
| 13 | Switch to AGI Desktop | "macOS does not allow it yet" is gone, and "Try it now" stands there with "Hold Right Command. This line goes away when the key works." In a run from the repository the program may stand still for a minute the first time, while it builds its helper | 90 s |
| 14 | Press Right Command once | "Try it now" is gone: the key reaches the program | 5 s |
| 15 | Look at "Dictate" | "Dictate key" on "Right Command"; "Tap twice to keep listening" on, with "Tap the Dictate key twice and talk without holding it. Tap once more to finish."; "Clean up dictation" on; "Show words as you speak" on, or greyed out with "This Mac cannot recognize your dictation language." | 5 s |
| 16 | Look at "Write for me" | "Speak key" on "Right Command + Right Option" and "Type key" on "Right Option" | 3 s |
| 17 | Look at "Words to recognize" | A field "Add a word or name" (read aloud "Word or name to recognize") and "Add", greyed out | 3 s |
| 18 | Click "Show" beside "More" (read aloud "Show more Quick Write settings") | The button reads "Hide", and "Writing", "Speech", "General" and "Apps Quick Write never types into" are there | 5 s |
| 19 | Choose any model in the list "Model" | The list shows its name | 5 s |
| 20 | Choose "Default" in the list "Model" | The list shows it | 3 s |
| 21 | Look at "Writing" and "Speech" | "Read the window for context" on "Ask for each app and site" with "Manage"; "Recognize speech" on "Automatic", with "On this Mac only" and "AGI Cloud" as the others; "Language and microphone" with "Open Voice" | 3 s |
| 22 | Look at "General" | "Mute other audio while you speak" off with "Nothing is muted during a call.", and "Keep a list of requests" on with "What you dictate and ask, encrypted, on this computer only." and "Manage" | 3 s |
| 23 | Look at "Speech on this Mac" | "Download", then "Downloading…" while it loads, also after you left the page and came back. BLOCKED when the row is not there: the language is on this Mac already, or macOS does not offer it. A person decides about the download | 5 s |
| 24 | Click "Open Voice" | "Capabilities" with the heading "Voice" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up DESK-LINK `agiworkforce-cloud://settings/desktop` | "Write anywhere" is greyed out for a moment, then on. It never shows off first | 20 s |
| 26 | Repeated press | Click the switch "Write anywhere" | Off at once, without a question, and the rows under it are gone | 5 s |
| 27 | Repeated press | Rapid-click the switch "Write anywhere" | One question, not several | 5 s |
| 28 | Repeated press | Click "Turn On Quick Write" | On, and no second question follows | 10 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 30 | Session ends while idle | Click the switch "Mute other audio while you speak", when the page still shows | It changes: this Mac keeps it, whoever is signed in | 5 s |
| 31 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 32 | Session ends mid-action | Type `half` in "Add a word or name" | "Add" is dark | 2 s |
| 33 | Session ends mid-action | Reload | The field is empty and "half" is not in the list: nothing is saved before "Add" | 15 s |
| 34 | Input limits | Paste 61 letters into "Add a word or name" | They are there | 2 s |
| 35 | Input limits | Press Return | "Use up to 60 characters." in red, and nothing is added | 3 s |
| 36 | Input limits | Clear the field | "Add" is greyed out and the red line is gone | 2 s |
| 37 | Input limits | Type `Ada <b>é😀 مرحبا` in the field | The signs stand there as you typed them | 3 s |
| 38 | Input limits | Click "Add" | The same signs in a small box with an x, and the field is empty | 5 s |
| 39 | Input limits | Type `ADA <b>é😀 مرحبا` in the field | The signs are there | 3 s |
| 40 | Input limits | Press Return | A red line that it "is already in the list." After 200 words it reads "The list is full at 200 words. Remove one to add another." | 5 s |
| 41 | Empty | Click the x of the saved word (read aloud "Remove Ada" and the rest) | No word is left, and the field stays ready | 5 s |
| 42 | Error | Run `chmod 500 ~/agi-qa-desktop` | Terminal is ready. The program cannot write its settings now | 2 s |
| 43 | Error | Click the switch "Clean up dictation" | It stays as it was, and "The setting could not be saved on this computer, so it was not changed." shows in red under "Quick Write" | 5 s |
| 44 | Error | Run `chmod 700 ~/agi-qa-desktop` | Terminal is ready | 2 s |
| 45 | Error | Look for "Quick Write is not listening" | BLOCKED: the row, with "Try again" (read aloud "Try again: start listening for your keys"), and a notification of the same name show only when the helper cannot start. A download that fails says "The download did not finish." | 2 s |
| 46 | Error | Look for a model you no longer have | BLOCKED: the list then shows its name with "(unavailable)", and under it "is not available to you now. Choose Default or another model." | 2 s |
| 47 | Offline | Set up DESK-LINK `agiworkforce-cloud://settings/desktop` | The page, with "More" closed | 20 s |
| 48 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 49 | Offline | Click "Show" beside "More" | "The model list could not be loaded." with "Try again" (read aloud "Try again: model list"), and "Model" still on "Default" | 15 s |
| 50 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 51 | Offline | Click "Try again" beside "Model" | The red line is gone and the list has models | 15 s |
| 52 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 53 | Refresh | Set up DESK-START | "Write anywhere" is on, and neither the program nor macOS asks again | 60 s |

### Pass

Nothing listened to the keys before a yes in the program's own question and in macOS, Settings said truthfully which of the two was missing, and every choice was kept.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add what macOS shows under Accessibility.

### Reset

1. Turn "Mute other audio while you speak" off, remove every saved word and Set up GATE-NORMAL. Leave "Write anywhere" on for the next flows.

## Flow DESK-WRITE-02: Dictate with a held key

Covers: `panel:web/quick-write-panel`, `window:desktop/panel-create`, `web:/quick-ask/write`, `panel:web/quick-write-settings`, `notification:desktop/main-start-quick-write`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START.
- State: the microphone was not asked for yet. No saved word.
- Anchors: after the first hold a small bar without a title, low on the screen in the middle, above every app.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up QW-NOTE | TextEdit with "The meeting is on Monday." and the cursor under it | 10 s |
| 2 | Hold Right Command for 3 seconds while you say "test" | A bar that says "Starting" until the microphone gives sound and then "Listening", with moving bars and an x ("Cancel"); TextEdit keeps the cursor. The first time macOS asks for the microphone, a person allows it, and this step is done again | 30 s |
| 3 | Look at TextEdit | "What is five plus six?" once for each hold that was not interrupted, and the bar is gone. It may say "Written as you said it. Clean-up did not work this time." first: the test model has no answer yet | 15 s |
| 4 | Set up QW-WORD `QA echo <result use="insert">Tidied by the model.</result>` | The line is in the list under "Words to recognize" | 10 s |
| 5 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 6 | Hold Right Command for 3 seconds while you say "test" | While you hold: "Listening", or your own words where this Mac recognises them. After you let go: "Writing down what you said", "Cleaning up. Esc keeps your words as you said them.", then no bar and "Tidied by the model." in TextEdit | 20 s |
| 7 | Set up QW-SETTINGS | "Clean up dictation" is on | 10 s |
| 8 | Click the switch "Clean up dictation" | It is off | 3 s |
| 9 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 10 | Hold Right Command for 3 seconds while you say "test" | "What is five plus six?" in TextEdit and no "Cleaning up". Terminal 1 prints "speech to text" and no numbered line | 15 s |
| 11 | Set up QW-SETTINGS | "Recognize speech" is on "AGI Cloud" | 10 s |
| 12 | Choose "On this Mac only" in the list "Recognize speech" | The list shows it. A red line under it means this Mac cannot do it yet: then the next two steps are BLOCKED | 5 s |
| 13 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 14 | Hold Right Command for 4 seconds while you say "hello from this Mac" | Your own words grow in the bar while you speak and are typed when you let go. Terminal 1 prints nothing. Where this Mac cannot: "This Mac cannot recognise that language yet. Choose another in Settings, Desktop app, Quick Write." | 15 s |
| 15 | Choose "AGI Cloud" in the list "Recognize speech" | The list shows it | 5 s |
| 16 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 17 | Press Option Shift V | The bar with "Listening. Press the key again to finish.", with no key held. Your own words take its place where this Mac recognises them | 5 s |
| 18 | Say "test" | The bars move | 3 s |
| 19 | Press Option Shift V | The bar ends and "What is five plus six?" is typed, with a space before it | 15 s |
| 20 | Press Right Command twice quickly | "Starting", then "Listening. Press the key again to finish.", with no key held | 5 s |
| 21 | Type `abc` | The letters are in TextEdit and the bar goes on listening | 3 s |
| 22 | Say "test" | The bars move | 3 s |
| 23 | Press Right Command once | The bar ends and "What is five plus six?" stands after "abc" | 15 s |
| 24 | Hold Right Command for 4 seconds while you say "test", with the left Shift key pressed after 2 seconds | The bar ends at the Shift key, and what you said until then is typed: after the first second another key or a click keeps your words | 20 s |
| 25 | Switch to AGI Desktop | Settings, as you left it | 2 s |
| 26 | Press Command N | A new chat with the cursor in the message box | 15 s |
| 27 | Hold Right Command for 3 seconds while you say "test" | No bar: the strip with moving bars in the message box, then "What is five plus six?" in it, not sent | 20 s |
| 28 | Clear the message box | The grey words are back | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 30 | Loading | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 31 | Loading | Hold Right Command for 3 seconds while you say "test" | The bar at once, then "Writing down what you said" with a turning ring for at least 5 seconds, then the text | 30 s |
| 32 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 33 | Loading | Set up QW-WORD `QA wait` | The line is in the list: the clean-up now takes ten seconds | 10 s |
| 34 | Loading | Click the switch "Clean up dictation" | It is on | 3 s |
| 35 | Loading | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 36 | Loading | Hold Right Command for 3 seconds while you say "test" | "Cleaning up. Esc keeps your words as you said them." stays for eight seconds; then your words are typed as you said them, with "Written as you said it. Clean-up did not work this time." | 25 s |
| 37 | Loading | Hold Right Command for 3 seconds while you say "test" | "Cleaning up" again. Go on with the next step at once | 6 s |
| 38 | Loading | Hold Right Command for 3 seconds while you say "test" | A new bar listens while the first text is still cleaned up. Both texts land, the first one first, and none is lost | 40 s |
| 39 | Loading | Hold Right Command for 3 seconds while you say "test" | "Cleaning up" again. Go on with the next step at once | 6 s |
| 40 | Loading | Press Escape | "What is five plus six?" is typed at once, as it was said | 5 s |
| 41 | Loading | Hold Right Command for 3 seconds while you say "test" | "Cleaning up" again. Go on with the next step at once | 6 s |
| 42 | Loading | Press Escape twice quickly | No panel is left, whatever it was doing, and Escape works in every app again | 5 s |
| 43 | Loading | Click the switch "Clean up dictation" | It is off | 3 s |
| 44 | Repeated press | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 45 | Repeated press | Press Right Command once | No bar and no text: one tap does nothing | 3 s |
| 46 | Repeated press | Press Right Command five times quickly | One bar at most, which goes on or ends. Never two | 5 s |
| 47 | Repeated press | Press Escape | No bar is left | 3 s |
| 48 | Repeated press | Click the switch "Tap twice to keep listening" | It is off | 5 s |
| 49 | Repeated press | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 50 | Repeated press | Press Right Command twice quickly | No bar opens and nothing is typed | 3 s |
| 51 | Repeated press | Click the switch "Tap twice to keep listening" | It is on | 5 s |
| 52 | Repeated press | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 53 | Repeated press | Press Right Command C | What is marked is copied, as always, and no bar stays: another key in the first second means an ordinary shortcut | 3 s |
| 54 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 55 | Session ends while idle | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 56 | Session ends while idle | Hold Right Command for 3 seconds while you say "test" | No text comes. A notification "Sign in to use Quick Write" with "Open the app and sign in, then try again.", or the panel with "Sign in to the app to use Quick Write.". Write which | 10 s |
| 57 | Session ends while idle | Look at the panel, when it is there | It goes by itself after a few seconds, or with its x ("Close"), and Escape works in every app | 5 s |
| 58 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 59 | Session ends mid-action | Press Option Shift V over TextEdit | The bar with "Listening" | 10 s |
| 60 | Session ends mid-action | Set up SESSION-END | The bar is gone with the session, and nothing is typed later | 20 s |
| 61 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 62 | Input limits | Press Option Shift V over TextEdit | The bar with "Listening" | 5 s |
| 63 | Input limits | Say "test" | The bars move | 3 s |
| 64 | Input limits | Wait 240 seconds | "1 minute left" beside the words of the bar. Without a sound for a while the bar also says "No sound from" and the name of the microphone | 250 s |
| 65 | Input limits | Wait 60 seconds | The recording ends by itself after five minutes and its text is typed | 80 s |
| 66 | Empty | Press Option Shift V over TextEdit, in a quiet room | The bar with "Listening" | 5 s |
| 67 | Empty | Wait 8 seconds without a word | "No sound from" and the name of the microphone | 10 s |
| 68 | Empty | Press Option Shift V | "Nothing was heard.", which goes by itself. Nothing is typed, and Terminal 1 prints no "speech to text" | 10 s |
| 69 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 70 | Error | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 71 | Error | Hold Right Command for 3 seconds while you say "test" | "Transcription is unavailable right now. Your recording is kept, so you can try again shortly." with "Try again" and an x ("Close"). A long line may be cut | 20 s |
| 72 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 73 | Error | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 74 | Error | Click "Try again" on the panel | The same recording is written down and typed | 20 s |
| 75 | Error | Look with the microphone turned off for the program in macOS | A hold says "Microphone access is off for this app. Turn it on in System Settings, Privacy & Security." A person changes it; an agent writes BLOCKED | 60 s |
| 76 | Error | Open `http://localhost:3000/quick-ask/write` in Chrome, signed in | "Quick Write opens from the desktop app, over the app you are writing in." and nothing listens | 15 s |
| 77 | Error | Press Option Shift V over TextEdit | The bar with "Listening" | 5 s |
| 78 | Error | Run `pkill -KILL -f 'Electron Helper .Renderer'` | The bar is gone, and a notification "Quick Write stopped" with "Its page could not be loaded. Check your connection, then try again." The window of AGI Desktop comes back by itself | 15 s |
| 79 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 80 | Offline | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 81 | Offline | Hold Right Command for 3 seconds while you say "test" | "Could not reach transcription. Check your connection and try again." with "Try again" | 20 s |
| 82 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 83 | Offline | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 84 | Offline | Click "Try again" on the panel | The text is typed: the recording was kept | 20 s |
| 85 | Refresh | Press Option Shift V | The bar with "Listening" | 5 s |
| 86 | Refresh | Press Escape | The bar is gone and nothing is typed | 3 s |
| 87 | Refresh | Press Option Shift V | The bar with "Listening" | 5 s |
| 88 | Refresh | Quit AGI Desktop | The bar is gone and nothing is typed later | 10 s |
| 89 | Refresh | Set up DESK-START | The program is open; the next hold works and the microphone is not asked for again | 60 s |

### Pass

Words went only into the app that was in front, once for each hold; a failure, a slow clean-up or a key pressed by mistake kept the recording or the words; and Escape always ended it.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the app in front, the choice in "Recognize speech" and the words in the bar.

### Reset

1. Remove the saved word, "Recognize speech" on "Automatic", "Clean up dictation" on, close TextEdit and Set up GATE-NORMAL.

## Flow DESK-WRITE-03: Have text written by typing and by speaking

Covers: `panel:web/quick-write-panel`, `window:desktop/panel-create`, `web:/quick-ask/write`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START.
- State: no saved word. Visual Studio Code is installed; without it the steps in it are BLOCKED.
- Anchors: after the first hold a panel with a field, low on the screen in the middle, above TextEdit.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up QW-NOTE | TextEdit with one line and the cursor under it | 10 s |
| 2 | Hold Right Option for 1 second | A panel with the grey words "What should AGI write?", the cursor in it, an arrow ("Write"), greyed out, and an x ("Cancel"). It stays when you let go | 5 s |
| 3 | Type `QA echo <result use="insert">Written by typing.</result>` | The words are in the field and the arrow is dark | 5 s |
| 4 | Press Return | "Writing" with a turning ring, then no panel, and "Written by typing." in TextEdit | 20 s |
| 5 | Look at Terminal 1 | One numbered line with "QA echo" | 3 s |
| 6 | Set up QW-WORD `QA echo <result use="insert">Written by speaking.</result>` | The line is in the list | 10 s |
| 7 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 8 | Hold Right Command and Right Option together for 3 seconds while you say "test" | "Starting", "Say what to write" with moving bars, then "Writing down what you said", "Writing", and "Written by speaking." in TextEdit | 25 s |
| 9 | Set up QW-WORD `QA echo <result use="replace">Shorter now.</result>` | The line is in the list, for a request about a draft further on | 10 s |
| 10 | Run `pbcopy < ~/agi-qa-files/quick-write/long-insert.txt` | Terminal is ready. A long request is on the clipboard | 2 s |
| 11 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 12 | Hold Right Option for 1 second | The panel with the field | 5 s |
| 13 | Press Command V | The long request is in the field, which stays its size and scrolls | 3 s |
| 14 | Press Return | A card "Draft" with the text, "Check it before you send it. AGI can make mistakes.", "Try again", "Copy", "Insert" and an x ("Close"). Nothing is in TextEdit yet | 20 s |
| 15 | Click "Try again" | "Writing", then the same card | 20 s |
| 16 | Click "Insert" | The card is gone and the text is in TextEdit at the cursor | 10 s |
| 17 | Press Command V | The line that begins "QA echo" is pasted: the clipboard is as it was before | 3 s |
| 18 | Run `pbcopy < ~/agi-qa-files/quick-write/long-insert.txt` | Terminal is ready | 2 s |
| 19 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 20 | Hold Right Option for 1 second | The panel with the field | 5 s |
| 21 | Press Command V | The long request is in the field | 3 s |
| 22 | Press Return | The card "Draft" again | 20 s |
| 23 | Hold Right Command and Right Option together for 3 seconds while you say "make it shorter" | The card gives way to "Say what to write": a spoken request over an open draft is about that draft. Then "Shorter now." is at the cursor, and the long text is not | 25 s |
| 24 | Run `pbcopy < ~/agi-qa-files/quick-write/lines.txt` | Terminal is ready. A request for two lines is on the clipboard | 2 s |
| 25 | Open Visual Studio Code with a new empty file | The cursor is in the file | 15 s |
| 26 | Hold Right Option for 1 second | The panel with the field | 5 s |
| 27 | Press Command V | The request is in the field | 3 s |
| 28 | Press Return | The card "Draft" with "Several lines would be reformatted by this editor, so copy them instead.", "Try again" and "Copy" but no "Insert". Nothing is in the file | 20 s |
| 29 | Click "Try again" | "Writing", then the same card: the button does something | 20 s |
| 30 | Click "Copy" | "Copied.", which goes by itself, and Command V in TextEdit gives two lines | 10 s |
| 31 | Switch to AGI Desktop | Its window is in front | 2 s |
| 32 | Hold Right Option for 1 second | Nothing opens: writing works over other apps only | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Set up QW-ASK `QA stall` over TextEdit | "Writing" stays with its ring | 5 s |
| 34 | Loading | Hold Right Option for 1 second | No second panel. The line reads "Still on the last one. Esc stops it." for two seconds, then "Writing" again | 5 s |
| 35 | Loading | Wait 20 seconds | "Quick Write took too long. Try again." with "Try again" and an x ("Close") | 30 s |
| 36 | Loading | Click the x ("Close") | The panel is gone and TextEdit is as it was | 3 s |
| 37 | Repeated press | Hold Right Option for 1 second | The panel with the field | 5 s |
| 38 | Repeated press | Hold Right Option for 1 second | The same field stays, and no second one opens | 5 s |
| 39 | Repeated press | Type `QA echo <result use="insert">Only once.</result>` | The words are in the field | 5 s |
| 40 | Repeated press | Triple-click the arrow ("Write") | "Only once." is in TextEdit once, and Terminal 1 prints one numbered line | 20 s |
| 41 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 42 | Session ends while idle | Set up QW-ASK `QA echo <result use="insert">Too late.</result>` over TextEdit | "Too late." is not typed. A notification "Sign in to use Quick Write", or the panel says that you have to sign in. Write which | 20 s |
| 43 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 44 | Session ends mid-action | Hold Right Option for 1 second over TextEdit | The panel with the field | 5 s |
| 45 | Session ends mid-action | Type `HALF` | The word is in the field | 2 s |
| 46 | Session ends mid-action | Set up SESSION-END | The panel is gone, "HALF" is not in TextEdit, and logging out threw it away | 20 s |
| 47 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 48 | Input limits | Set up QW-ASK `QA echo <result use="insert">Hi 😀 <b>é</b> مرحبا</result>` over TextEdit | "Hi 😀 <b>é</b> مرحبا" in TextEdit, sign for sign, with no word in bold | 20 s |
| 49 | Input limits | Run `pbcopy < ~/agi-qa-files/quick-write/too-long.txt` | 20,001 letters are on the clipboard, one more than a request may have | 2 s |
| 50 | Input limits | Hold Right Option for 1 second over TextEdit | The panel with the field | 5 s |
| 51 | Input limits | Press Command V | The letters are in the field | 5 s |
| 52 | Input limits | Press Return | A sentence that the request could not be read, with "Try again" and an x ("Close"). Nothing is typed | 20 s |
| 53 | Input limits | Click the x ("Close") | The panel is gone | 3 s |
| 54 | Input limits | Look for an app that says nothing about its text, such as some games | BLOCKED without one: several lines stay in a card "Draft" with "This app does not say what the cursor is in, so several lines stay here. Copy them instead." and no "Insert"; one line is typed | 2 s |
| 55 | Empty | Hold Right Option for 1 second over TextEdit | The panel, with the arrow greyed out | 5 s |
| 56 | Empty | Press Return | Nothing is sent and the field stays | 3 s |
| 57 | Empty | Press Escape | The panel is gone | 3 s |
| 58 | Error | Set up QW-ASK `QA error` over TextEdit | "Quick Write is unavailable right now. Try again in a moment." with "Try again" | 30 s |
| 59 | Error | Click the x ("Close") | The panel is gone and TextEdit is as it was | 3 s |
| 60 | Error | Set up QW-ASK `hello` over TextEdit | "Quick Write could not make usable text from this. Try again.": the test model did not answer in the form | 30 s |
| 61 | Error | Click the x ("Close") | The panel is gone | 3 s |
| 62 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 63 | Offline | Set up QW-ASK `QA echo <result use="insert">Back again.</result>` over TextEdit | "AGI could not be reached. Check your connection." with "Try again" | 20 s |
| 64 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 65 | Offline | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 66 | Offline | Click "Try again" on the panel | "Back again." in TextEdit: the request was kept | 20 s |
| 67 | Refresh | Set up QW-ASK `QA wait` over TextEdit | "Writing" | 5 s |
| 68 | Refresh | Quit AGI Desktop | The panel is gone and nothing is typed later | 25 s |
| 69 | Refresh | Set up DESK-START | The program is open, and the next hold opens an empty field | 60 s |

### Pass

A short text went straight to the cursor once, a long one and one for a code editor were shown first, and a request that failed was kept and typed after "Try again".

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the app in front, the request word for word and the lines of Terminal 1.

### Reset

1. Remove the saved word, close TextEdit and the file in Visual Studio Code without saving, and Set up GATE-NORMAL.

## Flow DESK-WRITE-04: Change selected text

Covers: `panel:web/quick-write-panel`, `window:desktop/panel-create`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START.
- State: no saved word.
- Anchors: "Monday" in the first line of TextEdit; the panel with "What should AGI do with the selected text?" after a hold.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up QW-NOTE | TextEdit with "The meeting is on Monday." | 10 s |
| 2 | Double-click "Monday" | The word is marked | 2 s |
| 3 | Hold Right Option for 1 second | The panel with the grey words "What should AGI do with the selected text?"; "Monday" stays marked | 5 s |
| 4 | Type `QA echo <result use="replace">Friday</result>` | The words are in the field | 5 s |
| 5 | Press Return | No panel, and the line reads "The meeting is on Friday." | 20 s |
| 6 | Press Command Z | "Monday" is back. It may need a second press; write how many | 3 s |
| 7 | Set up QW-WORD `QA echo <result use="replace">Thursday</result>` | The line is in the list | 10 s |
| 8 | Double-click "Monday" | The word is marked | 2 s |
| 9 | Hold Right Command and Right Option together for 3 seconds while you say "test" | "Say what to write", "Writing down what you said", "Writing", and the line reads "The meeting is on Thursday." | 25 s |
| 10 | Run `pbcopy < ~/agi-qa-files/quick-write/long-replace.txt` | Terminal is ready. A long request is on the clipboard | 2 s |
| 11 | Double-click "Thursday" | The word is marked | 2 s |
| 12 | Hold Right Option for 1 second | The panel for the selected text | 5 s |
| 13 | Press Command V | The request is in the field | 3 s |
| 14 | Press Return | A card "Draft" with the text, "Check it before you send it. AGI can make mistakes.", "Try again", "Copy", "Insert" and an x ("Close"). "Thursday" is still there | 20 s |
| 15 | Click in the empty line under the text in TextEdit | No word is marked. The card stays above | 2 s |
| 16 | Click "Insert" | Nothing is typed. The card says "The selected text has changed. Insert puts this at the cursor." | 10 s |
| 17 | Click "Insert" | The long text is at the cursor, and "Thursday" is still in its line | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 19 | Loading | Double-click "Thursday" | The word is marked | 2 s |
| 20 | Loading | Set up QW-ASK `QA echo <result use="replace">Sunday</result>` over TextEdit | "Writing" for at least 5 seconds with "Thursday" still marked, then "Sunday" in its place | 30 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Repeated press | Double-click "Sunday" | The word is marked | 2 s |
| 23 | Repeated press | Hold Right Option for 1 second | The panel for the selected text | 5 s |
| 24 | Repeated press | Type `QA echo <result use="replace">Tuesday</result>` | The words are in the field | 5 s |
| 25 | Repeated press | Triple-click the arrow ("Write") | "Tuesday" is there once, and Terminal 1 prints one numbered line | 20 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 27 | Session ends while idle | Double-click "Tuesday" | The word is marked | 2 s |
| 28 | Session ends while idle | Set up QW-ASK `QA echo <result use="replace">Never</result>` over TextEdit | "Tuesday" stays. A notification "Sign in to use Quick Write", or the panel says that you have to sign in. Write which | 20 s |
| 29 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 30 | Session ends mid-action | Double-click "Tuesday" | The word is marked | 2 s |
| 31 | Session ends mid-action | Hold Right Option for 1 second | The panel for the selected text | 5 s |
| 32 | Session ends mid-action | Set up SESSION-END | The panel is gone and "Tuesday" is untouched | 20 s |
| 33 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 34 | Input limits | Double-click "Tuesday" | The word is marked | 2 s |
| 35 | Input limits | Set up QW-ASK `QA echo <result use="insert">Beside it.</result>` over TextEdit | A card "Answer" with "Beside it.": text meant for the cursor is never typed over a selection by itself | 20 s |
| 36 | Input limits | Press Escape | The card is gone and "Tuesday" is untouched | 3 s |
| 37 | Input limits | Run `open -a TextEdit ~/agi-qa-files/quick-write/big.txt` | A second document with 21,000 letters, more than one request can hold | 10 s |
| 38 | Input limits | Press Command A | All of it is marked | 3 s |
| 39 | Input limits | Set up QW-ASK `QA echo <result use="replace">Short</result>` over TextEdit | The card "Draft" with "Only the first part of the selection was read, so this cannot take its place. Copy it instead.", "Try again" and "Copy", without "Insert" | 20 s |
| 40 | Input limits | Press Escape | The card is gone and the document still has every letter | 3 s |
| 41 | Empty | Click in the empty line under the text in `note.txt` | Nothing is marked | 2 s |
| 42 | Empty | Hold Right Option for 1 second | "What should AGI write?", not a word about selected text | 5 s |
| 43 | Empty | Press Escape | The panel is gone | 3 s |
| 44 | Error | Double-click "Tuesday" | The word is marked | 2 s |
| 45 | Error | Set up QW-ASK `QA error` over TextEdit | "Quick Write is unavailable right now. Try again in a moment.", and "Tuesday" is untouched | 30 s |
| 46 | Error | Click the x ("Close") | The panel is gone | 3 s |
| 47 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 48 | Offline | Double-click "Tuesday" | The word is marked | 2 s |
| 49 | Offline | Set up QW-ASK `QA echo <result use="replace">Saturday</result>` over TextEdit | "AGI could not be reached. Check your connection.", and "Tuesday" is untouched | 20 s |
| 50 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 51 | Offline | Double-click "Tuesday" | The word is marked | 2 s |
| 52 | Offline | Click "Try again" on the panel | "Saturday" in its place | 20 s |
| 53 | Refresh | Double-click "Saturday" | The word is marked | 2 s |
| 54 | Refresh | Set up QW-ASK `QA wait` over TextEdit | "Writing" | 5 s |
| 55 | Refresh | Quit AGI Desktop | The panel is gone, and "Saturday" is untouched also after 25 seconds | 30 s |
| 56 | Refresh | Set up DESK-START | The program is open; no request goes on by itself | 60 s |

### Pass

Only the marked words changed, and only once; when the marks had moved or the request failed the document stayed as it was.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the marked words, the request word for word and the document after it.

### Reset

1. Remove the saved word, close both documents without saving and Set up GATE-NORMAL.
