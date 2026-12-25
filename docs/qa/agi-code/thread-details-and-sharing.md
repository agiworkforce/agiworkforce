# AGI Code: thread details, side chats, hand-off and sharing

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The details card at the right of a thread, waiting messages, banners above the box, side chats and subagents, grouping, moving and sharing a thread. Much of it needs things this stack does not have (a second machine, a tunnel, a pull request); those steps are BLOCKED and say why.

## Covers

- `dialog:agi-code/expanded-image`
- `dialog:agi-code/guest-share-controls`
- `dialog:agi-code/html-render`
- `dialog:agi-code/mcp-sign-in`
- `dialog:agi-code/thread-group`
- `dialog:agi-code/thread-handoff`
- `dialog:agi-code/thread-workspace`
- `menu:agi-code/thread-details-items`
- `menu:agi-code/thread-details-panel`
- `menu:agi-code/thread-link-picker`
- `menu:agi-code/thread-relationships-control`
- `menu:agi-code/thread-repository-sections`
- `panel:agi-code/global-voice-input-indicator`
- `panel:agi-code/guest-message-attachments`
- `panel:agi-code/handoff-request-card`
- `panel:agi-code/html-render-frame`
- `panel:agi-code/image-annotation-overlay`
- `panel:agi-code/link-request-card`
- `panel:agi-code/linked-thread-pane`
- `panel:agi-code/mcp-app-frame`
- `panel:agi-code/mcp-sign-in-action`
- `panel:agi-code/mcp-sign-in-card`
- `panel:agi-code/queued-runs-control`
- `panel:agi-code/read-aloud-bar`
- `panel:agi-code/read-aloud-button`
- `panel:agi-code/side-thread-pane`
- `panel:agi-code/snap-shot-attachment-details`
- `panel:agi-code/thread-activity-banners`
- `panel:agi-code/thread-automations-panel`
- `panel:agi-code/thread-context-chip`
- `panel:agi-code/thread-details-blocks`
- `panel:agi-code/thread-details-control`
- `panel:agi-code/thread-details-issue-rows`
- `panel:agi-code/thread-details-pr-row`
- `panel:agi-code/thread-details-tasks`
- `panel:agi-code/thread-details-usage`
- `panel:agi-code/thread-error-banner`
- `panel:agi-code/thread-find-bar`
- `panel:agi-code/thread-group-icon-editor`
- `panel:agi-code/thread-handoff-banner`
- `panel:agi-code/thread-lineage-workflow-row`
- `panel:agi-code/thread-name-link`
- `panel:agi-code/thread-popout-host`
- `panel:agi-code/thread-servers-panel`
- `panel:agi-code/thread-status-indicators`
- `panel:agi-code/thread-subagents-panel`
- `panel:agi-code/voice-input-error-pill`
- `panel:agi-code/voice-input-setup`
- `panel:agi-code/watched-pull-requests`

## Set up for this file

- Do AGI-SECOND before step 1 of every flow.
- Not yet read in code, so their words come from labels: the side chat panel controls, the drawing toolbar and the handle of a block when moved by keys. Where a word differs but the control works, the step is PASS; write the words you saw.

## Flow CODE-DET-01: Read and arrange the thread details card

Covers: `menu:agi-code/thread-details-panel`, `panel:agi-code/thread-details-control`, `menu:agi-code/thread-details-items`, `panel:agi-code/thread-details-blocks`, `panel:agi-code/thread-details-tasks`, `panel:agi-code/thread-details-usage`, `panel:agi-code/thread-details-pr-row`, `panel:agi-code/thread-details-issue-rows`, `panel:agi-code/watched-pull-requests`, `menu:agi-code/thread-repository-sections`, `panel:agi-code/thread-servers-panel`, `panel:agi-code/thread-status-indicators`, `panel:agi-code/thread-context-chip`, `panel:agi-code/thread-name-link`, `panel:agi-code/thread-automations-panel`, `menu:agi-code/thread-link-picker`, `panel:agi-code/thread-find-bar`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show the card with the machine name, "Local checkout", "Open in editor", "Add project script", the branch "main", and "Changes" "Uncommitted" with "+1 -0".

