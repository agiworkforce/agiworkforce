# One project: chats, sources, notes, memory and settings

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The page of a project: header, chats, the Sources tab with "Create from your sources", "Notes" and the files, the memory and defaults in "Project settings", and the side panel of sources in a chat. Making and deleting projects is in `projects/projects-list-and-create.md`; sharing is in `projects/project-sharing.md`.

## Covers

- `web:/chat/projects/[id]`
- `panel:web/sources-panel`
- `dialog:web/add-sources`
- `dialog:web/file-preview`
- `panel:web/knowledge-index-status`
- `panel:web/project-studio`
- `panel:web/project-notes`
- `panel:web/project-memory-panel`
- `panel:web/project-default-model-field`
- `panel:web/project-chat-defaults-field`
- `panel:web/knowledge-files-panel`
- `panel:web/project-artifacts-panel`
- `panel:web/project-work-panel`
- `panel:web/project-load-error`
- `sheet:web/project-sources-panel`
- `panel:web/notebook-panel`
- `panel:web/notebook-cell-view`

## Set up for this file

- **MAKE-PAGE-PROJECT.** On `http://localhost:3000/chat/projects` click "New project", type `QA Page` in "Project name" and click "Create project". The page of "QA Page" opens.
- **OPEN-PAGE-PROJECT.** Open `http://localhost:3000/chat/projects` and click the card "QA Page".

## Flow PROJPAGE-01: Use the project header and start a chat inside it

Covers: `web:/chat/projects/[id]`

First run: confirmed 2026-12-26 (Mac, Chromium, test model)

### Preconditions and visual anchors

- Start: the page of "QA Page" (Set up MAKE-PAGE-PROJECT), signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: The project has no chat and is not pinned.
- Anchors: an arrow "←" at the top left with the tip "Back to projects"; three dots at the top right; a picture button above the name "QA Page"; the message box "New chat in QA Page"; the tabs "Chats", "Artifacts", "Tasks", "Sources", "Scheduled".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | The name, the message box, the five tabs, "Chats" selected, "No chats yet" and "Chats in QA Page will live here." | 10 s |
| 2 | Click the picture button above the name (read aloud "Change project icon and colour") | A small box (read aloud "Project icon and colour") with "Colour", a striped circle "Custom colour", "Icon" and "Close" | 3 s |
| 3 | Click the second colour dot under "Colour" (read aloud list "Project colour") | The dot gets a ring and the picture button takes the colour | 5 s |
| 4 | Click the second picture under "Icon" (read aloud list "Project icon") | The picture button shows that picture | 5 s |
| 5 | Click "Close" | The small box closes | 3 s |
| 6 | Click the three dots at the top right (read aloud "Project options") | A list "Share", "Project settings", "Pin project" | 3 s |
| 7 | Click "Pin project" | The list closes and the sidebar shows "QA Page" under "Projects", in "Pinned" | 5 s |
| 8 | Click the three dots | The list has "Unpin project" in place of "Pin project" | 3 s |
| 9 | Click "Unpin project" | "QA Page" leaves "Pinned" | 5 s |
| 10 | Click the three dots | The list with "Pin project" | 3 s |
| 11 | Click "Pin project" | "QA Page" is under "Pinned" | 5 s |
| 12 | Reload | "QA Page" is still under "Pinned" | 20 s |
| 13 | Click the message box "New chat in QA Page" | The cursor is in it | 2 s |
| 14 | Type `QA short` | The words are in the box | 2 s |
| 15 | Press Return | A new chat opens and shows "Short answer from the test model." | 20 s |
| 16 | Set up OPEN-PAGE-PROJECT | Under "Chats" one row for the new chat with its time | 15 s |
| 17 | Click the arrow at the top left ("Back to projects") | The projects list opens | 10 s |
| 18 | Open `http://localhost:3000/chat/projects/00000000-0000-0000-0000-000000000000` | "Back to projects", "Project not found" and "This cloud project does not exist, is unavailable to this account, or was deleted." | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up OPEN-PAGE-PROJECT | The page of "QA Page" | 15 s |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Reload | "Loading project...", then the page with the chat ("Loading chats..." only if the chats are still on their way); never "Project not found" | 40 s |
| 22 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Click the message box "New chat in QA Page" | The cursor is in it | 2 s |
| 24 | Repeated press | Type `QA echo once` | The words are in the box | 3 s |
| 25 | Repeated press | Rapid-click the send arrow | One new chat whose answer is "once"; Terminal 1 prints one numbered line | 20 s |
| 26 | Session ends while idle | Set up OPEN-PAGE-PROJECT | Two chats under "Chats" | 15 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 28 | Session ends while idle | Wait 90 s | The sign-in page still stands | 95 s |
| 29 | Session ends while idle | Reload | "Your session expired." with "Sign in again", or the sign-in page | 30 s |
| 30 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 31 | Session ends mid-action | Set up OPEN-PAGE-PROJECT | The page of "QA Page" | 15 s |
| 32 | Session ends mid-action | Click the message box "New chat in QA Page" | The cursor is in it | 2 s |
| 33 | Session ends mid-action | Type `QA half` | The words are in the box | 3 s |
| 34 | Session ends mid-action | Set up SESSION-END | The first tab shows sign-in or still the project page; write which | 30 s |
| 35 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 36 | Session ends mid-action | Set up OPEN-PAGE-PROJECT | No third chat, and the message box is empty: logging out erases unsent words | 15 s |
| 37 | Input limits | Clear the message box | The field is empty | 3 s |
| 38 | Input limits | Press Return | No chat is made and the page stays | 3 s |
| 39 | Input limits | Type `<b>😀 سلام` | The signs stand in the box as typed | 3 s |
| 40 | Input limits | Clear the message box | The field is empty | 3 s |
| 41 | Empty | Look under the tabs of a project that has no chat, as in step 1 | "No chats yet" and "Chats in QA Page will live here." | 5 s |
| 42 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 43 | Error | Reload | "Something went wrong on our side. Try again shortly." with "Retry"; never "Project not found" | 20 s |
| 44 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 45 | Error | Click "Retry" | The project page. Under "Chats" the words "Something went wrong on our side. Try again shortly." may stay, with their own second "Retry" | 20 s |
| 46 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 47 | Offline | Click the picture button above the name | The small box "Colour" and "Icon" | 3 s |
| 48 | Offline | Click the fourth colour dot | The colour changes, goes back, and a notice says "You appear to be offline. Check your connection." | 10 s |
| 49 | Offline | Press Escape | The small box closes | 3 s |
| 50 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 51 | Refresh | Reload | The colour and picture of steps 3 and 4 and both chats are still there; "Chats" is the open tab | 20 s |

