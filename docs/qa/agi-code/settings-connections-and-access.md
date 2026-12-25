# AGI Code: settings for sharing, environments and device sources

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings pages "Sharing & access", "Environments" and "Devices". Pairing a new browser end to end is in `agi-code/first-run-and-pairing.md`. What needs a second machine or a cloud sign-in is in the last flow.

## Covers

- `agi-code:/settings/access`
- `agi-code:/settings/connections`
- `agi-code:/settings/devices`
- `dialog:agi-code/access-clients-settings`
- `dialog:agi-code/access-revoke`
- `dialog:agi-code/access-settings-section`
- `dialog:agi-code/add-environment`
- `dialog:agi-code/authorized-clients-settings`
- `dialog:agi-code/connections-settings`
- `dialog:agi-code/database-storage-notice`
- `dialog:agi-code/device-host-editor`
- `dialog:agi-code/eas-device-host-editor`
- `dialog:agi-code/link-several-environments`
- `dialog:agi-code/linked-environments-settings`
- `dialog:agi-code/local-environment-setting`
- `dialog:agi-code/rename-environment`
- `dialog:agi-code/simlock-device-host-editor`
- `menu:agi-code/device-sources-settings`
- `menu:agi-code/environments-map`
- `menu:agi-code/link-access-picker`
- `menu:agi-code/saved-environment-rows`
- `panel:agi-code/connect-device-approval-settings`
- `panel:agi-code/connection-diagnosis-details`
- `panel:agi-code/environment-routes-list`
- `panel:agi-code/environments-map-details`
- `panel:agi-code/link-machine-select`

## Flow CODE-SCON-01: Make a pairing link, pair a private window and revoke it

