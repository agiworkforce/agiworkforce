# AGI Code: projects, new thread, branch, worktree and scripts

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Adding a project, starting a thread, choosing where it works (the checkout or a new worktree, and the branch), project scripts and the git actions. Writing the message is in `agi-code/composer.md`.

## Covers

- `agi-code:/`
- `agi-code:/draft/$draftId`
- `agi-code:/new`
- `agi-code:/projects/$projectKey`
- `dialog:agi-code/add-project-to-machine`
- `dialog:agi-code/git-actions-control`
- `dialog:agi-code/project-script-editor`
- `dialog:agi-code/worktree-layout-approval-dialog-host`
- `menu:agi-code/branch-picker`
- `menu:agi-code/branch-toolbar`
- `menu:agi-code/branch-toolbar-branch-selector`
- `menu:agi-code/branch-toolbar-env-mode-selector`
- `menu:agi-code/branch-toolbar-environment-selector`
- `menu:agi-code/project-scripts-control`
- `menu:agi-code/worktree-repositories-control`
- `panel:agi-code/command-palette-add-project`
- `panel:agi-code/hosted-empty-state`
- `panel:agi-code/hosted-prompt-link-landing`
- `panel:agi-code/new-thread-link-view`
- `panel:agi-code/no-projects-hero`
- `panel:agi-code/project-pin-button`

## Set up for this file

- Do AGI-SECOND before step 1 of every flow.
- Not yet read in code, so their words come from labels: the add-project list, the branch and worktree menus, the script list and the publish dialog. Where a word differs but the control works, the step is PASS; write the words you saw.

## Flow CODE-PROJ-01: Add a project

Covers: `panel:agi-code/no-projects-hero`, `panel:agi-code/command-palette-add-project`, `agi-code:/projects/$projectKey`, `panel:agi-code/project-pin-button`, `dialog:agi-code/add-project-to-machine`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show the page "What should we work on?" with "Add project" and "Start without a project", and the list "Sources" with "New project", "Local folder", "Git URL" and "GitHub repository" marked "Setup Required".

### Preconditions and visual anchors

