# Composer of a new chat

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-25

The message box on the page of a new chat: write, send, stop, attach files, choose the model, use the tools menu.
Queued messages, long pastes, dictation, picture and video modes are in `chat/composer-drafts-queue-and-files.md`.

## Covers

- `web:/chat`
- `panel:web/chat-composer-new`
- `panel:web/composer-input`
- `panel:web/send-button`
- `panel:web/attachment-preview`
- `panel:web/model-picker-chrome`
- `menu:web/composer-plus`
- `sheet:web/composer-footer`
- `shortcut:web/composer-send`
- `shortcut:web/composer-new-line`
- `shortcut:web/composer-stop`
- `shortcut:web/composer-edit-last`
- `shortcut:web/composer-add-files`
- `shortcut:web/composer-toggle-dictation`
- `shortcut:web/composer-follow-up-invert`
- `shortcut:web/focus-composer`
- `shortcut:web/select-model`

## Flow CHAT-COMPOSER-01: Write, send and stop a message

Covers: `web:/chat`, `panel:web/composer-input`, `panel:web/send-button`, `shortcut:web/composer-send`,
`shortcut:web/composer-new-line`, `shortcut:web/composer-stop`, `shortcut:web/composer-edit-last`,
`shortcut:web/focus-composer`, `shortcut:web/composer-follow-up-invert`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: "Send with Enter" is on in Settings, General. The message box is empty.
- Anchors: a greeting in the middle of the page; under it the message box ("Message input") with the grey words "Ask
  anything. Type / for commands"; inside it at the bottom left a plus ("More composer options"); at the bottom right, from
  left to right, the model name, a microphone ("Start voice input") and a round button with sound bars ("Start voice mode").

### Steps

| Step | Do                                                        | See                                                                                                                                                                                 | Wait |
| ---- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1    | Press Escape                                              | The text cursor blinks in the message box                                                                                                                                           | 1 s  |
| 2    | Type `QA short`                                           | The words are in the box and the sound bars turned into an arrow pointing up ("Send message")                                                                                       | 1 s  |
| 3    | Press Shift Return                                        | The cursor is on a new, empty line in the box. Nothing was sent                                                                                                                     | 1 s  |
| 4    | Press Delete                                              | The cursor is back at the end of "QA short"                                                                                                                                         | 1 s  |
| 5    | Press Return                                              | The box is empty, "QA short" stands at the right of the transcript, and the round button is a turning ring ("Sending message…", "Sending…"), then a square, or already changed back | 2 s  |
| 6    | Look                                                      | "Short answer from the test model." at the left, and the address now ends in a long code after `/chat/`                                                                             | 10 s |
| 7    | Press Up arrow                                            | Your last message opens for editing with "QA short" in it                                                                                                                           | 2 s  |
| 8    | Press Escape                                              | The message is shown as before and nothing was sent                                                                                                                                 | 2 s  |
| 9    | Click the message box                                     | The cursor blinks in it                                                                                                                                                             | 1 s  |
| 10   | Type `QA long`                                            | The arrow button is there                                                                                                                                                           | 1 s  |
| 11   | Click the arrow ("Send message"), bottom right of the box | Lines "Line 1 of 120" and on appear one after the other; the button is a square ("Stop generation", read aloud as "Stop the current response")                                      | 5 s  |
| 12   | Type `QA short`                                           | Next to the square a wider button "Send update" appears ("Delivered when the current reply finishes")                                                                               | 2 s  |
| 13   | Press Command Shift Return                                | The update is taken the other way than Return would: it steers this reply or waits in a list above the box                                                                          | 3 s  |
| 14   | Click the square ("Stop generation")                      | The lines stop. "Response stopped." stands below them and the text so far stays                                                                                                     | 2 s  |
| 15   | Type `QA long`                                            | The words are in the box                                                                                                                                                            | 1 s  |
| 16   | Press Return                                              | New lines appear                                                                                                                                                                    | 5 s  |
| 17   | Press Escape                                              | The lines stop and "Response stopped." is shown                                                                                                                                     | 2 s  |

### Edge cases

