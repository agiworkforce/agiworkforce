# AGI Code: settings for projects, worktrees, source control and the browser

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings pages "Projects", "Worktrees", "Source control & issues" and "Browser", with the device switches. What needs GitHub or an issue tracker account is in the last flow.

## Covers

- `agi-code:/settings/integrations`
- `agi-code:/settings/projects`
- `agi-code:/settings/source-control`
- `agi-code:/settings/worktrees`
- `dialog:agi-code/integrations-settings`
- `dialog:agi-code/project-favicon-picker`
- `dialog:agi-code/project-icon-picker`
- `dialog:agi-code/project-repositories-settings`
- `menu:agi-code/project-actions-settings`
- `menu:agi-code/source-control-account-settings`
- `panel:agi-code/branch-naming-settings`
- `panel:agi-code/issue-tracker-settings`
- `panel:agi-code/project-actions-list`
- `panel:agi-code/project-defaults-settings`
- `panel:agi-code/project-settings-panel`
- `panel:agi-code/project-worktree-layout-settings`
- `panel:agi-code/projects-settings`
- `panel:agi-code/pull-request-routing-settings`
- `panel:agi-code/source-control-app-sign-in-settings`
- `panel:agi-code/source-control-host-settings`
- `panel:agi-code/source-control-settings`
- `panel:agi-code/source-control-token-settings`
- `panel:agi-code/source-control-writing-settings`
- `panel:agi-code/worktrees-settings`

## Set up for this file

Settings the server keeps turn grey while it is not reachable, and then show first values, not yours.

- **AGI-GITHUB.** A person, not the tester, makes these once: a GitHub test account `agi-qa-test`, a repository `agi-qa-test/agi-qa-sandbox` with a file `hello.txt`, and `gh auth login` in Terminal as that account. Never use a real account or a real repository. Run `gh auth status` and read the name `agi-qa-test`; any other name, stop. Then Run `cd ~/agi-qa-files && gh repo clone agi-qa-test/agi-qa-sandbox`, and add the folder `~/agi-qa-files/agi-qa-sandbox` as a project with "Add project", "Local folder".
- **AGI-PROJECTS.** Click the gear (Settings) at the bottom left, "Projects", then the project "code" under "Your projects".

## Flow CODE-SPRJ-01: Rename a project, give it an icon, pin it, archive it and remove it

