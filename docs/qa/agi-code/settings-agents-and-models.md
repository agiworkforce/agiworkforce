# AGI Code: settings for agents and models

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings page "Agents": the AGI agent's card, its models and a second copy of it. Only the AGI agent is offered in this build. The writers of short text and the usage sources on the same page are in settings-text-writers-and-usage-sources.md.

## Covers

- `agi-code:/settings/providers`
- `dialog:agi-code/add-codex-account`
- `dialog:agi-code/add-provider-instance`
- `dialog:agi-code/chat-gpt-welcome-coordinator`
- `dialog:agi-code/secret-provider`
- `menu:agi-code/chat-gpt-account-picker`
- `menu:agi-code/model-catalog-toolbar`
- `menu:agi-code/provider-accent-color-picker`
- `panel:agi-code/acp-registry-search-step`
- `panel:agi-code/acp-session-management-section`
- `panel:agi-code/argument-rows`
- `panel:agi-code/chat-gpt-usage-button`
- `panel:agi-code/codex-setup-section`
- `panel:agi-code/custom-model-editor`
- `panel:agi-code/open-router-sign-in`
- `panel:agi-code/provider-authentication-section`
- `panel:agi-code/provider-instance-card`
- `panel:agi-code/provider-models-section`
- `panel:agi-code/provider-settings-form`
- `panel:agi-code/provider-settings-panel`
- `panel:agi-code/provider-setup-section`
- `panel:agi-code/provider-wizard-authentication-step`

## Set up for this file

While the server cannot be reached, the whole Agents page is replaced by one sentence, and an open dialog closes with it.

- **AGI-AGENTS.** Click the gear (Settings) at the bottom left, then "Agents" under the heading "Agents".

## Flow CODE-SAGT-01: Read the agent card, turn the agent off and on, and name it

