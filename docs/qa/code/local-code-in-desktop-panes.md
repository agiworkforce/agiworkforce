# AGI Code in Desktop: files, terminal, browser, review and simulator

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The panes beside a local coding session. Adding folders and running sessions is in `code/local-code-in-desktop-sessions.md`.

## Covers

- `panel:web/local-files-panel`
- `panel:web/local-file-editor`
- `panel:web/local-terminal`
- `panel:web/local-pty-terminal`
- `panel:web/local-running-commands`
- `shortcut:web/code-terminal-toggle`
- `panel:web/local-browser-panel`
- `native-dialog:desktop/browser-pane-follow`
- `panel:web/local-changes-panel`
- `panel:web/local-review-pane`
- `menu:web/local-simulator-pane`
- `menu:web/local-capture-annotator`
- `panel:web/local-pull-request`

## Set up for this file

- **OPEN-SESSION.** Do flow CODE-LOCAL-01 steps 1 to 10 of `code/local-code-in-desktop-sessions.md`, so that a session in `agi-qa-code` is open in AGI Desktop with commands allowed, signed in as `lane-desktop`.
- DESK-START and the folder `agi-qa-desktop` are in `desktop/first-start-sign-in-and-updates.md`.

## Flow CODE-PANE-01: Look at files, edit one and keep or lose the edit

Covers: `panel:web/local-files-panel`, `panel:web/local-file-editor`

First run: to confirm

### Preconditions and visual anchors

- Start: the session of Set up OPEN-SESSION, window 1280 by 800, gate on Normal.
- State: The folder holds `a.txt` with "hello" and `package.json`.
- Anchors: "Files (⌘P)" in the header; the panel at the right after clicking it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Files (⌘P)" | A panel "Files" with "Search files by name", the list of files and "Close files" | 10 s |
| 2 | Type `a.t` in "Search files by name" | Only "a.txt" | 3 s |
| 3 | Clear the search box | Both files are listed | 3 s |
| 4 | Type `zzz` in "Search files by name" | "No file names match." | 3 s |
| 5 | Clear the search box | Both files are listed | 3 s |
| 6 | Click "a.txt" | "Opening the file", then "hello" in a tab with "Close a.txt" | 10 s |
| 7 | Click the pencil or "Edit" | The text can be typed in, with "Save" | 3 s |
| 8 | Click at the end of "hello" | A field with the cursor is ready for typing | 5 s |
| 9 | Type ` world` | The line reads "hello world" | 3 s |
| 10 | Click "Save" | The mark for unsaved changes goes | 10 s |
| 11 | Run `cat ~/agi-qa-code/a.txt` | Terminal prints "hello world" | 5 s |
| 12 | Type `x` at the end of the line | The text is unsaved | 3 s |
| 13 | Run `printf 'other\n' > ~/agi-qa-code/a.txt` | Terminal is ready for the next command | 5 s |
| 14 | Click "Save" | "This file changed on disk since you opened it." with "Reload", "Overwrite" and "Discard" | 10 s |
| 15 | Click "Overwrite" | "Overwrite the file on disk?" and a warning that the disk changes cannot be recovered | 3 s |
| 16 | Press Escape | The dialog closes; the file on disk is "other" | 3 s |
| 17 | Click "Reload" | "Discard your edits?" or the text reads "other". Write which | 5 s |
| 18 | Click "Close the file" | The tab closes | 3 s |
| 19 | Click the delete button of "a.txt" ("Delete file") | "Delete file?" with "a.txt moves to the Trash." | 3 s |
| 20 | Press Escape | The file stays | 3 s |
| 21 | Click "Close files" | The panel closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Look at the panel right after clicking "Files (⌘P)" | "Listing files" until the list shows, never "This folder is empty." first | 10 s |
| 23 | Repeated press | Rapid-click "a.txt" | One tab opens, not two | 5 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 25 | Session ends while idle | Click "a.txt" | The file opens because it is on this Mac, or a sign-in page. Write which | 10 s |
| 26 | Session ends while idle | Set up SIGN-IN lane-desktop | The session again | 30 s |
| 27 | Session ends mid-action | Type `HALF` in the open file | The text is unsaved | 3 s |
| 28 | Session ends mid-action | Set up SESSION-END | The sign-in page or a question that edits will be lost. Write which | 30 s |
| 29 | Session ends mid-action | Set up SIGN-IN lane-desktop | Write whether "HALF" is still there; the file on disk was not changed without "Save" | 30 s |
| 30 | Input limits | Look at a file larger than the editor takes | "This file is too large to edit here. Open it in your editor instead." | 10 s |
| 31 | Empty | Click "Files (⌘P)" in an empty folder | "This folder is empty." | 10 s |
| 32 | Error | Run `chmod 000 ~/agi-qa-code/a.txt` | Terminal is ready for the next command | 5 s |
| 33 | Error | Click "a.txt" | "That file could not be opened." | 10 s |
| 34 | Error | Run `chmod 644 ~/agi-qa-code/a.txt` | Terminal is ready for the next command | 5 s |
| 35 | Offline | Set up BROWSER-OFFLINE | The app shows no connection | 5 s |
| 36 | Offline | Click "a.txt" | The file opens, because it is on this Mac | 10 s |
| 37 | Offline | Set up BROWSER-ONLINE | Nothing changes on screen | 5 s |
| 38 | Refresh | Reload | The saved text is in the file; unsaved text is gone or kept. Write which | 30 s |

