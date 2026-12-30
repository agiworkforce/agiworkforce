# Phone chat: composer, attach, modes, model and effort

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The message box of AGI Mobile: write, send, stop, queue, the Add to Chat sheet, models, effort, temporary chat, commands and Compare. Messages already sent are in `chat-messages.md`; camera and pictures are in `images-video-camera-and-scan.md`; dictation is in `voice.md`.

## Covers

- `mobile:/chat`
- `panel:mobile/chat-input`
- `panel:mobile/send-preview`
- `dialog:mobile/composer-full-screen-editor`
- `shortcut:mobile/hardware-keyboard`
- `sheet:mobile/add-to-chat`
- `panel:mobile/attachment-preview`
- `panel:mobile/media-mode-chip`
- `menu:mobile/style-selector`
- `dialog:mobile/project-selector-bar`
- `menu:mobile/file-mention-palette`
- `menu:mobile/command-palette`
- `panel:mobile/model-selector-button`
- `sheet:mobile/model-picker`
- `panel:mobile/model-row`
- `panel:mobile/model-filter-chips`
- `panel:mobile/speed-control`
- `panel:mobile/effort-slider`
- `dialog:mobile/composer-effort`
- `dialog:mobile/composer-approval-mode-control`
- `panel:mobile/temporary-chat-toggle`
- `panel:mobile/temporary-chat-banner`
- `panel:mobile/mode-toggle`
- `dialog:mobile/mode-switch`
- `mobile:/models`
- `mobile:/compare`
- `panel:mobile/compare-index`
- `panel:mobile/chat-empty-state`
- `panel:mobile/new-chat-connector-suggestions`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Open AGI Mobile. Tap the menu button at the top left ("Open navigation drawer"), tap "Settings", tap "Cloud" at the top. On "Log in or sign up", tap "Email address", type the account's address and tap "Continue". If "Enter your password" shows, tap "Use an email code instead". Type `424242`. Agree to the Terms if asked. If "Start a task, then step away" shows, tap its x; if "Protect AGI with App Lock" shows, tap "Skip for now".
- **First Cloud send.** When "Share with AI providers?" shows, tap "Allow". "Details" opens the provider list of the server the build talks to; on a local address nothing opens.
- **PHONE-SEND words.** Type the words, then tap the arrow ("Send message").
- **PHONE-ATTACH file.** Tap the plus, tap "File", choose the file.
- **PHONE-COMPARE.** Type `/compare`, then tap "Compare model responses".
- **PHONE-NEW-CHAT.** Open the side menu and start a new chat (iPhone with a keyboard: Command N).
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- **PHONE-BACKGROUND.** iPhone: swipe up from the bottom edge. Android: tap the home button. Tap the AGI icon to return.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-FILES.** Put `picture.png` in the phone's photos and `notes.txt`, `too-large.txt`, `empty.txt` and `drawing.svg` in its files: drag each onto the simulator or emulator window.

## Flow MOBILE-COMPOSER-01: Write, send, stop and queue a message