Covers: `agi-code:/settings/providers`, `panel:agi-code/provider-settings-panel`, `panel:agi-code/provider-instance-card`, `panel:agi-code/provider-settings-form`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Agents".
- State: One agent, "AGI", is listed and on. Project "code" exists and one of its threads was open before Settings. AGI-SECOND is done.
- Anchors: the Settings window, the line "Applying settings for All projects on" and a machine name, a list of agents at the left of the page and the chosen agent's card at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-AGENTS | The card of "AGI" with "Status", "Display name", "Runtime", "Environment" and "Models"; above the list the heading "Agents" with a + button and a line "Checked" with a time; in the list "AGI" with a version, "Available" and a switch that is on | 10 s |
| 2 | Click the button "Refresh agent status" | The line reads "Refreshing agents", then "Checked" with a new time | 30 s |
| 3 | Type `QA Agent` into "Display name" | The words stand in the field | 2 s |
| 4 | Press Tab | The list at the left reads "QA Agent" | 5 s |
| 5 | Clear "Display name" | The field is empty, with the grey word "AGI" | 2 s |
| 6 | Press Tab | The list reads "AGI" again | 5 s |
| 7 | Click the switch "Enable AGI" in the list | The switch goes off and "Status" reads "Disabled" | 5 s |
| 8 | Press Escape | The Settings window closes and the message box says "Turn on an agent in Settings to send a message" | 10 s |
| 9 | Click the gear (Settings) | The Settings window on "General" | 5 s |
| 10 | Click "Agents" | The switch "Enable AGI" is off | 5 s |
| 11 | Click the switch "Enable AGI" | The switch goes on and the status returns to "Available" | 20 s |
| 12 | Type `/nothing/agi` into "Program path" | The words stand in the field, under "The agi program on this computer. Leave empty to use the one on your PATH." | 2 s |
| 13 | Press Tab | "Status" reads "Not found" with "The agi program was not found on this computer. Install AGI CLI, or set the path to agi in this agent's settings." | 30 s |
| 14 | Clear "Program path" | The field is empty | 2 s |
| 15 | Press Tab | The status is "Available" again | 30 s |
| 16 | Scroll down to "Advanced" | A switch "Automatically update agent programs", a number of seconds with minus and plus, and "Compact idle threads" | 3 s |
| 17 | Click the plus button "Increase agent health check interval" | The number goes up by one step and an arrow "Reset agent health check interval to default" shows | 3 s |
| 18 | Click that arrow | The first number is back and the arrow is gone | 3 s |
| 19 | Click the list "Compact idle threads" | "When you return", "Before the cache expires (beta)" and "Never" | 3 s |
| 20 | Press Escape | The list closes and Settings stays open | 3 s |
| 21 | Click the switch "Automatically update agent programs" | The switch changes | 3 s |
| 22 | Click that switch | It is as before | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 24 | Loading | Reload | Only the start screen with the logo, never "No agents configured." | 20 s |
| 25 | Loading | Set up AGI-RESUME | The card, and nothing jumps after it arrives | 30 s |
| 26 | Repeated press | Rapid-click "Refresh agent status" | One check: the line reads "Refreshing agents" once, then a new "Checked" time | 30 s |
| 27 | Session ends while idle | Set up AGI-SIGNOUT | The page stays, greyed, under "This browser was signed out. Pair it again to change these settings." with "Pair again" | 30 s |
| 28 | Session ends while idle | Reload | The page "Pair with this environment" | 20 s |
| 29 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 30 | Session ends mid-action | Set up AGI-AGENTS | "AGI" is on | 20 s |
| 31 | Session ends mid-action | Type `QA Lost` into "Display name" | The words stand in the field | 2 s |
| 32 | Session ends mid-action | Set up AGI-SIGNOUT | The page stays, greyed, under "This browser was signed out. Pair it again to change these settings." with "Pair again" | 30 s |
| 33 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 34 | Input limits | Set up AGI-AGENTS | The list reads "AGI" or "QA Lost": write which. The name is saved when the field loses the cursor | 20 s |
| 35 | Input limits | Clear "Display name" | The field is empty | 2 s |
| 36 | Input limits | Type `<b> 😀 سلام` | The words stand in the field | 2 s |
| 37 | Input limits | Press Tab | The list shows the characters as text, nothing in bold | 5 s |
| 38 | Input limits | Clear "Display name" | The field is empty | 2 s |
| 39 | Input limits | Type 300 letters `a` | The field holds all 300 | 3 s |
| 40 | Input limits | Press Tab | The list row cuts the name with dots and does not widen the window; a toast "Could not change the agent" means the server refused it. Write which | 5 s |
| 41 | Empty | Clear "Display name" | The field shows the grey word "AGI" | 3 s |
| 42 | Empty | Press Tab | The list reads "AGI" | 5 s |
| 43 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 44 | Error | Click "Refresh agent status" within 10 seconds | "Refreshing agents" | 5 s |
| 45 | Error | Wait 30 seconds | The page stays, greyed, under "Reconnect ", the machine name and " to change its settings." | 40 s |
| 46 | Offline | Set up AGI-RESUME | The card comes back | 30 s |
| 47 | Offline | Look at the card | "Available" and the name "AGI" | 10 s |
| 48 | Refresh | Reload | The page "Agents" with the agent on, named "AGI", "Available" | 30 s |

### Pass

Turning the agent off stopped new messages with a sentence, a wrong program path was reported, and both came back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the status words exactly.

### Reset

1. Turn "Enable AGI" on.
2. Clear "Display name" and "Program path", each followed by Tab.

## Flow CODE-SAGT-02: Choose which models show, mark favorites and add a custom model

