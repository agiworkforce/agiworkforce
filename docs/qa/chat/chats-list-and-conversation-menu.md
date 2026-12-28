# Chats and tasks list, the Tasks page and the menu on a chat's title

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The page of all chats and tasks, the menu on a chat's title with export, and the Tasks page with its details and board. The rows in the sidebar are in `chat/sidebar-and-shell.md`; sharing in `chat/share-and-continue.md`.

## Covers

- `web:/chat/chats`
- `menu:web/chats-and-tasks-list`
- `panel:web/frame-chat-not-found`
- `menu:web/conversation-title`
- `dialog:web/enhanced-export`
- `web:/tasks`
- `panel:web/tasks-page`
- `panel:web/task-detail-panel`
- `panel:web/tasks-board`
- `panel:web/task-steer-section`

## Flow CHAT-LIST-01: Find, select and remove chats

Covers: `web:/chat/chats`, `menu:web/chats-and-tasks-list`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/chats`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: chats "Alpha" and "Beta" (make each with `QA short` and rename it), one project "Gamma", no other chats.
- Anchors: the title "Chats and tasks"; "Select", "Filter by All" and "New" at its right; "Search chats and tasks" under it, with the cursor in it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Both chats, the newest first, each with how long ago it changed | 10 s |
| 2 | Type `alp` | Only "Alpha" | 5 s |
| 3 | Clear the field | Both chats | 3 s |
| 4 | Type `zzzz` | "Nothing matches “zzzz”." | 5 s |
| 5 | Clear the field | Both chats | 3 s |
| 6 | Click "Filter by All" | "All" with a mark, "Chats", "Tasks" | 3 s |
| 7 | Click "Tasks" | "No tasks yet." and the button reads "Filter by Tasks" | 3 s |
| 8 | Click "Filter by Tasks" | The same three lines | 3 s |
| 9 | Click "Chats" | Both chats | 3 s |
| 10 | Click "Select" | A box on each row, "Select chats and tasks", "Move to project", "Archive" and "Delete" greyed out; "Select" now reads "Cancel" | 3 s |
| 11 | Click the box of "Alpha" | "1 selected" and the three buttons are dark | 2 s |
| 12 | Click the box of "Beta" | "2 selected" | 2 s |
| 13 | Click "Delete" | "Delete 2 chats?", "These 2 chats and their messages move to Recently deleted in Settings, where you can restore them for 30 days. Their share links stop working and stay off if you restore them. Scheduled tasks that answer in them are paused. Images and videos made in them stay in your library.", "Cancel", "Delete chats" | 3 s |
| 14 | Press Escape | Both are still there and still ticked | 3 s |
| 15 | Click "Move to project" | A list with "Gamma" | 3 s |
| 16 | Click "Gamma" | A toast "Moved 2 conversations to Gamma" and selection is over | 15 s |
| 17 | Click "Select" | The boxes, none ticked | 3 s |
| 18 | Click the box of "Beta" | "1 selected" | 2 s |
| 19 | Click "Archive" | "Beta" leaves the list and selection is over | 15 s |
| 20 | Click "New" | An empty chat | 10 s |
| 21 | Go back | The list with "Alpha" | 15 s |
| 22 | Click "Alpha" | Its transcript | 15 s |

A row of a task is read with "Needs you", "Running" or "Unread"; a chat with no name reads "Untitled chat". A longer history ends with "Load more", which reads "Loading more" while it fetches.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 24 | Loading | Open `http://localhost:3000/chat/chats` | A ring with "Loading chats and tasks", then the list; "No chats or tasks yet" never shows first | 60 s |
| 25 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Repeated press | Click "Select" | The boxes | 3 s |
| 27 | Repeated press | Click the box of "Alpha" | "1 selected" | 2 s |
| 28 | Repeated press | Rapid-click "Archive" | "Alpha" is archived once; the gate's page counts one "PUT" | 15 s |
| 29 | Empty | Look | "No chats or tasks yet. Start one with New." and no "Select" button | 10 s |
| 30 | Empty | Click "New" | An empty chat | 10 s |
| 31 | Input limits | Type `QA short` | The words are in the box | 2 s |
| 32 | Input limits | Press Return | The answer | 15 s |
| 33 | Input limits | Open `http://localhost:3000/chat/chats` | The new chat in the list | 10 s |
| 34 | Input limits | Type `<b>😀 سلام` | "Nothing matches" with the same characters shown as text | 5 s |
| 35 | Input limits | Run `head -c 2000 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 36 | Input limits | Clear the field | The chat is listed | 3 s |
| 37 | Input limits | Press Command V | The field stays one line; "Nothing matches" with the letters, or "Couldn’t search all of your chats and tasks." with "Retry". Write which | 10 s |
| 38 | Error | Clear the field | The chat is listed | 3 s |
| 39 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 40 | Error | Type `zz` | "Couldn’t search all of your chats and tasks." with "Retry" | 10 s |
| 41 | Error | Reload | "Couldn't load your chats and tasks." with "Retry" | 30 s |
| 42 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Error | Click "Retry" under that sentence | The list | 15 s |
| 44 | Offline | Click "Select" | The boxes | 3 s |
| 45 | Offline | Click the box of the chat | "1 selected" | 2 s |
| 46 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 47 | Offline | Click "Delete" | "Delete chat?" with "move to Recently deleted in Settings, where you can restore them for 30 days" and "Delete chat" | 3 s |
| 48 | Offline | Click "Delete chat" | A toast "Could not delete the selected conversations"; the chat stays | 15 s |
| 49 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 50 | Refresh | Reload | The same list; selection is off, the search is empty and the filter reads "Filter by All" | 20 s |
| 51 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the list | 10 s |
| 52 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 53 | Session ends while idle | Type `zz` | "Couldn’t search all of your chats and tasks." or a sign-in page. Write which | 15 s |
| 54 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 55 | Session ends mid-action | Open `http://localhost:3000/chat/chats` | The list | 15 s |
| 56 | Session ends mid-action | Click "Select" | The boxes | 3 s |
| 57 | Session ends mid-action | Click the box of one chat | "1 selected" | 3 s |
| 58 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 59 | Session ends mid-action | Click "Delete" | "Delete chat?", unless the page already asked you to sign in. Write which | 5 s |
| 60 | Session ends mid-action | Click "Delete chat" | "Could not delete the selected conversations" or a sign-in page; nothing is deleted. Write which | 20 s |

