# Workspace console: models, connectors, code, MCP, plugins and retention

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What a workspace owner sets about models, connections, code, plugins, servers, holds and retention. Usage, billing and keys are in `workspace/console-usage-keys-and-billing.md`, people and policy in `workspace/console-people-and-policy.md`.

## Covers

- `web:/workspace/models`
- `panel:web/workspace-model-policy`
- `web:/workspace/connectors`
- `panel:web/workspace-connector-policy`
- `web:/workspace/code`
- `panel:web/workspace-code-controls`
- `web:/workspace/mcp`
- `panel:web/workspace-mcp-servers`
- `web:/workspace/plugins`
- `panel:web/workspace-plugins`
- `web:/workspace/data`
- `panel:web/workspace-data-controls`
- `panel:web/workspace-domain-retention`

## Flow WORKSPACE-MODELS-01: Which models and providers members may run

Covers: `web:/workspace/models`, `panel:web/workspace-model-policy`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/models`, signed in as `team`, window 1280 by 800, gate on Normal.
- State: no model or provider approved or blocked. Reset puts it back so.
- Anchors: the cards "Providers" and "Models", the box "Filter models", the button "Save model policy".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace/models` | "Loading model policy…", then the two cards, each model with "Available", and "No restriction. Members can use every model." | 30 s |
| 2 | Click "Block" on one provider | Its models read "Blocked", and "Models are restricted. Auto never reaches a blocked model." | 3 s |
| 3 | Click "Approve" on one model of that provider | That model reads "Available" | 3 s |
| 4 | Click "Save model policy" | "Saving…", then the button greyed out | 30 s |
| 5 | Reload | The same choices | 30 s |
| 6 | Click "Block" on the same provider | The provider is no longer blocked | 3 s |
| 7 | Click "Approve" on the same model | No choice is left on it | 3 s |
| 8 | Click "Save model policy" | "No restriction. Members can use every model." | 30 s |
| 9 | Click "Approve" on one model | The others read "Not approved" | 3 s |
| 10 | Click "Approve" on it again | All read "Available" and the save button is greyed out | 3 s |
| 11 | Type `zzz` in "Filter models" | "No model matches “zzz”" | 3 s |
| 12 | Clear "Filter models" | All models | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 14 | Loading | Open `http://localhost:3000/workspace/models` | "Loading model policy…", never a list with every model first | 40 s |
| 15 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 16 | Repeated press | Click "Block" on one provider | "Save model policy" is ready | 3 s |
| 17 | Repeated press | Rapid-click "Save model policy" | One change, and the gate counts one request | 30 s |
| 18 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 19 | Session ends while idle | Click "Block" on one provider | "Save model policy" is ready | 3 s |
| 20 | Session ends while idle | Click "Save model policy" | "Your session has expired. Sign in again to continue." in red and nothing saved | 30 s |
| 21 | Session ends mid-action | Set up SIGN-IN team | Signed in, on the same console page | 60 s |
| 22 | Session ends mid-action | Click "Block" on one provider | "Save model policy" is ready | 3 s |
| 23 | Session ends mid-action | Set up SESSION-END | Your unsaved choice is still shown, or the tab moved to sign-in | 30 s |
| 24 | Session ends mid-action | Click "Save model policy" | Nothing is saved, as a reload after signing in shows | 30 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 26 | Error | Reload | "We could not load your model policy" with "Try again" | 40 s |
| 27 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 28 | Error | Click "Try again" | The page's content | 30 s |
| 29 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 30 | Offline | Click "Block" on one provider | "Save model policy" is ready | 3 s |
| 31 | Offline | Click "Save model policy" | The button reads "Saving…" and nothing is saved | 10 s |
| 32 | Offline | Set up BROWSER-ONLINE | It saves once by itself | 30 s |
| 33 | Refresh | Reload | The saved values, nothing half-chosen | 30 s |
| 34 | Input limits | Type `<b>` in "Filter models" | "No model matches “<b>”", shown as text | 3 s |
| 35 | Empty | Look at a workspace whose catalog is empty | BLOCKED: the local catalog has models | 5 s |
| 36 | Empty | Look for the card "No longer offered" | BLOCKED: it shows only when a saved rule names a retired model or provider; each line has "Remove" (read as "Remove" and the name), and saving works with the line kept or removed | 5 s |

### Pass

A block and an approval changed what the badges said, and only the save made them stick.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the model and provider.

### Reset

