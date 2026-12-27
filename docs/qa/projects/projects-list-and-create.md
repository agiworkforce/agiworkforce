# Projects list and new project

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The Projects page: make a project, find it, sort, star, edit, archive and delete it. What is inside one project is in `projects/project-page-and-sources.md`; sharing is in `projects/project-sharing.md`.

## Covers

- `web:/chat/projects`
- `dialog:web/create-project`
- `panel:web/project-gallery`
- `menu:web/project-card`
- `dialog:web/project-settings`

## Set up for this file

- **MAKE-PROJECT name.** Open `http://localhost:3000/chat/projects`, click "New project", type the name in "Project name" and click "Create project". The project page opens. Open `http://localhost:3000/chat/projects` again.
- There are two ways to make a project. "New project" beside the search box opens a small form in the page. The address `?new=1`, "New project" in the sidebar, also on this page, and "New project" in the header while another sort or the archive is shown, open a window.

## Flow PROJECTS-01: Make a project

Covers: `web:/chat/projects`, `dialog:web/create-project`, `panel:web/project-gallery`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/projects`, signed in as `free` (Set up SIGN-IN free), window 1280 by 800, gate on Normal.
- State: The account has no project, archived ones included (delete any left over). The Free plan allows 5 projects.
- Anchors: the heading "Projects"; the line "Keep related chats, files and instructions together."; the search box "Search projects"; the button "New project", right of it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "No projects yet", "A project keeps related chats, files and instructions together." and one button "New project" | 15 s |
| 2 | Click "New project" | A form under the search box: a square icon button, "Project name" with the cursor, a row of colour dots, "Quick start" with "Coding", "Writing", "Research", "Learning", then "Cancel" and a greyed "Create project" | 3 s |
| 3 | Click the square icon button left of the name box (read aloud "Choose project icon") | A row of pictures opens under the name box (read aloud "Project icon"); the colour dots ("Project colour") stay | 3 s |
| 4 | Press Escape | The pictures close and the form stays | 3 s |
| 5 | Click "Research" | The name box reads "Research", the icon button shows another picture and the green dot has a ring | 3 s |
| 6 | Click "Cancel" | The form closes; "No projects yet" still shows | 3 s |
| 7 | Click "New project" | The form is back with an empty name box and a greyed "Create project" | 3 s |
| 8 | Type `QA One` | "QA One" is in the box and "Create project" is no longer grey | 3 s |
| 9 | Click "Create project" | The project page of "QA One" opens | 15 s |
| 10 | Open `http://localhost:3000/chat/projects?new=1` | A window "Create project": "Project name" with the cursor, "Description" with grey "What are you trying to achieve?", "Start from", and a greyed "Create project" | 10 s |
| 11 | Look at "Start from" | "Blank" (marked), "Research", "Writing", "Engineering", "Meeting notes", under them "Start with nothing pre-filled.", then "Keep chats, files and custom instructions in one place." | 3 s |
| 12 | Click "Research" | The name box reads "Research", the line reads "Gather sources and build up findings on a topic." and the empty description shows grey "Ongoing research with sources and notes." | 3 s |
| 13 | Click "Blank" | The name box is empty again and "Create project" is greyed | 3 s |
| 14 | Click the box "Project name" | The cursor is in it | 2 s |
| 15 | Type `QA Two` | "QA Two" is in the box and "Create project" is no longer grey | 3 s |
| 16 | Click the box "Description" | The cursor is in it | 2 s |
| 17 | Type `shared notes` | The words are in the box | 3 s |
| 18 | Click "Create project" | The fields and the button grey out, with no ring, then the project page of "QA Two" opens | 15 s |
| 19 | Open `http://localhost:3000/chat/projects` | Cards "QA Two" then "QA One"; "QA Two" has the line "shared notes"; the button right of the title reads "Sort: Updated (newest)" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Reload | "Loading projects…" and then the two cards; "No projects yet" never shows | 40 s |
| 22 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Rapid-click "New project" | The form is open (each press opens or closes it, and five leave it open) | 5 s |
| 24 | Repeated press | Type `QA Rapid` | The words are in the box | 3 s |
| 25 | Repeated press | Rapid-click "Create project" | The button greys at the first press and the project page of "QA Rapid" opens | 15 s |
| 26 | Repeated press | Open `http://localhost:3000/chat/projects` | Exactly one card "QA Rapid" | 15 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 28 | Session ends while idle | Wait 90 s | The sign-in page still stands | 95 s |
| 29 | Session ends while idle | Look | No "New project" button and no card of the account | 5 s |
| 30 | Session ends while idle | Look | No form and no project name of the account | 3 s |
| 31 | Session ends while idle | Open `http://localhost:3000/chat/projects` | "Your session expired." with "Sign in again", or the sign-in page; never the projects list | 20 s |
| 32 | Session ends while idle | Reload | Still "Your session expired." or the sign-in page | 30 s |
| 33 | Session ends while idle | Set up SIGN-IN free | You are signed in | 30 s |
| 34 | Session ends while idle | Open `http://localhost:3000/chat/projects` | Three cards and no "QA Idle" | 15 s |
| 35 | Session ends mid-action | Click "New project" | The form is open | 3 s |
| 36 | Session ends mid-action | Type `QA Mid` | The words are in the box | 3 s |
| 37 | Session ends mid-action | Set up SESSION-END | The first tab has gone to the sign-in page | 30 s |
| 38 | Session ends mid-action | Set up SIGN-IN free | You are signed in | 30 s |
| 39 | Session ends mid-action | Open `http://localhost:3000/chat/projects` | No "QA Mid" card and no open form: the typed words are not kept | 15 s |
| 40 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 41 | Error | Reload | "Something went wrong on our side. Try again shortly." with "Retry"; never "No projects yet" | 20 s |
| 42 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Error | Click "Retry" | The three cards | 20 s |
| 44 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 45 | Error | Click "New project" | The form is open | 3 s |
| 46 | Error | Type `QA Off` | The words are in the box | 3 s |
| 47 | Error | Click "Create project" | "Something went wrong on our side. Try again shortly." under the form; "QA Off" stays in the box | 15 s |
| 48 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 49 | Offline | Click "Create project" | "You appear to be offline. Check your connection." under the form; the name stays | 15 s |
| 50 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 51 | Offline | Click "Create project" | The project page of "QA Off" opens | 20 s |
| 52 | Input limits | Open `http://localhost:3000/chat/projects` | Four cards | 15 s |
| 53 | Input limits | Click "New project" | The form is open with "Create project" greyed | 3 s |
| 54 | Input limits | Type one space | "Create project" stays greyed | 3 s |
| 55 | Input limits | Press Return | Nothing happens; still four cards | 3 s |
| 56 | Input limits | Clear the box "Project name" | The field is empty | 3 s |
| 57 | Input limits | Run `printf '%0200dZZ' 0 \| pbcopy` | Terminal is ready for the next command | 5 s |
| 58 | Input limits | Click the box "Project name" | The cursor is in it | 2 s |
| 59 | Input limits | Press Command V | Only zeros: the box stopped at 200 characters and neither "Z" is in it | 3 s |
| 60 | Input limits | Open `http://localhost:3000/chat/projects?new=1` | The window "Create project" with an empty name box | 10 s |
| 61 | Input limits | Click the box "Project name" | The cursor is in it | 2 s |
| 62 | Input limits | Press Command V | Only zeros again: this box stops at 200 characters too | 3 s |
| 63 | Input limits | Clear the box "Project name" | The field is empty | 3 s |
| 64 | Input limits | Type `QA <b>😀 سلام` | The words are in the box as typed | 5 s |
| 65 | Input limits | Press Return | The project page opens and its name reads exactly as typed, nothing bold | 15 s |
| 66 | Input limits | Open `http://localhost:3000/chat/projects` | Five cards | 15 s |
| 67 | Input limits | Click "New project" | The form is open | 3 s |
| 68 | Input limits | Type `QA Six` | The words are in the box | 3 s |
| 69 | Input limits | Click "Create project" | "Your Free plan includes 5 project folders. Upgrade your plan to add more, or delete an existing folder to make room." under the form | 20 s |
| 70 | Empty | Click the box "Search projects" | The cursor is in it | 2 s |
| 71 | Empty | Type `nothing here` | "No projects match "nothing here"" with "Try another name or description, or clear the search." and "Clear search" (an account with more projects than one page reads "No match in the projects loaded so far" until all are loaded) | 3 s |
| 72 | Refresh | Reload | The five cards; the search box is empty, the form is closed and its words are gone | 20 s |
| 73 | Refresh | Open `http://localhost:3000/chat/projects?new=1` | The window "Create project" | 10 s |
| 74 | Refresh | Reload | The window opens again, because the address still ends in "?new=1" | 20 s |

