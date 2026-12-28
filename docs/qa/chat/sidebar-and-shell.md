# Sidebar, app frame and account menu

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-27

The column at the left, its chats and projects, and the account menu. Renaming, moving and deleting from the title of a chat are in `chat/chats-list-and-conversation-menu.md`; the header of a chat and the notices around the page are in `chat/header-and-notices.md`.

## Covers

- `panel:web/sidebar`
- `panel:web/sidebar-head`
- `panel:web/sidebar-sections`
- `panel:web/session-item`
- `panel:web/sidebar-wordmark`
- `panel:web/surface-switch`
- `menu:web/account-footer`
- `panel:web/account-menu-items`
- `panel:web/workspace-menu-items`
- `panel:web/skip-links`
- `shortcut:web/new-conversation`
- `shortcut:web/toggle-sidebar`

## Flow CHAT-SHELL-01: Move around with the sidebar

Covers: `panel:web/sidebar`, `panel:web/sidebar-head`, `panel:web/sidebar-sections`, `panel:web/sidebar-wordmark`, `panel:web/surface-switch`, `shortcut:web/new-conversation`, `shortcut:web/toggle-sidebar`, `panel:web/skip-links`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: 2 chats made with `QA short` and one project "Alpha" with no chats. "Organize chats" is on "By project".
- Anchors: a top row with a sidebar button and the word "AGI" at the left and, at the right, a house ("Home") and two brackets ("Code") as two halves of one grey box, the house on a lighter ground; no line under it. Then one column of words with icons: "New chat", "Search", "Scheduled", "Projects", "Library", "More"; the small grey heading "Projects" with "Alpha" as a row with a folder under it; the small grey heading "Recents" with the chats, and "View all" as the last grey row; at the bottom, under a line, one row with a circle, your name, your plan and a ring.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/chat/library` | The library page with the sidebar | 10 s |
| 2 | Press Tab | A button "Skip to main content" appears at the top left | 3 s |
| 3 | Press Return | The button is gone and the next Tab moves inside the page, not through the sidebar | 3 s |
| 4 | Click "New chat" | An empty chat with a greeting | 5 s |
| 5 | Press Command Shift O | The empty chat stays; no row is added under "Recents" | 3 s |
| 6 | Click an empty place on the page | The message box loses its cursor; while it has it, Command B does not move the sidebar | 2 s |
| 7 | Press Command B | The sidebar is gone. Its button stays where it was, with a pencil ("New chat") beside it, then the title of the page | 3 s |
| 8 | Hover the button at the top left | "Open list" with its keys, under the button | 3 s |
| 9 | Click that button ("Open list") | The sidebar returns and the button did not move; it is "Close list" now | 3 s |
| 10 | Click "Search" | The search window opens | 3 s |
| 11 | Press Escape | The window closes | 3 s |
| 12 | Click the brackets at the top right of the sidebar ("Code") | The Code page | 10 s |
| 13 | Open `http://localhost:3000/chat` | The chat page, the house ("Home") marked | 10 s |
| 14 | Click "More" | Under it "Sites", "Study", "Live artifacts", "Agents" and, where your account has them, "Health", "Admin" or "Archived" with a number. A small dot read as "Updates" stands on "More" only while one of them has news | 3 s |
| 15 | Hover "Sites" | A pin button at the right of the row | 2 s |
| 16 | Click the pin ("Pin Sites") | "Sites" also stands above "More" | 3 s |
| 17 | Click the pin beside "Sites" under "More" ("Unpin Sites") | "Sites" stands only under "More" again | 3 s |
| 18 | Hover the word "Recents" | An arrow behind the word and a sliders button at the right | 2 s |
| 19 | Click the sliders button ("Organize chats") | "In one list" and "By project" with a tick | 3 s |
| 20 | Click the small heading "Projects" | "Alpha" hides under it and an arrow beside the word points to the side | 3 s |
| 21 | Click the heading "Projects" again | "Alpha" is back, and a plus stands at the right of the heading | 3 s |
| 22 | Click that plus ("New project") | A window to create a project | 3 s |
| 23 | Press Escape | The window closes; no project was added | 3 s |
| 24 | Click the row "Alpha" | The folder opens and "No chats yet" stands under the name | 3 s |
| 25 | Click the row again | The folder and the line close | 3 s |
| 26 | Hover "Alpha" | A pencil and three dots at its right | 2 s |
| 27 | Click the pencil ("New chat in Alpha", its hint "New chat in project") | An empty chat that belongs to "Alpha" | 5 s |
| 28 | Click the three dots at "Alpha" ("More options for Alpha") | "Share project", "Rename project", "Project settings", "Project home", "Pin project", "Delete project" | 3 s |
| 29 | Click "Rename project" | The project settings window with the name in a field | 5 s |
| 30 | Press Escape | The window closes | 3 s |
| 31 | Click the three dots at "Alpha" | The same menu | 3 s |
| 32 | Click "Pin project" | "Alpha" stands under the small heading "Pinned" | 5 s |
| 33 | Click the three dots at "Alpha" | The menu now says "Unpin project" | 3 s |
| 34 | Click "Delete project" | "Delete project?", words that name "Alpha" and end "This can’t be undone.", "Cancel" and "Delete project" | 3 s |
| 35 | Press Escape | "Alpha" is still there | 3 s |
| 36 | Hover the word "Recents" | The sliders button | 2 s |
| 37 | Click the sliders button ("Organize chats") | The menu of step 19 | 3 s |
| 38 | Click "In one list" | All chats, also those of projects, stand under "Recents", newest first | 3 s |
| 39 | Click the word "Recents" | The chats under it hide | 3 s |
| 40 | Click "Recents" again | They are back | 3 s |
| 41 | Click "View all", the last row | The page of all chats and tasks | 10 s |
| 42 | Click the word "AGI" at the top | A new chat page; in a window as narrow as a phone the list closes too | 10 s |
| 43 | Drag the right edge of the sidebar to the right | The sidebar grows with the pointer and stops at 400 wide | 3 s |
| 44 | Double-click that edge | It is 272 wide again | 3 s |
| 45 | Click the grey and white ring at the bottom right, read as the used percent of a plan window | The Settings window on Usage | 10 s |
| 46 | Press Escape | It closes | 5 s |
| 47 | Click your name at the bottom, then "Notifications" | A list over the row | 5 s |
| 48 | Press Escape | It closes and your name has the focus | 3 s |
| 49 | Open `http://localhost:3000/chat/library` | The Library with the sidebar | 10 s |
| 50 | Double-click a chat under "Recents" | The chat opens, the sidebar stays all the time, and the name of that chat is a field with its words marked | 10 s |
| 51 | Press Escape | The old name is back | 3 s |
| 52 | Right-click "Library" | The menu of the browser for a link, with "Open Link in New Tab" | 3 s |
| 53 | Press Escape | The menu closes and this page stays | 3 s |
| 54 | Open `http://localhost:3000/chat/library` | The Library with the sidebar | 10 s |
| 55 | Click the three dots at "Alpha" | The menu of the project | 3 s |
| 56 | Click "Project settings" | The window "Project settings" over the Library; the page stays | 5 s |
| 57 | Press Escape | The window closes | 3 s |