Covers: `agi-code:/settings/access`, `dialog:agi-code/access-clients-settings`, `dialog:agi-code/authorized-clients-settings`, `dialog:agi-code/access-revoke`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Only this browser is connected and no private window is open. Never copy a link anywhere but a private window.
- Anchors: "Clients" with "Use in another app (MCP)" and "Create link", and a row for this browser marked "This device".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Sharing & access" | "Clients" with "Every device and browser that can connect, and when each environment last saw it.", a column "Client" and one with the machine name, and your own row with "This device" and "Now" | 10 s |
| 3 | Click "Create link" | A dialog "Create pairing link" with "Client label (optional)" (grey words "e.g. Living room iPad"), "Permissions", "Limit what the paired client can do.", "Read only", "Standard", "Cancel" and "Create link" | 5 s |
| 4 | Click "Read only" | Only the permissions that read stay ticked | 3 s |
| 5 | Click "Standard" | Every permission is ticked again, with a warning under the list | 3 s |
| 6 | Type `QA tablet` into "Client label (optional)" | The words stand in the field | 2 s |
| 7 | Click "Create link" in the dialog | "Creating…", then a dialog "Pairing link" with the link open: "Copy link", "Copy code only", "Share" and "Revoke", and a square code or the words "No QR for this endpoint." | 10 s |
| 8 | Click "Copy link" | The button reads "Copied" | 3 s |
| 9 | Press Escape | The dialog closes and a group "Pairing links" lists "QA tablet" | 5 s |
| 10 | Press Command Shift N | A private window | 5 s |
| 11 | Paste the link into the address bar | The link stands in the bar | 2 s |
| 12 | Press Return | The app opens in the private window | 20 s |
| 13 | Switch to the first window | "QA tablet" is now in the client list and "Pairing links" no longer holds it | 30 s |
| 14 | Click the row "QA tablet" | A dialog with its name, "What each environment says about this client" and a button "Revoke on " with the machine name | 5 s |
| 15 | Click that button | A box "Revoke this session on " with the machine name and "?", with "Cancel" and "Revoke" | 5 s |
| 16 | Click "Revoke" | "QA tablet" leaves the list | 10 s |
| 17 | Switch to the private window | It still shows the app: nothing moves it by itself | 10 s |
| 18 | Reload | The page "Pair with this environment" | 20 s |
| 19 | Switch to the first window | Your row is the only one and "Sign out all other clients" is gone | 10 s |
| 20 | Click "Use in another app (MCP)" | A dialog that shows how another app connects, with an address that ends in /mcp | 5 s |
| 21 | Press Escape | It closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 23 | Loading | Reload | Only the start screen with the logo, never a list with only your own row | 20 s |
| 24 | Loading | Set up AGI-RESUME | The page with the client list | 30 s |
| 25 | Repeated press | Click "Create link" | The dialog "Create pairing link" | 3 s |
| 26 | Repeated press | Rapid-click "Create link" in the dialog | One new row in "Pairing links" | 15 s |
| 27 | Session ends while idle | Press Escape | The dialog "Pairing link" closes | 3 s |
| 28 | Session ends while idle | Set up AGI-SECOND | A private window is paired | 30 s |
| 29 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Sharing & access". The client list reads "No connected environments." and "Not shown while offline: " with the machine name | 30 s |
| 30 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 31 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 32 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 33 | Input limits | Click "Sharing & access" | The client list | 10 s |
| 34 | Input limits | Click "Create link" | The dialog; write how many permissions are ticked | 3 s |
| 35 | Input limits | Click each ticked permission | With none ticked, "Select at least one permission." and "Create link" greyed out | 15 s |
| 36 | Input limits | Click "Read only" | "Create link" can be clicked again | 3 s |
| 37 | Input limits | Type `<b> 😀 سلام` into "Client label (optional)" | The words stand in the field | 2 s |
| 38 | Input limits | Press Return | The dialog "Pairing link" | 10 s |
| 39 | Input limits | Press Escape | The new row shows the characters as text | 3 s |
| 40 | Empty | Click the row of each pairing link | Its dialog "Pairing link" | 3 s |
| 41 | Empty | Click "Revoke" | "Revoking…", with no question first, and the link is gone | 10 s |
| 42 | Empty | Press Escape | With every link revoked, no group "Pairing links" | 5 s |
| 43 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 44 | Error | Wait 30 seconds | The client list reads "No connected environments." and "Not shown while offline: " with the machine name | 40 s |
| 45 | Offline | Look at the top of "Clients" | No button "Sign out all other clients" | 5 s |
| 46 | Offline | Set up AGI-RESUME | Your row is back with "This device" | 30 s |
| 47 | Refresh | Reload | The same clients | 20 s |

### Pass

A link was made once, paired one private window, and revoking it signed that window out at its next load.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the client names, never the link itself.

### Reset

1. Revoke every link and client you made.
2. Close the private windows.

## Flow CODE-SCON-02: Read this machine, change its name and the tunnel