| Step | Case                    | Do                                                     | See                                                                                                                                                                                             | Wait |
| ---- | ----------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 18   | Loading                 | Set up GATE-SLOW                                       | The gate's page says "Network gate: Slow"                                                                                                                                                       | 2 s  |
| 19   | Loading                 | Reload                                                 | A turning ring in the middle ("Loading chat"), never a blank page; when the page comes, the greeting does not change its words                                                                  | 20 s |
| 20   | Loading                 | Set up GATE-NORMAL                                     | The gate's page says "Network gate: Normal"                                                                                                                                                     | 2 s  |
| 21   | Loading                 | Open `http://localhost:3000/chat`                      | The greeting and the empty message box                                                                                                                                                          | 10 s |
| 22   | Loading                 | Type `QA wait`                                         | The words are in the box                                                                                                                                                                        | 1 s  |
| 23   | Loading                 | Press Return                                           | A sign of work under your message within 2 seconds, and the answer after about 10                                                                                                               | 15 s |
| 24   | Repeated press          | Type `QA echo once`                                    | The arrow button is there                                                                                                                                                                       | 1 s  |
| 25   | Repeated press          | Rapid-click the arrow ("Send message")                 | "QA echo once" stands once in the transcript, "once" is answered once, and Terminal 1 prints one numbered line for it. A press on the square may stop it: then "Response stopped." is right too | 10 s |
| 26   | Repeated press          | Type `QA echo twice`                                   | The arrow button is there                                                                                                                                                                       | 1 s  |
| 27   | Repeated press          | Double-click the arrow ("Send message")                | One message, one line in Terminal 1                                                                                                                                                             | 10 s |
| 28   | Session ends while idle | Set up SESSION-REVOKED                                 | The first browser still shows the chat                                                                                                                                                          | 5 s  |
| 29   | Session ends while idle | Type `QA short`                                        | The words are in the box                                                                                                                                                                        | 1 s  |
| 30   | Session ends while idle | Press Return                                           | The sign-in page, or "Your session has expired. Please sign in again." Never a silent loss                                                                                                      | 10 s |
| 31   | Session ends while idle | Set up SIGN-IN premium                                 | The same chat as in step 28, with "QA short" back in the message box or in the transcript once                                                                                                  | 15 s |
| 32   | Session ends mid-action | Type `QA long`                                         | The words are in the box                                                                                                                                                                        | 1 s  |
| 33   | Session ends mid-action | Press Return                                           | Lines appear                                                                                                                                                                                    | 5 s  |
| 34   | Session ends mid-action | Set up SESSION-END                                     | In the first tab the lines end or go on to the end; then a sign-in page or words that say the session ended                                                                                     | 60 s |
| 35   | Session ends mid-action | Set up SIGN-IN premium                                 | The chat opens again and holds "QA long" once                                                                                                                                                   | 15 s |
| 36   | Input limits            | Type one space                                         | The round button stays the sound bars ("Start voice mode"). Spaces alone cannot be sent                                                                                                         | 1 s  |
| 37   | Input limits            | Clear the message box                                  | The grey words are back                                                                                                                                                                         | 1 s  |
| 38   | Input limits            | Type `QA echo <b>7 😀 سلام`                            | The characters stand as typed, nothing is bold                                                                                                                                                  | 1 s  |
| 39   | Input limits            | Press Return                                           | The answer is `<b>7 😀 سلام`, with the tag visible as text                                                                                                                                      | 10 s |
| 40   | Input limits            | Run `head -c 100000 /dev/zero \| tr '\\0' a \| pbcopy` | Terminal is ready for the next command                                                                                                                                                          | 3 s  |
| 41   | Input limits            | Press Command V in the message box                     | The text is in the box with "100,000 / 100,000 characters · limit reached" in red at its bottom right, or it became a file card. Write which                                                    | 5 s  |
| 42   | Input limits            | Type `b`                                               | The number does not grow                                                                                                                                                                        | 2 s  |
| 43   | Input limits            | Clear the message box                                  | The grey words are back and the number is gone                                                                                                                                                  | 2 s  |
| 44   | Empty                   | Open `http://localhost:3000/chat`                      | The greeting, no transcript, no "Response stopped."                                                                                                                                             | 10 s |
| 45   | Error                   | Type `QA error`                                        | The words are in the box                                                                                                                                                                        | 1 s  |
| 46   | Error                   | Press Return                                           | A row that says the model is unavailable or unreachable right now, with "Retry"; no code, no English from the test model's settings; your message stays                                         | 45 s |
| 47   | Error                   | Click "Retry" in that row                              | The row is replaced by a new try, which fails the same way. The message is not doubled                                                                                                          | 45 s |
| 48   | Offline                 | Type `Kept while offline`                              | The words are in the box                                                                                                                                                                        | 1 s  |
| 49   | Offline                 | Set up BROWSER-OFFLINE                                 | The arrow is greyed out and the words stay in the box                                                                                                                                           | 3 s  |
| 50   | Offline                 | Click the greyed out arrow                             | Nothing is sent                                                                                                                                                                                 | 2 s  |
| 51   | Offline                 | Set up BROWSER-ONLINE                                  | The arrow is dark again and "Kept while offline" is still there, not sent by itself                                                                                                             | 5 s  |
| 52   | Refresh                 | Reload                                                 | "Kept while offline" is in the box again and nothing was sent                                                                                                                                   | 10 s |
| 53   | Refresh                 | Clear the message box                                  | The box is empty                                                                                                                                                                                | 1 s  |

