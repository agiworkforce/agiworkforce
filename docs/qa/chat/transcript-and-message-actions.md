# Transcript and message actions

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The messages of a chat: reading, copying, editing, retrying, versions and branches, rating, reporting, and the notices under an answer. Tables, code, maps and cards inside an answer are in `chat/answer-blocks.md`; tools and approvals in `chat/tools-approvals-and-tasks.md`.

## Covers

- `web:/chat/[sessionId]`
- `panel:web/chat-message-list`
- `menu:web/message-bubble`
- `panel:web/message-bubble`
- `panel:web/editable-message`
- `panel:web/variant-pager`
- `panel:web/branch-navigator`
- `menu:web/action-bar`
- `shortcut:web/copy-last-message`
- `shortcut:web/regenerate-last-message`
- `shortcut:web/copy-last-code-block`
- `panel:web/response-rating-details`
- `dialog:web/report-response`
- `panel:web/follow-up-suggestions`
- `panel:web/citation-past-chats`
- `panel:web/branded-greeting`
- `panel:web/chat-failure-notice`
- `panel:web/transcript-notice`
- `panel:web/work-withheld-notice`
- `panel:web/tool-timeline`
- `panel:web/chat-thinking-block`
- `panel:web/unified-chat-thinking-block`
- `panel:web/inline-tool-call`
- `panel:web/code-execution-block`
- `panel:web/code-execution-output`
- `panel:web/code-run-again`
- `panel:web/deliverable-card`
- `menu:web/slash-command`

## Flow CHAT-TRANSCRIPT-01: Read and copy messages

Covers: `web:/chat/[sessionId]`, `panel:web/chat-failure-notice`, `panel:web/chat-message-list`, `menu:web/message-bubble`, `shortcut:web/copy-last-message`, `shortcut:web/copy-last-code-block`, `panel:web/follow-up-suggestions`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat at `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: a text editor is open to paste into. The README's test files exist.
- Anchors: your messages at the right, answers at the left; a row of small icons under an answer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA code` | The words stand in the field | 2 s |
| 2 | Press Return | A code block of 3 lines between two sentences; under it "Copy message", thumbs up, thumbs down and "More" | 15 s |
| 3 | Click the copy icon under the answer ("Copy message") | It becomes a tick ("Message copied"), and a toast "Copied to clipboard" shows | 2 s |
| 4 | Press Command V in the text editor | The whole answer with its code | 3 s |
| 5 | Press Command Shift X in the browser | A toast "Copied to clipboard" | 3 s |
| 6 | Press Command V in the text editor | Only the 3 code lines | 3 s |
| 7 | Press Command Shift C | A toast "Copied to clipboard" | 3 s |
| 8 | Press Command V in the text editor | The whole of the last answer | 3 s |
| 9 | Hover your own message | Icons "Retry from here", "Edit", "Copy" and "More" | 2 s |
| 10 | Click "Copy" under it ("Copy message") | A tick and the toast "Copied to clipboard"; pasting gives "QA code" | 3 s |
| 11 | Type `QA long` | The words stand in the field | 2 s |
| 12 | Press Return | Numbered lines appear one after the other | 5 s |
| 13 | Scroll up while it runs | The page stays where you put it and a round button "Scroll to bottom" shows | 10 s |
| 14 | Click "Scroll to bottom" | The newest lines, and the button leaves | 3 s |
| 15 | Wait | The answer ends at "Line 120 of 120" | 60 s |
| 16 | Run `yes line \| head -40 \| pbcopy` | Terminal is ready for the next command | 5 s |
| 17 | Press Command V in the message box | Forty lines in the box | 5 s |
| 18 | Press Return | Your message is cut short with "Show more" | 10 s |
| 19 | Click "Show more" | The whole text and "Show less" | 2 s |
| 20 | Click "Show less" | The short form again, with "Show more" | 3 s |
| 21 | Drag `picture.png` into the box | A small picture stands in the message box | 10 s |
| 22 | Type `QA files` | The words stand in the field | 2 s |
| 23 | Press Return | Your message has a small picture | 20 s |
| 24 | Click the picture (read aloud "View picture.png full size") | It opens large | 5 s |
| 25 | Press Escape | The picture closes | 3 s |
| 26 | Look under the last answer | Sometimes small suggestion buttons with "Hide" ("Hide suggestions"). Write whether any came | 15 s |
| 27 | Click a suggestion, where there is one | Its words stand in the message box and nothing is sent | 5 s |
| 28 | Click "Hide", where there is one | The suggestions are gone | 2 s |