### Pass

Search and the filter changed only what shows, delete asked first and removed only what was ticked, and a failure said so.

### Fail

Take a screenshot of the list, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL. Restore and delete "Alpha" and "Beta", delete the other chats and "Gamma", and reset `premium`.

## Flow CHAT-LIST-02: The menu on a chat's title and export

Covers: `menu:web/conversation-title`, `dialog:web/enhanced-export`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat where you sent `QA short`, signed in as `premium`, gate on Normal. One project "Gamma" exists. A text editor is open.
- Anchors: the chat's title at the top left of the chat with three dots behind it ("Conversation options").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the title ("Conversation options") | Four groups: "Pin", "Mark as unread", "Rename", "Copy link"; "Move to project", "Add chat instructions", "Duplicate"; "Share", "Export"; "Archive", "Delete" in red. A grey letter stands behind most of them, such as P behind "Pin", and that key runs the line while the menu is open | 3 s |
| 2 | Click "Rename" | The title is a field ("Rename conversation") with the old name | 3 s |
| 3 | Clear the field | It is empty | 2 s |
| 4 | Type `Named chat` | The words stand in the field | 2 s |
| 5 | Press Return | The title says "Named chat" at once, and the sidebar row follows | 10 s |
| 6 | Click the title | The menu | 3 s |
| 7 | Hover "Move to project" | A side list with "Gamma" | 3 s |
| 8 | Click "Gamma" | The menu closes; no message | 5 s |
| 9 | Click the title | The line now reads "Change project" | 3 s |
| 10 | Hover "Change project" | "Gamma" greyed out, and "Remove from project" | 3 s |
| 11 | Click "Remove from project" | The chat is back in the sidebar's "Recents" | 10 s |
| 12 | Click the title | The menu | 3 s |
| 13 | Hover "Export" | "PDF", "Markdown", "Word and other formats", "Copy as Markdown", "Print" | 3 s |
| 14 | Click "Copy as Markdown" | A toast "Copied to clipboard" | 5 s |
| 15 | Click in the text editor | The cursor is in it | 3 s |
| 16 | Press Command V | The chat as text with its title and both messages | 3 s |
| 17 | Switch to the browser | The chat | 3 s |
| 18 | Click the title | The menu | 3 s |
| 19 | Hover "Export" | The same side list | 3 s |
| 20 | Click "Print" | The browser's print window | 10 s |
| 21 | Press Escape | It closes | 5 s |
| 22 | Click the title | The menu | 3 s |
| 23 | Hover "Export" | The same side list | 3 s |
| 24 | Click "Markdown" | "Export chat", "Choose a format for this chat.", "Markdown" chosen, "PDF", "Word document", "HTML", "JSON", "File name (optional)", two ticked options, a "Summary" with "Messages: 2", "Cancel", "Export Markdown" | 5 s |
| 25 | Click "JSON" | The options are gone and the button reads "Export JSON" | 2 s |
| 26 | Click "Markdown" | "Include metadata (title, date, message count)" and "Include message timestamps" are back | 2 s |
| 27 | Click "Export Markdown" | The dialog closes, a toast "Exported as Markdown" and "named-chat.md" in Downloads | 20 s |
| 28 | Click the title | The menu | 3 s |
| 29 | Click "Duplicate" | A toast "Chat duplicated" and a new chat "Named chat (copy)" with the same two messages. A copy of it is "Named chat (copy 2)" | 20 s |
| 30 | Click the title | The menu of the copy | 3 s |
| 31 | Click "Archive" | An empty chat opens, and a toast "Chat archived" with "Undo" and "View archived" | 10 s |
| 32 | Click "Undo" | The copy is back in the sidebar | 10 s |
| 33 | Click the copy in the sidebar | Its transcript | 10 s |
| 34 | Click the title | The menu | 3 s |
| 35 | Click "Delete" | "Delete chat?" with "Cancel" and "Delete chat" | 3 s |
| 36 | Press Escape | The chat is still there | 3 s |

