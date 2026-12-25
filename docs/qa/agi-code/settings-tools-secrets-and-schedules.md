# AGI Code: settings for tools, secrets, scheduled tasks and the browser

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings pages "Tools" (MCP servers), "Secrets", "Scheduled tasks" and "Browser". Reach them with the gear at the bottom left, then the list at the left. Use only made-up servers, accounts and addresses.

## Covers

- `agi-code:/settings/browser`
- `agi-code:/settings/scheduled-tasks`
- `agi-code:/settings/secrets`
- `agi-code:/settings/tools`
- `dialog:agi-code/browser-import-wizard`
- `dialog:agi-code/mcp-server`
- `dialog:agi-code/scheduled-tasks-settings`
- `dialog:agi-code/secrets-settings`
- `dialog:agi-code/tools-settings-panel`
- `dialog:agi-code/use-in-another-app`
- `panel:agi-code/scheduled-task-permission`
- `panel:agi-code/secret-source-input`
- `panel:agi-code/settings-reconnect-notice`

## Set up for this file

Use the shared steps in the README (AGI-START, AGI-PROJECT, AGI-PAUSE, AGI-RESUME, AGI-SECOND, AGI-SIGNOUT, AGI-SIGNIN). "The machine name" is the name this Mac shows under Settings, "Sharing & access".

## Flow CODE-SET-01: Add, check, edit and remove an MCP server