A small grey word is a section, a row with an icon is a thing. The sections are "Pinned" (chats and projects, not shown while empty), "Projects" and "Recents", each newest first; no days. A chat moves to the top of its section as soon as you send a message in it. Drag a heading above or below another section, or press Option and an arrow key on it, to change their order; it is kept after a reload. "Recents" lists the newest 20 chats, and an older one while it is open, works or needs you; the rest is behind "View all". The archived chats have no such row: a long list of them ends with "Show more", which reads "Loading chats" while it fetches. The project of the open chat is open by itself. "Show more" and "Show less" stand under more than 3 projects and under a project with more than 5 chats, while there is more to show; a chat that is open, works or needs you stays listed, and so does its project. At the right end of a chat stands nothing, a turning ring while it works, "Needs you" or "Failed"; a folded project says the same for a chat inside it. A long name fades out, and its hint has the whole name, the project and the time. On hover "New chat" and "Search" show their keys at the right. With the sidebar closed, a small white dot on its button and the hint "Open list, 1 chat needs you" say that a chat waits. A window less than 700 high starts with "Projects" folded. With the pointer on the edge of the sidebar the arrow keys, Home and End change its width too, from 208 to 400 (in AGI Desktop from 256), and the width is kept after a reload. A free account has "Upgrade" in the place of the ring. Something new puts a dot on your circle, and "Notifications" in your menu shows how many. In AGI Desktop the word "AGI" is not there: back and forward stand in its place, and "Update ready" with "Restart" stands above the bottom row while an update waits.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 58 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 59 | Loading | Reload | Five grey bars where the chats come, then the chats; "No chats yet" never shows first | 60 s |
| 60 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 61 | Repeated press | Rapid-click "New chat" | One empty chat; no row is added | 5 s |
| 62 | Repeated press | Rapid-click the sidebar button | It ends open or closed, after five presses closed | 3 s |
| 63 | Refresh | Reload | The sidebar is still closed | 15 s |
| 64 | Refresh | Click an empty place on the page | The message box loses its cursor; while it has it, Command B does not move the sidebar | 2 s |
| 65 | Refresh | Press Command B | The sidebar is open; "Organize chats" is back on "By project", since that choice is not kept | 3 s |
| 66 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the same page | 10 s |
| 67 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 68 | Session ends while idle | Click a chat in the sidebar | "Your session expired." with "Sign in again", or the sign-in page. Write which | 15 s |
| 69 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 70 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 71 | Session ends mid-action | Click a chat in the sidebar | The sign-in page, never the chat | 15 s |
| 72 | Input limits | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 73 | Input limits | Type `QA short <b>😀 سلام` | The words are in the box | 2 s |
| 74 | Input limits | Press Return | A new row under "Recents" whose title starts "Test chat QA short", as plain text on one line inside the sidebar | 15 s |
| 75 | Empty | Set up SIGN-IN new | "No chats yet" with "Start a new chat" in the sidebar, and no projects part | 20 s |
| 76 | Empty | Click "Start a new chat" | An empty chat | 5 s |
| 77 | Error | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 78 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 79 | Error | Reload | "Couldn't load chats", "Something went wrong on our side. Try again shortly." and "Retry" in place of the list | 30 s |
| 80 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 81 | Error | Click "Retry" under that sentence | The chats | 15 s |
| 82 | Offline | Set up BROWSER-OFFLINE | A box "Offline" near the top; the sidebar stays | 5 s |
| 83 | Offline | Click the word "Recents" | The chats under it hide: it needs no server | 3 s |