Covers: `agi-code:/settings/providers`, `panel:agi-code/provider-models-section`, `panel:agi-code/custom-model-editor`, `menu:agi-code/model-catalog-toolbar`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Agents".
- State: The AGI card lists `agi-test-model`. No custom model exists and no model is a favorite. AGI-SECOND is done.
- Anchors: the Settings window, the line "Applying settings for All projects on" and a machine name, a list of agents at the left of the page and the chosen agent's card at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-AGENTS | The card with the heading "Models" lower down | 10 s |
| 2 | Scroll down to "Models" | The line "Model preferences and custom models are saved on the selected environment and shared across connected devices.", "Disable all", "Add custom model" and a row for each model | 3 s |
| 3 | Look for the box "Filter models" | It shows only when the list is long. When it shows, write how many models there are | 3 s |
| 4 | Click the star on the row of `agi-test-model` ("Add to favorites") | The star is filled; with more than one model the row moves under "Favorites" | 5 s |
| 5 | Click the filled star ("Remove from favorites") | The star is empty | 5 s |
| 6 | Click "Add custom model" | A field "Model ID" with "Add" and "Cancel" | 3 s |
| 7 | Type `qa-model` into "Model ID" | The words stand in the field | 2 s |
| 8 | Press Return | The field closes and a row `qa-model` with the badge "custom" is scrolled into view | 5 s |
| 9 | Click the up arrow ("Move up") of `qa-model` | It moves one row up | 3 s |
| 10 | Click the down arrow ("Move down") of `qa-model` | It moves back | 3 s |
| 11 | Click the pencil on `qa-model` ("Edit name and options") | A form with "Display name", "Options shown in the composer", "Custom option", "Save" and "Cancel", and "Copy from…" when a built-in model has options | 5 s |
| 12 | Type `QA Model` over the text of "Display name" | The words stand in the field | 2 s |
| 13 | Click "Custom option" | A new option with "Option id", "Option label" and "Option type" | 3 s |
| 14 | Look at "Option id" | A list that offers "Custom…", or an empty field with the grey word "optionId" | 3 s |
| 15 | Type `speed` into "Option id" | The words stand in the field. If it is a list, choose "Custom…" first | 2 s |
| 16 | Type `Speed` into "Option label" | The words stand in the field | 2 s |
| 17 | Click "Add choice" | A choice with "Choice value", "Choice label", "Default choice" and "Remove choice" | 3 s |
| 18 | Click "Remove choice" | The choice goes | 3 s |
| 19 | Click "Remove option 1" | The option goes and the form says "No custom options. The composer uses the agent's default options." | 3 s |
| 20 | Click "Save" | The form closes and the row reads "QA Model" | 5 s |
| 21 | Click "Disable all" | The switches of built-in models go off, the custom row's switch stays and its hint is "Custom models are always shown in the picker", and the button reads "Enable all" | 5 s |
| 22 | Click "Enable all" | The switches are on and the button reads "Disable all" | 5 s |
| 23 | Click the switch "Show agi-test-model in the model picker" | It goes off; its hint is "Hidden from picker" | 3 s |
| 24 | Click that switch | It goes on: "Shown in picker" | 3 s |
| 25 | Click the bin on `QA Model` ("Remove custom model") | A box "Remove QA Model?" with "Its settings go with it. To use it again, add it once more." Click "Confirm": the row goes | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 27 | Loading | Reload | Only the start screen with the logo, never "No models reported for this agent yet." | 20 s |
| 28 | Loading | Set up AGI-RESUME | The models | 30 s |
| 29 | Repeated press | Click "Add custom model" | The field "Model ID" | 3 s |
| 30 | Repeated press | Type `qa-twice` | The words stand in the field | 2 s |
| 31 | Repeated press | Rapid-click "Add" | One row `qa-twice`, not five | 10 s |
| 32 | Session ends while idle | Set up AGI-SIGNOUT | The page stays, greyed, under "This browser was signed out. Pair it again to change these settings." with "Pair again" | 30 s |
| 33 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 34 | Session ends mid-action | Set up AGI-AGENTS | `qa-twice` is there once | 20 s |
| 35 | Session ends mid-action | Click "Add custom model" | The field "Model ID" | 3 s |
| 36 | Session ends mid-action | Type `qa-lost` | The words stand in the field | 2 s |
| 37 | Session ends mid-action | Set up AGI-SIGNOUT | The page stays, greyed, under "This browser was signed out. Pair it again to change these settings." with "Pair again" | 30 s |
| 38 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 39 | Input limits | Set up AGI-AGENTS | No row `qa-lost`: what was only typed is gone | 20 s |
| 40 | Input limits | Click "Add custom model" | The field "Model ID" | 3 s |
| 41 | Input limits | Click "Add" | Under the empty field "Enter a model slug." | 3 s |
| 42 | Input limits | Type `qa-twice` | The message goes as you type | 2 s |
| 43 | Input limits | Press Return | "That custom model is already saved." | 3 s |
| 44 | Input limits | Clear "Model ID" | The field is empty | 2 s |
| 45 | Input limits | Paste 257 letters `a` | The field holds them | 3 s |
| 46 | Input limits | Press Return | "Model slugs must be 256 characters or less." | 3 s |
| 47 | Input limits | Clear "Model ID" | The field is empty | 2 s |
| 48 | Input limits | Type `<b> 😀 سلام` | The words stand in the field | 2 s |
| 49 | Input limits | Press Return | A row with those characters as text | 10 s |
| 50 | Input limits | Click "Remove custom model" on that row, then "Confirm" | The row goes | 5 s |
| 51 | Empty | Look for "Filter models" | Without the box, mark this step and the next BLOCKED: the list is short | 3 s |
| 52 | Empty | Type `zzzz` into "Filter models" | "No models match." | 3 s |
| 53 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 54 | Error | Click the star of `agi-test-model` within 10 seconds | The star fills | 3 s |
| 55 | Error | Wait 30 seconds | The page stays, greyed, under "Reconnect ", the machine name and " to change its settings." | 40 s |
| 56 | Offline | Set up AGI-RESUME | The card comes back | 30 s |
| 57 | Offline | Look at the star of `agi-test-model` | Write whether it is filled: the frozen server may still take the press when it wakes | 10 s |
| 58 | Refresh | Reload | The order, the stars and the custom rows are as they were before the reload | 30 s |