### Pass

Saving wrote the file, a change on disk was said before overwriting, and nothing was deleted without asking.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the file's content from Terminal.

### Reset

1. Run `cd ~/agi-qa-code && git checkout -- . && git clean -fdq`.
2. Close the files panel.

## Flow CODE-PANE-02: Run commands in the terminal and stop them

Covers: `panel:web/local-terminal`, `panel:web/local-pty-terminal`, `panel:web/local-running-commands`, `shortcut:web/code-terminal-toggle`

First run: to confirm

### Preconditions and visual anchors

- Start: the session of Set up OPEN-SESSION, window 1280 by 800, gate on Normal.
- State: Nothing is running.
- Anchors: "Terminal panel" in the header; the panel at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Control ` | The terminal panel opens at the bottom (the shortcut "Show or hide the terminal") | 5 s |
| 2 | Press Control` | It closes | 3 s |
| 3 | Click "Terminal panel" | The panel with a tab for the terminal, "New terminal" and "Close the terminal panel" | 5 s |
| 4 | Look | A shell ("Starting the shell…") or "Command mode" with a box "Command" | 10 s |
| 5 | Type `echo hi` | The words are in the terminal | 3 s |
| 6 | Press Return | "hi" is printed | 10 s |
| 7 | Click "New terminal" | A second tab | 5 s |
| 8 | Click "Close" on the second tab (read aloud "Close" and its name) | Only one tab; a running one asks "Close this terminal?" | 3 s |
| 9 | Type `sleep 60` | The words are in the terminal | 3 s |
| 10 | Press Return | The command is running with "Stop" | 5 s |
| 11 | Click "Stop" | The command ends | 10 s |
| 12 | Look for "Keep running" | Shown in command mode with "Start it to keep running, such as a dev server, and stop it from the list above." | 3 s |
| 13 | Type `python3 -m http.server 8777` | The words are in the box | 3 s |
| 14 | Click "Keep running" | "Running in the background. Stop it from Running in this folder." and a list "Running in this folder" | 15 s |
| 15 | Look at the list | The command with "Started just now", "Stop all", a button "Stop" with its name, and "Preview" (read aloud "Open a preview of" the address) | 10 s |
| 16 | Click "Preview" | The browser pane opens the address | 10 s |
| 17 | Click "Stop all" | "Nothing is running in this folder." | 15 s |
| 18 | Type `exit` | The words are in the terminal | 3 s |
| 19 | Press Return | "The shell ended." with "Start a new shell" | 10 s |
| 20 | Click "Start a new shell" | A new prompt | 10 s |
| 21 | Scroll up in the terminal | A button "Back to latest output" appears | 3 s |
| 22 | Click "Back to latest output" | The newest lines | 3 s |
| 23 | Click "Close the terminal panel" | The panel closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Look right after "Terminal panel" is clicked | "Starting the shell…" before the prompt | 10 s |
| 25 | Repeated press | Rapid-click "New terminal" | One new tab per press shown; write the number of tabs | 10 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 27 | Session ends while idle | Type `echo idle` in the terminal | The terminal still works, or a sign-in page. Write which | 10 s |
| 28 | Session ends while idle | Set up SIGN-IN lane-desktop | The session again | 30 s |
| 29 | Session ends mid-action | Type `sleep 30` in the terminal | The words are there | 3 s |
| 30 | Session ends mid-action | Press Return | The command is running | 5 s |
| 31 | Session ends mid-action | Set up SESSION-END | The sign-in page; write whether the command was stopped | 30 s |
| 32 | Session ends mid-action | Set up SIGN-IN lane-desktop | The session; no lost command shows as still running without a way to stop it | 30 s |
| 33 | Input limits | Press Return in the empty command box | Nothing runs | 3 s |
| 34 | Input limits | Type `echo <b>😀` | The words stand as typed | 3 s |
| 35 | Empty | Look at "Running in this folder" with nothing started | "Nothing is running in this folder." or no list | 10 s |
| 36 | Error | Type `nosuchcommand` | The words are in the terminal | 3 s |
| 37 | Error | Press Return | An error line says the command was not found | 10 s |
| 38 | Offline | Set up BROWSER-OFFLINE | The app shows no connection | 5 s |
| 39 | Offline | Type `echo off` | The words are in the terminal | 3 s |
| 40 | Offline | Set up BROWSER-ONLINE | Nothing changes on screen | 5 s |
| 41 | Refresh | Reload | The panel may be closed; reopening it shows a shell. Write whether old output is there | 30 s |

