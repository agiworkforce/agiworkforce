# AGI Code: issues, workflows and the usage page

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The "Usage" page with its periods, limits and model prices, the "Workflows" page and the "Issues" page. What needs GitHub, another company's agent or a running workflow is in the last flow.

## Covers

- `agi-code:/issues`
- `agi-code:/usage`
- `agi-code:/workflows`
- `dialog:agi-code/issue-thread-links`
- `dialog:agi-code/usage-access`
- `dialog:agi-code/usage-limits`
- `dialog:agi-code/usage-model`
- `dialog:agi-code/usage-price-overrides`
- `menu:agi-code/issue-comment-composer`
- `menu:agi-code/issue-detail-panel`
- `menu:agi-code/issue-list-filter-pickers`
- `menu:agi-code/issues-page`
- `menu:agi-code/usage-page`
- `panel:agi-code/issue-detail-ghost`
- `panel:agi-code/issue-row`
- `panel:agi-code/usage-limits-pooled`
- `panel:agi-code/workflow-definition-editor`
- `panel:agi-code/workflow-inbox`
- `panel:agi-code/workflow-references`
- `panel:agi-code/workflow-run-feed`
- `panel:agi-code/workflows-page`
- `shortcut:agi-code/usage-cost`
- `shortcut:agi-code/usage-limits`
- `shortcut:agi-code/usage-open`
- `shortcut:agi-code/usage-period-day`
- `shortcut:agi-code/usage-period-month`
- `shortcut:agi-code/usage-period-quarter`
- `shortcut:agi-code/usage-period-week`
- `shortcut:agi-code/usage-tokens`

## Set up for this file

Use the shared steps in the README (AGI-START, AGI-PROJECT, AGI-PAUSE, AGI-RESUME, AGI-STOP, AGI-AGAIN, AGI-SECOND, AGI-SIGNOUT, AGI-SIGNIN). Do AGI-SECOND before step 1 of every flow. AGI-GITHUB is only for the last flow, so CODE-IWU-01 to 04 run with "code" as the only project and no GitHub.

- **AGI-GITHUB.** A person, not the tester, does this once, on a macOS user that is signed in to no other GitHub account: make the test account `agi-qa-test`, its repository `agi-qa-test/agi-qa-sandbox` with a file `hello.txt`, and Run `gh auth login` as that account. Then Run `cd ~/agi-qa-files && gh repo clone agi-qa-test/agi-qa-sandbox`, and add the folder `~/agi-qa-files/agi-qa-sandbox` as a project with "Add project", "Local folder". The only projects in AGI Code are "code" and "agi-qa-sandbox".
- **AGI-CHECK.** Before every flow that uses GitHub, Run `gh auth status`. It must name `agi-qa-test` and no other account. With any other name, stop and ask a person.

## Flow CODE-IWU-01: Read the usage page by period and by measure

Covers: `agi-code:/usage`, `menu:agi-code/usage-page`, `dialog:agi-code/usage-access`, `dialog:agi-code/usage-model`, `shortcut:agi-code/usage-open`, `shortcut:agi-code/usage-cost`, `shortcut:agi-code/usage-tokens`, `shortcut:agi-code/usage-limits`, `shortcut:agi-code/usage-period-day`, `shortcut:agi-code/usage-period-week`, `shortcut:agi-code/usage-period-month`, `shortcut:agi-code/usage-period-quarter`, `dialog:agi-code/usage-limits`, `panel:agi-code/usage-limits-pooled`

First run: to confirm

### Preconditions and visual anchors