Covers: `agi-code:/settings/projects`, `panel:agi-code/projects-settings`, `panel:agi-code/project-settings-panel`, `dialog:agi-code/project-icon-picker`, `dialog:agi-code/project-favicon-picker`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Run `mkdir -p ~/agi-qa-files/spare && cd ~/agi-qa-files/spare && git init -b main && git commit --allow-empty -m start`, then add it as a second project. Neither project has a thread in "spare". AGI-SECOND is done.
- Anchors: "Choose a project" with "Add project", and "Your projects" with the two folders and their paths.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Projects" | "Choose a project" with "Choose a project to manage its name, icon, checkouts and actions.", "Add project", "Your projects" and "Default actions" | 5 s |
| 3 | Click "spare" under "Your projects" | Its page with "Name", "Project icon", "Pin", "Archive", "Checkouts" and "Danger" | 5 s |
| 4 | Clear "Project name" | The field is empty | 2 s |
| 5 | Type `QA Spare` | The words stand in the field | 2 s |
| 6 | Press Tab | The sidebar reads "QA Spare" and an arrow ("Reset project name to default") shows | 10 s |
| 7 | Click "Choose icon" ("Choose a project icon") | A dialog "Choose project icon" with "Choose an icon, emoji, or monogram.", "Icon type" with the choices "Icons", "Emoji" and "Monogram", "Color", "Cancel" and "Save icon" | 5 s |
| 8 | Type `rocket` into "Search Lucide icons" (grey words "Search all Lucide icons") | Icons of rockets | 5 s |
| 9 | Click "Emoji" | "Or paste any emoji" with a field "Paste an emoji" ("Custom emoji") | 3 s |
| 10 | Click "Monogram" | A field "Letters" with "One or two letters or numbers." | 3 s |
| 11 | Type `QS` into "Letters" | The preview shows QS | 3 s |
| 12 | Click "Save icon" | The dialog closes and the project shows QS in the sidebar | 10 s |
| 13 | Click the arrow "Reset project icon to default" | The row reads "Automatic" and QS is gone from the sidebar | 5 s |
| 14 | Click "Choose file" ("Choose a project icon file") | A dialog for a file of the project opens, with a button "Open in" and the editor's name | 5 s |
| 15 | Press Escape | It closes | 3 s |
| 16 | Click the switch "Pin project" | The switch goes on and the project comes first in "Your projects" | 5 s |
| 17 | Click "Archive" | The row reads "Hidden from project pickers. Threads and files are kept." and the button "Unarchive" | 10 s |
| 18 | Click "Unarchive" | The button reads "Archive" again | 10 s |
| 19 | Click "Remove project" under "Danger" | A box 'Remove project "QA Spare"?' with "Path: " and the folder, "Any archived threads are deleted from AGI Code. Provider sessions are kept.", "This removes only the project entries, not the files on disk.", "This action cannot be undone.", "Cancel" and "Confirm" | 5 s |
| 20 | Click "Cancel" | The project is still there | 3 s |
| 21 | Click "Remove project" | The same box | 3 s |
| 22 | Click "Confirm" | "QA Spare" is gone from the sidebar and from "Your projects" | 10 s |
| 23 | Run `ls ~/agi-qa-files` | The folder `spare` is still listed | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 25 | Loading | Reload | Only the start screen with the logo | 20 s |
| 26 | Loading | Set up AGI-RESUME | The Settings page you were on, with "code" listed | 30 s |
| 27 | Repeated press | Click "Add project" | The box to add a project | 5 s |
| 28 | Repeated press | Click "Local folder" | A field for the folder | 5 s |
| 29 | Repeated press | Type `~/agi-qa-files/spare` | The words stand in the field | 3 s |
| 30 | Repeated press | Press Return | "spare" is in the list again, once | 30 s |
| 31 | Repeated press | Set up AGI-PROJECTS | The page of "code" | 10 s |
| 32 | Repeated press | Rapid-click the switch "Pin project" | The button waits while each press is saved; it ends in one state and "code" is listed once | 15 s |
| 33 | Session ends while idle | Click "Remove project" | The box 'Remove project "code"' | 5 s |
| 34 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows the box; no pairing page | 30 s |
| 35 | Session ends mid-action | Click "Confirm" | A toast "Failed to remove project" and "code" is not removed | 15 s |
| 36 | Session ends mid-action | Set up AGI-SIGNIN | The app opens and "code" is in the sidebar | 30 s |
| 37 | Input limits | Set up AGI-PROJECTS | The page of "code" | 10 s |
| 38 | Input limits | Clear "Project name" | The field is empty | 2 s |
| 39 | Input limits | Press Tab | A toast "Project title cannot be empty" and the field reads the old name | 5 s |
| 40 | Input limits | Clear "Project name" | The field is empty | 2 s |
| 41 | Input limits | Type `<b> 😀 سلام` | The words stand in the field | 2 s |
| 42 | Input limits | Press Tab | The sidebar shows the characters as text | 10 s |
| 43 | Input limits | Click the arrow "Reset project name to default" | The name is "code" again | 10 s |
| 44 | Empty | Look at "Actions" lower on the page | "No actions configured." and "Add action" | 3 s |
| 45 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 46 | Error | Click the switch "Pin project" within 10 seconds | The switch waits | 5 s |
| 47 | Error | Wait 30 seconds | A toast "Failed to pin project" or "Failed to unpin project", as the press asked | 40 s |
| 48 | Offline | Set up AGI-RESUME | The page is usable again | 30 s |
| 49 | Offline | Look at "Pin project" | Write on or off: the frozen server may still take the press when it wakes | 10 s |
| 50 | Offline | Click the switch "Pin project" | It changes | 10 s |
| 51 | Refresh | Reload | The page of "code" with the name, icon and pin as before the reload | 30 s |

### Pass

Every change showed in the sidebar, removal asked first and no file on disk was deleted.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the project name and path.

### Reset

1. Remove the project "spare" and Run `rm -r ~/agi-qa-files/spare`.
2. Turn "Pin project" off and check the name of "code" reads "code".