### Pass

Each press made one project or nothing, the plan limit of 5 was said in words, and the list never claimed to be empty while loading or failing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the number of projects and the words shown.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete every "QA" project from its three dots.

## Flow PROJECTS-02: Find, sort, star, archive and delete

Covers: `web:/chat/projects`, `panel:web/project-gallery`, `menu:web/project-card`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/projects`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: The account has no project but these two, made in this order: Set up MAKE-PROJECT `QA Alpha`, then MAKE-PROJECT `QA Beta`. So "QA Beta" is first.
- Anchors: the two cards, each with a star, three dots, "No chats yet" and "Updated"; the search box "Search projects"; the button "Sort: Updated (newest)".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Search projects" | The cursor is in the box | 3 s |
| 2 | Type `Alpha` | Only "QA Alpha" | 3 s |
| 3 | Clear the box | Both cards | 3 s |
| 4 | Type `zzz` | "No projects match "zzz"" with "Try another name or description, or clear the search." and "Clear search" | 3 s |
| 5 | Click "Clear search" | Both cards and the cursor in the empty box | 3 s |
| 6 | Click the star on "QA Alpha" (read aloud "Star project") | The star fills and "QA Alpha" moves before "QA Beta", although the sort says "Updated (newest)" | 5 s |
| 7 | Click the star on "QA Alpha" again (now "Unstar project") | The star is empty and "QA Beta" is first again | 5 s |
| 8 | Click "Sort: Updated (newest)" | A list "Updated (newest)" (ticked), "Created (newest)", "Name (A-Z)", "Starred first" | 3 s |
| 9 | Choose "Name (A-Z)" | The button reads "Sort: Name (A-Z)", "QA Alpha" is first, the search box is gone and "New project" stands in the header | 5 s |
| 10 | Click "New project" | The window "Create project", not the small form | 5 s |
| 11 | Press Escape | The window closes | 3 s |
| 12 | Click "Sort: Name (A-Z)" | The list of four sorts with "Name (A-Z)" ticked | 3 s |
| 13 | Choose "Updated (newest)" | The search box is back and "QA Beta" is first | 5 s |
| 14 | Click the three dots on "QA Beta" (read aloud "Project options") | A list "Share", "Edit details", "Archive", "Delete", all four in sight without scrolling | 3 s |
| 15 | Press Escape | The list closes | 3 s |
| 16 | Click the card "QA Beta" (read aloud "Open project QA Beta") | The project page opens | 10 s |
| 17 | Go back | Both cards | 10 s |
| 18 | Click the three dots on "QA Beta" | The list with "Archive" | 3 s |
| 19 | Click "Archive" | The card leaves, "QA Beta" leaves "Projects" in the sidebar too, and a button "Archived (1)" appears in the header | 10 s |
| 20 | Click "Archived (1)" | Only "QA Beta"; the button reads "Active projects" | 5 s |
| 21 | Click the three dots on "QA Beta" | The list has "Unarchive" in place of "Archive" | 3 s |
| 22 | Click "Unarchive" | "No archived projects."; the button "Active projects" is still there | 10 s |
| 23 | Click "Active projects" | Both cards, "QA Beta" first, because it changed last; no "Archived" button | 5 s |
| 24 | Click the three dots on "QA Alpha" | The list with "Delete" | 3 s |
| 25 | Click "Delete" | A dialog "Delete "QA Alpha"?" with "Its instructions and files are deleted, and anyone it is shared with loses access. Its chats move to “All Chats”. This cannot be undone.", "Cancel" and "Delete" | 3 s |
| 26 | Click "Cancel" | The dialog closes and the card stays | 3 s |
| 27 | Click the three dots on "QA Alpha" | The list with "Delete" | 3 s |
| 28 | Click "Delete" | The dialog "Delete "QA Alpha"?" | 3 s |
| 29 | Click "Delete" | The dialog and the card go at once; no notice | 5 s |
| 30 | Scroll to the bottom of the page | No "Show more" and no "Loading projects": the page asks for 50 projects at a time | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 32 | Loading | Reload | "Loading projects…" and then the card "QA Beta" | 40 s |
| 33 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 34 | Repeated press | Rapid-click the star on "QA Beta" | The star ends filled (five presses) | 10 s |
| 35 | Repeated press | Reload | The star is still filled; if it is empty, write that | 20 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 37 | Session ends while idle | Wait 90 s | The sign-in page still stands | 95 s |
| 38 | Session ends while idle | Look | No card and no star of the account | 5 s |
| 39 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 40 | Session ends while idle | Open `http://localhost:3000/chat/projects` | "QA Beta" with the star filled, as before | 15 s |
| 41 | Session ends mid-action | Click the three dots on "QA Beta" | The list with "Delete" | 3 s |
| 42 | Session ends mid-action | Click "Delete" | The dialog "Delete "QA Beta"?" | 3 s |
| 43 | Session ends mid-action | Set up SESSION-END | The first tab has gone to the sign-in page | 30 s |
| 44 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 45 | Session ends mid-action | Open `http://localhost:3000/chat/projects` | "QA Beta" is there | 15 s |
| 46 | Input limits | Click "Search projects" | The cursor is in the box | 3 s |
| 47 | Input limits | Type one space | "QA Beta" still shows: spaces alone search nothing | 3 s |
| 48 | Input limits | Type `<b>😀 سلام` | "No projects match "<b>😀 سلام"" with the signs shown as typed | 5 s |
| 49 | Input limits | Clear the box | "QA Beta" | 3 s |
| 50 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 51 | Error | Click the three dots on "QA Beta" | The list with "Delete" | 3 s |
| 52 | Error | Click "Delete" | The dialog "Delete "QA Beta"?" | 3 s |
| 53 | Error | Click "Delete" | The card goes, comes back, and a notice says "Something went wrong on our side. Try again shortly." | 15 s |
| 54 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 55 | Offline | Click the star on "QA Beta" | The star empties, fills again, and a notice says "You appear to be offline. Check your connection." | 15 s |
| 56 | Offline | Click the three dots on "QA Beta" | The list with "Delete" | 3 s |
| 57 | Offline | Click "Delete" | The dialog "Delete "QA Beta"?" | 3 s |
| 58 | Offline | Click "Delete" | The card goes, comes back, and the notice "You appear to be offline. Check your connection." | 15 s |
| 59 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 60 | Empty | Click the three dots on "QA Beta" | The list with "Archive" | 3 s |
| 61 | Empty | Click "Archive" | "No projects yet" with "A project keeps related chats, files and instructions together." and "Archived (1)" in the header; "QA Beta" is not in the sidebar | 10 s |
| 62 | Refresh | Reload | Still "No projects yet" and "Archived (1)", and no "QA Beta" in the sidebar | 20 s |
| 63 | Refresh | Click "Archived (1)" | "QA Beta" with its star filled | 5 s |

