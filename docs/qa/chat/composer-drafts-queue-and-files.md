# Composer: follow-ups, long pastes, drafts, dictation, pictures and video, library files

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The rest of the message box: messages queued while an answer runs, long and code pastes, unsent drafts, dictation, picture and video modes, library files, starters and running a past task again. Writing, sending, attaching, the model and the tools menu are in `chat/composer-new-chat.md`.

## Covers

- `dialog:web/draft-conflict`
- `panel:web/chat-composer-new`
- `panel:web/home-starters`
- `dialog:web/image-mask`
- `panel:web/task-rerun-panel`
- `panel:web/voice-input-button`
- `panel:web/dictation-strip`
- `panel:web/connector-toggle-row`

## Flow CHAT-DRAFTS-01: Send more while an answer runs

Covers: `panel:web/chat-composer-new`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: in Settings, General, "Follow-up behavior" is "Queue". The message box is empty.
- Anchors: the message box ("Message input"); the round button at its bottom right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA long` | An arrow button ("Send message") | 1 s |
| 2 | Press Return | Numbered lines appear; the box is empty with the grey words "Add a message. It waits until this is done." | 5 s |
| 3 | Type `QA echo first` | A blue arrow ("Send update") at the right, with the square stop button in grey left of it | 2 s |
| 4 | Press Return | A row with a clock above the box: "Queued: QA echo first", with a pencil ("Edit") and an x ("Remove"); the box is empty | 2 s |
| 5 | Type `QA echo second` | The words are in the box | 1 s |
| 6 | Click "Send update" | Two rows: "Queued 1 of 2: QA echo first" and "Queued 2 of 2: QA echo second" | 2 s |
| 7 | Click the pencil ("Edit") on the first row | "QA echo first" is in the box again, to change, and no outline is drawn around the box. After Tab to the pencil and Return the outline is there | 2 s |
| 8 | Type ` changed` at the end | The box says "QA echo first changed" | 1 s |
| 9 | Press Return | The first row now reads "QA echo first changed" and there are still two rows | 2 s |
| 10 | Click the x ("Remove") on the second row | One row is left | 2 s |
| 11 | Click "Send now" on that row | The row starts with "Sent to the running reply:" and loses the pencil and the x. BLOCKED for this step when the row has no "Send now" while the answer runs | 5 s |
| 12 | Wait | The long answer ends; then the one queued message left is sent, its row goes, and it is answered "first changed" | 90 s |

While you edit a row it starts with "Editing:". If the answer ends then, nothing is sent, and the rows behind it wait too: press Return to send your new words. A row still there when no answer runs has "Send now" too, and sends it as a new message. The three are read aloud as "Send now: QA echo first changed", "Edit queued message: …" and "Remove queued message: …". With an AGI Agent answering, the grey words read "Tell" the agent's name "what to change".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Type `QA wait` | The words are in the box | 1 s |
| 14 | Loading | Press Return | A sign of work under your message before any words | 3 s |
| 15 | Loading | Type `QA echo held` | "Send update" shows although nothing is written yet | 3 s |
| 16 | Repeated press | Rapid-click "Send update" | One row "Queued: QA echo held", not five | 3 s |
| 17 | Repeated press | Wait | "held" is answered once and Terminal 1 prints one numbered line for it | 30 s |
| 18 | Session ends while idle | Type `QA long` | The words are in the box | 1 s |
| 19 | Session ends while idle | Press Return | Lines appear | 5 s |
| 20 | Session ends while idle | Type `QA echo kept` | "Send update" shows | 2 s |
| 21 | Session ends while idle | Press Return | A row "Queued: QA echo kept" | 2 s |
| 22 | Session ends mid-action | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself; the answer and the row are gone with it | 75 s |
| 23 | Session ends mid-action | Look | No chat or row of the account, and Terminal 1 printed no line for "QA echo kept" | 5 s |
| 24 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 25 | Input limits | Type `QA long` | The words are in the box | 1 s |
| 26 | Input limits | Press Return | Lines appear | 5 s |
| 27 | Input limits | Type `QA echo <b>😀 سلام` | "Send update" shows | 1 s |
| 28 | Input limits | Press Return | The row shows the tag, the emoji and the Arabic as typed, on one line | 2 s |
| 29 | Input limits | Press Return | Nothing is added: an empty box queues nothing | 2 s |
| 30 | Empty | Click the x ("Remove") on the row | No row and no empty frame above the box | 2 s |
| 31 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 32 | Error | Type `QA echo after` | "Send update" shows while the lines still run | 2 s |
| 33 | Error | Press Return | A row "Queued: QA echo after" | 2 s |
| 34 | Error | Wait | After the lines end, "QA echo after" stands in the transcript once with a failure under it, and its row is gone; it is not answered | 90 s |
| 35 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 36 | Offline | Type `QA echo offline` | The words are in the box | 2 s |
| 37 | Offline | Set up BROWSER-OFFLINE | The arrow button ("Send message") is greyed out | 5 s |
| 38 | Offline | Press Return | "You are offline. Your draft is saved here and can be sent after you reconnect." and nothing is sent | 3 s |
| 39 | Offline | Set up BROWSER-ONLINE | The arrow button is dark again | 5 s |
| 40 | Refresh | Type `QA long` | The words are in the box | 1 s |
| 41 | Refresh | Press Return | Lines appear | 5 s |
| 42 | Refresh | Type `QA echo lost` | "Send update" shows | 2 s |
| 43 | Refresh | Press Return | A row "Queued: QA echo lost" | 2 s |
| 44 | Refresh | Reload | The row "Queued: QA echo lost" is back above the empty box. If the answer is still running, the row is sent when it ends; if it has ended, the row waits with "Send now" and is not sent by itself | 15 s |
| 45 | Refresh | Type `QA long` | The words are in the box | 2 s |
| 46 | Refresh | Press Return | Lines appear | 5 s |
| 47 | Refresh | Type `QA echo parked` | "Send update" shows | 2 s |
| 48 | Refresh | Press Return | A row "Queued: QA echo parked" | 2 s |
| 49 | Refresh | Click another chat in the sidebar | No row here, and "A queued message is still waiting in the chat you left. It is not sent until you open that chat again." Back in the first chat the row is there | 5 s |

### Pass

Each queued message was sent once, after or into the running answer, or you were told it was not sent. Edit and Cancel changed only the row they were on.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the rows above the box and the numbered lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and close the second tab and browser. Delete the chats you made and run `pnpm dev:accounts reset premium`.

## Flow CHAT-DRAFTS-02: Long pastes, code pastes and unsent drafts

Covers: `panel:web/chat-composer-new`, `dialog:web/draft-conflict`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal. Terminal is open.
- State: two chats exist, A and B, each made with `QA short`. For the idle steps, `premium` is the only account signed in since the last "Log out". A local file store works, or steps 3 to 5 are BLOCKED.
- Anchors: the message box ("Message input"); chats A and B in the sidebar.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click chat A in the sidebar | Its transcript and an empty message box | 5 s |
| 2 | Run `head -c 10000 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready | 2 s |
| 3 | Press Command V in the message box | A card "Pasted text.txt" and "That paste was long, so it was attached as Pasted text.txt instead of filling the message box." | 5 s |
| 4 | Click "Put it back in the message" | The card is gone and the 10,000 letters are in the box | 3 s |
| 5 | Clear the message box | It is empty | 2 s |
| 6 | Press Command V | "Not now" is on screen | 2 s |
| 7 | Click "Not now" | The notice is gone and the card stays | 3 s |
| 8 | Click the x on the card ("Remove Pasted text.txt") | The card is gone | 2 s |
| 9 | Run `printf 'const a = 1;\nconst b = 2;\nconst c = a + b;\n' \| pbcopy` | Terminal is ready | 2 s |
| 10 | Press Command V in the message box | The three lines stand between two lines of three backticks, with "That paste looked like code, so it was wrapped in a code block." | 3 s |
| 11 | Click "Paste as plain text" | The same three lines with no backticks and no notice | 2 s |
| 12 | Clear the message box | The field is empty | 2 s |
| 13 | Press Command V | "Not now" is on screen | 2 s |
| 14 | Click "Not now" | The notice is gone and the code block stays | 3 s |
| 15 | Clear the message box | The field is empty | 2 s |
| 16 | Type `Draft for A` | The words are in the box | 2 s |
| 17 | Click chat B | The box is empty | 5 s |
| 18 | Click chat A | "Draft for A" is back | 5 s |
| 19 | Set up SECOND-TAB | A second tab shows a new chat | 10 s |
| 20 | Open chat A there | "Draft for A" is in the second tab's box | 10 s |
| 21 | Type ` from tab two` at the end, in the second tab | The words are in the box | 2 s |
| 22 | Switch to the first tab | The page or window is in front and has loaded | 15 s |
| 23 | Type ` from tab one` at the end | A message "This draft changed elsewhere. Your text is still here, but has not synced." with "Compare" | 15 s |
| 24 | Click "Compare" | A dialog "Choose which draft to keep" with "Here" and "Elsewhere", "Use the other version" and "Keep this version" | 3 s |
| 25 | Click "Keep this version" | The dialog closes and the box keeps the first tab's words | 5 s |
| 26 | Switch to the second tab | Its message box for chat A | 5 s |
| 27 | Type ` second round` at the end, in the second tab | The words stand in the field, and "This draft changed elsewhere. Your text is still here, but has not synced." shows with "Compare" | 15 s |
| 28 | Switch to the first tab | The first tab keeps its words and shows no conflict | 5 s |
| 29 | Switch to the second tab | The sentence with "Compare" is still there | 5 s |
| 30 | Click "Compare" | "Use the other version" is on screen | 2 s |
| 31 | Click "Use the other version" | The box now holds the first tab's words | 20 s |

