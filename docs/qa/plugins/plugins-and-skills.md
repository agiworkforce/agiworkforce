# Plugins and skills

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The public plugin and skill pages, and Settings, Plugins: the list, the directory, skills of your own and plugins of your own. Connectors are in `plugins/connectors.md`. Marketplaces and recording need more than this Mac.

## Covers

- `web:/plugins`
- `web:/plugins/[id]`
- `web:/skills`
- `web:/chat/customize`
- `panel:web/plugins-cta`
- `panel:web/connector-checklist`
- `panel:web/signed-out-skills`
- `settings:web/plugins`
- `settings:web/skills`
- `panel:web/plugins-pane`
- `panel:web/plugins-list`
- `panel:web/plugin-row`
- `panel:web/plugins-filter-control`
- `panel:web/plugins-directory`
- `panel:web/plugins-directory-overview`
- `panel:web/directory-panel`
- `panel:web/directory-toolbar`
- `panel:web/directory-grid`
- `panel:web/directory-detail-header`
- `panel:web/plugin-detail-view`
- `panel:web/skill-detail-view`
- `panel:web/skill-file-viewer`
- `dialog:web/skill-editor`
- `dialog:web/create-plugin`
- `dialog:web/upload-file`
- `dialog:web/add-marketplace`
- `dialog:web/skill-recorder`
- `panel:web/directory-manage-view`

## Flow PLUGINS-PUBLIC-01: The public pages

Covers: `web:/plugins`, `web:/plugins/[id]`, `web:/skills`, `web:/chat/customize`, `panel:web/plugins-cta`, `panel:web/connector-checklist`, `panel:web/signed-out-skills`

First run: to confirm

### Preconditions and visual anchors

- Start: a new private window, account `none`, window 1280 by 800, gate on Normal.
- State: none.
- Anchors: the heading "Plugins add skills, commands and connections in one install", "See the packs" and "How skills work".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/plugins` | The heading and "Plugin packs" with cards, each with a category, a source, a status and its skill names | 30 s |
| 2 | Scroll to the bottom | "Bundled skills", "Connector wiring", "What a status means", "Commands, agents and skills", "Hooks", "MCP servers", "Checksum", "Manifest", "Paths", a link "tool permissions", "Install a pack from the catalogue.", "Sign up to install" and "How skills work" | 5 s |
| 3 | Click the name on the first card | The pack's page with "Contents", "Declared skills" and "Details", and a button "Back to plugins" | 30 s |
| 4 | Look at its connectors part | Either name the line you see: "This plugin does not require any connectors.", or rows of connector names each with "Coming soon" or "Connect" | 3 s |
| 5 | Look under the heading | One of "Open Plugin settings" or "How installation works", or neither when an install command is shown; write which | 3 s |
| 6 | Click "Back to plugins" | The plugins page | 20 s |
| 7 | Click "How skills work" at the top | A page headed "Skills live in your workspace" with "Sign in to use skills", "Create an account", "What plugins can do" and "Built-in skills." | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 9 | Loading | Reload | The old page stays until the new one is complete | 30 s |
| 10 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 11 | Repeated press | Rapid-click "What plugins can do" | The plugins page once; one press of Back returns to the skills page | 20 s |
| 12 | Input limits | Open `http://localhost:3000/plugins/%3Cb%3E` | The not-found page; no tag is run | 20 s |
| 13 | Empty | Not applicable: the local stack always publishes built-in packs and skills, so the lists cannot be emptied. | - | - |
| 14 | Error | Open `http://localhost:3000/plugins/qa-no-such-pack` | The not-found page | 20 s |
| 15 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 16 | Offline | Reload | Chrome's page saying the site cannot be reached | 30 s |
| 17 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Refresh | Reload | The same page again | 20 s |
| 19 | Session ends while idle | Open `http://localhost:3000/chat/customize?section=plugins` | A sign-in page: a visitor gets no plugin list of anyone | 30 s |
| 20 | Session ends mid-action | Not applicable: these are pages for a visitor who is not signed in, so there is no session to end. | - | - |

### Pass

The three public pages and a pack page opened for a visitor, linked to each other, and showed no account data.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the address and the window size.

### Reset

1. Close the private window. Set the gate to Normal.

