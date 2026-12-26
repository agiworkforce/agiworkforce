# AGI Code: the message box

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Writing and sending, stopping, waiting messages, files and secrets, the model, effort and permission menus, commands, mentions, stash and dictation. What the agent answers is in `agi-code/thread-timeline.md`; branch and worktree are in `agi-code/projects-and-new-thread.md`.

## Covers

- `dialog:agi-code/add-secret`
- `dialog:agi-code/composer-attachment-strip`
- `menu:agi-code/composer-code-block-language-picker`
- `menu:agi-code/composer-command`
- `menu:agi-code/composer-footer-controls`
- `menu:agi-code/composer-model-effort`
- `menu:agi-code/composer-pending-approval-actions`
- `menu:agi-code/composer-stash`
- `panel:agi-code/chat-composer`
- `panel:agi-code/composer-banner-stack`
- `panel:agi-code/composer-controls-bar`
- `panel:agi-code/composer-feedback`
- `panel:agi-code/composer-held-send-banner`
- `panel:agi-code/composer-pending-user-input-panel`
- `panel:agi-code/composer-primary-actions`
- `panel:agi-code/composer-prompt-editor-tiptap`
- `panel:agi-code/composer-speech-button`
- `panel:agi-code/composer-stash-badge`
- `panel:agi-code/composer-usage-limits`
- `panel:agi-code/context-chip-parts`
- `panel:agi-code/draft-hero-headline`
- `panel:agi-code/model-list-row`
- `panel:agi-code/model-picker-content`
- `panel:agi-code/model-picker-sidebar`
- `panel:agi-code/pasted-secret-chips`
- `panel:agi-code/provider-status-banner`
- `panel:agi-code/use-system-composer-banners`
- `shortcut:agi-code/composer-branch`
- `shortcut:agi-code/composer-cycle-host`
- `shortcut:agi-code/composer-decrease-effort`
- `shortcut:agi-code/composer-dictation`
- `shortcut:agi-code/composer-effort`
- `shortcut:agi-code/composer-host`
- `shortcut:agi-code/composer-increase-effort`
- `shortcut:agi-code/composer-mode`
- `shortcut:agi-code/composer-previous-worktree`
- `shortcut:agi-code/composer-send-alternate`
- `shortcut:agi-code/composer-send-and-new-thread`
- `shortcut:agi-code/composer-send-and-next-thread`
- `shortcut:agi-code/composer-send-background`
- `shortcut:agi-code/composer-stash`
- `shortcut:agi-code/composer-workspace`
- `shortcut:agi-code/model-picker-jump-1`
- `shortcut:agi-code/model-picker-jump-2`
- `shortcut:agi-code/model-picker-jump-3`
- `shortcut:agi-code/model-picker-jump-4`
- `shortcut:agi-code/model-picker-jump-5`
- `shortcut:agi-code/model-picker-jump-6`
- `shortcut:agi-code/model-picker-jump-7`
- `shortcut:agi-code/model-picker-jump-8`
- `shortcut:agi-code/model-picker-jump-9`
- `shortcut:agi-code/model-picker-next-provider`
- `shortcut:agi-code/model-picker-previous-provider`
- `shortcut:agi-code/model-picker-toggle`

## Set up for this file

- The folder of "code" is already trusted (AGI-PROJECT). Do AGI-SECOND before step 1 of every flow.
- While the server is paused or stopped, or this browser is signed out, a send is refused with "Not connected: message not sent" and the words stay.
- The permission list is the agent's own: "Plan", "Ask first", "Edit and run".
- Not yet read in code, so their words come from labels: the model list, the "@", "/" and "$" lists, the stash list and the code language list. Where a word differs but the control works, the step is PASS; write the words you saw.

## Flow CODE-COMP-01: Write, send, stop and queue a message

