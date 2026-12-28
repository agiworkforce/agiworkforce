# Phone: projects, sources, instructions, notebook and sharing

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Projects on AGI Mobile: create, find, edit and delete them, give them sources, instructions and memory, run a notebook and share them with a workspace. A project is saved on the phone first and sent to the server afterwards.

## Covers

- `mobile:/projects`
- `panel:mobile/project-card`
- `dialog:mobile/project-editor`
- `sheet:mobile/new-project-settings`
- `panel:mobile/project-chat-back-button`
- `mobile:/projects/[id]`
- `dialog:mobile/project-sources-button`
- `dialog:mobile/project-sources-tab`
- `panel:mobile/project-chats-tab`
- `panel:mobile/project-work-tab`
- `panel:mobile/project-artifacts-tab`
- `panel:mobile/project-routines-tab`
- `sheet:mobile/project-instructions`
- `sheet:mobile/project-memory`
- `dialog:mobile/cloud-project-overview`
- `mobile:/projects/notebook/[id]`
- `panel:mobile/project-notebook-screen`
- `panel:mobile/project-memory-edit-composer`
- `mobile:/projects/settings/[id]`
- `panel:mobile/project-settings-screen`
- `panel:mobile/project-members-section`
- `mobile:/projects/shared/[id]`
- `panel:mobile/shared-project-screen`
- `panel:mobile/shared-with-you-section`
- `panel:mobile/shared-with-you-screen`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Open AGI Mobile. When a chat shows, tap the menu button at the top left, then "Settings", and use the row that signs in to AGI Cloud. On the screen "Log in or sign up", tap "Email address", type the account's address and tap "Continue". If "Enter your password" shows, tap "Use an email code instead". Type `424242`. If asked, finish "Your age" with `30` and agree to the Terms.
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- **PHONE-FILES.** Put `notes.txt` and `too-large.txt` in the phone's files: drag each onto the simulator or emulator window.
- **PHONE-PROJECTS.** Tap the menu button at the top left, then "Projects".
- If "Share with AI providers?" shows after a first send, tap "Allow".
- GATE steps cut only the traffic to the test server. They work for the phone too, after `adb reverse` on Android.
- When a session is ended from outside, AGI Mobile moves to "Log in or sign up" by itself. After you sign in again it shows the start chat, not the screen you were on.

## Flow MOBILE-PROJECTS-01: Create, find, pin, archive and delete a project

Covers: `mobile:/projects`, `panel:mobile/project-card`, `dialog:mobile/project-editor`, `sheet:mobile/new-project-settings`, `panel:mobile/project-chat-back-button`

First run: to confirm

### Preconditions and visual anchors

