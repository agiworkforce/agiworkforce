# Chrome extension: answers, artifacts, memory, tasks and schedules

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The buttons under an answer, the cards and panels inside it, memory, tasks, phone handoff, the Command K list and schedules. Writing and history are in [install-sign-in-and-panel.md](install-sign-in-and-panel.md); acting on a page is in [page-control-and-approvals.md](page-control-and-approvals.md). Do "Set up for this file" of the first one.

## Covers

`panel:chrome/answer-rating-build-details-form`, `panel:chrome/answer-rating-build-answer-rating`, `panel:chrome/artifact-panel-create-artifact-outputs`, `panel:chrome/artifact-panel-icon-button`, `panel:chrome/artifact-panel-build-card`, `panel:chrome/artifact-panel-build-output-row`, `panel:chrome/bubbles-build-map-search-card`, `panel:chrome/bubbles-build-retry-button`, `panel:chrome/bubbles-build-error-footer`, `panel:chrome/bubbles-build-copy-button`, `panel:chrome/bubbles-build-read-aloud-button`, `panel:chrome/bubbles-build-regenerate-control`, `panel:chrome/bubbles-build-action-row`, `panel:chrome/bubbles-append-artifact-action`, `panel:chrome/bubbles-build-approval-guidance`, `panel:chrome/bubbles-append-approval-actions`, `panel:chrome/bubbles-build-agent-activity-el`, `panel:chrome/bubbles-build-site-grant-card`, `panel:chrome/bubbles-build-history-search-card`, `panel:chrome/bubbles-build-browser-task-start-card`, `panel:chrome/bubbles-build-browser-turn-controls`, `menu:chrome/command-palette`, `panel:chrome/generated-files`, `panel:chrome/interactive-cards`, `panel:chrome/markdown-main`, `panel:chrome/markdown-build-code-copy-button`, `panel:chrome/markdown-decorate-assistant-surfaces`, `panel:chrome/markdown-build-blocked-image`, `panel:chrome/markdown-build-failed-image`, `panel:chrome/markdown-build-image-view`, `panel:chrome/media-viewer-open-image-viewer`, `panel:chrome/media-viewer-build-image-viewer-button`, `sheet:chrome/memory-sheet-build-memory-sheet`, `sheet:chrome/memory-sheet-render-item`, `panel:chrome/onboarding-prompt`, `sheet:chrome/phone-sheet`, `panel:chrome/schedules-section-build-schedules-section`, `panel:chrome/schedules-section-report-failure`, `panel:chrome/schedules-section-build-row`, `panel:chrome/schedules-section-build-delete-confirm`, `panel:chrome/schedules-section-build-approval`, `panel:chrome/sources`, `sheet:chrome/tasks-sheet-build-tasks-sheet`, `sheet:chrome/tasks-sheet-render-run`, `panel:chrome/voice`

## Flow CHROME-ANSWERS-01: Copy, rate, hear and redo an answer