### Pass

A custom model could be added, renamed, moved and removed, limits were said in words, and nothing was added twice.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the model rows in order.

### Reset

1. Click "Remove custom model" on `qa-twice` and every other row you added.
2. Turn every model on and empty every star.

## Flow CODE-SAGT-03: Add a second copy of the agent and remove it

Covers: `dialog:agi-code/add-provider-instance`, `panel:agi-code/provider-instance-card`, `menu:agi-code/provider-accent-color-picker`, `panel:agi-code/provider-wizard-authentication-step`, `panel:agi-code/provider-settings-panel`, `panel:agi-code/argument-rows`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Agents".
- State: One agent, "AGI". AGI-SECOND is done.
- Anchors: the Settings window, the line "Applying settings for All projects on" and a machine name, a list of agents at the left of the page and the chosen agent's card at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-AGENTS | The list of agents with "Add agent" under it | 10 s |
| 2 | Click "Add agent" | A dialog "Add agent" with "Add an account or set up an agent on " and the machine name. Under "Agent" only "AGI", and no "Show more" | 5 s |
| 3 | Click "Next" | "Label" with the grey words "e.g. Work", "Instance ID" with "Letters, digits, '-', or '_'.", and "Accent color" | 5 s |
| 4 | Type `QA Work` into "Label" | "Instance ID" reads "agi_qa_work" | 3 s |
| 5 | Click a colour dot under "Accent color" | It is marked | 2 s |
| 6 | Click "Add color" | "Custom hex accent color" and "Accent color hue" | 3 s |
| 7 | Press Escape | The colour box closes and the dialog stays | 3 s |
| 8 | Click "Clear color" | No colour is marked | 3 s |
| 9 | Click "Next" | The last step with "Program path", the button "Back" and the button "Add instance" | 3 s |
| 10 | Click "Add instance" | The dialog closes, a toast "Agent added" with "AGI instance 'agi_qa_work' was added.", and "QA Work" is chosen in the list | 15 s |
| 11 | Look at the card of "QA Work" | A bin button "Delete instance agi_qa_work" at its top; its list row is named "Select QA Work". If "Usage access for QA Work" shows, write it | 5 s |
| 12 | Click "Add variable" | A row with a name field showing "VARIABLE_NAME", a value field and a lock button | 3 s |
| 13 | Type `QA_NAME` into the name field | The words stand in the field | 2 s |
| 14 | Type `plain` into the value field | The words stand in the field | 2 s |
| 15 | Click the lock button ("Mark environment variable QA_NAME as sensitive") | Its hint reads "Sensitive, stored separately" instead of "Plain text", and the value is hidden | 3 s |
| 16 | Press Tab | The line "Sensitive values are stored separately and never returned to the app." | 5 s |
| 17 | Click "Remove environment variable QA_NAME" | The row goes | 3 s |
| 18 | Click "Delete instance agi_qa_work" | A box "Remove the QA Work agent?" with "Its saved settings, including any custom binary path, will be removed.", "Cancel" and "Confirm" | 5 s |
| 19 | Click "Confirm" | "QA Work" is gone from the list | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 21 | Loading | Click "Add agent" within 10 seconds | The dialog opens | 5 s |
| 22 | Loading | Wait 30 seconds | The dialog stays open with your words. Behind it the page reads "Reconnect ", the machine name and " to change its settings." | 40 s |
| 23 | Loading | Set up AGI-RESUME | The page comes back with no dialog | 30 s |
| 24 | Repeated press | Click "Add agent" | The dialog, at its first step, under "Agent" | 3 s |
| 25 | Repeated press | Click "Next" | The step with "Label" | 3 s |
| 26 | Repeated press | Type `QA Twice` | "Instance ID" reads "agi_qa_twice" | 2 s |
| 27 | Repeated press | Press Return | The step with "Add instance" | 5 s |
| 28 | Repeated press | Rapid-click "Add instance" | One "QA Twice" in the list and one toast | 15 s |
| 29 | Session ends while idle | Set up AGI-SIGNOUT | The page stays, greyed, under "This browser was signed out. Pair it again to change these settings." with "Pair again" | 30 s |
| 30 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 31 | Session ends mid-action | Set up AGI-AGENTS | "QA Twice" is there once | 20 s |
| 32 | Session ends mid-action | Click "Add agent" | The dialog "Add agent" | 3 s |
| 33 | Session ends mid-action | Set up AGI-SIGNOUT | The dialog stays open with your words. Behind it the page reads "This browser was signed out. Pair it again to change these settings." | 30 s |
| 34 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 35 | Input limits | Set up AGI-AGENTS | No new agent beside "AGI" and "QA Twice" | 20 s |
| 36 | Input limits | Click "Add agent" | The dialog "Add agent" | 3 s |
| 37 | Input limits | Click "Next" | "Instance ID" reads "agi_2" while "Label" is empty | 3 s |
| 38 | Input limits | Clear "Instance ID" | The field shows grey words ending "_work", with no error yet | 3 s |
| 39 | Input limits | Click "Next" | The step does not change and "Instance ID is required." shows | 3 s |
| 40 | Input limits | Type `1abc` into "Instance ID" | "Instance ID must start with a letter and use only letters, digits, '-', or '_'." | 3 s |
| 41 | Input limits | Clear "Instance ID" | "Instance ID is required." | 3 s |
| 42 | Input limits | Type `agi` | "An instance named 'agi' already exists." | 3 s |
| 43 | Input limits | Clear "Instance ID" | "Instance ID is required." | 3 s |
| 44 | Input limits | Paste 65 letters `a` | "Instance ID must be 64 characters or fewer." | 3 s |
| 45 | Input limits | Type `<b> 😀 سلام` into "Label" | The words show as text | 3 s |
| 46 | Empty | Press Escape | The dialog closes and Settings stays open | 3 s |
| 47 | Error | Click "Add agent" | The dialog "Add agent" | 3 s |
| 48 | Error | Click "Next" | The step with "Label" | 3 s |
| 49 | Error | Type `QA Never` into "Label" | "Instance ID" reads "agi_qa_never" | 2 s |
| 50 | Error | Press Return | The step with "Add instance" | 3 s |
| 51 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 52 | Error | Click "Add instance" within 10 seconds | The button reads "Adding..." and no success toast shows | 5 s |
| 53 | Error | Wait 30 seconds | The dialog is gone or a toast "Could not add the agent" shows, and never "Agent added" | 40 s |
| 54 | Offline | Set up AGI-RESUME | The page comes back | 30 s |
| 55 | Offline | Look at the list | Write whether "QA Never" is in it: the frozen server may still take the press when it wakes | 10 s |
| 56 | Refresh | Reload | The same list as before the reload | 30 s |