- Start: AGI-START done with no project added (a fresh data folder, or remove the projects first).
- State: the folder `~/agi-qa-files/code` from AGI-PROJECT exists but is not added.
- Anchors: in the middle "What should we work on?" and under it "Add a project, or start without one."; the buttons "Add project" (blue) and "Start without a project"; in the sidebar "No projects yet" with a small "Add project".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Add project" in the middle | A list in the middle of the page with a "Search…" field and, under "Sources", "New project", "Local folder", "Git URL", "GitHub repository" | 3 s |
| 2 | Look at "GitHub repository" | It is greyed with the label "Setup Required"; its help says "Open Settings -> Source control & issues to configure this provider." | 2 s |
| 3 | Click "Local folder" | A field for a path and the folders of the machine ("Loading folders..." first) | 5 s |
| 4 | Type `~/agi-qa-files/code` | The path stands in the field | 3 s |
| 5 | Press Return | A new thread page "What should we build in code?" and "code" in the sidebar | 15 s |
| 6 | Press Command K | The list of commands with "Add project" | 2 s |
| 7 | Click "Add project" | "Sources" with "New project", "Local folder", "Git URL" and "GitHub repository" | 2 s |
| 8 | Click "Git URL" | A field and "Enter a Git clone URL and press Enter to continue." | 5 s |
| 9 | Press Escape until the list is closed | Back on the thread page; nothing was added | 3 s |
| 10 | Press Command K | The list of commands with "New project" | 2 s |
| 11 | Click "New project" | A field for the name of the new project | 2 s |
| 12 | Type `qa-new` | The name field, with "Creates " and the folder path below it | 5 s |
| 13 | Press Escape until the list is closed | Nothing was created | 3 s |
| 14 | Press Command K | The list of commands | 3 s |
| 15 | Click "Group threads by project" | The sidebar shows a heading "code" over its threads | 5 s |
| 16 | Hover the heading "code" | A pin button "Pin code" | 3 s |
| 17 | Click "Pin code" | The button reads "Unpin code" | 3 s |
| 18 | Click "Unpin code" | The button reads "Pin code" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 20 | Loading | Press Command K | The list of commands with "Add project" | 2 s |
| 21 | Loading | Click "Add project" | "Sources" with "Local folder" | 2 s |
| 22 | Loading | Click "Local folder" | "Loading folders..." stays, no wrong folder list | 10 s |
| 23 | Loading | Set up AGI-RESUME | The folders appear | 30 s |
| 24 | Repeated press | Type the same path `~/agi-qa-files/code` | The words stand in the field | 2 s |
| 25 | Repeated press | Press Return five times fast | One project "code" only, and one new thread page | 15 s |
| 26 | Session ends while idle | Set up AGI-SIGNOUT | The bar reads "This browser was signed out" and the page stays | 30 s |
| 27 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 28 | Session ends mid-action | Press Command K | The list of commands with "Add project" | 2 s |
| 29 | Session ends mid-action | Click "Add project" | "Sources" with a search field | 2 s |
| 30 | Session ends mid-action | Type `half` | The words stand in the field | 2 s |
| 31 | Session ends mid-action | Set up AGI-SIGNOUT | The list stays open and nothing is added | 30 s |
| 32 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 33 | Input limits | Open "Local folder" | A field for a path with the folders of this machine | 10 s |
| 34 | Input limits | Type a path of 300 letters `a` | The words stand in the field | 2 s |
| 35 | Input limits | Press Return | A notice "Failed to add project" | 10 s |
| 36 | Input limits | Type `~/agi-qa-files/q <b> 😀 سلام` | The words stand in the field | 2 s |
| 37 | Input limits | Press Return | A project `q <b> 😀 سلام` is added, its name shown as text | 15 s |
| 38 | Empty | Look at the home page after removing every project | "No projects yet" in the sidebar | 5 s |
| 39 | Error | Open "Local folder" | A field for a path with the folders of this machine | 10 s |
| 40 | Error | Type `/nonexistent-qa/x` | The words stand in the field | 2 s |
| 41 | Error | Press Return | A notice "Failed to add project" with its reason; the list stays open | 10 s |
| 42 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 43 | Offline | Press Command K | "Add project" is on screen | 2 s |
| 44 | Offline | Click "Add project" | "Environment unavailable"; nothing is added | 15 s |
| 45 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 46 | Offline | Open the list again | The sources work again | 60 s |
| 47 | Refresh | Reload | The project "code" is still there | 20 s |

### Pass

The folder was added once, a wrong path was refused in words, and the project was still there after a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add what the sidebar lists.

### Reset

1. In the sidebar right-click the project (or Settings, "Projects") and remove "code" and any test project; move `qa-new`, if made, to the Trash.

## Flow CODE-PROJ-02: Start a thread and choose where it works

Covers: `agi-code:/`, `agi-code:/draft/$draftId`, `agi-code:/new`, `menu:agi-code/branch-toolbar`, `menu:agi-code/branch-toolbar-env-mode-selector`, `menu:agi-code/branch-toolbar-branch-selector`, `menu:agi-code/branch-picker`, `menu:agi-code/branch-toolbar-environment-selector`, `menu:agi-code/worktree-repositories-control`, `dialog:agi-code/worktree-layout-approval-dialog-host`, `panel:agi-code/new-thread-link-view`, `panel:agi-code/hosted-empty-state`, `panel:agi-code/hosted-prompt-link-landing`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show "What should we build in project?", "or start without a project", under the message box "Current checkout" at the left and "main" at the right, and the details card with "Local checkout" after sending.

### Preconditions and visual anchors