A chat that cannot be drawn shows "Chat could not be displayed" (offline: "You are offline") with "Try again" and "Back to chat". A tab that was open while the site was updated can show "Reload to continue" with "Reload page" instead; press it once. No step here can make it happen; report it word for word if you see it.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 30 | Loading | Reload | Grey shapes or a turning ring, then the messages; never an empty chat that claims to be new | 30 s |
| 31 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 32 | Repeated press | Rapid-click a copy icon | One tick, one copy and one toast "Copied to clipboard", not five | 3 s |
| 33 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 34 | Session ends while idle | Look | No message or copy icon of the account | 3 s |
| 35 | Session ends mid-action | Wait 70 seconds | The sign-in page still stands | 75 s |
| 36 | Session ends mid-action | Reload | A sign-in page, or the page headed "Your session expired." with "Sign in again". Write which | 15 s |
| 37 | Session ends mid-action | Set up SIGN-IN premium | The same chat with its messages once | 15 s |
| 38 | Input limits | Type `QA echo <b>x</b> 😀 سلام` | The words stand in the field | 2 s |
| 39 | Input limits | Press Return | Your message shows `<b>x</b>` as typed; the answer shows a bold x with no tags, because answers keep plain formatting; the Arabic reads from right to left | 10 s |
| 40 | Empty | Type `QA empty` | The words stand in the field | 2 s |
| 41 | Empty | Press Return | A row that says no answer came, with a way to try again; never a blank message without icons | 45 s |
| 42 | Error | Open `http://localhost:3000/chat/00000000-0000-0000-0000-000000000000` | A new chat at `/chat` and a toast "This conversation is unavailable. It may have been deleted." | 15 s |
| 43 | Error | Look at the address bar | It ends in `/chat` | 3 s |
| 44 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 5 s |
| 45 | Offline | Scroll and copy | Loaded messages scroll and copy | 5 s |
| 46 | Offline | Reload | Chrome's own page that says there is no internet connection | 10 s |
| 47 | Offline | Set up BROWSER-ONLINE | The list in Chrome's Network tab says "No throttling" | 15 s |
| 48 | Offline | Reload | The chat | 15 s |
| 49 | Refresh | Reload | All messages once, in order, pictures included | 15 s |

### Pass

Every copy gave exactly what it named, and no message was lost or doubled by scrolling, a reload or a bad connection.

### Fail

Take a screenshot of the whole window and what you pasted, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chat and `picture.png` from Library, and run `pnpm dev:accounts reset premium`.

## Flow CHAT-TRANSCRIPT-02: Edit, retry, versions, stop and delete