- Start: The app is open at a thread, window 1280 by 800.
- State: One answered message `QA short` in project "code".
- Anchors: the icons at the bottom left of the sidebar, one of them a small chart named "Usage".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press ⌘ + U | The page "Usage". On a first visit "Limits" is selected, with "No agent on the selected environments reports subscription limits." | 10 s |
| 2 | Look for a box "Show agent usage?" | None with AGI as the only agent; if it shows, another agent is installed: write its name | 5 s |
| 3 | Look at the top right | "Usage metric" with "Cost", "Tokens" and "Limits", and "Refresh limits". No period choices while "Limits" is selected | 3 s |
| 4 | Click "Cost" | "Usage period" choices "Past 24h", "7 days", "30 days" and "90 days" appear, with "30 days" selected, and the button is "Refresh usage" | 10 s |
| 5 | Click "7 days" | "7 days" is selected and the dates beside "Usage" change | 10 s |
| 6 | Click "Past 24h" | The totals are by hour: "Hourly cost" | 10 s |
| 7 | Click "30 days" | "Daily cost" | 10 s |
| 8 | Click "90 days" | "90 days" is selected and the dates reach back 90 days | 20 s |
| 9 | Click "Cost" | "Totals" with a cost, "API estimate", and "Breakdown". With nothing read, "No activity in this window." | 10 s |
| 10 | Click "Tokens" | "Processed tokens", "Cached input", "Uncached input" | 5 s |
| 11 | Click "Limits" | The period choices are gone and the limits sentence is back | 10 s |
| 12 | Press C | "Cost" is selected | 3 s |
| 13 | Press T | "Tokens" is selected | 3 s |
| 14 | Press L | "Limits" is selected | 3 s |
| 15 | Press C | "Cost" is selected again | 3 s |
| 16 | Press Command Shift 1 | "Past 24h" | 3 s |
| 17 | Press Command Shift 2 | "7 days" | 3 s |
| 18 | Press Command Option 3 | "30 days" | 3 s |
| 19 | Press Command Option 4 | "90 days" | 3 s |
| 20 | Click "Model" above the breakdown | The rows are models | 3 s |
| 21 | Click "Day" above the breakdown | "Usage breakdown" rows are days. In "Past 24h" the choice reads "Hour" | 3 s |
| 22 | Click a model row if there is one | A small box with "Cost", "Tokens", "Per 1M tokens", "Cache hit", "Cost by type", "Tokens by type", "Cost by speed" and "Set price" | 5 s |
| 23 | Press Escape | The box closes | 3 s |
| 24 | Look at the filters | "All environments", "All agents" and "Model prices" | 3 s |
| 25 | Click "Refresh usage" | The icon turns, then the numbers stay or update | 30 s |
| 26 | Click "Back" at the bottom of the sidebar | The thread you came from | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 28 | Loading | Press ⌘ + U | The page shows "Scanning…", "Connecting…" or grey shapes, never zero as a fact | 10 s |
| 29 | Loading | Set up AGI-RESUME | The numbers arrive | 60 s |
| 30 | Repeated press | Rapid-click "Refresh usage" | The arrow is greyed out while it spins, then can be pressed again | 30 s |
| 31 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on its page; no pairing page | 30 s |
| 32 | Session ends while idle | Click "Refresh usage" | No new numbers | 15 s |
| 33 | Session ends mid-action | Set up AGI-SIGNIN | The app opens again | 30 s |
| 34 | Session ends mid-action | Press ⌘ + U | The period and measure you chose are kept | 10 s |
| 35 | Input limits | Look | No box to type in on this page | 3 s |
| 36 | Input limits | Press ⌘ + Shift + 9 | Nothing changes: no period has that key | 3 s |
| 37 | Empty | Click "Past 24h" on a machine with no message today | "No activity in this window." | 10 s |
| 38 | Error | Set up AGI-STOP | The terminal prompt returns in Terminal 5 | 20 s |
| 39 | Error | Click "Refresh usage" | A line with the machine name and an error, "Unavailable", or "Some environments could not report usage". The old numbers are not shown as new | 30 s |
| 40 | Offline | Click "7 days" | The period reads "7 days" and no new numbers arrive | 20 s |
| 41 | Offline | Set up AGI-AGAIN | Terminal 5 prints a pairing address again | 60 s |
| 42 | Offline | Click "Refresh usage" | The numbers | 60 s |
| 43 | Refresh | Reload | The same period and measure | 30 s |