Covers: `agi-code:/settings/tools`, `dialog:agi-code/tools-settings-panel`, `dialog:agi-code/mcp-server`, `dialog:agi-code/use-in-another-app`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app. The gear (Settings) is at the bottom left.
- State: No MCP server was added in AGI Code. AGI-SECOND is done. Never click "Add" under "Found in your agents": those are the real servers of this Mac.
- Anchors: "MCP servers" with "Add server", and "Found in your agents" below it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Tools" | "MCP servers" with "Add server", the words "No MCP servers" and "Add one here, or from the servers your agents use below." | 15 s |
| 3 | Look at "Found in your agents" | "Servers from your agents' own configs. Adding one copies it to AGI Code without changing their files." and then a table or "No MCP servers found". Write which | 15 s |
| 4 | Click "Add server" | A dialog "Add an MCP server" with "Every agent in this environment gets it.", "Name", a choice named "How AGI Code reaches it" with "Command" (selected) and "URL", a field with grey "npx", "Arguments", "Environment variables", the switch "Start with every session", "Cancel" and "Add server" | 5 s |
| 5 | Type `qa` into "Name" | `qa` stands in the field | 2 s |
| 6 | Type `true` into the field with grey "npx" | The grey word is gone and `true` stands there | 2 s |
| 7 | Click "Add argument" | A new empty field with a remove button at its right, and the cursor in it | 3 s |
| 8 | Click the remove button of that field ("Remove argument 1") | The field is gone | 3 s |
| 9 | Click "Add variable" | A row with the fields "Variable name" (grey "API_KEY") and "Value of " and the name (grey "Value"), a ticked box "Secret" and a button "Remove variable" | 3 s |
| 10 | Type `QA_KEY` into the field with grey "API_KEY" | `QA_KEY` stands in the field | 2 s |
| 11 | Click "Add server" in the dialog | Under the row "Enter a value, or remove it." | 3 s |
| 12 | Type `qa-secret` into the field with grey "Value" | Dots, one for each letter | 2 s |
| 13 | Click "Add server" in the dialog | The dialog closes, a toast "Added qa", and a row "qa" with `true`, "Local", a pencil and a trash can | 20 s |
| 14 | Click the pencil ("Edit qa") | A dialog "Edit qa": "Name" is greyed out, there is no "Command" or "URL" choice, the value field is empty with grey "Saved. Type to replace it.", "Secret" is greyed out, and the buttons are "Cancel" and "Save" | 5 s |
| 15 | Click "Cancel" | The dialog closes and the row "qa" is as before | 3 s |
| 16 | Click "Add server" | The dialog "Add an MCP server" with empty fields | 3 s |
| 17 | Type `qaweb` into "Name" | `qaweb` stands in the field | 2 s |
| 18 | Click "URL" | A field "URL" with grey "https://", "Headers" with "Add header", "Client registration" with "Automatic" and "Manual", and "AGI Code registers a client itself when the server signs in with OAuth and allows it." | 3 s |
| 19 | Click "Add header" | A row with the fields "Header name" (grey "Authorization") and "Value of header " and the name (grey "Value"), "Secret" and "Remove header" | 3 s |
| 20 | Click "Remove header" | The row is gone | 3 s |
| 21 | Click "Manual" | "Client ID", "Client secret" (grey "Only if the client has one"), "Issuer, if not the server's own" and "Token endpoint, if not on the issuer's address" | 3 s |
| 22 | Click "Automatic" | The four fields are gone | 3 s |
| 23 | Type `https://qa.invalid/mcp` into "URL" | The address stands in the field | 2 s |
| 24 | Click "Add server" in the dialog | A toast "Added qaweb" and a row "qaweb" with the address, "Unreachable" and "Check again" | 30 s |
| 25 | Click "Check again" ("Check qaweb again") | "Checking…", then "Check again" again and still "Unreachable" | 30 s |
| 26 | Click the trash can of "qaweb" ("Remove qaweb from AGI Code") | "Remove qaweb?" with "AGI Code signs out unless another configuration uses this sign-in.", "Cancel" and "Remove" | 5 s |
| 27 | Click "Remove" | A toast "Removed qaweb" and the row is gone | 10 s |
| 28 | Click the trash can of "qa" ("Remove qa from AGI Code") | "Remove qa?" with "Agents stop getting it from AGI Code.", "Cancel" and "Remove" | 5 s |
| 29 | Click "Remove" | A toast "Removed qa" and "No MCP servers" | 10 s |
| 30 | Click "Sharing & access" | "Clients" with "Use in another app (MCP)" | 10 s |
| 31 | Click "Use in another app (MCP)" | A dialog "Use AGI Code in another app (MCP) · " and the machine name, with "AGI Code is not available in this build." and no app list | 5 s |
| 32 | Press Escape | The dialog closes and "Clients" is still there | 3 s |
| 33 | Click "Tools" | "MCP servers" with "No MCP servers" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 35 | Loading | Reload | Only the start screen with the logo, never "No MCP servers" | 20 s |
| 36 | Loading | Set up AGI-RESUME | "Tools" with "No MCP servers" | 30 s |
| 37 | Repeated press | Click "Add server" | The dialog "Add an MCP server" | 3 s |
| 38 | Repeated press | Type `qa2` into "Name" | `qa2` stands in the field | 2 s |
| 39 | Repeated press | Type `true` into the field with grey "npx" | `true` stands in the field | 2 s |
| 40 | Repeated press | Rapid-click "Add server" in the dialog | The dialog closes and there is exactly one row "qa2" | 20 s |
| 41 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Tools"; no pairing page | 30 s |
| 42 | Session ends while idle | Reload | The page "Pair with this environment" | 20 s |
| 43 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 44 | Session ends mid-action | Click the gear (Settings) | The Settings window | 5 s |
| 45 | Session ends mid-action | Click "Tools" | The row "qa2" | 15 s |
| 46 | Session ends mid-action | Click "Add server" | The dialog "Add an MCP server" | 3 s |
| 47 | Session ends mid-action | Type `half` into "Name" | `half` stands in the field | 2 s |
| 48 | Session ends mid-action | Type `true` into the field with grey "npx" | `true` stands in the field | 2 s |
| 49 | Session ends mid-action | Set up AGI-SIGNOUT | The dialog is still open with your words | 30 s |
| 50 | Session ends mid-action | Click "Add server" in the dialog | The dialog stays and shows a red line under the fields; no toast "Added half" | 30 s |
| 51 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 52 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 53 | Input limits | Click "Tools" | One row "qa2" and no row "half" | 15 s |
| 54 | Input limits | Click "Add server" | The dialog with empty fields | 3 s |
| 55 | Input limits | Click "Add server" in the dialog | "Use lowercase letters, digits, - and _, starting with a letter." under "Name" | 3 s |
| 56 | Input limits | Type `<b> 😀 سلام` into "Name" | The characters show as text and the same red line stays | 2 s |
| 57 | Input limits | Clear "Name" | The field is empty | 2 s |
| 58 | Input limits | Paste 49 letters `a` into "Name" | All 49 stand in the field, and a red line reads "Use at most 48 letters." | 3 s |
| 59 | Input limits | Clear "Name" | The field is empty | 2 s |
| 60 | Input limits | Type `qa2` into "Name" | "AGI Code already has a server with this name." | 2 s |
| 61 | Input limits | Clear "Name" | The field is empty | 2 s |
| 62 | Input limits | Type `qa3` into "Name" | "Enter the command that starts the server." under the command field | 2 s |
| 63 | Input limits | Click "URL" | "Enter the server's URL." | 3 s |
| 64 | Input limits | Type `<b>` into "URL" | "Enter an http:// or https:// URL." | 2 s |
| 65 | Input limits | Click "Cancel" | The dialog closes; only "qa2" is listed | 3 s |
| 66 | Empty | Click the trash can of "qa2" | "Remove qa2?" | 3 s |
| 67 | Empty | Click "Remove" | "No MCP servers" | 10 s |
| 68 | Error | Click "Add server" | The dialog with empty fields | 3 s |
| 69 | Error | Type `qa4` into "Name" | `qa4` stands in the field | 2 s |
| 70 | Error | Type `true` into the field with grey "npx" | `true` stands in the field | 2 s |
| 71 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 72 | Error | Wait 30 seconds | The dialog is still open with your words | 40 s |
| 73 | Error | Click "Add server" in the dialog | A red line in the dialog that ends "is not connected."; no toast "Added qa4" | 20 s |
| 74 | Offline | Click "Cancel" | The dialog closes | 3 s |
| 75 | Offline | Set up AGI-RESUME | "MCP servers" with "No MCP servers": `qa4` was not saved | 30 s |
| 76 | Refresh | Reload | "Tools" with "No MCP servers" | 20 s |