### Pass

The colour and picture were kept, a message made one chat inside the project, and an unknown project said so.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the address.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here and the project "QA Page".

## Flow PROJPAGE-02: Add, find, preview and remove sources

Covers: `web:/chat/projects/[id]`, `panel:web/sources-panel`, `dialog:web/add-sources`, `dialog:web/file-preview`, `panel:web/knowledge-index-status`

First run: to confirm

### Preconditions and visual anchors

- Start: the page of "QA Page" (Set up MAKE-PAGE-PROJECT), signed in as `premium`, window 1280 by 800, gate on Normal.
- State: No source yet. The test files of the README exist.
- Anchors: on the "Sources" tab "Create from your sources", the row "Notes", "Give AGI more context" with "Add sources".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the tab "Sources" | "Loading..." at most briefly, then "Give AGI more context", "Add files or text to give AGI context." and "Add sources" | 15 s |
| 2 | Click "Add sources" | A window "Add sources": "Drag sources here", "Or use the options below to upload files, add text, or connect services.", "Upload", "Text input", a greyed "Google Drive" with "Coming soon", "Adding sources from Google Drive is coming soon." | 5 s |
| 3 | Click "Upload" | The Mac's file window | 5 s |
| 4 | Choose `notes.txt` | "Upload" greys while "Uploading “notes.txt”..." with a percent shows on the page behind the window; then the window closes, with "1 source" and "notes.txt" | 30 s |
| 5 | Look under "notes.txt" | "Indexing for search"; where no embedding service answers, as on this stack, then "The embedding provider did not respond; keyword search still works and indexing retries automatically." with "Retry indexing" | 60 s |
| 6 | Click "+ Add sources" | The window "Add sources" | 5 s |
| 7 | Click "Text input" | The window "Add text": "Title (optional)" (grey "e.g. Project notes"), "Content" (grey "Paste or type text to add as a source...") with the cursor, "Back", a greyed "Add text" | 5 s |
| 8 | Click "Back" | "Add sources" with its choices again | 3 s |
| 9 | Click "Text input" | The "Add text" form | 3 s |
| 10 | Click the box "Title (optional)" | The cursor is in it | 2 s |
| 11 | Type `QA text` | The words are in the field | 3 s |
| 12 | Click the box "Content" | The cursor is in it | 2 s |
| 13 | Type `The code word is ORCHID.` | "Add text" is no longer grey | 3 s |
| 14 | Click "Add text" | "Saving...", the window closes, "2 sources" and "QA text.txt" first | 20 s |
| 15 | Click the box "All" (read aloud "Filter sources by type") | "All", "Images", "PDFs", "Text", "Data (JSON/XML)" | 3 s |
| 16 | Choose "Images" | "No sources match the current filter." | 5 s |
| 17 | Click the box "Images" | The same five choices | 3 s |
| 18 | Choose "All" | Both sources | 3 s |
| 19 | Click the box "Newest" (read aloud "Sort sources") | "Newest" and "Oldest" | 3 s |
| 20 | Choose "Oldest" | "notes.txt" comes first | 3 s |
| 21 | Click the box "Search sources by name or summary" | The cursor is in it | 2 s |
| 22 | Type `zzz` | "No sources match “zzz”." | 3 s |
| 23 | Clear the box | Both sources | 3 s |
| 24 | Click "notes.txt" (read aloud "Preview notes.txt") | A window "notes.txt" with its type and size, "The code word is VELA-74.", "Download" and "Close" | 10 s |
| 25 | Click "Download" (read aloud "Download notes.txt") | "notes.txt" is saved in Downloads | 15 s |
| 26 | Click "Close" (read aloud "Close preview") | The window closes | 3 s |
| 27 | Click the bin on "QA text.txt" (tip "Remove source", read aloud "Remove QA text.txt") | A dialog "Remove QA text.txt?" saying the file is deleted and cannot be undone, "Cancel" and "Remove file" | 3 s |
| 28 | Click "Remove file" | The row goes, the button may read "Working…", then "1 source" | 15 s |
| 29 | Drag `items.csv` from the Finder onto the dashed line "Drop more files to add them" | "Uploading “items.csv”...", then "2 sources" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 31 | Loading | Click the tab "Chats" | "No chats yet" | 15 s |
| 32 | Loading | Click the tab "Sources" | "Loading..." for some seconds, then the two sources; never "Give AGI more context" first | 30 s |
| 33 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 34 | Repeated press | Click "+ Add sources" | The window "Add sources" | 3 s |
| 35 | Repeated press | Click "Text input" | The "Add text" form | 3 s |
| 36 | Repeated press | Type `QA rapid` | The words are in "Content" | 3 s |
| 37 | Repeated press | Rapid-click "Add text" | The button reads "Saving..." and greys; one new source "Text note.txt" | 20 s |
| 38 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 39 | Session ends while idle | Wait 90 s | The sign-in page still stands | 95 s |
| 40 | Session ends while idle | Look | No "notes.txt" and no bin | 5 s |
| 41 | Session ends while idle | Look | No dialog "Remove notes.txt?" and no notice | 5 s |
| 42 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 43 | Session ends mid-action | Set up OPEN-PAGE-PROJECT | The page of "QA Page" | 15 s |
| 44 | Session ends mid-action | Click the tab "Sources" | Three sources, "notes.txt" among them | 15 s |
| 45 | Session ends mid-action | Click "+ Add sources" | The window "Add sources" | 3 s |
| 46 | Session ends mid-action | Click "Text input" | The "Add text" form | 3 s |
| 47 | Session ends mid-action | Type `QA half` | The words are in "Content" | 3 s |
| 48 | Session ends mid-action | Set up SESSION-END | The first tab shows sign-in or still the window; write which | 30 s |
| 49 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 50 | Session ends mid-action | Set up OPEN-PAGE-PROJECT | The page of "QA Page" | 15 s |
| 51 | Session ends mid-action | Click the tab "Sources" | Three sources and no source made from "QA half" | 15 s |
| 52 | Input limits | Click "+ Add sources" | The window "Add sources" | 3 s |
| 53 | Input limits | Click "Text input" | The "Add text" form | 3 s |
| 54 | Input limits | Type three spaces | "Add text" stays greyed | 3 s |
| 55 | Input limits | Run `printf '%0120dZZ' 0 \| pbcopy` | Terminal is ready for the next command | 5 s |
| 56 | Input limits | Click the box "Title (optional)" | The cursor is in it | 2 s |
| 57 | Input limits | Press Command V | Only zeros: the box stopped at 120 characters | 3 s |
| 58 | Input limits | Clear the box "Title (optional)" | The field is empty | 3 s |
| 59 | Input limits | Type `سلام` | The word is in the title box | 3 s |
| 60 | Input limits | Click the box "Content" | The cursor is in it | 2 s |
| 61 | Input limits | Type `QA arabic` | "Add text" is no longer grey | 3 s |
| 62 | Input limits | Click "Add text" | The new source is named "سلام.txt", after its title | 20 s |
| 63 | Input limits | Click "+ Add sources" | The window "Add sources" | 3 s |
| 64 | Input limits | Click "Text input" | The "Add text" form with "Title (optional)" empty | 3 s |
| 65 | Input limits | Click the box "Content" | The cursor is in it | 2 s |
| 66 | Input limits | Type `QA note one` | "Add text" is no longer grey | 3 s |
| 67 | Input limits | Click "Add text" | A new source "Text note (2).txt", beside the "Text note.txt" of step 37, which stays | 30 s |
| 68 | Input limits | Drag `picture.png` and `empty.txt` together onto the line "Drop more files to add them" | "picture.png" is added, and a red box says "1 of 2 files were not added. empty.txt: empty.txt is empty." with "Dismiss" | 30 s |
| 69 | Input limits | Drag `too-large.txt` onto the same line | "too-large.txt is larger than the 25 MiB attachment limit." with "Dismiss" | 15 s |
| 70 | Input limits | Click "Dismiss" | The red box goes | 3 s |
| 71 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 72 | Error | Click the tab "Chats" | The "Chats" tab | 15 s |
| 73 | Error | Click the tab "Sources" | "Failed to load sources." with "Retry" | 20 s |
| 74 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 75 | Error | Click "Retry" | "Loading...", then the sources | 20 s |
| 76 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 77 | Offline | Drag `picture.png` onto the line "Drop more files to add them" | "You appear to be offline. Check your connection." with "Dismiss"; the message does not name the file | 30 s |
| 78 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 79 | Refresh | Reload | The page opens on "Chats" | 20 s |
| 80 | Refresh | Click the tab "Sources" | The same sources, no red box, the search box empty, "All" and "Newest" | 15 s |
| 81 | Empty | Set up MAKE-PAGE-PROJECT | A second, new project "QA Page" opens | 15 s |
| 82 | Empty | Click the tab "Sources" | "Give AGI more context" with "Add sources", and no drop line | 10 s |
| 83 | Empty | Drag `items.csv` onto the middle of the page | While over the page: "Drop files here", "Release to attach to your message" and "Up to 20 files"; after release the file is on the message box, not in the sources | 15 s |