### Pass

A second copy was added once, its variable could be hidden, and removing it named what is lost.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the ID and the toast words.

### Reset

1. Delete "QA Twice" and "QA Never" with their bin buttons.

## Flow CODE-SAGT-04: Nothing of another company's agent is offered

Covers: `agi-code:/settings/providers`, `dialog:agi-code/add-codex-account`, `dialog:agi-code/chat-gpt-welcome-coordinator`, `menu:agi-code/chat-gpt-account-picker`, `panel:agi-code/chat-gpt-usage-button`, `panel:agi-code/codex-setup-section`, `panel:agi-code/open-router-sign-in`, `panel:agi-code/acp-registry-search-step`, `panel:agi-code/acp-session-management-section`, `panel:agi-code/provider-authentication-section`, `panel:agi-code/provider-setup-section`, `dialog:agi-code/secret-provider`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Agents".
- State: Only the AGI agent exists. Do not sign in to any other company's account. AGI-SECOND is done.
- Anchors: the Settings window, the line "Applying settings for All projects on" and a machine name, a list of agents at the left of the page and the chosen agent's card at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-AGENTS | Only "AGI" is in the list | 10 s |
| 2 | Click "Add agent" | Under "Agent" only "AGI": no "Connect a ChatGPT account instead", no "Show more" and no "Search registry" | 5 s |
| 3 | Press Escape | The dialog closes | 3 s |
| 4 | Look at the whole card of "AGI" from top to bottom | No button for another company's account: none of the words listed under "Needs more than this Mac" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Reload | The "Agents" page loads and no other company's button appears late | 20 s |
| 6 | Repeated press | Rapid-click the button "Refresh agent status" | One check, and still one agent in the list | 30 s |
| 7 | Session ends while idle | Set up AGI-SIGNOUT | The page stays, greyed, under "This browser was signed out. Pair it again to change these settings." with "Pair again" | 30 s |
| 8 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 9 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 10 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 11 | Input limits | Type `<b> 😀 سلام` into the box "Search" at the top left | "No settings found" | 3 s |
| 12 | Empty | Press Escape | The search box is empty and the list of pages is back | 3 s |
| 13 | Error | Click "Agents" | The page with the card of "AGI" | 5 s |
| 14 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 15 | Error | Wait 30 seconds | The page stays, greyed, under "Reconnect ", the machine name and " to change its settings." | 40 s |
| 16 | Offline | Set up AGI-RESUME | The page comes back with only "AGI" | 30 s |
| 17 | Refresh | Reload | The "Agents" page with only "AGI" | 20 s |