### Pass

Every period and measure could be chosen by click and by key, and nothing was shown as zero while unknown.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the period, the measure and the totals.

### Reset

1. Click "Cost" and "30 days".

## Flow CODE-IWU-02: Set the price of a model by hand

Covers: `menu:agi-code/usage-page`, `dialog:agi-code/usage-price-overrides`

First run: to confirm

### Preconditions and visual anchors

- Start: The app is open at "Usage", window 1280 by 800.
- State: No price was set by hand.
- Anchors: the button "Model prices" among the filters.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press ⌘ + U | The "Usage" page | 10 s |
| 2 | Click "Model prices" | A box "Custom model prices" with "Apply to", "USD / million tokens", a table with "Model ID" and "Map to", "Add model price" and "Save changes" | 10 s |
| 3 | Click "Add model price" | A new row with "Model ID" (named "New model ID"), price fields with grey "0.00" and, for the cache prices, grey "Input rate", a field "Map new model to model" with grey "Optional", and "Remove new model" | 5 s |
| 4 | Type `qa-model` into "Model ID" | The words stand in the field | 2 s |
| 5 | Type `1` into "Input price for qa-model" | The digit stands in the field | 2 s |
| 6 | Type `2` into "Output price for qa-model" | The digit stands in the field | 2 s |
| 7 | Click "Save changes" | "Saving…" then the row is kept | 15 s |
| 8 | Click "Reset price for qa-model to automatic" | The row is marked to be reset, and "Undo reset for qa-model" shows | 3 s |
| 9 | Click "Undo reset for qa-model" | The mark goes | 3 s |
| 10 | Click "Add model price" | A second new row | 3 s |
| 11 | Click "Remove new model" | It is removed | 3 s |
| 12 | Click "Add model price" | A new row | 3 s |
| 13 | Click "Discard changes" | The new row goes; after a failed save this button reads "Discard pending changes" | 3 s |
| 14 | Look for "Retry failed saves" | Only after a failed save | 3 s |
| 15 | Click "Reset price for qa-model to automatic" | The mark | 3 s |
| 16 | Click "Save changes" | The row `qa-model` is gone | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 18 | Loading | Click "Model prices" | The box does not open with a price of zero as a fact: its fields are empty or greyed out | 10 s |
| 19 | Loading | Set up AGI-RESUME | The table | 30 s |
| 20 | Repeated press | Click "Add model price" | A new row for `qa-twice` once you type its name and the prices `1` and `2` in it | 15 s |
| 21 | Repeated press | Rapid-click "Save changes" | One row `qa-twice` | 15 s |
| 22 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on its page; no pairing page | 30 s |
| 23 | Session ends while idle | Click "Save changes" after changing the input rate | Nothing is saved | 15 s |
| 24 | Session ends mid-action | Set up AGI-SIGNIN | The app opens again | 30 s |
| 25 | Session ends mid-action | Click "Model prices" | `qa-twice` with its old price | 15 s |
| 26 | Input limits | Click "Add model price" | A new row | 3 s |
| 27 | Input limits | Click "Save changes" | "Save changes" stays greyed out: an empty row saves nothing | 3 s |
| 28 | Input limits | Type `qa-twice` into "Model ID" | "This model already has a row. Edit its prices there." | 3 s |
| 29 | Input limits | Type `<b> 😀 سلام` over it | The characters show as text | 3 s |
| 30 | Input limits | Type `-1` into "Input rate" | The minus sign is not taken into the field | 3 s |
| 31 | Input limits | Click "Remove new model" | The row goes | 3 s |
| 32 | Empty | Click "Reset price for qa-twice to automatic" | "Save changes" is ready | 5 s |
| 33 | Empty | Click "Save changes" | No row added by hand remains | 15 s |
| 34 | Error | Set up AGI-STOP | The terminal prompt returns in Terminal 5 | 20 s |
| 35 | Error | Click "Add model price" | The fields of the table are greyed out and nothing can be saved | 20 s |
| 36 | Offline | Press Escape | The box closes | 5 s |
| 37 | Offline | Set up AGI-AGAIN | Terminal 5 prints a pairing address again | 60 s |
| 38 | Refresh | Reload | Only the saved prices | 30 s |