## Flow CODE-SPRJ-02: Set the defaults, folders and actions of a project

Covers: `panel:agi-code/project-defaults-settings`, `menu:agi-code/project-actions-settings`, `panel:agi-code/project-actions-list`, `dialog:agi-code/project-repositories-settings`, `panel:agi-code/project-worktree-layout-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up AGI-PROJECTS, window 1280 by 800.
- State: Every default has its first value and "code" has no action. AGI-SECOND is done.
- Anchors: the headings "New threads", "Actions" and "Repositories" on the project page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-PROJECTS | The project page with "Model" and "Workspace" under "New threads", then "Actions" and "Repositories" | 10 s |
| 2 | Click the model list under "Model" | A list of models with "agi-test-model" | 5 s |
| 3 | Choose `agi-test-model` | It is chosen and an arrow "Reset default model to default" shows | 5 s |
| 4 | Click that arrow | The list shows the model it had before and the arrow is gone | 5 s |
| 5 | Click the list "Default workspace" | "Current checkout" and "New worktree" | 3 s |
| 6 | Press Escape | The list closes and Settings stays open | 3 s |
| 7 | Click "Add action" under "Actions" | A dialog "Add Action" with "Actions are project-scoped commands you can run from the top bar or keybindings.", "Name", "Command", "Save action" and "Cancel" | 5 s |
| 8 | Type `QA list` into "Name" | The words stand in the field | 2 s |
| 9 | Type `ls` into "Command" | The words stand in the field | 2 s |
| 10 | Click "Save action" | "Saving…", then the dialog closes and a row "QA list" with "Edit QA list" | 10 s |
| 11 | Click "Edit QA list" | A dialog "Edit Action" with your values, "Save changes" and "Delete action" | 5 s |
| 12 | Click "Delete action" | A box 'Delete action "QA list"?' with "This action cannot be undone.", "Cancel" and "Delete action" | 3 s |
| 13 | Click "Cancel" | The box closes and the action stays | 3 s |
| 14 | Press Escape | The dialog "Edit Action" closes | 3 s |
| 15 | Click "Add folder" under "Repositories" | A dialog with a field "Folder path" (grey words "/path/to/repository"), folders to pick, "Cancel" and "Add folder" | 5 s |
| 16 | Click "Cancel" | Nothing is added | 5 s |
| 17 | Click "Threads" in the list at the left | Under "New threads": "Model", "Default permissions" and "Default workspace" | 5 s |
| 18 | Click the list "Default permissions" | "Ask first" (chosen), "Edit files", "Routine actions" and "Full access" | 3 s |
| 19 | Choose "Full access" | A box "Give agents full access?" with "They will run any command and change or delete any file you can, without asking. Files outside Git cannot be recovered.", "Cancel" and "Confirm" | 5 s |
| 20 | Click "Cancel" | The list still reads "Ask first" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 22 | Loading | Reload | Only the start screen with the logo, never a default shown as a fact | 20 s |
| 23 | Loading | Set up AGI-RESUME | The page "Threads" | 30 s |
| 24 | Repeated press | Set up AGI-PROJECTS | The page of "code" | 10 s |
| 25 | Repeated press | Click "Add action" | The dialog "Add Action" | 5 s |
| 26 | Repeated press | Type `QA rapid` into "Name" | The words stand in the field | 2 s |
| 27 | Repeated press | Type `ls` into "Command" | The words stand in the field | 2 s |
| 28 | Repeated press | Rapid-click "Save action" | One row "QA rapid" | 10 s |
| 29 | Session ends while idle | Click "Add action" | The dialog "Add Action" | 5 s |
| 30 | Session ends while idle | Type `QA lost` into "Name" | The words stand in the field | 2 s |
| 31 | Session ends while idle | Type `ls` into "Command" | The words stand in the field | 2 s |
| 32 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows its page; no pairing page. Write whether the dialog stayed | 30 s |
| 33 | Session ends mid-action | Click "Save action" if the dialog stayed | "This connection cannot change project actions." or "Failed to save action." shows and nothing is saved | 15 s |
| 34 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 35 | Input limits | Set up AGI-PROJECTS | No row "QA lost" | 10 s |
| 36 | Input limits | Click "Add action" | The dialog "Add Action" | 3 s |
| 37 | Input limits | Click "Save action" | "Name is required." | 3 s |
| 38 | Input limits | Type `<b> 😀 سلام` into "Name" | The words stand in the field | 2 s |
| 39 | Input limits | Click "Save action" | "Command is required." | 3 s |
| 40 | Input limits | Click "Cancel" | The dialog closes and no row was added | 3 s |
| 41 | Input limits | Click "Add folder" | The dialog with "Folder path" | 3 s |
| 42 | Input limits | Type `<b> 😀 سلام` into "Folder path" | The words stand in the field and "Add folder" is greyed out | 3 s |
| 43 | Input limits | Click "Cancel" | The dialog closes | 3 s |
| 44 | Empty | Click "Projects" in the list | Under "Default actions", "No actions configured." | 10 s |
| 45 | Error | Set up AGI-PROJECTS | The page of "code" | 10 s |
| 46 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 47 | Error | Wait 30 seconds | "Add action" and "Add folder" are still there. Write whether they are greyed out | 30 s |
| 48 | Offline | Set up AGI-RESUME | "Add action" can be clicked | 30 s |
| 49 | Refresh | Reload | The project page with "QA rapid" and "QA list" | 30 s |

### Pass

An action was saved once, deletion asked first, and Full access asked before it took effect.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the row and its value.

### Reset

1. Click "Edit QA list", "Delete action", then "Delete action". Do the same for "QA rapid".

## Flow CODE-SPRJ-03: Choose how worktrees, branch names, commits and merges are made

Covers: `agi-code:/settings/worktrees`, `agi-code:/settings/source-control`, `panel:agi-code/worktrees-settings`, `panel:agi-code/branch-naming-settings`, `panel:agi-code/source-control-writing-settings`, `panel:agi-code/source-control-settings`, `panel:agi-code/project-defaults-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Every setting on both pages has its first value. AGI-SECOND is done.
- Anchors: the list lines "Source control & issues" and "Worktrees".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Worktrees" | The headings "Creation", "Branches" and "Cleanup" | 5 s |
| 3 | Click the switch "Start new worktrees from remote by default" | The switch goes off: it is on at first | 3 s |
| 4 | Click "Advanced" under "Creation" | The row with the list "Worktree submodules" | 3 s |
| 5 | Click the list "Worktree submodules" | "Recursive", "Top level only" and "Skip" | 3 s |
| 6 | Press Escape | The list closes and Settings stays open | 3 s |
| 7 | Look at "Worktree branch naming" | It reads "Static prefix" and below it is the field "Branch prefix" with `agi` in it and "For example, feature or feature/ produces feature/add-search." | 3 s |
| 8 | Clear "Branch prefix" | The field shows "No prefix" | 2 s |
| 9 | Type `qa/` | The words stand in the field | 2 s |
| 10 | Press Tab | An arrow "Reset branch prefix to default" shows | 3 s |
| 11 | Click "Worktree branch naming" | "Static prefix", "Semantic prefix" and "Custom instructions" | 3 s |
| 12 | Choose "Custom instructions" | "Branch naming instructions" with the grey words "Use feature/ followed by the issue ID and a short description." A name of a person is FAIL | 3 s |
| 13 | Click the arrow "Reset branch naming to default" | The list reads "Static prefix" again | 3 s |
| 14 | Type `~/agi-qa-files/worktrees` into "Worktree location" | The words stand in the field | 2 s |
| 15 | Press Tab | An arrow "Reset worktree location to default" shows | 3 s |
| 16 | Click "Source control & issues" | "Repositories", "Version Control" with the machine's name, "Source control providers" and "Commits & pull requests" | 10 s |
| 17 | Click the switch "Default automatic pull" | The switch goes on and an arrow "Reset default automatic pull to default" shows, whose hint is "Reset automatic pull to off" | 5 s |
| 18 | Click that arrow | The switch is off | 5 s |
| 19 | Click the switch "Remove agent credits when merging" | The switch goes on and an arrow shows, whose hint is "Keep agent credits" | 5 s |
| 20 | Click that arrow | The switch is off ("Reset agent credit removal to default") | 5 s |
| 21 | Click the list "Default pull request merge method" | "Last selected" (chosen) and the merge methods | 3 s |
| 22 | Press Escape | The list closes. After another choice an arrow "Reset default merge method to default" would show ("Reset to last selected") | 3 s |
| 23 | Click the list "Commit and pull request writing" | "Repository conventions", "Conventional Commits" and "Custom instructions" | 3 s |
| 24 | Choose "Custom instructions" | A box "Custom commit and pull request instructions" with grey words that start "Keep commit subjects under 60 characters." | 3 s |
| 25 | Type `Keep it short.` into that box | The words stand in the box | 2 s |
| 26 | Press Tab | The words stay in the box | 3 s |
| 27 | Click the switch "Follow pull request templates" | The switch changes | 3 s |
| 28 | Click the switch "Use a separate source control writer model" | A list "Source control writer model" shows | 3 s |
| 29 | Click the switch "Review guides" | The switch goes on and "Use a separate review guide model" and "Review guide instructions" show | 3 s |
| 30 | Click the switch "Use a separate review guide model" | A list "Review guide model" shows | 3 s |
| 31 | Click the icon button "Rescan server environment" | "Git" is listed under "Version Control"; the "GitHub" line has the switch "Offer GitHub when adding or publishing a project" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 33 | Loading | Reload | Only the start screen with the logo, never "Nothing detected yet" | 20 s |
| 34 | Loading | Set up AGI-RESUME | The page, with grey rows under "Version Control" until the scan is done | 30 s |
| 35 | Repeated press | Rapid-click "Rescan server environment" | One scan: the icon turns and the button waits until it ends | 30 s |
| 36 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows the page; no pairing page | 30 s |
| 37 | Session ends while idle | Look at "Version Control" | Under "Server environment": "Connect an environment to inspect its version control tools and hosting integrations." | 10 s |
| 38 | Session ends while idle | Hover the switch "Default automatic pull" | The switch is greyed out and shows its first value, not yours; hovering it says "Reconnect the selected environment to change this setting." | 5 s |
| 39 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 40 | Session ends mid-action | Click the gear (Settings) | The Settings window | 5 s |
| 41 | Session ends mid-action | Click "Source control & issues" | Your choices are back: "Custom instructions" with "Keep it short." | 15 s |
| 42 | Input limits | Clear "Custom commit and pull request instructions" | The grey words show again | 3 s |
| 43 | Input limits | Paste 5000 letters `a` | The box scrolls inside itself and the page stays usable | 10 s |
| 44 | Input limits | Press Tab | The letters stay, or a toast "Setting not saved" shows. Write which | 10 s |
| 45 | Input limits | Click "Worktrees" in the list | The page "Worktrees" | 5 s |
| 46 | Input limits | Clear "Branch prefix" | The field shows "No prefix" | 2 s |
| 47 | Input limits | Type `<b> 😀 سلام ..` | The words stand in the field | 3 s |
| 48 | Input limits | Press Tab | The field keeps them as text | 5 s |
| 49 | Empty | Clear "Branch prefix" | The field shows "No prefix" | 2 s |
| 50 | Empty | Press Tab | The field stays empty with "No prefix" | 3 s |
| 51 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 52 | Error | Wait 30 seconds | The rows are greyed out and show first values: "Start new worktrees from remote by default" is on | 30 s |
| 53 | Offline | Set up AGI-RESUME | Your values are back and the rows can be used | 30 s |
| 54 | Offline | Click the switch "Start new worktrees from remote by default" | The switch changes and no toast shows | 10 s |
| 55 | Refresh | Reload | The page "Worktrees" with every value as saved | 30 s |