### Pass

Files and text were added once, filters and search showed only matches, and removing asked first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the list and the line under each source.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete both "QA Page" projects and the downloaded file.

## Flow PROJPAGE-03: Keep notes, make from sources, set memory and defaults

Covers: `panel:web/project-studio`, `panel:web/project-notes`, `panel:web/project-memory-panel`, `panel:web/project-default-model-field`, `panel:web/project-chat-defaults-field`, `panel:web/knowledge-files-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: the page of "QA Page" (Set up MAKE-PAGE-PROJECT), signed in as `premium`, window 1280 by 800, gate on Normal.
- State: No notes, no memory, no source. The list has no other "QA Page" at the start. "Persistent memory" is on in Settings, Personalization (a seeded account has it off, and "Add" then says "Memory is turned off in your settings.").
- Anchors: the tab "Sources" with "Create from your sources" and the row "Notes"; the three dots at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the tab "Sources" | "Create from your sources", "Each opens a new chat in this project, grounded in its sources." and "Briefing doc", "Study guide", "FAQ", "Timeline", "Mind map", "Data table", "Quiz", "Flashcards", "Learning overview", "Infographic", "Slide deck" | 10 s |
| 2 | Click the row "Notes" ("Kept beside your sources and used as one") | It opens: the turning AGI mark, then an empty editor and a greyed "Save notes" | 15 s |
| 3 | Click inside the editor | The cursor is in it | 3 s |
| 4 | Type `QA note` | "Unsaved changes" and "Save notes" is no longer grey | 3 s |
| 5 | Click the tab "Chats" | A dialog "Discard unsaved changes?" with "Your notes have not been saved. If you leave now, they will be lost.", "Keep editing", "Discard" | 3 s |
| 6 | Click "Keep editing" | Still on "Sources" with "QA note" | 3 s |
| 7 | Click "Save notes" | "Saving…", then "Notes saved. The assistant uses them as a source in this project."; the sources show "Notes.md" | 20 s |
| 8 | Click "Briefing doc" | A new chat in the project opens; your message starts "Write a briefing document from this project's sources" and the answer starts "Test model answer to: Write a briefing document". An answer about live sources or a web search is FAIL | 30 s |
| 9 | Set up OPEN-PAGE-PROJECT | The page of "QA Page" | 15 s |
| 10 | Click the three dots at the top right | The list with "Project settings" | 3 s |
| 11 | Click "Project settings" | The window "Project settings" | 10 s |
| 12 | Scroll to "Default model" | "New chats in this project start on this model. You can still switch in any chat." and a box "No default, use the model you last picked" | 5 s |
| 13 | Click the box under "Default model" | The list of models on your plan | 3 s |
| 14 | Choose the second line of the list | The box shows that model | 3 s |
| 15 | Scroll to "New chats start with" | "Tools on for every new chat here. You can turn them off in any chat.", "Run code", "Research", "Skill" with "No Skill" | 5 s |
| 16 | Click the box beside "Research" | It is ticked | 3 s |
| 17 | Scroll to "Memory" | A tick box "Use memories from outside this project"; below it "No memories that only this project uses yet.", a box with grey "e.g. This project targets the EU market." (read aloud "Add a memory only this project uses") and a greyed "Add" | 10 s |
| 18 | Click that box | The cursor is in it | 2 s |
| 19 | Type `QA fact` | "Add" is no longer grey | 3 s |
| 20 | Click "Add" | "QA fact" is listed with a pencil and a bin; the box empties | 15 s |
| 21 | Click the pencil (read aloud "Edit project memory: QA fact") | The line becomes a box with "Cancel" and "Save" | 3 s |
| 22 | Click "Cancel" | "QA fact" unchanged | 3 s |
| 23 | Click the bin (read aloud "Delete project memory: QA fact") | A dialog "Delete this project memory?" with "Cancel" and "Delete memory" | 3 s |
| 24 | Click "Delete memory" | The memory is gone | 15 s |
| 25 | Scroll to "Files" | "Context for every chat in this project.", "Knowledge Files" with "1 of 40 files" and a size, "Upload", "Notes.md", "Drop more files to add them" | 10 s |
| 26 | Click "Upload" | The Mac's file window | 5 s |
| 27 | Choose `items.csv` | "Uploading..." on the button, then "2 of 40 files" and "items.csv" on top | 30 s |
| 28 | Click "items.csv" (read aloud "Preview items.csv") | A window "items.csv" showing "pencil" and "12" | 10 s |
| 29 | Press Escape | The preview closes and "Project settings" stays | 3 s |
| 30 | Click the bin on "items.csv" (tip "Remove file", read aloud "Remove items.csv") | A dialog "Remove items.csv?" with "Remove file" | 3 s |
| 31 | Click "Remove file" | "items.csv" leaves the list | 15 s |
| 32 | Click "Save" | The window closes and the notice "Project updated" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Session ends while idle | Click the tab "Sources" | The sources and "Briefing doc" | 10 s |
| 34 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 35 | Session ends while idle | Wait 90 s | The sign-in page still stands | 95 s |
| 36 | Session ends while idle | Look | No "Briefing doc" button; no chat is made | 5 s |
| 37 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 38 | Session ends mid-action | Set up OPEN-PAGE-PROJECT | The page of "QA Page" | 15 s |
| 39 | Session ends mid-action | Click the tab "Sources" | The row "Notes" | 10 s |
| 40 | Session ends mid-action | Click the row "Notes" | The editor with "QA note" | 15 s |
| 41 | Session ends mid-action | Click inside the editor | The cursor is in it | 3 s |
| 42 | Session ends mid-action | Type `QA half` | "Unsaved changes" | 3 s |
| 43 | Session ends mid-action | Set up SESSION-END | Sign-in, a question from the browser about leaving, or the page; write which | 30 s |
| 44 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 45 | Session ends mid-action | Set up OPEN-PAGE-PROJECT | The page of "QA Page" | 15 s |
| 46 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 47 | Loading | Click the tab "Sources" | The row "Notes" | 15 s |
| 48 | Loading | Click the row "Notes" | The turning AGI mark (read aloud "Loading your notes" or "Opening the notes"), then "QA note" without "QA half" | 40 s |
| 49 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 50 | Repeated press | Click inside the editor | The cursor is in it | 3 s |
| 51 | Repeated press | Type `QA twice` | "Unsaved changes" | 3 s |
| 52 | Repeated press | Rapid-click "Save notes" | One notice "Notes saved." and one "Notes.md" in the sources | 20 s |
| 53 | Input limits | Click the three dots at the top right | The list with "Project settings" | 3 s |
| 54 | Input limits | Click "Project settings" | The window "Project settings" | 10 s |
| 55 | Input limits | Click the box "e.g. This project targets the EU market." | The cursor is in it | 3 s |
| 56 | Input limits | Type three spaces | "Add" stays greyed | 3 s |
| 57 | Input limits | Click the x at the top right of the window | The window closes at once | 3 s |
| 58 | Empty | Set up MAKE-PAGE-PROJECT | A second, new project "QA Page" | 15 s |
| 59 | Empty | Click the three dots at the top right | The list with "Project settings" | 3 s |
| 60 | Empty | Click "Project settings" | The window "Project settings" | 10 s |
| 61 | Empty | Scroll to "Files" | A dashed box (read aloud "Drop files here or click to upload") with "No knowledge files yet" and "Drop files or click Upload. Images, PDFs, text and JSON work." | 10 s |
| 62 | Empty | Click the x at the top right of the window | The window closes | 3 s |
| 63 | Error | Set up OPEN-PAGE-PROJECT | The page of the project that has the notes; if the other "QA Page" opens, click its card | 15 s |
| 64 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 65 | Error | Click the tab "Sources" | "Failed to load sources." with "Retry", and the row "Notes" | 20 s |
| 66 | Error | Click the row "Notes" | "Your notes could not be loaded." with "Try again" | 20 s |
| 67 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 68 | Error | Click "Try again" | The editor with "QA twice" | 20 s |
| 69 | Error | Click inside the editor | The cursor is in it | 3 s |
| 70 | Error | Type `QA err` | "Unsaved changes" | 3 s |
| 71 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 72 | Error | Click "Save notes" | The notice "The network gate answered instead of the server."; the words stay | 20 s |
| 73 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 74 | Offline | Click "Save notes" | The notice "You appear to be offline. Check your connection."; "Unsaved changes" stays | 20 s |
| 75 | Offline | Click the three dots at the top right | The list with "Project settings" | 3 s |
| 76 | Offline | Click "Project settings" | The window opens; under "Memory" it says "The loaded memory list may be out of date." with "Reload memories" | 20 s |
| 77 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 78 | Offline | Click "Reload memories" | That line goes | 20 s |
| 79 | Offline | Click the x at the top right of the window | The window closes | 3 s |
| 80 | Refresh | Reload | The browser asks whether to reload and lose the changes | 5 s |
| 81 | Refresh | Press Escape | The question closes and "QA err" is still in the editor | 3 s |
| 82 | Refresh | Click "Save notes" | "Notes saved. The assistant uses them as a source in this project." | 20 s |
| 83 | Error | Open the address of this page in a second browser tab | The same project page on "Chats" | 20 s |
| 84 | Error | Click the tab "Sources" of the page | The row "Notes" | 10 s |
| 85 | Error | Click the row "Notes" | The editor with "QA err" | 15 s |
| 86 | Error | Click inside the editor | The cursor is in it | 3 s |
| 87 | Error | Type `QA other tab` | "Unsaved changes" | 3 s |
| 88 | Error | Click "Save notes" | "Notes saved. The assistant uses them as a source in this project." | 20 s |
| 89 | Error | Switch to the first browser tab | The editor with "QA err" and without "QA other tab" | 5 s |
| 90 | Error | Click inside the editor | The cursor is in it | 3 s |
| 91 | Error | Type `QA first tab` | "Unsaved changes" | 3 s |
| 92 | Error | Click "Save notes" | No "Notes saved." Instead "These notes were changed somewhere else after you opened them, so yours were not saved. The newer notes are below. Copy what you want to keep into yours, then save again to replace them.", the text with "QA other tab" (read aloud "Newer notes") and "Use newer notes"; the editor still has "QA first tab" | 20 s |
| 93 | Error | Click "Use newer notes" | A dialog "Use the newer notes?" with "What you wrote here has not been saved and will be lost.", "Cancel" and "Use newer notes" | 3 s |
| 94 | Error | Click "Cancel" | The editor still has "QA first tab" | 3 s |
| 95 | Error | Click "Save notes" | "Notes saved.", the newer text goes, and the sources show one "Notes.md" | 20 s |
| 96 | Refresh | Reload | The page on "Chats" | 20 s |
| 97 | Refresh | Click the three dots at the top right | The list with "Project settings" | 3 s |
| 98 | Refresh | Click "Project settings" | The chosen model and the ticked "Research" are still there | 10 s |

### Pass

Notes, memory, defaults and files were each saved once, failures kept the typed text, and every removal asked first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write which part of the page or window.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here and the project "QA Page".

## Flow PROJPAGE-04: The other tabs and the sources panel beside a chat

Covers: `panel:web/project-artifacts-panel`, `panel:web/project-work-panel`, `panel:web/project-load-error`, `sheet:web/project-sources-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: the page of "QA Page" (Set up MAKE-PAGE-PROJECT), signed in as `premium`, window 1280 by 800, gate on Normal.
- State: One chat in the project: type `QA html` in "New chat in QA Page", press Return, wait for the answer, then Set up OPEN-PAGE-PROJECT.
- Anchors: the tabs "Artifacts", "Tasks", "Scheduled"; the chat under "Chats".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the tab "Artifacts" | One row for the web page with its kind and date ("Loading artifacts..." may show first) | 20 s |
| 2 | Click the tab "Tasks" | "No tasks yet" and "Tasks in QA Page show up here." ("Loading tasks..." may show first) | 20 s |
| 3 | Click the tab "Scheduled" | "Scheduled", "Recurring tasks that run with QA Page’s instructions and files in scope.", "Sort by Next run", "New task in this project", a box "Search scheduled tasks...", "No scheduled tasks in this project yet", "Create your first scheduled task" and ideas to start from | 20 s |
| 4 | Click the tab "Chats" | The chat | 5 s |
| 5 | Click the chat | The chat opens | 10 s |
| 6 | Click the folder button at the top right (tip "Project sources", read aloud "Open project sources") | A panel at the right titled "QA Page sources" with an x and the sources list, empty: "Give AGI more context" | 10 s |
| 7 | Click the x of the panel (read aloud "Close project sources") | The panel closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 9 | Loading | Click the folder button (tip "Project sources") | The panel with "Loading..." and then "Give AGI more context" | 30 s |
| 10 | Loading | Click the x of the panel | The panel closes | 3 s |
| 11 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 12 | Repeated press | Rapid-click the folder button (tip "Project sources") | One panel, open after five presses | 5 s |
| 13 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 14 | Session ends while idle | Wait 90 s | The sign-in page still stands | 95 s |
| 15 | Session ends while idle | Reload | "Your session expired." with "Sign in again", or the sign-in page | 30 s |
| 16 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 17 | Session ends mid-action | Set up OPEN-PAGE-PROJECT | The page of "QA Page" | 15 s |
| 18 | Session ends mid-action | Click the chat | The chat opens | 10 s |
| 19 | Session ends mid-action | Click the folder button (tip "Project sources") | The panel is open | 5 s |
| 20 | Session ends mid-action | Set up SESSION-END | The first tab shows sign-in or still the chat; write which | 30 s |
| 21 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 22 | Input limits | Not applicable: these tabs and this panel have no field of their own; the search box of sources is checked in flow PROJPAGE-02. | - | - |
| 23 | Empty | Set up MAKE-PAGE-PROJECT | A second, new project "QA Page" | 15 s |
| 24 | Empty | Click the tab "Artifacts" | "No artifacts yet" and "Documents, diagrams and code that chats in QA Page produce will collect here." | 10 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 26 | Error | Click the tab "Tasks" | "Something went wrong on our side. Try again shortly." with "Retry" | 20 s |
| 27 | Error | Click the tab "Artifacts" | "This project’s artifacts could not be loaded.", with "Retry" | 20 s |
| 28 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Error | Click "Retry" | "No artifacts yet" | 20 s |
| 30 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 31 | Offline | Click the tab "Artifacts" | "This project’s artifacts could not be loaded." | 20 s |
| 32 | Offline | Click the tab "Tasks" | "You appear to be offline. Check your connection." | 20 s |
| 33 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 34 | Refresh | Reload | The page opens on "Chats", not on the tab you left | 20 s |