Covers: `dialog:agi-code/connections-settings`, `dialog:agi-code/rename-environment`, `dialog:agi-code/access-settings-section`, `dialog:agi-code/database-storage-notice`, `panel:agi-code/connection-diagnosis-details`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: The preview tunnel is on. AGI-SECOND is done.
- Anchors: the machine's name as a heading under "Clients", with three dots at its right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Sharing & access" | A section headed with the machine's name and the rows "Version", "Network access", "MCP URL", "Preview tunnel" and "Permissions" | 10 s |
| 3 | Look at "Version" | The version number, this machine's address and "Up to date" | 3 s |
| 4 | Look at "Network access" | "Only this machine can connect. Restart with a non-loopback host for remote pairing." and a greyed switch | 3 s |
| 5 | Click "Copy" beside "MCP URL" | A toast "MCP URL copied" | 5 s |
| 6 | Click the switch "Allow the preview tunnel" | The switch goes off and the row ends "Off: browser tabs stream from this machine." | 10 s |
| 7 | Click that switch | The switch is on | 10 s |
| 8 | Click "Permissions" | It opens to show what this browser may do on the machine | 5 s |
| 9 | Click the three dots ("More actions for this machine") | "Pin", a choice of icon and "Rename…" | 3 s |
| 10 | Choose "Rename…" | A dialog "Rename environment" with "Name", "Cancel" and a greyed-out "Save" | 3 s |
| 11 | Clear "Name" | The field is empty with grey words "Machine name" | 2 s |
| 12 | Type `QA Mac` | "Save" can be clicked | 2 s |
| 13 | Press Return | "Saving…", the dialog closes and the heading reads "QA Mac" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 15 | Loading | Reload | Only the start screen with the logo | 20 s |
| 16 | Loading | Set up AGI-RESUME | The section with "QA Mac" | 30 s |
| 17 | Repeated press | Rapid-click the switch "Allow the preview tunnel" | Five presses from on leave it off | 10 s |
| 18 | Repeated press | Click that switch | The switch is on | 10 s |
| 19 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Sharing & access" and the client list reads "No connected environments." and "Not shown while offline: " with the machine name | 30 s |
| 20 | Session ends while idle | Click the switch "Allow the preview tunnel" if it can be clicked | A toast says the change was not saved, or the switch is greyed. Write which | 15 s |
| 21 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 22 | Session ends mid-action | Click the gear (Settings) | The Settings window | 5 s |
| 23 | Session ends mid-action | Click "Sharing & access" | The tunnel switch is on, as before the sign-out | 10 s |
| 24 | Input limits | Click the three dots ("More actions for this machine") | The menu | 3 s |
| 25 | Input limits | Choose "Rename…" | The dialog "Rename environment" | 3 s |
| 26 | Input limits | Clear "Name" | The field is empty and "Save" can be clicked | 2 s |
| 27 | Input limits | Paste 70 letters `a` | The field holds 64 | 3 s |
| 28 | Input limits | Clear "Name" | The field is empty | 2 s |
| 29 | Input limits | Type `<b> 😀 سلام` | The words stand in the field | 2 s |
| 30 | Input limits | Press Return | The heading shows the characters as text | 10 s |
| 31 | Empty | Click the three dots ("More actions for this machine") | The menu | 3 s |
| 32 | Empty | Choose "Rename…" | The dialog "Rename environment" | 3 s |
| 33 | Empty | Clear "Name" | The field is empty | 2 s |
| 34 | Empty | Press Return | The heading reads the machine's own name again | 10 s |
| 35 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 36 | Error | Wait 30 seconds | The client list reads "No connected environments." and "Not shown while offline: " with the machine name | 40 s |
| 37 | Offline | Set up AGI-RESUME | The rows are usable again | 30 s |
| 38 | Refresh | Reload | The machine's own name and the tunnel switch on | 30 s |

### Pass

The page told the truth about this machine and a new name held.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the row and its words.

### Reset

1. Rename the machine to an empty name, so it takes its own again.
2. Leave the preview tunnel on.

## Flow CODE-SCON-03: See the environments as a map and a list, and try to add one