- Start: AGI-PROJECT done; the project "code" open.
- State: the git branch is `main`, no worktree exists.
- Anchors: the question "What should we build in code?"; below it "or start without a project"; under the message box "Current checkout" at the left and "main" at the right; "Search" and the pencil ("New thread") at the top of the sidebar.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the pencil ("New thread"), top of the sidebar | The page "What should we build in code?" with an empty message box | 3 s |
| 2 | Click the project name "code" in the question | A list with "Search projects", the projects, "No project", "Add project" | 3 s |
| 3 | Press Escape | The list closes | 2 s |
| 4 | Click "Current checkout" | A list with "Current checkout" and "New worktree" | 3 s |
| 5 | Press Escape | The list closes and the row still reads "Current checkout" | 3 s |
| 6 | Click the branch button ("main") | A list with "Search refs..." and the branch "main" | 5 s |
| 7 | Type `qa-branch` in "Search refs..." | "No refs found." and a line "Create new ref "qa-branch"" | 3 s |
| 8 | Press Escape | The list closes and "main" is still chosen | 2 s |
| 9 | Click "Current checkout" | The two choices | 3 s |
| 10 | Click "New worktree" | The row reads "New worktree" | 3 s |
| 11 | Press Command Shift X | The workspace choice moves between the checkout and a new worktree | 2 s |
| 12 | Press Command Shift G | The branch list opens; press Escape to close | 3 s |
| 13 | Press Command Shift L | Nothing changes: no worktree was used before | 2 s |
| 14 | Press Command Shift H | Nothing happens with one machine | 3 s |
| 15 | Open `http://localhost` with your port and `/new?prompt=QA%20short` | A new thread page with "QA short" in the box; nothing is sent by itself | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 17 | Loading | Click "main" | "Loading refs..." stays, or the list read before shows "main". Not settled by code (it depends on what the page kept): write which | 10 s |
| 18 | Loading | Set up AGI-RESUME | The branch "main" is listed | 30 s |
| 19 | Repeated press | Rapid-click the pencil ("New thread") | One empty new thread page, no list of drafts piling up in the sidebar | 5 s |
| 20 | Session ends while idle | Set up AGI-SIGNOUT | The offline notice or the pairing page | 30 s |
| 21 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 22 | Session ends mid-action | Type `half a thought` in the box | The words stand in the field | 2 s |
| 23 | Session ends mid-action | Set up AGI-SIGNOUT | The pairing page or offline notice | 30 s |
| 24 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 25 | Session ends mid-action | Open the project "code" and a new thread | "half a thought" is in the box of that draft again | 20 s |
| 26 | Input limits | Click "main" | The list with "Search refs..." | 5 s |
| 27 | Input limits | Paste 300 letters `a` in "Search refs..." | "No refs found."; the field does not widen the list | 5 s |
| 28 | Input limits | Clear the field | The field is empty | 2 s |
| 29 | Input limits | Type `a b..c 😀` | The words stand in the field | 2 s |
| 30 | Input limits | Click the create line | "Failed to create and switch ref." with a reason; the branch stays "main" | 10 s |
| 31 | Empty | Click "main" | Only "main" is listed | 5 s |
| 32 | Empty | Press Escape | The list closes | 2 s |
| 33 | Error | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 34 | Error | Click "Current checkout" | The two choices | 3 s |
| 35 | Error | Choose "New worktree" | The button reads "New worktree" | 2 s |
| 36 | Error | Type `QA short` | The words stand in the box | 2 s |
| 37 | Error | Press Return | A notice "Not connected: message not sent"; the words stay in the box | 10 s |
| 38 | Offline | Press Return again | The same notice; the words stay | 10 s |
| 39 | Offline | Set up AGI-AGAIN | The bar goes and "QA short" is still in the box | 60 s |
| 40 | Offline | Press Return | The thread starts once | 30 s |
| 41 | Refresh | Reload | The page comes back with the same thread | 20 s |

### Pass

A thread can be started in the checkout or a new worktree on a chosen branch, a bad branch name was refused in words and nothing was lost.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the output of `git -C ~/agi-qa-files/code worktree list`.

### Reset

1. Run `git -C ~/agi-qa-files/code worktree list` and remove only worktrees this flow made with `git -C ~/agi-qa-files/code worktree remove` and their path. Delete the draft threads in the sidebar.

## Flow CODE-PROJ-03: Add and run a project script