### Pass

Each choice was saved and shown again after a reload, and the scan told the truth about this Mac.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the page, row and value.

### Reset

1. Click every reset arrow on "Worktrees" and "Source control & issues".
2. Turn "Start new worktrees from remote by default" on, and "Review guides" and "Use a separate source control writer model" off.

## Flow CODE-SPRJ-04: Set the search engine and agent access of the browser, and look at devices

Covers: `agi-code:/settings/integrations`, `dialog:agi-code/integrations-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Every choice has its first value. The app runs in Chrome, not in the desktop app. AGI-SECOND is done.
- Anchors: the list lines "Browser" and "Devices".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Browser" | The headings "Agent access", "Browsing" and "Recordings". The rows that need the desktop app are greyed out | 10 s |
| 3 | Hover a greyed row under "Browsing" | "Only available in the desktop app." | 5 s |
| 4 | Click the switch "Agent browser access" | The switch goes off: it is on at first. An arrow "Reset default browser access to default" shows | 3 s |
| 5 | Click that arrow | The switch is on | 3 s |
| 6 | Click the list "Search engine" | "DuckDuckGo", "Google", "Bing", "Brave Search", "Kagi", "Ecosia" and "Custom" | 3 s |
| 7 | Choose "Custom" | A field "Custom search URL" with "Use %s where the search terms go." | 3 s |
| 8 | Type `abc` into "Custom search URL" | "Enter an http or https URL containing %s. Searches use DuckDuckGo until then." | 3 s |
| 9 | Click "Advanced" under "Browsing" | The greyed rows "Default browser viewport", "Default browser zoom" and "Default browser appearance" | 3 s |
| 10 | Click "Devices" in the list | The heading "Devices" with the switches "Device hub" (off) and "Agent device access" (greyed out). Do not turn the hub on: it downloads tools | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 12 | Loading | Click "Browser" in the list | "Search engine" reads "Custom" at once: this choice is kept in this browser | 10 s |
| 13 | Loading | Set up AGI-RESUME | The page | 30 s |
| 14 | Repeated press | Rapid-click the switch "Agent browser access" | Five presses from on leave it off | 10 s |
| 15 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows "Browser"; no pairing page | 30 s |
| 16 | Session ends while idle | Hover the switch "Agent browser access" | The switch is greyed out and shows its first value, not yours; hovering it says "Reconnect the selected environment to change this setting." | 5 s |
| 17 | Session ends mid-action | Click the list "Search engine" | The list | 3 s |
| 18 | Session ends mid-action | Choose "Google" | The list reads "Google": saved in this browser although the session has ended | 3 s |
| 19 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 20 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 21 | Input limits | Click "Browser" | "Agent browser access" is off, as you left it | 10 s |
| 22 | Input limits | Click the list "Search engine" | The list | 3 s |
| 23 | Input limits | Choose "Custom" | The field "Custom search URL" | 3 s |
| 24 | Input limits | Clear "Custom search URL" | The field is empty | 2 s |
| 25 | Input limits | Type `<b> 😀 سلام` | "Enter an http or https URL containing %s. Searches use DuckDuckGo until then." | 3 s |
| 26 | Input limits | Clear "Custom search URL" | The field is empty | 2 s |
| 27 | Input limits | Paste 3000 letters `a` | The field holds 2048 and takes no more | 5 s |
| 28 | Empty | Clear "Custom search URL" | The field is empty; searches use DuckDuckGo | 3 s |
| 29 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 30 | Error | Click the switch "Agent browser access" within 10 seconds | The switch moves at once | 3 s |
| 31 | Error | Wait 30 seconds | A toast "Setting not saved" and the switch greyed out | 40 s |
| 32 | Offline | Set up AGI-RESUME | The switch can be used again | 30 s |
| 33 | Offline | Look at "Agent browser access" | Write on or off: the frozen server may still take the press when it wakes | 10 s |
| 34 | Refresh | Reload | The page "Browser" with your search engine | 30 s |

### Pass

Each browser choice held after a reload, and everything that needs the desktop app said so.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the row and value.

### Reset

1. Choose "DuckDuckGo" in "Search engine".
2. Turn "Agent browser access" on.

## Flow CODE-SPRJ-05: Read the GitHub account of this Mac

Covers: `panel:agi-code/source-control-app-sign-in-settings`, `menu:agi-code/source-control-account-settings`, `panel:agi-code/source-control-host-settings`, `panel:agi-code/source-control-token-settings`, `panel:agi-code/issue-tracker-settings`, `panel:agi-code/pull-request-routing-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up AGI-GITHUB. Click the gear (Settings), then "Source control & issues".
- State: A person holds the test account and types every password, code and token. Without the test account, mark the flow BLOCKED. AGI-SECOND is done.
- Anchors: the line "GitHub" under "Source control providers".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the icon button "Rescan server environment" | The line "GitHub" is marked "Authenticated" and its account name is hidden | 30 s |
| 2 | Click "Toggle GitHub details" | The details of GitHub open | 10 s |
| 3 | Click the hidden account name ("Toggle source control account visibility") | It shows `agi-qa-test` | 3 s |
| 4 | Click the account name | It is hidden again | 3 s |
| 5 | Look at the section "Issue trackers" | Trackers that can be connected; connect none | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 6 | Loading | Reload | Grey rows until the scan is done, then "GitHub" "Authenticated" | 30 s |
| 7 | Repeated press | Rapid-click "Toggle GitHub details" | Five presses from closed leave it open | 5 s |
| 8 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows the page; no pairing page | 30 s |
| 9 | Session ends while idle | Look at "Server environment" | "Connect an environment to inspect its version control tools and hosting integrations.": no account is shown | 10 s |
| 10 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 11 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 12 | Input limits | Click "Source control & issues" | "GitHub" "Authenticated", its name hidden | 30 s |
| 13 | Input limits | Click "Toggle GitHub details" | The details open | 5 s |
| 14 | Empty | Look at the details with no token saved | No button "Remove" | 3 s |
| 15 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 16 | Error | Wait 30 seconds | "Connect an environment to inspect its version control tools and hosting integrations.", never "Authenticated" | 30 s |
| 17 | Offline | Set up AGI-RESUME | The hosts are listed again | 30 s |
| 18 | Offline | Click "Rescan server environment" | "GitHub" is "Authenticated" | 30 s |
| 19 | Refresh | Reload | The same, and the account name is hidden | 30 s |

