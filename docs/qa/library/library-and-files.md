# Library and files

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Library: your uploads, generated files, images and artifacts, searching and sorting, the file viewer, folders of projects, deleting and restoring, and media still being made. Attaching a file to a message is in the composer files.

## Covers

- `web:/chat/library`
- `dialog:web/library-view`
- `panel:web/library-view`
- `outside:browser/file-picker`
- `panel:web/download-card`
- `panel:web/generated-file-card`
- `outside:browser/print-window`
- `panel:web/media-jobs-section`

## Set up for this file

- **ADD-FILE name.** On the Library page click "New", click "Upload file", and choose the named file from `agi-qa-files`. Wait until "New" stops turning and the file is in the list.

## Flow LIBRARY-01: Add files and find them

Covers: `web:/chat/library`, `dialog:web/library-view`, `panel:web/library-view`, `outside:browser/file-picker`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/library`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: The test files from the README exist. The Library and "Recently deleted" are empty, and the account has no project.
- Anchors: the heading "Library"; the search box "Search files and projects"; the tabs "All", "Images", "Videos", "Documents", "Artifacts", "Uploads", "Generated files"; the "New" button at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "New" | A small list with "Upload file" and "New project" | 3 s |
| 2 | Click "Upload file" | The Mac's file window opens | 5 s |
| 3 | Choose `notes.txt` | "New" shows a turning ring, then "notes.txt" is in the list with its date | 20 s |
| 4 | Set up ADD-FILE `items.csv` | "items.csv" is listed | 20 s |
| 5 | Set up ADD-FILE `picture.png` | "picture.png" is listed with a small picture | 20 s |
| 6 | Click "Images" | Only "picture.png" | 5 s |
| 7 | Click "Documents" | "notes.txt" and "items.csv", not the picture | 5 s |
| 8 | Click "Uploads" | All three files | 5 s |
| 9 | Click "Generated files" | "Nothing of this kind yet" and "Choose All to see everything in your library." | 5 s |
| 10 | Click "Videos" | "Nothing of this kind yet" | 5 s |
| 11 | Click "Artifacts" | "Nothing of this kind yet" | 5 s |
| 12 | Click "All" | All three files again | 5 s |
| 13 | Click the box "Search files and projects" (read aloud "Search the library by name") | The cursor is in it | 3 s |
| 14 | Type `note` | After a moment only "notes.txt" | 5 s |
| 15 | Clear the search box | All three files | 3 s |
| 16 | Click the sort button "Modified" (read aloud "Sort by Modified") | A list "Modified", "Name", "Size", "Type" | 3 s |
| 17 | Choose "Name" | The order is "items.csv", "notes.txt", "picture.png" and the button reads "Name" | 5 s |
| 18 | Click the lines button (tip "List view") | A table with the columns "Name", "Modified", "Size" and a last column for the three dots (read aloud "Actions") | 3 s |
| 19 | Click the squares button (tip "Grid view") | Tiles again | 3 s |
| 20 | Scroll to the bottom of the page | No "Show more": a page holds 24 files | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 22 | Loading | Reload | A turning ring with "Loading your library", then the files; "Your library is empty" never shows first | 40 s |
| 23 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Repeated press | Rapid-click "New" | The small list is open once (five presses) | 5 s |
| 25 | Repeated press | Press Escape | The list closes | 3 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 30 s |
| 27 | Session ends while idle | Wait 90 s | The first browser may stay as it is or move to sign-in by itself; write which | 90 s |
| 28 | Session ends while idle | Click "Uploads" | "Sign in to see your library", "Your files and artifacts are safe. Sign in to see them." with "Sign in", or "Your session has expired. Sign in again to continue." with "Retry"; write which | 20 s |
| 29 | Session ends while idle | Reload | "Your session expired." with "Sign in again", or the sign-in page; write which | 30 s |
| 30 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 31 | Session ends mid-action | Open `http://localhost:3000/chat/library` | The three files | 15 s |
| 32 | Session ends mid-action | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 33 | Session ends mid-action | Click "New" | The small list | 3 s |
| 34 | Session ends mid-action | Click "Upload file" | The Mac's file window | 10 s |
| 35 | Session ends mid-action | Choose `items.csv` | "New" is turning | 5 s |
| 36 | Session ends mid-action | Set up SESSION-END | The first tab shows sign-in, "Sign in to see your library" or an error line; write which | 60 s |
| 37 | Session ends mid-action | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 38 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 39 | Session ends mid-action | Open `http://localhost:3000/chat/library` | Count the "items.csv" rows: one, or two if the upload finished; no half file | 15 s |
| 40 | Input limits | Click "New" | The small list | 3 s |
| 41 | Input limits | Click "Upload file" | The Mac's file window | 5 s |
| 42 | Input limits | Choose `too-large.txt` | A red line ""too-large.txt" is larger than the 25 MB limit for one file."; no new file | 20 s |
| 43 | Input limits | Click "New" | The small list | 3 s |
| 44 | Input limits | Click "Upload file" | The Mac's file window | 5 s |
| 45 | Input limits | Choose `empty.txt` | A red line ""empty.txt" is empty. Add content to the file and try again."; no new file | 20 s |
| 46 | Input limits | Run `mkdir -p ~/agi-qa-files/many && for i in $(seq 1 21); do echo $i > ~/agi-qa-files/many/f$i.txt; done` | Terminal is ready for the next command | 10 s |
| 47 | Input limits | Click "New" | The small list | 3 s |
| 48 | Input limits | Click "Upload file" | The Mac's file window | 5 s |
| 49 | Input limits | Open the folder `many` in the file window | The 21 files | 5 s |
| 50 | Input limits | Press Command A | All 21 are marked | 3 s |
| 51 | Input limits | Click "Open" | "New" turns, then "f1.txt" to "f21.txt" are in the list; there is no limit on how many you choose | 20 s |
| 52 | Input limits | Click the box "Search files and projects" | The cursor is in it | 3 s |
| 53 | Input limits | Type `<b>😀 سلام` | "No matches" and "Nothing here matches that name. Try a shorter search." | 5 s |
| 54 | Input limits | Clear the search box | The files | 3 s |
| 55 | Empty | Set up SIGN-IN new | In a private window you are signed in as a new account | 60 s |
| 56 | Empty | Open `http://localhost:3000/chat/library` | "Your library is empty", "Files you upload and files your work produces collect here, with your projects." and "Upload a file" | 30 s |
| 57 | Empty | Click "Upload a file" | The Mac's file window; there is no "Start a chat" button here | 5 s |
| 58 | Empty | Press Escape | The file window closes | 3 s |
| 59 | Empty | Close the private window | The `premium` window is in front | 5 s |
| 60 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 61 | Error | Reload | "Something went wrong on our side. Try again shortly." with "Retry", and above it "Generations" with the same sentence; never "Your library is empty" | 30 s |
| 62 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 63 | Error | Click "Retry" | The files; the "Generations" line may stay until a reload, write whether it does | 20 s |
| 64 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 65 | Offline | Click "New" | The small list | 3 s |
| 66 | Offline | Click "Upload file" | The Mac's file window | 5 s |
| 67 | Offline | Choose `items.csv` | A red line "You appear to be offline. Check your connection."; no new file | 30 s |
| 68 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 69 | Offline | Click "New" | The small list | 3 s |
| 70 | Offline | Click "Upload file" | The Mac's file window | 5 s |
| 71 | Offline | Choose `items.csv` | A second "items.csv" appears and the red line goes | 30 s |
| 72 | Refresh | Click the lines button (tip "List view") | The table | 3 s |
| 73 | Refresh | Click "Images" | Only the picture | 5 s |
| 74 | Refresh | Reload | Still the table, but the tab is "All" again, the sort "Modified" and the search box empty | 20 s |