### Pass

Search, sort, star, archive and delete each did what "See" says, delete always asked first, and a change that could not be saved went back with a notice.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the card order.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete "QA Beta" from "Archived" and every other "QA" project.

## Flow PROJECTS-03: Edit a project's details, copy, export and delete it

Covers: `dialog:web/project-settings`, `menu:web/project-card`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/projects`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Set up MAKE-PROJECT `QA Edit`. No other project name starts with "QA Edit".
- Anchors: the card "QA Edit"; its three dots. In the window "Project settings" the four footer buttons "Delete project", "Duplicate", "Export", "Save".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the three dots on "QA Edit" | The list with "Edit details", in sight without scrolling | 3 s |
| 2 | Click "Edit details" | A window "Project settings": "Project name" reads "QA Edit", "Description" shows grey "What is this project for?" and "0 / 2,000", "Instructions" shows "0 / 10,000" | 5 s |
| 3 | Scroll down inside the window | "Default model", "New chats start with" ("Run code", "Research", "Skill"), "Personalization", "Memory", each with its boxes, then "Files" | 5 s |
| 4 | Scroll up inside the window | "Project name" again | 5 s |
| 5 | Click the box "Project name" | The cursor is in it | 2 s |
| 6 | Press Command Right Arrow | The cursor is after "QA Edit" | 2 s |
| 7 | Type ` renamed` | The box reads "QA Edit renamed" | 3 s |
| 8 | Click the box "Description" | The cursor is in it | 2 s |
| 9 | Type `short` | The count reads "5 / 2,000" | 3 s |
| 10 | Click the box "Instructions" | The cursor is in it | 2 s |
| 11 | Type `Reply in English.` | The count reads "17 / 10,000" | 3 s |
| 12 | Click "Save" | The window closes, a notice says "Project updated", and the card reads "QA Edit renamed" with "short" and "Updated just now" | 15 s |
| 13 | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 14 | Click "Edit details" | The window with the new name, description and instructions | 5 s |
| 15 | Click the box beside "Use your profile and instructions for AGI" | The box empties and the line under it reads "Chats here follow only this project’s instructions." | 3 s |
| 16 | Click the box beside "Use your response style" | It empties: "Replies here ignore your saved style, length and language settings." | 3 s |
| 17 | Click the box beside "Use memories from outside this project" | It empties: "Chats here use only this project’s memories." | 3 s |
| 18 | Click "Save" | The window closes and the notice "Project updated" | 15 s |
| 19 | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 20 | Click "Edit details" | The three boxes are still empty | 5 s |
| 21 | Click "Export" | A file "qa-edit-renamed-export.json" lands in Downloads and the window stays | 20 s |
| 22 | Click "Duplicate" | The button reads "Duplicating…", then the notice "Project duplicated."; the window stays with all it held | 30 s |
| 23 | Click the x at the top right of the window | The window closes; the list has "QA Edit renamed" and "QA Edit renamed (copy)" | 10 s |
| 24 | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 25 | Click "Edit details" | The window "Project settings" | 5 s |
| 26 | Click the box "Project name" | The cursor is in it | 2 s |
| 27 | Type `x` | The name gains an "x" | 3 s |
| 28 | Click the x at the top right of the window | A dialog "Discard unsaved changes?" with "Your changes to this project have not been saved. If you leave now, they will be lost.", "Keep editing" and "Discard" | 3 s |
| 29 | Click "Keep editing" | The window stays with the "x" in the name | 3 s |
| 30 | Press Escape | The same dialog "Discard unsaved changes?" | 3 s |
| 31 | Click "Discard" | Both close; the card name has no "x" | 3 s |
| 32 | Click the three dots on "QA Edit renamed (copy)" | The list with "Edit details" | 3 s |
| 33 | Click "Edit details" | The window of the copy | 5 s |
| 34 | Look at the bottom left of the window | "Delete project"; "Delete Health" shows there only in the settings of the Health project | 3 s |
| 35 | Click "Delete project" | A dialog "Delete project?" saying "QA Edit renamed (copy)" its knowledge files and its memories will be permanently deleted, including the uploaded file contents, that its chats will move to "All Chats" and that this can't be undone | 3 s |
| 36 | Click "Delete" | A notice "Project deleted", the window closes and the copy is gone | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 37 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 38 | Loading | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 5 s |
| 39 | Loading | Click "Edit details" | The window opens with the name and description already filled | 5 s |
| 40 | Loading | Click the box "Description" | The cursor is in it | 2 s |
| 41 | Loading | Type `x` | The description gains an "x" | 3 s |
| 42 | Loading | Click "Save" | The fields and "Save" grey out while it waits, then "Project updated" and the window closes | 30 s |
| 43 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 44 | Repeated press | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 45 | Repeated press | Click "Edit details" | The window "Project settings" | 5 s |
| 46 | Repeated press | Rapid-click "Duplicate" | "Duplicating…" greys the button; one new copy; write it if a second comes | 30 s |
| 47 | Repeated press | Rapid-click "Save" | One "Project updated" notice and the window closes | 15 s |
| 48 | Session ends while idle | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 5 s |
| 49 | Session ends while idle | Click "Edit details" | The window "Project settings" | 5 s |
| 50 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself; the window "Project settings" is gone with it | 75 s |
| 51 | Session ends while idle | Wait 90 s | The sign-in page still stands | 95 s |
| 52 | Session ends while idle | Look | No "Save" button and no project of the account | 5 s |
| 53 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 54 | Session ends mid-action | Open `http://localhost:3000/chat/projects` | The cards "QA Edit renamed" and its copy | 15 s |
| 55 | Session ends mid-action | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 56 | Session ends mid-action | Click "Edit details" | The window "Project settings" | 5 s |
| 57 | Session ends mid-action | Click the box "Project name" | The cursor is in it | 2 s |
| 58 | Session ends mid-action | Type `zz` | The name gains "zz" | 3 s |
| 59 | Session ends mid-action | Set up SESSION-END | The first tab has gone to the sign-in page, with no question from the browser | 30 s |
| 60 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 61 | Session ends mid-action | Open `http://localhost:3000/chat/projects` | The card name has no "zz" | 15 s |
| 62 | Input limits | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 63 | Input limits | Click "Edit details" | The window "Project settings" | 5 s |
| 64 | Input limits | Clear the box "Project name" | The box is empty and "Save" is greyed | 3 s |
| 65 | Input limits | Press Return | A notice "Project name is required" | 3 s |
| 66 | Input limits | Run `printf '%0200dZZ' 0 \| pbcopy` | Terminal is ready for the next command | 5 s |
| 67 | Input limits | Click the box "Project name" | The cursor is in it | 2 s |
| 68 | Input limits | Press Command V | Only zeros: the box stopped at 200 characters | 3 s |
| 69 | Input limits | Run `printf '%010001d' 0 \| pbcopy` | Terminal is ready for the next command | 5 s |
| 70 | Input limits | Clear the box "Instructions" | The field is empty | 3 s |
| 71 | Input limits | Press Command V | The count reads "10,000 / 10,000" | 5 s |
| 72 | Input limits | Clear the box "Description" | The field is empty | 3 s |
| 73 | Input limits | Press Command V | The count reads "2,000 / 2,000" | 5 s |
| 74 | Input limits | Click the x at the top right of the window | "Discard unsaved changes?" | 3 s |
| 75 | Input limits | Click "Discard" | The window closes; the card is unchanged | 3 s |
| 76 | Error | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 77 | Error | Click "Edit details" | The window "Project settings" | 5 s |
| 78 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 79 | Error | Click "Duplicate" | The notice "Something went wrong on our side. Try again shortly." and no copy | 20 s |
| 80 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 81 | Error | Click "Save" | The notice "Something went wrong on our side. Try again shortly." and the window stays | 20 s |
| 82 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 83 | Offline | Click "Save" | The notice "You appear to be offline. Check your connection." and the window stays | 15 s |
| 84 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 85 | Offline | Click "Save" | "Project updated" and the window closes. Under "Sort: Updated (newest)" its card is the first | 20 s |
| 86 | Empty | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 87 | Empty | Click "Edit details" | The window "Project settings" | 5 s |
| 88 | Empty | Clear the box "Description" | The count reads "0 / 2,000" | 3 s |
| 89 | Empty | Click "Save" | "Project updated" and the card has no description line | 15 s |
| 90 | Refresh | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 91 | Refresh | Click "Edit details" | The window "Project settings" | 5 s |
| 92 | Refresh | Click the box "Project name" | The cursor is in it | 2 s |
| 93 | Refresh | Type `q` | The name gains a "q" | 3 s |
| 94 | Refresh | Reload | The browser asks whether to reload and lose the changes | 5 s |
| 95 | Refresh | Press Escape | The question closes and the window still holds the "q" | 3 s |
| 96 | Refresh | Click the x at the top right of the window | "Discard unsaved changes?" | 3 s |
| 97 | Refresh | Click "Discard" | The window closes | 3 s |
| 98 | Refresh | Reload | The saved name, the empty description and no "q" | 20 s |
| 99 | Input limits | Click the three dots on "QA Edit renamed" | The list with "Edit details" | 3 s |
| 100 | Input limits | Click "Edit details" | The window "Project settings" | 5 s |
| 101 | Input limits | Clear the box "Project name" | The box is empty | 3 s |
| 102 | Input limits | Run `printf 'QA%0198d' 0 \| pbcopy` | Terminal is ready for the next command | 5 s |
| 103 | Input limits | Click the box "Project name" | The cursor is in it | 2 s |
| 104 | Input limits | Press Command V | "QA" and 198 zeros | 3 s |
| 105 | Input limits | Click "Save" | "Project updated" and the window closes | 15 s |
| 106 | Input limits | Click the card with the zeros | The page of the project. The name breaks into lines inside the page, from "QA" to the last zero, and so does "Chats in ... will live here." | 15 s |
| 107 | Input limits | Set up PHONE-WIDTH | The same: every line of the name and of the sentence is in view, and the page does not move sideways | 5 s |

### Pass

Each change was saved once or refused with words, limits held, unsaved changes were asked about, and delete asked first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the field and its count.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete every "QA" project and the downloaded export.