- Start: The "Projects" screen as `lane-mobile` in Cloud mode (Set up PHONE-PROJECTS).
- State: No project named `QA phone project`.
- Anchors: the title "Projects"; a sort button, a filter button, the search "Search projects"; the button "New project" ("Create new project"); the filter is read "Filter projects." and the choice.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "New project" | A form "New Project" with "Close project editor" (x), "Name", "Description", "Custom Instructions", "Start from" chips and "Create project" greyed out | 5 s |
| 2 | Type `QA phone project` in "Project name" (grey words "e.g. Mobile App, API Docs...") | The words are in the field and "Create project" is no longer greyed out | 5 s |
| 3 | Type `made by a test` in "Project description" (grey words "Brief description of this project...") | The words are in the field | 3 s |
| 4 | Type `Answer in one sentence.` in "Project instructions" (grey words "e.g. Always use TypeScript. Follow the project's coding conventions...") | The words, with "These instructions will be included as system context when this project is active." | 3 s |
| 5 | Tap the chip "Writing" | The chip is marked; the name, the description and the instructions you typed all stay; a chip fills only fields that are empty or still hold another chip’s words | 3 s |
| 6 | Tap the settings mark at the top ("Project settings") | A sheet "Project settings" with "Default memory" ("This project can use memories from your other chats.") and "Project-only memory" ("This project uses only its own memories."), "Cancel" and "Done" | 3 s |
| 7 | Tap "Project-only memory" | It is marked | 3 s |
| 8 | Tap "Done" | The form, with your words kept | 3 s |
| 9 | Tap "Create project" | The form closes and the list shows a card "QA phone project" with "Updated" and a date; an account with no project sees "No projects yet." and "Create Project" instead | 10 s |
| 10 | Tap the card | The project's page with the name at the top | 8 s |
| 11 | Tap "New chat" | An empty chat of the project with a back arrow ("Back to QA phone project") | 8 s |
| 12 | Tap the back arrow | The project's page | 5 s |
| 13 | Tap "Go back" | The "Projects" screen | 5 s |
| 14 | Tap the sort button | "Sort projects" with "Choose the order projects appear in this list.", "✓ Recently updated", "Name" and "Cancel" | 3 s |
| 15 | Tap "Name" | The cards stand in name order | 3 s |
| 16 | Tap the filter button | "Show projects" with "All", "Created by you", "Shared with you" and "Archived" | 3 s |
| 17 | Tap "Archived" | "No archived projects" with "Projects you archive are kept here until you restore them." | 5 s |
| 18 | Tap the filter button | "Show projects" | 3 s |
| 19 | Tap "All" | The cards are back | 5 s |
| 20 | Tap "Search projects" | The keyboard opens in the field | 3 s |
| 21 | Type `QA phone` | Only projects with those words | 5 s |
| 22 | Tap the x in the search field ("Clear project search") | All cards | 3 s |
| 23 | Long-press the card "QA phone project" | A menu with "Open", "New chat in project", "Pin", "Edit project", "Archive" and "Delete" | 3 s |
| 24 | Tap "Pin" | A short message "Project pinned" and the card moves to the top | 5 s |
| 25 | Long-press the card | The menu shows "Unpin" | 3 s |
| 26 | Tap "Unpin" | "Project unpinned" | 5 s |
| 27 | Long-press the card | The menu | 3 s |
| 28 | Tap "Archive" | "Project archived" with "Undo", and the card leaves the list | 8 s |
| 29 | Tap "Undo" | The card is back | 8 s |
| 30 | Long-press the card | The menu | 3 s |
| 31 | Tap "Edit project" | The form "Edit Project" with "Save project" | 5 s |
| 32 | Tap the x ("Close project editor") | The list, nothing changed | 3 s |
| 33 | Long-press the card | The menu | 3 s |
| 34 | Tap "Delete" | "Delete project?" with "“QA phone project” and its sources and memories are deleted from all your devices. Its chats move out of the project and stay in your chat list, and its scheduled tasks are paused. It cannot be restored from the app.", "Cancel" and "Delete" | 3 s |
| 35 | Tap "Cancel" | The card is still there | 3 s |
| 36 | Long-press the card | The menu | 3 s |
| 37 | Tap "Delete" | "Delete project?" | 3 s |
| 38 | Tap "Delete" in the question | The card is gone | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 39 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 40 | Loading | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 41 | Loading | Tap the AGI icon | The app opens | 30 s |
| 42 | Loading | Set up PHONE-PROJECTS | "Projects" with the cards kept on the phone, or "Loading projects" with a ring until the first list arrives | 30 s |
| 43 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 44 | Repeated press | Tap "New project" | The form | 5 s |
| 45 | Repeated press | Type `QA double` in the name field | The words are in the field | 5 s |
| 46 | Repeated press | Rapid-tap "Create project" | One card "QA double" | 10 s |
| 47 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 48 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown; no project is on screen | 90 s |
| 49 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 50 | Session ends mid-action | Set up PHONE-PROJECTS | "Projects" | 10 s |
| 51 | Session ends mid-action | Tap "New project" | The form | 5 s |
| 52 | Session ends mid-action | Type `QA lost` in the name field | The words are in the field | 5 s |
| 53 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 54 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the form is gone | 90 s |
| 55 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 56 | Session ends mid-action | Set up PHONE-PROJECTS | "Projects" with no card "QA lost" | 30 s |
| 57 | Input limits | Tap "New project" | The form with "Create project" greyed out | 5 s |
| 58 | Input limits | Type three spaces in the name field | "Create project" stays greyed out | 3 s |
| 59 | Input limits | Paste 210 characters into the name field | The field holds 200 | 5 s |
| 60 | Input limits | Paste 2010 characters into the description field | The field holds 2000 | 8 s |
| 61 | Input limits | Paste 10010 characters into the instructions field | The field holds 10000 | 8 s |
| 62 | Input limits | Clear the name field | "Create project" is greyed out | 5 s |
| 63 | Input limits | Type `مرحبا 😀 <b>x</b>` in the name field | The text is shown as typed | 5 s |
| 64 | Input limits | Tap "Create project" | A card that shows the tags as text | 8 s |
| 65 | Empty | Type `zzzzqa` in "Search projects" | "No matches" with "No project matches “zzzzqa”." | 5 s |
| 66 | Empty | Tap "Clear project search" | The cards | 3 s |
| 67 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 68 | Error | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 69 | Error | Tap the AGI icon | The app opens | 30 s |
| 70 | Error | Set up PHONE-PROJECTS | The saved cards under "Showing saved projects. The latest changes could not be refreshed." with "Try again" ("Retry loading projects") | 30 s |
| 71 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 72 | Error | Tap "Try again" | The notice is gone | 15 s |
| 73 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 74 | Offline | Tap "New project" | The form | 5 s |
| 75 | Offline | Type `QA offline` in the name field | The words are in the field | 5 s |
| 76 | Offline | Tap "Create project" | The form closes and the card "QA offline" is listed, with no error | 8 s |
| 77 | Offline | Tap the card "QA offline" | The page, with a line under the name that ends "Not synced yet." or "Could not sync. Changes made on your other devices may be missing." | 20 s |
| 78 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 79 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 80 | Refresh | Tap the AGI icon | The app opens | 30 s |
| 81 | Refresh | Set up PHONE-PROJECTS | The same cards, "QA offline" among them | 15 s |