The sentence may not come when a tab learned of the other change before you typed; then write "no conflict" for the steps that need it. A row "Not sent: …" above the box holds the older words when you reload right after typing while another tab had saved a draft, or words of a message that was refused. "Put in the message box" puts them in the box and the x ("Remove") takes them away. The row goes by itself once those words are in the chat; a row that names words you can see sent below it is FAIL.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 33 | Loading | Reload | A turning ring, then the chat with the draft in the box; the box does not flash empty and then fill after you could type | 30 s |
| 34 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Repeated press | Clear the message box | The field is empty | 2 s |
| 36 | Repeated press | Run `head -c 10000 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 5 s |
| 37 | Repeated press | Press Command V | A card "Pasted text.txt" and "Put it back in the message" | 5 s |
| 38 | Repeated press | Rapid-click "Put it back in the message" | The 10,000 letters are in the box once, not twice | 5 s |
| 39 | Repeated press | Close the second tab | The first tab is in front, with chat A | 3 s |
| 40 | Session ends while idle | Clear the message box | The field is empty | 2 s |
| 41 | Session ends while idle | Click chat A in the sidebar | Its transcript and the message box | 5 s |
| 42 | Session ends while idle | Type `QA long` | The words are in the box | 1 s |
| 43 | Session ends while idle | Press Return | Lines appear | 5 s |
| 44 | Session ends while idle | Type `QA echo waiting` | "Send update" shows | 2 s |
| 45 | Session ends while idle | Press Return | A row "Queued: QA echo waiting" | 2 s |
| 46 | Session ends while idle | Click chat B | "A queued message is still waiting in the chat you left. It is not sent until you open that chat again." | 5 s |
| 47 | Session ends while idle | Type `Idle draft` | The words stand in the field | 2 s |
| 48 | Session ends while idle | Set up MAKE-PAGE | A framed page "Test page" in a third chat | 20 s |
| 49 | Session ends while idle | Click "Open in panel" | The panel beside the chat | 5 s |
| 50 | Session ends while idle | Click "Source" (the < > button) at the top of the panel | The source of the page | 3 s |
| 51 | Session ends while idle | Click the three-dot button | The list holds "Edit source" | 2 s |
| 52 | Session ends while idle | Click "Edit source" | The text can be typed in | 3 s |
| 53 | Session ends while idle | Type ` two` in the heading "Test page" | resting the pointer on "Save" shows "Draft kept on this device" | 3 s |
| 54 | Session ends while idle | Set up SESSION-IDLE | "Signed out due to inactivity. Anything you had not sent stays on this device for 7 days, or until another account signs in here." The 7 days are BLOCKED: `agi.unsent-work-kept:v1` under Application, Local Storage holds the start time `endedAt` | 920 s |
| 55 | Session ends while idle | Set up SIGN-IN premium | The account button shows your name | 20 s |
| 56 | Session ends while idle | Click chat B | "Idle draft" is in the box, not sent | 5 s |
| 57 | Session ends while idle | Click chat A | The row "Queued: QA echo waiting" with "Send now"; it is not sent by itself. The message box is empty: "Draft for A" and other words you deleted or sent before do not come back | 10 s |
| 58 | Session ends while idle | Click "Send now" | The row goes, and "QA echo waiting" is in the transcript once, answered "waiting" | 30 s |
| 59 | Session ends while idle | Click the chat with "Test page" | The panel or its card; "Restored your unsaved edits to this artifact" once the panel is open, and the source holds "two". Write which; text without "two" is FAIL | 10 s |
| 60 | Session ends mid-action | Click chat B | "Idle draft" is still in the box | 5 s |
| 61 | Session ends mid-action | Set up SESSION-IDLE | The same "Signed out due to inactivity." sentence | 920 s |
| 62 | Session ends mid-action | Set up SIGN-IN free | No chat, draft, queued row or page of `premium` shows anywhere | 30 s |
| 63 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 30 s |
| 64 | Session ends mid-action | Set up SIGN-IN premium | In chat B "Idle draft" is in the box again: the draft of a saved chat belongs to the account | 30 s |
| 65 | Input limits | Run `head -c 100001 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 10 s |
| 66 | Input limits | Clear the box | The field is empty | 2 s |
| 67 | Input limits | Press Command V | A card with "That paste was long, so it was attached as Pasted text.txt", not a filled box | 10 s |
| 68 | Input limits | Click the plus ("Add attachments and tools") | The menu of the message box is open | 2 s |
| 69 | Input limits | Click "Create image" | A chip "Image" with an x stands under the box | 3 s |
| 70 | Input limits | Press Command V | "This paste has 100,001 characters, more than the 100,000 a message can hold, so it was kept out of the message." and "Image mode cannot take it as a file. Leave image mode to attach it.", or "Attach as a file". Write which | 10 s |
| 71 | Input limits | Click the x ("Discard this paste") | The warning is gone | 2 s |
| 72 | Input limits | Click the chip "Image" | Image mode is off and the chip is gone | 2 s |
| 73 | Input limits | Click the x on the card | The card is gone | 2 s |
| 74 | Input limits | Type `<b>😀 سلام` | The words stand in the field | 2 s |
| 75 | Input limits | Switch to B and back | The characters come back exactly, shown as text | 10 s |
| 76 | Empty | Clear the box | The field is empty | 2 s |
| 77 | Empty | Switch to B and back to A | The box is empty; no old draft returns | 10 s |
| 78 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 40 s |
| 79 | Error | Type `Sync me` | The words stand in the field | 2 s |
| 80 | Error | Wait | The words stay. After the retries "This draft couldn't sync to your other devices. Retry when ready." with "Retry" | 40 s |
| 81 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 82 | Error | Click "Retry" | The message goes away | 15 s |
| 83 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 5 s |
| 84 | Offline | Type ` offline` | The words stay in the box | 5 s |
| 85 | Offline | Set up BROWSER-ONLINE | The list in Chrome's Network tab says "No throttling" | 30 s |
| 86 | Offline | Open chat A in the second tab after 10 seconds | The second tab shows the words with " offline" | 30 s |
| 87 | Refresh | Reload at once after typing ` last words` at the end | The draft, with " last words", is still in the box and nothing was sent. After attaching a file, a reload may say "is no longer attached to this draft. Attach it again to send it." | 10 s |