Covers: `agi-code:/settings/connections`, `menu:agi-code/environments-map`, `panel:agi-code/environments-map-details`, `dialog:agi-code/add-environment`, `menu:agi-code/saved-environment-rows`, `dialog:agi-code/local-environment-setting`, `dialog:agi-code/link-several-environments`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: Only this machine is known. Never type a real address or host. AGI-SECOND is done.
- Anchors: "Environments" with "Map" and "List" and "Add environment".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Environments" | A map with "This app", "This browser", your machine marked "This device" with "No links out", and "1 machine, no links" | 10 s |
| 3 | Click "Zoom in" | The map is larger | 3 s |
| 4 | Click "Zoom out" | The map is smaller | 3 s |
| 5 | Click "Fit the map to view" | Both boxes fit | 3 s |
| 6 | Click the question mark ("How to use the map") | "Select a machine to manage it." and "A link reaches one machine and stops there." | 3 s |
| 7 | Press Escape | It closes and Settings stays open | 3 s |
| 8 | Type `zzzz` into "Find a machine" ("Find a machine on the map") | "No machine by that name" | 3 s |
| 9 | Clear "Find a machine" | The words are gone and both boxes show as before | 3 s |
| 10 | Click the box of your machine | Its details open beside the map | 5 s |
| 11 | Press Escape | The details close | 3 s |
| 12 | Click "List" | No rows for saved machines: this machine is listed under "Sharing & access" | 3 s |
| 13 | Click "Map" | The map again | 3 s |
| 14 | Click "Add environment" | A dialog "Add Environment" with "Pair another environment to this client.", "Remote link" with "Enter a backend host and pairing code.", "Host" (grey words "backend.example.com"), "Pairing code" (grey words "PAIRCODE"), "Paste a full pairing URL here to fill both fields automatically." and "Add environment". No SSH choice in a browser | 5 s |
| 15 | Type `localhost:1` into "Host" | The words stand in the field | 2 s |
| 16 | Type `WRONG` into "Pairing code" | The words stand in the field | 2 s |
| 17 | Click "Add environment" in the dialog | "Adding…", then a toast "Could not add backend" with a reason, and the dialog stays | 30 s |
| 18 | Press Escape | The dialog closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 20 | Loading | Reload | Only the start screen with the logo, never "1 machine, no links" | 20 s |
| 21 | Loading | Set up AGI-RESUME | The map with your machine | 30 s |
| 22 | Repeated press | Click "Add environment" | The dialog "Add Environment" | 3 s |
| 23 | Repeated press | Type `localhost:1` into "Host" | The words stand in the field | 2 s |
| 24 | Repeated press | Type `WRONG` into "Pairing code" | The words stand in the field | 2 s |
| 25 | Repeated press | Rapid-click "Add environment" in the dialog | One try and one toast | 30 s |
| 26 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows the dialog; no pairing page | 30 s |
| 27 | Session ends mid-action | Click "Add environment" in the dialog | A toast "Could not add backend" and nothing is added | 30 s |
| 28 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 29 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 30 | Input limits | Click "Environments" | "1 machine, no links" | 10 s |
| 31 | Input limits | Click "Add environment" | The dialog with empty fields | 3 s |
| 32 | Input limits | Click "Add environment" in the dialog | "Enter a backend host." | 5 s |
| 33 | Input limits | Type `localhost:1` into "Host" | The words stand in the field | 2 s |
| 34 | Input limits | Click "Add environment" in the dialog | "Enter a pairing code." | 5 s |
| 35 | Input limits | Clear "Host" | The field is empty | 2 s |
| 36 | Input limits | Type `<b> 😀 سلام` | The words stand in the field | 2 s |
| 37 | Input limits | Click "Add environment" in the dialog | "Enter a pairing code." | 5 s |
| 38 | Empty | Press Escape | One machine, "1 machine, no links" | 3 s |
| 39 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 40 | Error | Wait 30 seconds | Your machine on the map no longer reads as connected. Write the word it shows | 40 s |
| 41 | Offline | Set up AGI-RESUME | The line to your machine is solid again | 30 s |
| 42 | Refresh | Reload | The page "Environments" on "Map", also after you had picked "List" | 30 s |

### Pass

The map showed one real machine, a wrong address was refused with a reason, and nothing was added.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the reason shown.

### Reset

1. Nothing to undo: close the Settings window.

## Flow CODE-SCON-04: Look at device sources and test one that cannot be reached

