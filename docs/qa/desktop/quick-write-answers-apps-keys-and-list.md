# AGI Desktop: Quick Write, answers, windows, apps, keys and the saved list

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The second half of Quick Write: an answer that is shown and not typed, reading a window for context, the apps it never types into, its keys, and the list of requests it keeps on this Mac. Turning it on, dictating and writing are in `desktop/quick-write.md`.

## Covers

- `panel:web/quick-write-settings`
- `dialog:web/quick-write-answers`
- `panel:web/quick-write-panel`
- `window:desktop/panel-create`
- `notification:desktop/main-start-quick-write`
- `native-dialog:desktop/main-confirm-quick-write`
- `dialog:web/quick-write-list`
- `native-dialog:desktop/service-export-history`

## Set up for this file

Every step named QW- is in `desktop/quick-write.md`, "Set up for this file", with how the test model is told what to answer; read that part first. DESK-START, DESK-SIGN-IN and DESK-LINK are in `desktop/first-start-sign-in-and-updates.md`. A person sits at the Mac.

- **QW-LIST.** QW-SETTINGS, then click "Manage" beside "Keep a list of requests".

## Flow DESK-WRITE-05: Ask a question and read the answer

Covers: `panel:web/quick-write-panel`, `window:desktop/panel-create`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START.
- State: no saved word. Finder shows a window with nothing private.
- Anchors: after a question a card with the heading "Answer", low on the screen in the middle.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up QW-NOTE | TextEdit with one line and the cursor under it | 10 s |
| 2 | Set up QW-ASK `QA echo <result use="answer">Eleven.</result>` over TextEdit | A card "Answer" with "Eleven.", "Check it before you send it. AGI can make mistakes.", "Try again", "Copy", "Insert" and an x ("Close"). Nothing is typed | 20 s |
| 3 | Click "Copy" | "Copied.", then the card is gone. TextEdit is as it was | 10 s |
| 4 | Press Command V in TextEdit | "Eleven." | 3 s |
| 5 | Set up QW-WORD `QA echo <result use="answer">Eleven.</result>` | The line is in the list | 10 s |
| 6 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 7 | Hold Right Command and Right Option together for 3 seconds while you say "what is five plus six" | "Say what to write", then the card "Answer" with "Eleven." and nothing typed | 25 s |
| 8 | Click "Insert" | The card is gone and "Eleven." is at the cursor: only your press put it there | 10 s |
| 9 | Click a Finder window | Finder is in front | 2 s |
| 10 | Set up QW-ASK `QA echo <result use="answer">Eleven.</result>` over Finder | The card with "Try again" and "Copy". "Insert" is missing, since nothing there takes text | 20 s |
| 11 | Click the x ("Close") | The card is gone and the clipboard is as it was | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 13 | Loading | Set up QW-ASK `QA echo <result use="answer">Eleven.</result>` over TextEdit | "Writing" for at least 5 seconds, then the card, which does not jump once it is there | 30 s |
| 14 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 15 | Repeated press | Rapid-click "Try again" on the card | One card "Answer" at the end, and one new numbered line in Terminal 1. Write how many | 20 s |
| 16 | Repeated press | Press Escape | The card is gone | 3 s |
| 17 | Session ends while idle | Set up QW-ASK `QA echo <result use="answer">Eleven.</result>` over TextEdit | The card "Answer" | 20 s |
| 18 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 19 | Session ends while idle | Click "Try again", when the card is still there | Words that you have to sign in, or the card is gone. Never an endless ring | 35 s |
| 20 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 21 | Session ends mid-action | Set up QW-ASK `QA echo <result use="answer">Eleven.</result>` over TextEdit | The card "Answer" | 20 s |
| 22 | Session ends mid-action | Set up SESSION-END | The card is gone and its text is nowhere: it was not saved | 20 s |
| 23 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 24 | Input limits | Run `pbcopy < ~/agi-qa-files/quick-write/long-answer.txt` | Terminal is ready | 2 s |
| 25 | Input limits | Hold Right Option for 1 second over TextEdit | The panel with the field | 5 s |
| 26 | Input limits | Press Command V | The request is in the field | 3 s |
| 27 | Input limits | Press Return | The card "Answer"; its text scrolls inside, and every button stays in view | 20 s |
| 28 | Input limits | Press Escape | The card is gone | 3 s |
| 29 | Empty | Set up QW-ASK `QA empty` over TextEdit | "Quick Write could not make usable text from this. Try again.", never an empty card | 30 s |
| 30 | Empty | Click the x ("Close") | The panel is gone | 3 s |
| 31 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 32 | Error | Set up QW-ASK `QA echo <result use="answer">Eleven.</result>` over TextEdit | "The network gate answered instead of the server." with "Try again" | 20 s |
| 33 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 34 | Error | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 35 | Error | Click "Try again" on the panel | The card "Answer" | 20 s |
| 36 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 37 | Offline | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 38 | Offline | Click "Try again" on the card | "AGI could not be reached. Check your connection." with "Try again" | 20 s |
| 39 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 40 | Offline | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 41 | Offline | Click "Try again" on the panel | The card "Answer" | 20 s |
| 42 | Refresh | Quit AGI Desktop | The card is gone | 10 s |
| 43 | Refresh | Set up DESK-START | No card comes back by itself, and TextEdit holds nothing new | 60 s |