### Pass

Commands ran in the folder, every running one could be stopped, and closing asked when something was running.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the last lines of output.

### Reset

1. Click "Stop all", close every terminal and run `rm -rf ~/agi-qa-code/.cache` only if you made it.

## Flow CODE-PANE-03: Open a page in the browser pane

Covers: `panel:web/local-browser-panel`, `native-dialog:desktop/browser-pane-follow`

First run: to confirm

### Preconditions and visual anchors

- Start: the session of Set up OPEN-SESSION, window 1280 by 800, gate on Normal.
- State: A server runs on this Mac at `http://localhost:8777` (run `python3 -m http.server 8777` in `~/agi-qa-code` in Terminal). In Settings, "Desktop app", "Browser" the site `example.com` is in no list.
- Anchors: "Browser" in the header; the address box "Web address" with the grey words "Type a URL".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Browser" | A panel with "Back" and "Forward" greyed out, "Reload", "Web address", "Close browser", "Browse the web" and "Type a URL to open a site. Pages on this computer open right away." | 5 s |
| 2 | Click "Web address" | The cursor blinks | 2 s |
| 3 | Type `localhost:8777` | The words are in the box | 3 s |
| 4 | Press Return | The folder's file list shows in the panel | 15 s |
| 5 | Click the link "a.txt" | The page shows "hello" | 10 s |
| 6 | Click "Back" | The list | 5 s |
| 7 | Click "Forward" | The page shows "hello" again | 5 s |
| 8 | Click "Reload" | The same page again | 5 s |
| 9 | Click "Web address" | The text is selected | 2 s |
| 10 | Type `not an address` | The words are in the box | 3 s |
| 11 | Press Return | "Enter a web address such as example.com." | 5 s |
| 12 | Click "Close browser" | The panel closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Open a slow page on this Mac | A sign of loading until the page shows | 30 s |
| 14 | Repeated press | Rapid-click "Reload" | The page loads once and stays | 10 s |
| 15 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 16 | Session ends while idle | Click "Browser" | The pane or the sign-in page | 10 s |
| 17 | Session ends while idle | Set up SIGN-IN lane-desktop | The session again | 30 s |
| 18 | Session ends mid-action | Type `localhost:8777` in "Web address" | The words are in the box | 3 s |
| 19 | Session ends mid-action | Set up SESSION-END | The sign-in page; no page is loaded behind it | 30 s |
| 20 | Session ends mid-action | Set up SIGN-IN lane-desktop | The session; write whether the pane is open | 30 s |
| 21 | Input limits | Press Return in the empty address box | Nothing loads | 3 s |
| 22 | Input limits | Type `file:///etc/hosts` in "Web address" | The words are in the box | 3 s |
| 23 | Input limits | Press Return | The page is not opened: words that it isn't allowed in the browser pane or are not a web address | 10 s |
| 24 | Empty | Click "Browser" with nothing typed | "Browse the web" | 5 s |
| 25 | Error | Type `localhost:1` in "Web address" | The words are in the box | 3 s |
| 26 | Error | Press Return | "The page could not be opened." with "Try again" | 15 s |
| 27 | Error | Run `printf '<a href="https://example.com/">Example link</a>' > ~/agi-qa-code/link.html` | Terminal is ready | 2 s |
| 28 | Error | Type `localhost:8777/link.html` in "Web address" | The words are in the box | 3 s |
| 29 | Error | Press Return | A page with the link "Example link" | 10 s |
| 30 | Error | Run `chmod 500 ~/agi-qa-desktop` | Terminal is ready. The program cannot save its lists of sites now | 2 s |
| 31 | Error | Click the link "Example link" | A question of the program "Open example.com in the browser pane?" with "Cancel" and "Allow example.com" | 5 s |
| 32 | Error | Click "Allow example.com" | A message of the program "The site lists could not be saved on this computer, so nothing was changed. Try again." with "OK" | 5 s |
| 33 | Error | Click "OK" | The message is gone, the site is not shown, and the panel says "example.com isn't allowed in the browser pane." | 5 s |
| 34 | Error | Run `chmod 700 ~/agi-qa-desktop` | Terminal is ready | 2 s |
| 35 | Input limits | Quit AGI Desktop | The program is gone | 10 s |
| 36 | Input limits | Run `python3 -c "import json;print(json.dumps({'allowed':['site%d.example'%n for n in range(200)],'blocked':[]}))" > ~/agi-qa-desktop/desktop-browser-sites.json` | Terminal is ready. The list of allowed sites is full now | 2 s |
| 37 | Input limits | Set up DESK-START | The program is open | 40 s |
| 38 | Input limits | Click "Code" in the sidebar | The Code page | 15 s |
| 39 | Input limits | Click the session of "agi-qa-code" | The session | 15 s |
| 40 | Input limits | Click "Browser" | The panel with "Web address" | 5 s |
| 41 | Input limits | Type `localhost:8777/link.html` in "Web address" | The words are in the box | 3 s |
| 42 | Input limits | Press Return | A page with the link "Example link" | 10 s |
| 43 | Input limits | Click the link "Example link" | A question of the program "Open example.com in the browser pane?" with "Cancel" and "Allow example.com" | 5 s |
| 44 | Input limits | Click "Allow example.com" | A message of the program "Up to 200 sites can be allowed. Remove one in Settings to allow another." with "OK" | 5 s |
| 45 | Input limits | Click "OK" | The message is gone and the site is not shown | 5 s |
| 46 | Input limits | Type `example.com` in "Web address" | The words are in the box | 3 s |
| 47 | Input limits | Press Return | The question for example.com | 5 s |
| 48 | Input limits | Click "Allow example.com" | The same words about 200 sites in the panel, in red, and the site is not shown | 5 s |
| 49 | Offline | Set up BROWSER-OFFLINE | The app shows no connection | 5 s |
| 50 | Offline | Click "Reload" | The local page still loads | 10 s |
| 51 | Offline | Set up BROWSER-ONLINE | Nothing changes on screen | 5 s |
| 52 | Refresh | Reload | The pane is closed or opens empty | 20 s |