### Pass

A price was saved once, refused inputs said why, and everything added was removed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the model ID and the prices typed.

### Reset

1. Reset the rows `qa-model` and `qa-twice` and click "Save changes".

## Flow CODE-IWU-03: Turn workflows on and make a workflow file

Covers: `agi-code:/workflows`, `panel:agi-code/workflows-page`, `panel:agi-code/workflow-definition-editor`, `panel:agi-code/workflow-inbox`, `panel:agi-code/workflow-references`, `panel:agi-code/workflow-run-feed`

First run: to confirm

### Preconditions and visual anchors

- Start: The app is open, window 1280 by 800.
- State: "Workflows" is off in Settings, "Labs". No workflow file exists.
- Anchors: the gear (Settings) at the bottom left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press ⌘ + K | The command palette | 3 s |
| 2 | Type `workflows` | No line "Open workflows" | 3 s |
| 3 | Press Escape | The palette closes | 3 s |
| 4 | Click the gear (Settings) | The Settings window | 5 s |
| 5 | Click "Labs" | The row "Workflows" | 3 s |
| 6 | Click the switch "Workflows" | It is on | 5 s |
| 7 | Press Escape | Settings closes | 3 s |
| 8 | Press ⌘ + K | The command palette | 3 s |
| 9 | Type `workflows` | "Open workflows" | 3 s |
| 10 | Press Return | The page "Workflows" with "No workflow runs yet" and "A workflow ties agents, code, schedules and questions to you into one run that survives restarts." | 10 s |
| 11 | Click "Definitions" | A sentence that names the folder where each file "defines workflows", "New file", and "No workflows yet. Make the first file here, or ask an agent to write one in that folder." | 10 s |
| 12 | Click "New file" | A field "File name" with the grey words "release.ts" | 3 s |
| 13 | Type `qa.ts` | The words stand in the field | 2 s |
| 14 | Click "Create" | An editor for "qa.ts" with a starting text that names "my-workflow"; its first line is `const { workflow, step, agent, ask, stop } = AGI;`. The file is not saved yet | 10 s |
| 15 | Click "Save" | "Checking…", then "Saved and running" | 30 s |
| 16 | Click the three dots or right-click "qa.ts" | "Copy path", and "Copy file" where the browser allows it | 5 s |
| 17 | Choose "Copy path" | The path of the file is copied | 3 s |
| 18 | Click "How to show workflows" if shown | "Needs you" and "All runs" | 3 s |
| 19 | Click "All runs" | "No workflow runs yet", or the list with "Has not run yet." | 10 s |
| 20 | Click "Definitions" | The file `qa.ts`. A file with a fault reads "Does not load", an empty one "Defines no workflows" | 5 s |
| 21 | Click "qa.ts" | The editor | 5 s |
| 22 | Type one letter `x` at the start of the first line | "Unsaved changes" and "Save" can be clicked | 3 s |
| 23 | Click "Save" | "Not saved. Nothing changed on the server." or "Saved, but it does not run yet.", with a line number and the fault. The server decides which: write it | 30 s |
| 24 | Press ⌘ + Z | The letter goes. If the file was changed by another program, "Load the file and drop my changes" shows | 3 s |
| 25 | Click "Delete" | A box "Delete qa.ts? The workflows it defines can no longer be started." with "Cancel" and "Confirm" | 5 s |
| 26 | Click "Confirm" | "No workflows yet." with "New file" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 28 | Loading | Click "Definitions" | "Loading the workflow files…" or "Loading the editor…" | 10 s |
| 29 | Loading | Set up AGI-RESUME | The files | 30 s |
| 30 | Repeated press | Click "New file" | The field | 3 s |
| 31 | Repeated press | Type `two.ts` | The words stand in the field | 2 s |
| 32 | Repeated press | Rapid-click "Create" | One editor "two.ts" opens; nothing is on disk until "Save" | 10 s |
| 33 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on its page; no pairing page | 30 s |
| 34 | Session ends while idle | Click "Save" | Nothing is saved | 15 s |
| 35 | Session ends mid-action | Set up AGI-SIGNIN | The app opens again | 30 s |
| 36 | Session ends mid-action | Click "Definitions" | Only saved files are listed | 10 s |
| 37 | Input limits | Click "New file" | The field | 3 s |
| 38 | Input limits | Click "Create" with no name | Nothing happens and the field stays | 3 s |
| 39 | Input limits | Type `<b> 😀 سلام` into "File name" | The words stand in the field | 2 s |
| 40 | Input limits | Click "Create" | An editor opens whose name is those characters with ".ts" after them, shown as text; do not save it | 10 s |
| 41 | Input limits | Click "Definitions" | A box "Leave without saving? Your changes to this file are lost." with "Cancel" and "Confirm" | 3 s |
| 42 | Input limits | Click "Confirm" | The list of files, without that name | 5 s |
| 43 | Empty | Click "All runs" with no file | "No workflow runs yet" with a link "Definitions" | 10 s |
| 44 | Error | Set up AGI-STOP | The terminal prompt returns in Terminal 5 | 20 s |
| 45 | Error | Look | "is not connected" with "Its workflows show again when it reconnects." | 30 s |
| 46 | Offline | Set up AGI-AGAIN | Terminal 5 prints a pairing address again | 60 s |
| 47 | Offline | Click "Definitions" | The files | 30 s |
| 48 | Refresh | Reload | The "Workflows" page with the same tab and files | 30 s |

