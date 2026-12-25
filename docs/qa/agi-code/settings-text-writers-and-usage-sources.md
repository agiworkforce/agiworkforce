# AGI Code: settings for text writers and usage sources

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The two lists lower on the Settings page "Agents": the writers of short text and the usage sources.

## Covers

- `dialog:agi-code/add-usage-limit-source`
- `dialog:agi-code/text-generators-settings`
- `dialog:agi-code/usage-provider-settings`

## Set up for this file

While the server cannot be reached, the whole Agents page is replaced by one sentence, and an open dialog closes with it.

- **AGI-AGENTS.** Click the gear (Settings) at the bottom left, then "Agents" under the heading "Agents".

## Flow CODE-SWRI-01: Add a writer for short text that runs on this Mac

Covers: `dialog:agi-code/text-generators-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Agents".
- State: The test model listens on port 1234. No text generator is added. Never type a real key. AGI-SECOND is done.
- Anchors: the Settings window, the line "Applying settings for All projects on" and a machine name, a list of agents at the left of the page and the chosen agent's card at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-AGENTS | The page | 10 s |
| 2 | Scroll down to the text generators | "No text generators yet" with "Add a model API to write thread titles, commit messages, and other short text" and "Add generator" | 3 s |
| 3 | Click "Add generator" | A dialog "Add a text generator" with "Service", "API key" and "Name (optional)", and the steps "Connect" and "Use it" | 5 s |
| 4 | Click "Custom" under "Service" | "Base URL" with the grey words "http://localhost:11434/v1", "API key (optional)", "Name (optional)" with "e.g. My local model", and "Connect" greyed out | 3 s |
| 5 | Type `http://localhost:1234/v1` into "Base URL" | "Connect" can be clicked | 2 s |
| 6 | Type `QA writer` into "Name (optional)" | The words stand in the field | 2 s |
| 7 | Click "Connect" | "Connecting", then a button "Back" and "QA writer is connected and lists " a number of models, with the tasks "Thread titles and other generated text", "Commit messages, pull requests, and branch names" and "Voice transcript cleanup" | 30 s |
| 8 | Click the model list of "Thread titles and other generated text" | Models of "QA writer" | 5 s |
| 9 | Choose `agi-test-model` | It is chosen, with "Test" beside it | 3 s |
| 10 | Click "Test" | "agi-test-model answered. It works." | 60 s |
| 11 | Click "Done" | The list shows "QA writer" with a switch | 5 s |
| 12 | Click the three dots ("More actions for QA writer") | "Edit", "Show models" and "Remove" | 3 s |
| 13 | Choose "Show models" | A dialog "QA writer models" with "Search models", the list, "Refresh" and "Done" | 10 s |
| 14 | Type `zzz` into "Search models" | "No models match." | 3 s |
| 15 | Click "Refresh" | The dialog stays and "No models match." still shows | 20 s |
| 16 | Click "Done" | The dialog closes | 3 s |
| 17 | Click "More actions for QA writer" | The menu | 3 s |
| 18 | Choose "Edit" | A dialog "Edit QA writer" with "Save and continue" | 5 s |
| 19 | Click "Cancel" | The dialog closes | 3 s |
| 20 | Click the switch "Enable QA writer" | The row starts with "Off · " | 5 s |
| 21 | Click "More actions for QA writer" | The menu, with "Show models" greyed out | 3 s |
| 22 | Choose "Remove" | A box "Remove QA writer?" with "This deletes the API key stored on " the machine name, "Anything set to use this generator falls back to the text generation model.", "Cancel" and "Remove" | 5 s |
| 23 | Click "Remove" | "No text generators yet" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 25 | Loading | Click "Add generator" within 10 seconds | The dialog opens | 5 s |
| 26 | Loading | Wait 30 seconds | The dialog stays open with your words. Behind it the page reads "Reconnect ", the machine name and " to change its settings." | 40 s |
| 27 | Loading | Set up AGI-RESUME | The page comes back | 30 s |
| 28 | Repeated press | Click "Add generator" | The dialog "Add a text generator" | 3 s |
| 29 | Repeated press | Click "Custom" | "Base URL" | 3 s |
| 30 | Repeated press | Type `http://localhost:1234/v1` into "Base URL" | "Connect" can be clicked | 2 s |
| 31 | Repeated press | Rapid-click "Connect" | One check runs and the step "Use it" shows | 30 s |
| 32 | Repeated press | Click "Done" | One generator in the list, not more | 10 s |
| 33 | Session ends while idle | Set up AGI-SIGNOUT | The page stays, greyed, under "This browser was signed out. Pair it again to change these settings." with "Pair again" | 30 s |
| 34 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 35 | Session ends mid-action | Set up AGI-AGENTS | The generator is there once | 20 s |
| 36 | Session ends mid-action | Click "Add generator" | The dialog "Add a text generator" | 3 s |
| 37 | Session ends mid-action | Set up AGI-SIGNOUT | The dialog stays open with your words. Behind it the page reads "This browser was signed out. Pair it again to change these settings." | 30 s |
| 38 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 39 | Input limits | Set up AGI-AGENTS | One generator | 20 s |
| 40 | Input limits | Click "Add generator" | The dialog "Add a text generator" | 3 s |
| 41 | Input limits | Click "Custom" | "Connect" is greyed out | 3 s |
| 42 | Input limits | Type `not a url` into "Base URL" | "Connect" stays greyed out | 3 s |
| 43 | Input limits | Type `<b> 😀 سلام` into "Name (optional)" | The words show as text | 3 s |
| 44 | Empty | Click "Cancel" | The list is as before | 3 s |
| 45 | Error | Click "Add generator" | The dialog "Add a text generator" | 3 s |
| 46 | Error | Click "Custom" | "Base URL" | 3 s |
| 47 | Error | Type `http://localhost:9/v1` into "Base URL" | "Connect" can be clicked | 2 s |
| 48 | Error | Click "Connect" | A red sentence under the form, and no "is connected" | 30 s |
| 49 | Offline | Click "Cancel" | The dialog closes and nothing was added | 3 s |
| 50 | Offline | Set up BROWSER-OFFLINE | Chrome says it is offline | 5 s |
| 51 | Offline | Set up BROWSER-ONLINE | Chrome is online and the list is unchanged | 30 s |
| 52 | Refresh | Reload | The same list of generators | 30 s |