### Pass

An answer was shown and never typed by itself; only "Copy" or "Insert" took it anywhere.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the app in front, the question and the buttons on the card.

### Reset

1. Remove the saved word, close TextEdit without saving and Set up GATE-NORMAL.

## Flow DESK-WRITE-06: Let it read a window, or not, and change that later

Covers: `panel:web/quick-write-panel`, `dialog:web/quick-write-answers`, `panel:web/quick-write-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START, then QW-PAGE.
- State: Set up QW-WORD `QA echo <result use="window"></result>`: with it the test model asks for the window each time. No answer about windows is saved yet.
- Anchors: the question is a small window of macOS's own look, above the panel; the page "QA page" in Chrome has the fields "Note" and "Secret".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `open -a TextEdit ~/agi-qa-files/quick-write/window.txt` | TextEdit with one line that begins "QA echo" | 10 s |
| 2 | Press Command Down | The cursor is under the line | 2 s |
| 3 | Set up QW-ASK `Write what the window says` over TextEdit | A question "Read the text in this TextEdit window?" with "AGI sends it with this request to answer it. It can include other people's messages. Password fields are left out.", "Not Now", "Read Once", "Always for TextEdit" and "Never for TextEdit", each to be read in full | 20 s |
| 4 | Click "Not Now" | Nothing is read: "Quick Write could not make usable text from this. Try again.", because the test model got nothing to work with | 20 s |
| 5 | Click "Try again" on the panel | The same question again | 20 s |
| 6 | Click "Read Once" | "Read from the window." is typed at the cursor: the window was read this time | 20 s |
| 7 | Set up QW-ASK `Write what the window says` over TextEdit | The question again: once was once | 20 s |
| 8 | Click "Always for TextEdit" | "Read from the window." is typed again | 20 s |
| 9 | Set up QW-ASK `Write what the window says` over TextEdit | No question, and the text is typed | 20 s |
| 10 | Set up QW-SETTINGS | "Read the window for context" on "Ask for each app and site" | 10 s |
| 11 | Click "Manage" beside "Read the window for context" (read aloud "Manage answers about reading windows") | A dialog "Reading windows" with "TextEdit" and "App, always read", "Change to Never" and "Remove" | 5 s |
| 12 | Click "Change to Never" beside "TextEdit" | "App, never read", and only "Remove" is left: Settings can never turn it into always | 5 s |
| 13 | Press Escape | The dialog is gone | 2 s |
| 14 | Set up QW-ASK `Write what the window says` over TextEdit | No question, and "Quick Write could not make usable text from this. Try again." | 30 s |
| 15 | Click the x ("Close") | The panel is gone | 3 s |
| 16 | Click in the field "Note" of the page in Chrome | The cursor is there | 2 s |
| 17 | Set up QW-ASK `Write what the window says` over Chrome | "Read the text in this Google Chrome window?" with "Always for 127.0.0.1" and "Never for 127.0.0.1": in a browser the answer is for the site | 20 s |
| 18 | Click "Read Once" | "Read from the page." in "Note" | 20 s |
| 19 | Set up QW-ASK `Write what the window says` over Chrome | The question again | 20 s |
| 20 | Click "Never for 127.0.0.1" | "Quick Write could not make usable text from this. Try again." | 20 s |
| 21 | Click the x ("Close") | The panel is gone | 3 s |
| 22 | Open `http://127.0.0.1:8811/page.html` in a new private window of Chrome (Command Shift N) | The same page in a dark window | 10 s |
| 23 | Click in the field "Note" there | The cursor is there | 2 s |
| 24 | Set up QW-ASK `Write what the window says` over the private window | No question, and "Quick Write could not make usable text from this. Try again.". A private window is never read | 30 s |
| 25 | Click the x ("Close") | The panel is gone | 3 s |
| 26 | Open `http://localhost:3000/chat` in Chrome | The chat page of AGI, with the cursor in its message box | 15 s |
| 27 | Set up QW-ASK `Write what the window says` over that page | No question: the pages of AGI itself are never read | 30 s |
| 28 | Click the x ("Close") | The panel is gone | 3 s |
| 29 | Set up QW-SETTINGS | "Quick Write" | 10 s |
| 30 | Choose "Never" in the list "Read the window for context" | The list shows it | 3 s |
| 31 | Click "Manage" beside it | "TextEdit" and "127.0.0.1" with "Site, never read", and "Reading windows is set to Never, so these answers are not used." | 5 s |
| 32 | Click "Remove" beside "TextEdit" | The line is gone | 5 s |
| 33 | Press Escape | The dialog is gone | 2 s |
| 34 | Choose "Ask for each app and site" in the list "Read the window for context" | The list shows it | 3 s |
| 35 | Set up QW-ASK `Write what the window says` over TextEdit | The question comes again, since its answer was removed | 20 s |
| 36 | Press Escape | The question and the panel are gone, and nothing is typed | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 37 | Loading | Set up QW-ASK `Write what the window says` over TextEdit | The panel says "Writing" while the question waits, for as long as you like | 60 s |
| 38 | Repeated press | Triple-click "Always for TextEdit" | The question goes with the first press, and "Manage" lists "TextEdit" once | 20 s |
| 39 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 40 | Session ends while idle | Set up QW-ASK `Write what the window says` over TextEdit | No question and nothing typed. A notification "Sign in to use Quick Write", or the panel says that you have to sign in | 20 s |
| 41 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 42 | Session ends mid-action | Set up QW-ASK `Write what the window says` over the page in a normal Chrome window, after removing "127.0.0.1" in "Manage" | The question | 30 s |
| 43 | Session ends mid-action | Set up SESSION-END | The question and the panel are gone, and nothing was read | 20 s |
| 44 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 45 | Input limits | Not applicable: the question has four buttons and no field, and the limits of the request itself are in DESK-WRITE-03 | - | - |
| 46 | Empty | Click "Remove" beside each line in "Manage" | "None yet. Quick Write asks the first time it needs each app or site." | 10 s |
| 47 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 48 | Error | Set up QW-ASK `Write what the window says` over TextEdit | No question. "The network gate answered instead of the server." with "Try again" | 20 s |
| 49 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 50 | Error | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 51 | Error | Click "Try again" on the panel | The question | 20 s |
| 52 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 53 | Offline | Click in the document of TextEdit, with the question still open | The question stays above | 2 s |
| 54 | Offline | Click "Never for TextEdit" | "AGI could not be reached. Check your connection.", and the answer is kept in "Manage" | 20 s |
| 55 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 56 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 57 | Refresh | Set up DESK-START | "Manage" still lists "TextEdit" with "App, never read" | 60 s |