Covers: `agi-code:/settings/devices`, `menu:agi-code/device-sources-settings`, `dialog:agi-code/device-host-editor`, `dialog:agi-code/eas-device-host-editor`, `dialog:agi-code/simlock-device-host-editor`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: No device source was added. Never type a real host or token. AGI-SECOND is done.
- Anchors: "Devices" with "Device sources" and "Add source".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Devices" | "Devices" with the switches "Device hub" and "Agent device access", then "Device sources" with "Local simulators" and "Add source" | 10 s |
| 3 | Look at "Local simulators" | "Simulators and emulators installed on this environment's machine." with a state for iOS and Android; a small mark reads like "Local simulators: iOS not available". Write both | 30 s |
| 4 | Click "Add source" | "Machine over SSH", "Expo Simulators" and "Simlock pool" | 3 s |
| 5 | Choose "Machine over SSH" | A dialog "Add device host" with "Name" (grey words "Mac mini"), "SSH target" (grey "user@host or SSH alias"), "SSH options", "Identity file" (grey "SSH config default"), "Port" (grey "Default"), "Cancel", and "Test connection" and "Save host" greyed out | 5 s |
| 6 | Type `QA host` into "Name" | The words stand in the field | 2 s |
| 7 | Type `qa@qa-no-such-host` into "SSH target" | "Test connection" and "Save host" can be clicked | 2 s |
| 8 | Click "Test connection" | "Checking…", then a failed result with "Show error" | 60 s |
| 9 | Click "Cancel" | The dialog closes and nothing was added | 3 s |
| 10 | Click "Add source" | The menu | 3 s |
| 11 | Choose "Expo Simulators" | A dialog with "Expo access token" (grey "Optional"), "Check account" and "Cancel" | 5 s |
| 12 | Click "Cancel" | It closes | 3 s |
| 13 | Click "Add source" | The menu | 3 s |
| 14 | Choose "Simlock pool" | A dialog with an address field (grey "https://gateway.example.ts.net:4700"), "Agent token" and "Cancel" | 5 s |
| 15 | Click "Cancel" | It closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 17 | Loading | Reload | Only the start screen with the logo | 20 s |
| 18 | Loading | Set up AGI-RESUME | The page "Devices" | 30 s |
| 19 | Repeated press | Click "Add source" | The menu | 3 s |
| 20 | Repeated press | Choose "Machine over SSH" | "Add device host" | 3 s |
| 21 | Repeated press | Type `qa@qa-no-such-host` into "SSH target" | The words stand in the field | 2 s |
| 22 | Repeated press | Rapid-click "Test connection" | One test runs: the button waits until it ends | 60 s |
| 23 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Devices"; no pairing page | 30 s |
| 24 | Session ends mid-action | Click "Save host" if the dialog stayed | No source is saved. Write what showed | 15 s |
| 25 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 26 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 27 | Input limits | Click "Devices" | Only "Local simulators": no source was saved | 10 s |
| 28 | Input limits | Click "Add source" | The menu | 3 s |
| 29 | Input limits | Choose "Machine over SSH" | "Add device host" | 3 s |
| 30 | Input limits | Type `qa@qa-no-such-host` into "SSH target" | The words stand in the field | 2 s |
| 31 | Input limits | Type `99999` into "Port" | "Test connection" and "Save host" are greyed out | 3 s |
| 32 | Input limits | Clear "Port" | Both buttons can be clicked if "Name" has words | 3 s |
| 33 | Input limits | Type `<b> 😀 سلام` into "Name" | The words show as text | 2 s |
| 34 | Input limits | Click "Cancel" | Nothing is saved | 3 s |
| 35 | Empty | Look at the sources with none added | Only "Local simulators" | 3 s |
| 36 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 37 | Error | Wait 30 seconds | The switches are greyed out and "Local simulators" shows no new "Connected" | 40 s |
| 38 | Offline | Set up AGI-RESUME | The page is usable | 30 s |
| 39 | Offline | Click "Refresh" on "Local simulators" | The states you saw at step 3 | 30 s |
| 40 | Refresh | Reload | Only "Local simulators" | 30 s |

### Pass

An unreachable host was reported as failed and nothing was saved.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the error shown.

### Reset

1. Nothing to undo: no source was saved.

## Flow CODE-SCON-05: One machine offers nothing that needs a second machine or a cloud sign-in