## Flow PLUGINS-LIST-02: The list, the directory and a built-in plugin

Covers: `settings:web/plugins`, `panel:web/plugins-pane`, `panel:web/plugins-list`, `panel:web/plugin-row`, `panel:web/plugins-filter-control`, `panel:web/plugins-directory`, `panel:web/plugins-directory-overview`, `panel:web/directory-panel`, `panel:web/directory-toolbar`, `panel:web/directory-grid`, `panel:web/directory-detail-header`, `panel:web/plugin-detail-view`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: no plugin is installed (`pnpm dev:accounts reset premium`, then look).
- Anchors: the title "Plugins", "Browse plugins" and "Add" at the top right, "Filter your plugins", the chips "All", "Connectors", "Skills".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/plugins` | Settings on "Plugins" with "All" selected and rows under "Active" and "Not active" | 30 s |
| 2 | Click "Add" | A menu with "Upload a plugin", "Create a plugin", "Create a plugin with AGI", "Create a skill with AGI", "Create a skill", "Upload a skill" and "Add a marketplace" | 3 s |
| 3 | Press Escape | The menu is closed | 2 s |
| 4 | Click "Filter your plugins" | The cursor blinks in it | 1 s |
| 5 | Type `Plugin` | Rows whose second line begins with "Plugin" | 3 s |
| 6 | Click "Add" on the first such row | A turning ring ("Working"), then the row has a switch that is on and stands under "Active" | 30 s |
| 7 | Click "Included" under that row, when it shows | The names of the skills and connectors the plugin brings | 3 s |
| 8 | Click that switch | The switch is off and the row moves to "Not active" | 20 s |
| 9 | Click that switch again | It is on again | 20 s |
| 10 | Click the three dots ("More actions for" and the name) on that row | A menu with "Open details" | 2 s |
| 11 | Click "Open details" | The plugin's page: one back arrow (read aloud "Back to the list"), its name, "Installed", "Uninstall", a switch "Enabled" with "Turn this off to keep the plugin installed without using it." and its contents | 30 s |
| 12 | Look for tabs | Those of "Commands", "Skills", "Agents" and "Connectors" that the plugin has; a skill row has its own switch | 5 s |
| 13 | Click "Uninstall" | No question is asked; the page shows "Install" instead of "Installed" | 30 s |
| 14 | Click the back arrow ("Back to the list") | The list | 10 s |
| 15 | Clear "Filter your plugins" | All rows again | 2 s |
| 16 | Click "Browse plugins" | "Browse plugins" with a back arrow, chips "All", "Connectors", "Skills", a box "Search the directory", and blocks such as "Most used", "Plugins", "Connectors", "Skills", each with "Show all" on the three kinds | 30 s |
| 17 | Click "Show all" beside "Plugins" | "All plugins" or grouped plugin cards with "Search plugins" and a "+" button ("Add marketplace") | 20 s |
| 18 | Look at the toolbar | When it shows "Filter by" or "Sort by", each opens a menu with a tick on what is chosen; "Clear filters" shows in the first once something is chosen | 5 s |
| 19 | Type `zzzqa` in "Search plugins" | "No plugins match this search." and "Clear search" | 5 s |
| 20 | Click "Clear search" | The cards are back | 5 s |
| 21 | Look at the foot | When the list is long: "Showing", a number, "of", a total, and "Load more" | 3 s |
| 22 | Open `http://localhost:3000/plugins` | The public plugins page | 30 s |
| 23 | Click "Open plugin settings" at the bottom | Settings on "Plugins" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 25 | Loading | Reload | A turning ring until cards come, never "No plugins match this search." first | 40 s |
| 26 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 27 | Repeated press | Open `http://localhost:3000/settings/plugins` | The list | 30 s |
| 28 | Repeated press | Type the name of a plugin that has "Add" in "Filter your plugins" | The row of that plugin | 3 s |
| 29 | Repeated press | Rapid-click "Add" on the first row | One installed row with a switch; the gate's page lists one request that installs | 30 s |
| 30 | Input limits | Type `<b>😀 مرحبا` in "Filter your plugins" | The characters stand as typed and "Nothing in your list matches that." shows | 3 s |
| 31 | Empty | Look under the box | No other rows and no error | 2 s |
| 32 | Error | Clear "Filter your plugins" | All rows | 2 s |
| 33 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 34 | Error | Click the switch of the installed plugin | A red line under the row; the switch keeps its old position | 20 s |
| 35 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 36 | Offline | Click the switch | A red line under the row; the switch keeps its old position | 30 s |
| 37 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 38 | Error | Click the switch | It changes and the red line is gone | 20 s |
| 39 | Refresh | Reload | The switch is as you left it | 30 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | The first screen is unchanged | 5 s |
| 41 | Session ends while idle | Reload | A sign-in page | 20 s |
| 42 | Session ends mid-action | Set up SIGN-IN premium | Signed in again | 15 s |
| 43 | Session ends mid-action | Open `http://localhost:3000/settings/plugins` | The list, with the plugin still installed | 30 s |
| 44 | Session ends mid-action | Set up SESSION-END | The first tab keeps no half-made change | 60 s |
| 45 | Session ends mid-action | Set up SIGN-IN premium | Signed in; the plugin is as before | 15 s |