### Pass

No window was read without a press on the program's own question or an answer given there earlier, private windows and the pages of AGI were never offered, and every answer could be taken back.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the title of the window in front and the question word for word.

### Reset

1. Remove every answer in "Manage" and the saved word, stop the page server in Terminal 9 with Control C, close TextEdit without saving and Set up GATE-NORMAL.

## Flow DESK-WRITE-07: Apps that are never typed into

Covers: `panel:web/quick-write-settings`, `panel:web/quick-write-panel`, `notification:desktop/main-start-quick-write`, `window:desktop/panel-create`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START, then QW-PAGE.
- State: "Clean up dictation" is off, no saved word, no app added by you. A person sits at the Mac; the app Passwords is on it.
- Anchors: in "More" the heading "Apps Quick Write never types into" with "What you say in an app you add is copied, not typed.", "Add app" and "Always included".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open Terminal with a new window | An empty prompt | 5 s |
| 2 | Hold Right Command for 3 seconds while you say "test" | The bar listens, then "Copied. Quick Write does not type into Terminal.", which goes by itself. Nothing stands at the prompt | 20 s |
| 3 | Set up QW-NOTE | TextEdit with the cursor under its line | 10 s |
| 4 | Press Command V | "What is five plus six?": nothing you said was lost | 3 s |
| 5 | Set up QW-ASK `QA echo <result use="insert">ls</result>` over Terminal | A card "Draft" with "ls", "Try again" and "Copy", without "Insert". Nothing stands at the prompt | 20 s |
| 6 | Click the x ("Close") | The card is gone | 3 s |
| 7 | Click in the field "Secret" of the page in Chrome | The cursor is there | 2 s |
| 8 | Hold Right Command for 3 seconds while you say "test" | No bar, and nothing is recorded. A notification "Quick Write is off here" with "Google Chrome may be asking for a password." | 10 s |
| 9 | Click in the field "Note" of the page | The cursor is there | 2 s |
| 10 | Press Option Shift V | The bar with "Listening" | 5 s |
| 11 | Click in the field "Secret" of the page | The cursor is there; the bar still listens | 2 s |
| 12 | Press Option Shift V | "Copied. That is a password field.", and "Secret" is empty | 20 s |
| 13 | Open the app Passwords, without unlocking it | Its locked window, or a question for the password of this Mac. Do not answer it | 10 s |
| 14 | Hold Right Command for 3 seconds while you say "test" | No bar. A notification "Quick Write is off here" with the name of the app and "may be asking for a password." | 10 s |
| 15 | Close the window of Passwords | It is gone | 3 s |
| 16 | Click in the terminal pane of Visual Studio Code | The cursor is at its prompt. BLOCKED without that program | 10 s |
| 17 | Hold Right Command for 3 seconds while you say "test" | "Copied. Quick Write does not type into" and the name of the program. Nothing stands at the prompt | 20 s |
| 18 | Click a Finder window | Finder is in front | 2 s |
| 19 | Hold Right Command for 3 seconds while you say "test" | "Copied. There was no text field to write in." | 20 s |
| 20 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 21 | Press Option Shift V | The bar with "Listening" | 5 s |
| 22 | Click a Finder window | Finder is in front, and the bar still listens | 2 s |
| 23 | Press Option Shift V | "Copied. Another app came to the front.", and TextEdit got nothing | 20 s |
| 24 | Set up QW-SETTINGS | "Always included" with the names of terminals and password apps, such as "Terminal", "iTerm", "Passwords" and "1Password" | 10 s |
| 25 | Click "Add app" | A small window with "Search apps" and the apps of this Mac. "Terminal" and "Passwords" are not offered: they are always included | 10 s |
| 26 | Type `TextEdit` in "Search apps" | One line, "TextEdit" | 3 s |
| 27 | Press Return | A row "TextEdit" with "Added by you" and "Remove" | 5 s |
| 28 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 29 | Hold Right Command for 3 seconds while you say "test" | "Copied. Quick Write does not type into TextEdit.", and the document is as it was | 20 s |
| 30 | Set up QW-SETTINGS | The row "TextEdit" | 10 s |
| 31 | Click "Remove" beside "TextEdit" (read aloud "Remove: TextEdit") | The row is gone | 5 s |
| 32 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 33 | Hold Right Command for 3 seconds while you say "test" | "What is five plus six?" is typed again | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up QW-SETTINGS | "Always included" may say "Loading…" for a moment, never that a terminal is allowed | 10 s |
| 35 | Loading | Click "Add app" | A turning ring until the apps are listed, never "No app matches." first | 10 s |
| 36 | Repeated press | Triple-click the line "TextEdit" | The small window closes and one row "TextEdit" is there | 5 s |
| 37 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 38 | Session ends while idle | Click "Remove" beside "TextEdit", when the page still shows | The row goes: this Mac keeps the list | 5 s |
| 39 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 40 | Session ends mid-action | Click "Add app" | The small window | 10 s |
| 41 | Session ends mid-action | Type `note` in "Search apps" | Only apps with "note" in the name | 3 s |
| 42 | Session ends mid-action | Reload | The small window is closed and no app was added | 15 s |
| 43 | Input limits | Click "Add app", with "More" open | The small window | 10 s |
| 44 | Input limits | Type `<b>zz😀` in "Search apps" | "No app matches." | 3 s |
| 45 | Input limits | Press Return | Nothing is added | 2 s |
| 46 | Input limits | Press Escape | The small window is closed | 2 s |
| 47 | Empty | Look at the list with no app added | Only "Always included", which has no "Remove" | 3 s |
| 48 | Error | Run `chmod 500 ~/agi-qa-desktop` | Terminal is ready. The program cannot write its settings now | 2 s |
| 49 | Error | Click "Add app" | The small window | 10 s |
| 50 | Error | Click the line "TextEdit" | No row is added, and "The setting could not be saved on this computer, so it was not changed." is in red under "Quick Write", scrolled into view | 5 s |
| 51 | Error | Run `chmod 700 ~/agi-qa-desktop` | Terminal is ready | 2 s |
| 52 | Error | Look for the other words of this list | BLOCKED: "Installed apps could not be read.", "The built-in list could not be read. Terminals and password managers stay included.", "That app was not added, because the list is full." and "Every installed app is already in the list." need a broken helper or 200 apps | 2 s |
| 53 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 54 | Offline | Click "Add app" | The apps of this Mac: no connection is needed | 10 s |
| 55 | Offline | Click the line "TextEdit" | The row "TextEdit" | 5 s |
| 56 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 57 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 58 | Refresh | Set up DESK-START | "TextEdit" is still in the list, and a hold over it copies | 60 s |