Covers: `menu:agi-code/project-scripts-control`, `dialog:agi-code/project-script-editor`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show "Add project script" in the details card at the top right of a thread.

### Preconditions and visual anchors

- Start: the project "code", a thread with one answered message (send `QA short` once).
- State: no script exists.
- Anchors: top right, the card with the machine name, "Local checkout", "Open in editor" and "Add project script".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Add project script" | A dialog "Add Action" with "Name", "Command" (grey "bun test"), "Choose icon", "Keybinding" ("Press shortcut"), "Preview URL (optional)" (grey "http://localhost:5173"), "Run automatically on worktree creation", "Save action" | 5 s |
| 2 | Click "Save action" without typing | "Name is required." | 3 s |
| 3 | Type `List files` in "Name" | The words are there | 2 s |
| 4 | Click "Save action" | "Command is required." | 3 s |
| 5 | Type `ls` in "Command" | The word is there | 2 s |
| 6 | Click "Choose icon" | A list of icons with "Play", "Test", "Lint", "Configure", "Build" and "Debug" | 2 s |
| 7 | Choose "Test" | The icon changes (the list also has "Play", "Lint", "Configure", "Build", "Debug") | 3 s |
| 8 | Click "Save action" | The dialog closes; "Run List files" or a button "List files" is in the card | 10 s |
| 9 | Click "Run List files" | The terminal at the bottom opens and shows `ls` with "hello.txt" | 10 s |
| 10 | Click the small arrow beside the action ("Script actions") | A list with "Edit List files" | 5 s |
| 11 | Click "Edit List files" | The dialog "Edit Action" with "Save changes", "Delete action", "Open preview automatically when this action runs" | 5 s |
| 12 | Click "Delete action" | A dialog "Delete action "List files"?" with "This action cannot be undone.", "Delete" and "Cancel" | 5 s |
| 13 | Click "Cancel" | The dialog closes and the action is kept | 3 s |
| 14 | Click "Delete action" | A dialog "Delete action "List files"?" with "Delete" | 2 s |
| 15 | Click "Delete" | The action is gone and "Add project script" is offered again | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 17 | Loading | Click "Add project script" | The dialog "Add Action" | 2 s |
| 18 | Loading | Type `x` into "Name" | x stands in "Name" | 2 s |
| 19 | Loading | Click the field "Command" | The cursor is in "Command" | 2 s |
| 20 | Loading | Type `ls` | ls stands in "Command" | 2 s |
| 21 | Loading | Click "Save action" | The button reads "Saving…" or the red line "Failed to save action." shows; write nothing else as PASS | 10 s |
| 22 | Loading | Set up AGI-RESUME | The dialog closes and the action exists once | 30 s |
| 23 | Repeated press | Click "Add action" | The dialog "Add Action" | 10 s |
| 24 | Repeated press | Type `x2` into "Name" | x2 stands in "Name" | 2 s |
| 25 | Repeated press | Click the field "Command" | The cursor is in "Command" | 2 s |
| 26 | Repeated press | Type `ls` | ls stands in "Command" | 2 s |
| 27 | Repeated press | Rapid-click "Save action" | One action, not five | 10 s |
| 28 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 29 | Session ends while idle | Click "Run x" in the first tab | The command does not run and the bar reads "This browser was signed out" | 30 s |
| 30 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 31 | Session ends mid-action | Open the dialog | The dialog "Add Action" | 30 s |
| 32 | Session ends mid-action | Type `half` in "Name" | The words stand in the field | 2 s |
| 33 | Session ends mid-action | Set up AGI-SIGNOUT | The dialog closes; nothing is saved | 30 s |
| 34 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 35 | Input limits | Open the dialog | The dialog "Add Action" with empty fields | 15 s |
| 36 | Input limits | Type `<b> 😀 سلام` in "Name" and 500 letters `a` in "Command" | The words stand in the field | 2 s |
| 37 | Input limits | Click "Save action" | The dialog closes and the action shows its name as text, without stretching the card | 15 s |
| 38 | Input limits | Click the field "Keybinding" | The cursor is in the field | 2 s |
| 39 | Input limits | Press Command K | The keys show in the field | 5 s |
| 40 | Input limits | Press Backspace | The field is empty again | 3 s |
| 41 | Input limits | Press Escape | The dialog closes | 3 s |
| 42 | Empty | Click "Delete action" on each remaining action | Only "Add project script" is left in the card | 30 s |
| 43 | Error | Set up AGI-STOP | The dialog stays open with the typed text | 40 s |
| 44 | Error | Click "Save action" | "Failed to save action." in the dialog; the typed text stays | 15 s |
| 45 | Offline | Press Command R in the page | Chrome's own page that the address cannot be reached, because the web server is stopped too | 20 s |
| 46 | Offline | Set up AGI-AGAIN | The page works again | 60 s |
| 47 | Offline | Reload | The thread, with no action that was not saved | 30 s |
| 48 | Refresh | Reload | The actions saved earlier are still there | 20 s |