Covers: `panel:web/editable-message`, `panel:web/variant-pager`, `panel:web/branch-navigator`, `shortcut:web/regenerate-last-message`, `panel:web/transcript-notice`, `panel:web/chat-message-list`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, gate on Normal.
- State: one exchange made with `QA short`.
- Anchors: the pencil ("Edit message") under your message on hover; the circular arrow ("Regenerate response") under the answer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Edit message" under your message | A field with your words (grey words when empty "Edit your message..."), "Cancel" and "Save & Retry" | 2 s |
| 2 | Press Escape | The message as before | 2 s |
| 3 | Click "Edit message" | A field holds your words, with "Cancel" and "Save & Retry" | 2 s |
| 4 | Clear the edit field | The field is empty and "Save & Retry" is greyed out | 2 s |
| 5 | Type `QA echo second` | "Save & Retry" is dark | 2 s |
| 6 | Press Command Return | The new message and the answer "second", with arrows "Previous version" and "Next version" and "2/2" between them under your message | 15 s |
| 7 | Click the left arrow ("Previous version") | The first words and answer return; between the arrows "1/2" (read aloud "Edited message, version 1 of 2") | 3 s |
| 8 | Click the right arrow ("Next version") | The edited words and answer | 3 s |
| 9 | Press Command Shift R | The last answer is made again; arrows "Previous response" and "Next response" with "2/2" (read aloud "Response 2 of 2"). Your edited message keeps its own arrows and "2/2", and its first version does not stand above it as a turn of its own | 15 s |
| 10 | Click "Regenerate response" ("Regenerate") under the answer | A menu with "Try again" and, under "Try again with", the models | 3 s |
| 11 | Click "Try again" | "3/3" (read aloud "Response 3 of 3") | 15 s |
| 12 | Click "Retry from here" under your message (read aloud "Retry from this message") | The reply is made again | 15 s |
| 13 | Type `QA long` | The words stand in the field | 2 s |
| 14 | Press Return | A square ("Stop generation", read aloud "Stop the current response") | 2 s |
| 15 | Click the square ("Stop generation") | "Response stopped." below the text kept so far. "Try again" is in that line only when no word had arrived | 10 s |
| 16 | Click "Regenerate response" | "Try again" is on screen | 3 s |
| 17 | Click "Try again" | A new answer to the same message | 15 s |
| 18 | Type `QA cut` | The words stand in the field | 2 s |
| 19 | Press Return | The half sentence stays, with "The response was interrupted; what arrived is kept." and "Retry" | 60 s |
| 20 | Click "Continue generating" where shown (read aloud "Continue generating this response") | More text is added to the same answer. BLOCKED when not shown | 20 s |
| 21 | Click "More" under the answer ("More message actions") | A menu headed "Sent at" the time and the model | 3 s |
| 22 | Click "Delete" | A question "Delete message?": "This response is removed from the conversation. The message that prompted it stays. This cannot be undone." with "Delete message" | 3 s |
| 23 | Press Escape | Nothing was deleted | 2 s |
| 24 | Click "More" under the answer ("More message actions") | "Delete" is in the menu | 5 s |
| 25 | Click "Delete" | "Delete message" is on screen | 2 s |
| 26 | Click "Delete message" | Only that message is gone | 5 s |

