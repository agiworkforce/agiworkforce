# Phone chat: messages, actions, edit, retry, share and export

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What a person does with messages already in a chat on AGI Mobile: actions, editing, retrying, rating, reporting, exporting, the chat menu and the chats others shared. Tables, code and tool cards are in `chat-answers-and-cards.md`.

## Covers

- `mobile:/chat/[id]`
- `dialog:mobile/message-bubble`
- `sheet:mobile/select-text`
- `dialog:mobile/response-rating-details`
- `panel:mobile/quoted-reply-bar`
- `panel:mobile/message-list`
- `dialog:mobile/message-edit`
- `panel:mobile/send-error-banner`
- `dialog:mobile/rename-conversation`
- `sheet:mobile/conversation-export`
- `sheet:mobile/context-details`
- `panel:mobile/message-content-renderer`
- `panel:mobile/continued-from-divider`
- `panel:mobile/follow-up-suggestions`
- `dialog:mobile/thinking-chip`
- `dialog:mobile/collapsible-sources`
- `dialog:mobile/memory-used-chip`
- `panel:mobile/status-step`
- `panel:mobile/provider-consent-banner`
- `panel:mobile/connector-connect-card`
- `panel:mobile/interactive-card-block`
- `dialog:mobile/report-flag-button`
- `panel:mobile/shared-item-safety-actions`
- `mobile:/shared`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Open AGI Mobile. Tap the menu button at the top left, tap "Settings", tap "Cloud" at the top. On "Log in or sign up", tap "Email address", type the account's address and tap "Continue". If "Enter your password" shows, tap "Use an email code instead". Type `424242`. Agree to the Terms if asked. If "Start a task, then step away" shows, tap its x; if "Protect AGI with App Lock" shows, tap "Skip for now". When "Share with AI providers?" shows, tap "Allow".
- **PHONE-SEND words.** Type the words, then tap the arrow ("Send message").
- **PHONE-ACTIONS message.** Hold a finger on the message for one second.
- **PHONE-ACTION "row" on a message.** Hold a finger on the message for one second, then tap the row.
- **PHONE-MENU.** Tap "Conversation menu", the three dots at the top right of a chat.
- **PHONE-CHOOSE "row".** Tap "Conversation menu", then the row.
- **PHONE-SHARE.** Tap "Conversation menu", "Share", then "Create link".
- **PHONE-REPORT.** Hold a finger on an answer, tap "Report…".
- **PHONE-REPORT-SAVE.** PHONE-REPORT, then tap "Other", then "Save report".
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.

## Flow MOBILE-MSG-01: Act on a message and on an answer

Covers: `mobile:/chat/[id]`, `dialog:mobile/message-bubble`, `sheet:mobile/select-text`, `dialog:mobile/response-rating-details`, `panel:mobile/quoted-reply-bar`, `panel:mobile/message-list`

First run: to confirm

### Preconditions and visual anchors