### Pass

No pasted or typed words were lost by a switch of chat, a second tab, a failed save or a reload, and no draft was replaced without your choice.

### Fail

Take a screenshot of both tabs, and write the step number, the words in each box and any message, word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the second tab and clear the boxes of A and B. Delete chats A and B, and run `pnpm dev:accounts reset premium`. Set "Sign out after inactivity" back as it was.

## Flow CHAT-DRAFTS-03: Dictate a message

Covers: `panel:web/voice-input-button`, `panel:web/dictation-strip`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: dictation is on (Settings, Capabilities, Voice). A microphone works and Chrome may use it. A person answers Chrome's question.
- Anchors: the microphone ("Start voice input") left of the round button, bottom right of the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the microphone ("Start voice input") | "Waiting for the microphone…", then moving bars with an x at the left, a square and an arrow | 5 s |
| 2 | Say "What is five plus six" | The bars move | 5 s |
| 3 | Click the square ("Stop recording and edit the transcript") | "Transcribing", then the box holds "What is five plus six?" and nothing was sent | 10 s |
| 4 | Clear the message box | It is empty | 2 s |
| 5 | Click the microphone | Moving bars with an x, a square and an arrow | 5 s |
| 6 | Say the sentence again | The bars | 5 s |
| 7 | Click the arrow in the strip | "Transcribing", then your message "What is five plus six?" is sent and answered | 20 s |
| 8 | Click the microphone | The bars | 5 s |
| 9 | Click the x ("Discard recording") | The message box is back, empty, nothing sent | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 11 | Loading | Click the microphone | Moving bars with an x, a square and an arrow | 10 s |
| 12 | Loading | Say "What is five plus six" | The bars move | 5 s |
| 13 | Loading | Click the square | "Transcribing" with a turning ring stays until the words come | 30 s |
| 14 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 15 | Repeated press | Rapid-click the microphone | One strip and one recording, never two. The later presses land where the square now is: write it if the strip already says "Transcribing" | 3 s |
| 16 | Repeated press | Say "What is five plus six" | The bars move | 5 s |
| 17 | Repeated press | Double-click the arrow | One message and one numbered line in Terminal 1 | 20 s |
| 18 | Session ends while idle | Click the microphone | Moving bars with an x, a square and an arrow | 5 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself; the strip is gone with it | 75 s |
| 20 | Session ends while idle | Look | No strip and no words from the recording | 3 s |
| 21 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 22 | Session ends mid-action | Type `Before` | The words stand in the field | 2 s |
| 23 | Session ends mid-action | Click the microphone | Moving bars with an x, a square and an arrow | 5 s |
| 24 | Session ends mid-action | Set up SESSION-END | Your chats and name are gone from the first tab; no bars | 15 s |
| 25 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 26 | Session ends mid-action | Click the chat in the sidebar | "Before" is in the box again, because the draft of a saved chat belongs to the account, and there is no strip: the recording is gone | 10 s |
| 27 | Input limits | Click the microphone | Moving bars with an x, a square and an arrow | 5 s |
| 28 | Input limits | Wait 3 seconds | The bars stay flat and the strip is still there | 5 s |
| 29 | Input limits | Click the square | The box gets "What is five plus six?" (the test model always hears it) | 10 s |
| 30 | Empty | Click the x ("Dismiss voice input error") when an error shows | The message box is back. BLOCKED when no error came | 3 s |
| 31 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 32 | Error | Click the microphone | Moving bars with an x, a square and an arrow | 5 s |
| 33 | Error | Say "What is five plus six" | The bars move | 5 s |
| 34 | Error | Click the square | "Transcription is unavailable right now. Your recording is kept, so you can try again shortly." with "Try again" | 20 s |
| 35 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 10 s |
| 36 | Error | Click "Try again" | "Transcribing", then the box holds "What is five plus six?" | 10 s |
| 37 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 10 s |
| 38 | Offline | Click the microphone | Moving bars: recording needs no connection | 10 s |
| 39 | Offline | Click the square | "Could not reach transcription. Check your connection and try again." with "Try again" | 15 s |
| 40 | Offline | Set up BROWSER-ONLINE | The list in Chrome's Network tab says "No throttling" | 5 s |
| 41 | Offline | Click the x ("Dismiss voice input error") | The message box is back | 3 s |
| 42 | Offline | Click the microphone | Moving bars with an x, a square and an arrow | 5 s |
| 43 | Offline | Click the x ("Discard recording") | The message box is back | 3 s |
| 44 | Refresh | Click the microphone | Moving bars with an x, a square and an arrow | 5 s |
| 45 | Refresh | Reload | The message box, no strip, no words added | 10 s |