### Pass

Local pages opened, back and forward worked, a bad address was refused with words, and an "Allow" that could not be kept said why and opened nothing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the address typed.

### Reset

1. Press Control C in the Terminal server and close the pane.
2. Quit AGI Desktop, then Run `mv ~/agi-qa-desktop/desktop-browser-sites.json ~/agi-qa-code/link.html ~/.Trash/`.

## Flow CODE-PANE-04: Review changes, comment, stage, revert and rewind

Covers: `panel:web/local-changes-panel`, `panel:web/local-review-pane`

First run: to confirm

### Preconditions and visual anchors

- Start: the session of Set up OPEN-SESSION, window 1280 by 800, gate on Normal.
- State: Type `QA tool write_file {"path":"b.txt","content":"one"}` in the session and press Return, then allow the edit, so that one turn changed a file.
- Anchors: "Changes" and "Review changes" in the header; the panel at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Changes" | A panel with "b.txt", "Filter changed files", "Refresh the changes", "Close the changes panel" and "Review code" | 10 s |
| 2 | Type `zzz` in "Filter changed files" | No file is listed | 3 s |
| 3 | Clear the filter | "b.txt" is listed again | 3 s |
| 4 | Click "Refresh the changes" | The same list | 10 s |
| 5 | Click the pencil on "b.txt" (read aloud "Edit b.txt") | The file opens for editing | 10 s |
| 6 | Click "Close the file" | The list again | 5 s |
| 7 | Click "Review code" | A message asking for a review is put in the box or sent. Write which | 10 s |
| 8 | Click "Close the changes panel" | The panel closes | 3 s |
| 9 | Press Control Shift G, or Command Shift G | A panel "Changes" with "Refresh changes", "Close review" and the turn "Turn 1" with "1 file" | 10 s |
| 10 | Click the line number of the first line of "b.txt" | A box "What should change here?" with "Add comment" and "Cancel" | 5 s |
| 11 | Type `use two` | "Add comment" can be pressed | 3 s |
| 12 | Click "Add comment" | "1 comment" with "Send to the agent" and "Discard comments" | 3 s |
| 13 | Click "Remove comment" | The comment is gone | 3 s |
| 14 | Click the line number again | The box opens | 3 s |
| 15 | Type `use three` | The words are in the box | 3 s |
| 16 | Click "Add comment" | "1 comment" | 3 s |
| 17 | Click "Discard comments" | "Discard these comments?" saying it cannot be brought back | 3 s |
| 18 | Press Escape | The comment stays | 3 s |
| 19 | Click "Send to the agent" | A message starting "Address these review comments on your changes:" goes into the chat | 20 s |
| 20 | Click "Stage file" | The file is staged; "Run git commit in your terminal to commit." is shown | 10 s |
| 21 | Click "Stage" on a change if one is left | "Staged 1 change." | 10 s |
| 22 | Click "Revert file" | "Revert these changes?" with "Revert" | 3 s |
| 23 | Press Escape | The change stays | 3 s |
| 24 | Click "Revert" on a change | The dialog asks, then "Reverted 1 change." after "Revert" | 10 s |
| 25 | Click "Rewind to before this turn" | "Restore code and conversation", "Restore conversation", "Restore code", "Summarize from here" ("Condenses this turn and later ones to free context. Messages stay visible.") and "Never mind" | 5 s |
| 26 | Click "Never mind" | Nothing changes | 3 s |
| 27 | Click "Close review" | The panel closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Click "Changes" right after the turn | A spinner before the list; "Reading checkpoints" in the review | 20 s |
| 29 | Repeated press | Rapid-click "Refresh changes" | The list stays one copy | 10 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 31 | Session ends while idle | Click "Changes" | The panel or a sign-in page. Write which | 10 s |
| 32 | Session ends while idle | Set up SIGN-IN lane-desktop | The session | 30 s |
| 33 | Session ends mid-action | Type `QA half` in a comment box | The words are in the box | 3 s |
| 34 | Session ends mid-action | Set up SESSION-END | The sign-in page | 30 s |
| 35 | Session ends mid-action | Set up SIGN-IN lane-desktop | Write whether the comment is kept; nothing was sent | 30 s |
| 36 | Input limits | Click a line number in "Review changes" | A box "What should change here?" is open under the line | 5 s |
| 37 | Input limits | Type only spaces | "Add comment" is greyed out | 3 s |
| 38 | Empty | Click "Review changes" in a session with no change | "No turn in this session has changed a file yet." | 10 s |
| 39 | Error | Run `rm -rf ~/agi-qa-code/.git` | Terminal is ready for the next command | 5 s |
| 40 | Error | Click "Changes" | "This folder is not a git repository, so there are no changes to show." | 10 s |
| 41 | Error | Run `cd ~/agi-qa-code && git init -q && git add -A && git commit -qm again` | Terminal is ready for the next command | 10 s |
| 42 | Offline | Set up BROWSER-OFFLINE | The app shows no connection | 5 s |
| 43 | Offline | Click "Refresh the changes" | The list loads, because it is on this Mac | 10 s |
| 44 | Offline | Set up BROWSER-ONLINE | Nothing changes on screen | 5 s |
| 45 | Refresh | Reload | The turn and staged state are still there; unsent comments may be gone. Write which | 30 s |

