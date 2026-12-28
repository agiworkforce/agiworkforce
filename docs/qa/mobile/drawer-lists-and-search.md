# Phone: drawer, chats list, search, library and notifications

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The side drawer of AGI Mobile and the lists reached from it: chats, search, Library, notifications, profile and the notices that lie over them. Projects have their own file.

## Covers

- `panel:mobile/drawer-content`
- `panel:mobile/drawer-button`
- `panel:mobile/show-sidebar-button`
- `panel:mobile/toast`
- `panel:mobile/service-notices-banner`
- `mobile:/profile`
- `mobile:/chats`
- `mobile:/search`
- `panel:mobile/chats-list-screen`
- `panel:mobile/bottom-search-bar`
- `mobile:/library`
- `panel:mobile/library-index`
- `panel:mobile/media-jobs-section`
- `sheet:mobile/library-feature-promo`
- `mobile:/open/[target]/[id]`
- `panel:mobile/cloud-screen-index`
- `panel:mobile/feature-unavailable`
- `mobile:/notifications`
- `dialog:mobile/approval`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Open AGI Mobile. When a chat shows, tap the menu button at the top left, then "Settings", and use the row that signs in to AGI Cloud. On the screen "Log in or sign up", tap "Email address", type the account's address and tap "Continue". If "Enter your password" shows, tap "Use an email code instead". Type `424242`. If asked, finish "Your age" with `30` and agree to the Terms.
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.
- **PHONE-FILES.** Put `notes.txt`, `too-large.txt` and `empty.txt` in the phone's files: drag each onto the simulator or emulator window.
- GATE steps cut only the traffic to the test server. They work for the phone too, after `adb reverse` on Android.
- When a session is ended from outside, AGI Mobile moves to "Log in or sign up" by itself. After you sign in again it shows the start chat, not the screen you were on.

## Flow MOBILE-DRAWER-01: Move around with the drawer and manage chats

Covers: `panel:mobile/drawer-content`, `panel:mobile/drawer-button`, `panel:mobile/show-sidebar-button`, `panel:mobile/toast`, `panel:mobile/service-notices-banner`, `mobile:/profile`

First run: to confirm

### Preconditions and visual anchors