### Pass

The account was shown only on request and was never shown while the server was out of reach.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write which controls showed.

### Reset

1. Hide the account name.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- A second machine or two folders: "Show all environments", "Remove checkout", "Remove all entries", "Custom commit and pull request instructions for all selected environments", "Write the instructions each selected environment should use.", "Apply instructions to all", "Write custom instructions for all", "Mixed. Enter instructions to apply to all selected targets.", "Fallback model" with "No providers available", and the pull request routing choice "Off", "Read PRs" and "Read and act".
- A folder with its own project file: "Import scripts", "Import from agi-code.json", "agi-code.json is invalid". A project with its own commands: "Worktree layout", "Create command", "Remove command", "Needs approval", "Approved", "Off", "Approve", "Revoke", "Approve the create command", "Revoke approval of the create command", "Retry". Folders inside the project: "Add" and "Remove" with a folder's name, "to the project" and "from the project".
- The desktop app: "Default browser viewport" with "Fill panel", "Responsive", "Default viewport width", "Default viewport height", "Rotate to landscape", "Rotate to portrait"; "Default browser zoom", "Default browser appearance", "Show key presses in recordings", "Show mouse presses in recordings", "Browser recording frame rate", "Open links in", "Auto-show floating preview", "Open pull requests in AGI Code", "Add profile", "Blank profile", "Import from", "Looking for browsers…", "No supported browsers found", "New profile", "New profile options", "Set as default", "Clear cookies and cache", "Clear data", "Remove profile and data", "Remove profile", "Removing…", "You’ve reached the profile limit".
- The device hub turned on: "Check versions", "Checking…", "Update", "Updating…".
- A GitHub sign-in by code: "Sign in with GitHub", "Copy code", "Copy code & open GitHub", "Copied", "Cancel", "Try again", "Install on an organization", "Manage on GitHub", "Sign out". Tokens by host: "Host", "GitHub token", "Token", "Remove", "Or use your own credentials".
- Two GitHub accounts: "Use active login", "Clear override", "Remove override for", "Hide GitHub accounts", "Reveal GitHub accounts", "Use" an account "on" a host, and the failures "save GitHub account settings", "save repository account", "sign out of GitHub".
- Hosts that are not ready: "Coming Soon". A scan that finds nothing: "Nothing detected yet", "Could not scan the server environment", "Scan".
- An issue tracker test account: "Add account", "connect", "Create one", "Stored on the server.", "Disconnect", "Credential rejected", "Another account", "Projects" with "Not bound" and "bind project to", "Could not load issue trackers", "Retry".