### Preconditions and visual anchors

- Start: a thread in "code" with one answered message, window 1280 by 800.
- State: the card is shown.
- Anchors: at the top right three small buttons; under them the card with the machine name, "Local checkout" and the branch.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Shift B | The card hides | 3 s |
| 2 | Press Command Shift B | The card comes back | 3 s |
| 3 | Click "Toggle thread details", the first of the three buttons at the top right | The card hides | 3 s |
| 4 | Click "Toggle thread details" | The card comes back | 3 s |
| 5 | Right-click an empty part of the card | A menu "Show in thread details" with ticks and, greyed out, "Reset to default". "Git actions", "Agent tasks", "Usage limits", "Context window" and "Machine load" are not ticked | 5 s |
| 6 | Click "Context window" | It is ticked and a block for the context shows in the card | 3 s |
| 7 | Press Escape | The menu closes | 2 s |
| 8 | Right-click an empty part of the card | The menu, with "Reset to default" now usable | 3 s |
| 9 | Click "Reset to default" | The context block leaves the card | 3 s |
| 10 | Press Escape | The menu closes | 2 s |
| 11 | Hover the row "Local checkout" | A grip at its left edge, named "Move Local checkout or worktree" | 3 s |
| 12 | Click the grip | The grip has a focus ring | 2 s |
| 13 | Press Space, the Down arrow, then Space | The row moves below the next one; write the order you see | 5 s |
| 14 | Right-click an empty part of the card | The menu | 3 s |
| 15 | Click "Context window" | A block for the context: a bar with "used" in percent, or a count of tokens where the model's size is not known. Not settled by code: write which shows | 5 s |
| 16 | Press Escape | The menu closes | 2 s |
| 17 | Press Command F | The bar "Find in thread" with "Previous match", "Next match" and "Close find" | 2 s |
| 18 | Type `short` | The letters stand in the field and a count of matches shows | 5 s |
| 19 | Click "Close find" | The bar is gone | 10 s |
| 20 | Look at the card | The rows "main" and "Changes", and no git button: "Git actions" is off until ticked | 5 s |
| 21 | Press Command J | A terminal opens in the project folder | 10 s |
| 22 | Type `python3 -m http.server 8765` | The words stand at the prompt | 2 s |
| 23 | Press Return | A row for the server in the card with "Stop localhost:8765" | 20 s |
| 24 | Click "Stop localhost:8765" | The server stops and the row goes | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 26 | Loading | Reload | Only the start screen with the logo | 20 s |
| 27 | Loading | Set up AGI-RESUME | The card fills | 30 s |
| 28 | Repeated press | Rapid-click "Toggle thread details" | After five presses the card is hidden; there is never a second card | 3 s |
| 29 | Repeated press | Click "Toggle thread details" | The card is back | 3 s |
| 30 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 31 | Session ends while idle | Click "Changes" | No new numbers or files load and the page stays | 30 s |
| 32 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 33 | Session ends mid-action | Hover the title of a block | A handle "Move " and the block's name | 3 s |
| 34 | Session ends mid-action | Set up AGI-SIGNOUT | The card stays with the last order; write whether a grip can still move a row | 30 s |
| 35 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 36 | Input limits | Resize the window to 800 by 600 | The card no longer stands beside the messages | 5 s |
| 37 | Input limits | Click "Toggle thread details" | The card opens over the thread | 3 s |
| 38 | Empty | Open a new thread | The card of the new thread has no "Changes" row while nothing is changed | 5 s |
| 39 | Error | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 40 | Error | Look at the card | The values stay as last read | 15 s |
| 41 | Offline | Click "Changes" | The changes panel opens with no files loaded | 10 s |
| 42 | Offline | Set up AGI-AGAIN | The card reads again | 60 s |
| 43 | Refresh | Reload | The blocks are in the order chosen | 20 s |

### Pass

The card showed true values, its menu and order were kept after a reload, and nothing was started by looking.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the order of the blocks.

### Reset