### Pass

A built-in plugin was installed, switched off and on, and uninstalled, one request per press, and the directory could be searched.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the requests on the gate's page.

### Reset

1. Uninstall the plugin you added. Set the gate to Normal.

## Flow PLUGINS-SKILL-03: Write, upload and delete a skill

Covers: `settings:web/skills`, `dialog:web/skill-editor`, `dialog:web/upload-file`, `panel:web/skill-detail-view`, `panel:web/skill-file-viewer`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no skill named `qa-skill` or `qa-upload`. Make the file: `mkdir -p ~/agi-qa-files && printf -- '---\nname: qa-upload\ndescription: QA upload test\n---\n\nAnswer with QA.\n' > ~/agi-qa-files/SKILL.md`.
- Anchors: "Plugins" with the chip "Skills" selected; "Add" at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/skills` | The list with "Skills" selected | 30 s |
| 2 | Click "Add" | The menu with "Create a skill" | 3 s |
| 3 | Click "Create a skill" | A dialog "New skill" with "Import a SKILL.md", "Name" (grey "release-notes"), "Description" (grey "What this does and when to use it."), "Instructions" (grey "Step-by-step instructions the model follows when this skill is selected."), "Cancel" and "Create skill" | 5 s |
| 4 | Click "Import a SKILL.md" | The file window (its field is read aloud as "Import a SKILL.md file") | 3 s |
| 5 | Press Escape | The dialog "New skill" again, still empty | 3 s |
| 6 | Click "Create skill" | Red lines "Name is required.", "Description is required." and "Skill instructions are required." | 3 s |
| 7 | Type `qa-skill` in "Name" | The words stand in the field | 2 s |
| 8 | Type `QA skill test` in "Description" | The words stand in the field | 2 s |
| 9 | Type `Answer with QA.` in "Instructions" | The words stand in the field | 2 s |
| 10 | Click "Create skill" | "Saving…", then the dialog closes and the list holds "Qa skill" | 20 s |
| 11 | Click the name "Qa skill" | Its page: one back arrow ("Back to the list"), "Installed", a gear ("Settings Qa skill"), "Try in chat", "Source and access", a file list with "SKILL.md", "Description" and "Delete skill" | 20 s |
| 12 | Click the eye ("Rendered") | The text as paragraphs | 2 s |
| 13 | Click the code button ("Raw") | The text with line numbers | 2 s |
| 14 | Click the gear | The dialog "Edit skill" with the saved text and "Save changes" | 10 s |
| 15 | Click "Cancel" | The dialog closes without a question | 3 s |
| 16 | Click "Delete skill" | "Delete /qa-skill?" with "Cancel" and "Delete" | 3 s |
| 17 | Click "Delete" | The list again, without "Qa skill" | 20 s |
| 18 | Click "Add" | The menu | 3 s |
| 19 | Click "Upload a skill" | A dialog "Upload a skill" with a warning, "Choose file", "No file chosen yet.", "Cancel" and a greyed out "Upload" | 5 s |
| 20 | Click "Choose file" | The file window | 3 s |
| 21 | Choose `SKILL.md` in `agi-qa-files` | The name "SKILL.md" stands under the field and "Upload" is dark | 3 s |
| 22 | Click "Upload" | "Uploading", then "Skill added" with "/qa-upload" and "Done" | 30 s |
| 23 | Click "Done" | The dialog closes and the list holds "Qa upload" | 10 s |
| 24 | Click the name of a skill made by AGI that is installed | Its page with a switch "Enable skill" and "Turn this off to keep it in the catalog without offering it."; leave the switch on | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Input limits | Click "Add" | The menu is open | 2 s |
| 26 | Input limits | Look | The menu is open | 3 s |
| 27 | Input limits | Click "Create a skill" | The empty dialog "New skill" | 5 s |
| 28 | Input limits | Type `Bad Name 😀 <b>` in "Name" | The characters stand as typed; the field takes at most 64 characters | 2 s |
| 29 | Input limits | Click "Create skill" | "Name must be lowercase letters, numbers and hyphens, starting with a letter or number." | 3 s |
| 30 | Session ends mid-action | Set up SESSION-REVOKED | The dialog is still open with your words | 5 s |
| 31 | Session ends mid-action | Clear "Name" | The field is empty | 2 s |
| 32 | Session ends mid-action | Type `qa-revoked` in "Name" | The words stand in the field | 2 s |
| 33 | Session ends mid-action | Type `QA` in "Description" | The word stands in the field | 2 s |
| 34 | Session ends mid-action | Type `QA` in "Instructions" | The word stands in the field | 2 s |
| 35 | Session ends mid-action | Click "Create skill" | A red line in the dialog, your words stay, and no skill is added | 20 s |
| 36 | Session ends while idle | Set up SIGN-IN premium | Signed in again; "qa-revoked" is not in the list | 15 s |
| 37 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 38 | Loading | Open `http://localhost:3000/settings/skills` | A turning ring, then the rows | 60 s |
| 39 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 40 | Repeated press | Click the name "Qa upload" | Its page | 20 s |
| 41 | Repeated press | Rapid-click "Delete skill" | One question "Delete /qa-upload?" | 3 s |
| 42 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 43 | Error | Click "Delete" | "Could not delete this skill. Try again." and the skill stays | 20 s |
| 44 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 45 | Offline | Click "Delete skill" | The question again | 3 s |
| 46 | Offline | Click "Delete" | "Could not delete this skill. Try again." and the skill stays | 30 s |
| 47 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 48 | Refresh | Reload | The skill is still there | 30 s |
| 49 | Empty | Not applicable: built-in skills are always in this list, so it has no empty state on this stack. | - | - |