- Start: A phone-size device, a chat open, signed in as `lane-mobile` in Cloud mode, with 4 chats and a project `QA phone project`.
- State: Gate on Normal. No chat is pinned.
- Anchors: the menu button at the top left; inside the drawer a search mark, "New chat", "Projects", the chat list and "Settings" at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the menu button ("Open navigation drawer") | The drawer slides in from the left | 3 s |
| 2 | Swipe the drawer to the left | It closes | 3 s |
| 3 | Swipe from the left edge to the right | It opens | 3 s |
| 4 | Look | A search mark at the top, then "New chat", "Projects", "Library", "Images" and "More", then the project and the recent chats, each read "Open conversation:" and its title, with ", unread" when new; a nameless one reads "Untitled chat" | 5 s |
| 5 | Tap "More" | More rows such as "Tasks" appear under it and the row reads "Less" | 3 s |
| 6 | Tap "Less" | The extra rows are gone and the row reads "More" | 3 s |
| 7 | Tap the arrow beside the projects heading ("Collapse projects") | The project rows are folded away | 3 s |
| 8 | Tap it again ("Expand projects") | The project rows are back, each read "Open project:" and its name, with a "New project" mark beside the heading | 3 s |
| 9 | Tap the arrow beside "QA phone project" ("Show chats in QA phone project") | Its chats are listed with "See all" ("See all chats in QA phone project"), and the arrow is now "Hide chats in QA phone project" | 5 s |
| 10 | Tap "QA phone project" | The project's page | 8 s |
| 11 | Tap the menu button | The drawer | 3 s |
| 12 | Tap "Organize chats" | "In one list" and "By project" | 3 s |
| 13 | Tap "In one list" | Project chats and other chats stand in one list | 5 s |
| 14 | Tap "Organize chats" | "In one list" and "By project" | 3 s |
| 15 | Tap "By project" | The project rows are back above the recent chats | 5 s |
| 16 | Tap "See all chats" | The screen "Chats" | 8 s |
| 17 | Tap the menu button | The drawer | 3 s |
| 18 | Tap "New chat" | An empty chat | 3 s |
| 19 | Tap the menu button | The drawer | 3 s |
| 20 | Long-press a chat | A menu titled with the chat's name: "Share", "Rename", "Pin", "Move to project", "Duplicate", "Mark as unread" ("Mark as read" on an unread chat), "Report a problem", "Archive" and "Delete" | 3 s |
| 21 | Tap "Pin" | The chat moves to the pinned chats at the top | 5 s |
| 22 | Long-press that chat | The menu shows "Unpin" | 3 s |
| 23 | Tap "Unpin" | The chat is back with the others | 5 s |
| 24 | Long-press the chat | The menu | 3 s |
| 25 | Tap "Duplicate" | A short message "Chat duplicated" and the copy opens, its name ending in "(copy)" | 15 s |
| 26 | Tap the menu button | The drawer lists the copy | 3 s |
| 27 | Long-press the copy | The menu | 3 s |
| 28 | Tap "Move to project" | A list titled "Move to project" with "QA phone project" | 3 s |
| 29 | Tap "QA phone project" | A short message "Moved to QA phone project" | 8 s |
| 30 | Long-press the copy under the project | The menu | 3 s |
| 31 | Tap "Archive" | A short message "Chat archived. Find it in Settings, Data controls, Archived chats." with "Undo" | 8 s |
| 32 | Tap "Undo" | The chat is listed again | 8 s |
| 33 | Long-press it | The menu | 3 s |
| 34 | Tap "Delete" | "Delete chat?" saying the chat is removed from every device and can be restored from Recently deleted on the web, and that a scheduled task that answers in it is paused, with "Cancel" and "Delete" | 3 s |
| 35 | Tap "Cancel" | The chat is still listed | 3 s |
| 36 | Long-press it | The menu | 3 s |
| 37 | Tap "Delete" | "Delete chat?" | 3 s |
| 38 | Tap "Delete" in the question | "Deleting chat…", then "Chat deleted" and the chat is gone | 15 s |
| 39 | Tap "Settings" | "Settings" | 5 s |
| 40 | Set up PHONE-LINK profile | "Profile" with "Chats" and "Messages" counts, "AGI Cloud" with "Security and login" and "Log out"; Local mode shows "Personalization", "Memory", "Safety" and "Data controls" instead | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 41 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 42 | Loading | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 43 | Loading | Tap the AGI icon | The app opens | 30 s |
| 44 | Loading | Tap the menu button | The drawer with the chats kept on the phone, newer ones arriving after about 5 seconds | 30 s |
| 45 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 46 | Repeated press | Rapid-tap the menu button | The drawer ends fully open | 5 s |
| 47 | Repeated press | Long-press a chat | The menu | 3 s |
| 48 | Repeated press | Rapid-tap "Duplicate" | One copy | 15 s |
| 49 | Session ends while idle | Tap the menu button | The drawer | 3 s |
| 50 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 51 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown; no chat names are on screen | 90 s |
| 52 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 53 | Session ends mid-action | Tap the menu button | The drawer with the same chats after the sync | 30 s |
| 54 | Session ends mid-action | Long-press a chat | The menu | 3 s |
| 55 | Session ends mid-action | Tap "Rename" | A dialog "Rename chat" with the name, "Cancel" and "Rename" | 3 s |
| 56 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 57 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the dialog is gone | 90 s |
| 58 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat; the chat keeps its old name | 90 s |
| 59 | Input limits | Tap the menu button | The drawer | 3 s |
| 60 | Input limits | Long-press a chat | The menu | 3 s |
| 61 | Input limits | Tap "Rename" | "Rename chat" | 3 s |
| 62 | Input limits | Clear the field | The grey words "Enter a new title", and "Rename" is greyed out | 3 s |
| 63 | Input limits | Tap "Rename" | Nothing happens; the dialog stays open | 5 s |
| 64 | Input limits | Look at the dialog | "Rename chat" is still open | 3 s |
| 65 | Input limits | Tap the field | The keyboard is up | 3 s |
| 66 | Input limits | Paste 510 characters into the field | The field holds 500 | 8 s |
| 67 | Input limits | Clear the field | The grey words are back | 3 s |
| 68 | Input limits | Type `مرحبا 😀 <b>x</b>` in the field | The text is shown as typed | 5 s |
| 69 | Input limits | Tap "Rename" | The row shows the tags as text, cut with dots if long | 8 s |
| 70 | Empty | Set up PHONE-SIGN-IN new | The start chat of a new account | 90 s |
| 71 | Empty | Tap the menu button | The drawer with no chat rows, and "Upgrade" beside "Settings" | 8 s |
| 72 | Error | Tap the menu button | The drawer | 3 s |
| 73 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 74 | Error | Long-press a chat | The menu | 3 s |
| 75 | Error | Tap "Pin" | "Could not pin conversation" with "The change has been undone. Check your connection and try again."; the chat is not pinned | 15 s |
| 76 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 77 | Offline | Tap "OK" | The drawer | 3 s |
| 78 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 79 | Offline | Long-press a chat | The menu | 3 s |
| 80 | Offline | Tap "Archive" | "Could not archive" with "Check your connection and try again." | 20 s |
| 81 | Offline | Tap "OK" | The chat is still listed | 3 s |
| 82 | Offline | Long-press the chat | The menu | 3 s |
| 83 | Offline | Tap "Delete" | "Delete chat?" | 3 s |
| 84 | Offline | Tap "Delete" in the question | "Could not delete chat" with "Cloud did not confirm the deletion. Check your connection and try again." | 60 s |
| 85 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 86 | Offline | Tap "OK" | The chat is still listed | 3 s |
| 87 | Refresh | Long-press a chat | The menu | 3 s |
| 88 | Refresh | Tap "Pin" | The chat is pinned | 5 s |
| 89 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 90 | Refresh | Tap the AGI icon | The app opens | 30 s |
| 91 | Refresh | Tap the menu button | The same chat is still pinned and renamed chats keep their names | 15 s |