1. Click "Reset to default", make the window 1280 by 800, close the terminal.

## Flow CODE-DET-02: Queue a message, stop, and listen

Covers: `panel:agi-code/queued-runs-control`, `panel:agi-code/thread-activity-banners`, `panel:agi-code/thread-error-banner`, `panel:agi-code/read-aloud-button`, `panel:agi-code/read-aloud-bar`, `panel:agi-code/voice-input-setup`, `panel:agi-code/global-voice-input-indicator`, `panel:agi-code/voice-input-error-pill`, `panel:agi-code/thread-popout-host`

First run: to confirm

### Preconditions and visual anchors

- Start: a new thread in "code".
- State: nothing queued. No speech model downloaded.
- Anchors: the message box, the square stop button while working.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA long` | The words stand in the field | 2 s |
| 2 | Press Return | Numbered lines appear | 20 s |
| 3 | Type `QA short` | The words stand in the field | 2 s |
| 4 | Press Return | The box empties and "QA short" stands over "Steer · waiting to be read" | 5 s |
| 5 | Type `QA echo two` | The words stand in the field | 2 s |
| 6 | Press Command Return | A waiting row "QA echo two" above the box | 5 s |
| 7 | Click "Edit queued message" on the queued row | The words go into the box with "Editing in the composer" | 3 s |
| 8 | Click "Cancel" | The row is as before | 3 s |
| 9 | Look for "Send now" | A button "Send now" on the queued row, with help "Send into the current turn (" and the key | 3 s |
| 10 | Press Option Up arrow in the box | The words go into the box with "Editing in the composer" | 3 s |
| 11 | Click "Cancel" | The row is as before | 3 s |
| 12 | Click "Remove queued message" | The row "QA echo two" is gone | 3 s |
| 13 | Click the square | The lines stop | 10 s |
| 14 | Hover the last answer | The copy, fork and reply marks, and no "Read aloud": it is off until a voice is chosen | 2 s |
| 15 | Click the gear (Settings) | The Settings window | 5 s |
| 16 | Click "Voice" | The section "Read aloud" with "Speech provider" | 5 s |
| 17 | Click the list beside "Speech provider" | "Off" and "System voices" | 3 s |
| 18 | Click "System voices" | The list reads "System voices" | 3 s |
| 19 | Click "Back" | The thread again | 5 s |
| 20 | Hover the last answer | A button "Read aloud" beside the copy mark | 3 s |
| 21 | Click "Read aloud" | A bar "Reading aloud" above the box with "Pause reading", "Read-aloud speed" and "Stop reading", and the Mac speaks | 20 s |
| 22 | Click "Stop reading" | The bar is gone and the Mac is silent | 3 s |
| 23 | Click the microphone by the box | BLOCKED without a speech model: a dialog "Set up voice input" with "Download a speech model once.", a size in MB and "Download model". Do not press it. If Chrome asks for the microphone, stop and ask a person | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 25 | Loading | Type `QA short` | The words stand in the field | 2 s |
| 26 | Loading | Press Return | A notice "Not connected: message not sent"; the words stay in the box | 10 s |
| 27 | Loading | Set up AGI-RESUME | The bar goes and the words are still in the box; nothing was queued | 30 s |
| 28 | Loading | Clear the box | The field is empty | 2 s |
| 29 | Repeated press | Type `QA long` | The words stand in the box | 2 s |
| 30 | Repeated press | Press Return | Numbered lines start | 20 s |
| 31 | Repeated press | Type `QA echo once` | The words stand in the box | 2 s |
| 32 | Repeated press | Press Command Return | A waiting row "QA echo once" with "Send now" | 5 s |
| 33 | Repeated press | Rapid-click "Send now" | It is sent once; Terminal 1 prints one line for it | 30 s |
| 34 | Session ends while idle | Type `QA long` | The words stand in the box | 2 s |
| 35 | Session ends while idle | Press Return | Numbered lines start | 20 s |
| 36 | Session ends while idle | Type `QA short` | The words stand in the box | 2 s |
| 37 | Session ends while idle | Press Command Return | A waiting row "QA short" | 5 s |
| 38 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 39 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 40 | Session ends mid-action | Open the thread | "QA short" was run by the server after the long answer, once, and is answered in the thread | 90 s |
| 41 | Input limits | Press Command Return after each of five short messages during `QA long` | Two waiting rows and a button "Show all 5 queued" | 10 s |
| 42 | Input limits | Click "Show all 5 queued" | Five waiting rows and "Show fewer" | 3 s |
| 43 | Empty | Click the square | The running answer stops. Not settled by code: write whether the waiting rows are sent, stay or are held | 10 s |
| 44 | Empty | Open a new thread | No queue, no bar | 3 s |
| 45 | Error | Type `QA long` | The words stand in the box | 2 s |
| 46 | Error | Press Return | Numbered lines start | 20 s |
| 47 | Error | Press Control C in Terminal 1 | The answer ends with a red line in the thread | 90 s |
| 48 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 49 | Offline | Look at the thread | It stays as it was; the bar reads "is reconnecting" | 15 s |
| 50 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 51 | Offline | Run `node scripts/qa/model-server.mjs` in Terminal 1 | Terminal 1 says "Test model ready" | 30 s |
| 52 | Refresh | Reload | The thread is the same, with every message once | 20 s |

### Pass

A queued message was sent once or removed, Stop ended the turn, and reading aloud could always be stopped.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the last five lines of Terminal 1.

### Reset

1. Remove queued rows, "Stop reading", set "Speech provider" back to "Off", delete the test threads.

## Flow CODE-DET-03: Ask a side chat and follow subagents and related threads

Covers: `panel:agi-code/side-thread-pane`, `panel:agi-code/thread-subagents-panel`, `menu:agi-code/thread-relationships-control`, `panel:agi-code/thread-lineage-workflow-row`

First run: to confirm

### Preconditions and visual anchors

- Start: a thread with one answer.
- State: no side chat.
- Anchors: an answer in the transcript; the right panel is closed.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Drag over words of the answer | The small bar with "Ask in side chat" | 2 s |
| 2 | Click "Ask in side chat" | A right panel "Side chat" with its own box and "Add to chat", "Delete side chat", "Close side chat" | 5 s |
| 3 | Type `QA short` in that box | The words stand in the field | 2 s |
| 4 | Press Return | The answer comes in the panel, not in the main thread | 30 s |
| 5 | Click "Add to chat" | "Adds this side chat to the main thread's next message." and a chip in the main box; "Available after the first message." before that | 3 s |
| 6 | Click "Delete side chat" | A dialog "Delete side chat "" and its title, "This permanently clears its conversation history." | 5 s |
| 7 | Click "Cancel" | The side chat stays | 3 s |
| 8 | Click "Close side chat" | The panel closes | 3 s |
| 9 | Click "Fork from this response" under an answer | A new thread with the line "Forked from conversation"; the card lists the first thread with a greyed merge button ("Complete a run in this fork before merging it back") | 20 s |
| 10 | Type `QA short` | The words stand in the box | 2 s |
| 11 | Press Return | The answer arrives and the merge button can be used | 30 s |
| 12 | Click the merge button, named "Merge back to " and the first thread's title | The first thread opens with "Context merged back. Your next message will include it." | 10 s |
| 13 | Look for subagents | BLOCKED with the test model: "Subagents", "Stop subagent", "Stop entire workflow", "Stop workflow ", "Collapse " and "Expand " a phase, "Open in main view", "Back to subagents", "No subagents yet", "Could not load subagents" with "Retry" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 15 | Loading | Click the send button in a side chat | It waits and the bar reads "is reconnecting" | 10 s |
| 16 | Loading | Set up AGI-RESUME | One answer in the panel | 30 s |
| 17 | Repeated press | Rapid-click "Ask in side chat" | One side chat panel | 10 s |
| 18 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 19 | Session ends while idle | Type `QA short` into the side chat's box | The words stand in the box | 2 s |
| 20 | Session ends while idle | Press Return | A notice "Not connected: message not sent"; the words stay | 10 s |
| 21 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 22 | Session ends mid-action | Open the thread | The side chat and its words are there again | 20 s |
| 23 | Input limits | Type `QA echo <b> 😀 سلام` in the side chat | The words stand in the field | 2 s |
| 24 | Input limits | Press Return | The characters show as text | 30 s |
| 25 | Empty | Click "Delete side chat" | A question "Delete side chat" with the title, and "Confirm" | 2 s |
| 26 | Empty | Click "Confirm" | The side chat is gone | 5 s |
| 27 | Error | Press Control C in Terminal 1 | The test model is stopped | 2 s |
| 28 | Error | Type `QA short` into a side chat's box | The words stand in the box | 2 s |
| 29 | Error | Press Return | The failure shows in the panel only | 90 s |
| 30 | Offline | Drag over words of an answer | The small bar with "Ask in side chat" | 3 s |
| 31 | Offline | Click "Ask in side chat" | The side chat panel | 5 s |
| 32 | Offline | Type `QA short` | The words stand in its box | 2 s |
| 33 | Offline | Press Return | The answer arrives in the panel | 30 s |
| 34 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 35 | Offline | Click "Delete side chat" | A question "Delete side chat" with the title, and "Confirm" | 5 s |
| 36 | Offline | Click "Confirm" | A toast "Could not delete the side chat" | 20 s |
| 37 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 38 | Offline | Run `node scripts/qa/model-server.mjs` in Terminal 1 | It says "Test model ready" | 30 s |
| 39 | Refresh | Reload | Side chats and forks are still listed | 20 s |

### Pass

A side chat answered beside the thread without changing it, and was deleted only after the dialog.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the titles of the threads in the sidebar.

### Reset

1. Delete the side chat and the fork and the test threads.

## Flow CODE-DET-04: Group threads, move a thread, share it and answer requests

Covers: `dialog:agi-code/thread-group`, `panel:agi-code/thread-group-icon-editor`, `dialog:agi-code/thread-workspace`, `dialog:agi-code/thread-handoff`, `panel:agi-code/thread-handoff-banner`, `panel:agi-code/handoff-request-card`, `panel:agi-code/link-request-card`, `panel:agi-code/linked-thread-pane`, `dialog:agi-code/guest-share-controls`, `panel:agi-code/guest-message-attachments`, `dialog:agi-code/mcp-sign-in`, `panel:agi-code/mcp-sign-in-action`, `panel:agi-code/mcp-sign-in-card`, `dialog:agi-code/html-render`, `panel:agi-code/html-render-frame`, `panel:agi-code/mcp-app-frame`, `panel:agi-code/snap-shot-attachment-details`, `panel:agi-code/image-annotation-overlay`, `dialog:agi-code/expanded-image`

First run: to confirm

### Preconditions and visual anchors

- Start: two threads in "code".
- State: no group.
- Anchors: the thread rows in the sidebar.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the first thread row, holding Command | The row is marked as chosen | 2 s |
| 2 | Click the second thread row, holding Command | Both rows are marked | 2 s |
| 3 | Right-click one of them | A menu with "Add to group…" | 3 s |
| 4 | Click "Add to group…" | A dialog "Add to group" with "Group name", "Cancel", "Create group" and "Threads stay in their current lists." | 5 s |
| 5 | Type `QA group` | The words stand in the field | 2 s |
| 6 | Look at the button "Create group" | It can be clicked | 2 s |
| 7 | Click "Create group" | A group row "QA group" holds both | 10 s |
| 8 | Right-click the group | The group menu with "Edit group" | 2 s |
| 9 | Choose "Edit group" | A dialog "Edit group" with "Change the group's name, icon, and color.", "Name", "Preview" and "Save" | 5 s |
| 10 | Press Escape | The dialog closes and nothing changed | 2 s |
| 11 | Right-click the group | The group menu with "Ungroup threads" | 2 s |
| 12 | Choose "Ungroup threads" | A dialog "Ungroup threads" | 5 s |
| 13 | Click "Ungroup threads" in the dialog | The threads are single rows again | 10 s |
| 14 | Right-click a thread | "Organize" is in the menu | 2 s |
| 15 | Hover "Organize" | "Move to project…" | 3 s |
| 16 | Click "Move to project…" | A dialog "Move thread to project" with "The conversation stays with the thread. Files stay in their current folder.", "Destination project" with "No project", "Cancel" and a greyed-out "Move thread" | 5 s |
| 17 | Click "Cancel" | The thread stays in its project | 3 s |
| 18 | Drag `picture.png` onto the message box | A small picture stands in the box | 10 s |
| 19 | Click the small picture | A large view "Expanded image preview" with "Draw on image" and "Close image preview" | 5 s |
| 20 | Click "Draw on image" | A toolbar "Draw", "Arrow", "Text", "Erase", "Undo" and "Done" with colours | 5 s |
| 21 | Drag a line on the picture | A line on the picture and "Undo" usable | 2 s |
| 22 | Click "Undo" | The last line you drew is gone | 3 s |
| 23 | Click "Cancel drawing" | The picture is as before | 5 s |
| 24 | Click "Close image preview" | The view closes | 3 s |
| 25 | Press Command K | The list of commands | 2 s |
| 26 | Type `guest` | No line "Share with guest": guest links are off until turned on in Settings, "Labs" | 5 s |
| 27 | Press Escape | The list closes | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 29 | Loading | Click the first of two thread rows, holding Command | The first row is marked as chosen | 3 s |
| 30 | Loading | Click the second row, holding Command | Both rows are marked as chosen | 3 s |
| 31 | Loading | Right-click one of them | A menu with "Add to group…" | 3 s |
| 32 | Loading | Click "Add to group…" | The dialog "Add to group" | 5 s |
| 33 | Loading | Type `QA group` | The words stand in "Group name" | 2 s |
| 34 | Loading | Click "Create group" | A toast "Some threads could not be updated" that says the machine is not connected | 10 s |
| 35 | Loading | Set up AGI-RESUME | The bar goes and no group "QA group" is in the sidebar | 60 s |
| 36 | Repeated press | Click the first thread row, holding Command | The row is marked | 2 s |
| 37 | Repeated press | Click the second row, holding Command | Both rows are marked | 2 s |
| 38 | Repeated press | Right-click one of them | A menu with "Add to group…" | 3 s |
| 39 | Repeated press | Click "Add to group…" | The dialog "Add to group" | 5 s |
| 40 | Repeated press | Type `QA group` | The words stand in "Group name" | 2 s |
| 41 | Repeated press | Rapid-click "Create group" | One group "QA group" holds both threads | 10 s |
| 42 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 43 | Session ends while idle | Right-click the group | The group menu | 3 s |
| 44 | Session ends while idle | Click "Ungroup threads" | The dialog "Ungroup threads" | 5 s |
| 45 | Session ends while idle | Click "Ungroup threads" in the dialog | A toast "Some threads could not be updated" | 10 s |
| 46 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 47 | Session ends mid-action | Right-click the group | The group menu | 3 s |
| 48 | Session ends mid-action | Click "Edit group" | The dialog "Edit group" | 5 s |
| 49 | Session ends mid-action | Type `half` into "Name" | The letters stand in "Name" | 2 s |
| 50 | Session ends mid-action | Set up AGI-SIGNOUT | The dialog stays open | 30 s |
| 51 | Session ends mid-action | Click "Save" | A toast "Some threads could not be updated" and the old name stays in the sidebar | 10 s |
| 52 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 53 | Input limits | Right-click the group | "Edit group" is in the menu | 3 s |
| 54 | Input limits | Click "Edit group" | The dialog "Edit group" | 5 s |
| 55 | Input limits | Paste 300 letters `a` into "Name" | The field holds 80 | 5 s |
| 56 | Input limits | Click "Save" | The name is cut with dots in the sidebar | 10 s |
| 57 | Empty | Right-click a thread with no group | "Organize" is in the menu, with "Add to group…" under it | 3 s |
| 58 | Error | Right-click the group | The group menu | 3 s |
| 59 | Error | Click "Edit group" | The dialog "Edit group" | 5 s |
| 60 | Error | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 61 | Error | Click "Save" | A toast "Some threads could not be updated" that says the machine is not connected | 20 s |
| 62 | Offline | Press Escape | The old name is shown | 5 s |
| 63 | Offline | Set up AGI-AGAIN | "Edit group" saves again | 60 s |
| 64 | Refresh | Reload | The group and names are kept | 20 s |

### Pass

Grouping and editing were saved once, and every screen that needs another machine or a tunnel was not reachable.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the sidebar's rows.

### Reset

1. Ungroup, delete the test threads.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- A task list, pull requests, schedules or a second repository: "Tasks", "Collapse tasks, 1 of 2 completed", "Expand tasks, 1 of 2 completed", "All done", "Show 3 more", "Show less", "Merge", "Stop watching #", "Watching", "more in Linked items", "Manage scheduled tasks", "Edit ", "Run x now", "Pause x", "Resume x", "Choose a thread", "Search threads or projects...", "Searching…", "Search failed", "Retry", "No active threads found.", "No matching active threads on ", "Linked", "Thread, ", "Open thread ", "Not a Git repository", "Detached HEAD", "Loading repositories...", "No other repositories", "This thread has no repository worktrees yet.", "Remove from this thread", "Forward localhost:8765 to this machine", "Stop forwarding localhost:8765".
- States of a thread: "Waiting · ", "Running · ", "Stop", "Agent not responding to Stop", "Force stop", "Stopping...", "Force stopping...", "Dismiss error", "Copy request for admin", "This thread is in its own window", "Show window", "Bring back here", "Branch changed from", "Restore branch", "Restoring...", "Open approval", "Open question", "Resume", "Clear".
- Voice and speech: "Download a speech model once.", "Refresh microphones", "Choose a model", "Other models", "Download model", "Downloading…", "Cancel download", "Retry loading models", "Voice settings", "Start dictating", "Needs an admin to download", "Voice input failed", "Record again", "Retry transcription", "Open voice settings", "Dismiss voice input error", "Stop voice input", "Skip", "Could not read aloud".
- Subagents: "Subagents", "Stop subagent", "Stop entire workflow", "Stop workflow ", "Collapse ", "Expand ", "Open in main view", "Back to subagents", "No subagents yet", "Could not load subagents", "Disconnect agent session", "Previous agents".
- A second machine or a tunnel: "Continue on another machine", "Link one in Settings", "Machine to continue on", "Move to ", "Add project and move", "Link and move", "Not now", "This thread continues on ", "Keep it here", "Open on ", "Make it a normal thread", "Try again", "Choose machine…", "Review link…", "Paste the code", "Another address…", "Back", "Decline", "https://machine.tailnet.ts.net", "Enter code", "Connect to interact".
- With guest links turned on in Settings, "Labs": "Share with guest", "Create link", "Creating...", "Copy", "Copied", "Done", "Stop sharing", "Could not create a guest link.", "Send message from ", "Dismiss message from ".
- A server that needs sign-in, or a drawn page from a model: "Sign in to ", "Sign in", "Open sign-in page", "Copy link", "Cancel", "Don't ask again", "Don't ask to sign in to x again", "Turn off x for agents in AGI Code", "Open full screen", "Zoom in", "Zoom out", "Reset zoom", "Close", "Show app", "Exit full screen", "Copy snapshot", "View accessibility data", "No accessibility data", "Expanded video preview", "Close video preview", "This image could not be loaded.", "Image unavailable. The file may have been moved or deleted.", "Next media", "Previous media", "Change project folder", "Choose folder", "Continue without project", "Check again", "Checking…", "Current folder", "No project".
- Other words: "No active threads on", ". Threads on other environments can't be linked here.", "Show fewer", "Text label", "Drawing tool", "Cancel editing queued message", "Automation", "Remove icon". Also "Choose what to show" (only when every block of the card is off) and "Merge back to source conversation" (when the first thread has no title yet).