### Pass

Every control did what its words say, nothing was deleted without a question, and a failed list said so with a way to retry.

### Fail

Take a screenshot with the sidebar, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Unpin "Alpha", delete the chats and "Alpha", and reset `premium`.

## Flow CHAT-SHELL-02: Work with one chat row

Covers: `panel:web/session-item`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, gate on Normal. One chat made with `QA short` and one project "Alpha".
- Anchors: the chat's row under "Recents"; three dots appear on the row under the pointer, and a hint beside it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Hover the chat's row | At its right three dots, hint "More options"; beside the row a hint with the whole name and how long ago it was used, as "3 hours ago" | 2 s |
| 2 | Click the three dots ("More options for" the chat) | "Share", "Rename", "Pin", "Mark as unread", "Move to project", "Archive" and, under a line, "Delete" | 3 s |
| 3 | Click "Rename" | The title is a field ("Chat name") with the words selected | 3 s |
| 4 | Type `Renamed chat` | The words stand in the field | 2 s |
| 5 | Press Return | The row says "Renamed chat" and keeps its place in the list | 5 s |
| 6 | Open `http://localhost:3000/chat/agents` | The page "Agents", and "Agents" above "More" in the list | 10 s |
| 7 | Double-click the row | The chat opens, "Agents" leaves the list, the row stands higher and is the field again with the words selected | 10 s |
| 8 | Type `Not kept` | The words stand in the field | 2 s |
| 9 | Press Escape | The row says "Renamed chat" | 3 s |
| 10 | Click the three dots of the row | The menu | 3 s |
| 11 | Click "Pin" | The row stands under "Pinned" | 5 s |
| 12 | Click the three dots of the row | The menu has "Unpin" | 3 s |
| 13 | Click "Unpin" | The row is back under "Recents" | 5 s |
| 14 | Click the three dots of the row | The menu | 3 s |
| 15 | Click "Mark as unread" | The title is bold, until the chat is opened the next time | 3 s |
| 16 | Click the three dots of the row | The menu has "Mark as read" | 3 s |
| 17 | Click "Mark as read" | The title is as before | 3 s |
| 18 | Click the three dots of the row | The menu | 3 s |
| 19 | Hover "Move to project" | A side list with "Alpha" | 3 s |
| 20 | Click "Alpha" | The row leaves "Recents"; it is inside "Alpha" | 5 s |
| 21 | Click the row "Alpha" | The chat stands under its name. It was there before too when it is the open chat, and is hidden now; write which | 3 s |
| 22 | Click the three dots of that row | The menu | 3 s |
| 23 | Hover "Move to project" | All projects, "Alpha" too and without a tick, and under a line "Remove from project" | 3 s |
| 24 | Click "Remove from project" | The row is back under "Recents" | 5 s |
| 25 | Click the three dots of the row | The menu | 3 s |
| 26 | Click "Share" | The share dialog (see `chat/share-and-continue.md`) | 10 s |
| 27 | Press Escape | The dialog closes | 3 s |
| 28 | Click the three dots of the row | The menu | 3 s |
| 29 | Click "Archive" | The row leaves, a toast "Chat archived" has "Undo" and "View archived", and "Archived (1)" stands under "More" | 5 s |
| 30 | Open `http://localhost:3000/chat` | An empty chat | 10 s |
| 31 | Click "Archived (1)" under "More" | The archived chat alone, and a marked line "Show active" above the chats | 3 s |
| 32 | Double-click its row | The chat opens. The list still shows the archived chat alone, and its row is a field with the words selected and the cursor in it | 10 s |
| 33 | Press Escape | The row says "Renamed chat" | 3 s |
| 34 | Click the three dots of that row | The menu has "Restore" in place of "Archive" | 3 s |
| 35 | Click "Restore" | It is back under "Recents" and "Archived (" is gone | 5 s |
| 36 | Click the three dots of the row | The menu | 3 s |
| 37 | Click "Delete" | "Delete chat?", "“Renamed chat” and its messages move to Recently deleted in Settings, where you can restore them for 30 days. Its share links stop working and stay off if you restore it. Pages published from it are deleted for good. A scheduled task that answers in it is paused. Images and videos made here stay in your library.", "Cancel", "Delete chat" | 3 s |
| 38 | Press Escape | The chat is still there | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 39 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 40 | Loading | Double-click the row | The field | 3 s |
| 41 | Loading | Type `Slow name` | The words stand in the field | 2 s |
| 42 | Loading | Press Return | The row says "Slow name" at once and keeps it | 30 s |
| 43 | Loading | Open `http://localhost:3000/chat/projects` | The projects, and the row "Slow name" under "Recents" | 40 s |
| 44 | Loading | Double-click the row "Slow name" | A line that says it is loading, or the chat. The name may be out of sight for a moment | 3 s |
| 45 | Loading | Type `Quick name` at once, without waiting for the chat | The chat opens, its row is a field that holds the whole "Quick name" with the cursor in it, and the message box is empty | 40 s |
| 46 | Loading | Press Return | The row says "Quick name" | 5 s |
| 47 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 48 | Repeated press | Open `http://localhost:3000/chat/projects` | The projects, and the row "Quick name" under "Recents" | 10 s |
| 49 | Repeated press | Double-click the row "Quick name" | The chat opens. The name may be out of sight for a moment | 1 s |
| 50 | Repeated press | Type `Name typed at once` at once, without waiting for the chat | The row of the open chat is a field that holds the whole "Name typed at once" with the cursor in it, and the message box is empty | 5 s |
| 51 | Repeated press | Press Return | The row says "Name typed at once", and no message was sent | 5 s |
| 52 | Input limits | Double-click the row | The field | 3 s |
| 53 | Input limits | Run `head -c 501 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 54 | Input limits | Press Command V in the field | The field takes 500 letters and no more, with "A name can hold 500 characters." under it | 3 s |
| 55 | Input limits | Press Return | The row shows the long name on one line, cut fading out at the end | 10 s |
| 56 | Input limits | Double-click the row | The field | 3 s |
| 57 | Input limits | Clear the field | It is empty | 2 s |
| 58 | Input limits | Press Return | The long name is back; no empty row | 5 s |
| 59 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the row | 10 s |
| 60 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 61 | Session ends while idle | Click the three dots of the row | The menu, unless the page already asked you to sign in. Write which | 5 s |
| 62 | Session ends while idle | Click "Pin" | The row does not move: a toast "Could not pin this conversation" or a sign-in page. Write which | 15 s |
| 63 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 64 | Session ends mid-action | Double-click the row | The field | 3 s |
| 65 | Session ends mid-action | Type `Lost name` | The words stand in the field | 2 s |
| 66 | Session ends mid-action | Set up SESSION-END | Leaving the tab saves the name first: the row in the first tab says "Lost name" | 20 s |
| 67 | Session ends mid-action | Set up SIGN-IN premium | The row says "Lost name" | 20 s |
| 68 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 69 | Error | Click the three dots of the row | The menu | 3 s |
| 70 | Error | Click "Pin" | A toast "Could not pin this conversation"; the row stays under "Recents", and no bar with "Retry" stands over the message box | 10 s |
| 71 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 72 | Error | Double-click the row | The field | 3 s |
| 73 | Error | Type `Refused name` | The words stand in the field | 2 s |
| 74 | Error | Press Return | The row says "Refused name", then the name from before with a toast "Could not rename this conversation". No bar with "Retry" stands over the message box | 15 s |
| 75 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 76 | Offline | Click the three dots of the row | The menu | 3 s |
| 77 | Offline | Click "Archive" | A toast "Could not archive this conversation"; the row stays | 15 s |
| 78 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 79 | Refresh | Reload | The name, pin and place as they were | 15 s |
| 80 | Input limits | Resize the window to 390 by 844 | The list is gone; "Open list" stands at the top left | 5 s |
| 81 | Input limits | Click "Open list" | The list slides in over the page, with the open chat in it | 3 s |
| 82 | Input limits | Double-click the row of the open chat | The list closes and opens again by itself, and the row is a field with the words selected | 5 s |
| 83 | Input limits | Type `Drawer name` | The words stand in the field, and the message box is empty | 2 s |
| 84 | Input limits | Press Return | The row says "Drawer name" | 5 s |
| 85 | Input limits | Resize the window to 1280 by 800 | The list is beside the chat again | 5 s |
| 86 | Input limits | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 87 | Input limits | Open `http://localhost:3000/chat/projects` | The projects, and the row "Drawer name" under "Recents" | 40 s |
| 88 | Input limits | Double-click the row "Drawer name" with the keyboard "Pinyin - Simplified" on | A line that says it is loading, or the chat. BLOCKED up to step 90 when that keyboard is not installed | 3 s |
| 89 | Input limits | Type `beijing` as soon as the line says it is loading | A small list of words opens and stays open, also once the chat is there. Write "too fast" when the chat came before the first letter | 40 s |
| 90 | Input limits | Press the space bar | The row is a field that holds the two Chinese characters for Beijing, not the letters | 5 s |
| 91 | Input limits | Press Return | The row says the two characters. Set the keyboard back to your own | 5 s |
| 92 | Input limits | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 93 | Repeated press | Click the three dots of the row | The menu | 3 s |
| 94 | Repeated press | Click "Delete" | "Delete chat?" | 3 s |
| 95 | Repeated press | Rapid-click "Delete chat" | One chat is deleted; the gate counts one "DELETE" request | 10 s |
| 96 | Empty | Look | With no chat left: "No chats yet" and "Start a new chat" | 5 s |