### Pass

Every row goes where it says, every change shows once, and Undo restores.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the drawer row names seen.

### Reset

1. Delete the copies and unpin.

## Flow MOBILE-DRAWER-02: Search and filter chats

Covers: `mobile:/chats`, `mobile:/search`, `panel:mobile/chats-list-screen`, `panel:mobile/bottom-search-bar`

First run: to confirm

### Preconditions and visual anchors

- Start: The "Chats" screen as `lane-mobile` (drawer, "See all chats") with 4 chats that have "QA" in their messages. None is pinned.
- State: No recent searches.
- Anchors: the title "Chats"; a filter button; "New chat"; a search bar "Search" at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the filter button | "Filter chats" with "Choose which chats appear in this list and in search.", "All chats", "Pinned" and "Unread" | 3 s |
| 2 | Tap "Pinned" | "No pinned chats yet" | 5 s |
| 3 | Tap the filter button | "Filter chats" | 3 s |
| 4 | Tap "All chats" | The chats grouped under headings such as "Today", "Yesterday", "This Week" and "Older" | 5 s |
| 5 | Tap the search bar at the bottom | The keyboard; the bar is read "Search chats, projects, files, library, and artifacts" | 3 s |
| 6 | Type `QA` | Sections "Chats" and, when they have matches, "Go to", "Projects", "Files", "Library" and "Artifacts" | 15 s |
| 7 | Tap a chat under "Chats" (read "Search for" and its title) | That chat | 8 s |
| 8 | Tap the back arrow | The "Chats" screen | 5 s |
| 9 | Long-press a chat row | The same menu as in the drawer; a screen reader calls it "More actions" | 3 s |
| 10 | Tap the search bar | "Recent searches" with "QA" | 5 s |
| 11 | Tap "Clear" ("Clear recent searches", beside "Close search" at the top) | "Clear recent searches?" with "Your recent searches in this mode will be removed from this device. This cannot be undone.", "Cancel" and "Clear" | 3 s |
| 12 | Tap "Clear" in the question | "Recent searches" is gone | 5 s |
| 13 | Set up PHONE-LINK search | A screen titled "Search" with "Search your workspace" and "Search chats, projects, files, images and artifacts in this mode." | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 15 | Loading | Type `QA` in the search bar | Matches kept on the phone at once; "Searching" or a ring until the server's matches arrive | 40 s |
| 16 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 17 | Repeated press | Set up PHONE-LINK chats | The "Chats" screen | 8 s |
| 18 | Repeated press | Rapid-tap "New chat" | One new empty chat | 5 s |
| 19 | Session ends while idle | Set up PHONE-LINK search | "Search" | 8 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 21 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 22 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 23 | Session ends mid-action | Set up PHONE-LINK search | "Search" | 8 s |
| 24 | Session ends mid-action | Type `QA` in the search bar | Matching chats | 15 s |
| 25 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 26 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; no result is on screen | 90 s |
| 27 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 28 | Input limits | Set up PHONE-LINK search | "Search" | 8 s |
| 29 | Input limits | Type three spaces in the search bar | The empty state "Search your workspace" stays | 5 s |
| 30 | Input limits | Paste 1000 characters and `😀<b>مرحبا` into the search bar | "No matches" and no crash | 10 s |
| 31 | Empty | Type `zzzzqa` in place of the text in the search bar | "No matches" with "Nothing in AGI Cloud matches “zzzzqa”." | 10 s |
| 32 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 33 | Error | Type `x` at the end | "Search could not be completed. Check your connection and try again." with "Retry" | 20 s |
| 34 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 35 | Error | Tap "Retry" | The words about the failed search are gone | 15 s |
| 36 | Offline | Clear the search bar | The empty state | 3 s |
| 37 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 38 | Offline | Type `QA` in the search bar | "Search could not be completed. Showing matches already on this device." with "Retry" above the matches; "Retry" is read "Retry search" | 20 s |
| 39 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 40 | Offline | Tap "Retry" | The words are gone and the matches stay | 15 s |
| 41 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 42 | Refresh | Set up PHONE-LINK search | "Recent searches" holds what you searched before the app closed | 15 s |