1. Remove every choice, save, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow WORKSPACE-CONNECT-01: Connectors, websites, plugin keys and MCP hosts

Covers: `web:/workspace/connectors`, `panel:web/workspace-connector-policy`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/connectors`, signed in as `team`, window 1280 by 800, gate on Normal.
- State: no restriction saved.
- Anchors: "Custom connectors", "MCP server hosts", "Websites", "Plugins", "Catalog connectors" and "Save policy".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace/connectors` | "Loading connector policy…", then the five cards and "No restriction. Members may use any integration or plugin, custom ones included." | 30 s |
| 2 | Click the switch "Allow custom connectors" | The switch is off and "Save policy" is ready | 3 s |
| 3 | Type `mcp.example.com` in "MCP server host" | The host shows in the box | 3 s |
| 4 | Press Return | A chip "mcp.example.com" with a remove x | 3 s |
| 5 | Type `example.com` in "Website" | "Allow site" and "Block site" are ready | 3 s |
| 6 | Click "Allow site" | The site is listed under "Allowed sites" | 3 s |
| 7 | Type `example.org` in "Website" | The buttons are ready | 3 s |
| 8 | Click "Block site" | The site is listed under "Blocked sites" | 3 s |
| 9 | Type `plugin-key` in "Plugin key" | "Approve" and "Block" beside it are ready | 3 s |
| 10 | Click "Approve" beside the plugin key | The key is listed under "Approved plugins" | 3 s |
| 11 | Click the x of `plugin-key` (read as "Remove plugin-key from approved plugins") | "None approved, so every plugin that is not blocked can be installed." | 3 s |
| 12 | Look at a catalog connector | A badge "Available", "Approve", "Block", and "Read-only tools" and "Write tools" lists; "No catalog connectors are configured" when the server has none | 5 s |
| 13 | Choose "Needs approval" in "Write tools" | The list shows it (the lines are "Member decides", "Always allow", "Needs approval", "Blocked"); BLOCKED when there is no catalog connector | 5 s |
| 14 | Click "Save policy" | "Saving…", then "A blocked connector is never offered to the model in chat, schedules or agent runs." | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 16 | Loading | Open `http://localhost:3000/workspace/connectors` | "Loading connector policy…", never empty lists first | 40 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 18 | Repeated press | Click the switch "Allow custom connectors" | "Save policy" is ready | 3 s |
| 19 | Repeated press | Rapid-click "Save policy" | One change, and the gate counts one request | 30 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 21 | Session ends while idle | Click the switch "Allow custom connectors" | "Save policy" is ready | 3 s |
| 22 | Session ends while idle | Click "Save policy" | "Your session has expired. Sign in again to continue." in red and nothing saved | 30 s |
| 23 | Session ends mid-action | Set up SIGN-IN team | Signed in, on the same console page | 60 s |
| 24 | Session ends mid-action | Click the switch "Allow custom connectors" | "Save policy" is ready | 3 s |
| 25 | Session ends mid-action | Set up SESSION-END | Your unsaved choice is still shown, or the tab moved to sign-in | 30 s |
| 26 | Session ends mid-action | Click "Save policy" | Nothing is saved, as a reload after signing in shows | 30 s |
| 27 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 28 | Error | Reload | "We could not load your connector policy" with "Try again" | 40 s |
| 29 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 30 | Error | Click "Try again" | The page's content | 30 s |
| 31 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 32 | Offline | Click the switch "Allow custom connectors" | "Save policy" is ready | 3 s |
| 33 | Offline | Click "Save policy" | The button reads "Saving…" and nothing is saved | 10 s |
| 34 | Offline | Set up BROWSER-ONLINE | It saves once by itself | 30 s |
| 35 | Refresh | Reload | The saved values, nothing half-chosen | 30 s |
| 36 | Input limits | Type `not a host` in "MCP server host" | The words show in the box | 3 s |
| 37 | Input limits | Press Return | "Enter a host name, such as mcp.example.com or *.example.com." and no chip | 3 s |
| 38 | Input limits | Type `notasite` in "Website" | "Allow site" stays greyed out | 3 s |
| 39 | Input limits | Type `Bad Key!` in "Plugin key" | The buttons beside it stay greyed out | 3 s |
| 40 | Empty | Look at the lists with nothing in them | "None allowed, so any site that is not blocked can be read." and "No sites are blocked." | 5 s |

### Pass

Every kind of rule could be added, saved and removed, and bad input was refused in words.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the card and the entry.