- Start: A chat signed in as `lane-mobile` (Set up PHONE-SIGN-IN lane-mobile).
- State: The chat holds `QA short` and `QA markdown` with their answers, and one message with an attached `notes.txt`.
- Anchors: your messages at the right, answers at the left; under the newest answer small icons for copy, read aloud, regenerate and three dots; the message box at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-ACTIONS on your message `QA short` | A list from the bottom with the time sent, "Edit Message", "Resend", "Branch Conversation from Here", "Schedule as Task…", "Copy Message", "Select Text", "Delete Message" and "Cancel". A screen reader offers them as "Resend message", "Branch conversation from here", "Schedule as task", "Copy message", "Select text" | 3 s |
| 2 | Tap above the list ("Dismiss message actions") | The list closes and nothing changed | 3 s |
| 3 | Set up PHONE-ACTIONS on the answer | "Retry", "Retry with Another Model", "Branch Conversation from Here", "Copy Message", "Select Text", "Export Message…", "Save as document", "Good Response", "Bad Response", "Report…", "Delete Message" and "Cancel"; a screen reader says "Retry with another model", "Export message", "Good response", "Bad response", later "Remove good response" and "Remove bad response" | 3 s |
| 4 | Tap "Copy Message" | The list closes. While an answer is still coming the row reads "Copy Partial Response" ("Copy partial response") | 3 s |
| 5 | Paste into the message box | The answer's words, with their marks | 3 s |
| 6 | Tap the copy icon under the answer ("Copy") | The icon changes to a tick | 3 s |
| 7 | Tap the speaker ("Read aloud") | A voice reads and the control reads "Stop reading aloud"; a failure says "Read aloud could not play. Try again." | 8 s |
| 8 | Tap "Stop reading aloud" | The voice stops at once | 3 s |
| 9 | Tap the three dots ("More message actions for" the model name) | The same list as step 3 | 3 s |
| 10 | Tap "Good Response" | "Thanks for your feedback" | 5 s |
| 11 | Set up PHONE-ACTIONS on the answer | The list now has "Remove Good Response" | 3 s |
| 12 | Tap "Remove Good Response" | "Rating removed" | 5 s |
| 13 | Double-tap the answer | "Thanks for your feedback": a double tap is a good rating | 5 s |
| 14 | Set up PHONE-ACTION "Bad Response" on the answer | "Tell us more" with reason chips, "Details (optional)", a faded "Submit" and an x ("Close feedback form") | 5 s |
| 15 | Tap one reason | The chip is marked and "Submit" is bright | 3 s |
| 16 | Type `too short` in "What was wrong with this response?" | The words are in the field | 3 s |
| 17 | Tap "Submit" | A ring ("Sending feedback"), then the form closes | 8 s |
| 18 | Set up PHONE-ACTIONS on the answer | The list has "Remove Bad Response" | 3 s |
| 19 | Tap "Remove Bad Response" | "Rating removed" | 5 s |
| 20 | Set up PHONE-ACTIONS on the answer | The list | 3 s |
| 21 | Tap "Select Text" | A sheet "Select Text" with the message ("Message text"), "Select part of the message to quote it in your reply." and "Close" | 3 s |
| 22 | Long-press a word | The phone's selection handles stand around the word | 3 s |
| 23 | Tap "Quote in reply" | A bar with the word stands above the message box | 3 s |
| 24 | Tap the x on the bar ("Dismiss reply") | The bar is gone | 3 s |
| 25 | Tap the file card in your message ("File attachment: notes.txt") | The file opens or the share sheet shows it; a file that is gone says "Could not open file" | 8 s |
| 26 | Scroll up until the first message is visible | A round down arrow appears above the message box | 3 s |
| 27 | Tap it ("Scroll to bottom") | The newest line is visible | 3 s |
| 28 | Set up PHONE-ACTIONS on the answer to `QA short` | The list | 3 s |
| 29 | Tap "Delete Message" | "Delete message?" with "This message is removed from this conversation. It cannot be recovered.", "Cancel" and "Delete" | 3 s |
| 30 | Tap "Cancel" | The answer stays | 3 s |
| 31 | Set up PHONE-ACTION "Delete Message" on the same answer | "Delete message?" | 3 s |
| 32 | Tap "Delete" | The answer is gone at once | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 34 | Loading | Double-tap another answer | "Thanks for your feedback" and the chat does not jump | 10 s |
| 35 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 36 | Repeated press | Set up PHONE-ACTIONS on that answer | The list | 3 s |
| 37 | Repeated press | Rapid-tap "Remove Good Response" | The list closes at the first tap and "Rating removed" shows once | 5 s |
| 38 | Repeated press | Set up PHONE-ACTIONS on your last message | The list | 3 s |
| 39 | Repeated press | Tap "Delete Message" | "Delete message?" | 3 s |
| 40 | Repeated press | Triple-tap "Delete" | Only that one message is gone | 8 s |
| 41 | Session ends while idle | Set up PHONE-ACTIONS on an answer | The list | 10 s |
| 42 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 43 | Session ends while idle | Wait 90 seconds | "Log in or sign up" with "Your session ended. Sign in again to continue." replaces the chat | 100 s |
| 44 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The same chat as before | 90 s |
| 45 | Session ends mid-action | Set up PHONE-ACTION "Bad Response" on an answer | "Tell us more" | 10 s |
| 46 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 47 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" replaces it | 100 s |
| 48 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat again | 90 s |
| 49 | Input limits | Set up PHONE-ACTION "Bad Response" on an answer | "Tell us more" with a faded "Submit" while nothing is chosen or typed | 8 s |
| 50 | Input limits | Paste 2001 characters into "Details (optional)" | The field stops at 2,000 characters | 8 s |
| 51 | Input limits | Clear the field | The field is empty | 3 s |
| 52 | Input limits | Type `😀<b>مرحبا` | The characters show as typed | 3 s |
| 53 | Input limits | Tap "Submit" | The form closes | 8 s |
| 54 | Empty | Tap "New chat" at the top | An empty chat: there is no message, so no action list and no icons | 5 s |
| 55 | Error | Open the chat of this flow from the side menu | The messages | 8 s |
| 56 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 57 | Error | Set up PHONE-ACTION "Delete Message" on an answer | "Delete message?" | 3 s |
| 58 | Error | Tap "Delete" | The message goes, then "Could not delete message" with "Check your connection and try again." and it is back | 15 s |
| 59 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 60 | Offline | Double-tap an answer | "Could not save rating" with a sentence about the connection; write it | 20 s |
| 61 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 62 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 63 | Refresh | Tap the AGI icon | AGI Mobile is in front | 5 s |
| 64 | Refresh | Open the chat from the side menu | The deleted messages stay gone | 15 s |