### Pass

Workflows stayed hidden while off, a file was made and checked, a fault named its line, and delete asked first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the words the editor showed.

### Reset

1. Delete `two.ts` and `qa.ts`. Turn "Workflows" off in Settings, "Labs".

## Flow CODE-IWU-04: Open the Issues page with no issue tracker

Covers: `agi-code:/issues`, `menu:agi-code/issues-page`, `menu:agi-code/issue-list-filter-pickers`, `panel:agi-code/issue-row`

First run: to confirm

### Preconditions and visual anchors

- Start: The app is open, window 1280 by 800.
- State: The only project is "code", with no GitHub address.
- Anchors: the icons at the bottom left, one named "Issues". The icon shows only when the machine can read issues.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the icon "Issues" at the bottom of the sidebar | The page "Issues" | 10 s |
| 2 | Look at the middle | "No trackers to read" with "Add a project whose remote is on a supported tracker." | 30 s |
| 3 | Click the box "Search issues" | The cursor is in it | 3 s |
| 4 | Type `nothing-here` | Still "No trackers to read" | 30 s |
| 5 | Clear the box | The page as before | 5 s |
| 6 | Click "State" | "Open", "Closed" and "All" | 3 s |
| 7 | Press Escape | It closes | 3 s |
| 8 | Click "Involvement" | "Everyone", "Assigned to me", "Opened by me" and "Mentioning me" | 3 s |
| 9 | Press Escape | It closes | 3 s |
| 10 | Click "Sort issues" | "Recently updated" and "Newest" among the orders | 3 s |
| 11 | Press Escape | It closes | 3 s |
| 12 | Click "Refresh issues" | The icon turns, then stops | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 14 | Loading | Reload | Only the start screen with the logo | 20 s |
| 15 | Loading | Set up AGI-RESUME | The page | 30 s |
| 16 | Repeated press | Rapid-click "Refresh issues" | The page still says "No trackers to read", once | 30 s |
| 17 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on its page; no pairing page | 30 s |
| 18 | Session ends while idle | Click "Refresh issues" | No list loads | 15 s |
| 19 | Session ends mid-action | Set up AGI-SIGNIN | The app opens again | 30 s |
| 20 | Input limits | Type `<b> 😀 سلام` into "Search issues" | The words show as text in the box | 30 s |
| 21 | Input limits | Paste 2000 letters `a` into it | The page stays usable | 10 s |
| 22 | Input limits | Clear the box | The box is empty | 3 s |
| 23 | Empty | Look with no filter | "No trackers to read" | 10 s |
| 24 | Error | Set up AGI-STOP | The terminal prompt returns in Terminal 5 | 20 s |
| 25 | Error | Click "Refresh issues" | No list appears | 30 s |
| 26 | Offline | Set up AGI-AGAIN | Terminal 5 prints a pairing address again | 60 s |
| 27 | Offline | Click "Refresh issues" | "No trackers to read" | 30 s |
| 28 | Refresh | Reload | The same filters | 30 s |

