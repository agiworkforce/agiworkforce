# AGI Code: settings for maintenance, diagnostics, storage cleanup, licenses and about

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings pages "Maintenance", "Diagnostics", "About" and the open source licenses. Controls of the desktop app are in the last section.

## Covers

- `agi-code:/settings/about`
- `agi-code:/settings/diagnostics`
- `agi-code:/settings/maintenance`
- `agi-code:/settings/open-source-licenses`
- `agi-code:/settings/storage`
- `dialog:agi-code/background-activity-settings`
- `panel:agi-code/about-version-title`
- `panel:agi-code/cli-command-settings-row`
- `panel:agi-code/diagnostics-settings`
- `panel:agi-code/notification-settings`
- `panel:agi-code/open-source-licenses`
- `panel:agi-code/process-signal-actions`
- `panel:agi-code/resource-telemetry-diagnostics`
- `panel:agi-code/storage-settings`
- `panel:agi-code/telemetry-export-settings`

## Set up for this file

Use the shared steps in the README (AGI-START, AGI-PAUSE, AGI-RESUME, AGI-SECOND, AGI-SIGNOUT, AGI-SIGNIN).

## Flow CODE-SDIA-01: Set updates, background activity and cleanup on Maintenance

Covers: `agi-code:/settings/maintenance`, `agi-code:/settings/storage`, `panel:agi-code/storage-settings`, `dialog:agi-code/background-activity-settings`, `panel:agi-code/notification-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app, window 1280 by 800.
- State: Every row on Maintenance has its first value and every cleanup rule is off. AGI-SECOND is done. Never press Return or Tab in a day box unless the step says so: saving an age can delete old files.
- Anchors: "Updates", "Background activity", "Artifacts and logs" and "Cleanup".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Maintenance" | "Updates" with "Agent update checks" and "Continue threads after restarts", then "Background activity", "Artifacts and logs", "Cleanup" and "Diagnostics" | 10 s |
| 3 | Click the switch "Check agent versions" | It is off and a reset button appears by the row | 5 s |
| 4 | Click the reset button ("Reset provider update checks to default") | The switch is on and the reset button is gone | 5 s |
| 5 | Click the switch "Continue threads after restarts" | It changes and a reset button appears | 5 s |
| 6 | Click the reset button ("Reset continue threads after restarts to default") | The switch is as before | 5 s |
| 7 | Click the switch "Keep awake while agents work" | It is off. The row says "Closing a laptop lid still puts it to sleep." | 5 s |
| 8 | Click the reset button ("Reset keep awake while agents work to default") | The switch is on | 5 s |
| 9 | Click the list "Background activity profile" | "Balanced", "Performance", "Battery saver" and "Advanced" | 3 s |
| 10 | Choose "Battery saver" | The row says "Also pauses background probes when the host or client is on battery." | 5 s |
| 11 | Click the list "Background activity profile" | The four choices | 3 s |
| 12 | Choose "Advanced" | A box "Background Activity" with "Shared policy", "Git fetch interval in seconds", "Agent health interval", "Host power monitor", "Idle host monitor" and the switches "Pause when host is locked", "Pause on host low power", "Pause on client low power" and "Pause on battery" | 5 s |
| 13 | Click the switch "Pause on battery" | It changes | 3 s |
| 14 | Click "Done" | The box closes; the list reads "Advanced" and the row says "Uses custom intervals. Shared policy: " | 5 s |
| 15 | Click the sliders button ("Configure advanced background activity") | The box again | 3 s |
| 16 | Click "Reset all" | The values of "Balanced" | 5 s |
| 17 | Click "Done" | The box closes and the list reads "Balanced" | 5 s |
| 18 | Scroll to "Artifacts and logs" | "Delete old browser artifacts" and "Delete old rotated logs", both "Off" | 3 s |
| 19 | Click the switch "Delete old rotated logs" | A number box in days opens ("Delete old rotated logs in days") with minus and plus | 5 s |
| 20 | Press Escape | The box closes, the row says "Off" and Settings stays open | 3 s |
| 21 | Click the switch "Delete old browser artifacts" | A number box in days | 5 s |
| 22 | Press Escape | "Off" again | 3 s |
| 23 | Scroll to "Cleanup" | "Turn on a cleanup rule to use this." and a greyed "Delete now" | 3 s |
| 24 | Click "Worktrees" | "Worktree location" (grey "Default") and "Cleanup" with "Delete worktrees with deleted threads", "Delete merged worktrees", "Delete inactive worktrees", "Delete worktrees of done threads" and "Delete unchanged worktrees". Do not turn any on | 10 s |
| 25 | Click "Maintenance" | The page "Maintenance" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 27 | Loading | Reload | Only the start screen with the logo, never a page with every switch off | 20 s |
| 28 | Loading | Set up AGI-RESUME | "Maintenance" with its values | 30 s |
| 29 | Repeated press | Rapid-click the switch "Keep awake while agents work" | Five presses from on leave it off | 10 s |
| 30 | Repeated press | Click the switch "Keep awake while agents work" | It is on | 5 s |
| 31 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Maintenance" and the rows are greyed out | 40 s |
| 32 | Session ends while idle | Hover the switch "Keep awake while agents work" | "Reconnect the selected environment to change this setting." | 3 s |
| 33 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 34 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 35 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 36 | Input limits | Click "Maintenance" | The saved values | 10 s |
| 37 | Input limits | Click the switch "Delete old rotated logs" | A number box in days | 5 s |
| 38 | Input limits | Type `<b> 😀 سلام` | The box takes no letters | 3 s |
| 39 | Input limits | Type `99999` | The digits stand in the box | 2 s |
| 40 | Input limits | Press Tab | The box holds 3650, the longest age | 5 s |
| 41 | Input limits | Click the switch "Delete old rotated logs" | The row says "Off" again | 5 s |
| 42 | Empty | Look at "Cleanup" | "Turn on a cleanup rule to use this." and nothing was deleted | 3 s |
| 43 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 44 | Error | Wait 30 seconds | The rows are greyed out | 40 s |
| 45 | Offline | Click the switch "Keep awake while agents work" | It does not move | 3 s |
| 46 | Offline | Set up AGI-RESUME | The rows can be used again | 30 s |
| 47 | Refresh | Reload | Every value as at step 36, and both delete rows "Off" | 30 s |

### Pass

Each setting was saved and put back, no cleanup rule was left on and nothing was deleted.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the row and its value.

### Reset

1. "Background activity" is "Balanced", both delete rows are "Off" and each switch has its first value.
2. Close the private window.

## Flow CODE-SDIA-02: Read processes, traces and logs on Diagnostics

Covers: `agi-code:/settings/diagnostics`, `panel:agi-code/diagnostics-settings`, `panel:agi-code/resource-telemetry-diagnostics`, `panel:agi-code/process-signal-actions`, `panel:agi-code/telemetry-export-settings`, `panel:agi-code/notification-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app, window 1280 by 800.
- State: One thread has just answered `QA short`. Send no signal to any process: always click "Cancel" in the box. AGI-SECOND is done.
- Anchors: the headings "Live Processes" and "Trace Diagnostics".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Maintenance" | "Diagnostics" near the end with "Inspect processes, resource use, and logs on this environment." | 10 s |
| 3 | Click "View diagnostics" | The page "Diagnostics" with "Live Processes", "Resource History" and "Trace Diagnostics" | 15 s |
| 4 | Look at "Live Processes" | "Child Processes", "CPU", "Memory", "Server PID" and either a table ("Name", "CPU", "Memory", "Command", "PID", "Type", "Kill") or "No live descendant processes found." Write which | 30 s |
| 5 | Click the arrow of a process that has one ("Expand " and its name) | Rows under it, and the arrow is now "Collapse " | 3 s |
| 6 | Click the round arrow ("Refresh process diagnostics") | "Checked" with a time | 10 s |
| 7 | Click the small mark beside "CPU" ("CPU details") | "Total CPU across live child processes of the current server process." | 3 s |
| 8 | Click "KILL" on one row ("Send SIGKILL") | A box "Send SIGKILL to process " with its number and "This cannot be handled by the process.", with "Cancel" and "Confirm" | 5 s |
| 9 | Click "Cancel" | The process is still listed | 5 s |
| 10 | Look at the same row | A second word "INT" ("Send SIGINT"). Do not click it: it asks nothing first | 3 s |
| 11 | Look at "Resource History" | "CPU Time", "Samples", "Interval", "Processes" and period buttons ("Process history period"; the desktop app calls them "Resource history period") | 30 s |
| 12 | Click another period button | That button is selected | 5 s |
| 13 | Click the round arrow of "Resource History" ("Refresh resource history") | The arrow spins and stops | 10 s |
| 14 | Look at "Trace Diagnostics" | "Spans", "Failures", "Slow Spans", "Parse Errors", then "Latest Failures", "Most Common Failures", "Slowest Spans", "Span Logs" and "Top Span Names" | 30 s |
| 15 | Click the round arrow ("Refresh trace diagnostics") | The arrow spins and stops | 20 s |
| 16 | Click the copy button of a trace ID in "Slowest Spans" ("Copy trace ID") | The button is now "Copied trace ID" | 3 s |
| 17 | Click the folder button ("Open logs folder") | The logs folder opens in an app of this Mac, or "Unable to open logs folder." Write which | 10 s |
| 18 | Scroll to "OpenTelemetry export" | "Traces endpoint", "Metrics endpoint" and "Logs endpoint", each "Off" with grey "http://localhost:4318/v1/" and its kind, and greyed "Discard" and "Save" | 3 s |
| 19 | Type `http://localhost:4318/v1/traces` into "Traces endpoint" | "Discard" and "Save" can be clicked | 2 s |
| 20 | Click "Test" beside that field | "Checking…", then "Unreachable", because nothing listens there | 30 s |
| 21 | Click "Discard" | The field is empty and reads "Off" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 23 | Loading | Reload | Only the start screen with the logo, never "No live descendant processes found." | 20 s |
| 24 | Loading | Set up AGI-RESUME | "Diagnostics" with numbers | 60 s |
| 25 | Repeated press | Rapid-click "Refresh process diagnostics" | One table; the button waits while it spins | 20 s |
| 26 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Diagnostics"; no pairing page | 30 s |
| 27 | Session ends while idle | Click "Refresh trace diagnostics" | No new time and no new numbers | 15 s |
| 28 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 29 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 30 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 31 | Input limits | Click "Maintenance" | The "Diagnostics" row | 10 s |
| 32 | Input limits | Click "View diagnostics" | The page, every endpoint "Off" | 15 s |
| 33 | Input limits | Type `abc` into "Traces endpoint" | "Test" is greyed out | 3 s |
| 34 | Input limits | Click "Save" | Chrome's bubble at the field, with "Enter an HTTP or HTTPS endpoint, or leave empty to disable export."; nothing is saved | 3 s |
| 35 | Input limits | Clear "Traces endpoint" | The row reads "Off" again | 2 s |
| 36 | Input limits | Type `<b> 😀 سلام` | The characters show as text and "Test" is greyed out | 3 s |
| 37 | Input limits | Click "Discard" | The field is empty | 3 s |
| 38 | Empty | Look at "Latest Failures" | "No failed spans found." if "Failures" is 0; write the number | 10 s |
| 39 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 40 | Error | Wait 30 seconds | The endpoint fields are greyed out | 40 s |
| 41 | Offline | Click "Refresh process diagnostics" | No new numbers | 10 s |
| 42 | Offline | Set up AGI-RESUME | The fields can be used again | 30 s |
| 43 | Refresh | Reload | "Diagnostics" with every endpoint "Off" | 30 s |