Covers: `mobile:/chat`, `panel:mobile/chat-input`, `panel:mobile/send-preview`, `dialog:mobile/composer-full-screen-editor`, `shortcut:mobile/hardware-keyboard`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat in AGI Mobile, signed in as `lane-mobile` in Cloud mode (Set up PHONE-SIGN-IN lane-mobile), phone upright.
- State: Gate on Normal. The message box is empty.
- Anchors: the message box at the bottom with "What's on your mind?" or "Type or hold to talk"; a plus ("Add to chat"); the model name; a microphone; a round button for voice mode at the right; the menu button at the top left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the message box ("Message input") | The keyboard comes up and the box stays above it | 3 s |
| 2 | Type `QA short` | The words are in the box and the round button is an arrow pointing up ("Send message") | 2 s |
| 3 | Tap the arrow | "Share with AI providers?" on the account's first Cloud send, naming the providers, with "Details", "Allow" and "Not now". Without it "QA short" is already in the transcript | 5 s |
| 4 | Tap "Allow" when it shows | The chat opens with "QA short" at the right and the box empty | 5 s |
| 5 | Look | "Short answer from the test model." at the left | 15 s |
| 6 | Type `QA short` | A small line by the box reads "Sent to AGI Cloud" | 3 s |
| 7 | Tap "Sent to AGI Cloud" ("Show send details") | A sentence "Sent to AGI Cloud." opens, with the model's name when you chose one; the control now says "Hide send details" | 3 s |
| 8 | Clear the message box | The box is empty | 3 s |
| 9 | Type `QA long` | The words are in the box | 3 s |
| 10 | Tap the arrow | Numbered lines arrive, the round button is a square ("Stop generating") and the box says "Reply to AGI" | 10 s |
| 11 | Type `QA short` | A second button with a clock ("Queue message") stands beside the square | 3 s |
| 12 | Tap "Queue message" | The box empties and a row with a clock and "QA short" stands above it, with a pencil and an x | 3 s |
| 13 | Tap the pencil on the row ("Edit queued message") | The row goes and "QA short" is back in the box | 3 s |
| 14 | Tap "Queue message" | The row is back | 3 s |
| 15 | Tap the x on the row ("Cancel queued message") | The row is gone and nothing is sent | 3 s |
| 16 | Tap the square ("Stop generating") | The lines stop and the voice button returns | 5 s |
| 17 | Type `first line` | The words are in the box | 3 s |
| 18 | Press Return on the on-screen keyboard | A new line in the box; nothing is sent | 3 s |
| 19 | Tap the expand icon at the top right of the box ("Expand message") | A full-screen editor "Message" with the same words ("Expanded message input") | 3 s |
| 20 | Type ` more` | The words are after the others | 3 s |
| 21 | Tap "Collapse editor" | Back in the chat; the box holds "first line" and " more" on two lines | 3 s |
| 22 | Tap the microphone; allow it if the phone asks | The box shows a recording with "Cancel recording", "Stop recording" and "Send recording" | 5 s |
| 23 | Tap the x ("Cancel recording") | The box is back with the same two lines | 5 s |
| 24 | Clear the message box | The field is empty | 3 s |
| 25 | Paste a text of 20000 characters | The box stays empty and a card "Pasted text" with its size stands above it | 5 s |
| 26 | Tap the card | The card goes and the words are in the box | 5 s |
| 27 | Clear the message box | The box is empty and the voice button is back | 3 s |
| 28 | Press Command N on a hardware keyboard (iPhone only; BLOCKED on Android) | A new empty chat opens | 3 s |
| 29 | Type `QA long` | The words are in the box | 3 s |
| 30 | Press Return on the hardware keyboard (BLOCKED on Android) | Lines start to arrive | 10 s |
| 31 | Press Escape on the hardware keyboard (BLOCKED on Android) | The answer stops and the text so far stays | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 33 | Loading | Set up PHONE-SEND `QA short` | The round button shows work at once; the message and then the answer come late and nothing jumps | 40 s |
| 34 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 35 | Repeated press | Set up PHONE-NEW-CHAT | An empty chat | 5 s |
| 36 | Repeated press | Rapid-tap the arrow with `QA short` in the box | "QA short" stands once and Terminal 1 prints at most one numbered line for it. A later tap lands on the square and may stop the answer; write which | 15 s |
| 37 | Session ends while idle | Type `half typed words` | The words are in the box | 3 s |
| 38 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 39 | Session ends while idle | Wait 90 seconds | The phone shows "Log in or sign up" with "Your session ended. Sign in again to continue." and "Anything you had not sent stays on this device for 7 days, or until another account signs in here." | 100 s |
| 40 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chats are listed again and the message box holds "half typed words" again | 90 s |
| 41 | Session ends mid-action | Type `QA long` over the kept words | Only "QA long" is in the box | 3 s |
| 42 | Session ends mid-action | Tap the arrow | Lines arrive | 10 s |
| 43 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 44 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 45 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat of step 42 holds "QA long" once | 90 s |
| 46 | Input limits | Set up PHONE-NEW-CHAT | An empty box with the voice button | 5 s |
| 47 | Input limits | Type three spaces | No arrow appears and nothing can be sent | 2 s |
| 48 | Input limits | Type `QA echo 😀 <b>bold</b> مرحبا` after the spaces | The words are in the box | 3 s |
| 49 | Input limits | Tap the arrow | The answer is "😀 <b>bold</b> مرحبا" with the tags as text | 15 s |
| 50 | Input limits | Paste a text of 100001 characters | A card "Pasted text" with its size; nothing is cut | 5 s |
| 51 | Input limits | Tap the arrow | "Send files to AGI Cloud?" with ""Pasted text.txt" will be uploaded to AGI Cloud to process your message. Files leave this device.", "Cancel" and "Upload & Send" | 10 s |
| 52 | Input limits | Tap "Cancel" | The card is still above the box and nothing was sent | 5 s |
| 53 | Empty | Set up PHONE-NEW-CHAT | The AGI mark, one greeting line and an empty box | 5 s |
| 54 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 55 | Error | Type `QA short` | The words are in the box | 3 s |
| 56 | Error | Tap the arrow | A message "Could not start the chat" with "Something went wrong on our side. Try again shortly." | 20 s |
| 57 | Error | Tap "OK" | "QA short" is back in the box | 5 s |
| 58 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 59 | Error | Tap the arrow | "Short answer from the test model." arrives once | 20 s |
| 60 | Offline | Set up PHONE-NEW-CHAT | An empty chat | 5 s |
| 61 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 62 | Offline | Type `QA short` | The words are in the box | 3 s |
| 63 | Offline | Tap the arrow | "Could not start the chat" with "Could not reach the server. Check your connection and try again." | 20 s |
| 64 | Offline | Tap "OK" | "QA short" is back in the box and is not sent by itself later | 5 s |
| 65 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 66 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 67 | Refresh | Tap the AGI icon | A new chat with "QA short" still in the box, not sent | 15 s |