With more than one version of an answer the menu has "Delete this response and what follows" in place of "Delete", and with more than one version of your message "Delete this version and what follows"; the question names how many messages go and what you see next. A message may hold 100,000 characters: over that, the field keeps what you wrote, says by how much it is too long, and "Save & Retry" is greyed out until you shorten it. On a chat that was branched, arrows "Previous branch" and "Next branch" move between the branches.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 20 s |
| 28 | Loading | Click "Regenerate response" | "Try again" is on screen | 2 s |
| 29 | Loading | Click "Try again" | The answer's place shows work at once, never a blank answer | 20 s |
| 30 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 20 s |
| 31 | Repeated press | Type `QA short` | The words are in the box | 2 s |
| 32 | Repeated press | Press Return | The answer and the icons under it | 15 s |
| 33 | Repeated press | Rapid-click "Retry from here" | One new version, one numbered line in Terminal 1 | 20 s |
| 34 | Repeated press | Click "Edit message", change to `QA echo once` | "Save & Retry" is on screen | 2 s |
| 35 | Repeated press | Rapid-click "Save & Retry" | One new version and one numbered line | 20 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 37 | Session ends while idle | Look | No answer or "Regenerate response" of the account | 3 s |
| 38 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 39 | Session ends mid-action | Open the edit field, change text | The page or window is in front and has loaded | 15 s |
| 40 | Session ends mid-action | Set up SESSION-END | The sign-in page or a session message | 15 s |
| 41 | Session ends mid-action | Set up SIGN-IN premium | The first words are intact and the unfinished edit is gone | 15 s |
| 42 | Input limits | Open the edit field | The page or window is in front and has loaded | 2 s |
| 43 | Input limits | Clear it | "Save & Retry" is greyed out | 2 s |
| 44 | Input limits | Run `head -c 100001 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 5 s |
| 45 | Input limits | Press Command V in the edit field | The letters arrive, with "Too long by 1. A message can hold 100,000 characters. Shorten it to save." "Save & Retry" is greyed out | 5 s |
| 46 | Input limits | Press Escape | The field closes and the message is unchanged; nothing is sent | 3 s |
| 47 | Empty | Click "More message actions" under the answer | "Delete" is in the menu | 3 s |
| 48 | Empty | Click "Delete" | "Delete message?" with "Delete message" | 3 s |
| 49 | Empty | Click "Delete message" | The answer is gone, with no red line that the model returned no response | 5 s |
| 50 | Empty | Click "More" under your message | "Delete" is in the menu, or "Delete this version and what follows" when the message has an earlier version | 3 s |
| 51 | Empty | Click that line | "Delete message?" says "The reply it produced stays."; for a version the question names what goes with it | 3 s |
| 52 | Empty | Click "Delete message" | An empty chat that still takes a message. When the message had an earlier version, that version shows with one of its answers and the arrows, also after a reload; two answers one below the other are FAIL | 5 s |
| 53 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 30 s |
| 54 | Error | Click "Regenerate response" | A failure line with "Retry"; the earlier answer is still reachable | 30 s |
| 55 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 15 s |
| 56 | Offline | Click "More message actions" under the answer | "Delete" is in the menu | 3 s |
| 57 | Offline | Click "Delete" | "Delete message?" with "Delete message" | 3 s |
| 58 | Offline | Click "Delete message" | A notice that the message was not deleted, and the message is still there; no "Retry" that makes a new answer instead | 15 s |
| 59 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 60 | Refresh | Reload | The versions and arrows as before; deleted messages stay deleted | 15 s |
| 61 | Refresh | Type `QA long` | The words are in the box | 1 s |
| 62 | Refresh | Press Return | Numbered lines appear | 5 s |
| 63 | Refresh | Click the square ("Stop the current response") | "Response stopped." under the lines | 5 s |
| 64 | Refresh | Click "Regenerate response" | "Try again" is on screen | 3 s |
| 65 | Refresh | Click "Try again" | New lines appear, with "2/2" | 5 s |
| 66 | Refresh | Reload | The new lines are there and go on, with the square stop button. The half answer from before is behind the left arrow | 15 s |
| 67 | Refresh | Set up SECOND-TAB | The chat page opens in the second tab | 10 s |
| 68 | Refresh | Open the same chat in the second tab | The same new lines go on there, with the stop button | 15 s |
| 69 | Refresh | Click the stop button in the second tab | The lines end in both tabs | 15 s |
| 70 | Refresh | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 71 | Refresh | Type `QA echo sent words` in the second tab | The words are in the box | 2 s |
| 72 | Refresh | Switch to the first tab | The same chat with an empty box | 5 s |
| 73 | Refresh | Type `QA long` | The words are in the box | 1 s |
| 74 | Refresh | Press Return | Your message stands in the chat | 3 s |
| 75 | Refresh | Switch to the second tab at once | Your words are still in the box | 1 s |
| 76 | Refresh | Press Return | The box is empty | 2 s |
| 77 | Refresh | Type `next words` in the second tab without waiting | The words are in the box | 2 s |
| 78 | Refresh | Look at the second tab | "This conversation already has a response in progress. Stop it before sending a new message." and a row with a clock above the box: "Not sent: QA echo sent words" with "Put in the message box". "QA long" and its lines show. BLOCKED when the message was queued instead, because the tab had noticed the answer | 20 s |
| 79 | Refresh | Reload the second tab | "next words" is in the box and the row "Not sent: QA echo sent words" is still above it | 30 s |
| 80 | Refresh | Close the second tab | The first tab is in front | 3 s |
| 81 | Refresh | Set up SECOND-TAB | The chat page opens in the second tab | 10 s |
| 82 | Refresh | Open the same chat in the second tab | "next words" is in the box and the row "Not sent: QA echo sent words" is above it, once; the first tab does not show it | 30 s |
| 83 | Refresh | Clear the box in the second tab | The field is empty and the row stays above it | 3 s |
| 84 | Refresh | Type `next words` in the second tab | The words are in the box, apart from the row | 2 s |
| 85 | Refresh | Click "Put in the message box" | Both texts are in the box, one under the other, and the row is gone | 3 s |
| 86 | Refresh | Reload the second tab at once | Both texts are still in the box, and there is no row above it | 30 s |
| 87 | Refresh | Clear the box in the second tab | The field is empty | 2 s |
| 88 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 89 | Refresh | Switch to the first tab | The chat with the lines of "QA long" | 5 s |
| 90 | Refresh | Wait until the stop button is gone | "Line 120 of 120" ends the answer | 90 s |
| 91 | Refresh | Type `QA long` in the first tab | The words are in the box | 1 s |
| 92 | Refresh | Press Return | Numbered lines appear | 5 s |
| 93 | Refresh | Wait until the stop button is gone | "Line 120 of 120" ends the answer | 90 s |
| 94 | Refresh | Switch to the second tab | The same question and answer are there | 10 s |
| 95 | Refresh | Click "Regenerate response" | "Try again" is on screen | 3 s |
| 96 | Refresh | Click "Try again" | New lines appear, with "2/2" | 5 s |
| 97 | Refresh | Switch to the first tab, which asked the question itself | The new lines go on there without a reload, with the stop button. The old answer is behind the left arrow | 15 s |
| 98 | Refresh | Switch to the second tab | The same chat with its message box | 5 s |
| 99 | Refresh | Type `beta` in the second tab | The word is in the box | 10 s |
| 100 | Refresh | Switch to the first tab | The same chat with its message box | 2 s |
| 101 | Refresh | Type `gamma` at once | "gamma" is in the box. When "beta" is not in it as well, it stands above the box as "Not sent: beta" with "Put in the message box", also without a reload | 5 s |
| 102 | Refresh | Reload | The same words in the same two places, each once | 15 s |
| 103 | Refresh | Set up SIGN-IN free | The chat page of the Free account | 60 s |
| 104 | Refresh | Type `QA long` in a new chat | The words are in the box | 2 s |
| 105 | Refresh | Press Return | Numbered lines appear | 5 s |
| 106 | Refresh | Reload | The lines are there and go on, with the square stop button, as on a paid plan | 15 s |
| 107 | Refresh | Set up SECOND-TAB | The chat page opens in the second tab | 10 s |
| 108 | Refresh | Open the same chat in the second tab | The same lines go on there, with the stop button | 15 s |
| 109 | Refresh | Click the stop button in the second tab | The lines end in both tabs, and never "No response was received." under them | 15 s |
| 110 | Refresh | Type `QA long` in the second tab | The words are in the box | 2 s |
| 111 | Refresh | Press Return | Numbered lines appear | 5 s |
| 112 | Refresh | Switch to the first tab | The same lines go on there, with the stop button | 15 s |
| 113 | Refresh | Type `QA echo queued one` | The words are in the box | 2 s |
| 114 | Refresh | Press Return | "Queued" with your words | 3 s |
| 115 | Refresh | Click the stop button | The lines end, and "queued one" is sent and answered by itself; a red line about your plan is FAIL | 20 s |
| 116 | Refresh | Type `QA long` | The words are in the box | 2 s |
| 117 | Refresh | Press Return | Numbered lines appear | 5 s |
| 118 | Refresh | Close the second tab | The first tab is in front | 3 s |
| 119 | Refresh | Click "New chat" | An empty chat; the chat of "QA long" has a turning ring in the list | 5 s |
| 120 | Refresh | Reload | The ring is still at that chat, and goes when its answer ends | 15 s |
| 121 | Refresh | Type `QA echo hello` | The words are in the box | 2 s |
| 122 | Refresh | Press Return | "Your plan allows 1 response at a time and one is already running, in" the name of that chat, "Stop it there or wait for it to finish", with "Open that chat" and "Retry" | 10 s |
| 123 | Refresh | Click "Open that chat" | The lines of "QA long" go on, with the stop button | 15 s |
| 124 | Refresh | Click the stop button | "Response stopped." under the lines | 5 s |
| 125 | Refresh | Set up SIGN-IN premium | The chat page of the first account | 60 s |

### Pass

Each retry or edit made exactly one new version, earlier ones stayed reachable, and delete asked first.

### Fail

Take a screenshot, and write the step number, the version label on screen and the numbered lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL and close the second tab. Delete the chats, and run `pnpm dev:accounts reset premium` and `pnpm dev:accounts reset free`.

## Flow CHAT-TRANSCRIPT-03: Rate, report and use an answer

Covers: `panel:web/response-rating-details`, `dialog:web/report-response`, `menu:web/message-bubble`, `panel:web/citation-past-chats`

First run: to confirm

### Preconditions and visual anchors

- Start: a chat inside a project (Set up MAKE-PROJECT `QA Transcript`, then send `QA short` there), signed in as `premium`, gate on Normal.
- Anchors: thumbs up and down under the answer; "More message actions" (three dots).

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click thumbs up ("Good response") | It is filled | 3 s |
| 2 | Click it again | Empty again ("Remove rating" on hover before the press) | 3 s |
| 3 | Click thumbs down ("Bad response") | A form "Tell us more" with "Not factually correct", "Did not follow instructions", "Incomplete response", "Refused when it should not have", "Wrong style or tone", "Other", a field "Details (optional)" (grey "What was wrong with this response?"), a line about what is saved, "Submit" greyed out | 3 s |
| 4 | Click "Other" | "Submit" is on screen | 2 s |
| 5 | Click "Submit" | A toast "Thanks for your feedback." and the form closes | 5 s |
| 6 | Click thumbs down ("Bad response") | The thumb is empty again and no form opens | 3 s |
| 7 | Click thumbs down ("Bad response") | It is filled and "Tell us more" opens again | 3 s |
| 8 | Click the x ("Close feedback form") | The form closes | 3 s |
| 9 | Open "More" | "Report this response" and "Save as document" are on screen | 3 s |
| 10 | Click "Report this response" | A dialog with reasons "Harmful or dangerous", "Inaccurate or misleading", "Offensive or hateful", "Misinformation", "Privacy concern", "Other", "Details (optional)" ("Tell us more about what went wrong"), a line that the report includes the first 500 characters, "Cancel", "Submit report" greyed out | 3 s |
| 11 | Click "Other" | "Submit report" is on screen | 2 s |
| 12 | Click "Submit report" | The dialog closes; the menu line now reads "Reported" | 10 s |
| 13 | Open "More" | "Pin message" is on screen | 3 s |
| 14 | Click "Pin message" | The line reads "Unpin message" on the next opening | 3 s |
| 15 | Click "Unpin message" | "Pin message" again | 3 s |
| 16 | Click "Read message aloud" | Speech starts and the line says "Stop reading message"; where unavailable, a greyed line says why | 5 s |
| 17 | Click "Share answer text", which shows only where the browser has a share sheet | The system share sheet, or the answer is copied; a failure says "This answer could not be shared" | 5 s |
| 18 | Click "Save to project" | The line says "Saving to project…" | 5 s |
| 19 | Wait | A toast "Saved to " and the project's name; no list of projects opens. The project's sources then show "Answer from" the chat's title and a short code; a second answer saved from the same chat is a second source | 10 s |
| 20 | Open "More" | "Run this on a schedule" is on screen | 5 s |
| 21 | Click "Run this on a schedule" | The Scheduled page with a dialog "New task", its "Task name" and "Task instructions" filled in with this request. Close it without saving | 5 s |
| 22 | Open "More" | "Save as skill" is on screen | 5 s |
| 23 | Click "Save as skill" | No form: "Turn the work we just finished in this chat into a reusable skill I can use again." is sent as your next message | 15 s |
| 24 | Click the three dots ("More message actions"), then "Branch conversation from here" | "Creating branch…", then a toast "Conversation branch created" and a new chat, its name ending in "(branch)", that ends at this answer; the first chat keeps its messages, and both show "1/2" or "2/2" with "Previous branch" and "Next branch" above that answer | 15 s |

A line "Previous chats this answer used" appears when the answer drew on earlier chats; each link reads "Open the source conversation" with its title and date, and opens that chat. BLOCKED on the test model. "Show sources" is in the three dots when the answer has sources.

A request for approval that was set aside with "Write a message instead" has a button "Answer" beside its line; `chat/tools-approvals-and-tasks.md` tests it.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 26 | Loading | Type `QA echo slow` | The words are in the box | 2 s |
| 27 | Loading | Press Return | The answer "slow" with its icons | 40 s |
| 28 | Loading | Click "More message actions" under that answer | "Report this response" is in the menu | 3 s |
| 29 | Loading | Click "Report this response" | The report dialog | 5 s |
| 30 | Loading | Click "Other" | "Submit report" is dark | 3 s |
| 31 | Loading | Click "Submit report" | A turning ring in "Submit report"; "Cancel" is greyed out; then the dialog closes | 30 s |
| 32 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 33 | Repeated press | Type `QA echo again` | The words are in the box | 2 s |
| 34 | Repeated press | Press Return | The answer "again" with its icons | 15 s |
| 35 | Repeated press | Click "More message actions" under that answer | "Report this response" is in the menu | 3 s |
| 36 | Repeated press | Click "Report this response" | The report dialog | 3 s |
| 37 | Repeated press | Click "Other" | "Submit report" is dark | 2 s |
| 38 | Repeated press | Rapid-click "Submit report" | The dialog closes once and one toast says "Reported. Thank you: our trust and safety team will review it." | 10 s |
| 39 | Repeated press | Triple-click thumbs up | It ends filled; the "Tell us more" form may stay shut. After a reload it is still filled | 5 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 41 | Session ends while idle | Wait 70 seconds | The sign-in page still stands | 75 s |
| 42 | Session ends while idle | Look | No answer and no thumbs of the account | 3 s |
| 43 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 44 | Session ends mid-action | Click thumbs down under an answer | "Tell us more" opens | 5 s |
| 45 | Session ends mid-action | Type `half a comment` | The words stand in the field | 2 s |
| 46 | Session ends mid-action | Set up SESSION-END | Your chats and name are gone from the first tab | 15 s |
| 47 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 48 | Session ends mid-action | Click the chat in the sidebar | The chat, with no form open; the comment you had not submitted is gone | 15 s |
| 49 | Input limits | Run `head -c 2100 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 5 s |
| 50 | Input limits | Click thumbs down under an answer that has no rating | "Tell us more" opens | 5 s |
| 51 | Input limits | Press Command V in "Details (optional)" | The field stops at 2,000 characters | 3 s |
| 52 | Input limits | Clear "Details (optional)" | The field is empty and "Submit" is greyed out | 3 s |
| 53 | Input limits | Type three spaces | "Submit" stays greyed out | 2 s |
| 54 | Empty | Press Escape | The form closes | 3 s |
| 55 | Empty | Click "More message actions" under an answer not yet reported | "Report this response" is in the menu | 3 s |
| 56 | Empty | Click "Report this response" | "Submit report" is greyed out until a reason is chosen | 3 s |
| 57 | Error | Click "Other" | "Submit report" is dark | 2 s |
| 58 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 15 s |
| 59 | Error | Click "Submit report" | "Could not send the report. Please try again." and the dialog stays | 15 s |
| 60 | Error | Press Escape | The dialog closes | 3 s |
| 61 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 10 s |
| 62 | Offline | Click thumbs down under an answer that has no rating | "Tell us more" opens | 5 s |
| 63 | Offline | Click "Other" | "Submit" is dark | 2 s |
| 64 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 10 s |
| 65 | Offline | Click "Submit" | "Could not send that. Please try again." in the form, and your choice stays | 10 s |
| 66 | Offline | Set up BROWSER-ONLINE | The list in Chrome's Network tab says "No throttling" | 10 s |
| 67 | Offline | Click "Submit" | "Thanks for your feedback." | 10 s |
| 68 | Refresh | Reload | Ratings, pins and "Reported" are as before | 15 s |