### Pass

The numbers came from this Mac, "KILL" asked first, and no export was saved.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the process table and any error.

### Reset

1. Every endpoint is "Off".
2. Close the private window.

## Flow CODE-SDIA-03: Read About and the open source licenses

Covers: `agi-code:/settings/about`, `agi-code:/settings/open-source-licenses`, `panel:agi-code/about-version-title`, `panel:agi-code/open-source-licenses`, `panel:agi-code/cli-command-settings-row`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app, window 1280 by 800.
- State: Do not open any page on agiworkforce.com. AGI-SECOND is done.
- Anchors: "App" and "Legal".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "About" | "Version" with a number and "Current version of the application.", "Welcome page" with "See your agents and import projects.", "Privacy policy", "Open source licenses" and "Source code" | 5 s |
| 3 | Look at "Source code" | "Built from the open source T3 Code source code by T3 Tools Inc. (MIT License). Not affiliated with or endorsed by T3 Tools Inc." | 3 s |
| 4 | Look at "Privacy policy" | "How we handle your data." and "View policy". Do not click it: it opens agiworkforce.com | 3 s |
| 5 | Look for a row "Add to PATH" | None in a browser: that row is in the desktop app | 3 s |
| 6 | Hover the version number | "Copy version" | 3 s |
| 7 | Click the version number | Nothing shows; the number is now on the clipboard | 3 s |
| 8 | Click "Open" on "Welcome page" | The welcome page with your agents | 10 s |
| 9 | Go back | The page "About" | 5 s |
| 10 | Click "View licenses" | The licenses page with "Third-party notices", a count and a magnifier ("Search open-source licenses") | 30 s |
| 11 | Click the magnifier | A box "Search licenses" with the cursor in it | 3 s |
| 12 | Type `react` into it | The count reads a number, "of", the total; names with "react" | 5 s |
| 13 | Click a name | Its license text opens | 5 s |
| 14 | Hover the outside-link icon beside a name ("View project source for " and the name) | "Project source". Do not click: it opens a site outside this Mac | 3 s |
| 15 | Press Escape | The search box closes, every name is back and Settings stays open | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Reload | Briefly "Loading open-source notices…", then the list; after 30 seconds without it, "The license manifest took too long to load." with "Try again" | 40 s |
| 17 | Repeated press | Click "About" | The page "About" | 5 s |
| 18 | Repeated press | Rapid-click the version number | No toast and no error | 3 s |
| 19 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "About" | 30 s |
| 20 | Session ends while idle | Click "View licenses" | The list: it comes with the web pages | 30 s |
| 21 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 22 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 23 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 24 | Input limits | Click "About" | The page | 5 s |
| 25 | Input limits | Click "View licenses" | The list | 30 s |
| 26 | Input limits | Click the magnifier ("Search open-source licenses") | The box "Search licenses" | 3 s |
| 27 | Input limits | Type `<b> 😀 سلام` | "No licenses match that search." and a count "0 of" the total | 3 s |
| 28 | Input limits | Clear the box | Every name | 3 s |
| 29 | Input limits | Paste 2000 letters `a` | "No licenses match that search." and the page stays the same width | 5 s |
| 30 | Empty | Clear the box | Every name and the full count | 3 s |
| 31 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 32 | Error | Click "About" | The page "About" | 10 s |
| 33 | Offline | Click "View licenses" | The list: it does not need the AGI Code server | 30 s |
| 34 | Offline | Set up AGI-RESUME | The same page | 30 s |
| 35 | Refresh | Reload | The licenses page | 30 s |

### Pass

The version, the legal rows and every license could be read, and no outside page was opened.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the version and any missing license.

### Reset

1. Close the private window.

## Needs more than this Mac

These cannot be produced by the steps above. When one shows in Chrome, write where.

- The desktop app, "About": "Add to PATH" with "Install" and "Remove", the update track list "Stable", "Latest" and "Nightly", "Check for Updates" with "Checking…", "Downloading…", "Download", "Install", "Up to Date" and "Open downloads".
- The desktop app, "Diagnostics": "Desktop only", "Refresh resource telemetry" and "Retry monitor".
- A company policy: "Organization" with "Get help" on "About".
- A cleanup rule that has run: "Last run", "Loading last run…", "Deleting…", "Cleanup failed on ", and the list of removed and kept items.
- One project chosen at the top of Settings, on "Worktrees": "Automatic worktree cleanup" with "Inherit", "Off" and "Custom", and "Mixed" across machines.
- A very large database: the notice on "Maintenance" that offers to reclaim space.