### Pass

Every message is sent once and answered once, and nothing typed is lost by stop, queue, error, a dead server or a restart.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the wording of any banner and the line count of Terminal 1.

### Reset

1. Delete the chats this flow made from the side menu.
2. Set up GATE-NORMAL.

## Flow MOBILE-COMPOSER-02: Add files, pictures, tools and styles from the Add to Chat sheet

Covers: `panel:mobile/chat-input`, `sheet:mobile/add-to-chat`, `panel:mobile/attachment-preview`, `panel:mobile/media-mode-chip`, `menu:mobile/style-selector`, `menu:mobile/file-mention-palette`, `menu:mobile/command-palette`, `dialog:mobile/project-selector-bar`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat signed in as `lane-mobile`, Cloud mode.
- State: Set up PHONE-FILES. A project named `QA phone project` exists and the Library holds at least one file.
- Anchors: the plus ("Add to chat"); the sheet title "Add to Chat" with an x ("Close Add to Chat"); "Camera", "Photos", "File".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the plus ("Add to chat") | "Add to Chat" with "Camera", "Photos", "Paste image" when a picture is copied, "File", "Attach from Library", "Create image", "Create file", "Web search", "Deep research", "Council" ("Very high cost"; its own file is `council.md`), "Run code", "Study and learn", "Project", "Connectors", "Skills" and "Choose style". There is no "Create video" in this build | 5 s |
| 2 | Tap "Photos" | The phone's picture picker | 10 s |
| 3 | Choose `picture.png` | The picture stands above the box with an x ("Remove" and its file name) | 15 s |
| 4 | Tap the plus | The sheet is open | 3 s |
| 5 | Tap "File" | The phone's file picker | 10 s |
| 6 | Choose `notes.txt` | A card "notes.txt" with "Text" and its size; other kinds read "PDF", "Spreadsheet", "Code", "Presentation", "Document" or "File" | 15 s |
| 7 | Tap the x on the notes card ("Remove notes.txt") | That card is gone and the picture stays | 3 s |
| 8 | Tap the plus while a picture from Photos is copied | The sheet shows "Paste image" | 10 s |
| 9 | Tap "Paste image" | A second picture stands above the box | 10 s |
| 10 | Tap the plus | The sheet is open | 3 s |
| 11 | Look under "Attach from Library" | "Loading your Library", then rows of files | 10 s |
| 12 | Tap one Library file ("Attach" its name "from Library") | The sheet closes and the file's card is above the box | 8 s |
| 13 | Tap the plus | The sheet is open | 3 s |
| 14 | Tap "Create image" | The row is marked and image choices show: model, shape and a "Transparent background" switch, with "Back to text chat" | 3 s |
| 15 | Tap "Back to text chat" | The image choices are gone | 3 s |
| 16 | Tap "Create image" | The choices are back | 3 s |
| 17 | Tap the x ("Close Add to Chat") | The box asks "Describe the image to create" and a chip "Image" shows | 3 s |
| 18 | Tap the x on the chip ("Leave image mode and return to text chat") | The box is a text box again | 3 s |
| 19 | Tap the plus | The sheet is open | 3 s |
| 20 | Tap the switch "Web search" | The switch is on | 3 s |
| 21 | Tap the switch "Deep research" | The switch is on and "Research" stands by the box | 3 s |
| 22 | Tap the switch "Run code" | The switch is on | 3 s |
| 23 | Tap "Create file" | A list of file kinds opens under it; a tap on one marks it | 3 s |
| 24 | Tap "Choose style" | The sheet closes and a style sheet opens with "Normal", "Concise", "Explanatory", "Learning", "Formal" and one line under each | 3 s |
| 25 | Tap "Concise" ("Concise style") | The style sheet closes | 3 s |
| 26 | Tap the plus | "Choose style" shows "Concise" beside it | 3 s |
| 27 | Tap "Project" | The sheet closes and "Projects" opens with "Choose the project context for this chat.", "New project", "No project", `QA phone project` and an x ("Close project picker"). An account with no project sees "No projects yet" and "New project", which opens the "New Project" form | 5 s |
| 28 | Tap `QA phone project` ("Select project: QA phone project") | The sheet closes and the new chat page says "In QA phone project" | 5 s |
| 29 | Tap the x beside it ("Start this chat outside QA phone project") | The project line is gone | 3 s |
| 30 | Tap the plus | The sheet is open | 3 s |
| 31 | Tap "Skills" | The Skills screen | 8 s |
| 32 | Tap "Use in chat" on a skill | The chat again with the skill's name above the box and an x | 5 s |
| 33 | Tap that x ("Clear selected Skill") | The skill line is gone | 3 s |
| 34 | Tap the plus | The sheet is open | 3 s |
| 35 | Tap "Connectors" | The connected apps with a switch each and "Manage connectors", or the Connectors screen when none is connected. Write which, the account decides it | 5 s |
| 36 | Tap "Manage connectors" when it shows | The Connectors screen | 8 s |
| 37 | Type `/` | A list "Command suggestions" with "/image", "/voice" and "/compare": "Generate an image", "Start voice conversation", "Compare model responses" (a chat with messages also offers "/export", "Export conversation"). Rows marked "Cloud" are read as "Command", the name, the description and "Runs on AGI Cloud." | 3 s |
| 38 | Clear the message box | The list is gone | 3 s |
| 39 | Type `@note` | A list "Files to mention" with a row "Mention notes.txt" when the Library holds that file | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 40 | Loading | Set up PHONE-ATTACH notes.txt | The card "notes.txt" at once: nothing is uploaded yet | 15 s |
| 41 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 42 | Loading | Tap the arrow ("Send message") | "Send files to AGI Cloud?" with "Cancel" and "Upload & Send" | 5 s |
| 43 | Loading | Tap "Upload & Send" | The round button shows work, the card shows progress with an x ("Cancel upload of notes.txt"), then the chat opens | 60 s |
| 44 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 45 | Repeated press | Rapid-tap the plus | One "Add to Chat" sheet | 3 s |
| 46 | Repeated press | Triple-tap "Photos" | One picture picker | 5 s |
| 47 | Repeated press | Choose `picture.png` | One card | 15 s |
| 48 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 49 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 50 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The message box holds the card of the unsent file again | 90 s |
| 51 | Session ends mid-action | Tap the plus | The sheet is open | 3 s |
| 52 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 53 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" replaces the sheet | 100 s |
| 54 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 55 | Input limits | Set up PHONE-ATTACH too-large.txt | "Attachment not added" with "“too-large.txt” is too large for AGI Cloud (max" and a size | 10 s |
| 56 | Input limits | Set up PHONE-ATTACH empty.txt | "Attachment not added" with "“empty.txt” is empty." | 10 s |
| 57 | Input limits | Set up PHONE-ATTACH drawing.svg, if the picker lets you | "“drawing.svg” isn’t an accepted file type. Attach a JPEG, PNG, GIF, or WebP image instead." A greyed out file is also a pass | 10 s |
| 58 | Input limits | Set up PHONE-ATTACH notes.txt | One card | 10 s |
| 59 | Input limits | Set up PHONE-ATTACH notes.txt | "Already attached" with "notes.txt" and "Each file is attached once.", or a second card if the phone made a new copy; write which | 10 s |
| 60 | Input limits | Set up PHONE-ATTACH with 25 files of different names | Cards up to the limit, then "Some attachments not added" with "A message can carry up to" a number "files." Write the number | 60 s |
| 61 | Empty | Tap the plus on an account whose Library is empty | No "Attach from Library" part and no error | 10 s |
| 62 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 63 | Error | Tap the plus | "Your Library could not load." with "Try again" ("Try loading your Library again") | 15 s |
| 64 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 65 | Error | Tap "Try again" | The Library rows come | 15 s |
| 66 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 67 | Offline | Tap the arrow ("Send message") | "Send files to AGI Cloud?" | 5 s |
| 68 | Offline | Tap "Upload & Send" | "Could not start the chat" with "Could not reach the server. Check your connection and try again." | 20 s |
| 69 | Offline | Tap "OK" | The cards are still above the box, marked "Not sent"; a failed one is read "Retry uploading" and its name, one that could not be added has "Remove the attachment that could not be added" | 5 s |
| 70 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 71 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 72 | Refresh | Tap the AGI icon | The cards are back; a file the phone no longer has is marked "No longer available" | 20 s |