"Edit chat instructions" replaces "Add chat instructions" once some are set. An archived chat's menu reads "Unarchive", a pinned one "Unpin", an unread one "Mark as read". "Word and other formats" opens the same dialog on "Word document". A temporary chat has no "Pin", "Mark as unread", "Copy link", "Move to project" and "Share", and a grey word "Temporary" after its title opens what that means and the switch "Personalized". "Copy link" says "Link copied. Only you can open it." "Share" is in `chat/share-and-continue.md`.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 37 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 38 | Loading | Reload | A grey bar where the title comes, then the title; "Untitled" never shows | 60 s |
| 39 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 40 | Repeated press | Click the title | The menu | 3 s |
| 41 | Repeated press | Hover "Export" | The side list | 3 s |
| 42 | Repeated press | Click "Markdown" | The dialog | 3 s |
| 43 | Repeated press | Rapid-click "Export Markdown" | The dialog closes; one new file in Downloads | 20 s |
| 44 | Input limits | Click the title | The menu | 3 s |
| 45 | Input limits | Click "Rename" | The field | 3 s |
| 46 | Input limits | Clear the field | It is empty | 2 s |
| 47 | Input limits | Press Return | The old title stays | 3 s |
| 48 | Input limits | Click the title | The menu | 3 s |
| 49 | Input limits | Click "Rename" | The field | 3 s |
| 50 | Input limits | Clear the field | It is empty | 2 s |
| 51 | Input limits | Type `<b>😀 سلام` | The words stand in the field | 2 s |
| 52 | Input limits | Press Return | The title shows the characters as text | 10 s |
| 53 | Input limits | Click the title | The menu | 3 s |
| 54 | Input limits | Click "Rename" | The field | 3 s |
| 55 | Input limits | Run `head -c 501 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 56 | Input limits | Press Command V in the field | The field takes 500 letters and no more, with "A name can hold 500 characters." beside the title | 3 s |
| 57 | Input limits | Press Escape | The title of step 52 is back | 3 s |
| 58 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 59 | Error | Click the title | The menu | 3 s |
| 60 | Error | Click "Rename" | The field | 3 s |
| 61 | Error | Type ` two` | The words stand in the field | 2 s |
| 62 | Error | Press Return | The new title shows, then the old one comes back with a toast "Could not rename this conversation" | 15 s |
| 63 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 2 s |
| 64 | Offline | Click the title | The menu | 3 s |
| 65 | Offline | Hover "Export" | The side list | 3 s |
| 66 | Offline | Click "Markdown" | The dialog | 3 s |
| 67 | Offline | Click "Export Markdown" | "Exported as Markdown": the file is made on this computer | 20 s |
| 68 | Refresh | Set up BROWSER-ONLINE | The list says "No throttling" | 2 s |
| 69 | Refresh | Reload | The title of step 52; no dialog | 20 s |
| 70 | Empty | Open `http://localhost:3000/chat` | A new chat has no title and no menu | 10 s |
| 71 | Session ends while idle | Go back | The chat with its title | 15 s |
| 72 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the chat | 10 s |
| 73 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 74 | Session ends while idle | Click the title | The menu, unless the page already asked you to sign in. Write which | 5 s |
| 75 | Session ends while idle | Click "Duplicate" | "Could not duplicate chat" or a sign-in page; no copy. Write which | 20 s |
| 76 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 77 | Session ends mid-action | Open the chat from the sidebar | The chat | 15 s |
| 78 | Session ends mid-action | Click the title | The menu | 3 s |
| 79 | Session ends mid-action | Click "Rename" | The field | 3 s |
| 80 | Session ends mid-action | Type ` lost` | The words stand in the field | 2 s |
| 81 | Session ends mid-action | Set up SESSION-END | Leaving the tab saves the name first: the first tab shows the new title | 20 s |
| 82 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 83 | Session ends mid-action | Open the chat from the sidebar | The title ends in "lost" | 15 s |

