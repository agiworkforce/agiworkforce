# Artifact panel

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The things a reply makes (a web page, a document, a deck) in the chat and as tabs of the side panel at the right: open, read, copy, download, change the source, versions, publish and save. Editing documents, slides, study sets and design briefs is in `chat/artifact-editing.md`; the public page of a published artifact is in `chat/shared-artifacts-and-gallery.md`.

## Covers

- `panel:web/inline-interactive-artifact`
- `panel:web/artifact-creating-row`
- `panel:web/artifacts-panel`
- `panel:web/side-panel`
- `panel:web/side-panel-button`
- `panel:web/side-panel-start`
- `panel:web/files-panel`
- `panel:web/panel-search`
- `panel:web/panel-row`
- `panel:web/header-icon-button`
- `menu:web/overview`
- `menu:web/artifact-preview`
- `menu:web/artifact-more`
- `panel:web/inline-artifact-cards`
- `panel:web/artifact-card`
- `shortcut:web/toggle-artifacts`
- `panel:web/artifact-version-history`
- `panel:web/artifact-title-field`

## Set up for this file

- **PREVIEW-FRAME.** Once, before this file. Made pages run their buttons only in a second, separate address. A person adds the line `NEXT_PUBLIC_SANDBOX_ORIGIN=http://127.0.0.1:3002` to `apps/web/.env.local`, restarts the web server, and in one more Terminal, in the repository folder, runs `node infrastructure/sandbox/dev.mjs --port 3002`. Without it a made page that has a script shows "This artifact’s scripts cannot run here, so what you see below is its layout only - controls will not calculate or update. Open its source to read what it does." and its buttons do nothing. The buttons work only when the app itself is open on port 3000 or 5173 of `localhost` or `127.0.0.1` (through the gate it is); on any other address they stay dead.

## Flow ARTIFACT-PANEL-01: See a made page, open it in the panel, copy it and download it