### Pass

Each attachment and mode is visible by the box and can be removed, and a refused file is named.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the name of the file and the words on its card.

### Reset

1. Remove all cards, turn off "Web search", "Deep research" and "Run code", set the style back to "Normal".

## Flow MOBILE-COMPOSER-03: Choose a model, effort, speed, approvals and temporary chat

Covers: `panel:mobile/model-selector-button`, `sheet:mobile/model-picker`, `panel:mobile/model-row`, `panel:mobile/model-filter-chips`, `panel:mobile/speed-control`, `panel:mobile/effort-slider`, `dialog:mobile/composer-effort`, `dialog:mobile/composer-approval-mode-control`, `panel:mobile/temporary-chat-toggle`, `panel:mobile/temporary-chat-banner`, `panel:mobile/mode-toggle`, `dialog:mobile/mode-switch`, `mobile:/models`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat signed in as `lane-mobile`, Cloud mode.
- State: Gate on Normal.
- Anchors: the model name button by the box; at the top a temporary chat icon ("Enable temporary chat"); the plus.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the model name (read as "Model:" and its name) | A sheet of models with "Search models…", groups such as "Recent" and "Favorites", and an x ("Close model picker") | 10 s |
| 2 | Tap "Search models…" ("Search models") | The keyboard opens in the field | 3 s |
| 3 | Type `qa zzz` | "No models matching “qa zzz”" | 3 s |
| 4 | Tap the x in the field ("Clear search") | The list is back | 3 s |
| 5 | Tap a filter chip (read as its name and "models only") | Only that kind is listed | 3 s |
| 6 | Tap a "More" row (read as "More", the maker and "models") | More models of that maker | 3 s |
| 7 | Long-press a model row | It is listed under "Favorites" | 3 s |
| 8 | Tap another model row | The sheet closes and the button names that model | 3 s |
| 9 | Tap the gauge beside it (read as "Reasoning effort:" and a level); BLOCKED for a model without one | A slider with level names | 3 s |
| 10 | Drag the slider one step (read as "Reasoning effort" and the level) | The level name changes | 3 s |
| 11 | Tap the tick ("Done") | The panel closes | 3 s |
| 12 | Tap the model name | The sheet; a model that offers faster answers shows "Speed" with a switch "Fast" and "Faster answers from the same model, at" a number "the usage, billed to usage credits." | 10 s |
| 13 | Tap the switch ("Fast mode") | It is on; BLOCKED if no model in the list shows "Speed" | 3 s |
| 14 | Tap "Close model picker" | The button shows "Fast" and is read as "Model:" the name ", fast mode on" | 3 s |
| 15 | Tap "Approvals" by the box (read as "Tool approvals:" and the choice) | A sheet "Tool approvals" with "Applies to every chat and session on this account.", choices and "Close". BLOCKED if the control is not by the box | 5 s |
| 16 | Tap another choice | The sheet closes or marks it, and the control names that choice | 5 s |
| 17 | Run `xcrun simctl openurl booted agiworkforce:///models` (Android: `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///models`) | "Models" with "Selected model" ("Change model"), "Favorites", "Recent" and "Browse Models" ("Browse all models") | 10 s |
| 18 | Tap a favourite row ("Select" and the name; a locked one is read "Browse models." the name and its state) | The model is selected | 5 s |
| 19 | Tap "Go back" | The chat | 3 s |
| 20 | Set up PHONE-NEW-CHAT | An empty chat | 5 s |
| 21 | Tap the temporary icon ("Enable temporary chat") | "Turn on temporary chat?" with "Won't appear in history or use memory, and is normally deleted after 30 days.", "Cancel" and "Turn on" | 3 s |
| 22 | Tap "Turn on" | The icon reads "Temporary chat active" and a banner offers "Personalized" and "Unpersonalized", "Learn more" and an x | 3 s |
| 23 | Tap "Unpersonalized" | It is marked | 3 s |
| 24 | Tap "Learn more" ("Learn more about how temporary chats use your data") | The app's privacy settings screen | 8 s |
| 25 | Go back | The chat, still temporary | 5 s |
| 26 | Tap the x on the banner ("Dismiss temporary chat explainer") | The banner goes and the chat stays temporary | 3 s |
| 27 | Tap the temporary icon ("Temporary chat active") | Temporary chat is off | 3 s |
| 28 | Tap the menu button, "Settings" | At the top a switch with "Local" ("Local Mode") and "Cloud" ("AGI Cloud"; signed out "AGI Cloud, sign in required") | 5 s |
| 29 | Tap "Local" | "Local" is marked at once, with no question | 5 s |
| 30 | Tap "Cloud" | "Cloud" is marked at once | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Look at the sheet and the button while they load | "Checking Free models…" or "Loading models…"; the button can read "Model: loading your plan" | 30 s |
| 32 | Repeated press | Tap "Close model picker" | The chat | 3 s |
| 33 | Repeated press | Rapid-tap the model name | One sheet | 5 s |
| 34 | Repeated press | Triple-tap a model row | The sheet closes once and that model is named | 5 s |
| 35 | Session ends while idle | Tap the model name | The sheet is open | 5 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 37 | Session ends while idle | Wait 90 seconds | "Log in or sign up" replaces the sheet | 100 s |
| 38 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 39 | Session ends mid-action | Tap the gauge by the box | The slider | 3 s |
| 40 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 41 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" replaces the slider | 100 s |
| 42 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 43 | Input limits | Tap the model name | The sheet is open | 5 s |
| 44 | Input limits | Type 300 characters into "Search models…" | The field holds them and the sheet does not break | 10 s |
| 45 | Input limits | Type `😀<b>` after the other characters | "No models matching" with the typed characters shown as text | 3 s |
| 46 | Empty | Tap a filter chip while the search words are there | "No models match these filters." or the same "No models matching" line; write which | 3 s |
| 47 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 48 | Error | Open the model picker right after a fresh start of the app | The list from before, or "Retry Free models" ("Retry loading Free models"), or the button reads "Plan not loaded" ("Plan not loaded, retry"). Write which | 30 s |
| 49 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 50 | Error | Tap the retry control if one showed | The list loads | 15 s |
| 51 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 52 | Offline | Tap "Close model picker" | The chat | 3 s |
| 53 | Offline | Tap "Approvals" by the box | The "Tool approvals" sheet; BLOCKED if the control is not there | 5 s |
| 54 | Offline | Tap another choice | The control adds "· Not synced"; the sheet can offer "Retry" ("Retry loading approval default") | 20 s |
| 55 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 56 | Offline | Tap "Retry" in the approval sheet | The choices load | 15 s |
| 57 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 58 | Refresh | Tap the AGI icon | The model last chosen is named on the button | 15 s |
| 59 | Refresh | Tap the temporary icon ("Enable temporary chat") | "Turn on temporary chat?" | 3 s |
| 60 | Refresh | Tap "Turn on" | "Temporary chat active" | 3 s |
| 61 | Refresh | Set up PHONE-SEND `QA short` | The answer arrives in a temporary chat | 20 s |
| 62 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 63 | Refresh | Tap the menu button | The temporary chat is not in the list | 10 s |
| 64 | Refresh | Tap "New chat" | An empty chat | 3 s |
| 65 | Refresh | Tap the temporary icon ("Enable temporary chat") | "Turn on temporary chat?" | 3 s |
| 66 | Refresh | Tap "Turn on" | "Temporary chat active" | 3 s |
| 67 | Refresh | Set up PHONE-SEND `QA html` | The card "Test page" under the answer; it opens as usual | 20 s |
| 68 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 69 | Refresh | Tap the AGI icon | AGI Mobile opens | 15 s |
| 70 | Refresh | Run `xcrun simctl openurl booted agiworkforce:///artifacts` (on Android `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///artifacts`) | The page made in the temporary chat is not listed | 10 s |

