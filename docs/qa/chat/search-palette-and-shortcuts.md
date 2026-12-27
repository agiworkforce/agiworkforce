# Search, command palette, shortcuts, slash commands, chat instructions and feedback

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The workspace search window, the search inside one chat, the command palette, the list of keyboard shortcuts, the commands typed with `/`, the instructions of one chat and the feedback form.

## Covers

- `dialog:web/global-search`
- `panel:web/message-search`
- `menu:web/command-palette`
- `dialog:web/keyboard-shortcuts`
- `dialog:web/conversation-instructions`
- `dialog:web/composer-feedback`
- `panel:web/unsent-feedback-reports`
- `shortcut:web/open-search`
- `shortcut:web/show-shortcuts`
- `shortcut:web/set-custom-instructions`
- `shortcut:web/delete-conversation`
- `slash:web/search`
- `slash:web/think`
- `slash:web/image`
- `slash:web/code`
- `slash:web/browser`
- `slash:web/terminal`
- `slash:web/database`

## Flow CHAT-SEARCH-01: Search the workspace and one chat

Covers: `dialog:web/global-search`, `panel:web/message-search`, `shortcut:web/open-search`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: two chats made with `QA echo lantern` and `QA echo harbor`. The search history is empty, or note what it holds.
- Anchors: "Search" in the sidebar; the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Shift F | A window "Search" with the cursor in "Search your workspace", a button "Filters", the row "All", "Artifacts", "Chats", "Code", "Projects", "Scheduled" | 3 s |
| 2 | Look under the row | "Start typing to search. Your recent searches will be listed here." when there is no history, otherwise "Recent searches" with "Clear" | 10 s |
| 3 | Type `lantern` | A ring, then a line that starts "Found 3 results" and three results titled "Test chat QA echo lantern", marked "Chat title", "Your message" and "Reply", each with a date and "lantern" highlighted | 10 s |
| 4 | Click "Filters" | "Message type" with "All messages", "From date" and "To date" with "Select date", and "Include archived conversations" | 3 s |
| 5 | Click "All messages" | A list: "All messages", "My messages", "AI responses", "System messages" | 3 s |
| 6 | Click "My messages" | A "1" after the word "Filters", "Clear filters" appears and the results change | 10 s |
| 7 | Click "Clear filters" | "All messages" again, the number gone | 5 s |
| 8 | Click "Projects" in the row | "Filters" is gone and the result list is for projects: "No results found" with "Try different keywords or clear filters" | 10 s |
| 9 | Click "All" in the row | The three results again | 10 s |
| 10 | Click "Clear" at the end of the field ("Clear search") | The field is empty and what stood there before you typed is back: the list of searches is read only when the window opens | 5 s |
| 11 | Press Escape | The window closes | 3 s |
| 12 | Press Command Shift F | "Recent searches" holds "lantern" | 10 s |
| 13 | Click "Clear" beside "Recent searches" | "Clear search history?", "This removes your recent searches. This cannot be undone.", "Cancel" and "Clear" | 3 s |
| 14 | Click "Clear" in the question | A toast "Cleared" a number "searches from history" and "Your recent searches will be listed here." | 10 s |
| 15 | Type `harbor` | Results titled "Test chat QA echo harbor" | 10 s |
| 16 | Click the result marked "Chat title" | The window closes and that chat opens | 10 s |
| 17 | Press Command F | A bar at the top of the chat with the field "Search messages..." | 3 s |
| 18 | Type `harbor` | "1 of 2 matches" and both words highlighted | 3 s |
| 19 | Press Return | "2 of 2 matches" | 3 s |
| 20 | Press Shift Return | "1 of 2 matches" | 3 s |
| 21 | Hover the down arrow | "Next match (Enter)" | 3 s |
| 22 | Hover the up arrow | "Previous match (Shift+Enter)" | 3 s |
| 23 | Click the down arrow ("Go to next match") | "2 of 2 matches" | 3 s |
| 24 | Click the up arrow ("Go to previous match") | "1 of 2 matches" | 3 s |
| 25 | Hover the x | "Close search (Escape)" | 3 s |
| 26 | Click the x ("Close search") | The bar is gone and nothing is highlighted | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 28 | Loading | Press Command Shift F | The window at once, with a small ring while the history loads | 5 s |
| 29 | Loading | Type `lantern` | A ring in place of the results for about 5 seconds, then the results. "No results found" never shows before the results | 30 s |
| 30 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Repeated press | Press Escape | The window closes | 3 s |
| 32 | Repeated press | Press Command Shift F | One window | 3 s |
| 33 | Repeated press | Press Command Shift F | Still one window | 3 s |
| 34 | Input limits | Clear the field | It is empty | 2 s |
| 35 | Input limits | Type `<b>😀 سلام` | The characters show as text; "No results found" | 10 s |
| 36 | Input limits | Run `head -c 501 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 37 | Input limits | Clear the field | It is empty | 2 s |
| 38 | Input limits | Press Command V | The field holds the letters on one line, and after a moment "Search could not be completed" with "Retry": the longest search is 500 letters | 15 s |
| 39 | Error | Clear the field | It is empty | 2 s |
| 40 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 41 | Error | Type `lantern` | "Search could not be completed" and "Retry" | 20 s |
| 42 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Error | Click "Retry" | The three results | 15 s |
| 44 | Offline | Clear the field | It is empty | 2 s |
| 45 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 46 | Offline | Type `harbor` | "Search could not be completed" and "Retry" | 15 s |
| 47 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 48 | Offline | Click "Retry" | The results | 15 s |
| 49 | Refresh | Reload | No window and no bar is open | 15 s |
| 50 | Session ends while idle | Press Command Shift F | The search window | 3 s |
| 51 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 10 s |
| 52 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 53 | Session ends while idle | Type `harbor` | "Search could not be completed" or a sign-in page. Write which | 20 s |
| 54 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 55 | Session ends mid-action | Press Command Shift F | The search window | 3 s |
| 56 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 57 | Session ends mid-action | Type `harbor` | "Search could not be completed" or a sign-in page, never results. Write which | 20 s |
| 58 | Empty | Set up SIGN-IN new | The account button shows the account | 20 s |
| 59 | Empty | Press Command Shift F | "Start typing to search. Your recent searches will be listed here." | 15 s |

### Pass

Each search found the chat that holds the word, a failure said so with "Retry", and clearing history asked first.

### Fail

Take a screenshot of the window, and write the step number, the words searched and the results shown.

### Reset

1. Set up GATE-NORMAL. Delete the two chats and reset `premium`.

## Flow CHAT-SEARCH-02: Command palette, shortcuts and slash commands

Covers: `menu:web/command-palette`, `dialog:web/keyboard-shortcuts`, `shortcut:web/show-shortcuts`, `shortcut:web/delete-conversation`, `slash:web/search`, `slash:web/think`, `slash:web/image`, `slash:web/code`, `slash:web/browser`, `slash:web/terminal`, `slash:web/database`

First run: to confirm

### Preconditions and visual anchors

- Start: a chat made with `QA short`, signed in as `premium`, window 1280 by 800, gate on Normal, shortcuts at their defaults, model "Auto".
- Anchors: the message box; no window open.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command K | A palette with "Search chats and actions" and, in order, "Quick actions" ("New chat"), "Recents", "Actions", "Preferences". No filter buttons yet | 3 s |
| 2 | Type `settings` | "Go to Settings" under "Actions", and above the list the filters "All", "Chats", "Projects", "Files" | 5 s |
| 3 | Click "Projects" in that row | "No projects found." | 10 s |
| 4 | Click "All" | "Go to Settings" again | 3 s |
| 5 | Clear the field | The full list, with "Tasks", "Go to Billing", "View Pricing", "Search Conversations", "Switch AI Model" with the name of the chosen model beside it, such as "Auto", and a line that starts "Switch to" and ends "Theme" | 3 s |
| 6 | Click "Switch AI Model" | "Switch AI Model" at the top with a back arrow, and "Filter models…" | 5 s |
| 7 | Click the back arrow ("Back to main menu") | The first list | 2 s |
| 8 | Click the x ("Close") | The palette closes | 2 s |
| 9 | Press Command / | "Keyboard shortcuts", "Search shortcuts", groups "App", "Composer" and "Everywhere" (with "Open command palette"), and "Restore defaults" greyed out. A "Code" group shows where the list has Code keys | 3 s |
| 10 | Type `toggle` in "Search shortcuts" | Only the lines with that word | 3 s |
| 11 | Click the switch beside "Toggle sidebar" | The switch is off; "1 shortcut turned off" at the bottom; "Restore defaults" is dark | 3 s |
| 12 | Press Escape | The dialog closes | 3 s |
| 13 | Press Command B | The sidebar does not move | 3 s |
| 14 | Press Command / | The dialog again | 3 s |
| 15 | Click the keys beside "Copy last message" (read as "Change keys for Copy last message, now" and the keys) | "Press keys" (read as "Press the new keys for Copy last message") | 3 s |
| 16 | Press E | "Hold Cmd, and Shift if you like, while you press one key." in red | 3 s |
| 17 | Press Command F | A red line that ends "is already used by Find in chat." | 3 s |
| 18 | Press Command Shift E | The row shows the new keys; "1 shortcut uses your keys" at the bottom | 3 s |
| 19 | Click "Restore defaults" | "Restore default shortcuts?" with "Every key combination you recorded goes back to its default and every shortcut turns back on." and "Restore defaults" | 3 s |
| 20 | Click "Restore defaults" in the question | The keys and the switch are as before; "Restore defaults" is greyed out | 5 s |
| 21 | Press Escape | The dialog closes | 3 s |
| 22 | Type `/` in the message box | A list with a group "Commands" holding "/search", "/think" and, where the model and the server can, "/image" and "/code". "/browser", "/terminal" and "/database" are not in it | 5 s |
| 23 | Click "/think" | The list closes and the box is empty: extended thinking is on for the next message | 3 s |
| 24 | Type `/search cats` | Under the box "/search runs on send with: cats", or "/search needs a model that can search the web. Switch to Auto or a search-capable model, then try again." Write which | 3 s |
| 25 | Clear the message box | The line under it is gone | 2 s |
| 26 | Type `/code print 2` | "/code runs on send with: print 2", or "/code needs a model that can run code on this deployment. Switch models, then try again." Write which | 3 s |
| 27 | Clear the message box | It is empty | 2 s |
| 28 | Type `/terminal ls` | No "runs on send" line: the web chat has no such command | 3 s |
| 29 | Clear the message box | It is empty | 2 s |
| 30 | Type `/browser x` | No "runs on send" line | 3 s |
| 31 | Clear the message box | It is empty | 2 s |
| 32 | Type `/database x` | No "runs on send" line | 3 s |
| 33 | Clear the message box | It is empty | 2 s |
| 34 | Type `/image a red dot` | "/image runs on send with: a red dot", or a sentence why pictures cannot be made. Write which | 5 s |
| 35 | Press Return | With "runs on send": a blue test picture. BLOCKED where step 34 gave a reason | 60 s |
| 36 | Press Command Shift Backspace | "Delete chat?" with "Cancel" and "Delete chat" | 3 s |
| 37 | Press Escape | The chat is still there | 3 s |

In the palette a screen reader adds "Chat", "Message in a chat", "Project", "File", "Project source", "Artifact", "Research report", "Code session" or "Scheduled" after a result, and reads the field as "Command palette search".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 38 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 39 | Loading | Press Command K | The palette at once | 3 s |
| 40 | Loading | Type `zq` | "Searching conversations…", then after about 5 seconds "No commands found." | 30 s |
| 41 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 42 | Repeated press | Press Command K | The palette closes: the same keys open and close it | 3 s |
| 43 | Repeated press | Press Command K | It opens once, with an empty field | 3 s |
| 44 | Input limits | Type `<b>😀` | The characters stand as typed; "No commands found." | 10 s |
| 45 | Empty | Clear the field | The full list again | 3 s |
| 46 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 47 | Error | Type `zq` | "Conversation search is temporarily unavailable." | 20 s |
| 48 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 49 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 2 s |
| 50 | Offline | Type `z` | "Conversation search is temporarily unavailable." | 15 s |
| 51 | Offline | Set up BROWSER-ONLINE | The list says "No throttling" | 2 s |
| 52 | Offline | Press Escape | The palette closes | 3 s |
| 53 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the page | 10 s |
| 54 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 55 | Session ends while idle | Press Command K | The palette, or a sign-in page. Write which | 5 s |
| 56 | Session ends while idle | Type `zq` | "Conversation search is temporarily unavailable.", "No commands found." or the sign-in page. Write which | 20 s |
| 57 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 58 | Session ends mid-action | Type `/search x` | The words are in the box | 2 s |
| 59 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 60 | Session ends mid-action | Press Return | A sign-in page or words that the session ended; nothing is answered | 20 s |
| 61 | Refresh | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 62 | Refresh | Press Command / | The shortcuts dialog | 5 s |
| 63 | Refresh | Click the switch beside "Toggle sidebar" | The switch is off | 3 s |
| 64 | Refresh | Reload | No dialog is open | 15 s |
| 65 | Refresh | Press Command / | "1 shortcut turned off": the choice was kept | 5 s |
| 66 | Refresh | Click "Restore defaults" | The switch is on again at once, with no question, as no keys were changed | 3 s |

### Pass

Every window opened and closed with its keys, and a changed or switched-off shortcut could be put back.

### Fail

Take a screenshot, and write the keys pressed, the step number and what you saw.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, restore default shortcuts.
2. Delete the chats and made pictures, reset `premium`.

## Flow CHAT-SEARCH-03: Instructions for one chat and feedback

Covers: `dialog:web/conversation-instructions`, `shortcut:web/set-custom-instructions`, `dialog:web/composer-feedback`, `panel:web/unsent-feedback-reports`

First run: to confirm

### Preconditions and visual anchors

- Start: a chat made with `QA short`, signed in as `premium`, gate on Normal. `picture.png` and `notes.txt` of the README's test files.
- Anchors: the arrow beside the chat's title ("Conversation options"); the account button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Shift H | The Settings window on Personalization: these keys open the instructions for all chats, not for this one | 10 s |
| 2 | Press Escape | It closes | 3 s |
| 3 | Click the arrow beside the title ("Conversation options") | The menu has "Add chat instructions" | 3 s |
| 4 | Click "Add chat instructions" | "Instructions for this chat", "AGI follows these in every reply in this chat, on top of your account and project instructions. Other chats are not affected.", a field "Instructions" with "For example: answer in Spanish, and keep every reply under 150 words.", "0 / 4000", "Cancel" and "Save" greyed out | 3 s |
| 5 | Type `Answer briefly.` | "15 / 4000" and "Save" is dark | 2 s |
| 6 | Click "Save" | The dialog closes | 10 s |
| 7 | Click the arrow beside the title | The line now reads "Edit chat instructions" | 3 s |
| 8 | Click "Edit chat instructions" | The dialog with "Answer briefly." | 3 s |
| 9 | Clear the field | The button reads "Remove instructions" | 2 s |
| 10 | Click "Remove instructions" | The dialog closes | 10 s |
| 11 | Click the account button | The account menu | 3 s |
| 12 | Hover "Get help" | "Send feedback" in the side list | 3 s |
| 13 | Click "Send feedback" | "Share feedback" with "General feedback", "Something is broken", "Feature request", "Screenshot" with "Capture screen" and "Upload image" and "Optional. A screenshot goes to the AGI team with your note; blur anything private first.", "Details" with "What happened, what did you expect, or what should we build?" and "We include your app version, browser type, current AGI page and, when a conversation is open, its ID. Your prompt and conversation content are not attached.", "Cancel" and "Send feedback" greyed out | 5 s |
| 14 | Click "Upload image" | The file window opens | 3 s |
| 15 | Choose `picture.png` | The picture with a round x on it ("Remove screenshot") | 5 s |
| 16 | Click the x ("Remove screenshot") | "Capture screen" and "Upload image" are back | 2 s |
| 17 | Click "Something is broken" | It is marked, and a ticked box appears: "Attach diagnostics: your build, platform, language, time zone, window size and the last few errors this browser recorded. On unless you turn it off." | 2 s |
| 18 | Click "Details" | The cursor is in the field | 2 s |
| 19 | Type `QA test feedback` | "Send feedback" is dark | 2 s |
| 20 | Click "Send feedback" | A ring in the button, then "Thanks, your feedback was sent." and "Done" | 20 s |
| 21 | Click "Done" | The dialog closes | 3 s |

"Capture screen" asks the browser to share the screen, and only a person answers that question.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Click the arrow beside the title | The menu | 3 s |
| 23 | Loading | Click "Add chat instructions" | The dialog | 3 s |
| 24 | Loading | Type `Be kind.` | "Save" is dark | 2 s |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 26 | Loading | Click "Save" | A ring in "Save", "Cancel" greyed out, and Escape does not close it until the save ends | 3 s |
| 27 | Loading | Wait | The dialog is gone | 30 s |
| 28 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Repeated press | Click the arrow beside the title | The menu | 3 s |
| 30 | Repeated press | Click "Edit chat instructions" | The dialog with "Be kind." | 3 s |
| 31 | Repeated press | Type ` Always.` | "Save" is dark | 2 s |
| 32 | Repeated press | Rapid-click "Save" | The dialog closes once; the gate's page counts one "PUT" for the chat | 10 s |
| 33 | Input limits | Click the arrow beside the title | The menu | 3 s |
| 34 | Input limits | Click "Edit chat instructions" | The dialog | 3 s |
| 35 | Input limits | Clear the field | "0 / 4000" | 2 s |
| 36 | Input limits | Run `head -c 4100 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 37 | Input limits | Press Command V in the field | "4000 / 4000": the rest is not taken | 3 s |
| 38 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 39 | Error | Click "Save" | "Your instructions were not saved. Try again." and the words stay | 20 s |
| 40 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 41 | Offline | Click "Save" | "Your instructions were not saved. Try again." | 15 s |
| 42 | Session ends while idle | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Session ends while idle | Set up SESSION-REVOKED | The dialog is still there | 10 s |
| 44 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 45 | Session ends while idle | Click "Save" | "Your instructions were not saved. Try again." or a sign-in page. Write which | 20 s |
| 46 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 47 | Session ends mid-action | Open the feedback form again from the account button | "Share feedback" | 15 s |
| 48 | Session ends mid-action | Type `Half a report` | The words are in "Details" | 2 s |
| 49 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 50 | Session ends mid-action | Click "Send feedback" | "You are no longer signed in as the person who wrote this. Copy your text, reload the page and send it again." with your words kept, or "Thanks, your feedback was sent." when the page already knows you are signed out, or a sign-in page. Write which | 20 s |
| 51 | Empty | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 52 | Empty | Open the feedback form | "Send feedback" is greyed out while "Details" is empty | 10 s |
| 53 | Input limits | Click "Upload image" | The file window | 3 s |
| 54 | Input limits | Choose `notes.txt`, showing all files if needed | "Attach a PNG, JPEG or WebP image." BLOCKED if the file window will not let you pick it | 5 s |
| 55 | Error | Type `QA failing report` | "Send feedback" is dark | 2 s |
| 56 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 57 | Error | Click "Send feedback" | "Saved. AGI could not take it just now, so it will be sent again soon.", a box "Waiting to be sent (1)" with "Send now", a line "QA failing report" with "Delete", and "Done" | 40 s |
| 58 | Error | Click the line "QA failing report" | It opens: the whole text and "Written" with the date and time | 3 s |
| 59 | Error | Click "Delete" (read aloud "Delete the unsent feedback: QA failing report") | "Delete this unsent feedback?" with "It has not reached AGI. What you wrote is removed from this browser and cannot be recovered." and "Delete" | 3 s |
| 60 | Error | Press Escape | The question closes and the report is still listed | 3 s |
| 61 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 62 | Error | Click "Send now" | "Thanks, your feedback was sent." and no box "Waiting to be sent". When it already went by itself, the same words show without your press | 30 s |
| 63 | Error | Click "Done" | The dialog closes | 3 s |
| 64 | Offline | Open the feedback form again from the account button | "Share feedback" | 10 s |
| 65 | Offline | Type `QA offline report` | The words are in "Details" | 2 s |
| 66 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 2 s |
| 67 | Offline | Click "Send feedback" | "Saved. It will be sent when you're back online." and "Waiting to be sent (1)" | 15 s |
| 68 | Offline | Set up BROWSER-ONLINE | "Thanks, your feedback was sent." and the box "Waiting to be sent" is gone, without a press | 30 s |
| 69 | Offline | Click "Done" | The dialog closes | 3 s |
| 70 | Refresh | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 71 | Refresh | Open the feedback form again from the account button | "Share feedback" | 10 s |
| 72 | Refresh | Type `QA kept report` | The words are in "Details" | 2 s |
| 73 | Refresh | Click "Send feedback" | "Saved. AGI could not take it just now, so it will be sent again soon." | 40 s |
| 74 | Refresh | Reload | The page loads with no dialog | 30 s |
| 75 | Refresh | Open the feedback form again from the account button | "Waiting to be sent (1)" above the form, and "Details" is empty | 10 s |
| 76 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 77 | Refresh | Click "Send now" | The box "Waiting to be sent" is gone | 30 s |
| 78 | Error | Look in the feedback form | A report AGI refused stays in the box with "AGI did not accept this one. Copy what you need, then delete it or send it again.", for 14 days. One that could not be sent for 14 days leaves the line "Your report from" its date "could not be sent." with "OK". BLOCKED: the gate cannot make these | 3 s |
| 79 | Refresh | Press Escape | The dialog closes; saved chat instructions are still behind "Edit chat instructions" | 10 s |