Covers: `panel:web/inline-interactive-artifact`, `panel:web/artifact-creating-row`, `panel:web/artifacts-panel`, `panel:web/side-panel`, `panel:web/side-panel-button`, `panel:web/side-panel-start`, `panel:web/files-panel`, `panel:web/panel-search`, `panel:web/panel-row`, `panel:web/header-icon-button`, `menu:web/overview`, `menu:web/artifact-preview`, `menu:web/artifact-more`, `panel:web/inline-artifact-cards`, `panel:web/artifact-card`, `shortcut:web/toggle-artifacts`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: PREVIEW-FRAME done. A new chat. TextEdit is installed. Downloads holds no file whose name starts with "Test page".
- Anchors: the message box in the middle; "New chat" at the top of the sidebar; after the reply a frame with the name "Test page" and a button at its top right with the tip "Open in panel".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up MAKE-PAGE | The line "Here is a page.", a closed line "Created a file", and under it a frame with the name "Test page" at its top and the button "Press me" inside. While it writes, a row "Creating" with a file name, a line count and seconds (read aloud "Show the code being written") may flash by | 15 s |
| 2 | Click "Press me", inside the frame | The button now reads "Pressed". If a yellow line says the scripts cannot run, the preview frame of "Set up for this file" is not running: write BLOCKED for the steps that press it. A button that does nothing, with no such line, is FAIL | 3 s |
| 3 | Click "Created a file", above the frame | The line opens and reads "Created test-page.html" and "8 lines" | 3 s |
| 4 | Click the "Open in panel" button at the top right of the frame | The side panel opens at the right with a tab "Test page"; under it one row with an eye button ("Preview"), a brackets button ("Source"), the name, its kind, "v1", "Download" and a three-dot button ("More artifact actions", tip "More"). The chat keeps its own header beside it | 5 s |
| 5 | Click "Source" | The text of the page starting with "<!doctype html>" is shown, not the page | 2 s |
| 6 | Click "Preview" | The page with "Press me" is shown again | 3 s |
| 7 | Click the three-dot button | A list with "Full screen", "Download source (.html)", "Download as Markdown", "Request edits", "Comments", "Version history", "Refresh preview", "Open in new tab", "Copy contents", "Publish", "Save to Library", "Rename", "Duplicate", then "New from template" and "Privacy settings" under "All artifacts" | 2 s |
| 8 | Click "Copy contents" | The list closes. No toast shows | 3 s |
| 9 | Switch to TextEdit with a new empty document | The empty document is in front | 10 s |
| 10 | Press Command V | The text begins "<!doctype html>" and holds "Press me" | 3 s |
| 11 | Switch to Chrome | The chat and the panel are in front | 5 s |
| 12 | Click the three-dot button | The list holds "Download source (.html)" and "Download as Markdown" | 2 s |
| 13 | Choose "Download source (.html)" | The file "Test page.html" is in Downloads | 10 s |
| 14 | Click the three-dot button | The list opens again | 2 s |
| 15 | Click "Refresh preview" | The page loads again and the button reads "Press me" | 5 s |
| 16 | Click the three-dot button | The list opens | 2 s |
| 17 | Click "Open in new tab" | A new tab shows the heading "Test page" and the button "Press me" | 5 s |
| 18 | Close the new tab | The chat and the panel are in front | 2 s |
| 19 | Click the diagonal-arrows button in the row of tabs (tip "Full view") | The panel takes the place of the chat; the list stays, the message box stands at the bottom and the button reads "Exit full view" | 3 s |
| 20 | Click "Exit full view" (Escape does the same) | The chat is back beside the panel. "Full screen" for the whole screen is in the three-dot list ("Enter fullscreen" on a web page), and "Exit full screen" (the button "Exit fullscreen") ends it | 3 s |
| 21 | Click the x of its tab ("Close Test page") | The panel closes | 2 s |
| 22 | Click the message box | The cursor blinks in it | 2 s |
| 23 | Press Command Shift A | The panel opens with "Test page". Chrome's "Search tabs" list does not open (the app takes the keys first) | 3 s |
| 24 | Press Command Shift A | The panel closes | 3 s |
| 25 | Click the button with lines at the top right of the chat (tip "Overview") | A column at the right under the header, or in a narrower window a card under the button, with "Files made": "Test page" and its kind, then "About this chat" | 5 s |
| 26 | Click "Test page" there | The side panel opens with "Test page" and the overview is gone | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 28 | Loading | Reload | The chat comes back with the frame, and the panel opens again by itself because it was open. Until then a turning ring or "Loading preview…", never a chat without the page | 30 s |
| 29 | Loading | Click the "Open in panel" button | The panel still shows "Test page"; nothing doubles. When a preview fails, the panel says "This artifact couldn't be rendered." with "View source" and "Retry" | 20 s |
| 30 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Repeated press | Click the three-dot button | The list opens | 2 s |
| 32 | Repeated press | Rapid-click "Copy contents" | The list closes at the first press; nothing else opens and nothing is added to the chat | 3 s |
| 33 | Repeated press | Rapid-click the x of its tab ("Close Test page") | One panel closes; nothing else happens | 3 s |
| 34 | Repeated press | Rapid-click "Overview" | After the five presses the overview is open, once | 3 s |
| 35 | Repeated press | Press Escape | The list closes | 2 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 37 | Session ends while idle | Look | No chat, no frame and no panel | 10 s |
| 38 | Session ends while idle | Wait 90 s | The sign-in page still stands | 100 s |
| 39 | Session ends while idle | Reload | The sign-in page, or "Your session expired." with "Sign in again". No line says that unsent work stays on this device | 20 s |
| 40 | Session ends while idle | Set up SIGN-IN premium | The same chat with the frame "Test page" once | 20 s |
| 41 | Session ends mid-action | Set up MAKE-PAGE | The frame "Test page" in a new chat | 15 s |
| 42 | Session ends mid-action | Set up SESSION-END | The first tab shows the sign-in page or words that say the session ended | 30 s |
| 43 | Session ends mid-action | Set up SIGN-IN premium | The chat from step 41 opens with one question and one page | 20 s |
| 44 | Input limits | Not applicable: this flow has no field to type in; the name field is checked in flow ARTIFACT-PANEL-02 step 59. | - | - |
| 45 | Empty | Click "New chat", top of the sidebar | An empty chat with no frame and no file button with a number | 5 s |
| 46 | Empty | Press Command Shift A | The panel with a tab "Files": "Files made" and "Files that AGI makes in this chat show up here."; in a chat that was already started also the button "New document" | 3 s |
| 47 | Empty | Click the x of the tab ("Close Files") | The panel closes, as with every last tab | 3 s |
| 48 | Empty | Type `QA short` | The words stand in the message box | 3 s |
| 49 | Empty | Press Return | The answer "Short answer from the test model." | 10 s |
| 50 | Empty | Click the last button at the top right (tip "Open side panel") | The panel opens on its start page: "Search files", "Files", "Side chat" and "Research reports"; the button stands at the same place and its tip reads "Close side panel". In the Mac and Windows app the field reads "Search files or enter an address" and "Browser" is one of the lines. With a tab open the start page is behind the plus ("New tab"). Used with Return in place of the mouse, the focus stays in the panel: on this button, on the new tab, or in the search field after the plus | 3 s |
| 51 | Empty | Click the same button again | The panel closes | 3 s |
| 52 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 53 | Error | Click the chat made in step 41, in the sidebar | The chat and its frame from what the page still holds, or an error with a way to try again; the address stays the one of the chat; never a blank new chat, and never a chat that looks complete without its page | 15 s |
| 54 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 55 | Error | Reload | The chat and the frame "Test page" | 15 s |
| 56 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 57 | Offline | Click the "Open in panel" button | The panel opens and shows the name "Test page" | 20 s |
| 58 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" | 5 s |
| 59 | Offline | Click the three-dot button | The list holds "Refresh preview" | 5 s |
| 60 | Offline | Click "Refresh preview" | The page with "Press me" | 10 s |
| 61 | Refresh | Reload | The chat, the frame "Test page" and, if it was open, the panel are back | 15 s |