### Pass

One project per press, every change stays, and deleting asks first and keeps the chats.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the card label.

### Reset

1. Delete the test projects and their chats.

## Flow MOBILE-PROJECTS-02: Work inside a project with sources, instructions, memory and a notebook

Covers: `mobile:/projects/[id]`, `dialog:mobile/project-sources-button`, `dialog:mobile/project-sources-tab`, `panel:mobile/project-chats-tab`, `panel:mobile/project-work-tab`, `panel:mobile/project-artifacts-tab`, `panel:mobile/project-routines-tab`, `sheet:mobile/project-instructions`, `sheet:mobile/project-memory`, `dialog:mobile/cloud-project-overview`, `mobile:/projects/notebook/[id]`, `panel:mobile/project-notebook-screen`, `panel:mobile/project-memory-edit-composer`

First run: to confirm

### Preconditions and visual anchors

- Start: The page of a new project `QA phone project` with no instructions, as `lane-mobile`. Set up PHONE-FILES.
- State: Gate on Normal.
- Anchors: the name at the top with a back arrow and three dots ("More project actions"); "Add instructions" and "View memory"; tabs "Chats", "Tasks" (on a plan with tasks), "Sources", "Artifacts" and "Routines".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the icon by the project name ("Change project icon and colour") | "Project appearance" with "Colour" and icons | 8 s |
| 2 | Tap a colour | The icon takes that colour | 3 s |
| 3 | Tap "Close" | The project page | 3 s |
| 4 | Tap the three dots | A menu with "Notebook", "Project settings", "Pin", "Edit project", "Archive" and "Delete" | 3 s |
| 5 | Tap outside the menu | The project page | 3 s |
| 6 | Look at the "Chats" tab | "No chats yet", "Start a conversation in this project." and "New chat"; with chats the button is "New chat in this project" and each row "Open chat:" and its title | 3 s |
| 7 | Tap "New chat" | An empty chat of the project, with "Back to project" or the name on its back arrow | 8 s |
| 8 | Type `QA html` in the message box | The words are in the box | 5 s |
| 9 | Tap the arrow ("Send message") | An answer with a card "Test page" | 30 s |
| 10 | Tap the files mark at the top ("Open project sources") | A sheet "Sources" with "The files this project’s chats can read." and "No sources added yet" | 8 s |
| 11 | Tap the x ("Close project sources") | The chat | 3 s |
| 12 | Tap the back arrow ("Back to QA phone project") | The project page with the chat listed under "Chats" | 8 s |
| 13 | Tap the "Artifacts" tab | A row "Test page", read "Open Test page in its chat" ("Untitled artifact" stands for a missing title) | 10 s |
| 14 | Tap the "Sources" tab | "Add sources", "Add text", "No sources added yet" and "Add files or text to give the project more context." | 8 s |
| 15 | Tap "Add sources" | The phone's file picker | 5 s |
| 16 | Choose `notes.txt` | "Adding notes.txt" or "Uploading notes.txt," with a percent and "Cancel adding sources", then the row "notes.txt", which can read "Indexing" for a while | 60 s |
| 17 | Tap "notes.txt" | A viewer with "The code word is VELA-74." | 10 s |
| 18 | Tap the x ("Close file") | The "Sources" tab | 3 s |
| 19 | Tap "Add text" | A form with "Title" ("Text source title"), "Paste or type the text this project should use" ("Text source content"), "Cancel" and "Add" greyed out | 3 s |
| 20 | Type `qa text` in "Title" | The words are in the field | 3 s |
| 21 | Type `The code word is VELA-74.` in the large field | "Add" is no longer greyed out | 5 s |
| 22 | Tap "Add" | The row "qa text.txt" is listed | 30 s |
| 23 | Tap the bin on that row ("Remove qa text.txt") | "Remove source" with "Remove \"qa text.txt\" from this project?", "Cancel" and "Remove" | 3 s |
| 24 | Tap "Remove" | The row is gone | 10 s |
| 25 | Tap "Add instructions" | A sheet "Instructions" with "Tell AGI how to behave and respond within QA phone project.", the grey words "e.g. Use a professional tone. Keep answers short.", and "Save instructions" greyed out | 5 s |
| 26 | Type `Be short.` in the field | "Save instructions" is no longer greyed out | 3 s |
| 27 | Tap "Close instructions" | "Discard changes to the instructions?" with "Your edits are lost.", "Keep editing" and "Discard" | 3 s |
| 28 | Tap "Keep editing" | The sheet with your words | 3 s |
| 29 | Tap "Save instructions" | The sheet closes and "Be short." shows on the project page | 8 s |
| 30 | Tap "View memory" | A sheet "Memory" with "No memory yet" and "Memory settings"; a field "Tell AGI what to change" is there when the server allows edits | 10 s |
| 31 | Tap the x ("Close memory") | The project page | 3 s |
| 32 | Tap the "Tasks" tab | "No tasks yet" with "Ask for a task in a chat in QA phone project and it will be listed here." | 10 s |
| 33 | Tap the "Routines" tab | "New routine" ("New routine in this project") and "Routines you create here run with this project’s instructions and files."; a made one is read "Open routine" and its name, with "Active" or "Paused" | 8 s |
| 34 | Tap the three dots | The menu | 3 s |
| 35 | Tap "Notebook" | "Create from your sources", "Each opens a new chat in this project, grounded in its sources.", "Sources" and "Search sources" | 10 s |
| 36 | Type `zzz` in "Search sources" | "No sources match “zzz”." | 3 s |
| 37 | Clear the field | "notes.txt" is listed | 3 s |
| 38 | Tap the first button under "Create from your sources" | "Starting…", then a new chat of the project | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 39 | Loading | Tap the back arrow | The project page | 8 s |
| 40 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 41 | Loading | Tap the "Sources" tab | A ring on "Add sources" until the list arrives | 30 s |
| 42 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 43 | Repeated press | Tap "Add text" | The form | 3 s |
| 44 | Repeated press | Type `once only` in the large field | "Add" can be tapped | 5 s |
| 45 | Repeated press | Rapid-tap "Add" | One new row "Text.txt" | 30 s |
| 46 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 47 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown; no project is on screen | 90 s |
| 48 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 49 | Session ends mid-action | Set up PHONE-PROJECTS | "Projects" | 15 s |
| 50 | Session ends mid-action | Tap the card "QA phone project" | The project page | 8 s |
| 51 | Session ends mid-action | Tap the "Sources" tab | The sources | 8 s |
| 52 | Session ends mid-action | Tap "Add text" | The form | 3 s |
| 53 | Session ends mid-action | Type `never sent` in the large field | The words are in the field | 5 s |
| 54 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 55 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the form is gone | 90 s |
| 56 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat; the project has no source with "never sent" | 90 s |
| 57 | Input limits | Set up PHONE-PROJECTS | "Projects" | 15 s |
| 58 | Input limits | Tap the card "QA phone project" | The project page | 8 s |
| 59 | Input limits | Tap the "Sources" tab | The sources | 8 s |
| 60 | Input limits | Tap "Add text" | The form with "Add" greyed out | 3 s |
| 61 | Input limits | Type three spaces in the large field | "Add" stays greyed out | 3 s |
| 62 | Input limits | Paste 130 characters into "Title" | The field holds 120 | 5 s |
| 63 | Input limits | Tap "Cancel" | The "Sources" tab; nothing was added | 3 s |
| 64 | Input limits | Tap "Add sources" | The file picker | 5 s |
| 65 | Input limits | Choose `too-large.txt` | "Some sources were not added" with words about that file | 60 s |
| 66 | Input limits | Tap "OK" | No row "too-large.txt" | 3 s |
| 67 | Empty | Tap the three dots | The menu | 3 s |
| 68 | Empty | Tap "Notebook" on a project with no sources | "Add a source to this project first." and the create buttons greyed out | 10 s |
| 69 | Empty | Tap the back arrow | The project page | 5 s |
| 70 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 71 | Error | Tap the "Sources" tab | "Could not load sources" with "Try Again" ("Retry loading project sources") | 20 s |
| 72 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 73 | Error | Tap "Try Again" | The sources | 15 s |
| 74 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 75 | Offline | Tap "Add instructions" or the shown instructions | The sheet "Instructions" | 3 s |
| 76 | Offline | Type ` Offline.` at the end | "Save instructions" can be tapped | 3 s |
| 77 | Offline | Tap "Save instructions" | The sheet closes, the new words show and the line under the name ends "Not synced yet." or "Could not sync. Changes made on your other devices may be missing." | 20 s |
| 78 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 79 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 80 | Refresh | Tap the AGI icon | The app opens | 30 s |
| 81 | Refresh | Set up PHONE-PROJECTS | "Projects" | 15 s |
| 82 | Refresh | Tap the card "QA phone project" | The instructions show with "Offline." and "notes.txt" is under "Sources" | 30 s |