### Pass

Each action does what its words say, once, a removal asks first, and it stays after a restart.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the menu rows you saw.

### Reset

1. Set up GATE-NORMAL and delete the chat made for this flow.

## Flow MOBILE-MSG-02: Edit, retry, stop, continue and switch between versions

Covers: `dialog:mobile/message-bubble`, `dialog:mobile/message-edit`, `panel:mobile/send-error-banner`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat as `lane-mobile`.
- State: Gate on Normal.
- Anchors: your message at the right; the answer at the left with its icon row; the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SEND `QA short` | "Short answer from the test model." | 15 s |
| 2 | Set up PHONE-ACTIONS on your message | The list | 3 s |
| 3 | Tap "Edit Message" | A box with the message ("Edit message text"), "Cancel" ("Cancel edit") and "Send" ("Submit edit") | 3 s |
| 4 | Tap outside the box ("Dismiss edit dialog") | It closes with no question, nothing was changed | 3 s |
| 5 | Set up PHONE-ACTION "Edit Message" on your message | The box again | 5 s |
| 6 | Clear the field | The grey words "Edit your message…" | 3 s |
| 7 | Type `QA markdown` | The words are in the field | 3 s |
| 8 | Tap "Send" | The message changes, a new answer with a heading comes, and a counter with arrows appears under the message | 30 s |
| 9 | Tap the left arrow (read as "Previous" version or response) | "QA short" and its answer are shown | 3 s |
| 10 | Tap the right arrow (read as "Next") | The newer version | 3 s |
| 11 | Set up PHONE-ACTION "Retry" on the answer | A second answer; the counter reads 2 of 2 | 20 s |
| 12 | Tap "Regenerate response" under the answer | A third answer; 3 of 3 | 20 s |
| 13 | Set up PHONE-ACTION "Retry with Another Model" on the answer | The model picker | 5 s |
| 14 | Tap a model | A new answer with that model's name | 20 s |
| 15 | Set up PHONE-ACTION "Resend" on your message | A new answer | 20 s |
| 16 | Set up PHONE-ACTION "Branch Conversation from Here" on your message | A short message "Conversation branch created" and a chat named with "(branch)" | 10 s |
| 17 | Look at the top of the branch | "Continued from" and the first chat's name, with "Summary" when there is one; "Continued from an earlier chat" when the first chat is gone | 5 s |
| 18 | Set up PHONE-SEND `QA long` | Numbered lines arrive | 10 s |
| 19 | Tap the square | The lines stop, "Response stopped." stands under them and a button "Continue generating" ("Continue generating this response") | 8 s |
| 20 | Tap "Continue generating" | More text arrives in the same answer | 20 s |
| 21 | Set up PHONE-SEND `QA refuse` | A polite refusal as ordinary text | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 23 | Loading | Tap "Regenerate response" | A sign of work at once, the answer some seconds later | 40 s |
| 24 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 25 | Repeated press | Rapid-tap "Regenerate response" | One new answer and one numbered line in Terminal 1: the button is off while it works | 30 s |
| 26 | Session ends while idle | Set up PHONE-ACTIONS on your message | The list | 10 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 28 | Session ends while idle | Wait 90 seconds | "Log in or sign up" with "Your session ended. Sign in again to continue." replaces the chat | 100 s |
| 29 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The same chat as before | 90 s |
| 30 | Session ends mid-action | Set up PHONE-ACTION "Edit Message" on your message | The edit box | 10 s |
| 31 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 32 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" replaces it | 100 s |
| 33 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat again, with the message unchanged | 90 s |
| 34 | Input limits | Set up PHONE-ACTION "Edit Message" on your message | The edit box | 8 s |
| 35 | Input limits | Clear the field | The field is empty and "Send" is greyed out | 3 s |
| 36 | Input limits | Tap "Send" | Nothing happens; the box stays open | 5 s |
| 37 | Input limits | Type `QA short` | The words are in the field and "Send" is no longer greyed out | 8 s |
| 38 | Input limits | Type ` more` | The words are after the message | 3 s |
| 39 | Input limits | Tap "Cancel" | "Discard changes?" with "You have unsaved changes.", "Discard" and "Keep Editing" | 3 s |
| 40 | Input limits | Tap "Keep Editing" | The edit box with the words | 3 s |
| 41 | Input limits | Clear the field | The field is empty | 3 s |
| 42 | Input limits | Type `QA echo 😀 <b>x</b>` | The words are in the field | 3 s |
| 43 | Input limits | Tap "Send" | The answer is "😀 <b>x</b>" with the tags as text | 20 s |
| 44 | Input limits | Set up PHONE-ACTION "Edit Message" on a message with a file | The file with an x ("Remove notes.txt") and "Files you keep stay attached when you send the edit." (or "These stay attached when you send the edit." with no x) | 8 s |
| 45 | Input limits | Tap "Cancel" | The box closes and the file stays | 3 s |
| 46 | Empty | Set up PHONE-SEND `QA empty` | An answer with no words; write which way to try again it offers | 30 s |
| 47 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 48 | Error | Set up PHONE-SEND `QA short` | Under your message "The network gate answered instead of the server." with "Try again"; a bar "Reply failed" with "Switch model" and an x can stand above the box (other failures: "Retry sending message" or "Sign in" on the bar; on Free, while another chat is being answered, "one is already running, in" its name, with "Open that chat", where the answer can be stopped) | 40 s |
| 49 | Error | Tap the x ("Dismiss error") if the bar shows | The bar goes and the failed answer stays | 3 s |
| 50 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 51 | Error | Tap "Try again" | "Short answer from the test model." replaces the failure | 30 s |
| 52 | Error | Set up PHONE-SEND `QA echo sk-test1234567890abcdef1234567890` | The words come back; write whether a note that a secret was hidden shows with "Dismiss" ("Dismiss secret redaction notice") | 20 s |
| 53 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 54 | Offline | Set up PHONE-SEND `QA short` | "Reconnecting…", then "Something went wrong. Please try again." with "Try again"; the message is not queued, the phone itself is online | 40 s |
| 55 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 56 | Offline | Tap "Try again" | The short answer arrives; nothing was sent by itself before the tap | 20 s |
| 57 | Refresh | Set up PHONE-SEND `QA long` | Lines arrive | 10 s |
| 58 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 59 | Refresh | Tap the AGI icon, then the chat in the side menu | The answer goes on, or stands finished; a part with "Continue generating" is also right. Write which, never a ring for ever | 60 s |