### Pass

Nothing of another company's agent was offered or signed in to.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the name of any control from the list that did show.

### Reset

1. Close the Settings window.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- The Codex agent, which this build does not offer: "Connect a ChatGPT account instead", "ChatGPT account to connect", "Use a different account", "Remove connection", "Account name" with "e.g. Personal or Work", "Finish later", "Manage usage", "Continue", "Continue with ChatGPT", "Open ChatGPT sign-in", "Open sign-in page", "Signing in...", "Finishing sign-in...", "ChatGPT sign-in redirect URL", "Paste the URL from the sign-in tab", "Try sign-in in your browser", "Other ways to connect", "Having trouble signing in?", "Retry connection", "Update Codex", "Change account", "Disconnect", "Setting up...", "Reconnect account", "Use existing CLI".
- An agent that signs in to OpenRouter: "Sign in with OpenRouter", "Code from OpenRouter", "Sign in again".
- The open agent registry: "Search ACP Registry", "Search agents…", "Enter manually", "Local ACP command", "Local ACP", "Search registry", "More agents", "Open documentation for", "Docs", "Open source for", "Source", "Already added", "Downloading", "Preparing", "Added", "Add", "Configure manually", "Sign in to Codex", "Continue to sign-in".
- Registry agents' own sessions and providers: "List sessions", "Loading", "Refresh", "Import", "Importing", "Imported", "Delete", "Deleting", "Load more", "List agents", "Save", "Saving", "Disable", "base URL", "https://api.example.com", "write-only headers JSON", "Write-only headers JSON, e.g. {}", "Log out", "Logging out".
- Other kinds of agent: "Sign out", "Connect", "Sign in", "Open browser", "Copy sign-in link", "Cancel sign-in", "Retry sign-in", "Change account", "Add argument", "Remove argument", "Clear" beside a saved secret field.
- An agent this app installs itself: "Retry setup status", "Cancel installation", "Remove downloaded runtime".
- A newer AGI release: "Updating", "Copy update command", "Copy command", "or, update manually using".
- 1Password on the machine, reached from "Secrets": a dialog with "my.1password.com", "Personal", "Name" and "Account".
- "Done" and "Skip for now" in "Add agent": the sign-in step of a registry agent.
- Speech models belong to "Voice": "Search models", "Search languages", "All languages", "Downloaded only".
- A second machine: "Devices", "Loading devices", "Reading connected execution environments.", "Device unavailable", "Reconnect this device to set up its agent, or select another device." A project chosen at the top: "Reset to the device setting".
- A session that may look but not change: "Limited permissions".