### Pass

A script was saved once, ran in the terminal, and was deleted only after the confirm dialog.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the text of the terminal.

### Reset

1. Delete every action of the project "code" and close the terminal with "Hide Terminal".

## Flow CODE-PROJ-04: Use the git actions

Covers: `dialog:agi-code/git-actions-control`

First run: to confirm

### Preconditions and visual anchors

- Start: a thread in "code". Run `printf 'two\n' >> ~/agi-qa-files/code/hello.txt` once.
- State: one changed file, no remote.
- Anchors: the details card at the top right with "main" and "Changes" with "+1"; the git button there or in the header ("Git actions for " and the branch, "Git action options").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Right-click an empty part of the details card | A menu "Show in thread details" where "Git actions" is not ticked | 5 s |
| 2 | Click "Git actions" | It is ticked | 3 s |
| 3 | Press Escape | The menu closes and the card shows a button "Commit" with an arrow ("Git action options"). A click on "Commit" itself opens the dialog of step 5 too; nothing is committed before you confirm there | 3 s |
| 4 | Click "Git action options" | A menu with "Commit" and "Publish repository..." | 5 s |
| 5 | Click "Commit" in the menu | A dialog "Commit changes" with "Branch", "Files", "Edit", "Commit message (optional)" (grey "Leave empty to auto-generate"), "Commit on new branch", "Cancel" and "Commit" | 5 s |
| 6 | Click the row "hello.txt" | Not settled by code (it needs an editor on this Mac): write what opens, or "Editor opening is unavailable." | 5 s |
| 7 | Click "Edit" | A checkbox beside "hello.txt" and a button "Done" | 2 s |
| 8 | Click the checkbox of hello.txt | The row reads "Excluded" and "Commit" is greyed out | 2 s |
| 9 | Click it again | The row is included again | 2 s |
| 10 | Click "Done" | The checkboxes are gone | 2 s |
| 11 | Type `qa commit` in the message field | The words stand in the field | 2 s |
| 12 | Click "Commit" | The dialog closes with no other question, a notice names the commit and "Changes" shows nothing left | 30 s |
| 13 | Click "Git action options" | A menu with "Publish repository..." | 5 s |
| 14 | Click "Publish repository..." | A dialog "Publish repository" with "Provider", "Repository", "Visibility" ("Private", "Only invited people", "Public", "Anyone on the web"), "Protocol" ("SSH", "HTTPS"), "Advanced", "Remote" `origin`, "Back", "Next"; after a publish "Publishing...", "Done" and "Open on " the service; a failure has "Retry" | 5 s |
| 15 | Look at the provider list | Each provider reads "Setup Required" with "Open Settings -> Source control & issues to configure this provider." Never publish to a real account | 3 s |
| 16 | Click "Cancel" | The dialog closes; nothing was published | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 18 | Loading | Click "Git action options" | A menu with "Commit" | 10 s |
| 19 | Loading | Set up AGI-RESUME | "Changes" shows the line counts | 30 s |
| 20 | Repeated press | Run `printf 'three\n' >> ~/agi-qa-files/code/hello.txt` | Terminal is ready for the next command | 40 s |
| 21 | Repeated press | Look at the git button | "Commit" | 40 s |
| 22 | Repeated press | Rapid-click "Commit" | One dialog "Commit changes" and no commit yet. Click its "Commit" three times fast: `git -C ~/agi-qa-files/code log --oneline` shows one new line | 40 s |
| 23 | Session ends while idle | Set up AGI-SIGNOUT | The bar reads "This browser was signed out" | 30 s |
| 24 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 25 | Session ends mid-action | Open "Commit" | The dialog "Commit changes" | 30 s |
| 26 | Session ends mid-action | Type `half` | The words stand in the field | 2 s |
| 27 | Session ends mid-action | Set up AGI-SIGNOUT | Nothing is committed; the log has no new line | 30 s |
| 28 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 29 | Input limits | Open "Commit" after a new change | The dialog "Commit changes" | 30 s |
| 30 | Input limits | Type `<b> 😀 سلام` | The words stand in the field | 2 s |
| 31 | Input limits | Click "Commit" | The commit message is exactly those characters | 30 s |
| 32 | Empty | Click "Git action options" with no change in the folder | "Commit" is greyed out | 5 s |
| 33 | Error | Run `touch ~/agi-qa-files/code/.git/index.lock` | Terminal is ready for the next command | 10 s |
| 34 | Error | Run `printf 'four\n' >> ~/agi-qa-files/code/hello.txt` | Terminal is ready for the next command | 10 s |
| 35 | Error | Click "Commit" | "Action failed" with the reason from git; the change is still there | 30 s |
| 36 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 37 | Offline | Open the git button | No commit is made: `git -C ~/agi-qa-files/code log --oneline` has no new line | 15 s |
| 38 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 39 | Offline | Run `rm ~/agi-qa-files/code/.git/index.lock` | Terminal is ready for the next command | 10 s |
| 40 | Refresh | Reload | The same branch and totals as `git status` | 20 s |