### Pass

Each change held after a reload, a failed one left the row as it was and said so, and deleting asked first. Shift Command O pressed while a name is written saves the name and opens a new chat, and the letters typed right after it stand in the message box, also on Slow and when New chat is chosen a second time before its page is there. A click or a right click elsewhere in between lets them go for good.

### Fail

Take a screenshot, and write the step number, the chat's name and what you saw word for word.

### Reset

1. Set up GATE-NORMAL. Delete the chats and "Alpha", and reset `premium`.

## Flow CHAT-SHELL-03: The account menu and workspaces

Covers: `menu:web/account-footer`, `panel:web/account-menu-items`, `panel:web/workspace-menu-items`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `free`, window 1280 by 800, gate on Normal.
- Anchors: one row at the bottom of the sidebar: the account button ("Account menu for" your name and plan) with your name and "Free", then "Upgrade".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Upgrade" in that row | A window that compares the plans | 10 s |
| 2 | Press Escape | The window closes; nothing was bought | 3 s |
| 3 | Click the account button | Your address, then "Notifications", "Workspace", "Settings", "Usage", "Get help", "Upgrade", "Learn more", "Log out" | 3 s |
| 4 | Click "Settings" | The Settings window | 10 s |
| 5 | Press Escape | It closes | 5 s |
| 6 | Click the account button | The menu | 3 s |
| 7 | Click "Usage" | The Settings window on Usage | 10 s |
| 8 | Press Escape | It closes | 5 s |
| 9 | Click the account button | The menu | 3 s |
| 10 | Hover "Get help" | "Get help", "Email support", "Send feedback", "Keyboard shortcuts" with its keys | 3 s |
| 11 | Click "Keyboard shortcuts" | The list of shortcuts | 5 s |
| 12 | Press Escape | It closes | 3 s |
| 13 | Click the account button | The menu | 3 s |
| 14 | Hover "Get help" | The side list | 3 s |
| 15 | Click "Send feedback" | A feedback window | 5 s |
| 16 | Press Escape | It closes; nothing was sent | 3 s |
| 17 | Click the account button | The menu | 3 s |
| 18 | Hover "Get help" | The side list. Do not click "Email support": it opens a mail program | 3 s |
| 19 | Hover "Learn more" | "How we use your data", "Privacy & your data rights", "Terms & policies" | 3 s |
| 20 | Click "How we use your data" | A new tab with that page | 15 s |
| 21 | Close the new tab | The chat page | 3 s |
| 22 | Set up SIGN-IN team | The account button shows the account, with its plan beside the name and no "Upgrade" | 20 s |
| 23 | Click the account button | The menu | 3 s |
| 24 | Hover "Workspace" | "Workspace", "Personal" ("Only You"), "Enterprise", the workspace with its role and a tick, "Manage workspaces" | 10 s |
| 25 | Click "Personal" | "Switching workspace", then the page loads again | 30 s |
| 26 | Click the account button | The menu | 3 s |
| 27 | Hover "Workspace" | The tick is on "Personal" | 10 s |
| 28 | Click the workspace's name | The page loads again in the workspace | 30 s |
| 29 | Type `Half` in the message box | The word stands in the box | 3 s |
| 30 | Click the account button | The menu | 3 s |
| 31 | Hover "Workspace" | The list | 10 s |
| 32 | Click "Personal" | "Switching reloads the app in this workspace. This work does not come with you:", a line about the unsent message, "Switch anyway", "Stay in this workspace" | 5 s |
| 33 | Click "Stay in this workspace" | The list again; nothing reloaded and "Half" is still in the box | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Press Escape | The menu is closed | 3 s |
| 35 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 36 | Loading | Reload | A grey circle and a grey bar where the account comes, then the name; the row keeps its height | 60 s |
| 37 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 38 | Repeated press | Rapid-click the account button | One menu, open after five presses | 3 s |
| 39 | Offline | Set up BROWSER-OFFLINE | A box "Offline" | 3 s |
| 40 | Offline | Click the account button | The menu | 3 s |
| 41 | Offline | Hover "Workspace" | The list | 3 s |
| 42 | Offline | Click "Personal" | "Switching workspace", or first the question of step 32. With the question, "Switch anyway" leads to "Switching workspace"; write which | 10 s |
| 43 | Offline | Set up BROWSER-ONLINE | The waiting switch goes on and the page loads again in Personal | 30 s |
| 44 | Error | Click the account button | The menu | 3 s |
| 45 | Error | Hover "Workspace" | The tick is on "Personal" | 10 s |
| 46 | Error | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 47 | Error | Click the workspace's name | "We could not switch workspaces. Check your connection and try again." with "Reload to resolve workspace status" | 30 s |
| 48 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 49 | Error | Click "Reload to resolve workspace status" | The page loads again with one workspace ticked; write which | 30 s |
| 50 | Refresh | Reload | The same account and workspace | 20 s |
| 51 | Refresh | Click the account button the moment your name shows after the reload | The menu opens and stays open | 20 s |
| 52 | Refresh | Press Escape | The menu is closed | 3 s |
| 53 | Refresh | Open `http://localhost:3000/agi-code` | The Code page with its own list | 20 s |
| 54 | Refresh | Click the account button the moment your name shows | The menu opens and stays open | 5 s |
| 55 | Refresh | Press Escape | The menu is closed | 3 s |
| 56 | Refresh | Open `http://localhost:3000/chat` | The chat page | 20 s |
| 57 | Refresh | Click "Projects" | The Projects page begins to load | 1 s |
| 58 | Refresh | Click the account button at once, while the page is still coming | The menu opens and stays open while the page comes in behind it | 5 s |
| 59 | Refresh | Press Escape | The menu is closed | 3 s |
| 60 | Refresh | Click "Scheduled" | The page of scheduled tasks begins to load | 1 s |
| 61 | Refresh | Click the account button at once, while the page is still coming | The menu opens and stays open while the page comes in behind it | 5 s |
| 62 | Refresh | Press Escape | The menu is closed | 3 s |
| 63 | Refresh | Click "Library" | The Library page begins to load | 1 s |
| 64 | Refresh | Click the account button at once, while the page is still coming | The menu opens and stays open while the page comes in behind it | 5 s |
| 65 | Refresh | Press Escape | The menu is closed | 3 s |
| 66 | Input limits | Resize the window to 390 by 844 | The sidebar is gone; its button ("Open list") and "New chat" stand at the top left | 5 s |
| 67 | Input limits | Click "Open list" | The sidebar slides in | 3 s |
| 68 | Input limits | Click the account button | The menu is inside the window; a long address is cut | 3 s |
| 69 | Empty | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 70 | Empty | Click the account button | The menu | 3 s |
| 71 | Empty | Hover "Workspace" | "Personal" ("Only You") with a tick and "Manage workspaces"; no "Enterprise" | 10 s |
| 72 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the page | 10 s |
| 73 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 74 | Session ends while idle | Click "Settings" in the menu | A sign-in page, or settings that say they cannot load. Write which | 20 s |
| 75 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 76 | Session ends mid-action | Click the account button | The menu | 3 s |
| 77 | Session ends mid-action | Click "Log out" | The home page of the website. Another tab of the account goes to the sign-in page | 20 s |
| 78 | Session ends mid-action | Go back | The sign-in page; no chat of the account shows | 15 s |

While the list loads it says "Loading workspaces…". A list that cannot be read offers "Try loading workspaces again", and a refused switch "Try switching again"; this stack gives no way to force either without breaking the sign-in.

### Pass

Each line opened what it named, switching warned about work it would leave, and logging out left no private page.

### Fail

Take a screenshot with the menu open, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, sign in as `team` and choose its workspace again; resize to 1280 by 800.