### Pass

Every message was sent once and answered once, Stop and Escape ended an answer and kept its text, and no words you typed
were lost by a session that ended, a lost connection or a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size
and how long you waited. Add the last five lines of Terminal 1 and the numbered requests on the gate's page.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and close the second tab and the second browser.
2. Delete the chats you made: right-click each "Test chat" in the sidebar, "Delete", and confirm.
3. Run `pnpm dev:accounts reset premium`.

## Flow CHAT-COMPOSER-02: Attach files

Covers: `panel:web/attachment-preview`, `panel:web/chat-composer-new`, `shortcut:web/composer-add-files`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: the files of the README's "Test files" are in `agi-qa-files`. Uploads need a local file store; without one, every step after 2 is BLOCKED ("storage is not configured").
- Anchors: the plus ("More composer options") at the bottom left of the message box; no file above the grey words.

### Steps

| Step | Do                                                      | See                                                                                                                                                          | Wait |
| ---- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| 1    | Press Command Shift U                                   | The system's file window opens over the page                                                                                                                 | 2 s  |
| 2    | Choose `notes.txt`                                      | The window closes; a small card "notes.txt" with its kind, "Text", stands in the box above the words, and the arrow button is there though you typed nothing | 10 s |
| 3    | Hover the card "notes.txt"                              | A small x at its top right corner ("Remove notes.txt")                                                                                                       | 2 s  |
| 4    | Click the x ("Remove notes.txt")                        | The card is gone                                                                                                                                             | 2 s  |
| 5    | Drag `picture.png` from the Finder onto the message box | While you hold it the box shows that you can drop; after it a small picture stands in the box                                                                | 10 s |
| 6    | Drag `items.csv` onto the message box                   | A second card "items.csv" that says "Spreadsheet"                                                                                                            | 10 s |
| 7    | Type `QA files`                                         | The words are in the box, the cards stay                                                                                                                     | 1 s  |
| 8    | Press Return                                            | Your message shows the picture and "items.csv"; the answer starts "I received 1 pictures"                                                                    | 20 s |
| 9    | Click the plus ("More composer options")                | A menu whose first line is "Add photos & files", with how many files and how large each may be under it                                                      | 2 s  |
| 10   | Click "Add photos & files"                              | The file window opens again                                                                                                                                  | 2 s  |
| 11   | Press Escape                                            | The window closes and nothing was attached                                                                                                                   | 2 s  |

### Edge cases