### Pass

Search finds only this account's things, recent searches can be cleared, and errors can be retried.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the query and the sections seen.

### Reset

1. Clear recent searches; filter "All chats".

## Flow MOBILE-DRAWER-03: Use the Library

Covers: `mobile:/library`, `panel:mobile/library-index`, `panel:mobile/media-jobs-section`, `sheet:mobile/library-feature-promo`, `mobile:/open/[target]/[id]`, `panel:mobile/cloud-screen-index`, `panel:mobile/feature-unavailable`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`, Library never opened on this phone. Set up PHONE-FILES.
- State: One made picture exists in the account and no uploaded file.
- Anchors: "Library" at the top; filter chips "All", "Images", "Videos", "Documents", "Artifacts", "Uploads", "Generated files"; a search field "Search library"; the button "Library options".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK library | "Library" with a sheet "Reuse files from any chat", "Everything you upload or generate is saved here, ready to attach again.", "Learn more" and a close button | 8 s |
| 2 | Tap the close button | The sheet goes and the picture is listed; while it loads it reads "Loading image…", "Image unavailable" or "Sign in to view" | 3 s |
| 3 | Tap "Uploads" | "Nothing here yet" with "Files you upload will appear here" | 8 s |
| 4 | Tap "Library options" | "Upload files", "Select saved files", "Sort saved files" and "Recently deleted" | 3 s |
| 5 | Tap "Upload files" | The phone's file picker | 5 s |
| 6 | Choose `notes.txt` | "Uploading notes.txt", then "notes.txt" is listed | 30 s |
| 7 | Tap "Search library" | The keyboard opens in the field | 3 s |
| 8 | Type `notes` | Only "notes.txt" | 8 s |
| 9 | Tap "Library options" | The options | 3 s |
| 10 | Tap "Sort saved files" | "Recently added", "Oldest first", "Type", "Name" and "Size" | 3 s |
| 11 | Tap "Name" | The files are in name order | 5 s |
| 12 | Tap "Library options" | The options | 3 s |
| 13 | Tap "Select saved files" | Rows can be ticked, with "Select all shown", "Share" and "Delete" greyed out, and "Done selecting files" at the top | 5 s |
| 14 | Tap "Select all shown" | Both are ticked, "Delete" can be tapped and "Share" stays greyed out, because it takes one file only | 5 s |
| 15 | Tap "Done selecting files" | The ticks are gone | 5 s |
| 16 | Tap the row "notes.txt" | The viewer with "The code word is VELA-74.", "Open chat" only for a file made in a chat, a share mark and an x | 8 s |
| 17 | Tap the x ("Close file") | The "Library" screen | 3 s |
| 18 | Long-press "notes.txt" | A menu with "Add to chat", "Share" and "Delete" (a picture also has "Remix", a file from a project "Open project") | 3 s |
| 19 | Tap "Add to chat" | A chat with "notes.txt" attached in the message box | 15 s |
| 20 | Set up PHONE-LINK library | "Library" without the first sheet | 8 s |
| 21 | Long-press "notes.txt" | The menu | 3 s |
| 22 | Tap "Delete" | "Delete from Library?" with "“notes.txt” moves to deleted items.", "Cancel" and "Delete" | 3 s |
| 23 | Tap "Delete" in the question | The row is gone | 8 s |
| 24 | Tap "Library options" | The options | 3 s |
| 25 | Tap "Recently deleted" | "notes.txt" is listed | 8 s |
| 26 | Long-press "notes.txt" | "Restore" and "Delete permanently" | 3 s |
| 27 | Tap "Restore" | The row leaves this list | 8 s |
| 28 | Tap "Library options" | "Back to Library" among the options | 3 s |
| 29 | Tap "Back to Library" | "notes.txt" is back | 8 s |
| 30 | Long-press "notes.txt" | The menu | 3 s |
| 31 | Tap "Delete" | "Delete from Library?" | 3 s |
| 32 | Tap "Delete" in the question | The row is gone | 8 s |
| 33 | Tap "Library options" | The options | 3 s |
| 34 | Tap "Recently deleted" | "notes.txt" | 8 s |
| 35 | Long-press "notes.txt" | The two choices | 3 s |
| 36 | Tap "Delete permanently" | "Delete permanently?" with "“notes.txt” is erased now instead of after 30 days. This cannot be undone.", "Cancel" and "Delete permanently" | 3 s |
| 37 | Tap "Delete permanently" in the question | "Nothing deleted in the last 30 days" | 8 s |
| 38 | Set up PHONE-LINK open/chat/bad-id | "Opening the link" briefly, then the start chat with a web page of the local server opened over it | 20 s |
| 39 | Tap the close button of the web page | The start chat | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 40 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 41 | Loading | Set up PHONE-LINK library | "Library" with grey shapes or the list kept on the phone, then the fresh list | 30 s |
| 42 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 43 | Repeated press | Long-press the picture | The menu | 3 s |
| 44 | Repeated press | Tap "Delete" | The question | 3 s |
| 45 | Repeated press | Rapid-tap "Delete" in the question | One file leaves the list | 10 s |
| 46 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 47 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown; no file is on screen | 90 s |
| 48 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 49 | Session ends mid-action | Set up PHONE-LINK library | "Library" | 15 s |
| 50 | Session ends mid-action | Tap "Library options" | The options | 3 s |
| 51 | Session ends mid-action | Tap "Upload files" | The file picker | 5 s |
| 52 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 53 | Session ends mid-action | Wait 90 s | The second browser still shows that the account was logged out everywhere | 90 s |
| 54 | Session ends mid-action | Choose `notes.txt` | "Log in or sign up" is shown and no upload line stays | 30 s |
| 55 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat; the Library has no new "notes.txt" | 90 s |
| 56 | Input limits | Set up PHONE-LINK library | "Library" | 15 s |
| 57 | Input limits | Tap "Library options" | The options | 3 s |
| 58 | Input limits | Tap "Upload files" | The file picker | 5 s |
| 59 | Input limits | Choose `too-large.txt` | "Upload failed" with words that the file is too large; nothing is listed | 30 s |
| 60 | Input limits | Tap "OK" | The "Library" screen | 3 s |
| 61 | Input limits | Tap "Library options" | The options | 3 s |
| 62 | Input limits | Tap "Upload files" | The file picker | 5 s |
| 63 | Input limits | Choose `empty.txt` | "Upload failed" with words that name the file; nothing is listed | 30 s |
| 64 | Input limits | Tap "OK" | The "Library" screen | 3 s |
| 65 | Empty | Type `zzzzqa` in "Search library" | "No results" with "Nothing in your Library matches “zzzzqa”" | 10 s |
| 66 | Empty | Tap "Clear library search" | The files | 5 s |
| 67 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 68 | Error | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 69 | Error | Tap the AGI icon | The app opens | 30 s |
| 70 | Error | Set up PHONE-LINK library | The list kept on the phone under "Showing the last synced page ·" and a reason; "Library could not be loaded" with "Check your connection and try again." and "Retry" when the phone has no kept list | 30 s |
| 71 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 72 | Error | Set up PHONE-LINK library | The list without the notice | 15 s |
| 73 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 74 | Offline | Swipe the list down | "Showing the last synced page ·" followed by a reason, above the files | 20 s |
| 75 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 76 | Offline | Swipe the list down | The line is gone | 20 s |
| 77 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 78 | Refresh | Set up PHONE-LINK library | The same files; a deleted one stays deleted and the first sheet does not return | 30 s |

### Pass

Files are listed, shared, deleted and restored as the words say, and permanent delete needs its own question.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the file name and the filter.

### Reset

1. Restore or permanently delete the test files; remove uploads.

## Flow MOBILE-DRAWER-04: Read notifications

Covers: `mobile:/notifications`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`, with at least one unread notification (schedule a task two minutes ahead and wait for it).
- State: Gate on Normal. Without a notification, write the steps that need a row BLOCKED.
- Anchors: "Notifications" with a back arrow, the unread number, and two marks at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK notifications | "Notifications", "1 unread notification" above the rows, and a row with its title, time and "Mark read" | 10 s |
| 2 | Tap "Mark read" | The row loses its unread mark and the line reads "All caught up" | 8 s |
| 3 | Tap the clear mark ("Clear notifications on this device") | "Clear All" with "Remove the notifications stored on this device?", "Cancel" and "Clear All" | 3 s |
| 4 | Tap "Cancel" | The rows stay | 3 s |
| 5 | Tap the clear mark again | "Clear All" | 3 s |
| 6 | Tap "Clear All" | The rows kept only on this phone are gone; rows from the account stay | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 7 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 8 | Loading | Set up PHONE-LINK notifications | "Loading notifications" or the kept rows, then the fresh rows | 30 s |
| 9 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 10 | Repeated press | Rapid-tap "Mark all as read" on a list with an unread row | "All caught up", once | 8 s |
| 11 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 12 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown; no notification is on screen | 90 s |
| 13 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 14 | Session ends mid-action | Set up PHONE-LINK notifications | "Notifications" | 15 s |
| 15 | Session ends mid-action | Tap the clear mark | "Clear All" | 3 s |
| 16 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 17 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the question is gone | 90 s |
| 18 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 19 | Input limits | Set up PHONE-LINK notifications | "Notifications"; the screen has no field to type in | 15 s |
| 20 | Empty | Set up PHONE-SIGN-IN new | The start chat | 90 s |
| 21 | Empty | Set up PHONE-LINK notifications | "No notifications yet." and "Agent alerts, approvals, and task updates will appear here.", with no marks at the top right | 10 s |
| 22 | Empty | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 23 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 24 | Error | Set up PHONE-LINK notifications | A line with the reason and "Retry", or "Tap to retry." after the reason | 30 s |
| 25 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 26 | Error | Tap "Retry" | The line is gone and the rows show | 15 s |
| 27 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 28 | Offline | Tap "Mark read" on an unread row | The row shows as read on the phone | 10 s |
| 29 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 30 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 31 | Refresh | Set up PHONE-LINK notifications | Read rows are still read | 15 s |