### Pass

Wrong input was refused with its reason, one skill was written and deleted, one was uploaded, and a failed delete kept the skill.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Delete "Qa upload" and any `qa-skill`. Set the gate to Normal. Delete `~/agi-qa-files/SKILL.md`.

## Flow PLUGINS-OWN-04: Make and upload a plugin

Covers: `dialog:web/create-plugin`, `dialog:web/upload-file`, `dialog:web/add-marketplace`, `panel:web/plugin-detail-view`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/plugins`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no plugin named "QA plugin" or "qa-zip". Make the zip: `mkdir -p ~/agi-qa-files/qa-zip/skills/qa-zipped && cd ~/agi-qa-files/qa-zip && printf -- '---\nname: qa-zipped\ndescription: QA zip test\n---\n\nAnswer with QA.\n' > skills/qa-zipped/SKILL.md && zip -r ../qa-zip.zip skills`.
- Anchors: "Add" at the top right of "Plugins".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Add" | The menu with "Create a plugin" | 3 s |
| 2 | Click "Create a plugin" | A dialog "Create a plugin": "Name" (grey "Release notes"), "Description" (grey "Turns a changelog into release notes."), "Skills" with "Skill name" (grey "draft-release-notes"), "Skill description" (grey "Draft release notes from a changelog."), "Instructions" (grey "Read the changelog and write the notes."), "Add another skill", "Cancel" and a greyed out "Create plugin" | 5 s |
| 3 | Click "Add another skill" | A second skill box, each with "Remove this skill" | 3 s |
| 4 | Click the second "Remove this skill" | One skill box again | 3 s |
| 5 | Type `QA plugin` in "Name" | The words stand in the field | 2 s |
| 6 | Click "Cancel" | A question "Discard unsaved changes?" with "Keep editing" and "Discard" | 3 s |
| 7 | Click "Keep editing" | The dialog, with "QA plugin" still in "Name" | 3 s |
| 8 | Press Escape | The same question | 3 s |
| 9 | Click "Keep editing" | The dialog again | 3 s |
| 10 | Type `QA plugin test` in "Description" | The words stand in the field | 2 s |
| 11 | Type `Bad Name` in "Skill name" | The words stand in the field | 2 s |
| 12 | Type `QA` in "Skill description" | The word stands in the field | 2 s |
| 13 | Type `Answer with QA.` in "Instructions" | "Create plugin" is dark | 2 s |
| 14 | Click "Create plugin" | "Name must be lowercase letters, numbers and hyphens, starting with a letter or number." and the dialog keeps your words | 20 s |
| 15 | Clear "Skill name" | The field is empty | 2 s |
| 16 | Type `qa-made` in "Skill name" | The words stand in the field | 2 s |
| 17 | Click "Create plugin" | "Uploading", then "Plugin created" with "QA plugin", "1 skill is now available in chat." and "Done" | 30 s |
| 18 | Click "Done" | The list holds "QA plugin" | 10 s |
| 19 | Click the name "QA plugin" | Its page with "Not reviewed" marks, "You added this yourself, so it isn't reviewed. Read its files first.", "Edit plugin" and "Submit to the directory" | 20 s |
| 20 | Click "Edit plugin" | The dialog "Edit plugin" with the saved words and "Save changes" | 20 s |
| 21 | Click "Cancel" | It closes without a question | 3 s |
| 22 | Click "Uninstall" | The page shows "Install" | 30 s |
| 23 | Click the back arrow ("Back to the list") | The list | 10 s |
| 24 | Click "Add" | The menu | 3 s |
| 25 | Click "Upload a plugin" | "Upload plugin" with "Choose file", "No file chosen yet." and a greyed out "Upload" | 5 s |
| 26 | Click "Choose file" | The file window | 3 s |
| 27 | Choose `qa-zip.zip` in `agi-qa-files` | The file name stands under the field | 3 s |
| 28 | Click "Upload" | "Uploading", then "Plugin installed" with a name, "1 skill is now available in chat." and "Done". A warning box "This upload could not be fully verified" with "Continue anyway" instead is a FAIL for this file | 30 s |
| 29 | Click "Done" | The list | 10 s |
| 30 | Click "Add" | The menu | 3 s |
| 31 | Click "Add a marketplace" | "Add marketplace" with "Choose where these plugins come from.", "Add from a repository" and "Cancel" | 5 s |
| 32 | Click "Add from a repository" | "Repository url", "Branch or tag (optional)", a warning, "Cancel" and a greyed out "Sync marketplace" | 3 s |
| 33 | Click "Cancel" | The dialog closes; nothing was added | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Input limits | Click "Add" | The menu is open | 2 s |
| 35 | Input limits | Look | The menu is open | 3 s |
| 36 | Input limits | Click "Create a plugin" | The empty dialog | 5 s |
| 37 | Input limits | Type `   ` in "Name" | "Create plugin" stays greyed out | 2 s |
| 38 | Input limits | Clear "Name" | The field is empty | 2 s |
| 39 | Input limits | Type `QA plugin` in "Name" | The words stand in the field | 2 s |
| 40 | Input limits | Type `<b>😀 مرحبا` in "Description" | The characters stand as typed | 2 s |
| 41 | Input limits | Type `qa-made` in "Skill name" | The words stand in the field | 2 s |
| 42 | Input limits | Type `QA` in "Skill description" | The word stands in the field | 2 s |
| 43 | Input limits | Type `QA` in "Instructions" | "Create plugin" is dark | 2 s |
| 44 | Error | Click "Create plugin" | "You already have a plugin named "QA plugin". Open it to edit it, or choose another name." | 20 s |
| 45 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 46 | Offline | Click "Create plugin" | "Could not reach the server." under the fields; your words stay | 30 s |
| 47 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 48 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 49 | Loading | Click "Create plugin" | "Uploading" with a ring; "Cancel" is greyed out; then the same "already have a plugin" words | 40 s |
| 50 | Repeated press | Rapid-click "Create plugin" | One request on the gate's page | 40 s |
| 51 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 52 | Session ends mid-action | Set up SESSION-REVOKED | The dialog still holds your words | 5 s |
| 53 | Session ends mid-action | Click "Create plugin" | A red line under the fields, your words stay, and nothing is made | 20 s |
| 54 | Refresh | Reload | Chrome asks whether to leave the page | 10 s |
| 55 | Session ends while idle | Set up SIGN-IN premium | Signed in again | 15 s |
| 56 | Empty | Open `http://localhost:3000/settings/plugins` | The list with "QA plugin" and "qa-zip" | 30 s |
| 57 | Empty | Click the name "QA plugin" | Its page, with "Delete plugin" and "Deleting removes this plugin and its files for good." at the bottom | 20 s |
| 58 | Empty | Click "Delete plugin" | "Delete QA plugin?" with "The plugin and its files are deleted from your account and cannot be restored. Chats, schedules, agents and projects that mention its skills keep the words, but the skill no longer runs.", "Cancel" and "Delete" | 5 s |
| 59 | Empty | Click "Cancel" | The page is unchanged | 3 s |
| 60 | Empty | Click "Delete plugin" | The question again | 3 s |
| 61 | Repeated press | Rapid-click "Delete" | The list again, without "QA plugin"; the gate's page lists one delete | 20 s |
| 62 | Empty | Click the three dots on the row "qa-zip" | A menu with "Open details" and "Delete plugin" | 3 s |
| 63 | Empty | Click "Delete plugin" | "Delete qa-zip?" | 5 s |
| 64 | Empty | Click "Delete" | No row of your own plugin is left | 20 s |
| 65 | Refresh | Reload | Neither plugin comes back | 30 s |