### Reset

1. Remove every entry, switch custom connectors on, save, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow WORKSPACE-CODE-01: Code connections and published MCP servers

Covers: `web:/workspace/code`, `panel:web/workspace-code-controls`, `web:/workspace/mcp`, `panel:web/workspace-mcp-servers`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/code`, signed in as `team`, after the workspace policy was saved once.
- State: no published server.
- Anchors: "Code connections" with four switches and "Save Code connections"; "Workspace MCP servers".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace/code` | Four switches "Allow" and their names, two host boxes ("mcp.example.com, *.tools.example.com" and "api.example.com") and a number of days | 30 s |
| 2 | Click one switch off | "Save Code connections" is ready | 3 s |
| 3 | Click "Save Code connections" | "Turn off Code connections for the workspace" naming what stops | 5 s |
| 4 | Click "Turn off" | The switch stays off | 30 s |
| 5 | Click the same switch on | The button is ready | 3 s |
| 6 | Click "Save Code connections" | "Saving…" then the button greyed out, with no question | 30 s |
| 7 | Type `30` in the days box | The button is ready | 3 s |
| 8 | Click "Save Code connections" | A question that says the nightly sweep may permanently delete closed or failed sessions older than 30 days | 5 s |
| 9 | Click "Cancel" | Nothing is saved | 3 s |
| 10 | Open `http://localhost:3000/workspace/mcp` | "Loading workspace MCP servers…", then "This workspace has not published an MCP server yet." and "Add a server" | 30 s |
| 11 | Type `QA server` in "Name members will see" | "Publish" stays greyed out | 3 s |
| 12 | Type `https://mcp.example.com` in "Server URL" | "Publish" is ready | 3 s |
| 13 | Type `test` in "Description" (hint "What it is for (optional)") | The word shows | 3 s |
| 14 | Click "Publish" | "Checking the server…", then a red line that the server could not be published, because nothing answers there | 40 s |
| 15 | Look at a published server | BLOCKED: it needs a real MCP server; the rows "Unpublish", "Publish to everyone" and "Retire" follow | 5 s |
| 16 | Click "Unpublish" | BLOCKED without a server: "Unpublish" the name "?" with "Unpublish for everyone" and "Keep it published" | 5 s |
| 17 | Click "Retire" | BLOCKED without a server: "Retire" the name "?" with "Retire for everyone" and "Keep it published" | 5 s |
| 18 | Click "Publish to everyone" on a draft | BLOCKED without a server: the line reads "Published to everyone" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 20 | Loading | Open `http://localhost:3000/workspace/mcp` | "Loading workspace MCP servers…", never "has not published" first | 40 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 22 | Repeated press | Type `QA server` in "Name members will see" | The name shows | 3 s |
| 23 | Repeated press | Type `https://mcp.example.com` in "Server URL" | "Publish" is ready | 3 s |
| 24 | Repeated press | Rapid-click "Publish" | The gate counts one request | 30 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 26 | Session ends while idle | Click "Publish" | "Your session has expired. Sign in again to continue." in red | 30 s |
| 27 | Session ends mid-action | Set up SIGN-IN team | Signed in | 60 s |
| 28 | Session ends mid-action | Open `http://localhost:3000/workspace/code` | The four switches | 30 s |
| 29 | Session ends mid-action | Click one switch off | The button is ready | 3 s |
| 30 | Session ends mid-action | Set up SESSION-END | The switch is still off or the tab moved to sign-in | 30 s |
| 31 | Session ends mid-action | Click "Save Code connections" | The question, then nothing saved; a reload after signing in shows the old switch | 30 s |
| 32 | Input limits | Type `http://x.test` in "Server URL" | "Publish" greyed out | 3 s |
| 33 | Empty | Look at the server list with none | "This workspace has not published an MCP server yet." | 5 s |
| 34 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 35 | Error | Open `http://localhost:3000/workspace/code` | A red line with "Try again", not an empty page | 40 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 37 | Error | Click "Try again" | The four switches | 30 s |
| 38 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 39 | Offline | Click one switch off | The button is ready | 3 s |
| 40 | Offline | Click "Save Code connections" | The question "Turn off Code connections for the workspace" | 5 s |
| 41 | Offline | Click "Turn off" | "Saving…" and nothing saved | 10 s |
| 42 | Offline | Set up BROWSER-ONLINE | It saves once by itself | 30 s |
| 43 | Refresh | Reload | The saved switches and empty publish fields | 30 s |