Covers: `panel:agi-code/chat-composer`, `panel:agi-code/composer-prompt-editor-tiptap`, `panel:agi-code/composer-primary-actions`, `panel:agi-code/composer-held-send-banner`, `panel:agi-code/composer-feedback`, `panel:agi-code/composer-banner-stack`, `shortcut:agi-code/composer-send-alternate`, `shortcut:agi-code/composer-send-and-new-thread`, `shortcut:agi-code/composer-send-and-next-thread`, `shortcut:agi-code/composer-send-background`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show the empty box with "Ask anything. @ files, $ skills, / commands", a typed message with a blue arrow, and the square stop button while the agent works.

### Preconditions and visual anchors

- Start: a new thread in "code" (pencil at the top of the sidebar), model `agi-test-model`, permission "Ask first".
- State: the box is empty, no thread is running.
- Anchors: the message box with "Ask anything. @ files, $ skills, / commands"; a paperclip at its bottom left; at the bottom right the model name with "Local", a lock with "Ask first", a microphone and a round arrow button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the message box | The text cursor blinks in it | 2 s |
| 2 | Type `QA short` | The words are in the box and the arrow turns blue | 2 s |
| 3 | Press Shift Return | A new empty line in the box; nothing was sent | 2 s |
| 4 | Press Delete | The cursor is back after "QA short" | 2 s |
| 5 | Press Return | The box empties, "QA short" stands at the right of the transcript and its thread row is in the sidebar | 20 s |
| 6 | Wait 15 s | "Short answer from the test model." and Terminal 1 printed one numbered line for it | 30 s |
| 7 | Type `QA long` | The words are in the box | 2 s |
| 8 | Press Return | Numbered lines appear and the round button is a square ("Stop generation") | 15 s |
| 9 | Type `QA short` | The words are in the box and a round button "Steer message" stands beside the square | 3 s |
| 10 | Press Return | The box empties and "QA short" stands in the transcript over "Steer · waiting to be read" | 5 s |
| 11 | Type `QA echo two` | The words stand in the box | 2 s |
| 12 | Press Command Return | The box empties and a waiting row "QA echo two" with "Send now" shows above the box | 5 s |
| 13 | Type `x` | The words stand in the box | 2 s |
| 14 | Hover the round send button | "Click to steer, Command-click to queue" | 3 s |
| 15 | Clear the message box | The square is the only round button | 2 s |
| 16 | Click the square ("Stop generation") | "Stopping…", then the lines stop, the text so far stays and a line "You stopped after" and a time shows | 20 s |
| 17 | Type `QA wait` | The words stand in the field | 2 s |
| 18 | Press Return | The round button is the square and no answer shows yet | 3 s |
| 19 | Press Escape | The turn stops and a line "You stopped after" and a time shows, with no answer | 8 s |
| 20 | Click the pencil ("New thread") at the top of the sidebar | An empty new thread page | 5 s |
| 21 | Type `QA short` | The words stand in the box | 2 s |
| 22 | Press Command Return | The message is sent in the background: an empty new thread page stays and a new row appears in the sidebar | 15 s |
| 23 | Click the first thread's row | The first thread | 5 s |
| 24 | Type `QA short` | The words stand in the box | 2 s |
| 25 | Press Command Option Return | The message is sent and an empty new thread page opens | 15 s |
| 26 | Look at the empty box | The grey words are "Ask anything. @ files, $ skills, / commands" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 28 | Loading | Type `QA short` | The words stand in the field | 2 s |
| 29 | Loading | Press Return | A notice "Not connected: message not sent" with "Reconnecting to the environment. Try again once it is connected."; the words stay in the box | 10 s |
| 30 | Loading | Set up AGI-RESUME | The bar goes, "QA short" is still in the box and Terminal 1 has printed no new line | 60 s |
| 31 | Loading | Press Return | The message is sent and answered once | 30 s |
| 32 | Repeated press | Type `QA echo once` | The words stand in the field | 2 s |
| 33 | Repeated press | Rapid-click the arrow button | "QA echo once" stands once and no second message is sent. Not settled by code: the stop square takes the arrow's place under the pointer; write whether the later clicks stopped the answer | 30 s |
| 34 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 35 | Session ends while idle | Type `QA short` in the first tab | The words stand in the field | 2 s |
| 36 | Session ends while idle | Press Return | A notice "Not connected: message not sent"; the words stay in the box | 10 s |
| 37 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page | 30 s |
| 38 | Session ends mid-action | Click that thread in the sidebar | The thread opens with "QA short" still in the box | 10 s |
| 39 | Session ends mid-action | Clear the box | The field is empty | 2 s |
| 40 | Session ends mid-action | Type `half a thought` | The words stand in the field | 2 s |
| 41 | Session ends mid-action | Set up AGI-SIGNOUT | The bar reads "This browser was signed out" and "half a thought" stays in the box | 30 s |
| 42 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 43 | Session ends mid-action | Open the same thread | "half a thought" is still in the box | 20 s |
| 44 | Input limits | Clear the box | The field is empty | 2 s |
| 45 | Input limits | Type spaces only | The words stand in the field | 2 s |
| 46 | Input limits | Press Return | Nothing is sent | 3 s |
| 47 | Input limits | Clear the box | The field is empty | 2 s |
| 48 | Input limits | Type `QA echo <b>7 😀 سلام` | The words stand in the field | 2 s |
| 49 | Input limits | Press Return | The answer is `<b>7 😀 سلام`, shown as text | 30 s |
| 50 | Input limits | Run `head -c 120001 /dev/zero \| tr '\\0' a \| pbcopy` | Terminal is ready for the next command | 10 s |
| 51 | Input limits | Paste into the box | A file card "pasted-text.txt" stands in the box, not the letters | 10 s |
| 52 | Input limits | Click "Remove pasted-text.txt", the x on the card | The card is gone and the box is empty | 3 s |
| 53 | Empty | Open a new thread | Only the grey words and the dimmed arrow | 3 s |
| 54 | Error | Clear the box | The field is empty | 2 s |
| 55 | Error | Type `QA error` | The words stand in the field | 2 s |
| 56 | Error | Press Return | A red line in the thread says why the turn failed; your message stays and the box can be used | 90 s |
| 57 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 58 | Offline | Type `Kept while offline` | The words stand in the field | 2 s |
| 59 | Offline | Press Return | A notice "Not connected: message not sent"; the words stay in the box | 10 s |
| 60 | Offline | Set up AGI-AGAIN | The bar goes by itself and "Kept while offline" is still in the box | 60 s |
| 61 | Offline | Press Return | The message is sent once | 30 s |
| 62 | Refresh | Type `Draft text` | The words stand in the field | 2 s |
| 63 | Refresh | Reload | "Draft text" is in the box again | 20 s |