### Pass

One commit was made with the typed message, nothing was published, and a failed commit kept the changes.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the output of `git -C ~/agi-qa-files/code status`.

### Reset

1. Right-click the details card, click "Reset to default", press Escape.
2. Run `rm -f ~/agi-qa-files/code/.git/index.lock && git -C ~/agi-qa-files/code checkout -- .` and delete the test threads.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- A second machine: "Add to another machine", "Clone protocol", "SSH", "HTTPS", "Folder on the other machine", "Copy ignored files", "Search ignored files", "All", "None", "Clone to machine", "Cancel", "Run on", "Auto balance", "Host for the new repository".
- Several repositories: "Filter repositories", "Select all", "Select none", "Each repository's default branch", "Base branch", "No repositories match". Worktree commands in `agi-code.json`: "Let this project run its worktree commands?", "Approve and continue". Several models: "Each model starts in its own worktree."
- The hosted copy and links: "Download the desktop app", "No computer connected", "This computer is off", "Waiting for your computer…", "Add pairing link", "Sign in", "Retry sign-in", "Open in app", "Open in desktop app", "Continue here", "Remember my choice", "Opening the link...", "This link is open", "Open it again", "Could not open the link".
- A pull request from GitHub: "Clone ", "Use without project", "Checking out...", "Check out". A remote: "Push", "vs ", "Publish repository" with "Provider", "Repository", "Visibility", "Private", "Only invited people", "Public", "Anyone on the web", "Protocol", "SSH", "HTTPS", "Advanced", "Remote", "Back", "Next", "Publishing...", "Done", "Open on ", "Retry", "Run action on default branch?", "Abort", "Continue", "Check out feature branch & continue".
- A folder without Git: "Initialize Git", "Initializing...". Also "Copy branch name", "Copy full path", "Include all files", "Include ", "Summary", "Editor opening is unavailable.", "Loading totals", "This action is currently unavailable.".
- Other words: "Try again", "Start worktree from remote", "Start from remote", "Project actions", "Actions".