### Pass

Comments were sent once, stage and revert asked where they should, and rewind could be left with "Never mind".

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the file's content from Terminal.

### Reset

1. Run `cd ~/agi-qa-code && git checkout -- . && git clean -fdq` and delete the session.

## Flow CODE-PANE-05: Drive the iOS Simulator and mark up a capture

Covers: `menu:web/local-simulator-pane`, `menu:web/local-capture-annotator`

First run: to confirm

### Preconditions and visual anchors

- Start: the session of Set up OPEN-SESSION, window 1280 by 800, gate on Normal.
- State: Xcode with a simulator is installed; if not, write BLOCKED for the whole flow. No simulator is running.
- Anchors: "iOS Simulator" in the header; the pane with "Start simulator".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "iOS Simulator" | "Looking for the iOS Simulator", then "Choose a device" with "Start simulator" and "A running simulator uses several gigabytes of memory." | 30 s |
| 2 | Click "Start simulator" | "Starting the simulator. This can take a minute or more.", then the phone's screen | 180 s |
| 3 | Click "Home" (tip "Go to the home screen. This closes the Settings app if it is open.") | The home screen | 10 s |
| 4 | Click "Screenshot" | "Screenshot saved." and a thumbnail "Latest capture" | 20 s |
| 5 | Click "Annotate" | "Mark up the capture" with "Pen", "Choose a shape", "Text", "Colour", "Undo the last mark", "Add to chat" and "Close without adding" | 10 s |
| 6 | Drag a line across the picture | A mark shows | 3 s |
| 7 | Click "Undo the last mark" | The mark is gone | 3 s |
| 8 | Click "Choose a shape" | "Rectangle", "Ellipse", "Arrow" | 3 s |
| 9 | Press Escape | The list closes | 3 s |
| 10 | Click "Text" | A place to type ("Type a note") appears on the picture after a click | 3 s |
| 11 | Click "Close without adding" | The thumbnail again; nothing in the chat | 3 s |
| 12 | Click the three dots of the capture (read aloud "Actions for" the name) | "Add to chat", "Annotate", "Copy path", "Show in Finder", "Delete" | 3 s |
| 13 | Choose "Add to chat" | "The screenshot was added to the chat." | 10 s |
| 14 | Click "Record" | A time counts ("Recording time") and "Stop" (read aloud "Stop recording") | 10 s |
| 15 | Click "Stop" | "Recording saved." | 20 s |
| 16 | Click "Saved captures (2)" | Both captures | 3 s |
| 17 | Click "Device" | "Shut down" and the devices | 3 s |
| 18 | Press Escape | The menu closes | 3 s |
| 19 | Click "View" | "Zoom in", "Zoom out", "Zoom to fit"; a greyed one says "Already at the largest size", "Already at the smallest size" or "Already fitted to the pane" | 3 s |
| 20 | Click "Edit" | "Copy the simulator's clipboard to this Mac" and "Send this Mac's clipboard to the simulator" | 3 s |
| 21 | Press Escape | The menu closes | 3 s |
| 22 | Click "Show only the phone" | Only the phone, with "Show controls" | 3 s |
| 23 | Click "Show controls" | The controls again | 3 s |
| 24 | Click "Float over the chat" | The pane floats, with "Dock" | 3 s |
| 25 | Click "Dock" | It is back at the side | 3 s |
| 26 | Click "Expand to the full width" | The pane is wide | 3 s |
| 27 | Click "Device" | The menu | 3 s |
| 28 | Choose "Shut down" | "Shut down this simulator?" saying unsaved work is lost | 3 s |
| 29 | Press Escape | The simulator keeps running | 3 s |
| 30 | Click "Close the simulator" | The pane closes; "Close" may show on a float. Write which | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Look right after "Start simulator" is clicked | The waiting words until the screen comes; "Waiting for the first picture of the screen" | 180 s |
| 32 | Repeated press | Rapid-click "Screenshot" | Count the captures; write how many came from the five presses | 30 s |
| 33 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 34 | Session ends while idle | Click "Screenshot" | A capture, or a sign-in page. Write which | 20 s |
| 35 | Session ends while idle | Set up SIGN-IN lane-desktop | The session | 30 s |
| 36 | Session ends mid-action | Click "Record" | The time counts | 5 s |
| 37 | Session ends mid-action | Set up SESSION-END | The sign-in page; the recording is not left running | 30 s |
| 38 | Session ends mid-action | Set up SIGN-IN lane-desktop | Write whether a recording was saved | 30 s |
| 39 | Input limits | Click "Send this Mac's clipboard to the simulator" in "Edit" with an empty clipboard | "This Mac's clipboard has no text to send." | 10 s |
| 40 | Empty | Look at "Saved captures" before any capture | No list is shown | 5 s |
| 41 | Error | Look on a Mac without a simulator installed | "No simulators are installed. You can add one in Xcode's settings, under Components." | 20 s |
| 42 | Error | Look for "The iOS Simulator could not be reached." with "Try again" | Shown when Desktop cannot talk to it; write whether seen | 10 s |
| 43 | Offline | Set up BROWSER-OFFLINE | The app shows no connection | 5 s |
| 44 | Offline | Click "Screenshot" | A capture, because the simulator is on this Mac | 20 s |
| 45 | Offline | Set up BROWSER-ONLINE | Nothing changes on screen | 5 s |
| 46 | Refresh | Reload | The pane is closed; opening it shows the running phone or "Start simulator" | 60 s |