### Pass

Every message was sent once or stayed in the box, Stop kept the text so far, and no words were lost by a lost session, a stop of the server or a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the last five lines of Terminal 1.

### Reset

1. Clear the box, delete the test threads (right-click the row, "Delete", confirm), and close private windows.

## Flow CODE-COMP-02: Attach files and paste a key

Covers: `dialog:agi-code/composer-attachment-strip`, `dialog:agi-code/add-secret`, `panel:agi-code/pasted-secret-chips`, `menu:agi-code/composer-code-block-language-picker`, `panel:agi-code/context-chip-parts`

First run: to confirm

### Preconditions and visual anchors

- Start: a new thread in "code". The README's test files exist in `~/agi-qa-files`.
- State: no attachment in the box.
- Anchors: the paperclip at the bottom left of the box; the empty box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the paperclip | A menu with "Files…" and "Secret…"; the paperclip's words are "Attach files or a secret" | 3 s |
| 2 | Click "Files…" | The file window of the computer | 3 s |
| 3 | Choose `notes.txt` | A card "notes.txt" in the box; with the pointer on it, "Preview notes.txt" and "Remove notes.txt" | 10 s |
| 4 | Click the card | A preview with "The code word is VELA-74." | 5 s |
| 5 | Press Escape | The preview closes and the card stays | 3 s |
| 6 | Click the x ("Remove notes.txt") | The card is gone | 2 s |
| 7 | Drag `picture.png` onto the message box | While held, "Drop files to attach"; then a small picture | 10 s |
| 8 | Click the small picture | A large view with "Close image preview" | 5 s |
| 9 | Press Escape | The large view closes | 3 s |
| 10 | Type `QA files` | The words stand in the field | 2 s |
| 11 | Press Return | The answer starts "I received 1 pictures" | 30 s |
| 12 | Click the paperclip | The menu with "Secret…" | 3 s |
| 13 | Click "Secret…" | A dialog "Add a secret" with "Value" (grey "Paste the secret"), then "Name" (grey "API_KEY"), "Cancel" and a greyed-out "Add to message" | 5 s |
| 14 | Click "Add to message" | The button is greyed out and nothing happens | 2 s |
| 15 | Type `my key` in "Name" | "Use letters, digits and underscores, starting with a letter or underscore." | 3 s |
| 16 | Click "Cancel" | The dialog closes and the box is unchanged | 3 s |
| 17 | Paste `sk-proj-QA000000000000000000000000000000000000000000000000` into the box | The text stands in the box and a button "Secure key" shows in the row under it; this key is not real | 5 s |
| 18 | Click the key's chip above the box | "Key name", the key as dots with its last four characters, "Show " and the name, "Remove" and "Paste as is" | 3 s |
| 19 | Click "Paste as is" | "The full key will appear in your draft and chat history if you send it." with "Cancel" and "Paste as is" | 3 s |
| 20 | Click "Paste as is" again | "Secure key" is gone and the text stays in the box; do not send it | 3 s |
| 21 | Clear the box | The field is empty | 2 s |
| 22 | Type three backquotes and `js` | The words stand in the field | 2 s |
| 23 | Press Return in the box | A code block with "Code language: " and its language | 5 s |
| 24 | Click "Code language: " | A list with "Search languages" | 3 s |
| 25 | Type `zzz` | "No matching languages." | 3 s |
| 26 | Press Escape | The list closes | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 28 | Loading | Drag `notes.txt` onto the box | A card "notes.txt" appears in the box | 10 s |
| 29 | Loading | Press Return | A notice "Not connected: message not sent"; the card stays | 10 s |
| 30 | Loading | Set up AGI-RESUME | The card is whole | 30 s |
| 31 | Repeated press | Drag `items.csv` on | A card "items.csv" in the box | 5 s |
| 32 | Repeated press | Type `QA files` | The words stand in the field | 2 s |
| 33 | Repeated press | Rapid-click the arrow | One message with one "items.csv". Not settled by code: write whether the later clicks stopped the answer | 30 s |
| 34 | Session ends while idle | Drag `notes.txt` on | A card "notes.txt" in the box | 5 s |
| 35 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 36 | Session ends while idle | Press Return | A notice "Not connected: message not sent"; the card stays | 10 s |
| 37 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 38 | Session ends mid-action | Click the thread in the sidebar | The card "notes.txt" is in the box again | 20 s |
| 39 | Input limits | Drag `too-large.txt` (27 MB) onto the box | A card "too-large.txt" and no refusal, because the limit for a file is 50 MB | 30 s |
| 40 | Input limits | Click "Remove too-large.txt" | The card is gone | 3 s |
| 41 | Input limits | Run `mkfile 51m ~/agi-qa-files/huge.txt` | Terminal is ready for the next command | 30 s |
| 42 | Input limits | Drag `huge.txt` | A red line above the box: "'huge.txt' exceeds the 50 MB attachment limit." and no card | 30 s |
| 43 | Input limits | Drag `empty.txt` onto the box | "'empty.txt' is empty or could not be read." and no card | 10 s |
| 44 | Input limits | Run `mkdir -p ~/agi-qa-files/many && for i in $(seq 1 101); do echo x > ~/agi-qa-files/many/$i.txt; done` | Terminal is ready for the next command | 10 s |
| 45 | Input limits | Drag all 101 files of `many` onto the box | "You can attach up to 100 files per message." and 100 cards | 60 s |
| 46 | Empty | Click the x of every card | Only the grey words are left in the box | 120 s |
| 47 | Error | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 48 | Error | Drag `notes.txt` onto the box | The card shows that it failed, with "Retry upload for notes.txt" | 30 s |
| 49 | Offline | Click "Retry upload for notes.txt" | It fails again; the card stays | 30 s |
| 50 | Offline | Set up AGI-AGAIN | The bar goes and the card becomes whole by itself: a failed upload is tried again on reconnection | 60 s |
| 51 | Refresh | Reload | The card "notes.txt" is in the box again, whole | 20 s |