| Step | Case                    | Do                                                       | See                                                                                                                                                              | Wait |
| ---- | ----------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 12   | Loading                 | Set up GATE-SLOW                                         | The gate's page says "Network gate: Slow"                                                                                                                        | 2 s  |
| 13   | Loading                 | Drag `notes.txt` onto the message box                    | The card shows a turning ring until the upload is done; the arrow is greyed out or a press waits: "Your files are still uploading. Send once they finish."       | 20 s |
| 14   | Loading                 | Set up GATE-NORMAL                                       | The gate's page says "Network gate: Normal"                                                                                                                      | 2 s  |
| 15   | Repeated press          | Type `QA files`                                          | The words are in the box                                                                                                                                         | 1 s  |
| 16   | Repeated press          | Rapid-click the arrow ("Send message")                   | One message with one "notes.txt", one numbered line in Terminal 1                                                                                                | 20 s |
| 17   | Session ends while idle | Drag `notes.txt` onto the message box                    | The card "notes.txt"                                                                                                                                             | 10 s |
| 18   | Session ends while idle | Set up SESSION-REVOKED                                   | The card is still on screen                                                                                                                                      | 5 s  |
| 19   | Session ends while idle | Press Return                                             | The sign-in page, or words that ask you to sign in again                                                                                                         | 10 s |
| 20   | Session ends while idle | Set up SIGN-IN premium                                   | The same chat; the card is back, or a notice says that "notes.txt" must be attached again. Never a sent message without its file                                 | 15 s |
| 21   | Session ends mid-action | Set up GATE-SLOW                                         | The gate's page says "Network gate: Slow"                                                                                                                        | 2 s  |
| 22   | Session ends mid-action | Drag `picture.png` onto the message box                  | A card with a turning ring                                                                                                                                       | 3 s  |
| 23   | Session ends mid-action | Set up SESSION-END                                       | The card says it did not upload ("Retry upload for picture.png", "Retry") or the sign-in page comes                                                              | 30 s |
| 24   | Session ends mid-action | Set up GATE-NORMAL                                       | The gate's page says "Network gate: Normal"                                                                                                                      | 2 s  |
| 25   | Session ends mid-action | Set up SIGN-IN premium                                   | The chat opens and no half-sent message is in it                                                                                                                 | 15 s |
| 26   | Input limits            | Drag `too-large.txt` onto the message box                | No card; a notice that names the file and says it "is larger than the 25 MB chat attachment limit." or, on a plan with larger files, that it goes into a project | 5 s  |
| 27   | Input limits            | Drag `empty.txt` onto the message box                    | No card, and a notice that names the file and says it is empty                                                                                                   | 5 s  |
| 28   | Input limits            | Drag `drawing.svg` onto the message box                  | No card, and a notice that this kind of file cannot be read                                                                                                      | 5 s  |
| 29   | Input limits            | Paste 25 copies of `notes.txt`, all chosen in the Finder | Cards up to the number the menu named, a notice for the rest, and "Show all attachments" when they do not fit in a row                                           | 30 s |
| 30   | Input limits            | Click "Show all attachments"                             | All cards, and the button now says "Show fewer attachments"                                                                                                      | 2 s  |
| 31   | Input limits            | Click "Show fewer attachments"                           | One row of cards again                                                                                                                                           | 2 s  |
| 32   | Empty                   | Reload                                                   | The box with the grey words. Files that were not sent are back or gone, never shown broken                                                                       | 10 s |
| 33   | Error                   | Set up GATE-FAIL-ONCE                                    | The gate's page says "Network gate: One server error"                                                                                                            | 2 s  |
| 34   | Error                   | Drag `notes.txt` onto the message box                    | The card says the upload failed and has "Retry"; sending says "A file did not upload. Retry it or remove it, then send."                                         | 15 s |
| 35   | Error                   | Click "Retry" on the card                                | The card is whole and the arrow is dark                                                                                                                          | 10 s |
| 36   | Offline                 | Set up GATE-OFFLINE                                      | The gate's page says "Network gate: No connection"                                                                                                               | 2 s  |
| 37   | Offline                 | Drag `items.csv` onto the message box                    | Its card says the upload failed, with "Retry"; the first card stays whole                                                                                        | 30 s |
| 38   | Offline                 | Set up GATE-NORMAL                                       | The gate's page says "Network gate: Normal"                                                                                                                      | 2 s  |
| 39   | Offline                 | Click "Retry" on "items.csv"                             | The card is whole                                                                                                                                                | 10 s |
| 40   | Refresh                 | Reload                                                   | The chat as it was sent: step 8's message still shows the picture, and the picture opens when clicked                                                            | 10 s |

Kinds a card can name: "PDF", "Spreadsheet", "Code", "Document", "Text", "Presentation" and "File". Repeat step 2 with one
file of each kind you have, and write which ones you could not try.

### Pass

Each file was shown, sent once with its message and still there after a reload; every refused file was named with its reason,
and no message left without a file it showed.