### Pass

Every retry and edit keeps the earlier version reachable, and a failure never loses a message.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the version counter and Terminal 1's line numbers.

### Reset

1. Set up GATE-NORMAL and delete the chats made here.

## Flow MOBILE-MSG-03: Use the chat menu, export, share, context and notices

Covers: `mobile:/chat/[id]`, `dialog:mobile/rename-conversation`, `sheet:mobile/conversation-export`, `sheet:mobile/context-details`, `panel:mobile/message-content-renderer`, `panel:mobile/continued-from-divider`, `panel:mobile/follow-up-suggestions`, `dialog:mobile/thinking-chip`, `dialog:mobile/collapsible-sources`, `dialog:mobile/memory-used-chip`, `panel:mobile/status-step`, `panel:mobile/provider-consent-banner`, `panel:mobile/connector-connect-card`, `panel:mobile/interactive-card-block`

First run: to confirm

### Preconditions and visual anchors

- Start: A chat as `lane-mobile` holding `QA think`, `QA table` and `QA search` answers.
- State: The chat belongs to a project, so the header has its chip.
- Anchors: at the top the menu button, the chat title ("Open conversation menu" after it), "New chat" and three dots ("Conversation menu").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the title | A menu with "Share", "Rename", "Pin", "Export", "What is in context", "Move to project", "Duplicate", "Mark as unread", "Report a problem", "Archive" and "Delete" | 3 s |
| 2 | Tap "Rename" | "Rename chat" with "Chat title", "Enter a new title", "Cancel" ("Cancel rename") and "Rename" ("Submit rename") | 3 s |
| 3 | Clear the field | The field is empty | 3 s |
| 4 | Type `QA renamed` | The words are in the field | 3 s |
| 5 | Tap "Rename" | The header reads "QA renamed" | 8 s |
| 6 | Set up PHONE-MENU | The same menu | 3 s |
| 7 | Tap "Export" | "Export Conversation" with "Export as PDF", "Print", "Export as Text", "Export as Markdown", "Copy All Messages" and an x ("Close export menu") | 3 s |
| 8 | Tap "Copy All Messages" | The sheet closes | 5 s |
| 9 | Paste into the message box | All messages of the chat | 3 s |
| 10 | Set up PHONE-CHOOSE "Export" | The export sheet | 5 s |
| 11 | Tap "Export as Text" | The share sheet with a text file | 10 s |
| 12 | Close the share sheet | The chat | 5 s |
| 13 | Set up PHONE-CHOOSE "Export" | The export sheet | 5 s |
| 14 | Tap "Export as PDF" | A ring on the row, then the share sheet with a PDF | 20 s |
| 15 | Close the share sheet | The chat. "Export as Markdown" and "Print" work the same way | 5 s |
| 16 | Set up PHONE-CHOOSE "Export" | The export sheet | 5 s |
| 17 | Swipe the sheet down ("Dismiss export menu") | The sheet closes | 3 s |
| 18 | Set up PHONE-CHOOSE "Share" | "Share a link to this chat?" with "Anyone with the link can read this chat until it expires or you revoke it.", "Cancel" and "Create link" | 5 s |
| 19 | Tap "Create link" | The share sheet with a link | 15 s |
| 20 | Close the share sheet | The chat | 5 s |
| 21 | Set up PHONE-CHOOSE "What is in context" | A sheet "What is in context" with "About" a number "tokens", a bar ("Context used"), an x ("Close context details") and "Start a new chat" | 8 s |
| 22 | Tap the x | The sheet closes | 3 s |
| 23 | Tap "Show reasoning" on the `QA think` answer | A sheet "Thought process" ("Thinking" while it runs) with the thoughts and an x ("Close reasoning") | 3 s |
| 24 | Swipe it down ("Dismiss reasoning") | The answer is shown | 3 s |
| 25 | Look at the `QA search` answer; BLOCKED without a search model | A step such as "Searched the web" (or a title ending "web page on" a site) and small source chips | 5 s |
| 26 | Tap a source chip ("Source 1:" and its name) | The sources sheet | 5 s |
| 27 | Tap "Close" | The sheet is gone | 3 s |
| 28 | Look under the newest answer; write BLOCKED if none come | "Suggested follow-ups": each chip is read "Ask:" and the question, with "Hide" ("Hide suggestions") | 30 s |
| 29 | Tap one chip | It is sent as your message | 15 s |
| 30 | Tap "Hide" when chips show again | The chips are gone | 3 s |
| 31 | Look at the `QA table` answer | A table with "Expand table" and "Download table as CSV" | 5 s |
| 32 | Tap "Expand table" | The table fills the screen | 5 s |
| 33 | Close it | The chat | 5 s |
| 34 | Tap "Download table as CSV" | The share sheet with a CSV file | 10 s |
| 35 | Tap the project chip (read as "Project:" the name ". Opens the project.") | The project page | 8 s |
| 36 | Go back | The chat | 5 s |
| 37 | Tap "New chat" | An empty new chat | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 38 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 39 | Loading | Open an older chat from the side menu | Grey bubble shapes, then the messages | 30 s |
| 40 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 41 | Repeated press | Open the chat "QA renamed" | The chat | 8 s |
| 42 | Repeated press | Set up PHONE-CHOOSE "Share" | "Share a link to this chat?" | 5 s |
| 43 | Repeated press | Triple-tap "Create link" | The question closes at the first tap and one share sheet opens | 15 s |
| 44 | Repeated press | Close the share sheet | The chat | 5 s |
| 45 | Session ends while idle | Set up PHONE-MENU | The menu | 10 s |
| 46 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 47 | Session ends while idle | Wait 90 seconds | "Log in or sign up" with "Your session ended. Sign in again to continue." replaces the chat | 100 s |
| 48 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The same chat as before | 90 s |
| 49 | Session ends mid-action | Set up PHONE-CHOOSE "Rename" | "Rename chat" | 10 s |
| 50 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 51 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" replaces it | 100 s |
| 52 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat named "QA renamed" | 90 s |
| 53 | Input limits | Set up PHONE-CHOOSE "Rename" | "Rename chat" | 5 s |
| 54 | Input limits | Clear the field | The field is empty and "Rename" is greyed out | 3 s |
| 55 | Input limits | Tap "Rename" | Nothing happens; the box stays open | 5 s |
| 56 | Input limits | Look at the box | "Rename chat" is still open with an empty field | 5 s |
| 57 | Input limits | Paste 501 characters | The field stops at 500 | 5 s |
| 58 | Input limits | Clear the field | The field is empty | 3 s |
| 59 | Input limits | Type `😀<b>مرحبا` | The characters show as typed | 3 s |
| 60 | Input limits | Tap "Rename" | The header shows those characters | 8 s |
| 61 | Empty | Tap "New chat" | The new chat page has no chat menu, so there is nothing to export or share | 5 s |
| 62 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 63 | Error | Open a chat not yet opened on this phone | "Messages could not be loaded. Check your connection and retry." with "Retry" | 20 s |
| 64 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 65 | Error | Tap "Retry" | The messages come | 15 s |
| 66 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 67 | Offline | Set up PHONE-SHARE | "Could not create the link" with "Could not reach the server. Check your connection and try again." | 20 s |
| 68 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 69 | Offline | Set up PHONE-SHARE | The share sheet | 20 s |
| 70 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 71 | Refresh | Tap the AGI icon, then the chat in the side menu | The same title and messages | 15 s |