### Pass

Each line did what it says, export made a readable file, a refused change went back with a message, and nothing was removed without a question.

### Fail

Take a screenshot with the menu open, and write the step number, the line and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Delete the chats, the copy, the exported files and "Gamma", reset `premium`.

The "File name (optional)" field shows the chat's title, or "chat-export" for a chat without one; a slow export shows "Exporting...".

## Flow CHAT-LIST-03: The Tasks page with no task

Covers: `web:/tasks`, `panel:web/tasks-page`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/tasks`, signed in as an account that never ran a task (`pnpm dev:accounts list`; `free` if nobody used it for one), gate on Normal.
- Anchors: "Tasks" with "The multi-step tasks your chats ran in the cloud"; "Active", "Needs you", "All", "Archived" (read as "Filter tasks"); "List", "Board" (read as "Task layout").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "No active tasks yet", "Ask for something with several steps in a chat, and its task shows up here. So do research and long tool sessions." and "New chat" | 15 s |
| 2 | Click "Needs you" | "Nothing needs you right now" and "Sessions waiting for your approval, an answer or a resume show up here."; no "New chat" | 10 s |
| 3 | Click "Archived" | "No archived tasks yet" and "Archived tasks stay here until you restore them." | 10 s |
| 4 | Click "All" | "No tasks yet" with "New chat" | 10 s |
| 5 | Click "Board" | "Board" is marked; the empty sentence stays | 3 s |
| 6 | Reload | "Board" is still marked and the filter is back on "Active" | 20 s |
| 7 | Click "List" | "List" is marked | 3 s |
| 8 | Click "New chat" | An empty chat | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 10 | Loading | Open `http://localhost:3000/tasks` | A ring, then the empty sentence; never the sentence first | 60 s |
| 11 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 12 | Repeated press | Rapid-click "All" | One list, "No tasks yet" | 10 s |
| 13 | Input limits | Look | The page has no field to write in | 2 s |
| 14 | Empty | Look | The sentence of step 4 | 2 s |
| 15 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 16 | Error | Click "Active" | "Something went wrong on our side. Try again shortly." with "Retry" | 20 s |
| 17 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Error | Click "Retry" | "No active tasks yet" | 15 s |
| 19 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 20 | Offline | Click "All" | "Could not reach the server." with "Retry" | 15 s |
| 21 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Refresh | Reload | "No active tasks yet" | 20 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the page | 10 s |
| 24 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 25 | Session ends while idle | Click "All" | "Your session has expired. Sign in again to continue." with "Retry", or a sign-in page. Write which | 20 s |
| 26 | Session ends mid-action | Set up SIGN-IN free | The account button shows the account | 20 s |
| 27 | Session ends mid-action | Open `http://localhost:3000/tasks` | The page | 15 s |
| 28 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 29 | Session ends mid-action | Click "Needs you" | The same expired-session sentence or a sign-in page, never an empty success. Write which | 20 s |

### Pass

Each filter said what it holds, a failure said so with "Retry", and the layout choice was kept.

### Fail

Take a screenshot of the page, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and choose "List".

## Flow CHAT-LIST-04: Watch and steer a task