### Pass

Each rating, report and save happened once, failures kept what you typed, and branching left the first chat unchanged.

### Fail

Take a screenshot with the menu or form open, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats and the branch, remove the saved file from the project, delete any schedule or skill made, and reset `premium`.

## Flow CHAT-TRANSCRIPT-04: Thinking, tool steps, code and notices under an answer

Covers: `panel:web/chat-thinking-block`, `panel:web/unified-chat-thinking-block`, `panel:web/tool-timeline`, `panel:web/inline-tool-call`, `panel:web/code-execution-block`, `panel:web/code-execution-output`, `panel:web/code-run-again`, `panel:web/deliverable-card`, `panel:web/work-withheld-notice`, `panel:web/branded-greeting`, `menu:web/slash-command`, `menu:web/action-bar`, `panel:web/message-bubble`, `panel:web/transcript-notice`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, gate on Normal.
- State: web search and code running are available to the account or their steps are BLOCKED.
- Anchors: the question on the page of a new chat; the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the page of a new chat | "What do you want to get done?" above the message box; in a workspace of an organization a grey line under it names the workspace. Only the older Desktop screen asks "What should we build in" a folder's name, which is a button ("Change workspace from" its name) | 5 s |
| 2 | Type `QA think` | The words stand in the field | 2 s |
| 3 | Press Return | A line such as "Thought for" a time, or "Thought process", above "I thought about it, and the answer is 42." | 20 s |
| 4 | Click that line (read aloud "Show agent activity: " and the line) | A second line "Thought for" a time shows under it | 3 s |
| 5 | Click the second line, such as "Thought for 4s" (read aloud with the same words, closed) | The thinking opens and the line is read as open; a second press closes it. Some chats show "Thinking process (… steps)" | 3 s |
| 6 | Type `QA search` | The words stand in the field | 2 s |
| 7 | Press Return with a Google model chosen | A step line while searching, then the whole answer "The first page says yes. The second page says no." with its two sources, also after a reload. A step line is read with its own words, such as "Searched the web", as open or closed. Rows may offer "Show result" and "Hide result" | 45 s |
| 8 | Click a step row | Its details open; a second press closes them | 3 s |
| 9 | Type `QA tool world_time {"places":[{"label":"Tokyo","time_zone":"Asia/Tokyo"}]}` | The words stand in the field | 2 s |
| 10 | Press Return | A step row for the tool; if it asks for approval, see `chat/tools-approvals-and-tasks.md`. A failed or refused one says the tool name then "failed" or "denied" | 20 s |
| 11 | Look for code run steps | With a code sandbox: "Code Execution" or "Code execution" with its output, "Run again" and "Stop". BLOCKED otherwise | 30 s |
| 12 | Look for files the answer made | A card with the file's name and "Download", under "Files this session produced". When the code made more than 8 files, a last line starts "Note:", says how many are not attached and names them. BLOCKED when no file was made | 30 s |
| 13 | Type `/` in the box | A menu of commands and skills; a skill's row says "skill" | 3 s |
| 14 | Press Escape | The menu closes | 2 s |