Covers: `dialog:agi-code/linked-environments-settings`, `panel:agi-code/link-machine-select`, `menu:agi-code/link-access-picker`, `panel:agi-code/environment-routes-list`, `panel:agi-code/connect-device-approval-settings`, `dialog:agi-code/connections-settings`, `menu:agi-code/environments-map`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: One machine only. AGI-SECOND is done.
- Anchors: the pages "Environments" and "Sharing & access".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window | 5 s |
| 2 | Click "Environments" | One machine: no "Link to another machine", no "Add route" and no "All environments" at the top | 10 s |
| 3 | Click "Sharing & access" | No "Require approval for new devices", no "Approve" or "Deny" and no "Sign in" for a cloud account. If one shows, write it: it is a fault | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 4 | Loading | Reload | The page loads and none of those controls appears late | 20 s |
| 5 | Repeated press | Click "Environments" | The map with your machine | 10 s |
| 6 | Repeated press | Rapid-click "Zoom in" | The map grows step by step and nothing is added | 5 s |
| 7 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Environments"; no pairing page | 30 s |
| 8 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 9 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 10 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 11 | Input limits | Type `<b> 😀 سلام` into the box "Search" at the top left | "No settings found" | 3 s |
| 12 | Empty | Press Escape | The search box is empty and the list of pages is back | 3 s |
| 13 | Error | Click "Environments" | The map with your machine | 5 s |
| 14 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 15 | Error | Wait 30 seconds | No new account or machine appears | 40 s |
| 16 | Offline | Set up AGI-RESUME | One machine, connected | 30 s |
| 17 | Refresh | Reload | The same page | 20 s |

### Pass

No control of a cloud account or a second machine was offered.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write any of these controls that did show.

### Reset

1. Close the Settings window.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- A second machine: "Link an environment", "Link to another machine", "From " and a machine, "Address" (grey "https://box.example.ts.net"), "Pairing code" with "Paste the code" or "From Sharing & access there, or agi-code pair", "Use a pairing code instead", "Also link", "Link", "Linking…", "Link several…" with "Select all" and "Select none", "No linked environments", "Forget", "Forgetting…", "Link back…", "Turn on", "Reconnect", "Reload", "Expires ", "What agents here may do there", "Show on map", "Collapse", "Drag a plus onto a machine to link them." and the failures "link several environments", "link environment", "link environment back", "pair link through a linked environment" and "unlink environment".
- A saved second machine: "Add route", "Routes", "Hide routes", "Reorder Name, position 1", "Remove" a route, "Copy trace ID", "Switch on", "Switch off", "Unpin", "Copy MCP URL" in its three dots, "Remove from this device…", "Removing…", and for one that cannot be reached "Details", "Retry now", "Copy diagnostics", "Add direct route", "More info".
- Where copying is blocked: a button "Show link" or "Show code" opens the value with "Done" and "Copy code".
- Many machines: "and 1 more", "Collapse these machines", "Show the first 8 machines on the map", "Show each machine on the map", "Dismiss", "Filter by name", "Filter these machines by name", "Revoke on 2 environments", "All environments".
- A cloud sign-in: "Add AGI Code", "Manage tunnels", "Approve", "Deny", "Require approval for new devices", "Saving…", "Show environments as", "Sign in", "Show".
- The desktop app: "Local environment", "Restart and turn off", "Restart and turn on", "Enable network access", "Enable Tailscale HTTPS", "Restart and enable", "Restart and disable", "Applying…", "Retry", "Retrying…", "Setup", "Disable", "Set as default", and the SSH way of "Add environment" with "SSH host or alias" (grey "Search hosts or type devbox"), "Username" (grey "root"), "Port" (grey "22"), "Loading hosts…", "No hosts match ".
- Windows: "Run WSL only", "Switch to Windows", "Use only WSL", "Run both backends", "Disable WSL", "Switch distro", "Enable".
- A very large database: "Reclaim", "Restart and reclaim", "Copy command", "Restarting…".
- A saved device source or a second machine: "Edit", "Remove", "More", "Retry", "Can't connect", "Clear access token", "Clear agent token", "Loading", "Starting", "Connected", "Not available", "Not added", "Details", "Device list may be incomplete".
- A list of clients that could not be read: "Couldn't check who has access", "Try again", "Checking…", "The environment request failed.".