### Fail

Take a screenshot of the whole window, and write the step number, the file, what you saw word for word and how long you
waited. Add the last five lines of Terminal 1, which show whether the model was asked.

### Reset

1. Set up GATE-NORMAL and remove every card from the message box.
2. Delete the chats you made, then in Library delete `notes.txt`, `items.csv` and `picture.png`.
3. Run `pnpm dev:accounts reset premium`.

## Flow CHAT-COMPOSER-03: Choose the model, the effort and Fast mode

Covers: `sheet:web/composer-footer`, `panel:web/model-picker-chrome`, `shortcut:web/select-model`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: the model is "Auto". If another name shows, choose "Auto" first.
- Anchors: bottom right in the message box, the word "Auto" with a small arrow (its name is "Auto, change model"); right of it the
  effort, such as "High", when the model has one ("Reasoning effort"), and "Fast mode" when the model offers it.

### Steps

| Step | Do                                                                   | See                                                                                                                                                              | Wait |
| ---- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1    | Press Command Shift K                                                | A list titled "Models" opens above the message box, with "Search models", "Filters" and a tick at "Auto"                                                         | 3 s  |
| 2    | Type `zzzz`                                                          | "No models match"                                                                                                                                                | 2 s  |
| 3    | Clear "Search models"                                                | The list is back                                                                                                                                                 | 2 s  |
| 4    | Click "Filters"                                                      | Small buttons: "Quick" with Auto on, "Vision", "Reasoning", "Tools", "Search", "Code", "Image output", "Video output"                                            | 2 s  |
| 5    | Click "Vision"                                                       | "Vision" turns dark, the line reads "Filters" and "Vision" in place of "All models", and fewer models show                                                       | 2 s  |
| 6    | Click "Vision"                                                       | It is light again and the line says "All models"                                                                                                                 | 2 s  |
| 7    | Click "More from" and a maker's name, under that maker's first model | More models of that maker. Some say "Beta" or "Coming soon Beta", some have "Upgrade"                                                                            | 2 s  |
| 8    | Click a model without "Upgrade" or "Coming soon"                     | The list closes, "Saving model selection" may show for a moment ("Saving…"), then the model's name stands where "Auto" was, and the cursor is in the message box | 5 s  |
| 9    | Click the effort beside the name ("Reasoning effort")                | A small panel: the model's name with the effort ("Change model"), a slider, and what this step means                                                             | 2 s  |
| 10   | Drag the round handle of the slider to its left end                  | The word beside the model's name changes with it, and the sentence below too                                                                                     | 2 s  |
| 11   | Click the switch "Toggle extended thinking", where there is one      | It moves to the other side; with it off the slider is gone or says the default is used                                                                           | 2 s  |
| 12   | Click "Use default", where it shows                                  | "Default:" and the level from Settings is used again                                                                                                             | 2 s  |
| 13   | Click the switch "Fast mode", where there is one                     | It is on, and the text says answers cost more usage. A second press turns it off                                                                                 | 2 s  |
| 14   | Click the model's name with the effort, at the top of the panel      | The panel closes and the "Models" list opens                                                                                                                     | 2 s  |
| 15   | Click "All models" at the end of the list                            | The list becomes the full catalogue, with a way back                                                                                                             | 5 s  |
| 16   | Press Escape                                                         | The short list "Models"                                                                                                                                          | 2 s  |
| 17   | Click the x at the top right of the list ("Close model picker")      | The list is closed and the choice of step 8 stays                                                                                                                | 2 s  |
| 18   | Type `QA short`                                                      | The words are in the box                                                                                                                                         | 1 s  |
| 19   | Press Return                                                         | The answer comes, and Terminal 1's line names the model you chose                                                                                                | 10 s |

### Edge cases