### Pass

A command server and a web server were each added and removed once, the secret was never shown again, and nothing was saved while the server was away.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Never write a key into the report.

### Reset

1. Remove `qa`, `qaweb`, `qa2` and `qa4` if one of them is listed.
2. Close the private window.

## Flow CODE-SET-02: Add, use and remove a secret provider

Covers: `agi-code:/settings/secrets`, `dialog:agi-code/secrets-settings`, `panel:agi-code/secret-source-input`, `panel:agi-code/settings-reconnect-notice`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app.
- State: No secret provider. The account is made up, so nothing is read from 1Password. If macOS or 1Password asks for a password, stop and ask a person. AGI-SECOND is done.
- Anchors: "Secret providers" with "Add provider".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Secrets" | "Secret providers" with "Add provider", "No secret providers configured." and "Add a 1Password account, then pick it as the source of a provider variable." The button reads "Add provider", not "Add agent" | 10 s |
| 3 | Click "Add provider" | A dialog "Add a 1Password provider" with "Name" (grey "Personal"), "Account" (grey "my.1password.com"), "The account shorthand, sign-in address without https://, or ID that op account list shows.", "Cancel" and "Add provider" | 5 s |
| 4 | Type `QA vault` into "Name" | `QA vault` stands in the field | 2 s |
| 5 | Type `qa.example.com` into "Account" | The address stands in the field | 2 s |
| 6 | Click "Add provider" in the dialog | The dialog closes and a row "QA vault" shows "1Password ·" with the account hidden, "Edit" and "Remove" | 10 s |
| 7 | Click the hidden account ("Toggle account visibility") | `qa.example.com` can be read | 3 s |
| 8 | Click the account | It is hidden again | 3 s |
| 9 | Click "Edit" | A dialog "Edit QA vault" with both values filled in, "Cancel" and "Save changes" | 5 s |
| 10 | Click "Cancel" | The row is as before | 3 s |
| 11 | Click "Devices" | The page "Devices" with "Device sources" | 10 s |
| 12 | Click "Add source" | A menu with "Expo Simulators" | 3 s |
| 13 | Choose "Expo Simulators" | A dialog "Add Expo host" with "Expo access token" and, left of its field, a small button for the source | 5 s |
| 14 | Click that small button ("Expo access token source") | A list with "Value" and "QA vault" | 3 s |
| 15 | Choose "QA vault" | The token field shows grey "op://vault/item/field" | 3 s |
| 16 | Type `qa-not-a-reference` into the token field | The words stand in the field | 2 s |
| 17 | Press Tab | "Use a 1Password reference like op://vault/item/field." under the field | 3 s |
| 18 | Clear the token field | The field is empty | 2 s |
| 19 | Type `op://qa/item/field` into the token field | The words stand in the field | 2 s |
| 20 | Press Tab | The red line is gone and a round-arrow button stands right of the field ("Check Expo access token") | 3 s |
| 21 | Click the round-arrow button | A spinner, then a red warning triangle: the made-up account cannot be read. Hovering it shows the reason; write it | 60 s |
| 22 | Click "Cancel" | The dialog closes and no source was added | 3 s |
| 23 | Click "Secrets" | The row "QA vault" | 10 s |
| 24 | Click "Remove" | "Remove QA vault?" with "Nothing reads from QA vault. The secrets themselves are untouched.", "Cancel" and "Remove provider" | 5 s |
| 25 | Click "Cancel" | The row is still there | 3 s |
| 26 | Click "Remove" | The same box | 3 s |
| 27 | Click "Remove provider" | "No secret providers configured." | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 29 | Loading | Reload | Only the start screen with the logo, never "No secret providers configured." | 20 s |
| 30 | Loading | Set up AGI-RESUME | "Secrets" with its empty words | 30 s |
| 31 | Repeated press | Click "Add provider" | The dialog | 3 s |
| 32 | Repeated press | Type `QA vault` into "Name" | `QA vault` stands in the field | 2 s |
| 33 | Repeated press | Type `qa.example.com` into "Account" | The address stands in the field | 2 s |
| 34 | Repeated press | Rapid-click "Add provider" in the dialog | The dialog closes and there is exactly one row "QA vault" | 10 s |
| 35 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Secrets" with its rows and reads "This browser was signed out. Pair it again to change these settings." with "Pair again" | 40 s |
| 36 | Session ends while idle | Reload | The page "Pair with this environment" | 20 s |
| 37 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 38 | Session ends mid-action | Click the gear (Settings) | The Settings window | 5 s |
| 39 | Session ends mid-action | Click "Secrets" | The row "QA vault" | 10 s |
| 40 | Session ends mid-action | Click "Add provider" | The dialog | 3 s |
| 41 | Session ends mid-action | Type `half` into "Name" | `half` stands in the field | 2 s |
| 42 | Session ends mid-action | Set up AGI-SIGNOUT | The dialog stays open with the typed word and says that the machine "is not connected. What you typed stays here; save it once it is back." Its save button is greyed out | 40 s |
| 43 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 44 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 45 | Input limits | Click "Secrets" | One row "QA vault" and no "half" | 10 s |
| 46 | Input limits | Click "Add provider" | The dialog with empty fields | 3 s |
| 47 | Input limits | Click "Add provider" in the dialog | "Enter a name." and "Enter the 1Password account."; "Add provider" is greyed out | 3 s |
| 48 | Input limits | Paste 70 letters `a` into "Name" | The field holds 64 | 3 s |
| 49 | Input limits | Type `qa account` into "Account" | "1Password account must be a shorthand, sign-in address, or ID with no spaces." | 3 s |
| 50 | Input limits | Clear "Account" | "Enter the 1Password account." | 2 s |
| 51 | Input limits | Paste 260 letters `a` into "Account" | The field holds 253 and "Add provider" can be clicked | 3 s |
| 52 | Input limits | Clear "Name" | "Enter a name." | 2 s |
| 53 | Input limits | Type `QA vault` into "Name" | The words stand in the field | 2 s |
| 54 | Input limits | Press Return | "A secret provider with this name exists." | 3 s |
| 55 | Input limits | Clear "Name" | "Enter a name." | 2 s |
| 56 | Input limits | Type `<b> 😀 سلام` into "Name" | The characters show as text and the red line is gone | 3 s |
| 57 | Input limits | Click "Cancel" | No new row | 3 s |
| 58 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 59 | Error | Wait 30 seconds | "Connect an environment to manage the secret providers its provider variables read from." | 40 s |
| 60 | Offline | Look at "Secret providers" | No button "Add provider" and no row | 3 s |
| 61 | Offline | Set up AGI-RESUME | "Add provider" and the row "QA vault" are back | 30 s |
| 62 | Refresh | Reload | The row "QA vault" | 20 s |
| 63 | Empty | Click "Remove" | "Remove QA vault?" | 3 s |
| 64 | Empty | Click "Remove provider" | "No secret providers configured." | 10 s |