"Try again" after a failed transcription sends the same recording again. A sign-in that has lapsed with the strip still open says "Sign in again to use voice input. Your recording is kept until you leave this page." A recording that reaches the length limit says "Recording stopped at the length limit. What you said so far is being transcribed." States that need their own set-up, each BLOCKED if you cannot make it: refuse the microphone in Chrome, and the strip says "Microphone permission denied. Please allow access in your browser settings."; with no microphone, "No microphone found. Connect one and try again."; a browser that cannot record greys the button, "Voice input not supported in this browser", with the hint "Voice input is not supported in this browser. Try Chrome or Edge."; a used-up allowance shows "Upgrade" in the strip; a new member of a workspace whose seats are used up reads "The usage included with your workspace’s seats is used up for this billing period."

### Pass

Dictation put the words in the box or sent them once, could always be thrown away, and every failure said why.

### Fail

Take a screenshot of the strip, and write the step number, the sentence shown, and whether Chrome asked for the microphone.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and clear the box. Delete the chat of step 7 and run `pnpm dev:accounts reset premium`.

## Flow CHAT-DRAFTS-04: Picture and video mode in the message box

Covers: `panel:web/chat-composer-new`, `dialog:web/image-mask`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: the README's test files; a local file store. Video is not made by the test model.
- Anchors: the plus ("Add attachments and tools"); "Create image" and, under "More", "Create video" in its menu.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the plus ("Add attachments and tools") | The menu of the message box is open | 2 s |
| 2 | Click "Create image" | Under the box a chip "Image" with an x, the shape, "Style" and the model ("Automatic"); grey words "Describe or edit an image" or "Describe the image you want" | 5 s |
| 3 | Click the shape ("Select aspect ratio: Auto") | A list of shapes with a tick at "Auto" | 2 s |
| 4 | Click another shape | The chip names it | 2 s |
| 5 | Click "Style" ("Add a style to the prompt") | "Photorealistic", "Illustration", "Watercolor", "Oil painting", "3D render", "Anime", "Line art", "Pixel art", each with its words | 2 s |
| 6 | Click "Watercolor" | "soft watercolor painting on textured paper" is in the box | 2 s |
| 7 | Click the model ("Select image model") | "Automatic" with "Your Settings choice", then models that say "Paid · " and a maker, or "Free · " a maker's "quota" | 3 s |
| 8 | Choose a "GPT Image" model | The list closes | 2 s |
| 9 | Type ` of a boat` | The arrow is dark | 1 s |
| 10 | Press Return | A blue square with a darker frame appears as the answer | 60 s |
| 11 | Click the plus ("Add attachments and tools") | The menu of the message box is open | 2 s |
| 12 | Click "Create image" | A chip "Image" with an x stands under the box | 3 s |
| 13 | Drag `picture.png` onto the box | A small picture and a chip naming what to do: "Edit" | 10 s |
| 14 | Type `make it green` | The words stand in the field | 2 s |
| 15 | Press Return | Your message shows the picture and "make it green", so it can be seen what was edited; a blue square is the answer | 60 s |
| 16 | Click the plus, "Create image" | A chip "Image" with an x stands under the box | 3 s |
| 17 | Drag `picture.png` onto the box | The small picture and the chip "Edit" again | 10 s |
| 18 | Click that chip ("What to do with the attached image: Edit") | "Edit", "Variation", and "Select an area" with "Paint over the part to redraw" | 2 s |
| 19 | Click "Select an area" | A dialog "Select the area to change" with the picture, "Cancel" and "Use this area" greyed out | 5 s |
| 20 | Drag across part of the picture | The part is painted and "Use this area" is dark | 3 s |
| 21 | Click "Use this area" | The dialog closes, two pictures "picture.png" and "selection.png" stand in the box, and the chip offers "Mask edit" | 5 s |
| 22 | Click "Transparent" ("Transparent background") | It is lit; a second click turns it off. Only for a model that edits | 2 s |
| 23 | Click the chip "Image" ("Exit image generation mode") | Image mode is gone | 2 s |