### Pass

Nothing was ever typed into a terminal, a password field or an app on the list, nothing was recorded over a password app, and what was said elsewhere was on the clipboard.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the app and the field in front, and the notification word for word.

### Reset

1. Remove "TextEdit" from the list, turn "Clean up dictation" on, stop the page server in Terminal 9 with Control C, close TextEdit without saving and Set up GATE-NORMAL.

## Flow DESK-WRITE-08: Change the keys, or turn them off

Covers: `panel:web/quick-write-settings`, `native-dialog:desktop/main-confirm-quick-write`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START.
- State: the three keys are on their first choice. "Clean up dictation" is off. Keys in brackets need a keyboard that has them.
- Anchors: "Dictate key", "Speak key" and "Type key", each with a list, under "Dictate" and "Write for me".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the list "Dictate key" | "Right Command", "Right Control", "Right Option", "Fn" and "Off" | 3 s |
| 2 | Choose "Right Option" in that list | The list goes back to "Right Command", and "Right Option is already the key for Type." is in red under the row | 5 s |
| 3 | Choose "Fn" in the list "Dictate key" | The list shows it and the red line is gone | 5 s |
| 4 | Set up QW-NOTE | TextEdit with the cursor under its line | 10 s |
| 5 | Hold Fn for 3 seconds while you say "test" | The bar, then "What is five plus six?" is typed. A tap on Fn still does what macOS does with it | 20 s |
| 6 | Hold Right Command for 3 seconds | Nothing opens: the old key is free again | 5 s |
| 7 | Choose "Off" in the list "Dictate key" | The list shows it | 5 s |
| 8 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 9 | Hold Fn for 3 seconds | Nothing opens | 5 s |
| 10 | Press Option Shift V | The bar with "Listening": this key works without a held one | 5 s |
| 11 | Press Escape | The bar is gone and nothing is typed | 3 s |
| 12 | Click the list "Type key" | "Right Option", "Right Control", "Right Shift" and "Off" | 3 s |
| 13 | Choose "Right Shift" in that list | The list shows it | 5 s |
| 14 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 15 | Hold Right Shift for 1 second | The panel "What should AGI write?" | 5 s |
| 16 | Press Escape | The panel is gone | 3 s |
| 17 | Click the list "Speak key" | "Right Command + Right Option", "Right Command + Right Shift", "Right Option + Right Control", "Right Command + Right Control", "Right Control + Right Shift" and "Off" | 3 s |
| 18 | Choose "Right Command + Right Shift" in that list | The list shows it | 5 s |
| 19 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 20 | Hold Right Command and Right Shift together for 3 seconds | "Say what to write" | 5 s |
| 21 | Choose "Right Command" in the list "Dictate key" | The list shows it | 10 s |
| 22 | Choose "Right Command + Right Option" in the list "Speak key" | The list shows it | 5 s |
| 23 | Choose "Right Option" in the list "Type key" | The list shows it | 5 s |
| 24 | Click the switch "Write anywhere" | Off without a question, and every row under it is gone | 5 s |
| 25 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 26 | Hold Right Command for 3 seconds | Nothing opens: nothing listens to the keys now | 5 s |
| 27 | Press Option Shift V | AGI Desktop is in front, with moving bars in its message box: with Quick Write off this key dictates there | 10 s |
| 28 | Press Option Shift V | "What is five plus six?" in the message box, not sent, and nothing in TextEdit | 20 s |
| 29 | Set up QW-SETTINGS | "Write anywhere" is off | 10 s |
| 30 | Click the switch "Write anywhere" | The question "Write into other apps with a held key?" | 5 s |
| 31 | Click "Turn On Quick Write" | On, with the same keys as before | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Reload | The three lists show the right keys at once, never the first choice and then another | 15 s |
| 33 | Repeated press | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 34 | Repeated press | Press Right Option five times quickly | No panel: a tap does nothing | 5 s |
| 35 | Repeated press | Press Option Shift V twice quickly | One bar that ends again, or one that goes on. Never two | 10 s |
| 36 | Repeated press | Press Escape | No bar is left | 3 s |
| 37 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 38 | Session ends while idle | Choose "Off" in the list "Type key", when the page still shows | The list shows it: this Mac keeps it | 5 s |
| 39 | Session ends mid-action | Set up SESSION-END | "Sign in to AGI" | 20 s |
| 40 | Session ends mid-action | Set up DESK-SIGN-IN | The page you left | 60 s |
| 41 | Session ends mid-action | Set up QW-SETTINGS | "Type key" is still on "Off" | 10 s |
| 42 | Input limits | Choose "Off" in the list "Dictate key" | The list shows it | 5 s |
| 43 | Input limits | Choose "Off" in the list "Speak key" | All three keys are "Off". "Accessibility is off" does not show, since macOS still allows the program | 10 s |
| 44 | Input limits | Press Option Shift V over TextEdit | The bar with "Listening" over TextEdit: this key does not depend on the three | 5 s |
| 45 | Input limits | Press Option Shift V | The bar ends and the text is typed | 20 s |
| 46 | Empty | Look at the lists | A key can be "Off" but never empty | 3 s |
| 47 | Error | Run `chmod 500 ~/agi-qa-desktop` | Terminal is ready. The program cannot write its settings now | 2 s |
| 48 | Error | Choose "Right Command" in the list "Dictate key" | The list goes back to "Off", and "The setting could not be saved on this computer, so it was not changed." is in red | 5 s |
| 49 | Error | Run `chmod 700 ~/agi-qa-desktop` | Terminal is ready | 2 s |
| 50 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 51 | Offline | Choose "Right Command" in the list "Dictate key" | The list shows it: no connection is needed | 5 s |
| 52 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 53 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 54 | Refresh | Set up DESK-START | "Dictate key" is on "Right Command", the other two still on "Off" | 60 s |