### Pass

A provider was added once, offered as a source, refused a wrong reference, and was removed after the question. Nothing was read from 1Password.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Never write a key or a real account into the report.

### Reset

1. Remove "QA vault" if it is listed.
2. Close the private window.

## Flow CODE-SET-03: Make a scheduled task, run it and delete it

Covers: `agi-code:/settings/scheduled-tasks`, `dialog:agi-code/scheduled-tasks-settings`, `panel:agi-code/scheduled-task-permission`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app.
- State: AGI-PROJECT is done and one message was sent in project "code", so the folder is trusted. No scheduled task. Use only the project "code": a task runs with nobody watching. AGI-SECOND is done.
- Anchors: "Scheduled tasks" with "New task".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Scheduled tasks" | "No scheduled tasks yet", "A task runs a prompt on a schedule, in a project checkout or a new worktree, and shows up in the sidebar as a thread when it runs.", "Start from an example" with three tiles and "How a run works" | 15 s |
| 3 | Click "Use template" under "Watch flaky tests" | A dialog "New task" with "Watch flaky tests" as "Name", "Rerun the flaky suite and report tests that failed twice." as "Prompt", "Every interval" selected and "Run every" 360 "minutes" | 5 s |
| 4 | Click "Cancel" | The dialog closes and there is still no task | 3 s |
| 5 | Click "New task" | A dialog with "Runs on", "Name" (grey "e.g. Check for Sentry issues"), "Destination" ("New thread each run"), "Project", "Workspace", "Base branch", "Prompt" (grey "What should the agent do each time this runs?"), "Model", "Permission" reading "Ask first", "Schedule" (its choice is named "Schedule type"), "Enabled", "Cancel" and "Create task" | 5 s |
| 6 | Look under "Permission" | "Ask first" is chosen, with "A run that needs an answer waits for you and is marked as waiting in the list." | 3 s |
| 7 | Click the list "Permission" | "Plan", "Ask first" and "Edit and run", each with a line that says what it does | 3 s |
| 8 | Choose "Edit and run" | The line under it reads "Runs do what this allows without asking, also when nobody is there to watch." | 3 s |
| 9 | Click the list "Permission" | The same choices | 3 s |
| 10 | Choose "Ask first" | "A run that needs an answer waits for you and is marked as waiting in the list." | 3 s |
| 11 | Click "Create task" | A toast "Scheduled task is incomplete" with "Add a title, prompt, project, and model." and the dialog stays | 5 s |
| 12 | Click "Destination" | "New thread each run", "One thread, continuing the conversation" and "One thread, fresh session each run" | 3 s |
| 13 | Choose "One thread, continuing the conversation" | A second button for the thread, and "Deleting the thread also deletes this task." | 3 s |
| 14 | Click that thread button ("Destination thread") | A list with a box "Search threads" (grey "Search all threads...") | 3 s |
| 15 | Type `zzzz` into "Search threads" | "No threads found." | 5 s |
| 16 | Press Escape | The list closes | 3 s |
| 17 | Click "Destination" | The three choices | 3 s |
| 18 | Choose "New thread each run" | The thread button is gone | 3 s |
| 19 | Click "Workspace" | "Create a new worktree", "Use the project checkout" and "Use a specific checkout" | 3 s |
| 20 | Choose "Use a specific checkout" | A field "Checkout path" with grey "/path/to/checkout" | 3 s |
| 21 | Click "Workspace" | The three choices | 3 s |
| 22 | Choose "Create a new worktree" | "Base branch" is back | 3 s |
| 23 | Type `QA task` into "Name" | `QA task` stands in the field | 2 s |
| 24 | Type `QA short` into "Prompt" | `QA short` stands in the field | 2 s |
| 25 | Click "Every interval" | "Run every" with 15 and "minutes" | 3 s |
| 26 | Clear "Run every" | The field is empty | 2 s |
| 27 | Type `0` into "Run every" | `0` stands in the field | 2 s |
| 28 | Click "Create task" | A toast "Invalid interval" with "Enter an interval of at least one minute." | 5 s |
| 29 | Click "At a time" | "Run at" 09:00 and "Days to run" with Mo, Tu, We, Th and Fr selected | 3 s |
| 30 | Look at "Gate script" | Grey `test -n "$(git status --porcelain)"` and "Runs before each scheduled run. The agent starts only if it exits 0." | 3 s |
| 31 | Click "Once" | A field "Run on" with a date and a full hour | 3 s |
| 32 | Click "On webhook" | "The URL appears after you save.", "Skip requests older than" (grey "Run every request"), "Duplicate request key", "Coalesce key", "Coalesce window" (grey "120"), "Require signature" and "Filters" with "Add filter" | 3 s |
| 33 | Click "Add filter" | A row with grey "body.action", a test, a value field and a button "Remove filter 1" | 3 s |
| 34 | Click the test of the row (it reads "equals") | "equals", "does not equal", "is one of", "starts with" and "exists" | 3 s |
| 35 | Choose "is one of" | The value field ("Filter 1 value") has grey "opened, reopened" in place of "opened", and the path field ("Filter 1 path") is unchanged | 3 s |
| 36 | Click "Remove filter 1" | The row is gone | 3 s |
| 37 | Click "Require signature" | "Header" with `x-hub-signature-256`, "Prefix" with `sha256=`, "Encoding" with `hex` and "Secret" with grey "Shared secret" | 3 s |
| 38 | Clear "Prefix" | Grey "None" | 2 s |
| 39 | Click "Create task" | A toast "Signing secret is required" with "Enter the signature header and secret." | 5 s |
| 40 | Click "Require signature" | The four fields are gone | 3 s |
| 41 | Click "At a time" | "Run at" and "Days to run" again | 3 s |
| 42 | Click "Create task" | The dialog closes and a row "QA task" shows `QA short` and "Next run " with a time | 10 s |
| 43 | Click the switch "Enable QA task" | The switch is off and the row says "Paused" | 5 s |
| 44 | Click the switch "Enable QA task" | The switch is on and "Next run " is back | 5 s |
| 45 | Click the three dots ("Actions for QA task") | "Edit", "Run now" and "Delete" | 3 s |
| 46 | Click "Run now" | The row gets a mark "Succeeded" (first "Queued" or "Running") | 90 s |
| 47 | Press Escape | Settings closes and the sidebar shows a new thread under "code" | 5 s |
| 48 | Click that thread | `QA short` with its answer, and under the message box a branch name that starts with "agi/" | 30 s |
| 49 | Click the gear (Settings) | The Settings window | 5 s |
| 50 | Click "Scheduled tasks" | The row "QA task" | 10 s |
| 51 | Click the three dots ("Actions for QA task") | The menu | 3 s |
| 52 | Click "Edit" | A dialog "Edit task" with the values you saved and "Save task" | 5 s |
| 53 | Look under "Permission" | "Ask first", as saved | 3 s |
| 54 | Click the list "Permission" | "Plan", "Ask first" and "Edit and run" | 3 s |
| 55 | Choose "Edit and run" | The line under it reads "Runs do what this allows without asking, also when nobody is there to watch." | 3 s |
| 56 | Click "Save task" | A box "Let this task work with “Edit and run”?" that says "It runs when nobody is there to watch", with "Cancel" and "Confirm" | 5 s |
| 57 | Click "Cancel" | The box goes, the dialog stays and nothing is saved | 3 s |
| 58 | Click the list "Permission" | The same choices | 3 s |
| 59 | Choose "Ask first" | "A run that needs an answer waits for you and is marked as waiting in the list." | 3 s |
| 60 | Click "On webhook" | "The URL appears after you save." | 3 s |
| 61 | Click "Require signature" | "Header", "Prefix", "Encoding" and "Secret" | 3 s |
| 62 | Type `qa-secret` into "Secret" | Dots, one for each letter | 2 s |
| 63 | Click "Save task" | The row says "Listening" | 10 s |
| 64 | Click the three dots ("Actions for QA task") | "Edit", "Deliveries" and "Delete"; no "Run now" | 3 s |
| 65 | Click "Deliveries" | A dialog with "Recent requests to this task's webhook URL.", "No requests yet.", "Refresh" and "Done" | 10 s |
| 66 | Click "Done" | The dialog closes | 3 s |
| 67 | Click the three dots ("Actions for QA task") | The menu | 3 s |
| 68 | Click "Edit" | A field "Webhook URL" with "Copy" and "Rotate", and an empty "Secret" with grey "Unchanged" | 5 s |
| 69 | Click "Copy" | The button reads "Copied" | 3 s |
| 70 | Click "Rotate" | A box "Rotate this webhook URL?" with "The current URL stops working.", "Cancel" and "Confirm" | 5 s |
| 71 | Click "Cancel" | The box closes and the address is unchanged | 3 s |
| 72 | Click "Cancel" | The task dialog closes | 3 s |
| 73 | Click the three dots ("Actions for QA task") | The menu | 3 s |
| 74 | Click "Delete" | A box "Delete "QA task"?" with "This cannot be undone.", "Cancel" and "Confirm" | 5 s |
| 75 | Click "Cancel" | The row is still there | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 76 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 77 | Loading | Reload | Only the start screen with the logo, never "No scheduled tasks yet" | 20 s |
| 78 | Loading | Set up AGI-RESUME | The row "QA task" | 30 s |
| 79 | Repeated press | Click "New task" | The dialog "New task" | 3 s |
| 80 | Repeated press | Type `QA two` into "Name" | `QA two` stands in the field | 2 s |
| 81 | Repeated press | Type `QA short` into "Prompt" | `QA short` stands in the field | 2 s |
| 82 | Repeated press | Rapid-click "Create task" | The dialog closes and there is exactly one row "QA two" | 15 s |
| 83 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Scheduled tasks" and reads "Environment disconnected" and "Reconnect " with the machine name and " to view its scheduled tasks."; no rows | 40 s |
| 84 | Session ends while idle | Reload | The page "Pair with this environment" | 20 s |
| 85 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 86 | Session ends mid-action | Click the gear (Settings) | The Settings window | 5 s |
| 87 | Session ends mid-action | Click "Scheduled tasks" | The rows "QA task" and "QA two" | 15 s |
| 88 | Session ends mid-action | Click "New task" | The dialog "New task" | 3 s |
| 89 | Session ends mid-action | Type `half` into "Name" | `half` stands in the field | 2 s |
| 90 | Session ends mid-action | Set up AGI-SIGNOUT | The dialog stays with `half`, says "Reconnect this environment before saving." and "Create task" is greyed out | 40 s |
| 91 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 92 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 93 | Input limits | Click "Scheduled tasks" | Two rows and no "half" | 15 s |
| 94 | Input limits | Click "New task" | The dialog | 3 s |
| 95 | Input limits | Type three spaces into "Name" | The field looks empty | 2 s |
| 96 | Input limits | Type `<b> 😀 سلام` into "Prompt" | The characters show as text | 2 s |
| 97 | Input limits | Click "Create task" | "Scheduled task is incomplete": spaces are not a name | 5 s |
| 98 | Input limits | Clear "Name" | The field is empty | 2 s |
| 99 | Input limits | Paste 500 letters `a` into "Name" | All stand in the field: there is no limit | 3 s |
| 100 | Input limits | Click "Create task" | The dialog closes and a third row appears; its long name stays inside the page | 10 s |
| 101 | Error | Click "New task" | The dialog | 3 s |
| 102 | Error | Type `QA error` into "Name" | The words stand in the field | 2 s |
| 103 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 104 | Error | Wait 30 seconds | "Reconnect this environment before saving." and "Create task" is greyed out; your words stay | 40 s |
| 105 | Offline | Click "Cancel" | The page reads "Environment disconnected" | 5 s |
| 106 | Offline | Set up AGI-RESUME | The three rows; no "QA error" | 30 s |
| 107 | Refresh | Reload | The same three rows with their switches as before | 20 s |
| 108 | Empty | Click the three dots of the long name | The menu | 3 s |
| 109 | Empty | Click "Delete" | "This cannot be undone." | 3 s |
| 110 | Empty | Click "Confirm" | The row is gone | 10 s |
| 111 | Empty | Click the three dots ("Actions for QA two") | The menu | 3 s |
| 112 | Empty | Click "Delete" | "Delete "QA two"?" | 3 s |
| 113 | Empty | Click "Confirm" | The row is gone | 10 s |
| 114 | Empty | Click the three dots ("Actions for QA task") | The menu | 3 s |
| 115 | Empty | Click "Delete" | "Delete "QA task"?" | 3 s |
| 116 | Empty | Click "Confirm" | "No scheduled tasks yet" | 10 s |