### Pass

Each file was added once, tabs and search showed only matches, and a file that was refused said so.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the tab and the number of rows.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and click the squares button ("Grid view").
2. Delete the added files (three dots, "Delete"), then in "Recently deleted" choose "Delete permanently".
3. Delete the folder `many`.

## Flow LIBRARY-02: Open a file, download it and ask about it

Covers: `dialog:web/library-view`, `panel:web/download-card`, `panel:web/generated-file-card`, `outside:browser/print-window`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/library`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Set up ADD-FILE `notes.txt`, ADD-FILE `items.csv` and ADD-FILE `picture.png`. Nothing else is in the Library.
- Anchors: the three tiles; the tabs; the "New" button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the tile "notes.txt" | A viewer over the page: "Library" then "notes.txt" at the top, the words "The code word is VELA-74.", a download arrow and an x, and at the bottom a box "Ask about this file" | 10 s |
| 2 | Look at the top right of the viewer | No zoom buttons and no "Download as text": zoom is for pictures, and a text file is already text | 3 s |
| 3 | Click the download arrow (read aloud "Download notes.txt") | "notes.txt" in Downloads holds "The code word is VELA-74." | 15 s |
| 4 | Click the x (read aloud "Close file viewer") | The viewer closes | 3 s |
| 5 | Click the tile "items.csv" | The viewer shows a table with "item", "count" and "pencil", "12" | 10 s |
| 6 | Press Escape | The viewer closes | 3 s |
| 7 | Click the tile "picture.png" | The picture, with a minus button, "100%", a plus button, a download arrow and an x | 10 s |
| 8 | Click the plus button (read aloud "Zoom in") | "125%" and a larger picture | 3 s |
| 9 | Click the minus button (read aloud "Zoom out") | "100%" again | 3 s |
| 10 | Press Escape | The viewer closes | 3 s |
| 11 | Click the tile "notes.txt" | The viewer with the text | 10 s |
| 12 | Click the box "Ask about this file" | The cursor is in it | 3 s |
| 13 | Type `QA echo hi` | The words are in the box and the send button is no longer grey | 3 s |
| 14 | Click the send button (read aloud "Ask") | A new chat page: "notes.txt" is attached to the message box, which holds "QA echo hi"; nothing is sent yet | 20 s |
| 15 | Press Return | The message is sent and the answer is "hi" | 30 s |
| 16 | Open `http://localhost:3000/chat/library` | The three files | 15 s |
| 17 | Look for a print button on the page and in a viewer | There is none, so the browser's print window never opens from here | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 19 | Loading | Click the tile "notes.txt" | The viewer with a turning ring, then the text | 40 s |
| 20 | Loading | Press Escape | The viewer closes | 3 s |
| 21 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Repeated press | Click the tile "notes.txt" | The viewer with the text | 10 s |
| 23 | Repeated press | Click the box "Ask about this file" | The cursor is in it | 3 s |
| 24 | Repeated press | Type `QA echo once` | The words are in the box | 3 s |
| 25 | Repeated press | Rapid-click the send button ("Ask") | One new chat page with one "notes.txt" attached and the words once | 30 s |
| 26 | Repeated press | Press Return | One message and the answer "once"; Terminal 1 prints one numbered line | 30 s |
| 27 | Session ends while idle | Open `http://localhost:3000/chat/library` | The three files | 15 s |
| 28 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 30 s |
| 29 | Session ends while idle | Wait 90 s | The first browser may stay as it is or move to sign-in by itself; write which | 90 s |
| 30 | Session ends while idle | Click the tile "notes.txt" | "Your session has expired. Sign in again to continue." with "Try again" and "Download to view", or sign-in already shows; write which | 20 s |
| 31 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 32 | Session ends mid-action | Open `http://localhost:3000/chat/library` | The three files | 15 s |
| 33 | Session ends mid-action | Click the tile "notes.txt" | The viewer with the text | 10 s |
| 34 | Session ends mid-action | Click the box "Ask about this file" | The cursor is in it | 3 s |
| 35 | Session ends mid-action | Type `QA half` | The words are in the box | 3 s |
| 36 | Session ends mid-action | Set up SESSION-END | The first tab shows sign-in, "Sign in to see your library" or the viewer; write which | 30 s |
| 37 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 38 | Session ends mid-action | Open `http://localhost:3000/chat/library` | No viewer, and no chat was made with "QA half" | 15 s |
| 39 | Input limits | Click the tile "notes.txt" | The viewer | 10 s |
| 40 | Input limits | Click the box "Ask about this file" | The cursor is in it | 3 s |
| 41 | Input limits | Type three spaces | The send button stays grey | 3 s |
| 42 | Input limits | Type `<b>😀 سلام` | The signs stand as typed | 3 s |
| 43 | Input limits | Press Return | A new chat page with "notes.txt" and the signs as typed in the message box, not sent | 20 s |
| 44 | Input limits | Clear the message box | The field is empty | 3 s |
| 45 | Empty | Open `http://localhost:3000/chat/library` | The three files | 15 s |
| 46 | Empty | Click "Videos" | "Nothing of this kind yet", so there is no file to open | 5 s |
| 47 | Empty | Click "All" | The three files | 5 s |
| 48 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 49 | Error | Click the tile "items.csv" | "Something went wrong on our side. Try again shortly." with "Try again" and "Download to view" | 20 s |
| 50 | Error | Click "Download to view" | The same sentence in red at the top of the viewer | 15 s |
| 51 | Error | Type `QA kept` in "Ask about this file" | The words are in the box | 3 s |
| 52 | Error | Click the send button ("Ask") | The red line at the top; "QA kept" is still in the box and no new page opens | 20 s |
| 53 | Error | Press Escape | The viewer closes; the same red line stands under the tile "items.csv" | 5 s |
| 54 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 55 | Error | Click the tile "items.csv" | The table again | 20 s |
| 56 | Error | Press Escape | The viewer closes | 3 s |
| 57 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 58 | Offline | Click the three dots on "notes.txt" (read aloud "Actions for notes.txt") | A list with "Download" | 3 s |
| 59 | Offline | Click "Download" | Under the tile "You appear to be offline. Check your connection." | 15 s |
| 60 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 61 | Offline | Click the three dots on "notes.txt" | The list | 3 s |
| 62 | Offline | Click "Download" | The file is saved and the red line goes | 15 s |
| 63 | Refresh | Click the tile "notes.txt" | The viewer | 10 s |
| 64 | Refresh | Reload | The Library without the viewer | 20 s |