### Pass

Names, exports and links hold exactly this chat, once, and a link is made only after the question.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the menu rows and alert titles.

### Reset

1. Set up GATE-NORMAL, revoke the shared links in Settings, then delete the test chats.

## Flow MOBILE-MSG-04: Report an answer and look at what is shared with you

Covers: `dialog:mobile/report-flag-button`, `panel:mobile/shared-item-safety-actions`, `mobile:/shared`

First run: to confirm

### Preconditions and visual anchors

- Start: A chat as `lane-mobile` with one answer. For steps 10 to 16 sign in as `team-member`.
- State: `team` has shared one project or chat with `team-member` on the web.
- Anchors: "Report…" in an answer's list; the page "Shared with you".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-ACTIONS on an answer | The list | 3 s |
| 2 | Tap "Report…" | A sheet "Report this response" with "Harmful or dangerous", "Inaccurate or misleading", "Offensive or hateful", "Misinformation", "Privacy concern", "Other", "Additional details (optional)", "Email this report to support", a faded "Save report" and "Cancel" | 3 s |
| 3 | Tap "Other" | It is marked and "Save report" is bright | 3 s |
| 4 | Type `qa report` in "Describe the issue..." ("Additional details about the issue") | The words are in the field | 3 s |
| 5 | Tap "Save report" | "Saving report", then "Report submitted for review" with "Your report was sent to the AGI safety team for review." and "Done" | 10 s |
| 6 | Tap "Done" | The sheet closes | 3 s |
| 7 | Set up PHONE-REPORT | The sheet, empty again | 5 s |
| 8 | Tap "Email this report to support"; BLOCKED without a mail account | A tick, with "Opens your mail app with the report filled in." | 3 s |
| 9 | Tap "Other" | It is marked | 3 s |
| 10 | Tap "Save report" | The mail app with the report filled in; close it without sending. "Report saved on this device" with "Send the email in your mail app to reach the support team." | 15 s |
| 11 | Run `xcrun simctl openurl booted agiworkforce:///shared` (Android: `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///shared`) | "Shared with you" with the shared items | 10 s |
| 12 | Tap the three dots on a row ("Report or hide" and the title) | A question with the title, "Report", "Hide" and the owner's name, and "Cancel" | 5 s |
| 13 | Tap "Report" | "Report this item" | 5 s |
| 14 | Tap "Cancel" | The page as before | 5 s |
| 15 | Tap the three dots, then "Hide" with the owner's name | "Hide (name)?" with "Nothing they share will show. Unhide in Shared with you.", "Cancel" and "Hide" | 5 s |
| 16 | Tap "Hide" | Their rows are gone and the name is listed with "Unhide" | 8 s |
| 17 | Tap "Unhide" ("Unhide" and the name) | Their rows are back | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 19 | Loading | Run the `shared` command again | A ring, then the list | 30 s |
| 20 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 21 | Repeated press | Set up PHONE-SIGN-IN lane-mobile | The chat | 90 s |
| 22 | Repeated press | Set up PHONE-REPORT | The report sheet | 90 s |
| 23 | Repeated press | Tap "Other" | It is marked | 3 s |
| 24 | Repeated press | Rapid-tap "Save report" | One report: the button is off after the first tap, then "Done" once | 10 s |
| 25 | Repeated press | Tap "Done" | The chat | 3 s |
| 26 | Session ends while idle | Set up PHONE-REPORT | The report sheet | 5 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 28 | Session ends while idle | Wait 90 seconds | "Log in or sign up" replaces the sheet and the chat | 100 s |
| 29 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat | 90 s |
| 30 | Session ends mid-action | Set up PHONE-REPORT | A new, empty report sheet | 90 s |
| 31 | Session ends mid-action | Type `half a report` | The words are in the field | 3 s |
| 32 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 33 | Session ends mid-action | Wait 90 seconds | "Log in or sign up"; the typed words are not kept | 100 s |
| 34 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat | 90 s |
| 35 | Input limits | Set up PHONE-REPORT | "Save report" is faded with no reason chosen | 90 s |
| 36 | Input limits | Paste 2001 characters into "Describe the issue..." | The field stops at 2,000 | 8 s |
| 37 | Input limits | Clear the field | The field is empty | 3 s |
| 38 | Input limits | Type `😀<b>مرحبا` | The characters show as typed | 3 s |
| 39 | Input limits | Tap "Cancel" | The chat; nothing was saved | 3 s |
| 40 | Empty | Run the `shared` command as an account nothing was shared with | "Nothing shared with you yet" with "What people in your workspace share with you appears here." | 10 s |
| 41 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 42 | Error | Set up PHONE-REPORT-SAVE | "Report queued" with "Saved on this device. It sends as soon as it can." | 20 s |
| 43 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 44 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 45 | Offline | Set up PHONE-REPORT-SAVE | "Report queued" with "Saved on this device. It sends as soon as it can." | 20 s |
| 46 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 47 | Offline | Tap "Done" | The chat | 3 s |
| 48 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 49 | Refresh | Tap the AGI icon | The app opens and sends the queued report by itself; the gate counts it | 30 s |
| 50 | Refresh | Set up PHONE-REPORT | An empty report sheet | 8 s |