### Pass

Files were attached, previewed, removed and sent once; a refused file was named with its reason; a secret was never sent.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the name of the file.

### Reset

1. Remove every card, move `~/agi-qa-files/huge.txt` to the Trash, delete the test threads.

## Flow CODE-COMP-03: Choose the model, effort and permission, and answer an approval

Covers: `menu:agi-code/composer-model-effort`, `menu:agi-code/composer-footer-controls`, `panel:agi-code/composer-controls-bar`, `panel:agi-code/model-picker-content`, `panel:agi-code/model-picker-sidebar`, `panel:agi-code/model-list-row`, `menu:agi-code/composer-pending-approval-actions`, `panel:agi-code/composer-pending-user-input-panel`, `panel:agi-code/provider-status-banner`, `panel:agi-code/use-system-composer-banners`, `panel:agi-code/composer-usage-limits`, `shortcut:agi-code/model-picker-toggle`, `shortcut:agi-code/model-picker-next-provider`, `shortcut:agi-code/model-picker-previous-provider`, `shortcut:agi-code/model-picker-jump-1`, `shortcut:agi-code/model-picker-jump-2`, `shortcut:agi-code/model-picker-jump-3`, `shortcut:agi-code/model-picker-jump-4`, `shortcut:agi-code/model-picker-jump-5`, `shortcut:agi-code/model-picker-jump-6`, `shortcut:agi-code/model-picker-jump-7`, `shortcut:agi-code/model-picker-jump-8`, `shortcut:agi-code/model-picker-jump-9`, `shortcut:agi-code/composer-decrease-effort`, `shortcut:agi-code/composer-increase-effort`, `shortcut:agi-code/composer-effort`, `shortcut:agi-code/composer-mode`, `shortcut:agi-code/composer-host`, `shortcut:agi-code/composer-cycle-host`, `shortcut:agi-code/composer-branch`, `shortcut:agi-code/composer-previous-worktree`, `shortcut:agi-code/composer-workspace`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show the model list with "Search models...", "agi-test-model" style row with a tick, "Local" and a star, the question card and the approval card with "Decline", "Approve" and "...".