### Pass

The unread number matches the rows, and clearing asks first.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the unread number on the menu button and in the list.

### Reset

1. Tap "Mark all as read" and close the screen.

## Flow MOBILE-DRAWER-05: Needs more than this Mac

Covers: `panel:mobile/service-notices-banner`, `panel:mobile/media-jobs-section`, `panel:mobile/chats-list-screen`, `dialog:mobile/approval`, `panel:mobile/show-sidebar-button`, `panel:mobile/drawer-button`, `panel:mobile/cloud-screen-index`, `panel:mobile/feature-unavailable`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`. Each step needs what its "Do" names: a notice from the server, a tablet, many chats, a running video job, or a task that asks for approval.
- State: Without it, write the step BLOCKED with what is missing.
- Anchors: the words each step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the top while the server sends a notice | A notice bar with a close mark ("Dismiss this notice") | 5 s |
| 2 | Look at a tablet with the sidebar pinned | "Hide sidebar" at the top of it | 5 s |
| 3 | Tap "Hide sidebar" | The sidebar is gone and a "Show sidebar" button stands at the top left | 3 s |
| 4 | Tap "Show sidebar" | The sidebar is back | 3 s |
| 5 | Look at the end of a very long chat list | "Load older chats", and after a failed list "Retry" ("Retry loading chats") | 10 s |
| 6 | Tap "Load older chats" | A ring, then more chats | 15 s |
| 7 | Look at "Library" while a picture or video job runs | "Generations" with "Queued" or "Generating", "Open chat" and "Cancel"; a failed one offers "Try again" | 10 s |
| 8 | Open a Cloud-only screen in Local mode, for example by Set up PHONE-LINK schedules | A screen with a back arrow ("Go back") that offers "Switch to AGI Cloud" or "Sign in to AGI Cloud" according to whether you are signed in | 8 s |
| 9 | Look when a running task asks for approval | The bell reads "Open notifications, 1 unread" on a pinned sidebar, and a sheet "Approval required" with the risk ("Low Risk", "Medium Risk" or "High Risk") and the tool's name | 30 s |
| 10 | Tap "Reject" | "Rejection reason (optional)" with the grey words "Why are you rejecting this action?" | 3 s |
| 11 | Type `no` in that field | The word is in the field | 5 s |
| 12 | Tap "Confirm Reject" ("Confirm rejection of" the tool) | The sheet closes and the action is not run | 8 s |
| 13 | Tap "Reject" on a second approval | The reason field | 3 s |
| 14 | Tap "Cancel rejection" | The two first choices are back | 3 s |
| 15 | Tap "Approve" | The sheet closes and the action runs | 10 s |
| 16 | Look at "Library" with a made video and an artifact | A video row "Video:" and its words, and an artifact row "Open artifact" with its title | 10 s |
| 17 | Look at a Cloud screen with sections | Its title is read with ", switch section" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Tap "Load older chats" on a slow connection | A ring ("Loading older chats") until the rows arrive | 30 s |
| 19 | Repeated press | Rapid-tap "Approve" | The action runs once | 10 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED with the approval sheet open | The second browser has logged the account out of all devices | 30 s |
| 21 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the sheet is gone and nothing ran | 90 s |
| 22 | Input limits | Paste 600 characters into "Rejection reason (optional)" | It holds 500 | 5 s |
| 23 | Empty | Look at "Library" with no job running | No "Generations" heading | 5 s |
| 24 | Error | Look at "Generations" when a job's cancel fails | "That did not go through. Try again." | 10 s |
| 25 | Offline | Look at "Generations" when the list cannot be read | "Your generations could not be loaded." or the server's own reason | 20 s |
| 26 | Refresh | Set up PHONE-KILL with an approval waiting | AGI Mobile is gone from the list of open apps | 30 s |
| 27 | Refresh | Look at the task after you reopen the app | It still waits for the approval; nothing ran | 30 s |

### Pass

Every step that could be run shows what it says; a step that could not be run is written BLOCKED with what was missing, never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service, device or account was used.

### Reset

1. Delete any chat, file or setting these steps made.