### Pass

The text read "VELA-74", the downloads were right, and asking made one chat page that held the file and the words.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the file name shown in the viewer.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats and downloaded files, then delete the added files and "Delete permanently" in "Recently deleted".

## Flow LIBRARY-03: Act on a file, delete, restore and delete forever

Covers: `dialog:web/library-view`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/library`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Set up ADD-FILE `notes.txt` and ADD-FILE `picture.png`. The Library holds nothing else, "Recently deleted" is empty and the account has no project.
- Anchors: the three dots on a tile (read aloud "Actions for notes.txt"); "Recently deleted"; the "New" button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the three dots on "notes.txt" (read aloud "Actions for notes.txt") | A list "Download", "Add to chat", "Add to project", "Delete" | 3 s |
| 2 | Click "Add to chat" | A new chat page with "notes.txt" attached to the message box, nothing sent | 20 s |
| 3 | Open `http://localhost:3000/chat/library` | Both files | 15 s |
| 4 | Click the three dots on "picture.png" | The same list with "Remix" as well | 3 s |
| 5 | Click "Remix" | A new chat page with "picture.png" attached and the message box set to make a picture | 20 s |
| 6 | Open `http://localhost:3000/chat/library` | Both files | 15 s |
| 7 | Click the three dots on "notes.txt" | The list | 3 s |
| 8 | Click "Add to project" | A window "Add to project", "notes.txt becomes a project file, so every chat in that project can use it." and "You have no projects yet. Create one first, then add this file to it." | 5 s |
| 9 | Press Escape | The window closes | 3 s |
| 10 | Click "New" | The list with "New project" | 3 s |
| 11 | Click "New project" | The Projects page | 10 s |
| 12 | Click "New project" | A small form with "Project name" | 3 s |
| 13 | Type `QA lib` | The words are in the box | 3 s |
| 14 | Click "Create project" | The page of "QA lib" | 15 s |
| 15 | Open `http://localhost:3000/chat/library` | A folder tile "QA lib" before the two files | 15 s |
| 16 | Click the three dots on "notes.txt" | The list | 3 s |
| 17 | Click "Add to project" | The window lists "QA lib" | 5 s |
| 18 | Click "QA lib" | A turning ring, the window closes and a notice says "Added to QA lib" | 20 s |
| 19 | Reload | A second "notes.txt" whose line starts "QA lib ·" | 20 s |
| 20 | Click the three dots on that second "notes.txt" | "Download", "Add to chat", "Open project", "Add to project" and no "Delete" | 3 s |
| 21 | Click "Open project" | The page of "QA lib"; the file is under its "Sources" tab | 10 s |
| 22 | Open `http://localhost:3000/chat/library` | The folder and three files | 15 s |
| 23 | Click the folder tile "QA lib" (read aloud "Open QA lib") | The page of "QA lib" | 10 s |
| 24 | Open `http://localhost:3000/chat/library` | The folder and three files | 15 s |
| 25 | Click the three dots on the first "notes.txt", the one with no project name | A list with "Delete" | 3 s |
| 26 | Click "Delete" | A dialog "Delete notes.txt?", "It moves to Recently deleted, where it stays restorable for 30 days before it is removed for good.", "Cancel" and "Delete" | 3 s |
| 27 | Click "Delete" | "Working…" at most briefly, then the tile is gone; no notice | 10 s |
| 28 | Click "Recently deleted" | "notes.txt" with "Kept until" and a date | 10 s |
| 29 | Click the three dots on "notes.txt" | A list "Restore", "Delete permanently" | 3 s |
| 30 | Click "Restore" | "Recently deleted is empty" and "Deleted files wait here for 30 days before they are removed for good." | 10 s |
| 31 | Click "Recently deleted" again | The normal list with "notes.txt" back | 10 s |
| 32 | Click the three dots on that "notes.txt" | The list with "Delete" | 3 s |
| 33 | Click "Delete" | The dialog "Delete notes.txt?" | 3 s |
| 34 | Click "Delete" | The tile is gone | 10 s |
| 35 | Click "Recently deleted" | "notes.txt" | 10 s |
| 36 | Click the three dots on "notes.txt" | The list | 3 s |
| 37 | Click "Delete permanently" | A dialog "Permanently delete notes.txt?", "The stored bytes are erased now. Nothing restores this file, and anything linking to it stops resolving." | 3 s |
| 38 | Click "Delete permanently" | "Recently deleted is empty" | 10 s |
| 39 | Click "Recently deleted" | The normal list | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 40 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 41 | Loading | Click "Recently deleted" | "Loading your library", then "Recently deleted is empty", not before | 30 s |
| 42 | Loading | Click "Recently deleted" | The normal list again | 30 s |
| 43 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 44 | Repeated press | Click the three dots on "picture.png" | The list | 3 s |
| 45 | Repeated press | Click "Delete" | The dialog "Delete picture.png?" | 3 s |
| 46 | Repeated press | Rapid-click "Delete" | The buttons grey with "Working…"; one tile goes and no error shows | 10 s |
| 47 | Session ends while idle | Click "Recently deleted" | "picture.png" | 10 s |
| 48 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 30 s |
| 49 | Session ends while idle | Wait 90 s | The first browser may stay as it is or move to sign-in by itself; write which | 90 s |
| 50 | Session ends while idle | Click the three dots on "picture.png" | The list with "Restore", or sign-in already shows; write which | 5 s |
| 51 | Session ends while idle | Click "Restore" | Under the tile "Your session has expired. Sign in again to continue.", or "Sign in to see your library"; write which | 20 s |
| 52 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 53 | Session ends mid-action | Open `http://localhost:3000/chat/library` | The folder and the files | 15 s |
| 54 | Session ends mid-action | Click "Recently deleted" | "picture.png" is still there | 10 s |
| 55 | Session ends mid-action | Click the three dots on "picture.png" | The list | 3 s |
| 56 | Session ends mid-action | Click "Delete permanently" | The dialog "Permanently delete picture.png?" | 3 s |
| 57 | Session ends mid-action | Set up SESSION-END | The first tab shows sign-in, "Sign in to see your library" or the dialog; write which | 30 s |
| 58 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 59 | Session ends mid-action | Open `http://localhost:3000/chat/library` | The folder and the files | 15 s |
| 60 | Session ends mid-action | Click "Recently deleted" | "picture.png" was not erased | 10 s |
| 61 | Input limits | Not applicable: nothing is typed in this flow once the files are added. | - | - |
| 62 | Empty | Click the three dots on "picture.png" | The list with "Restore" | 3 s |
| 63 | Empty | Click "Restore" | "Recently deleted is empty" | 10 s |
| 64 | Error | Click "Recently deleted" | The normal list with "picture.png" | 10 s |
| 65 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 66 | Error | Click the three dots on "picture.png" | The list | 3 s |
| 67 | Error | Click "Delete" | The dialog "Delete picture.png?" | 3 s |
| 68 | Error | Click "Delete" | The dialog closes, the tile stays and a red line under it reads "Something went wrong on our side. Try again shortly." | 15 s |
| 69 | Error | Click the three dots on "picture.png" | The list | 3 s |
| 70 | Error | Click "Delete" | The dialog, and the red line stays behind it | 3 s |
| 71 | Error | Click "Delete" | The tile goes | 10 s |
| 72 | Offline | Click "Recently deleted" | "picture.png" | 10 s |
| 73 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 74 | Offline | Click the three dots on "picture.png" | The list with "Restore" | 3 s |
| 75 | Offline | Click "Restore" | A red line "You appear to be offline. Check your connection."; it stays in this view | 15 s |
| 76 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 77 | Offline | Click the three dots on "picture.png" | The list | 3 s |
| 78 | Offline | Click "Restore" | It leaves this view | 15 s |
| 79 | Refresh | Reload | The normal list, not "Recently deleted", with "picture.png" in it | 20 s |