### Pass

A plugin was written, uploaded and refused with reasons, and nothing typed was thrown away without a question.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Delete "QA plugin" and "qa-zip" if a step failed before doing it. Delete `~/agi-qa-files/qa-zip` and `qa-zip.zip`. Set the gate to Normal.

## Flow PLUGINS-05: Needs more than this Mac

Covers: `panel:web/plugin-detail-view`, `dialog:web/add-marketplace`, `dialog:web/skill-recorder`, `panel:web/directory-manage-view`, `panel:web/directory-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `premium`, window 1280 by 800, gate on Normal.
- State: needs GitHub, a plugin from the public directory, a team workspace, or AGI Desktop with a person who answers the macOS screen recording question.
- Anchors: "Add a marketplace"; "Record a skill" in AGI Desktop.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look for a marketplace sync | BLOCKED: "Sync marketplace" needs GitHub; it shows "Plugins in this marketplace" with "Remove marketplace" and "Done"; with the marketplace chosen in the catalogue, "Remove marketplace" stands beside "Refresh" and asks "Remove marketplace?", naming the plugins that leave and saying those installed from it are uninstalled; "Browse AGI sources" is not offered on the web | 3 s |
| 2 | Look for a directory plugin's page | BLOCKED: "Choose a version", "Switch version", "Customize", "Withdraw", "Submit this version", "Copy install command" then "Copied", "Website", "Commands", "Hooks", "Language servers", "Homepage", "Repository", "Marketplace", "Connect" | 3 s |
| 3 | Look at the sharing part of "Edit skill" | BLOCKED here: "Share with workspace" shows to a workspace manager; use `team-premium` | 3 s |
| 4 | Look for skill files that cannot be shown | BLOCKED: "Download file" and "Copy file contents" need a skill with such a file or a surface that copies | 3 s |
| 5 | Look for recording a skill in AGI Desktop | BLOCKED for an agent: "Record a skill" asks macOS for screen recording; "Cancel", "Open System Settings", then "Done", "Discard", "Review", "Close", "Choose screenshots", pictures read aloud as "Screenshot 1 at 0:05", and "Draft a skill" | 3 s |
| 6 | Look for a table of your own plugins | BLOCKED: closed while connectors are coming soon: "Add custom connector" in the menu and "Finish setup" on a card; the web app shows one list, so "Browse", "Add", "Try again", "Upload plugin", "Upload a skill", "Add from the catalog" and "Reset filters" of that other layout cannot be reached | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 7 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 8 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 9 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 10 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 11 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 12 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 13 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 14 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 15 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was run where the service exists, or written as BLOCKED.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word and the account.

### Reset

1. Nothing was made. Close Settings.