### Pass

A report is saved or sent with words that say which, once, and hidden items stay hidden until unhidden.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the report's final title and sentence.

### Reset

1. Unhide anything hidden. Set up GATE-NORMAL.

## Flow MOBILE-MSG-05: Needs more than this Mac

Covers: `dialog:mobile/message-bubble`, `dialog:mobile/message-edit`, `panel:mobile/send-error-banner`, `mobile:/chat/[id]`, `dialog:mobile/report-flag-button`, `sheet:mobile/conversation-export`, `dialog:mobile/memory-used-chip`, `panel:mobile/status-step`, `panel:mobile/provider-consent-banner`, `panel:mobile/connector-connect-card`, `panel:mobile/interactive-card-block`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`.
- State: Each step needs a real phone, a live model or service, or a state the test model cannot make. Without it write BLOCKED with what is missing.
- Anchors: the words each step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Choose a China-based provider's free model | A banner with "Review" ("Review" the maker "provider consent") and "Leave" the maker "turned off" | 8 s |
| 2 | Look at an answer that needs a connected app | A card that offers to connect, "Connecting…" while it opens, and "Retry this turn" | 8 s |
| 3 | Tap the memory chip (read as "Used" saved memories ". Show which") | "Memory" with "These saved memories were part of what this answer was based on.", "Manage memory" and "Close" | 8 s |
| 4 | Tap "Manage memory" | The memory settings | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Look at a run that shows steps | Each step is read "Step:" its name ", status:" its state, with "Show details" then "Hide details"; several read "Step 1 of 2" | 8 s |
| 6 | Repeated press | Look under a safety stop: "This answer was stopped here." | A "Report" button ("Report this refusal as incorrect") opens the feedback form once | 8 s |
| 7 | Session ends while idle | Tap "Save report" on a report of a Local chat while signed out | "Send this report to AGI?" with "Saved on this device. Nothing was sent.", "Send" and "Cancel" | 30 s |
| 8 | Session ends mid-action | Tap "Send" with the server failing | "Report could not be sent. Email it instead." with "Email support instead" | 20 s |
| 9 | Input limits | Tap a format under "Export" of a saved chat that holds no message | "Nothing to Export" with "This conversation has no messages yet." | 8 s |
| 10 | Empty | Open a chat that no longer exists | "This chat is not available" | 10 s |
| 11 | Error | Look for "Switch model" or "Dismiss" after the server changes models | A notice with "Dismiss model substitution notice", or a line with those of "Retry Open that chat Switch model" that help; a chat with no model offers "Choose model" ("Choose a model") and "Dismiss" | 8 s |
| 12 | Error | Look for failed media: a picture or video that could not be made or saved | "Generated image was not saved. Retry image generation.", "Retry video generation" a card ending "Tap to try again." or "Image shown for this session only. It was not saved to your library." | 10 s |
| 13 | Offline | Set up PHONE-SEND `QA short` with the whole network off on a real phone | "You're offline, viewing cached conversations" at the top; the message is marked "queued" ("Message queued offline"), and if it can never go "failed to send" ("Message failed to send") with "Retry" ("Retry sending this message") | 30 s |
| 14 | Offline | Look at a sent picture that was removed from the Library | The picture is read "Attached image:" its name ", unavailable"; a tool row is read "View details:" and its name | 10 s |
| 15 | Refresh | Set up PHONE-CHOOSE "Share link" in a temporary chat | "Save this chat to share it?" with "Saving moves it into your history like any other chat.", "Cancel" and "Save chat"; then "Chat saved" | 15 s |

### Pass

Every step that could be run shows what it says; a step that could not be run is written BLOCKED with what was missing, never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service, device or account was used.

### Reset

1. Delete any chat or report these steps made.