### Pass

The model, effort, speed and temporary state on screen are the ones used, and a temporary chat leaves no trace in the list.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the model and effort shown.

### Reset

1. Choose the first model again, effort back, "Fast" off, temporary chat off, mode on "Cloud".

## Flow MOBILE-COMPOSER-04: Compare two models

Covers: `mobile:/chat`, `mobile:/compare`, `panel:mobile/compare-index`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat signed in as `lane-mobile`, Cloud mode.
- State: Gate on Normal.
- Anchors: the AGI mark and a greeting; the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `/compare` | The list shows "/compare", "Compare model responses" | 3 s |
| 2 | Tap it | "Compare Models" with "Compare two models", two model names and a message box | 8 s |
| 3 | Tap the left model name ("Select model 1: currently" and the name) | The model picker | 8 s |
| 4 | Choose another model | The left side names it | 5 s |
| 5 | Type `QA short` | The words are in the box | 3 s |
| 6 | Tap the arrow ("Send message") | "Generating..." under each name, then two answers | 40 s |
| 7 | Look | Each side shows "Time to first token", "Approx tokens" and "Total time"; one is marked "Faster", or both "tie" | 10 s |
| 8 | Tap a measured value (read as the value "from" the model) | Nothing changes | 3 s |
| 9 | Tap "Go back" | The chat | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 11 | Loading | Set up PHONE-COMPARE | The Compare screen | 10 s |
| 12 | Loading | Set up PHONE-SEND `QA wait` | "Generating..." stays under each name for some seconds, then the answers | 60 s |
| 13 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 14 | Repeated press | Type `QA short` | The words are in the box | 3 s |
| 15 | Repeated press | Rapid-tap the arrow | One comparison. A later tap lands on the square and may stop it: then "Stopped before this answer finished." stands under a side | 30 s |
| 16 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 17 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 18 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 19 | Session ends mid-action | Set up PHONE-COMPARE | The Compare screen | 10 s |
| 20 | Session ends mid-action | Set up PHONE-SEND `QA long` | Both answers start | 15 s |
| 21 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 22 | Session ends mid-action | Wait 90 seconds | "Log in or sign up"; no answer text of this account stays on screen | 100 s |
| 23 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 24 | Input limits | Set up PHONE-COMPARE | The Compare screen | 10 s |
| 25 | Input limits | Type three spaces | No arrow appears | 3 s |
| 26 | Input limits | Set up PHONE-ATTACH notes.txt | A card above the box | 10 s |
| 27 | Input limits | Set up PHONE-SEND `QA short` | Both sides say "Compare sends prompt text only. Remove the attachment, or run this prompt in a chat to include it." | 8 s |
| 28 | Empty | Set up PHONE-SIGN-IN free on a logged out phone, and PHONE-COMPARE | "Compare two models" and "Your current plan has fewer than two models available for comparison." with "Go to Chat". Write what shows if the plan offers two | 90 s |
| 29 | Error | Set up PHONE-SIGN-IN lane-mobile and PHONE-COMPARE | The Compare screen | 90 s |
| 30 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 31 | Error | Set up PHONE-SEND `QA short` | Each side shows a red sentence: "The network gate answered instead of the server." or "This model could not respond. Please try again."; write which | 30 s |
| 32 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 33 | Offline | Set up PHONE-SEND `QA short` | A red sentence under each side; write it | 30 s |
| 34 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 35 | Offline | Set up PHONE-SEND `QA short` | Two answers | 40 s |
| 36 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 37 | Refresh | Tap the AGI icon | The chat screen | 15 s |
| 38 | Refresh | Set up PHONE-COMPARE | An empty Compare screen: the last comparison is not kept | 20 s |