"Checking image models…" shows while models load; "No image model available" and "This deployment is not ready for image generation." mean none: then steps 7 to 22 are BLOCKED.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 25 | Loading | Reload | The message box with no chip | 20 s |
| 26 | Loading | Click the plus ("Add attachments and tools") | The menu of the message box is open | 2 s |
| 27 | Loading | Click "Create image" | Image mode comes on, with "Checking image models…" before a model name; "Checking your plan…" does not stay | 30 s |
| 28 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 60 s |
| 29 | Repeated press | Type `a red cube` | The words stand in the field | 2 s |
| 30 | Repeated press | Rapid-click the arrow | One picture is made; Terminal 1 prints one "picture" line, and its one numbered line is the safety check | 60 s |
| 31 | Session ends while idle | Type `a red cube` | The words stand in the field | 2 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself, which says "Your session ended. Sign in again to continue." | 75 s |
| 33 | Session ends while idle | Look | No picture was made and no new line shows in Terminal 1 | 5 s |
| 34 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 35 | Session ends mid-action | Click the plus ("Add attachments and tools") | The menu of the message box is open | 2 s |
| 36 | Session ends mid-action | Click "Create image" | A chip "Image" with an x stands under the box | 3 s |
| 37 | Session ends mid-action | Type `a green cube` | The words are in the box | 2 s |
| 38 | Session ends mid-action | Press Return | Your request stands in the transcript | 5 s |
| 39 | Session ends mid-action | Set up SESSION-END | The first tab shows the picture or the sign-in page | 60 s |
| 40 | Session ends mid-action | Set up SIGN-IN premium | The chat holds the request once; no half picture | 15 s |
| 41 | Input limits | Click the plus, "Create image", with `notes.txt` attached | "The attached file is not used here: image generation works from your prompt only." with "Remove attachment" and "Leave image mode"; the arrow is greyed out | 5 s |
| 42 | Input limits | Click "Leave image mode" | Image mode is off and the file is still there | 3 s |
| 43 | Input limits | Click the plus, "Create image" | "Remove attachment" is on screen | 2 s |
| 44 | Input limits | Click "Remove attachment" | The file and the warning are gone ("Remove attachments" for more than one) | 3 s |
| 45 | Input limits | Choose a model that cannot edit, then attach `picture.png` | A warning that it "cannot edit an attached image." with "Use " another model and "Remove attachment". BLOCKED if every model edits | 5 s |
| 46 | Empty | Click the plus, "Create image", with an empty box | With nothing typed there is no arrow: the round button is the sound bars ("Start voice mode") | 2 s |
| 47 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 30 s |
| 48 | Error | Type `x` | The words stand in the field | 2 s |
| 49 | Error | Press Return | A sentence that the picture could not be made; the words are kept | 30 s |
| 50 | Error | Click "Retry model availability" or "Retry free model availability" in the model list, after GATE-NORMAL | The models list fills. BLOCKED when neither line shows | 15 s |
| 51 | Offline | Type `a red cube` | The words stand in the field | 2 s |
| 52 | Offline | Set up BROWSER-OFFLINE | The arrow is greyed out | 3 s |
| 53 | Offline | Set up BROWSER-ONLINE | The arrow is dark again | 5 s |
| 54 | Refresh | Reload | The made pictures are still in the chat | 15 s |