### Pass

Sources are added, read and removed, instructions stay, and a failed source says so.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the source name and state.

### Reset

1. Delete the project and its chats.

## Flow MOBILE-PROJECTS-03: Set what a project may use and share it

Covers: `mobile:/projects/settings/[id]`, `panel:mobile/project-settings-screen`, `panel:mobile/project-members-section`, `mobile:/projects/shared/[id]`, `panel:mobile/shared-project-screen`, `panel:mobile/shared-with-you-section`, `panel:mobile/shared-with-you-screen`

First run: to confirm

### Preconditions and visual anchors

- Start: The page of a new project `QA phone project`, signed in as `team`, with a second account `team-member`.
- State: Project not shared. Nothing is shared with `free`.
- Anchors: the title "Project settings" with "Back"; "Sharing", "Personalization", "Memory", "Project memories".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the three dots | The project menu | 3 s |
| 2 | Tap "Project settings" | "Project settings" with "Sharing", "Use your profile and instructions", "Use your response style", "Use memories from outside" and "Project memories" | 10 s |
| 3 | Tap the switch "Use your profile and instructions" | It changes position | 8 s |
| 4 | Tap the switch "Use your response style" | It changes position | 8 s |
| 5 | Tap the switch "Use memories from outside" | It changes position | 8 s |
| 6 | Type `This project targets the EU market.` in "Add a memory only this project uses" (grey words "e.g. This project targets the EU market.") | The add button can be tapped | 5 s |
| 7 | Tap the add button ("Add project memory") | The sentence is listed and the field is empty | 15 s |
| 8 | Tap the bin beside it ("Delete project memory:" and the words) | "Delete this project memory?" with "Chats in this project stop using “This project targets the EU market.”. It cannot be restored and would have to be added again.", "Cancel" and "Delete memory" | 3 s |
| 9 | Tap "Delete memory" | "No memories that only this project uses yet." | 10 s |
| 10 | Look at "Sharing" | "Only you can open this. Sharing includes instructions and files, not chats.", "Share with the workspace" and "Share with people I choose" | 10 s |
| 11 | Tap "Share with the workspace" | "What members can see" appears and the people are listed with "Owner" and "Stop sharing" | 15 s |
| 12 | Tap a member's row, read as the name, the access and "Change access" | A menu titled with the name, "Choose what" the name "can do in QA phone project.", and access choices | 5 s |
| 13 | Tap a choice | The row shows that access | 10 s |
| 14 | Tap "Stop sharing" | "Stop sharing this project?" with "Workspace members can no longer open QA phone project, its instructions or its files. Their own chats in it stay with them. You can share it again later.", "Cancel" and "Stop sharing" | 3 s |
| 15 | Tap "Cancel" | Still shared | 3 s |
| 16 | Set up PHONE-SIGN-IN team-member | The start chat of that account | 90 s |
| 17 | Set up PHONE-PROJECTS | "Projects" with "Shared with you", the project read as its name, "shared by" the owner and the access, and "See everything shared with you" | 30 s |
| 18 | Tap the project under "Shared with you" | "Shared project" with the name, "Shared with you by" the owner and the access, "What is shared" and "Files" | 10 s |
| 19 | Tap "Back" | "Projects" | 5 s |
| 20 | Tap "See everything shared with you" | "Shared with you" with a "Projects" group | 8 s |
| 21 | Tap the three dots of the row ("Report or hide" and the name) | A question with the name, "Report", "Hide" with the owner's name, and "Cancel" | 5 s |
| 22 | Tap the "Hide" line | The row is gone and "Hidden people" lists the owner with "Unhide" | 10 s |
| 23 | Tap "Unhide" | The row is back | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up PHONE-SIGN-IN team | The start chat | 90 s |
| 25 | Loading | Set up PHONE-PROJECTS | "Projects" | 30 s |
| 26 | Loading | Tap the card "QA phone project" | The project page | 8 s |
| 27 | Loading | Tap the three dots | The menu | 3 s |
| 28 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 29 | Loading | Tap "Project settings" | A ring ("Loading who can access this project") under "Sharing", then the sharing rows | 30 s |
| 30 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 31 | Repeated press | Rapid-tap "Stop sharing" | One question "Stop sharing this project?" | 5 s |
| 32 | Repeated press | Tap "Stop sharing" in the question | "Share with the workspace" is offered again | 15 s |
| 33 | Repeated press | Rapid-tap "Share with the workspace" | One share: each person is listed once | 15 s |
| 34 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 35 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 36 | Session ends while idle | Set up PHONE-SIGN-IN team | The start chat | 90 s |
| 37 | Session ends mid-action | Set up PHONE-PROJECTS | "Projects" | 30 s |
| 38 | Session ends mid-action | Tap the card "QA phone project" | The project page | 8 s |
| 39 | Session ends mid-action | Tap the three dots | The menu | 3 s |
| 40 | Session ends mid-action | Tap "Project settings" | "Project settings" | 10 s |
| 41 | Session ends mid-action | Type `half a memory` in "Add a memory only this project uses" | The words are in the field | 5 s |
| 42 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 43 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 44 | Session ends mid-action | Set up PHONE-SIGN-IN team | The start chat; "half a memory" was not saved | 90 s |
| 45 | Input limits | Set up PHONE-PROJECTS | "Projects" | 30 s |
| 46 | Input limits | Tap the card "QA phone project" | The project page | 8 s |
| 47 | Input limits | Tap the three dots | The menu | 3 s |
| 48 | Input limits | Tap "Project settings" | "Project settings" with the add button greyed out | 10 s |
| 49 | Input limits | Type three spaces in "Add a memory only this project uses" | The add button stays greyed out | 3 s |
| 50 | Input limits | Paste 20010 characters into the field | The field holds 20000 | 10 s |
| 51 | Input limits | Clear the field | The grey words are back | 5 s |
| 52 | Input limits | Type `مرحبا 😀 <b>x</b>` in the field | The text is shown as typed | 5 s |
| 53 | Empty | Set up PHONE-SIGN-IN free | The start chat | 90 s |
| 54 | Empty | Set up PHONE-PROJECTS | "Projects" | 30 s |
| 55 | Empty | Tap the filter button | "Show projects" | 3 s |
| 56 | Empty | Tap "Shared with you" | "Nothing is shared with you yet." | 10 s |
| 57 | Error | Set up PHONE-SIGN-IN team | The start chat | 90 s |
| 58 | Error | Set up PHONE-PROJECTS | "Projects" | 30 s |
| 59 | Error | Tap the card "QA phone project" | The project page | 8 s |
| 60 | Error | Tap the three dots | The menu | 3 s |
| 61 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 62 | Error | Tap "Project settings" | Words under "Sharing" that say who can access the project could not be loaded | 20 s |
| 63 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 64 | Error | Tap "Back" | "Projects" | 5 s |
| 65 | Offline | Tap the card "QA phone project" | The project page | 8 s |
| 66 | Offline | Tap the three dots | The menu | 3 s |
| 67 | Offline | Tap "Project settings" | "Project settings" with the sharing rows | 10 s |
| 68 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 69 | Offline | Tap "Share with the workspace" on an unshared project | An error under "Sharing" and the project is still not shared | 30 s |
| 70 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 71 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 72 | Refresh | Tap the AGI icon | The app opens | 30 s |
| 73 | Refresh | Set up PHONE-PROJECTS | "Projects" | 15 s |
| 74 | Refresh | Tap the card "QA phone project" | The project page | 8 s |
| 75 | Refresh | Tap the three dots | The menu | 3 s |
| 76 | Refresh | Tap "Project settings" | The switches and sharing as you left them | 20 s |