### Pass

The page said why it had nothing, and no list was invented.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the words in the middle.

### Reset

1. Set every filter back and click "Back".

## Flow CODE-IWU-05: Read and change one GitHub issue

Covers: `menu:agi-code/issue-detail-panel`, `menu:agi-code/issue-comment-composer`, `dialog:agi-code/issue-thread-links`, `panel:agi-code/issue-detail-ghost`, `panel:agi-code/issue-row`

First run: to confirm

### Preconditions and visual anchors

- Start: Do AGI-GITHUB and AGI-CHECK as `agi-code/pull-requests-list-and-detail.md` writes them. In the sandbox folder Run `gh issue create --title 'QA issue' --body 'QA body'`.
- State: The issue is open with no comment and no label. AGI-SECOND is done.
- Anchors: The page "Issues" with the row "QA issue".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the icon "Issues" in the sidebar | The row "QA issue" with its number | 30 s |
| 2 | Click the row "QA issue" | The issue with "Description" "QA body", "Labels", "Assignees", "Activity" with "Nothing has happened here yet." and a box "Leave a comment" | 15 s |
| 3 | Click the pencil by the title ("Edit title") | A field "Issue title" with "Save" and "Cancel" | 3 s |
| 4 | Click "Cancel" | The title "QA issue" | 3 s |
| 5 | Click the pencil by the description ("Edit description") | A writing box with "QA body" | 3 s |
| 6 | Click "Cancel" | "QA body" | 3 s |
| 7 | Click "Change labels" | A list with "Search labels" and the repository's labels | 10 s |
| 8 | Press Escape | The list closes | 3 s |
| 9 | Click "Change assignees" | A list with "Search people" and your account | 10 s |
| 10 | Press Escape | The list closes | 3 s |
| 11 | Click "Leave a comment" | The cursor is in the box (named "Add a comment") | 3 s |
| 12 | Type `QA issue note` | The words stand in the box | 2 s |
| 13 | Click "Comment" | "Posting comment", then the comment once, also on GitHub. No "Internal note" or "Reply to customer": those are for support trackers | 30 s |
| 14 | Click the circle arrow ("Refresh issue") | The same issue with one comment | 30 s |
| 15 | Click the button "Link to thread" of the issue | A list with "Link issue to a thread" | 5 s |
| 16 | Press Escape | The list closes and nothing is linked | 3 s |
| 17 | Look at the issue number | It is a link named "Open #" the number " on GitHub". Do not follow it | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 19 | Loading | Reload | Only the start screen with the logo | 20 s |
| 20 | Loading | Set up AGI-RESUME | The page "Issues" with "QA issue" | 30 s |
| 21 | Repeated press | Click the row "QA issue" | The issue | 15 s |
| 22 | Repeated press | Type `once` into "Leave a comment" | The word stands in the box | 2 s |
| 23 | Repeated press | Rapid-click "Comment" | Exactly one comment "once" on GitHub | 30 s |
| 24 | Session ends while idle | Type `never` into "Leave a comment" | The word stands in the box | 2 s |
| 25 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on the issue | 30 s |
| 26 | Session ends mid-action | Click "Comment" | A toast "The comment could not be posted" and no comment on GitHub | 30 s |
| 27 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 28 | Input limits | Click the icon "Issues" in the sidebar | The list | 30 s |
| 29 | Input limits | Click the row "QA issue" | The issue with the comments "QA issue note" and "once" only | 15 s |
| 30 | Input limits | Clear "Leave a comment" | "Comment" is greyed out | 3 s |
| 31 | Input limits | Type `<b> 😀 سلام` | The characters show as text | 2 s |
| 32 | Input limits | Press Command Return | The comment shows those characters as text | 30 s |
| 33 | Empty | Click the icon "Issues" in the sidebar | The list | 30 s |
| 34 | Empty | Run `gh issue close` with the issue's number in the sandbox folder | Terminal says it is closed | 30 s |
| 35 | Empty | Click "Refresh issues" | "No issues under these filters." with "State" at "Open" | 30 s |
| 36 | Error | Click "State" | "Open", "Closed" and "All" | 3 s |
| 37 | Error | Choose "All" | The row "QA issue", closed | 30 s |
| 38 | Error | Click the row "QA issue" | The issue | 15 s |
| 39 | Error | Type `later` into "Leave a comment" | The word stands in the box | 2 s |
| 40 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 41 | Error | Wait 30 seconds | The word stays in the box | 40 s |
| 42 | Offline | Click "Comment" | A toast "The comment could not be posted" and the word stays | 30 s |
| 43 | Offline | Set up AGI-RESUME | The command returns without words | 30 s |
| 44 | Offline | Click "Comment" | "Posting comment", then exactly one comment "later" | 30 s |
| 45 | Refresh | Reload | The issue with each comment once | 30 s |