| Step | Case                    | Do                                                   | See                                                                                                                              | Wait |
| ---- | ----------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 20   | Loading                 | Set up GATE-SLOW                                     | The gate's page says "Network gate: Slow"                                                                                        | 2 s  |
| 21   | Loading                 | Reload                                               | The place of the model name keeps its size while it loads and does not flash another model                                       | 25 s |
| 22   | Loading                 | Set up GATE-NORMAL                                   | The gate's page says "Network gate: Normal"                                                                                      | 2 s  |
| 23   | Repeated press          | Press Command Shift K                                | The list "Models"                                                                                                                | 3 s  |
| 24   | Repeated press          | Double-click "Auto"                                  | The list closes once, "Auto" is chosen, and no second panel or page opened                                                       | 5 s  |
| 25   | Session ends while idle | Set up SESSION-REVOKED                               | The page still shows "Auto"                                                                                                      | 5 s  |
| 26   | Session ends while idle | Press Command Shift K                                | The list opens from what the page knows, or you are asked to sign in                                                             | 5 s  |
| 27   | Session ends while idle | Click another model than "Auto"                      | The sign-in page, or a notice that the choice was not saved, with "Auto" shown again. Never a choice that looks saved and is not | 10 s |
| 28   | Session ends while idle | Set up SIGN-IN premium                               | The same chat with "Auto"                                                                                                        | 15 s |
| 29   | Session ends mid-action | Press Command Shift K                                | The list "Models"                                                                                                                | 3 s  |
| 30   | Session ends mid-action | Set up SESSION-END                                   | The first tab shows the open list or the sign-in page                                                                            | 10 s |
| 31   | Session ends mid-action | Set up SIGN-IN premium                               | The chat opens with the list closed and "Auto" chosen                                                                            | 15 s |
| 32   | Input limits            | Press Command Shift K                                | The list "Models" with the cursor ready in "Search models"                                                                       | 3 s  |
| 33   | Input limits            | Paste 500 letters `a`                                | One line that does not leave the field, and "No models match"                                                                    | 3 s  |
| 34   | Empty                   | Clear "Search models"                                | "Auto" is the first line, with a tick. A plan that opens every model shows no "What each plan includes"                          | 2 s  |
| 35   | Error                   | Set up GATE-FAILING                                  | The gate's page says "Network gate: Server errors"                                                                               | 2 s  |
| 36   | Error                   | Reload                                               | The page stands; the list shows "Could not load your plan's models. Try again" in place of models                                | 20 s |
| 37   | Error                   | Set up GATE-NORMAL                                   | The gate's page says "Network gate: Normal"                                                                                      | 2 s  |
| 38   | Error                   | Click "Could not load your plan's models. Try again" | The models are back                                                                                                              | 10 s |
| 39   | Offline                 | Set up GATE-OFFLINE                                  | The gate's page says "Network gate: No connection"                                                                               | 2 s  |
| 40   | Offline                 | Click another model than the one with the tick       | A notice that it was not saved, and the earlier name is shown again                                                              | 15 s |
| 41   | Offline                 | Set up GATE-NORMAL                                   | The gate's page says "Network gate: Normal"                                                                                      | 2 s  |
| 42   | Refresh                 | Reload                                               | The name that was shown before the reload                                                                                        | 10 s |