### Pass

Sharing and switches change only when confirmed, a member sees only what was shared, and stopping removes access.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the account and the access text.

### Reset

1. Stop sharing, delete the project.

## Flow MOBILE-PROJECTS-04: Needs more than this Mac

Covers: `dialog:mobile/project-sources-tab`, `panel:mobile/project-work-tab`, `panel:mobile/project-memory-edit-composer`, `panel:mobile/project-notebook-screen`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` with a live model and a source the server cannot read.
- State: Without them, write the step BLOCKED with what is missing.
- Anchors: the words each step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at a source the server could not read | "Couldn’t read" on the row with a retry mark ("Retry indexing" and the name) | 10 s |
| 2 | Tap the retry mark | The row reads "Indexing" | 30 s |
| 3 | Type `forget the EU note` in "Tell AGI what to change" | The words are in the field | 5 s |
| 4 | Tap "Send" | "Changing memory", then a line that says what was added, updated or removed, or "Nothing was changed." | 60 s |
| 5 | Look at a chat link to a project that is gone | "Loading Cloud project", then "Project unavailable" | 30 s |
| 6 | Look at "Sources" in "Notebook" for a file that could not be read | "Read again" (read "Read" the name "again") | 10 s |
| 7 | Look at a shared project whose files cannot load | "Could not load this project’s files." with "Retry" ("Retry loading project files") | 20 s |
| 8 | Look at "Projects" when the shared list cannot load, filtered to "Shared with you" | "Shared projects could not be loaded." with "Retry" ("Retry loading shared projects") | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Look while a memory change runs | "Changing memory" with a ring | 60 s |
| 10 | Repeated press | Rapid-tap "Send" | One change | 60 s |
| 11 | Session ends while idle | Set up SESSION-REVOKED with the "Memory" sheet open | The second browser has logged the account out of all devices | 30 s |
| 12 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the sheet is gone | 90 s |
| 13 | Input limits | Look at "Send" with the field empty | It is greyed out | 3 s |
| 14 | Empty | Look at memory when memory is turned off | "Memory is turned off in your settings." | 10 s |
| 15 | Error | Look at a change the server refuses | "AGI could not change memory right now. Try again." | 30 s |
| 16 | Offline | Tap "Send" with the connection off | "Could not reach AGI. Nothing was changed." | 30 s |
| 17 | Refresh | Set up PHONE-KILL during indexing | AGI Mobile is gone from the list of open apps | 30 s |
| 18 | Refresh | Look at the project's sources after you reopen the app | The source ends listed or reads "Couldn’t read" | 90 s |

### Pass

Every step that could be run shows what it says; a step that could not be run is written BLOCKED with what was missing, never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service, device or account was used.

### Reset

1. Delete the project these steps made.