### Pass

The page ran in the chat and in the panel, copy and download gave its text, every way of opening and closing the panel worked, and a reload lost nothing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write whether the panel was open and how wide it was.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here (rest the pointer on the chat in the sidebar, the three dots, "Delete") and the file in Downloads.

## Flow ARTIFACT-PANEL-02: Change the source, step through versions, restore, rename and duplicate

Covers: `panel:web/artifact-version-history`, `panel:web/artifact-title-field`, `menu:web/artifact-preview`, `menu:web/artifact-more`, `panel:web/artifacts-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: PREVIEW-FRAME done. Set up MAKE-PAGE, then open the panel with the "Open in panel" button.
- Anchors: the name "Test page" at the top left of the panel; "Preview" and "Source" left of it; the three-dot button at the right of that row; above it the tabs, with an x on the open one.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Source", top left of the panel | The text of the page is shown | 2 s |
| 2 | Click the three-dot button | A list that holds "Edit source" and no "Request edits" (that line is on the preview only) | 2 s |
| 3 | Click "Edit source" (read aloud "Edit artifact source") | The text can be typed in; a tick (read aloud "Save artifact source", tip "Save as a new version") and an x (read aloud "Discard artifact source edit", tip "Discard changes") appear at the top. A wider panel writes "Save" and "Cancel" beside them | 3 s |
| 4 | Click just after "<h1>Test page" in the text | The cursor blinks right after "Test page" | 5 s |
| 5 | Type ` two` | The line reads "<h1>Test page two</h1>" and resting the pointer on "Save" shows "Save as a new version. Draft kept on this device" | 3 s |
| 6 | Click "Save" | The text can no longer be typed in; under the name the letter "v", the number shown, "/" and the count, written "v2/2", between two arrows ("Previous version", "Next version") and a time. Used with Return in place of the mouse, the focus goes to "Source" | 5 s |
| 7 | Click "Preview" | The heading reads "Test page two" | 5 s |
| 8 | Click the left arrow ("Previous version") | "v1/2" and the heading "Test page" | 3 s |
| 9 | Click the right arrow ("Next version") | "v2/2" and "Test page two" | 3 s |
| 10 | Click "v2/2" (read aloud "Version 2 of 2. Show version history", tip "Version history") | A list with "2 versions", "Version 2 · Latest" with a date and "1 line added, 1 removed", and "Version 1" with "Created, 8 lines" and "Restore" | 3 s |
| 11 | Click "Restore", beside "Version 1" | A dialog "Restore version 1?": "This replaces what you are looking at with version 1, added as the new latest so the versions in between survive.", with "Restore" and "Cancel" | 2 s |
| 12 | Click "Restore" | "v3/3" and the heading "Test page" again; versions 1 and 2 are still in the list | 5 s |
| 13 | Click the x of the list ("Close version history") | The list closes | 2 s |
| 14 | Click the left arrow ("Previous version") | The counter reads "v2/3" | 3 s |
| 15 | Click the three-dot button | The list holds "Show changes", "Restore version 2", "Undo" and "Redo", and no "Edit source" (an older version is read only) | 2 s |
| 16 | Click "Show changes" | "Since version 1: 1 line added, 1 removed" and the old line marked "-", the new one "+" | 3 s |
| 17 | Click the three-dot button | The list holds "Hide changes" | 3 s |
| 18 | Click "Hide changes" | The text without marks | 3 s |
| 19 | Click the right arrow ("Next version") | The counter under the name reads "v3/3" | 3 s |
| 20 | Click the name "Test page" (tip "Test page (click to rename)") | A box ("Artifact name") with the whole name selected | 3 s |
| 21 | Type `QA name` | The box holds "QA name" | 3 s |
| 22 | Press Return | The name at the top reads "QA name" | 3 s |
| 23 | Click the three-dot button | The list holds "Duplicate" | 2 s |
| 24 | Click "Duplicate" (read aloud "Duplicate this artifact") | A toast "Duplicated. Edits here no longer touch the original.", two tabs "QA name" and "QA name (copy)", and the copy shown with "v1" | 5 s |
| 25 | Click the tab "QA name" | "v3/3" again | 3 s |
| 26 | Click the three-dot button | The list holds "Download all" (read aloud "Download all artifacts as zip") | 2 s |
| 27 | Click "Download all" | A toast "Preparing artifact download…", then "Artifact download ready", and "artifacts.zip" in Downloads | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 29 | Loading | Click "Source" | The text of the artifact | 2 s |
| 30 | Loading | Click the three-dot button | The list holds "Edit source" | 2 s |
| 31 | Loading | Click "Edit source" | The text can be typed in | 5 s |
| 32 | Loading | Type `s` at the end of the first line | The letter stands in the text | 3 s |
| 33 | Loading | Click "Save" | The counter's total goes up by one at once, with no spinner: the change is kept here first and sent afterwards | 3 s |
| 34 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Repeated press | Click the three-dot button | The list holds "Edit source" | 2 s |
| 36 | Repeated press | Click "Edit source" | The text can be typed in | 5 s |
| 37 | Repeated press | Type ` <!-- rapid -->` at the end of the first line | The words are in the text | 3 s |
| 38 | Repeated press | Rapid-click "Save" | The counter's total goes up by exactly 1 | 5 s |
| 39 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 40 | Session ends while idle | Look | No panel, no chat and no name of yours | 5 s |
| 41 | Session ends while idle | Reload | The sign-in page, or "Your session expired." with "Sign in again" | 20 s |
| 42 | Session ends while idle | Wait 40 s | The same page still stands | 45 s |
| 43 | Session ends while idle | Look | Nothing of the chat or the page it made shows | 5 s |
| 44 | Session ends while idle | Set up SIGN-IN premium | The chat page is back with its sidebar | 30 s |
| 45 | Session ends while idle | Click the chat of this flow in the sidebar | The chat opens and the panel shows the last text saved before the session ended: a session ended from another device leaves nothing unsent in the browser | 15 s |
| 46 | Session ends mid-action | Click "Source" | The text of the artifact | 3 s |
| 47 | Session ends mid-action | Click the three-dot button | The list holds "Edit source" | 5 s |
| 48 | Session ends mid-action | Click "Edit source" | The text of the artifact can be typed in | 5 s |
| 49 | Session ends mid-action | Type ` HALF` | The words are in the text; resting the pointer on "Save" shows "Draft kept on this device" | 5 s |
| 50 | Session ends mid-action | Set up SECOND-TAB | The chat page opens in the second tab | 10 s |
| 51 | Session ends mid-action | Click the account button at the bottom of the sidebar | A list with "Log out" at its end | 3 s |
| 52 | Session ends mid-action | Click "Log out" | A question "Log out and lose unsaved changes?" that names "QA name" and says the changes cannot be brought back | 5 s |
| 53 | Session ends mid-action | Click "Cancel" | The question goes and you are still signed in | 3 s |
| 54 | Session ends mid-action | Click the account button at the bottom of the sidebar | A list with "Log out" at its end | 3 s |
| 55 | Session ends mid-action | Click "Log out" | The same question | 5 s |
| 56 | Session ends mid-action | Click "Log out anyway" | The second tab shows the public home page with "Sign in" at the top | 30 s |
| 57 | Session ends mid-action | Switch to the first tab | The first tab moves to the sign-in page, or says the session ended | 30 s |
| 58 | Session ends mid-action | Set up SIGN-IN premium | The chat page is back with its sidebar | 30 s |
| 59 | Session ends mid-action | Click the chat of this flow in the sidebar | " HALF" is not in the text: you chose to lose it | 15 s |
| 60 | Input limits | Click the name at the top | A box "Artifact name" with the whole name selected | 3 s |
| 61 | Input limits | Press Delete | The box is empty | 3 s |
| 62 | Input limits | Press Return | The old name stays. An empty name is not saved | 3 s |
| 63 | Input limits | Click the name | The box with the name selected | 3 s |
| 64 | Input limits | Press Space | The box holds one space | 2 s |
| 65 | Input limits | Press Return | The old name stays: spaces alone are not a name | 3 s |
| 66 | Input limits | Click the name | The box with the name selected | 3 s |
| 67 | Input limits | Type `a` | The typed words stand in the field | 5 s |
| 68 | Input limits | Press Return | The name reads "a" | 5 s |
| 69 | Input limits | Run `head -c 201 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 70 | Input limits | Click the name | The box with the name selected | 3 s |
| 71 | Input limits | Press Command V | The pasted text stands in the field | 3 s |
| 72 | Input limits | Press Return | The name is 200 letters, cut off with "…" where it does not fit | 5 s |
| 73 | Input limits | Click the name | A box with the name, ready for typing, replaces the name | 5 s |
| 74 | Input limits | Type `<b>😀 سلام` | The typed words stand in the field | 5 s |
| 75 | Input limits | Press Return | The name shows these characters as typed, nothing bold | 5 s |
| 76 | Input limits | Click the name | A box with the name, ready for typing, replaces the name | 5 s |
| 77 | Input limits | Type `QA esc` | The typed words stand in the field | 5 s |
| 78 | Input limits | Press Escape | The old name is back | 3 s |
| 79 | Empty | Set up MAKE-PAGE | A new chat with the frame "Test page" | 15 s |
| 80 | Empty | Click the "Open in panel" button | Under the name "v1" with no arrows | 3 s |
| 81 | Empty | Click the three-dot button | The list holds "Version history" and no "Show changes" | 2 s |
| 82 | Empty | Press Escape | The list closes | 2 s |
| 83 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 84 | Error | Click "Source" | The text of the artifact | 3 s |
| 85 | Error | Click the three-dot button | The list holds "Edit source" | 2 s |
| 86 | Error | Click "Edit source" | The text of the artifact can be typed in | 5 s |
| 87 | Error | Type `y` | The letter stands in the text | 3 s |
| 88 | Error | Click "Save" | A new version at once, and within 15 s the line "Couldn’t save, retrying" above the header. ("Not saved" is the line for full browser storage) | 20 s |
| 89 | Error | Set up GATE-NORMAL | The line goes by itself at the next try; the tries get further apart | 150 s |
| 90 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" | 5 s |
| 91 | Offline | Click the three-dot button | The list holds "Edit source" | 2 s |
| 92 | Offline | Click "Edit source" | The text can be typed in | 5 s |
| 93 | Offline | Type `z` | The letter stands in the text | 3 s |
| 94 | Offline | Click "Save" | A new version at once and within 15 s "Couldn’t save, retrying" above the header | 15 s |
| 95 | Offline | Set up BROWSER-ONLINE | The line goes without pressing anything | 150 s |
| 96 | Offline | Wait 40 s | The panel is unchanged | 45 s |
| 97 | Refresh | Reload | The chat is back and the panel opens by itself. It shows your last saved text, with "z", under the same name and the same version number | 30 s |
| 98 | Refresh | Wait 40 s | The same text, and no yellow line about someone else | 45 s |
| 99 | Refresh | Set up SECOND-TAB | The chat page opens in the second tab | 10 s |
| 100 | Refresh | Click the chat of this flow in the sidebar | The chat with its frame "Test page" | 30 s |
| 101 | Refresh | Click "Open in panel" | The panel shows the same last saved text and name | 10 s |
| 102 | Refresh | Switch to the first tab | The panel is unchanged | 3 s |
| 103 | Refresh | Set up SIGN-IN premium in a second browser | The chat page of the same account | 60 s |
| 104 | Refresh | Click the chat of this flow in the second browser | The chat with its frame | 30 s |
| 105 | Refresh | Click "Open in panel" in the second browser | The same last saved text and name | 10 s |
| 106 | Refresh | Set up BROWSER-OFFLINE | Chrome shows "Offline" | 5 s |
| 107 | Refresh | Click the three-dot button | The list holds "Edit source" | 3 s |
| 108 | Refresh | Click "Edit source" | The text can be typed in; the chat and the panel stay on screen | 5 s |
| 109 | Refresh | Type `k` | The letter stands in the text | 3 s |
| 110 | Refresh | Click "Save" | A new version at once and within 15 s "Couldn’t save, retrying" | 20 s |
| 111 | Refresh | Click the three-dot button in the second browser | The list holds "Edit source" | 3 s |
| 112 | Refresh | Click "Edit source" in the second browser | The text can be typed in | 5 s |
| 113 | Refresh | Type `t` in the second browser | The letter stands in the text | 3 s |
| 114 | Refresh | Click "Save" in the second browser | A new version at once | 20 s |
| 115 | Refresh | Wait 10 s in the second browser | The panel is unchanged: the change has reached the account | 15 s |
| 116 | Refresh | Set up BROWSER-ONLINE | A yellow line "Someone else, or you on another device, changed this artifact first, so that version is shown. Your edit is kept one version back." with "Keep my edit" and "Keep theirs", and the text with "t" | 150 s |
| 117 | Refresh | Click "Keep theirs" | The line goes and the text with "t" stays the newest version | 5 s |
| 118 | Refresh | Set up BROWSER-OFFLINE | Chrome shows "Offline" | 5 s |
| 119 | Refresh | Click the three-dot button | The list holds "Edit source" | 3 s |
| 120 | Refresh | Click "Edit source" | The text can be typed in | 5 s |
| 121 | Refresh | Type `m` | The letter stands in the text | 3 s |
| 122 | Refresh | Click "Save" | A new version at once and within 15 s "Couldn’t save, retrying" | 20 s |
| 123 | Refresh | Click the three-dot button in the second browser | The list holds "Edit source" | 3 s |
| 124 | Refresh | Click "Edit source" in the second browser | The text can be typed in | 5 s |
| 125 | Refresh | Type `n` in the second browser | The letter stands in the text | 3 s |
| 126 | Refresh | Click "Save" in the second browser | A new version at once | 20 s |
| 127 | Refresh | Wait 10 s in the second browser | The panel is unchanged: the change has reached the account | 15 s |
| 128 | Refresh | Set up BROWSER-ONLINE | A yellow line "Someone else, or you on another device, changed this artifact first, so that version is shown. Your edit is kept one version back." with "Keep my edit" and "Keep theirs", and the text with "n" | 150 s |
| 129 | Refresh | Click "Keep my edit" | The line goes and the text with "m" is the newest version | 5 s |
| 130 | Refresh | Wait 40 s in the second browser | The text with "m" is the newest version there too | 60 s |
| 131 | Refresh | Look for a yellow line that begins "This artifact was deleted somewhere else", with "Keep as a new artifact" and "Let it go" | BLOCKED: it shows only when an artifact was deleted while an edit of it waited, and no screen deletes a single artifact | 5 s |