Shown only in some states; write BLOCKED with the reason when you cannot reach one. After a file the new model cannot read: a
question with "Switch anyway" and "Keep" and the model's name. As `free`: "What each plan includes" at the end of the list, and
"Upgrade" under locked levels. With Ollama or LM Studio on this Mac: "Use models on this device" ("Asks once, then lists what
Ollama and LM Studio have loaded"), then `agi-test-model` with "Local" (its name is "agi-test-model - LM Studio, runs on this device").

### Pass

The name beside the message box, the tick in the list and the model in Terminal 1 are always the same one, and a choice that could
not be saved goes back and says so.

### Fail

Take a screenshot with the list open, and write the step number, what you saw word for word, the model's name in all three places
and how long you waited.

### Reset

1. Set up GATE-NORMAL. Choose "Auto", the default effort, and "Fast mode" off.
2. Delete the chat you made, and run `pnpm dev:accounts reset premium`.

## Flow CHAT-COMPOSER-04: Use the tools menu

Covers: `menu:web/composer-plus`, `shortcut:web/composer-toggle-dictation`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no connector, skill or plugin of your own, Memory on, tool approvals on "Ask for changes".
- Anchors: the plus ("More composer options") at the bottom left of the message box; to the right of the middle of the same row a
  shield with "Tool approvals: Ask for changes".

### Steps

| Step | Do                                                    | See                                                                                                                                                                                       | Wait |
| ---- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1    | Click the plus ("More composer options")              | A menu above it, from top to bottom: "Add photos & files", "Add from library", "Connectors", "Skills", "Deep Research", "Create image", "More". A line to record a skill may stand second | 2 s  |
| 2    | Click "Add from library"                              | Below it your newest files or a sentence that there are none, and "Browse all"                                                                                                            | 5 s  |
| 3    | Click "Connectors"                                    | "No connectors connected yet.", "Manage connectors" and "Add custom connector". Where they are not released: "Connectors are coming soon." with "Coming soon"                             | 2 s  |
| 4    | Click "Skills"                                        | "No skills of your own yet." and "Manage skills"                                                                                                                                          | 2 s  |
| 5    | Click "Deep Research"                                 | It has a tick or another colour, and after the menu closes "Deep Research" stands in the message box with an x                                                                            | 2 s  |
| 6    | Click the x beside "Deep Research" in the message box | It is gone                                                                                                                                                                                | 2 s  |
| 7    | Click the plus                                        | The menu, with "Deep Research" as at first                                                                                                                                                | 2 s  |
| 8    | Click "More"                                          | More lines under it: "Create video", "Study", "Style", "Output", "Memory", "Plugins", "Use incognito", and "Add working folder" where the page offers it                                  | 2 s  |
| 9    | Click "Output"                                        | Three kinds of Office file, none chosen                                                                                                                                                   | 2 s  |
| 10   | Click the first kind                                  | It has a tick and the line now reads "Output" with that kind                                                                                                                              | 2 s  |
| 11   | Click the same kind                                   | The tick is gone and the line reads "Output"                                                                                                                                              | 2 s  |
| 12   | Click "Memory"                                        | Its switch moves to off; pressed again it moves back to on                                                                                                                                | 2 s  |
| 13   | Click "Plugins"                                       | "No plugins installed yet." and "Manage plugins". With one installed: its name, then its skills or "Open plugin"                                                                          | 5 s  |
| 14   | Click "Use incognito"                                 | The page changes to a temporary chat: words say that it is not saved. The menu now has "Exit incognito" and, once a message was sent, "End temporary chat"                                | 3 s  |
| 15   | Hover "Add photos & files" in that menu               | "Kept out of your Library and deleted with this temporary chat."                                                                                                                          | 2 s  |
| 16   | Click "Exit incognito"                                | The page is a normal new chat again                                                                                                                                                       | 3 s  |
| 17   | Click the plus                                        | The menu                                                                                                                                                                                  | 2 s  |
| 18   | Press Escape                                          | The menu is closed and the cursor is in the message box or on the plus                                                                                                                    | 2 s  |
| 19   | Click "Tool approvals: Ask for changes"               | A list "Tool approvals": "Ask", "Ask for changes" with a filled dot, "Auto", and "Applies to every chat and session on this account."                                                     | 2 s  |
| 20   | Choose "Ask"                                          | The list closes and the row reads "Tool approvals: Ask"                                                                                                                                   | 5 s  |
| 21   | Press Command Shift S                                 | Dictation starts: a strip replaces the row, or Chrome asks for the microphone. It is the "Toggle dictation" key                                                                           | 3 s  |
| 22   | Press Command Shift S                                 | The strip is gone and nothing was sent                                                                                                                                                    | 5 s  |

Each of these leads to another page or dialog with its own file. Click it once, see that the right one opens, and come back:
"Browse all" (Library), "Manage connectors", "Add custom connector", "Manage skills", "Manage plugins" (Settings), "Create image"
and "Create video" (the message box changes its mode), "Study" (the Study page), "Style" (the list of styles).

Only in AGI Desktop, as `lane-desktop`: "Attach from local folder", "Attach clipboard" (it reads "Reading clipboard…" while busy),
"Run a local command", "Use the browser" and the switch "Use this computer". In a browser that cannot open folders "Add working folder"
says "Not supported" and "Folder access is not supported in this browser"; after a folder is chosen it reads "Working folder:" and its
name, with an x ("Clear working folder").

Small words at the end of a line, each in its state: "Checking" while the plan loads, "Retry" or "Try again" when it did not load,
"Unavailable" when no model can do it, "Limited" and "Upgrade" as `free`, "Not used here" in picture or video mode, "Recording" while
a skill is recorded, and "Temporary chat · saving…" while a temporary chat is being saved.

### Edge cases

| Step | Case                    | Do                                          | See                                                                                                               | Wait |
| ---- | ----------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---- |
| 23   | Loading                 | Set up GATE-SLOW                            | The gate's page says "Network gate: Slow"                                                                         | 2 s  |
| 24   | Loading                 | Reload                                      | The row of the message box keeps its height; "Tool approvals" is greyed out with a turning ring until it is known | 25 s |
| 25   | Loading                 | Set up GATE-NORMAL                          | The gate's page says "Network gate: Normal"                                                                       | 2 s  |
| 26   | Repeated press          | Rapid-click the plus                        | The menu is open or closed at the end, never two menus, and nothing was attached                                  | 3 s  |
| 27   | Repeated press          | Triple-click "Memory" under "More"          | The switch ends at the other side than before, and after a reload it is still there                               | 5 s  |
| 28   | Session ends while idle | Set up SESSION-REVOKED                      | The page is unchanged                                                                                             | 5 s  |
| 29   | Session ends while idle | Click "Tool approvals: Ask"                 | The list opens                                                                                                    | 2 s  |
| 30   | Session ends while idle | Choose "Ask for changes"                    | "Could not change tool approvals. Try again." and the row still reads "Ask", or the sign-in page                  | 10 s |
| 31   | Session ends while idle | Set up SIGN-IN premium                      | The same chat, "Tool approvals: Ask"                                                                              | 15 s |
| 32   | Session ends mid-action | Type `Half a thought`                       | The words are in the box                                                                                          | 1 s  |
| 33   | Session ends mid-action | Click the plus                              | The menu is open over the text                                                                                    | 2 s  |
| 34   | Session ends mid-action | Set up SESSION-END                          | The first tab shows the menu, a notice or the sign-in page                                                        | 10 s |
| 35   | Session ends mid-action | Set up SIGN-IN premium                      | "Half a thought" is in the message box again and no menu is open                                                  | 15 s |
| 36   | Input limits            | Resize the window to 390 by 844             | The row fits: no control lies over another, "Tool approvals" may be its shield alone                              | 3 s  |
| 37   | Input limits            | Click the plus                              | The whole menu is inside the window; the last line can be reached by scrolling                                    | 2 s  |
| 38   | Input limits            | Resize the window to 1280 by 800            | The row is as in the anchors                                                                                      | 3 s  |
| 39   | Empty                   | Look at the lines of steps 2, 3, 4 and 13   | Each empty list says so in a sentence and has a button that leads to where one is added                           | 2 s  |
| 40   | Error                   | Set up GATE-FAILING                         | The gate's page says "Network gate: Server errors"                                                                | 2 s  |
| 41   | Error                   | Click "Plugins" under "More" after a reload | "Your plugins could not be loaded." with "Try again"                                                              | 15 s |
| 42   | Error                   | Set up GATE-NORMAL                          | The gate's page says "Network gate: Normal"                                                                       | 2 s  |
| 43   | Error                   | Click "Try again"                           | The list, or "No plugins installed yet."                                                                          | 5 s  |
| 44   | Offline                 | Set up GATE-OFFLINE                         | The gate's page says "Network gate: No connection"                                                                | 2 s  |
| 45   | Offline                 | Click "Tool approvals: Ask"                 | The list opens                                                                                                    | 2 s  |
| 46   | Offline                 | Choose "Auto"                               | "Could not change tool approvals. Try again." and the row still reads "Ask"                                       | 15 s |
| 47   | Offline                 | Set up GATE-NORMAL                          | The gate's page says "Network gate: Normal"                                                                       | 2 s  |
| 48   | Refresh                 | Reload                                      | "Tool approvals: Ask" and "Half a thought" are still there                                                        | 10 s |

### Pass

Every line of the menu did what it says or said why it cannot, a setting that could not be saved went back with a notice, and the text
in the message box was never lost.

### Fail

Take a screenshot with the menu open, and write the step number, the line you pressed, what you saw word for word, the account, the
window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and make the window 1280 by 800.
2. Choose "Ask for changes" in "Tool approvals", turn Memory on, and clear the message box.
3. Run `pnpm dev:accounts reset premium`.