### Pass

Turning a connection off and shortening retention asked first, and a server nobody answers was refused.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the switch or the address.

### Reset

1. Switch all four on, clear the days if you set them, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow WORKSPACE-PLUGINS-01: Workspace plugins

Covers: `web:/workspace/plugins`, `panel:web/workspace-plugins`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/plugins`, signed in as `team`, window 1280 by 800.
- State: a zip `qa-skill.zip` with one folder holding a `SKILL.md` (front matter `name: qa-skill`, `description: test`). A role group "QA group" from WORKSPACE-PEOPLE-02 for the group steps.
- Anchors: "Workspace plugins" and "Publish a plugin or a skill".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace/plugins` | "Loading workspace plugins…", then "This workspace has not published a plugin yet." | 30 s |
| 2 | Click "Upload a plugin or skill" | The file window opens ("Plugin zip") | 5 s |
| 3 | Choose `qa-skill.zip` | "Scanning and publishing…", then "Published" and the name, with a row "Version" and "1 skill" | 60 s |
| 4 | Look at the list "Setting for" and the name | "Required", "Installed by default", "Available to install", "Not available", under "For everyone in the workspace" | 5 s |
| 5 | Choose "Required" | The line "On for everyone. Members cannot turn it off." | 20 s |
| 6 | Choose "Not available" | "Hide" the name "from everyone?" with "Hide it" and "Keep it" | 5 s |
| 7 | Click "Keep it" | The list still reads "Required" | 3 s |
| 8 | Choose "Available to install" | "Listed for members to add themselves." | 20 s |
| 9 | Choose "QA group" in "Choose a group" (read as "Group to set ... for") | "Set for group" is ready | 3 s |
| 10 | Choose "Installed by default" in "Setting for that group" | The list shows it | 3 s |
| 11 | Click "Set for group" | A row "QA group" with "Use the workspace setting" | 20 s |
| 12 | Click "Use the workspace setting" | The row is gone | 20 s |
| 13 | Click "Retire" | "Retire" the name "?" with "Retire for everyone" and "Keep it published" | 5 s |
| 14 | Click "Retire for everyone" | The row reads "Retired" and "Publish again" | 20 s |
| 15 | Click "Publish again" | The row is published with its old setting | 20 s |
| 16 | Look for "Publish anyway" | Shown only when the scan finds something, with the findings and "Cancel"; BLOCKED with this zip | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 18 | Loading | Reload | "Loading workspace plugins…", never "has not published" first | 40 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 20 | Repeated press | Click "Retire" | The question | 3 s |
| 21 | Repeated press | Rapid-click "Retire for everyone" | Retired once, one request on the gate | 20 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 23 | Session ends while idle | Click "Publish again" | "Your session has expired. Sign in again to continue." in red | 30 s |
| 24 | Session ends mid-action | Set up SIGN-IN team | Signed in, on the Plugins page | 60 s |
| 25 | Session ends mid-action | Click "Upload a plugin or skill" | The file window | 5 s |
| 26 | Session ends mid-action | Set up SESSION-END | The first tab has no name or has moved to sign-in | 30 s |
| 27 | Session ends mid-action | Choose `qa-skill.zip` | Nothing is published | 30 s |
| 28 | Input limits | Choose `~/agi-qa-files/notes.txt` in the file window | A red line that the file could not be published | 30 s |
| 29 | Empty | Look at the group part when the workspace has no group | "Create a group under Roles to give this plugin a different setting for some members." | 5 s |
| 30 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 31 | Error | Reload | "We could not load this workspace’s plugins" with "Try again" | 40 s |
| 32 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 33 | Error | Click "Try again" | The list | 30 s |
| 34 | Offline | Set up BROWSER-OFFLINE | The list stays | 10 s |
| 35 | Offline | Choose "Installed by default" for everyone | The list is greyed out and nothing changes | 10 s |
| 36 | Offline | Set up BROWSER-ONLINE | The change is saved once by itself | 30 s |
| 37 | Refresh | Reload | The saved settings | 30 s |

### Pass

A plugin was published, set, hidden only after a question, retired and published again.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the plugin name and version.

### Reset

1. Retire the plugin, delete the group, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow WORKSPACE-DATA-01: Legal holds and retention