Video mode (turn it on from "Create video"; making is BLOCKED): a chip "Video" with an x ("Exit video generation mode"), grey words "Describe the video you want", buttons "Select video aspect ratio", "Select video quality" (a quality may show a number then "s only", such as "8s only"), "Select video length" with lines such as "8 seconds" shown as "8s", and "Select video model" ("Checking video models…", "No video model available", "This deployment is not ready for video generation."). With one picture attached: "How the attached image is used" with "First frame" or "Reference image"; with several "Reference images". With more than the model takes: "Video takes up to" a number "PNG, JPEG or WebP images." With a picture attached in a normal chat a button "Video" ("Make a video from the attached image", or "Make a video from the attached images") turns this mode on.

### Pass

Each mode said what it does, one press made one picture, and files it cannot use were named with a way out.

### Fail

Take a screenshot of the box and the chips, and write the step number, the model and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, leave picture mode and remove every card. Delete the chat and its pictures in Library, and run `pnpm dev:accounts reset premium`.

## Flow CHAT-DRAFTS-05: Starters, library files, projects and a past task

Covers: `panel:web/home-starters`, `panel:web/task-rerun-panel`, `panel:web/connector-toggle-row`, `panel:web/chat-composer-new`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: for steps 1 to 3 an account without a chat, such as a new one. Then: Library holds `notes.txt` (attach and send it once), one project exists, and for step 13 one finished task is on the Tasks page.
- Anchors: in the row under the message box, "Project"; below it, for an account without a chat, three grey lines of "Create image", "Help me write", "Connect your apps", "Summarize a file", "Explain a topic". With chats and unfinished work there are up to three lines "Continue: " and a chat's name instead, and else nothing.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Help me write" | The box holds "Help me write " with the cursor at its end; nothing sent | 3 s |
| 2 | Clear the box | The field is empty | 2 s |
| 3 | Click "Summarize a file" | The file window; after you choose `notes.txt` the box says "Summarize this file." with the file card. BLOCKED when the third line is "Connect your apps" instead | 10 s |
| 4 | Click the plus, "Add from library" | Your newest files, "notes.txt" among them, and "Browse all"; "Loading files" first | 10 s |
| 5 | Click "notes.txt" | A card "notes.txt" in the box | 10 s |
| 6 | Click "Project" | A list with "Search projects", your project, "Create new project" and "View all projects" | 2 s |
| 7 | Type `zzz` in "Search projects" | "No projects found" | 2 s |
| 8 | Clear the search | The field is empty | 2 s |
| 9 | Click your project | The button names the project, with an x ("Clear project or folder selection") | 3 s |
| 10 | Click that x | The button says "Project" again | 2 s |
| 11 | Open `http://localhost:3000/tasks` | The page or window is in front and has loaded | 10 s |
| 12 | Open a finished task | "Re-run this task" is on screen | 10 s |
| 13 | Click "Re-run this task" | A new chat with the goal in the box, a notice starting "Loaded this task’s goal", a card "Some tools run without asking." with "Not now" and "Review", and "Running a past task again" with "Cancel", "Constraints", "Deliverable", "Tools this task may use", "Web search and browsing" and "Code execution" | 10 s |
| 14 | Type `keep it short` in "Constraints" | The field (grey words "Boundaries, must-avoids, sources to prefer…") shows it; "Deliverable" says "The concrete output you expect (a file, a table, a summary…)" when empty | 2 s |
| 15 | Click the box "Web search and browsing" | Its tick is gone | 2 s |
| 16 | Click "Cancel" beside "Running a past task again" | The panel is gone and the goal stays in the box as an ordinary message | 2 s |