### Pass

A task was saved once, ran once on "Run now", and was deleted only after "Confirm". A half-made task was never saved.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the task's row. Do not write a webhook address into the report.

### Reset

1. Delete every task you made.
2. Delete the thread that "Run now" made.
3. Close the private window.

## Flow CODE-SET-04: Browser settings in a web browser

Covers: `agi-code:/settings/browser`, `dialog:agi-code/browser-import-wizard`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app.
- State: This is AGI Code in Chrome, not the desktop app. AGI-SECOND is done.
- Anchors: "Agent access", "Browsing" and "Recordings".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Browser" | "Agent access" with the switch "Agent browser access" on; "Browsing" with "Only available in the desktop app." and greyed rows; "Search engine" reading "DuckDuckGo"; "Advanced"; "Recordings" greyed | 10 s |
| 3 | Look for a way to import cookies | No import button can be clicked: importing needs the desktop app | 3 s |
| 4 | Click the switch "Agent browser access" | The switch is off and a reset button appears by the title | 10 s |
| 5 | Click the reset button ("Reset default browser access to default") | The switch is on and the button is gone | 10 s |
| 6 | Click "Search engine" | "DuckDuckGo", "Google", "Bing", "Brave Search", "Kagi", "Ecosia" and "Custom" | 3 s |
| 7 | Choose "Custom" | A row "Custom search URL" with "Use %s where the search terms go.", grey "https://example.com/search?q=%s" and "Enter an http or https URL containing %s. Searches use DuckDuckGo until then." | 5 s |
| 8 | Type `https://qa.invalid/?q=%s` into "Custom search URL" | The address stands in the field | 2 s |
| 9 | Press Return | The line "Enter an http or https URL containing %s." is gone | 5 s |
| 10 | Click "Advanced" | "Default browser viewport", "Default browser zoom" and "Default browser appearance", greyed under "Only available in the desktop app." | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 12 | Loading | Reload | Only the start screen with the logo | 20 s |
| 13 | Loading | Set up AGI-RESUME | The page "Browser" with "Custom" kept | 30 s |
| 14 | Repeated press | Rapid-click the switch "Agent browser access" | Five presses from on leave it off | 10 s |
| 15 | Repeated press | Click the switch "Agent browser access" | The switch is on | 10 s |
| 16 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Browser" and the switch is greyed out | 40 s |
| 17 | Session ends while idle | Hover the switch "Agent browser access" | "Reconnect the selected environment to change this setting." | 3 s |
| 18 | Session ends mid-action | Clear "Custom search URL" | The field is empty: this value is kept in this browser, not on the server | 3 s |
| 19 | Session ends mid-action | Press Return | "Enter an http or https URL containing %s. Searches use DuckDuckGo until then." | 3 s |
| 20 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 21 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 22 | Input limits | Click "Browser" | "Custom" with an empty address, the switch on | 10 s |
| 23 | Input limits | Type `<b> 😀 سلام` into "Custom search URL" | The characters show as text | 2 s |
| 24 | Input limits | Press Return | The "Enter an http or https URL" line stays | 3 s |
| 25 | Input limits | Clear "Custom search URL" | The field is empty | 2 s |
| 26 | Input limits | Paste 2100 letters `a` | The field holds 2048 | 3 s |
| 27 | Empty | Click the reset button ("Reset search engine to default") | "DuckDuckGo" and no "Custom search URL" row | 3 s |
| 28 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 29 | Error | Wait 30 seconds | The switch "Agent browser access" is greyed out | 40 s |
| 30 | Offline | Click "Search engine" | The list still opens: this setting is kept in this browser | 3 s |
| 31 | Offline | Press Escape | The list closes | 3 s |
| 32 | Offline | Set up AGI-RESUME | The switch can be clicked | 30 s |
| 33 | Refresh | Reload | "DuckDuckGo" and the switch on | 20 s |