### Pass

Delete asked first, restore brought the file back, and only the second, permanent delete removed it for good.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the list shown.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the project "QA lib", the chats made here, the files (also from "Recently deleted") and the downloads.

## Flow LIBRARY-04: Needs more than this Mac

Covers: `dialog:web/library-view`, `panel:web/download-card`, `panel:web/generated-file-card`, `outside:browser/print-window`, `panel:web/media-jobs-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/library`, signed in as `premium`, window 1280 by 800.
- State: Needs code execution (files and artifacts made by the assistant), a video model, and large or office files.
- Anchors: the Library page and its tiles.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look on a generated file in a chat for "Preview", "Download generated file", "Download", "Share generated file", "Share" and, on a video, "Video" | BLOCKED: no code execution makes files on the test stack | 3 s |
| 2 | Look on an artifact card in a chat for "Open" with its name, and "Download artifact" | BLOCKED until the test stack shows this card | 3 s |
| 3 | Look on an artifact tile in the Library | BLOCKED without a made artifact: a click opens it under the tile ("Loading preview", or "This artifact would not open" with "Retry"), with "Export as PDF" and "Export as Word", which save files | 3 s |
| 4 | Look in its three dots for "Open chat" and "Share link" | BLOCKED for the same reason: "Share link" asks "Create a public link to" the name with "Create link", then says "Link copied" or "Link created" | 3 s |
| 5 | Look for the list "Generations" while a picture or video is being made | BLOCKED: it shows "Queued", "Generating", "Failed", "Cancelled" with "Open chat", "Try again", "Cancel"; a "Done" one is not listed. A picture that failed reads "Failed" with its reason and stays that way until you press "Try again", which is offered for one hour. One whose chat was deleted for good is not listed | 3 s |
| 6 | Look in the viewer of a Word or Excel file | BLOCKED without such a test file: a button "Download as text" (read aloud "Download the text of" the name) | 3 s |
| 7 | Look for a video, a PDF and a file the server has lost | BLOCKED: a video plays in the viewer, a PDF opens in it, and a lost file reads "This file is unavailable right now. Try again later, or remove this entry." | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 9 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 10 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 11 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 12 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 13 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 14 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 15 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 16 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was either run where the missing service exists, or written as BLOCKED with what is missing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Nothing was made. Close the panel or window you opened.