### Pass

Compare sends one prompt to two models once.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the two model names and each side's words.

### Reset

1. Delete chats made here. Set up GATE-NORMAL.

## Flow MOBILE-COMPOSER-05: Needs more than this Mac

Covers: `mobile:/chat`, `panel:mobile/chat-input`, `panel:mobile/chat-empty-state`, `panel:mobile/new-chat-connector-suggestions`, `panel:mobile/attachment-preview`, `dialog:mobile/project-selector-bar`, `sheet:mobile/add-to-chat`, `panel:mobile/model-row`, `menu:mobile/style-selector`, `panel:mobile/mode-toggle`, `dialog:mobile/mode-switch`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile, on the screen each step names.
- State: Some of these parts are switched off in this build or need a real phone, a downloaded model or a saved chat with no message. Write BLOCKED with what is missing.
- Anchors: the words each step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open a saved chat that holds no message | "How can I help you?" or a greeting; on plans with connectors, chips "Set up" an app, "All connectors" and "Hide app suggestions" | 10 s |
| 2 | Tap "Set up" and an app | The connector screen for that app | 8 s |
| 3 | Go back | The empty chat | 5 s |
| 4 | Tap "Hide app suggestions" | The chips are gone | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Open a local model that is downloading in the model picker | A ring with "Cancel download" ("Cancel downloading" the name); a model that thinks has a switch "Thinking mode for" its name | 20 s |
| 6 | Repeated press | Look for a "Pair your desktop?" banner ("Pair your desktop", "Scan QR to connect", "Dismiss pairing banner") | Never shown in this build: desktop pairing is switched off | 5 s |
| 7 | Session ends while idle | Look on the chat screen for the project chips "No project" ("Select a project for this chat"), "Clear project" and "Active project: (name). Tap to change" | Not shown: the chat screens open the project list only from the Add to Chat sheet | 5 s |
| 8 | Session ends mid-action | Look in the Add to Chat sheet for "Create video" | Not shown in this build. Where video is on: "Create video", lengths as a number and "seconds", "Back to text chat" | 5 s |
| 9 | Input limits | Look at a style row with a screen reader | It is read "Concise style", with ", selected" on the chosen one; the style sheet closes with "Close style selector" | 5 s |
| 10 | Empty | Look under the greeting in Local mode with no local model | A banner to download a model with "Run AI privately on this device, no account needed."; on a phone that can run none, "No compatible local models" with "Tap to use AGI Cloud instead.", which opens the Cloud sign-in, or Cloud itself when you are signed in | 10 s |
| 11 | Error | Tap a Cloud model in the picker of a Local chat that has messages | "Switch to AGI Cloud?" with "Sign in to use AGI Cloud; your local chat stays on this device.", "Cancel" and "Continue" (the other way round the button is "Switch") | 5 s |
| 12 | Offline | Look at a Cloud chat with the whole network off on a real phone | A bar "You're offline. Local chats still work on this device."; the box says "Offline, message will send on reconnect" | 20 s |
| 13 | Offline | Set up PHONE-SEND `QA short` in that chat | The message is kept in the chat and goes out once when the network returns | 60 s |
| 14 | Refresh | Look at the chat after closing and reopening the app, still offline | The kept message is still there, not sent twice | 20 s |

### Pass

Every step that could be run shows what it says; a step that could not be run is written BLOCKED with what was missing, never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service, device or account was used.

### Reset

1. Delete any chat or file these steps made.