### Pass

Instructions stayed with this chat only, and feedback was sent once, or kept when it failed.

### Fail

Take a screenshot of the dialog, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Delete the chat and reset `premium`.

## Flow CHAT-SEARCH-04: Needs more than this Mac

Covers: `dialog:web/global-search`, `dialog:web/composer-feedback`

First run: to confirm

### Preconditions and visual anchors

- Start: each step is BLOCKED on the local web stack for the reason in its "See".
- Anchors: the search window and an answer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Shift F | In AGI Desktop the row also has "Local Code", with "Search Local Code session titles". BLOCKED: needs the Desktop app | 10 s |
| 2 | Look at results of every kind | "File", "Artifact", "Report", "Code session", "Project source", "Scheduled", "System" or "Message" under a result. BLOCKED: needs that content; "2 searches" chips appear after repeating a search | 10 s |
| 3 | Look under a task's answer | A button with a speech mark that opens "Task feedback". BLOCKED: needs a task | 10 s |
| 4 | Look under a refused answer | "Report issue", which opens "Report an incorrect refusal" with "Explain why this request was appropriate and what response you expected." and "Submit report"; the report reaches staff with a subject that starts "Incorrect safety refusal". BLOCKED: the test model's refusal is not marked as one | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Press Command Shift F | BLOCKED as above | 5 s |
| 6 | Repeated press | Rapid-click "Feedback" | One dialog. BLOCKED as above | 5 s |
| 7 | Session ends while idle | Set up SESSION-REVOKED | BLOCKED as above | 10 s |
| 8 | Session ends mid-action | Set up SESSION-END | BLOCKED as above | 20 s |
| 9 | Input limits | Look at "Details" | It takes at most 10,000 characters | 3 s |
| 10 | Empty | Look | With no folder added, "Local Code" finds nothing | 5 s |
| 11 | Error | Set up GATE-FAILING | BLOCKED as above | 2 s |
| 12 | Offline | Set up GATE-OFFLINE | BLOCKED as above | 2 s |
| 13 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |

### Pass

Each step was BLOCKED with its reason, or was seen where the missing part exists.

### Fail

Take a screenshot and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL.
