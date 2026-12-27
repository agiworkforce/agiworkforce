# AGI Desktop: Quick Write, the saved list and pasting the last text again

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

What Quick Write keeps on this Mac: the list of everything dictated and asked, and the last text, which can be put in again from the menu bar or with a shortcut. How the text gets into an app is in `desktop/quick-write.md`.

## Covers

- `dialog:web/quick-write-list`
- `native-dialog:desktop/service-export-history`
- `panel:web/quick-write-settings`
- `shortcut:desktop/global-paste-last`
- `tray:desktop/build-menu`
- `notification:desktop/main-start-quick-write`

## Set up for this file

Every step named QW- is in `desktop/quick-write.md`, "Set up for this file", with how the test model is told what to answer; read that part first. DESK-START and DESK-SIGN-IN are in `desktop/first-start-sign-in-and-updates.md`, DESK-SETTINGS in `desktop/desktop-settings.md`, and SYMBOL, the way to a line of the AGI symbol, in `desktop/menus-tray-and-shortcuts.md`. A person sits at the Mac.

- **QW-LIST.** QW-SETTINGS, then click "Manage" beside "Keep a list of requests".

## Flow DESK-WRITE-09: The saved list: copy, delete, export and turn it off

Covers: `dialog:web/quick-write-list`, `native-dialog:desktop/service-export-history`, `panel:web/quick-write-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START.
- State: "Keep a list of requests" is on, "Clean up dictation" is on, and the list is empty.
- Anchors: in "More", under "General", the row "Keep a list of requests" with "What you dictate and ask, encrypted, on this computer only.", "Manage" and a switch.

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
| 10 | Look at the three entries | Each with its time and "Document", "Copy" and "Delete". The newest: "You said" with "What is five plus six?" and "Result" with "Tidied by the model." The next: "You asked", "Selected text" with "Monday", and "Result" with "Friday" | 5 s |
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
| 48 | Empty | Click the switch "Clean up dictation" | It is off | 5 s |
| 49 | Empty | Hold Right Command for 3 seconds while you say "test" over TextEdit | "What is five plus six?" is typed as you said it | 20 s |
| 50 | Error | Run `chmod 500 ~/agi-qa-desktop/quick-write` | Terminal is ready. The list cannot be written now | 2 s |
| 51 | Error | Set up QW-LIST | Two entries. The newest is what you just said, word for word: every dictation is kept, cleaned up or not | 10 s |
| 52 | Error | Click "Delete all" | The question | 3 s |
| 53 | Error | Click "Delete all" in the question | A red line such as "That could not be deleted.", and both entries are still there | 5 s |
| 54 | Error | Run `chmod 700 ~/agi-qa-desktop/quick-write` | Terminal is ready | 2 s |
| 55 | Error | Look for three other sentences | BLOCKED: "The list could not be read." with "Try again", "That could not be copied." and "The list could not be exported." need a broken bridge, clipboard or disk | 2 s |
| 56 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 57 | Offline | Click "Delete" of the newest entry | The question | 3 s |
| 58 | Offline | Click "Delete" in the question | "Deleted.": no connection is needed | 5 s |
| 59 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 60 | Refresh | Set up QW-ASK `QA echo <result use="insert">Kept.</result>` over TextEdit | The text is typed | 20 s |
| 61 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 62 | Refresh | Set up DESK-START | The program is open | 60 s |
| 63 | Refresh | Set up QW-LIST | "Kept." is still in the list | 20 s |

### Pass

The list held what this account dictated and asked, on this Mac; one entry or all of them went after a question that said it is for good; and off meant nothing new was kept.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the words of the entry and the name of the account, never a list that is not from this test.

### Reset

1. Click "Delete all" and confirm, remove the saved word, turn "Clean up dictation" and "Keep a list of requests" on, run `mv ~/Downloads/quick-write.json ~/.Trash/`, close TextEdit without saving and Set up GATE-NORMAL.

## Flow DESK-WRITE-10: Paste the last text again

Covers: `shortcut:desktop/global-paste-last`, `tray:desktop/build-menu`, `notification:desktop/main-start-quick-write`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up QW-START, right after a new start of the program.
- State: "Keep a list of requests" is on and the list is empty, "Clean up dictation" is off, no saved word, and "Paste last Quick Write shortcut" is on "No shortcut".
- Anchors: "Paste Last Quick Write" under "Dictate New Chat" in the list of the AGI symbol, at the top right of the screen; it is there only while Quick Write is on.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up QW-NOTE | TextEdit with one line and the cursor under it | 10 s |
| 2 | Choose "Paste Last Quick Write" in the AGI symbol | A notification "Nothing to paste yet" with "Dictate something with Quick Write first." | 5 s |
| 3 | Hold Right Command for 3 seconds while you say "test" | "What is five plus six?" is typed | 20 s |
| 4 | Choose "Paste Last Quick Write" in the AGI symbol | The same sentence again at the cursor, with a space between the two | 5 s |
| 5 | Set up DESK-SETTINGS "General" | "Paste last Quick Write shortcut" on "No shortcut", with "Put the last text you dictated or asked for in again, wherever the cursor is." | 10 s |
| 6 | Choose ⌃⌘V in the list "Paste last Quick Write shortcut" | The list shows it. ⌥⇧P and ⌥⇧I are the other two | 3 s |
| 7 | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 8 | Press Control Command V | The sentence once more | 5 s |
| 9 | Look at the AGI symbol's list | "Paste Last Quick Write" shows ⌃⌘V | 3 s |
| 10 | Click a Finder window | Finder is in front | 2 s |
| 11 | Press Control Command V | Nothing is typed. A notification "Copied" with "Your last Quick Write text is ready to paste." | 5 s |
| 12 | Open Terminal with a new window | An empty prompt | 5 s |
| 13 | Press Control Command V | The same notification, and nothing stands at the prompt | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 15 | Loading | Click in the document of TextEdit | The cursor blinks there | 2 s |
| 16 | Loading | Press Control Command V | The sentence at once: it is on this Mac | 5 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Press Control Command V three times, a second apart, over TextEdit | The sentence three times, once for each press, and nothing is lost between them | 8 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED | The window of AGI Desktop still shows its page, or "Sign in to AGI" | 75 s |
| 20 | Session ends while idle | Press Control Command V over TextEdit | The sentence, or "Nothing to paste yet" once the session is gone from this Mac. Write which | 5 s |
| 21 | Session ends mid-action | Set up DESK-SIGN-IN with `lane-chrome` in place of `lane-desktop` | The program with the other account | 60 s |
| 22 | Session ends mid-action | Press Control Command V over TextEdit | "Nothing to paste yet": nobody gets the last text of another account | 5 s |
| 23 | Session ends mid-action | Set up SESSION-END | "Sign in to AGI" | 20 s |
| 24 | Session ends mid-action | Set up DESK-SIGN-IN with `lane-desktop` | The program with the first account | 60 s |
| 25 | Session ends mid-action | Press Control Command V over TextEdit | The sentence again, from the list of this account | 5 s |
| 26 | Input limits | Run `pbcopy < ~/agi-qa-files/quick-write/lines.txt` | Terminal is ready. A request for two lines is on the clipboard | 2 s |
| 27 | Input limits | Hold Right Option for 1 second over TextEdit | The panel with the field | 5 s |
| 28 | Input limits | Press Command V | The request is in the field | 3 s |
| 29 | Input limits | Press Return | Two lines are in TextEdit | 20 s |
| 30 | Input limits | Open Visual Studio Code with a new empty file | The cursor is in the file. BLOCKED without that program | 15 s |
| 31 | Input limits | Press Control Command V | The notification "Copied", and nothing is in the file: an editor would change several lines | 5 s |
| 32 | Empty | Set up QW-LIST | The entries | 10 s |
| 33 | Empty | Click "Delete all" | The question | 3 s |
| 34 | Empty | Click "Delete all" in the question | "The list was deleted." | 5 s |
| 35 | Empty | Press Control Command V over TextEdit | "Nothing to paste yet": what was deleted for good does not come back | 5 s |
| 36 | Error | Set up QW-PAGE | The page with "Note" and "Secret" | 15 s |
| 37 | Error | Hold Right Command for 3 seconds while you say "test", with the cursor in "Note" | The sentence is in "Note" | 20 s |
| 38 | Error | Click in the field "Secret" | The cursor is there | 2 s |
| 39 | Error | Press Control Command V | The notification "Copied", and "Secret" is empty. macOS may keep the keys to itself in a password field: then nothing happens | 5 s |
| 40 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 41 | Offline | Press Control Command V over TextEdit | The sentence: no connection is needed | 5 s |
| 42 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 44 | Refresh | Set up DESK-START | The program is open | 60 s |
| 45 | Refresh | Press Control Command V over TextEdit | The sentence: the last text is in the list, also after a new start | 5 s |
| 46 | Refresh | Click the switch "Write anywhere" | It is off | 5 s |
| 47 | Refresh | Look at the AGI symbol's list | "Paste Last Quick Write" is not in it, and its keys do nothing | 3 s |

### Pass

The last text came back wherever text can go, was copied where it cannot, and never came from another account or from what was deleted.

### Fail

Take a screenshot of the whole screen, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the app in front and the last text you dictated.

### Reset

1. Put "Paste last Quick Write shortcut" on "No shortcut", turn "Write anywhere" and "Clean up dictation" on, delete the list, stop the page server in Terminal 9 with Control C, close TextEdit and the file in Visual Studio Code without saving, and Set up GATE-NORMAL.