Covers: `panel:chrome/bubbles-build-action-row`, `panel:chrome/bubbles-build-copy-button`, `panel:chrome/bubbles-build-read-aloud-button`, `panel:chrome/bubbles-build-regenerate-control`, `panel:chrome/bubbles-build-retry-button`, `panel:chrome/bubbles-build-error-footer`, `panel:chrome/answer-rating-build-answer-rating`, `panel:chrome/answer-rating-build-details-form`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat in the panel, signed in as `lane-chrome`, gate Normal. Send `QA short` and wait for the answer.
- State: cloud saving of chats is on (the default).
- Anchors: under the answer, a time, then small icons: copy, a speaker, thumb up, thumb down, a round arrow.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Hover the answer | Icons "Copy response", "Read aloud", "Good response", "Bad response" and "Try again" | 2 s |
| 2 | Click the copy icon ("Copy response") | The icon marks "copied" for about a second | 2 s |
| 3 | Click the message box | The cursor is in it | 1 s |
| 4 | Press Command V | "Short answer from the test model." is pasted | 2 s |
| 5 | Clear the message box | The box is empty | 2 s |
| 6 | Hover your own message | "Copy message" and "Send again" | 2 s |
| 7 | Click the speaker ("Read aloud") | The sentence is spoken and the button becomes "Stop reading aloud" | 3 s |
| 8 | Click it again | Speech stops; "Read aloud" again | 2 s |
| 9 | Click the thumb up ("Good response") | The thumb is filled; its words are "Remove rating" | 3 s |
| 10 | Click it again | The thumb is empty | 3 s |
| 11 | Click the thumb down ("Bad response") | A form "What could be better?" with the reasons "Not factually correct", "Did not follow instructions", "Incomplete response", "Refused when it should not have", "Wrong style or tone", "Other", a box "Add details (optional)", a line that your rating is saved with your account, "Close" and "Send" | 3 s |
| 12 | Click "Incomplete response" | The reason is pressed | 2 s |
| 13 | Click "Send" | "Thanks. Your feedback was sent." and the form closes about a second later | 10 s |
| 14 | Click the round arrow ("Try again") | A menu "Try again", "Try again with" and model names | 3 s |
| 15 | Click "Try again" | A new answer replaces the old one; Terminal 1 prints one line | 15 s |
| 16 | Click "Send again" under your message | The message is sent again and answered once | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | "Network gate: Slow" | 2 s |
| 18 | Loading | Click the thumb down | The thumb and the form show at once; saving finishes later with no jump | 10 s |
| 19 | Loading | Click "Close" | The form closes | 2 s |
| 20 | Loading | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 21 | Repeated press | Rapid-click the copy icon | One clipboard value; nothing else changes | 3 s |
| 22 | Repeated press | Rapid-click "Send again" | One new message, one numbered line in Terminal 1. A later press lands on the stop square | 15 s |
| 23 | Session ends while idle | Set up SESSION-END | "Sign in to chat" and no answers | 15 s |
| 24 | Session ends mid-action | Set up SIGN-IN lane-chrome | The greeting; the chat is under "Recent chats" | 30 s |
| 25 | Input limits | Click the clock ("Recent chats") | The list | 3 s |
| 26 | Input limits | Click the first chat | It opens | 5 s |
| 27 | Input limits | Click the thumb down | The form | 3 s |
| 28 | Input limits | Paste 2001 letters into "Add details (optional)" | The box stops at 2000 | 3 s |
| 29 | Input limits | Click "Close" | The form closes | 2 s |
| 30 | Empty | Click the thumb down | The form | 2 s |
| 31 | Empty | Click "Send" | With no reason and no words the form just closes | 2 s |
| 32 | Error | Set up GATE-FAILING | "Network gate: Server errors" | 2 s |
| 33 | Error | Click the thumb up | The thumb goes back and a line of failure shows beside it | 15 s |
| 34 | Error | Type `QA echo again` | The words are in the box | 2 s |
| 35 | Error | Press Return | A red line with "Retry" and "Switch model"; write the words. "Open settings" shows instead only for a site you blocked | 60 s |
| 36 | Error | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 37 | Error | Click "Retry" | One answer "again" | 20 s |
| 38 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 39 | Offline | Click the copy icon | Copying still works | 2 s |
| 40 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 41 | Refresh | Close the panel with its x | The panel is gone | 2 s |
| 42 | Refresh | Click the AGI icon in the toolbar | The chat with the same buttons; a rating you left is still marked | 15 s |

### Pass

Each icon does its one job, a rating is kept, and redoing an answer adds no duplicate message.

### Fail

Take a screenshot of the panel, and write the step number, what you saw word for word and the account.

### Reset

1. Delete the chats made here in "Recent chats".

## Flow CHROME-ANSWERS-02: Code, pages, pictures and sources in an answer