### Pass

Each comment reached GitHub once, and a failed post kept the words.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write what GitHub shows.

### Reset

1. Delete the test issue on GitHub and close the private window.

## Needs more than this Mac

These cannot be produced by the steps above. When one shows, write where.

- Another agent with a subscription: "Show agent usage?" with "Don't allow" and "Allow", "Could not save usage access", bars with "Ahead of pace: spending faster than the window elapses", "On pace with the window", "Under pace: headroom left for the rest of the window", "The line is where even spending would be.", "Resets ", "Use a reset credit?", "Use credit", "Using…", "Manage usage", "ChatGPT shared usage".
- A workflow that runs: "Needs you", "All runs", "All workflows", "All kinds", "Kind of question", "Order", "Oldest first", "Newest first", "Filter runs", "Filter questions", "Filter", "Runs", "Questions", "Nothing waits on you.", "Has not run yet.", "Hide skipped", "Show 1 skipped", "The picked run", "Back to the list", "Back to the list of runs", "Back to the runs", "Open run" (key O), "Open the file", "Cancel run", "Stop", "Resume", "Watch live", "Show more", "Show less", "Transcript", "Part of", "Go to decision", "Add a reason", "Ask the agent first", "Reason for", "Reason (r). Goes with whichever answer you pick.", "Why, in a sentence. It goes with whichever answer you pick.", "Cancel", "Esc", "Back to decision", "Back to run", "Back to question", "Open on its own page", "Show all", "Workflow runs", "may be stalled", "What the run touched", "Steps so far".
- Many comments, a linked thread or a support tracker: "Load older comments", "Loading…", "Unlink from thread", "Unlink from this thread", "Link to this thread", "Linked threads", "Linked pull requests", "Closes this issue", "Internal note", "Reply to customer", "Read-only".
- More than one project or tracker: "Search projects", "Show all", "Show all projects", "Every project is hidden", "Search people", "Assignee", "Anyone", "Filter by tracker", "Load more".