Covers: `panel:web/tasks-page`, `panel:web/task-detail-panel`, `panel:web/tasks-board`, `panel:web/task-steer-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/tasks`, signed in as `premium`, gate on Normal.
- State: at least one finished task from a chat that used tools. If the list is empty, every step is BLOCKED. Steps that name a running, paused or waiting task are BLOCKED without one.
- Anchors: the task's card with its title and state; at the right "Select a task" with "See its progress, outputs and context.".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "All" | The tasks, those that need you first | 15 s |
| 2 | Click a task's title | "Task details" with "Progress · " a count, "Outputs · " a count, "Context", "Cost and usage", "Refresh task details" and "Close task details" | 15 s |
| 3 | Click the open-and-close line "Context" | "Open source chat" and, for a finished task, "Share task" | 3 s |
| 4 | Click "Refresh task details" | The same details again | 10 s |
| 5 | Click "Close task details" | "Select a task" again | 3 s |
| 6 | Click "Board" | Columns of task cards, with "All agents" where you have agents | 5 s |
| 7 | Click "List" | The cards in one list | 5 s |
| 8 | Click "Open chat" on the card | The task's chat | 15 s |
| 9 | Go back | The Tasks page | 15 s |
| 10 | Click "Archive" on the finished task | A ring in the button, then the card leaves "Active" | 15 s |
| 11 | Click "Archived" | The task is there with "Restore" | 10 s |
| 12 | Click "Restore" | It leaves "Archived" | 15 s |
| 13 | Click "Pause" on a running task | The state reads "Pausing" with "Keep working", then paused with "Resume" and a field "Tell the agent what to change when it resumes (optional)" | 60 s |
| 14 | Click "Resume" | It runs again | 60 s |
| 15 | Click "Stop" on a running task | The state reads "Stopped" | 60 s |
| 16 | Look at a task that waits | "Waiting for your approval", "Approve", "Deny" and "Add guidance to steer this run (optional)" | 10 s |

The details can also hold "Re-run this task", "Save as routine", "Download and open" or "Download unavailable for this historical output.", "Why this task failed", "Updating automatically" and, for a task with no steps, "No durable progress entries were recorded.". The card's buttons are read aloud with the task's title ("Pause: ", "Resume: ", "Stop: ", "Archive: ", "Restore: ", "Open chat: ", and "View details for " the title and its state). The buttons of a paused task read "Resume Stop Restore Archive" where each applies. The board's filter reads "Agent" with "All agents", and the field of a running task is read as "Message for the agent". The fields of a paused and a waiting task are read as "Guidance for when this task resumes" and "Guidance for this task". "Show more" under the list loads older tasks.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Click a task's title | "Loading task journal…", then the details | 30 s |
| 19 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Repeated press | Rapid-click "Archive" on the finished task | One archive; the gate counts one request | 15 s |
| 21 | Input limits | Click the field of a running task | "Message the agent to add instructions or change course", with "Send" greyed out while empty | 5 s |
| 22 | Input limits | Type `<b>😀 سلام` | "Send" is dark | 2 s |
| 23 | Input limits | Click "Send" | The words show as text with "Queued. The agent reads it at its next step." | 15 s |
| 24 | Empty | Click "Needs you" | The waiting tasks, or "Nothing needs you right now" | 10 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 26 | Error | Click a task's title | "Could not load this task journal. Retry or open the source chat." | 20 s |
| 27 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 28 | Offline | Click "Refresh task details" | The same sentence as step 26 | 20 s |
| 29 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Refresh | Reload | The same tasks and states; no details open | 20 s |
| 31 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the page | 10 s |
| 32 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 33 | Session ends while idle | Click a task's title | "Could not load this task journal. Retry or open the source chat." or a sign-in page. Write which | 20 s |
| 34 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 35 | Session ends mid-action | Click the field of a running task | The cursor is in it | 5 s |
| 36 | Session ends mid-action | Type `shorter` | The word stands in the field | 2 s |
| 37 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 38 | Session ends mid-action | Click "Send" | "Your session has expired. Sign in again to continue." with your word kept, or a sign-in page. Write which | 20 s |

A message the task did not read before it ended says "Not read before the task finished" with "Send as new message".

### Pass

Every task showed its true state, each control acted once on that task only, and a failure said so.

### Fail

Take a screenshot of the task and its panel, and write the step number, the task's name and its state words.

### Reset

1. Set up GATE-NORMAL. Restore archived tasks, delete the chats you made, and reset `premium`.

## Flow CHAT-LIST-05: Needs more than this Mac

Covers: `panel:web/frame-chat-not-found`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `premium`. BLOCKED: no address shows the page "Page not found" of a chat. A chat address with a wrong id opens a new chat with a message instead.
- Anchors: the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/chat/00000000-0000-4000-8000-000000000000` | A new chat and a toast "This conversation is unavailable. It may have been deleted." | 20 s |
| 2 | Look for "Page not found" with "It may have been deleted, or you no longer have access." and "Start a new chat" | BLOCKED: not reachable | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 3 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 4 | Repeated press | Reload | The new chat page | 60 s |
| 5 | Session ends while idle | Set up SESSION-REVOKED | The page stays | 10 s |
| 6 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 7 | Input limits | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 8 | Empty | Look | BLOCKED: as above | 2 s |
| 9 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 10 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 11 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |

### Pass

A wrong chat address led back to a working chat with a message.

### Fail

Take a screenshot and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL.