Covers: `web:/workspace/data`, `panel:web/workspace-data-controls`, `panel:web/workspace-domain-retention`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/workspace/data`, signed in as `team`, window 1280 by 800, gate on Normal.
- State: holds are named "QA hold". Never save an "Enforce" box: it deletes.
- Anchors: "Legal holds", "Retention sweeps", "Retention by data type".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/workspace/data` | "Loading legal holds…", then "No legal holds" and "No sweep has run" | 30 s |
| 2 | Click "policy" in the sweeps card | The Policy page | 20 s |
| 3 | Go back | The Data page | 20 s |
| 4 | Type `QA hold` in "Legal hold name" (hint "Matter name") | "Place hold" is ready | 3 s |
| 5 | Choose "One member" in "Legal hold scope" (first line "Whole workspace") | A list "Held member" appears and "Place hold" greys out | 3 s |
| 6 | Choose `team-member` in "Held member" | "Place hold" is ready | 3 s |
| 7 | Type `test` in "Legal hold reason" (hint "Reason (recorded with the hold)") | The word shows | 3 s |
| 8 | Click "Place hold" | "Placing…", then the hold with "Member" and the name, the date, and "Export records" | 30 s |
| 9 | Click "Export records" (read as "Export records held by QA hold") | A file downloads | 30 s |
| 10 | Click "Release hold" | "Release the hold "QA hold"?" saying the records become eligible for the sweep, with "Keep hold" | 5 s |
| 11 | Click "Keep hold" | The hold stays | 3 s |
| 12 | Click "Release hold" | The same question | 3 s |
| 13 | Click "Release hold" in the question | "Releasing…", then the line shows "Released" with a date | 30 s |
| 14 | Look at one row of "Retention by data type" | The type's name, "Kept until someone deletes it", a box "Enforce", a number of days and "Save" | 5 s |
| 15 | Type `0` after the number of days (read as "Retention days for" the type) | "Save" is ready for a number from 1 to 3650, greyed out outside it | 3 s |
| 16 | Click "Save" | The number stays after the spinner | 30 s |
| 17 | Click the box "Enforce" | "Save" is ready (read as "Enforce retention for" the type) | 3 s |
| 18 | Click "Save" | A question "Delete" the type "older than" the days "?" saying deleted records cannot be recovered; for "Projects" it is "Delete projects unused for" the days "?" | 5 s |
| 19 | Click "Cancel" | Nothing is enforced | 3 s |
| 20 | Click the box "Enforce" off | "Save" is greyed out | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 22 | Loading | Reload | "Loading legal holds…", never "No legal holds" first | 40 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 24 | Repeated press | Type `QA hold 2` in "Legal hold name" | "Place hold" is ready | 3 s |
| 25 | Repeated press | Rapid-click "Place hold" | One hold, one request on the gate | 30 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 27 | Session ends while idle | Click "Release hold" | The question | 3 s |
| 28 | Session ends while idle | Click "Release hold" in the question | "Your session has expired. Sign in again to continue." and the hold stays | 30 s |
| 29 | Session ends mid-action | Set up SIGN-IN team | Signed in, on the Data page | 60 s |
| 30 | Session ends mid-action | Type `QA half` in "Legal hold name" | "Place hold" is ready | 3 s |
| 31 | Session ends mid-action | Set up SESSION-END | The field is still filled or the tab moved to sign-in | 30 s |
| 32 | Session ends mid-action | Click "Place hold" | No "QA half" hold exists after signing in | 30 s |
| 33 | Input limits | Type `   ` in "Legal hold name" | "Place hold" greyed out | 3 s |
| 34 | Input limits | Type `0` in a number of days | That row's "Save" is greyed out | 3 s |
| 35 | Empty | Look at a workspace with no hold | "No legal holds" | 5 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 37 | Error | Reload | "We could not load your legal holds" and "We could not load data retention", each with "Try again" | 40 s |
| 38 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 39 | Error | Click "Try again" on the holds | The holds | 30 s |
| 40 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 41 | Offline | Type `QA offline` in "Legal hold name" | "Place hold" is ready | 3 s |
| 42 | Offline | Click "Place hold" | "Placing…" and no new hold | 10 s |
| 43 | Offline | Set up BROWSER-ONLINE | One hold appears by itself | 30 s |
| 44 | Refresh | Reload | The holds with their state | 30 s |

### Pass

A hold was placed and released only after a question, and no retention was enforced.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the hold name.

### Reset

1. Release every "QA" hold, then set up GATE-NORMAL and BROWSER-ONLINE.