### Pass

Each save, restore and duplicate added exactly one thing, names obeyed the limit, failures were named, and the last saved text was there after a reload, in every tab.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the version count before and after the step.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Close the second tab and the second browser.
2. Delete the chats made here and the zip file in Downloads.

## Flow ARTIFACT-PANEL-03: Publish, share, save and the lines that are not offered

Covers: `menu:web/artifact-preview`, `menu:web/artifact-more`, `panel:web/artifacts-panel`, `panel:web/inline-artifact-cards`, `panel:web/artifact-card`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Set up MAKE-PAGE, then open the panel with "Open in panel". No project is needed; with one project, a line "Save to project:" also shows.
- Anchors: the three-dot button at the top right of the panel; the name "Test page"; the list part "All artifacts" at its bottom with "New from template" and "Privacy settings".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the three-dot button | The list shows "Publish" (read aloud "Publish artifact to a public link"), "Save to Library", "New from template" and "Privacy settings"; no "Save to Google Docs", "Save to Drive" or "Save to OneDrive" | 2 s |
| 2 | Click "Save to Library" | The list closes, then a toast "Saved to your Library". While it works the line reads "Saving…" and is greyed out | 10 s |
| 3 | Click the three-dot button | The list holds "Publish" | 5 s |
| 4 | Click "Publish" | A dialog "Create a public link?": "Anyone with the link can open this artifact without signing in, including anyone they forward it to. You can limit it or withdraw the link later, but a copy someone already saved stays with them.", with "Publish" and "Cancel" | 3 s |
| 5 | Click "Publish" in the dialog | A toast "Published. Link copied to clipboard" and a bar with a link that starts "http://localhost", "Copy link" and "Who can open this" | 20 s |
| 6 | Click "Copy link" | Toast "Link copied" | 5 s |
| 7 | Look at the box "Who can open this" | It reads "Anyone with the link". Opened it also lists "Only people you invite", and in a workspace "Everyone in this workspace (" a number ")" | 3 s |
| 8 | Choose "Only people you invite" | A dialog "Limit this to people you invite?" with "Limit to invited people" and "Cancel" | 3 s |
| 9 | Click "Limit to invited people" | A toast "Only the people you invite can open this now" and a part under the box to add people by email | 10 s |
| 10 | Choose "Anyone with the link" | A dialog "Make this public again?" with "Make public" and "Cancel" | 3 s |
| 11 | Click "Make public" | A toast "Anyone with the link can open this now" | 10 s |
| 12 | Click the three-dot button | The list holds "Privacy settings" under "All artifacts" | 5 s |
| 13 | Click "Privacy settings" | The settings window opens on Privacy | 5 s |
| 14 | Press Escape | The chat and panel are back | 3 s |
| 15 | Look at the bottom of the panel | A note on one row, "Saved to your account" with the link "Privacy settings" and an x (read aloud "Got it"), shown until the x is pressed once in this browser | 3 s |
| 16 | Click the x ("Got it") of the note if it is there | The note is gone | 3 s |
| 17 | Click the three-dot button | One line "Save to project: " and the name for each of your projects. With no project there is no such line: write BLOCKED for the next step | 3 s |
| 18 | Click the line "Save to project: " with your project's name | A toast "Saved to " and the project's name | 15 s |
| 19 | Look at the three-dot list again for "Undo" (tip "Undo last change"), "Redo" (tip "Redo change"), "Review changes", "Design brief", "Save as template" and "Apply brand voice: " | None of them is there for a web page with one version; chat/artifact-editing.md runs them | 3 s |
| 20 | Look for "Copy artifact", "Copy", "Copied", "Open source in new tab" and "Fullscreen" | They are not in this panel; they belong to the wide view in chat/shared-artifacts-and-gallery.md | 3 s |
| 21 | Press Escape | The list closes | 2 s |
| 22 | Click the three-dot button | The list holds "Publish" | 2 s |
| 23 | Click "Publish" | A dialog "Update the published page?": "Anyone with the link can open it now" or the like, then "They see this version at the same link." | 3 s |
| 24 | Click "Cancel" | The dialog closes; nothing changes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 26 | Loading | Click the three-dot button | The list holds "Publish" | 5 s |
| 27 | Loading | Click "Publish" | The dialog "Update the published page?" | 10 s |
| 28 | Loading | Click "Publish" in the dialog | The dialog stays open with a greyed out "Working…" (the list's own line reads "Publishing…" meanwhile) | 3 s |
| 29 | Loading | Wait 40 s | Within that time the dialog closes by itself with a toast that the page is published | 45 s |
| 30 | Loading | Look | The link bar of the published page shows | 5 s |
| 31 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 32 | Repeated press | Click the three-dot button | The list opens | 2 s |
| 33 | Repeated press | Rapid-click "Publish" | One dialog | 5 s |
| 34 | Repeated press | Click "Publish" in the dialog with five fast presses | One toast; the gate's page counts one "POST /api/artifacts/publish" | 30 s |
| 35 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 36 | Session ends while idle | Wait 90 s | The sign-in page still stands | 100 s |
| 37 | Session ends while idle | Look | No panel and no three-dot button: nothing can be saved | 5 s |
| 38 | Session ends while idle | Reload | The sign-in page, or "Your session expired." with "Sign in again"; never "Saved to your Library" | 20 s |
| 39 | Session ends while idle | Set up SIGN-IN premium | The chat opens again | 20 s |
| 40 | Session ends mid-action | Set up SESSION-END | The first tab moves to the sign-in page or says the session ended; nothing is published | 30 s |
| 41 | Session ends mid-action | Set up SIGN-IN premium | The chat opens; in the panel the link bar shows for the page published before | 20 s |
| 42 | Input limits | Not applicable: nothing in this flow is typed; the email field for invited people belongs to chat/shared-artifacts-and-gallery.md. | - | - |
| 43 | Empty | Look at a new page that was never published | No link bar and no "Who can open this" | 3 s |
| 44 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 45 | Error | Click the three-dot button | The list holds "Publish" | 5 s |
| 46 | Error | Click "Publish" | The dialog "Create a public link?" or "Update the published page?" | 5 s |
| 47 | Error | Click "Publish" in the dialog | A red toast "The network gate answered instead of the server." | 20 s |
| 48 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 49 | Error | Click the three-dot button of the panel | The list holds "Publish" | 5 s |
| 50 | Error | Click "Publish" | The dialog opens again | 5 s |
| 51 | Error | Click "Publish" in the dialog | A toast that it is published and the bar with the link | 20 s |
| 52 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 53 | Offline | Click the three-dot button of the panel | The list holds "Save to Library" | 5 s |
| 54 | Offline | Click "Save to Library" | A red toast "You appear to be offline. Check your connection." | 15 s |
| 55 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 56 | Offline | Click the three-dot button of the panel | The list holds "Save to Library" | 5 s |
| 57 | Offline | Click "Save to Library" | Toast "Saved to your Library" | 15 s |
| 58 | Refresh | Reload | The chat page is back with its sidebar | 20 s |
| 59 | Refresh | Click "Open side panel" at the top right if the panel is closed, else look | The panel shows the link bar of the published page | 10 s |

### Pass

The page could be saved and published once, the audience could be changed, each line that cannot work on this stack was absent or marked, and nothing claimed success that did not happen.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the link and the toast word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Open `http://localhost:3000/chat/sites`, open the three dots on the published page, choose "Unpublish" and confirm.
3. Delete the chats made here and, in Library, the file saved in step 2.

## Flow ARTIFACT-PANEL-04: Documents and several files in one reply

Covers: `panel:web/inline-artifact-cards`, `panel:web/artifact-card`, `panel:web/artifacts-panel`, `menu:web/artifact-preview`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: A new chat with the cursor in the message box.
- Anchors: the message box; after a reply, cards under its text and the panel at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA document` | The words stand in the message box | 3 s |
| 2 | Press Return | "Here is a document.", a card "Test document" with "Document · MD" under the name, and the panel opens by itself with the headings "Test document" and "Second part" and two points | 15 s |
| 3 | Look at the top of the panel | "Edit", "Download" and the three dots; the eye ("Preview") and brackets ("Source") buttons are left of the name | 3 s |
| 4 | Click the download button ("Download artifact") | Five lines: "Download as HTML", "Download source (.markdown)", "Download as Markdown", "Download as Word (.docx)" and "Download as PDF" | 3 s |
| 5 | Choose "Download as Word (.docx)" | A file whose name starts "Test document" and ends ".docx" is in Downloads | 20 s |
| 6 | Click the x of its tab ("Close Test document") | The panel closes; the card stays | 3 s |
| 7 | Hover the card | A download button shows at its right (tip "Download") | 2 s |
| 8 | Click that download button | A file whose name starts "Test document" is in Downloads; the panel stays closed | 10 s |
| 9 | Click the middle of the card (read aloud "Open artifact: Test document") | The panel opens with the document, and its card is marked as the one shown (read aloud as "current") | 3 s |
| 10 | Click "New chat", top of the sidebar | An empty chat and no panel | 5 s |
| 11 | Type `QA several` | The words stand in the message box | 3 s |
| 12 | Press Return | "Here are five documents.", three cards "Test document one" to "three", a line "+" with a number and "more", here "+2 more" (read aloud "View 2 more artifacts") and "Download all" under them; the panel opens with five tabs | 20 s |
| 13 | Click "+2 more" | The panel shows "Test document four" | 3 s |
| 14 | Click "Download all" under the cards | A toast "Preparing artifact download…", then "Artifact download ready", and "artifacts.zip" in Downloads | 15 s |
| 15 | Look at a reply whose file was made by running code, or at a card of a published page | BLOCKED: no code sandbox runs on the test stack. Such a card has "Open artifact", a "Download" button and, once published, "Published" under its title | 3 s |
| 16 | Look at a deck, table, diagram, document, PDF or picture artifact for "Download as CSV", "Download as SVG", "Download as HTML", "Download as Markdown", "Download as Word (.docx)", "Download as PDF", "Download text as HTML", "Download text as PDF", "Download generated file", "Download file", "Download image", "Edit document", "Edit" and "Outline" | The lines match the kind: documents and decks are checked in chat/artifact-editing.md; files made by code execution are BLOCKED (no sandbox) | 3 s |
| 17 | Look for "Share" (read aloud "Share artifact"), "Open connectors", "Open", "Save to {…}", "Saving to {…}…", "Saving to Google Docs…", "Google Drive" and "OneDrive" | BLOCKED: these need a generated file or a connected service, and connections are marked coming soon | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 19 | Loading | Reload | The chat comes back with three cards and "+2 more"; never a reply with raw text where the cards belong | 30 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Repeated press | Rapid-click "+2 more" | The panel shows "Test document four" once; nothing else opens | 5 s |
| 22 | Repeated press | Rapid-click "Download all" under the cards | One zip file is saved and "Artifact download ready" shows once. Write how many when there are more | 30 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 24 | Session ends while idle | Look | No cards and no "Download all" | 5 s |
| 25 | Session ends while idle | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 26 | Session ends mid-action | Click the chat with the five cards in the sidebar | The five documents' cards are there | 10 s |
| 27 | Session ends mid-action | Set up SESSION-END | The first tab moves to the sign-in page or says the session ended | 30 s |
| 28 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 29 | Input limits | Look for a field on the cards | There is none: a card is only pressed, so nothing can be typed too long | 2 s |
| 30 | Empty | Click "New chat", top of the sidebar | A chat with no card and no "Download all" | 5 s |
| 31 | Error | Click the chat with the five cards in the sidebar | The cards are there | 10 s |
| 32 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 33 | Error | Click "Download all" | "Artifact download ready": documents are zipped in the browser, so a failing server changes nothing | 15 s |
| 34 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 36 | Offline | Click the card "Test document one" | The panel opens with the document | 5 s |
| 37 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" | 5 s |
| 38 | Refresh | Reload | The same three cards, "+2 more" and "Download all"; the panel that was open opens again | 20 s |

### Pass

A document opened by itself beside the chat, each card opened its own document, and five documents could be saved as one zip.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the names of the files in Downloads.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here and the downloaded files.