### Pass

Every tab said what it holds or that it holds nothing, and the sources panel opened and closed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the tab.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here and both "QA Page" projects.

## Flow PROJPAGE-05: Needs more than this Mac

Covers: `web:/chat/projects/[id]`, `panel:web/sources-panel`, `panel:web/knowledge-index-status`, `panel:web/project-work-panel`, `panel:web/notebook-panel`, `panel:web/notebook-cell-view`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Needs Google Drive, a health records service, an indexing service that fails, more than 80 chats, a team workspace or a cloud code sandbox. The test stack has none of the services, so indexing fails on it.
- Anchors: the project page and the AGI Code page at `http://localhost:3000/code`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look on a source from Google Drive for "Refresh from Google Drive" (read aloud "Refresh" the name "from Google Drive") | BLOCKED: Drive is coming soon. A refresh says the file "was updated from Google Drive" or "is already up to date"; "Google Drive needs its connector." with "Set up connectors", and on a shared project "Google Drive files can’t be added to a shared project", show only then | 3 s |
| 2 | Look on a source for "Retry indexing", and on a shared project as a member who can only view | On this stack "Retry indexing" shows. BLOCKED for a member without a team: "Only the project owner can retry indexing." and "No sources have been added yet. You can view this project, but only its owner and people who can edit it can add sources." | 3 s |
| 3 | Look on the Health project for "Connect health records" | BLOCKED without the Health space; its line reads "Health stays out of your other chats, and only uses models that keep chats out of training." | 3 s |
| 4 | Look in "Project settings" after a skill, model or memory went away elsewhere | BLOCKED: "(no longer in your Skills)", "(not available on your plan)", or "The saved fact is no longer in the loaded list. Your unsaved edit is kept here." with "Discard edit" and the box "Unsaved project memory edit" | 3 s |
| 5 | Look for "Load more chats" on a large project and at the "Tasks" tab of a plan without tasks | A `free` account reads "Tasks are not on your plan" with "Upgrade". BLOCKED for the chats: more than 80 warn and load more ("Loading...") | 3 s |
| 6 | Look in an AGI Code notebook session at `http://localhost:3000/code` | BLOCKED without a cloud sandbox: "Notebook", "Add cell", "Add markdown", "Run all", "Upload file", "Refresh files", "Sandbox files", "No files yet.", "Download" with a file name | 3 s |
| 7 | Look on a notebook cell, filled and empty | BLOCKED for the same reason: "Cell type" ("code", "markdown"), "Cell language", "Run cell", "Delete cell", "Cell" or "notes", "Shift+Enter to run and add a cell, Cmd/Ctrl+Enter to run in place", "Markdown notes. This cell is never executed." | 3 s |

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

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the page.

### Reset

1. Nothing was made. Close the page you opened.