### Pass

A generator on this Mac connected, answered a test, and was removed with its key.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write any error sentence exactly.

### Reset

1. Click "More actions for QA writer" and choose "Remove", then "Remove".
2. Remove the generator from the rapid clicks the same way.

## Flow CODE-SWRI-02: Add a usage source and remove it

Covers: `dialog:agi-code/usage-provider-settings`, `dialog:agi-code/add-usage-limit-source`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Agents".
- State: No usage source. Use only the addresses on this Mac below. AGI-SECOND is done.
- Anchors: the Settings window, the line "Applying settings for All projects on" and a machine name, a list of agents at the left of the page and the chosen agent's card at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-AGENTS | The page | 10 s |
| 2 | Scroll down to the usage sources | "No usage sources configured." with "Add hub" and "Add HTTP source" | 3 s |
| 3 | Click "Add HTTP source" | A dialog "Add an HTTP quota source", "Read quotas from an endpoint on " the machine name, with "Endpoint URL", "Bearer token (optional)", "Label (optional)", "Cancel" and a greyed-out "Add source" | 5 s |
| 4 | Type `http://localhost:1234/quota` into "Endpoint URL" | "Add source" can be clicked | 2 s |
| 5 | Type `QA source` into "Label (optional)" | The words stand in the field | 2 s |
| 6 | Click "Add source" | The dialog closes and a row "QA source" shows with "HTTP quota source · http://localhost:1234/quota". The row does not say whether it could be read | 10 s |
| 7 | Click "Remove" on the row | A box "Remove QA source?" with "The saved connection and its credentials are removed from this environment.", "Cancel" and "Remove" | 5 s |
| 8 | Click "Remove" in the box | "No usage sources configured." | 10 s |
| 9 | Click "Add hub" | A dialog "Add a CLIProxyAPI hub" with "Hub URL" (grey words "https://hub.example.ts.net:8318"), "Management key", "Label (optional)" with "Defaults to the hub's host name", and a greyed-out "Add hub" | 5 s |
| 10 | Click "Cancel" | The dialog closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 12 | Loading | Click "Add HTTP source" within 10 seconds | The dialog opens | 5 s |
| 13 | Loading | Wait 30 seconds | The dialog stays open with your words. Behind it the page reads "Reconnect ", the machine name and " to change its settings." | 40 s |
| 14 | Loading | Set up AGI-RESUME | The page comes back with "No usage sources configured." | 30 s |
| 15 | Repeated press | Click "Add HTTP source" | The dialog "Add an HTTP quota source" | 3 s |
| 16 | Repeated press | Type `http://localhost:1234/quota` into "Endpoint URL" | "Add source" can be clicked | 2 s |
| 17 | Repeated press | Rapid-click "Add source" | The dialog closes and one row shows | 10 s |
| 18 | Session ends while idle | Set up AGI-SIGNOUT | The page stays, greyed, under "This browser was signed out. Pair it again to change these settings." with "Pair again" | 30 s |
| 19 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 20 | Session ends mid-action | Set up AGI-AGENTS | The row is there once | 20 s |
| 21 | Session ends mid-action | Click "Remove" on the row | The box "Remove QA source?" | 3 s |
| 22 | Session ends mid-action | Set up AGI-SIGNOUT | The box closes by itself. The whole page is replaced by "Reconnect ", the machine name and " to change its settings." | 30 s |
| 23 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 24 | Input limits | Set up AGI-AGENTS | The row is still there: nothing was removed | 20 s |
| 25 | Input limits | Click "Add HTTP source" | The dialog with "Add source" greyed out | 3 s |
| 26 | Input limits | Type `<b> 😀 سلام` into "Endpoint URL" | The words stand in the field and "Add source" stays greyed out | 3 s |
| 27 | Input limits | Click "Cancel" | The dialog closes | 3 s |
| 28 | Empty | Click "Remove" on the row | The box "Remove QA source?" | 3 s |
| 29 | Empty | Click "Remove" in the box | "No usage sources configured." | 10 s |
| 30 | Error | Click "Add HTTP source" | The dialog "Add an HTTP quota source" | 3 s |
| 31 | Error | Type `not-an-address` into "Endpoint URL" | "Add source" stays greyed out | 3 s |
| 32 | Offline | Press Escape | The dialog closes and Settings stays open | 3 s |
| 33 | Offline | Set up AGI-PAUSE | The command returns without words | 10 s |
| 34 | Offline | Wait 30 seconds | The page stays, greyed, under "Reconnect ", the machine name and " to change its settings." | 40 s |
| 35 | Offline | Set up AGI-RESUME | "No usage sources configured." | 30 s |
| 36 | Refresh | Reload | "No usage sources configured." | 30 s |

### Pass

A source was added once and was removed after a box. Its row said only what it is and its address.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write what the row said.

### Reset

1. Remove every usage source you added.