### Pass

The phone started, every menu offered what it named, and nothing was deleted or shut down without asking.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the device name.

### Reset

1. Choose "Shut down" in "Device", confirm, and delete the captures from their three dots.

## Flow CODE-PANE-06: Needs more than this Mac

Covers: `panel:web/local-pull-request`, `panel:web/local-changes-panel`, `panel:web/local-review-pane`

First run: to confirm

### Preconditions and visual anchors

- Start: the session of Set up OPEN-SESSION, window 1280 by 800.
- State: Needs a GitHub repository with a remote, a worktree session and a setup script. The test folder has none.
- Anchors: the Changes panel and the review panel.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look under the changes for "Open a pull request on GitHub", "Push and open a pull request", "Create branch and open pull request", "Opening the pull request" and "Reconnect GitHub" | BLOCKED: no GitHub remote and no permission to push. Words such as "Switch to a branch other than the default branch to open a pull request." may show | 10 s |
| 2 | Look on a worktree session's review for "Apply to local", "Keep this worktree", "Allow cleanup", "Remove worktree", "Run setup", "Running setup" and "Setup output" | BLOCKED until a worktree session is made; "Remove" asks first and keeps everything in git | 10 s |
| 3 | Look on a running turn for "Still running" | BLOCKED unless a turn is running when the review is open | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 4 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 5 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 6 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 7 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 8 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 9 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 10 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 11 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 12 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was either run where the missing service exists, or written as BLOCKED with what is missing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the panel.

### Reset

1. Nothing was made. Close the panel.