Covers: `panel:chrome/markdown-main`, `panel:chrome/markdown-build-code-copy-button`, `panel:chrome/markdown-decorate-assistant-surfaces`, `panel:chrome/markdown-build-blocked-image`, `panel:chrome/markdown-build-failed-image`, `panel:chrome/markdown-build-image-view`, `panel:chrome/sources`, `panel:chrome/media-viewer-open-image-viewer`, `panel:chrome/media-viewer-build-image-viewer-button`, `panel:chrome/artifact-panel-build-card`, `panel:chrome/artifact-panel-create-artifact-outputs`, `panel:chrome/artifact-panel-icon-button`, `panel:chrome/artifact-panel-build-output-row`, `panel:chrome/bubbles-append-artifact-action`, `panel:chrome/generated-files`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, `lane-chrome`, gate Normal, the renderer of step 7 of the set up running on port 3002.
- State: `picture.png` from the README test files.
- Anchors: the message box; the "Outputs" button appears in the header only after an answer makes something.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA code` | The words are in the box | 2 s |
| 2 | Press Return | A block of 3 lines of code with a copy button ("Copy code") between two sentences | 20 s |
| 3 | Click "Copy code" | "Copied" for about a second | 2 s |
| 4 | Type `QA html` | The words are in the box | 2 s |
| 5 | Press Return | A card "Test page", "Artifact · HTML", with a download icon ("Download Test page") and "Open" | 20 s |
| 6 | Click "Open" | A panel over the chat: the title, "Preview" and "Code", copy, download, "Run Test page in this chat on the web" and x ("Close artifact"); the page "Test page" with "Press me" ("Starting the preview…" first) | 20 s |
| 7 | Click "Press me" | The button reads "Pressed" | 3 s |
| 8 | Look | A page that breaks shows "This page hit an error: …" with "Fix"; BLOCKED: the test page has no error | 2 s |
| 9 | Click "Code" | The source of the page | 3 s |
| 10 | Click the copy icon ("Copy the source of Test page") | "Copied." | 3 s |
| 11 | Click the download icon | "Saved test-page.html." or a similar file name in Chrome's downloads | 5 s |
| 12 | Click "Preview" | The page again | 5 s |
| 13 | Click the x ("Close artifact") | The panel closes and the card says "Open" | 2 s |
| 14 | Click "Outputs" in the header ("Outputs, 1") | A list "Outputs" with "Test page" and open and download icons | 3 s |
| 15 | Press Escape | The list closes | 2 s |
| 16 | Paste `QA echo ![cat](https://example.invalid/pic.png)` | The words are in the box | 2 s |
| 17 | Press Return | "Image from example.invalid" with the link "cat" and "Load image" ("Load image from example.invalid") | 20 s |
| 18 | Click "Load image" | "Image failed to load" or the word "cat", with "Retry" and "Download image" | 15 s |
| 19 | Click "Retry" | The same failure again | 15 s |
| 20 | Click "Retry" | The same failure with no "Retry" any more | 15 s |
| 21 | Look | A picture that loads is a link "Open image in a new tab: cat"; BLOCKED: no safe picture address on the internet | 2 s |
| 22 | Click the plus ("Add attachment") | The menu with "Upload from device" | 2 s |
| 23 | Choose "Upload from device" | The file window opens | 3 s |
| 24 | Choose `picture.png` | A chip "picture.png", "Ready to send" | 20 s |
| 25 | Type `QA files` | The words are in the box | 2 s |
| 26 | Press Return | A small picture above your message and an answer that names 1 picture | 20 s |
| 27 | Click the small picture ("View picture.png full size") | The picture large with an x ("Close") | 3 s |
| 28 | Click "Close" | The chat again | 2 s |
| 29 | Look | Sources under an answer ("2 sources") need `QA search` with a Google model; choose one in the model picker, else BLOCKED | 2 s |
| 30 | Look | "Open or download …" and files made by code ("Open …", "Download …") need a code sandbox; BLOCKED with the test model | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Type `QA long` | The words are in the box | 2 s |
| 32 | Loading | Press Return | Text grows line by line; no card until a whole page exists | 20 s |
| 33 | Loading | Click the stop square | The lines stop growing and the text so far stays | 5 s |
| 34 | Repeated press | Click the clock ("Recent chats") | The list | 3 s |
| 35 | Repeated press | Click the chat with the page | The card "Test page" | 5 s |
| 36 | Repeated press | Rapid-click "Open" | The panel is open or closed, one panel only | 5 s |
| 37 | Session ends while idle | Set up SESSION-END | "Sign in to chat"; no cards and no "Outputs" | 15 s |
| 38 | Session ends mid-action | Set up SIGN-IN lane-chrome | The greeting | 30 s |
| 39 | Input limits | Type `QA echo <script>alert(1)</script>` | The words are in the box | 2 s |
| 40 | Input limits | Press Return | The characters show as text; nothing runs | 20 s |
| 41 | Empty | Click the new-chat button | No card and no "Outputs" button | 3 s |
| 42 | Error | Click the clock | The list | 3 s |
| 43 | Error | Click the chat with the page | The card | 5 s |
| 44 | Error | Look | With the renderer of port 3002 stopped by a person, "Preview" says "The live preview is not available right now, so the panel shows the source." | 30 s |
| 45 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 46 | Offline | Click "Open" | The source or the preview of what is already saved | 10 s |
| 47 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 48 | Refresh | Close the panel with its x | The panel is gone | 2 s |
| 49 | Refresh | Click the AGI icon in the toolbar | The card is still there and opens | 15 s |

### Pass

Code copies, the page opens and works, a remote picture waits for your click, and nothing from an answer runs by itself.

### Fail

Take a screenshot of the panel, and write the step number, what you saw word for word and whether the renderer ran.

### Reset

1. Delete the chats made here and the downloaded file.

## Flow CHROME-ANSWERS-03: Cards, activity rows and the steps of an answer

Covers: `panel:chrome/interactive-cards`, `panel:chrome/bubbles-build-map-search-card`, `panel:chrome/bubbles-build-agent-activity-el`, `panel:chrome/bubbles-build-approval-guidance`, `panel:chrome/bubbles-append-approval-actions`, `panel:chrome/bubbles-build-site-grant-card`, `panel:chrome/bubbles-build-history-search-card`, `panel:chrome/bubbles-build-browser-task-start-card`, `panel:chrome/bubbles-build-browser-turn-controls`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, `lane-chrome`, gate Normal.
- State: the test page of page-control-and-approvals.md served on port 8800 and approved as that file says.
- Anchors: the transcript.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA question` | The words are in the box | 2 s |
| 2 | Press Return | A card with two questions, their choices, "Something else…", "Send answers" and "I'll just type it"; if only text comes, this card is not offered to the extension: BLOCKED | 20 s |
| 3 | Click one choice of each question | They are marked and "Send answers" is usable | 2 s |
| 4 | Click "Send answers" | The card keeps your answers and a new message carries them | 15 s |
| 5 | Type `QA map` | The words are in the box | 2 s |
| 6 | Press Return | A card with Chicago, Indianapolis and Louisville, or plain text if not offered | 20 s |
| 7 | Type `QA tool browser_read_page {}` | The words are in the box | 2 s |
| 8 | Press Return | An activity row "Worked for …" with a number of steps, then the answer | 30 s |
| 9 | Click the activity row | It opens the steps | 2 s |
| 10 | Look | A connector that needs approval shows "Allow once" style buttons "Approve", "Decline", "Allow for this chat" and a box "Add guidance to steer the run (optional)" ("Guidance for …"); BLOCKED: no connected service | 2 s |
| 11 | Look | Website access, browsing history and task start cards, and the task buttons "Take over", "Hand back" ("Let AGI continue the task on this page"), "Continue on …?" and "Previous screenshot", "Next screenshot" ("Screenshot 1 of 1"), are walked in page-control-and-approvals.md | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Type `QA wait` | The words are in the box | 2 s |
| 13 | Loading | Press Return | A thinking line first, the answer after about 10 seconds | 20 s |
| 14 | Repeated press | Type `QA question` | The words are in the box | 2 s |
| 15 | Repeated press | Press Return | A new card | 20 s |
| 16 | Repeated press | Rapid-click "Send answers" | The card is answered once and one message is sent | 10 s |
| 17 | Session ends while idle | Set up SESSION-END | "Sign in to chat" | 15 s |
| 18 | Session ends mid-action | Set up SIGN-IN lane-chrome | The greeting | 30 s |
| 19 | Input limits | Type `QA question` | The words are in the box | 2 s |
| 20 | Input limits | Press Return | A card with the two questions | 20 s |
| 21 | Input limits | Paste 501 letters into "Something else…" (read aloud as "Other answer for" the question) | The field stops at 500 | 3 s |
| 22 | Input limits | Click "I'll just type it" | "You answered in your own words instead." and the cursor in the message box | 3 s |
| 23 | Empty | Look | A chat with no cards shows only text | 2 s |
| 24 | Error | Type `QA tool nothing {}` | The words are in the box | 2 s |
| 25 | Error | Press Return | An answer saying the tool was not offered; no broken card | 20 s |
| 26 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 27 | Offline | Click an earlier card's button | Nothing is sent and no card changes, or an error line shows; write which | 10 s |
| 28 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 29 | Refresh | Close the panel with its x | The panel is gone | 2 s |
| 30 | Refresh | Click the AGI icon in the toolbar | Answered cards still show the answers | 15 s |

### Pass

Cards act once, and every card either works or falls back to plain words.

### Fail

Take a screenshot of the panel, and write the step number, what you saw word for word and the message sent.

### Reset

1. Delete the chats made here.

## Flow CHROME-ANSWERS-04: Memory, tasks, phone and the Command K list

Covers: `sheet:chrome/memory-sheet-build-memory-sheet`, `sheet:chrome/memory-sheet-render-item`, `sheet:chrome/tasks-sheet-build-tasks-sheet`, `sheet:chrome/tasks-sheet-render-run`, `sheet:chrome/phone-sheet`, `menu:chrome/command-palette`, `panel:chrome/onboarding-prompt`, `panel:chrome/voice`

First run: to confirm

### Preconditions and visual anchors

- Start: the panel, `lane-chrome`, gate Normal, one chat with `QA short` sent.
- State: memory is on in the web settings (the default).
- Anchors: the three-dot button at the top right, holding "Tasks" and "Memory".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | A new profile first shows "Before you start…", "Got it", "Read the details", then a tour with "Next", "Done" and "Skip tour", then maybe "Pin AGI to keep it in your toolbar", "Got it" and "Not now" | 3 s |
| 2 | Click "Next" if the tour shows | It names the keys, with "Done" | 3 s |
| 3 | Click "Done" | The card is gone for good | 2 s |
| 4 | Click the three-dot button | The menu | 2 s |
| 5 | Click "Memory" | A panel "Memory" with an x ("Close memory"), a field "Add something for AGI to remember" ("New memory"), "Add", and "Memory settings on the web" | 10 s |
| 6 | Type `QA likes tea` | The words are in the field | 2 s |
| 7 | Click "Add" | "Memory saved." and a row "QA likes tea", "Saved in Chrome", "Edit", "Delete" | 10 s |
| 8 | Click "Edit" ("Edit memory: QA likes tea") | A box with the words, "Save", "Cancel" | 2 s |
| 9 | Click "Cancel" | The row as before | 3 s |
| 10 | Click "Delete" ("Delete memory: QA likes tea") | "Delete this memory? AGI stops using it in every app, and it cannot be recovered.", "Keep", "Delete" | 2 s |
| 11 | Click "Delete" | "Memory deleted." | 10 s |
| 12 | Click the x ("Close memory") | The chat again | 2 s |
| 13 | Click the three-dot button | The menu | 2 s |
| 14 | Click "Tasks" | A panel "Tasks" with "Close tasks", a line about tasks from every app, "No tasks yet." or rows, and "All tasks on the web" | 10 s |
| 15 | Look | A running task has "Open" ("Open task: …") and "Stop" ("Stop task: …"), and "Stop" asks "Stop this task?…" with "Keep running"; BLOCKED until a task runs | 2 s |
| 16 | Click the x ("Close tasks") | The chat again | 2 s |
| 17 | Click the small arrow beside the chat title | The title menu | 3 s |
| 18 | Click "Continue on phone" | "Continue on your phone", a code picture, the link, "Copy link" and an x ("Close") | 5 s |
| 19 | Click "Copy link" | "Link copied" | 3 s |
| 20 | Click the x ("Close") | The chat again | 2 s |
| 21 | Press Command K | A box "Search commands and chats", "Go to" with "New chat", "Search chats", "Chat", "Computer Use", "Close tabs…", "Extension settings", "Shortcuts", "Help", and "Chats" | 3 s |
| 22 | Type `zzzz` | "No command or chat matches." | 2 s |
| 23 | Press Escape | The box closes | 2 s |
| 24 | Click the microphone ("Voice input") | "The microphone listens only while you dictate, and Chrome's speech service sends AGI only the text.", "Not now", "Continue" | 5 s |
| 25 | Click "Continue" | Chrome's microphone bubble; a person answers it, an agent writes BLOCKED | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Set up GATE-SLOW | "Network gate: Slow" | 2 s |
| 27 | Loading | Click the three-dot button | The menu | 2 s |
| 28 | Loading | Click "Memory" | "Loading your memory…" then the list | 20 s |
| 29 | Loading | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 30 | Repeated press | Type `QA once` in "New memory" | The words are in the field | 2 s |
| 31 | Repeated press | Rapid-click "Add" | One row "QA once" | 10 s |
| 32 | Session ends while idle | Set up SESSION-END | The panel "Memory" closes and "Sign in to chat" shows | 15 s |
| 33 | Session ends mid-action | Set up SIGN-IN lane-chrome | The greeting; "Memory" opens empty-handed, with no typed words | 30 s |
| 34 | Input limits | Click the three-dot button | The menu | 2 s |
| 35 | Input limits | Click "Memory" | The panel | 10 s |
| 36 | Input limits | Click "Add" | With an empty field nothing happens | 2 s |
| 37 | Input limits | Paste 20001 letters into "New memory" | The field stops at 20000 | 5 s |
| 38 | Empty | Look | With no memories: "AGI has not saved anything about you yet." BLOCKED if the account has some | 3 s |
| 39 | Error | Set up GATE-FAILING | "Network gate: Server errors" | 2 s |
| 40 | Error | Click "Add" | A failure line, and the words stay in the field | 15 s |
| 41 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 42 | Offline | Click "Add" | A failure line such as "Your memory could not be loaded. Try again." | 30 s |
| 43 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 44 | Refresh | Close the panel with its x | The panel is gone | 2 s |
| 45 | Refresh | Click the AGI icon in the toolbar | The chat; the memory panel is closed | 10 s |

### Pass

Memory adds, edits and deletes once with a question before deleting, and each panel closes back to the chat.

### Fail

Take a screenshot of the panel, and write the step number, what you saw word for word and the account.

### Reset

1. Delete the memories "QA likes tea" and "QA once" in the web memory settings.

## Flow CHROME-ANSWERS-05: Make, run, edit and delete a schedule

Covers: `panel:chrome/schedules-section-build-schedules-section`, `panel:chrome/schedules-section-build-row`, `panel:chrome/schedules-section-build-delete-confirm`, `panel:chrome/schedules-section-report-failure`, `panel:chrome/schedules-section-build-approval`

First run: to confirm

### Preconditions and visual anchors

- Start: the extension's settings at "Shortcuts" (click "Extension settings" in the three-dot menu, then "Shortcuts"), signed in as `lane-chrome`, gate Normal.
- State: no schedule named "QA daily".
- Anchors: the heading "Schedules" below the shortcuts, "How schedules work" and "New schedule".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "New schedule" | A form with six templates ("Weekly review" to "Monitor a topic"), "Name", "Description (optional)", "Instructions", "Model", "Repeat" (Once, Every day, On chosen days of the week, Once a month), "Time" (9:00), "Time zone", "Create schedule" and "Cancel" | 15 s |
| 2 | Click "Create schedule" | "Give the schedule a name." | 2 s |
| 3 | Type `QA daily` in "Name" | The words are in the field | 2 s |
| 4 | Click "Create schedule" | "Say what the schedule should do." | 2 s |
| 5 | Type `QA short` in "Instructions" | The words are in the field | 2 s |
| 6 | Click "Create schedule" | "Created QA daily. It runs in the cloud even when this browser is closed." and a row "QA daily" with "Pause", "Run now", "Runs", "Edit" ("Edit QA daily") and "Delete" ("Delete QA daily") | 15 s |
| 7 | Click "Run now" | "Run started." | 15 s |
| 8 | Click "Runs" | The instructions and a run that is "Running", then "Finished" | 90 s |
| 9 | Click "Pause" | "Schedule paused." and the button reads "Resume" | 10 s |
| 10 | Click "Resume" | "Schedule resumed." | 10 s |
| 11 | Click "Edit" | The name and instructions with "Save changes" and "Cancel"; no repeat fields | 3 s |
| 12 | Click "Cancel" | The row again | 2 s |
| 13 | Click "Delete" | "Delete QA daily and its run history? This cannot be undone.", "Delete", "Cancel" | 2 s |
| 14 | Click "Delete" | "Deleting…" then "Deleted QA daily." | 15 s |
| 15 | Look | A run that waits for approval shows each call with "Approve" and "Deny" and "Expires …"; BLOCKED: no tool asks in a test run | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW | "Network gate: Slow" | 2 s |
| 17 | Loading | Reload | "Loading schedules…" then the list | 20 s |
| 18 | Loading | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 19 | Repeated press | Click "New schedule" | The form | 10 s |
| 20 | Repeated press | Type `QA daily` in "Name" | The words are in the field | 2 s |
| 21 | Repeated press | Type `QA short` in "Instructions" | The words are in the field | 2 s |
| 22 | Repeated press | Rapid-click "Create schedule" | One schedule "QA daily" | 15 s |
| 23 | Session ends while idle | Set up SESSION-END | The list says "Sign in to your AGI account to use schedules." with "Sign in", after a reload at the latest | 20 s |
| 24 | Session ends mid-action | Set up SIGN-IN lane-chrome | The list with "QA daily" | 30 s |
| 25 | Input limits | Click "New schedule" | The form | 10 s |
| 26 | Input limits | Paste 501 letters into "Name" | The field stops at 500 | 3 s |
| 27 | Input limits | Choose "On chosen days of the week" in "Repeat" | Day boxes, Monday to Friday ticked | 2 s |
| 28 | Input limits | Click "Cancel" | The form closes | 2 s |
| 29 | Empty | Look | With none: "No schedules on this account." | 5 s |
| 30 | Error | Set up GATE-FAILING | "Network gate: Server errors" | 2 s |
| 31 | Error | Reload | A failure line in red; write the words | 30 s |
| 32 | Error | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 33 | Offline | Set up BROWSER-OFFLINE | Chrome is offline | 5 s |
| 34 | Offline | Reload | A failure line, the rest of the page still works | 30 s |
| 35 | Offline | Set up BROWSER-ONLINE | Chrome is online | 5 s |
| 36 | Refresh | Reload | The schedules are the same | 15 s |

### Pass

A schedule is made once, runs, pauses and is deleted only after the question.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word and the account.

### Reset

1. Delete "QA daily" and any copy with "Delete".