### Preconditions and visual anchors

- Start: a new thread in "code".
- State: permission "Ask first". The model is `agi-test-model` "Local".
- Anchors: at the bottom right of the box the model name with "Local" and the lock "Ask first".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the model name | A list: at the left a star ("Favorites"), the AGI mark and a plus ("Add agent"); "Search models..." and the model with a tick and "Local" | 3 s |
| 2 | Type `zzzz` | "No models found" | 3 s |
| 3 | Clear "Search models..." | The model is listed again | 3 s |
| 4 | Click the star at the end of the model row ("Add to favorites") | It is filled; "Remove from favorites" is its help | 3 s |
| 5 | Click the star at the left ("Favorites") | The model is listed; with none "No favorites yet" | 3 s |
| 6 | Press Command Shift Down | The mark in the left column moves to the next entry | 3 s |
| 7 | Press Command Shift Up | The mark moves back | 3 s |
| 8 | Press Escape | The list closes | 2 s |
| 9 | Press Command Shift M | The model list opens | 3 s |
| 10 | Press Escape | The list closes | 2 s |
| 11 | Press Command Shift E | No effort list is offered for this model; a key for one level up or down (Control Shift , and Control Shift .) changes nothing | 3 s |
| 12 | Click "Ask first" | A list: "Plan" ("Reads and plans. Changes nothing."), "Ask first" ("Asks before each edit or command.") with a tick, and "Edit and run" ("Edits files and runs safe commands without asking. A second model checks other ordinary commands and lets them run, stops them or asks you, and it can be wrong. It sees the command, not the files a build or test runs, and the agent may have written those. With a local model you are asked instead. Asks before everything else, git hook and MCP changes included."). No "Bypass permissions" | 3 s |
| 13 | Click "Edit and run" | The button reads "Edit and run" at once | 5 s |
| 14 | Click "Edit and run" | The list, with a tick at "Edit and run" | 3 s |
| 15 | Click "Ask first" | The button reads "Ask first" | 3 s |
| 16 | Press Command Shift A | The permission list opens ("Permissions: Ask first") | 3 s |
| 17 | Press Escape | The list closes | 2 s |
| 18 | Type `QA tool write_file {"path":"a.txt","content":"hi"}` | The words stand in the field | 2 s |
| 19 | Press Return | A card "Write a.txt?" with the line, "Decline", a blue "Approve", a "..." button ("More approval options"); the box says "Send a message to decline and redirect the agent" | 30 s |
| 20 | Click "..." | "Always allow this session" and "Cancel" | 3 s |
| 21 | Press Escape | The menu is closed and the card stays | 2 s |
| 22 | Click "Approve" | The card is gone, `a.txt` is written and the turn ends | 30 s |
| 23 | Type `QA question` | The words stand in the box | 2 s |
| 24 | Press Return | A card "The agent asks", "Colour", "1/2", "Which colour do you want?" with "Red", "Blue" and "Green", and "Never enter a password or a key here." | 30 s |
| 25 | Click "Blue" | The card goes on to "2/2" and "How many do you want?" with "One" and "Two" | 5 s |
| 26 | Click "Two" | The card is gone by itself and the answer ends "The questions are done." | 30 s |
| 27 | Press Command Shift H | Nothing happens with one machine | 3 s |
| 28 | Press Command Shift X | The checkout choice changes only on a new thread page; here nothing changes | 3 s |
| 29 | Press Command Shift G | The branch list opens | 3 s |
| 30 | Press Escape | The list closes | 2 s |
| 31 | Press Command Shift L | Nothing changes: there is no earlier worktree | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 33 | Loading | Click the model name | The list opens with "agi-test-model" in it | 10 s |
| 34 | Loading | Press Escape | The list closes | 2 s |
| 35 | Loading | Set up AGI-RESUME | The list is complete | 30 s |
| 36 | Repeated press | Type the same tool line with `b.txt` | The words stand in the field | 2 s |
| 37 | Repeated press | Press Return | A card "Write b.txt?" with "Approve" | 30 s |
| 38 | Repeated press | Rapid-click "Approve" | The file is written once; no second approval appears for it | 30 s |
| 39 | Session ends while idle | Type the same tool line with `c.txt` | The words stand in the field | 2 s |
| 40 | Session ends while idle | Press Return | A card "Write c.txt?" | 30 s |
| 41 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 42 | Session ends while idle | Click "Approve" | Nothing is written: `ls ~/agi-qa-files/code` has no `c.txt` | 30 s |
| 43 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 44 | Session ends mid-action | Click the thread in the sidebar | The card "Write c.txt?" is still waiting | 20 s |
| 45 | Session ends mid-action | Click "Decline" | The card is gone and `c.txt` is not written | 20 s |
| 46 | Input limits | Open the model list | The model list | 5 s |
| 47 | Input limits | Paste 500 letters `a` | "No models found" and the list does not grow sideways | 5 s |
| 48 | Input limits | Press Escape | The list closes | 2 s |
| 49 | Input limits | Type `QA question` | The words stand in the box | 2 s |
| 50 | Input limits | Press Return | The card "Which colour do you want?" | 30 s |
| 51 | Input limits | Type `<b> 😀` | The characters stand in the box as your own answer | 2 s |
| 52 | Input limits | Click "Next question" | "2/2" and "How many do you want?" | 5 s |
| 53 | Input limits | Click "Two" | The turn ends and your answer is shown as the characters `<b> 😀` | 30 s |
| 54 | Empty | Click "Favorites" with no favorite | "No favorites yet" | 3 s |
| 55 | Error | Press Control C in Terminal 1 | The test model is stopped | 5 s |
| 56 | Error | Type `QA short` | The words stand in the box | 2 s |
| 57 | Error | Press Return | A red line in the thread says the model could not answer; no other model answers in its place | 90 s |
| 58 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 59 | Offline | Click the lock | The list opens with "Ask first" ticked | 15 s |
| 60 | Offline | Press Escape | The list closes | 2 s |
| 61 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 62 | Offline | Run `node scripts/qa/model-server.mjs` again in Terminal 1 | Terminal 1 says "Test model ready" | 60 s |
| 63 | Refresh | Reload | The same model and "Ask first" | 20 s |