Also reachable only in some states; write BLOCKED with the reason: connected services appear under "Connectors" in the plus menu, each with a tick box; click it once to turn it off and once to turn it on. Other things this box can show. Each needs a state the steps above do not make; write BLOCKED with the reason when you cannot reach it:

- Typed `/status`: a card "Status" with a small table, "Not now" and "Usage details". A chosen skill: a chip with an x (read aloud "Remove", the skill's name, "skill"); a connector's prompt or resource: x "Remove selected connector context".
- Chips of what is on: "Skill: " a name, "Run code", "Office files", and an x "Turn off Deep Research". A reached limit: "Notify me when it resets" and "Upgrade" (see `chat/limits-and-upgrade-cards.md`).
- Free web searches: "Check again" when they could not be counted. A file the model cannot read: "Use Auto" (or "Use Free Auto"), "Remove attachments", "Choose a compatible model"; with none, "See plans with multimodal models".
- A Local model with files or a project: "Switch to a cloud model". AGI Desktop: the file chooser behind "Add photos & files" is read aloud "File upload"; "Choose a different folder" is in the "Project" list.
- Hover texts: "Image model", "Click to exit image generation mode", "Aspect ratio: Auto", "Attached image: Edit", "Return the image on a transparent background", "Click to exit video generation mode".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 18 | Loading | Open `http://localhost:3000/chat` | Starter places are held empty, then filled; nothing below them jumps | 30 s |
| 19 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 10 s |
| 20 | Repeated press | Open the plus | "notes.txt" is on screen | 10 s |
| 21 | Repeated press | Rapid-click "notes.txt" in "Add from library" | One card "notes.txt", not five | 10 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 23 | Session ends while idle | Look | No message box, "Add from library" or file of the account | 3 s |
| 24 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 25 | Session ends mid-action | Type `Half` | The words stand in the field | 2 s |
| 26 | Session ends mid-action | Click "Project" | A list with "Search projects" and your project | 2 s |
| 27 | Session ends mid-action | Click your project | The button names the project | 3 s |
| 28 | Session ends mid-action | Set up SESSION-END | Your chats and name are gone from the first tab | 15 s |
| 29 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 30 | Session ends mid-action | Look at the message box | It is empty and the button says "Project": logging out erases words never sent in a new chat | 5 s |
| 31 | Input limits | Open the project list | The page or window is in front and has loaded | 3 s |
| 32 | Input limits | Type `<b>😀 سلام` | The characters show as typed and "No projects found" | 3 s |
| 33 | Input limits | Run `head -c 2000 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 5 s |
| 34 | Input limits | Open `http://localhost:3000/tasks` | The list of your tasks. BLOCKED up to the paste when no task is finished | 10 s |
| 35 | Input limits | Click a finished task | "Re-run this task" is on the page | 10 s |
| 36 | Input limits | Click "Re-run this task" | "Constraints" is on screen | 10 s |
| 37 | Input limits | Press Command V in "Constraints" | The field stops at 1,000 characters | 3 s |
| 38 | Empty | Open a chat as `free`, its Library emptied first, then "Add from library" | "No files in your library yet." and "Browse all" | 5 s |
| 39 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 15 s |
| 40 | Error | Open the plus and "Add from library" | "The library could not be loaded." | 15 s |
| 41 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 42 | Offline | Click the plus ("Add attachments and tools") | The menu of the message box is open | 5 s |
| 43 | Offline | Click "Add from library" | "notes.txt" is in the list | 10 s |
| 44 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 15 s |
| 45 | Offline | Click "notes.txt" | "Could not reach the server." and no card | 15 s |
| 46 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 47 | Refresh | Reload | The starters again; no file was added by the refused presses | 15 s |

### Pass

A starter only filled the box, every file and project chosen was the one shown, and a past task could be loaded and dropped.

### Fail

Take a screenshot with the list open, and write the step number, what you saw word for word and the account.

### Reset

1. Set up GATE-NORMAL, remove cards, clear the box and the project. Delete the chats and `notes.txt` from Library, and run `pnpm dev:accounts reset premium`.