### Pass

The page offered in a browser only what works there, and both settings were put back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited.

### Reset

1. "Search engine" is "DuckDuckGo" and "Agent browser access" is on.
2. Close the private window.

## Needs more than this Mac

These cannot be produced by the steps above. When one shows, write where. Never import real cookies and never sign in to a real service.

- The desktop app, importing cookies: "Quit " a browser " to import" with "I’ve quit it", "Let AGI Code read " a browser "’s cookies" with "Continue", "Import from " a browser with "New profile" ("Created for these cookies"), "Existing profile", "Import", "Importing…", "Done", "Couldn’t import from " a browser with "Try again" and "Close".
- An MCP server with a real sign-in: "Signed in", "Needs sign-in", "Sign in" ("Sign in to " and the server), "Sign out" ("Sign out of " and the server), "Signing out…", "Turned off", "Turn on" ("Turn " the server " back on for agents in AGI Code"), "Add" ("Add " the server " to AGI Code"), "Added".
- A server that an agent failed to start, or a remembered tool approval: "Needs attention", "Open thread", "Failed to start in ", "Revoke" ("Revoke approval for " and the tool), "Reset all".
- A list that could not be read: "Couldn't check your MCP servers" or "Couldn't read your agents' configs", each with "Try again".
- A cloud build, after "Use in another app (MCP)": "Which app?", "Something else…", "What can the app do?", "Back", "Next", "Done", "Sign in to AGI Code", "Turn on", "Connecting…", "Manage tunnels", "Check again", "Set up another way", "Back to commands", "Back to one click", "Get code", "Getting code…", "New code", "Manage access", "Copy " buttons and " help" links.
- A real 1Password account: a green tick with " resolved" after the check, " failed: " with the reason, "Secret resolved", "Checking the secret".