### Pass

The model and permission shown were the ones used, "Full access" asked first, and nothing was written without "Approve".

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add `ls ~/agi-qa-files/code`.

### Reset

1. Choose "Ask first", remove the favorite, run `git -C ~/agi-qa-files/code clean -n` and move the listed test files to the Trash.

## Flow CODE-COMP-04: Use commands, mentions, the stash and voice

Covers: `menu:agi-code/composer-command`, `panel:agi-code/composer-stash-badge`, `menu:agi-code/composer-stash`, `shortcut:agi-code/composer-stash`, `panel:agi-code/composer-speech-button`, `shortcut:agi-code/composer-dictation`, `panel:agi-code/draft-hero-headline`

First run: to confirm

### Preconditions and visual anchors

- Start: a new thread in "code".
- State: nothing stashed.
- Anchors: "What should we build in code?" above the box; the microphone at the right of the lock.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the project name "code" in the question | A list with "Search projects", "No project" and "Add project" | 3 s |
| 2 | Type `zzz` | "No matching projects." | 3 s |
| 3 | Press Escape | The list closes | 2 s |
| 4 | Type `@hello` | A list above the box with "hello.txt" | 5 s |
| 5 | Press Return | "hello.txt" stands in the box as a chip; hovering it says "Show details" | 3 s |
| 6 | Clear the box | The field is empty | 2 s |
| 7 | Type `@zzzz` | "No matching files or folders." | 5 s |
| 8 | Clear the box | The field is empty | 2 s |
| 9 | Type `/` | A list of commands, each with a source such as "App" or "System" | 5 s |
| 10 | Clear the box | The field is empty | 2 s |
| 11 | Type `$zzzz` | "No skills found. Try / to browse provider commands." | 5 s |
| 12 | Clear the box | The field is empty | 2 s |
| 13 | Type `keep this` | The words stand in the field | 2 s |
| 14 | Press Command S | The box empties and a mark "Stash" shows ("Stashed prompts: 1. Open stash.") | 3 s |
| 15 | Click the mark | "Stashed prompts" with "Restore stashed prompt: keep this", "Delete stashed prompt" and "Close stash" | 3 s |
| 16 | Click "Restore stashed prompt: keep this" | "keep this" is in the box and the mark is gone | 3 s |
| 17 | Press Command S | The box empties and the mark shows again | 3 s |
| 18 | Click the mark | "Stashed prompts" with "Delete stashed prompt" | 3 s |
| 19 | Click "Delete stashed prompt" | The list reads "Nothing stashed yet." | 3 s |
| 20 | Press Escape | The list closes | 2 s |
| 21 | Click the microphone ("Start voice input") | BLOCKED without a speech model: "Set up voice input" opens. Do not press "Download model" without permission | 5 s |
| 22 | Press Command Shift D | BLOCKED without a speech model: the same setup box. "Skip" closes it | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 24 | Loading | Type `@hel` in a cleared box | "Searching workspace files..." stays | 10 s |
| 25 | Loading | Set up AGI-RESUME | The list fills | 30 s |
| 26 | Repeated press | Clear the box | The field is empty | 2 s |
| 27 | Repeated press | Type `x` | The letter stands in the box | 2 s |
| 28 | Repeated press | Press Command S five times fast | The presses stash and restore in turn; after the fifth, the box is empty and the mark reads "Stashed prompts: 1. Open stash." | 5 s |
| 29 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 30 | Session ends while idle | Type `@h` in the first tab | No list of files shows; the bar still reads "This browser was signed out" | 30 s |
| 31 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 32 | Session ends mid-action | Clear the box | The field is empty | 2 s |
| 33 | Session ends mid-action | Type `half` | The words stand in the field | 2 s |
| 34 | Session ends mid-action | Press Command S | The box empties and the stash mark shows | 3 s |
| 35 | Session ends mid-action | Set up AGI-SIGNOUT | The bar reads "This browser was signed out" and the mark stays | 30 s |
| 36 | Input limits | Set up AGI-SIGNIN | The app opens at its first page | 5 s |
| 37 | Input limits | Click the thread in the sidebar | The stash mark is still there, so the stash stayed in this browser | 10 s |
| 38 | Input limits | Type `@` | The list of files | 5 s |
| 39 | Input limits | Paste 500 letters `a` | "No matching files or folders." and the box does not widen | 5 s |
| 40 | Input limits | Clear the box | The field is empty | 2 s |
| 41 | Input limits | Type `<b> 😀 سلام` | The words stand in the field | 2 s |
| 42 | Input limits | Press Command S | The box empties and the mark counts one more | 3 s |
| 43 | Input limits | Click the mark | The same characters shown as text | 3 s |
| 44 | Empty | Click "Delete stashed prompt" on every row | "Nothing stashed yet." and "Press ", the key, " with a prompt in the composer to stash it." | 10 s |
| 45 | Error | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 46 | Error | Type `@hel` | No list of files and no error page; the bar stays | 15 s |
| 47 | Offline | Type `offline text` | The words stand in the box | 2 s |
| 48 | Offline | Press Command S | The box empties and the stash mark shows | 5 s |
| 49 | Offline | Set up AGI-AGAIN | The list of files works again | 60 s |
| 50 | Refresh | Reload | The stashed prompts are still there | 20 s |