Other notices, each only in its state: an upgrade line with "Upgrade" for work your plan withholds; "Web search found no results." with "Retry"; "Answered without a web search." with "Search the web"; "Steps and reasoning here won't survive a reload."; a model swap or a hidden secret with "Dismiss"; "Reopen saved chat" after a conflict; "Switch model" and "Retry" on a failed answer. A model swap is closed by "Dismiss" ("Dismiss model substitution notice"), a hidden secret by "Dismiss" ("Dismiss secret redaction notice"). The search notices' buttons are read aloud "Retry this response with web search" and "Send this turn again with a web search required". Parts of a line may be split by a dot "&middot;". For a video answer "Regenerate", "Resume checking", "Try video again", "Download video". In Library and Gallery previews the same messages have "Copy message", "Edit message", "Cancel", "Save", "Retry this response", "Copy code" ("Copied"), "Thumbs up", "Thumbs down", "Previous conversation", "Next conversation", "Read message aloud", "Result" and "Downloading" or "Download" with a file name.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 16 | Loading | Type `QA think` | The words are in the box | 2 s |
| 17 | Loading | Press Return | Three grey lines without words while nothing has arrived | 30 s |
| 18 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 19 | Repeated press | Rapid-click the thinking line | It ends open or shut, never flickering on | 3 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 21 | Session ends while idle | Look | No thinking line or chat of the account | 3 s |
| 22 | Session ends mid-action | Wait 70 seconds | The sign-in page still stands | 75 s |
| 23 | Session ends mid-action | Reload | A sign-in page, or the page headed "Your session expired." with "Sign in again". Write which | 15 s |
| 24 | Session ends mid-action | Set up SIGN-IN premium | The chat with the same answers | 15 s |
| 25 | Input limits | Type `/` then `zzz<b>` | The list closes and the text stays as typed | 3 s |
| 26 | Empty | Open a new chat | No thinking, steps or files anywhere | 5 s |
| 27 | Error | Type `QA refuse` | The words stand in the field | 2 s |
| 28 | Error | Press Return | "I cannot help with that request." as a normal answer | 20 s |
| 29 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 5 s |
| 30 | Offline | Open a step's details | They open from the page | 5 s |
| 31 | Offline | Set up BROWSER-ONLINE | Nothing else changes | 5 s |
| 32 | Refresh | Reload | The thinking line and steps are there, or the notice said they would not survive | 15 s |

### Pass

Each block opened and closed where its words said, and nothing claimed to have run that did not.

### Fail

Take a screenshot with the block open, and write the step number, the model and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Delete the chats and reset `premium`.