### Pass

Two actions never had the same key, a key that was changed or off did nothing any more, and turning Quick Write off stopped all of it at once.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the three keys as Settings shows them and the keyboard you used.

### Reset

1. Put "Speak key" on "Right Command + Right Option", "Type key" on "Right Option", turn "Clean up dictation" on, clear the message box, close TextEdit without saving and Set up GATE-NORMAL.

## Flow DESK-WRITE-09: The saved list: copy, delete, export and turn it off

Covers: `dialog:web/quick-write-list`, `native-dialog:desktop/service-export-history`, `panel:web/quick-write-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START.
- State: "Keep a list of requests" is on, "Clean up dictation" is on, and the list is empty.
- Anchors: in "More", under "General", the row "Keep a list of requests" with "Requests and cleaned-up dictation, on this computer only.", "Manage" and a switch.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up QW-NOTE | TextEdit with one line and the cursor under it | 10 s |
| 2 | Set up QW-ASK `QA echo <result use="insert">First saved text.</result>` over TextEdit | The text is typed | 20 s |
| 3 | Double-click "Monday" | The word is marked | 2 s |
| 4 | Set up QW-ASK `QA echo <result use="replace">Friday</result>` over TextEdit | "Friday" in its place | 20 s |
| 5 | Set up QW-WORD `QA echo <result use="insert">Tidied by the model.</result>` | The line is in the list | 10 s |
| 6 | Click in the empty line under the text in TextEdit | The cursor blinks there | 2 s |
| 7 | Hold Right Command for 3 seconds while you say "test" | "Tidied by the model." is typed | 20 s |
| 8 | Set up QW-SETTINGS | The row "Keep a list of requests" | 10 s |
| 9 | Click "Manage" beside "Keep a list of requests" (read aloud "Manage the list of requests") | A dialog "Quick Write requests" with "This list is kept on this computer only, encrypted. It is not in your account’s data export.", "Export", "Delete all" and three entries, the newest first | 10 s |
| 10 | Look at the three entries | Each with its time and "Document", "Copy" and "Delete". The newest: "You said" with "What is five plus six?" and "Result". The next: "You asked", "Selected text" with "Monday", and "Result" with "Friday" | 5 s |
| 11 | Click "Copy" of the newest (read aloud "Copy the result: What is five plus six?" and its time) | "Copied." at the top | 5 s |
| 12 | Press Command V in TextEdit | "Tidied by the model." | 5 s |
| 13 | Click "Export" | The button reads "Exporting…", and the Mac's window to save a file offers `quick-write.json` in Downloads | 5 s |
| 14 | Click "Cancel" | "Export" again, and no file | 5 s |
| 15 | Click "Export" | The Mac's window again | 5 s |
| 16 | Click "Save" | "Exported. The file is not encrypted." | 10 s |
| 17 | Run `cat ~/Downloads/quick-write.json` | The three entries with their words, and nothing of another account | 3 s |
| 18 | Click "Delete" of the newest (read aloud "Delete: What is five plus six?" and its time) | "Delete this request?" with "It is deleted from this computer and cannot be recovered. Text already in your apps stays.", "Cancel" and "Delete" | 5 s |
| 19 | Click "Cancel" | Three entries | 3 s |
| 20 | Click "Delete" of the newest | The question | 3 s |
| 21 | Click "Delete" in the question | "Deleted." and two entries. The text in TextEdit is still there | 5 s |
| 22 | Press Escape | The dialog is gone | 2 s |
| 23 | Click the switch "Keep a list of requests" | It is off | 3 s |
| 24 | Set up QW-ASK `QA echo <result use="insert">Not saved.</result>` over TextEdit | The text is typed | 20 s |
| 25 | Set up QW-LIST | The two old entries and nothing of "Not saved.": turning it off adds nothing and deletes nothing | 10 s |
| 26 | Click "Delete all" | "Delete the whole list?" with "Every saved request is deleted from this computer and cannot be recovered. Text already in your apps stays.", "Cancel" and "Delete all" | 5 s |
| 27 | Click "Delete all" in the question | "The list was deleted." and "Nothing yet. Requests and cleaned-up dictation show here.", without "Export" and "Delete all" | 5 s |
| 28 | Press Escape | The dialog is gone | 2 s |
| 29 | Click the switch "Keep a list of requests" | It is on | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Run `pbcopy < ~/agi-qa-files/quick-write/long-insert.txt` | Terminal is ready | 2 s |
| 31 | Loading | Hold Right Option for 1 second over TextEdit | The panel with the field | 5 s |
| 32 | Loading | Press Command V | The request is in the field | 3 s |
| 33 | Loading | Press Return | The card "Draft" | 20 s |
| 34 | Loading | Click "Copy" on the card | "Copied." | 5 s |
| 35 | Loading | Set up QW-LIST | A turning ring at most for a moment, then one entry, never "Nothing yet." first | 10 s |
| 36 | Repeated press | Click "Delete" of the entry | The question | 3 s |
| 37 | Repeated press | Triple-click "Cancel" | The question is gone and the entry is there | 3 s |
| 38 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 39 | Session ends while idle | Look at the dialog | It still shows, or "Sign in to AGI" without any entry | 5 s |
| 40 | Session ends mid-action | Set up DESK-SIGN-IN with `lane-chrome` in place of `lane-desktop` | The program with the other account | 60 s |
| 41 | Session ends mid-action | Set up QW-LIST | "Nothing yet. Requests and cleaned-up dictation show here.": nobody sees the list of another account | 20 s |
| 42 | Session ends mid-action | Set up SESSION-END | "Sign in to AGI" | 20 s |
| 43 | Session ends mid-action | Set up DESK-SIGN-IN with `lane-desktop` | The program with the first account | 60 s |
| 44 | Session ends mid-action | Set up QW-LIST | The entry is there again | 20 s |
| 45 | Input limits | Click "Show all" under "Result" | The whole long text, and the button reads "Show less" | 3 s |
| 46 | Input limits | Click "Show less" | A few lines again | 3 s |
| 47 | Input limits | Look for "Show older requests" | BLOCKED: it shows under 50 entries when there are more, and the list keeps the newest 500 | 2 s |
| 48 | Empty | Set up QW-WORD `none`, with "Clean up dictation" off | "none" is in the list | 10 s |
| 49 | Empty | Hold Right Command for 3 seconds while you say "test" | "What is five plus six?" is typed and not saved: only what a model wrote or cleaned is kept | 20 s |
| 50 | Error | Run `chmod 500 ~/agi-qa-desktop/quick-write` | Terminal is ready. The list cannot be written now | 2 s |
| 51 | Error | Set up QW-LIST | One entry | 10 s |
| 52 | Error | Click "Delete all" | The question | 3 s |
| 53 | Error | Click "Delete all" in the question | A red line such as "That could not be deleted.", and the entry is still there | 5 s |
| 54 | Error | Run `chmod 700 ~/agi-qa-desktop/quick-write` | Terminal is ready | 2 s |
| 55 | Error | Look for three other sentences | BLOCKED: "The list could not be read." with "Try again", "That could not be copied." and "The list could not be exported." need a broken bridge, clipboard or disk | 2 s |
| 56 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 57 | Offline | Click "Delete" of the entry | The question | 3 s |
| 58 | Offline | Click "Delete" in the question | "Deleted.": no connection is needed | 5 s |
| 59 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 60 | Refresh | Set up QW-ASK `QA echo <result use="insert">Kept.</result>` over TextEdit | The text is typed | 20 s |
| 61 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 62 | Refresh | Set up DESK-START | The program is open | 60 s |
| 63 | Refresh | Set up QW-LIST | "Kept." is still in the list | 20 s |

### Pass

The list held only what a model wrote or cleaned for this account, on this Mac; one entry or all of them went after a question that said it is for good; and off meant nothing new was kept.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the words of the entry and the name of the account, never a list that is not from this test.

### Reset

1. Click "Delete all" and confirm, remove the saved word, turn "Clean up dictation" and "Keep a list of requests" on, run `mv ~/Downloads/quick-write.json ~/.Trash/`, close TextEdit without saving and Set up GATE-NORMAL.