### Pass

Mentions and stash kept the exact text, and voice did not start a download without a person.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add what stood in the box.

### Reset

1. Delete every stashed prompt, clear the box and delete the test threads.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- Other states of the box show these grey words: "Ask anything...", "Send feedback to decline this request", "Send a message to decline and redirect the agent", "Type your answer", "Type your own answer, or leave this blank to use the selected option", "Choose an option above", "Choose a project above to start a thread", "Turn on an agent in Settings to send a message".
- No working agent: "No agent available", "Open agent settings". A long thread: "Compact 10k tokens of history before sending". Other: "Switch to" a model, "Expand composer", "Use suggested prompt" with "⇥ Tab", "Previous question", "Previous", a banner with "Dismiss warning" and "Notice details".
- A sound file: "Play " and its name on the card. More than one key: "Secure all (" and a number, "Rename", "Replace existing". A message that is too long to be sent as a file: "Prompt is 1 character over the 120,000-character limit."
- An agent that is not ready or a cloud model: "Set up ", "Open agent setup", "Provider settings", "Refresh", "Refreshing...", "Dismiss x setup", "Dismiss x provider error", "Dismiss x provider warning", "Dismiss x provider ready", "Dismiss x provider disabled", "Manage usage". A second machine: "Disconnect server", "Hide this server's threads. Switch it on again in Environments.".
- Other words around the box: "Folder…" (desktop app), "/skill:", "Repo", "Project", "Personal", "Agent" beside a command, "Dismiss question without answering", "Cancel download", "Agent settings" in the model list, "Refresh x provider status".
