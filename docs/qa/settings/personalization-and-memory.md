# Settings: Personalization, instructions and memory

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The "Personalization" entry of the settings window: the style of answers, your instructions, what you say about yourself, and memory. Memory in chats and projects is tested in the chat and project files.

## Covers

- `settings:web/personalization`
- `web:/settings/memory`
- `panel:web/personalization-section`
- `panel:web/memory-section`
- `panel:web/memory-editor`
- `panel:web/cloud-memory-unavailable`
- `panel:web/memory-conflicts`
- `panel:web/memory-summary-card`
- `panel:web/memory-exclusions`
- `dialog:web/import-memory`

## Flow SET-PERS-01: Set the style, the instructions and who you are

Covers: `settings:web/personalization`, `panel:web/personalization-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/personalization`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: every list is at its default and both boxes are empty. The sidebar holds at least one chat.
- Anchors: the title "Personalization"; the headings "Style and tone", "Characteristics", "Instructions for AGI", "About you" and "Memory".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the list "Response style" | "Default", "Concise", "Explanatory", "Learning" and "Formal", under "The overall voice AGI answers in." | 10 s |
| 2 | Choose `Concise` | The word "Saved" under the title | 5 s |
| 3 | Click the list "Response length" | "Default", "Shorter" and "Longer" | 3 s |
| 4 | Choose `Shorter` | The word "Saved" under the title | 5 s |
| 5 | Click the list "Technical level" | "Not set", "Beginner", "Intermediate" and "Expert" | 3 s |
| 6 | Choose `Expert` | The word "Saved" under the title | 5 s |
| 7 | Click the list "Preferred formatting" | "Not set", "Prose", "Bullet lists", "Headings and bullets" and "Tables and code" | 3 s |
| 8 | Choose `Prose` | The word "Saved" under the title | 5 s |
| 9 | Click the list "Response language" | "Match my message", "English" and "Español" | 3 s |
| 10 | Press Escape | The list closes | 2 s |
| 11 | Press the Down arrow | The list "Response language" opens again. No chat in the sidebar behind the window gets a ring | 2 s |
| 12 | Press Return | The list closes with "Match my message" chosen; the address does not change to a chat | 3 s |
| 13 | Look at "Characteristics" | "Adjust these on top of your response style." and four lists "Warmth", "Enthusiasm", "Headers and lists" and "Emoji", each on "Default" with "Less" and "More" | 3 s |
| 14 | Choose `Less` in "Emoji" | The word "Saved" under the title | 5 s |
| 15 | Click "Reset response style" | A toast "Response style is back to the defaults." and every list above is at its default | 5 s |
| 16 | Click the box under "Instructions for AGI" (grey words "e.g. when learning new concepts, I find analogies particularly helpful") | The cursor is in it, under "AGI keeps these in mind in every chat." | 2 s |
| 17 | Type `Call every example by the name QA.` | The count at its bottom right says "34 / 2000" and then "Saved" shows | 5 s |
| 18 | Click the switch "Apply instructions for AGI" | It is off and the line says "Off. Your instructions are kept and not sent to the model." The words stay in the box | 5 s |
| 19 | Click the switch "Apply instructions for AGI" | It is on again | 5 s |
| 20 | Clear the field "What should AGI call you?" | Grey words "Nickname or first name", under "Leave empty to skip names." | 3 s |
| 21 | Type `Vela` | The word "Saved" under the title | 5 s |
| 22 | Click the list "What best describes your work?" | "Select a role...", "Software engineering", other roles and "Other" | 3 s |
| 23 | Choose `Education` | The word "Saved" under the title | 5 s |
| 24 | Click the box "More about you" (grey words "e.g. I run a small bakery and I am learning to code in the evenings") | The cursor is in it, under "Interests, values or background AGI should keep in mind." | 3 s |
| 25 | Type `I test software.` | "16 / 1500" and "Saved" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Refresh | Reload | The nickname "Vela", the role "Education", both texts and the lists as left | 20 s |
| 27 | Input limits | Clear the field "More about you" | "0 / 1500" | 3 s |
| 28 | Input limits | Paste 1600 letters `a` | The box holds 1500 and the count says "1500 / 1500" | 5 s |
| 29 | Input limits | Clear the field "More about you" | "0 / 1500" | 3 s |
| 30 | Input limits | Type `<b>😀 سلام` | The characters stand as typed | 3 s |
| 31 | Input limits | Clear the field "What should AGI call you?" | The field is empty | 3 s |
| 32 | Input limits | Type 61 letters `a` | The field holds 60 | 10 s |
| 33 | Repeated press | Rapid-click "Reset response style" | The toast "Response style is back to the defaults." may stack once per press, and the lists stay at their defaults | 5 s |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 35 | Loading | Reload | "Loading personalization…" and greyed out controls until the saved values are there; no default value is shown as if saved | 40 s |
| 36 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 38 | Error | Reload | "The network gate answered instead of the server." under the title with "Retry", and the controls greyed out | 30 s |
| 39 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 40 | Error | Click "Retry" | The saved values are back | 15 s |
| 41 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 42 | Offline | Type ` x` at the end of "More about you" | "You appear to be offline. Check your connection." under the title with "Try again"; your words stay | 20 s |
| 43 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 44 | Offline | Click "Try again" | The word "Saved" under the title | 15 s |
| 45 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the values | 5 s |
| 46 | Session ends mid-action | Type ` lost` at the end of "More about you" | "Your session has expired. Sign in again to continue." under the title with "Try again"; the page does not go to sign-in by itself | 15 s |
| 47 | Session ends mid-action | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 48 | Session ends while idle | Open `http://localhost:3000/chat#settings/personalization` | "More about you" does not end in "lost" | 15 s |
| 49 | Empty | Set up SIGN-IN new | A new account's chat page | 30 s |
| 50 | Empty | Open `http://localhost:3000/chat#settings/personalization` | Every list at its default, empty boxes "0 / 2000" and "0 / 1500" | 15 s |

### Pass

Every choice saved itself and said "Saved", came back after a reload, a long text stopped at its limit and a failed save kept the words.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. As `premium`: click "Reset response style", clear both boxes, set the role to "Select a role..." and the nickname as it was.

## Flow SET-MEM-02: Add, change, pin, find and delete memories

Covers: `panel:web/memory-section`, `panel:web/memory-editor`, `panel:web/cloud-memory-unavailable`, `web:/settings/memory`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/memory`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no saved memory. "Persistent memory" is off on a reset account: turn it on.
- Anchors: the window on "Personalization"; the heading "Memory" with "How memory works", the switch "Persistent memory" and lower down the field "Add a new fact".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Memory" | "Facts saved in your selected Cloud workspace. Device-local and offline memories are separate and are not shown or uploaded here.", "0 saved memories", and greyed out "Export memories", "Manage memories" and "Clear all memories" | 15 s |
| 2 | Scroll to "Add a new fact" | "Saved to your Cloud account, available on every signed-in device.", grey words "Example: I prefer Python over JavaScript for data work.", "0 / 20000" and "No cloud memory facts yet. Add one above and it will be available to your Cloud conversations." | 10 s |
| 3 | Type `QA likes green tea.` in "Add a new fact" | The count rises and "Add" can be pressed | 3 s |
| 4 | Click "Add" | The box empties and a memory "QA likes green tea." with "Added by you · Updated today" | 15 s |
| 5 | Click the memory's words (read aloud as "Edit memory: QA likes green tea.") | A box holding the words (read aloud as "Editing memory: QA likes green tea.") with "Cancel" and "Save" | 3 s |
| 6 | Type ` Daily.` at the end | The words are added | 2 s |
| 7 | Click "Save" | The memory reads "QA likes green tea. Daily." | 10 s |
| 8 | Click the pin on the memory ("Pin memory") | The pin is marked and is now "Unpin memory" | 10 s |
| 9 | Click the pin ("Unpin memory") | It is not marked | 10 s |
| 10 | Type `tea` in "Search memory" | The memory stays | 3 s |
| 11 | Scroll to the top of "Memory" | "1 saved memory" and the three buttons can be pressed | 3 s |
| 12 | Click "Export memories" | "Exporting…", then a file arrives in the Downloads folder | 20 s |
| 13 | Click "Manage memories" | The page scrolls to the list of memories | 5 s |
| 14 | Click the bin on the memory ("Delete memory fact") | A question "Delete this memory?" with "The assistant stops using this fact in future conversations. It cannot be restored, it would have to be saved again." and "Delete memory" | 3 s |
| 15 | Click "Cancel" | The memory stays | 3 s |
| 16 | Click the switch "Persistent memory" | It is off. The switches "Save memories from chats", "Include sensitive topics in memory" and "Allow memory generation from tool-assisted chats" are off and greyed with "Turn on persistent memory to change this.", and "Start import" is greyed with "Turn on persistent memory to import memories." | 5 s |
| 17 | Look | "When off, nothing is saved or read. Existing memories stay until you delete them." under "Where a memory applies", which lists "Account", "Workspace" and "Project" | 3 s |
| 18 | Click the switch "Persistent memory" | It is on and the other switches can be used again | 5 s |
| 19 | Click the switch "Search past chats" | It changes side, under "Let the assistant look up excerpts from your other conversations when answering. Never used in temporary chats." | 5 s |
| 20 | Click the switch "Search past chats" | It is back | 5 s |
| 21 | Click the switch "Save memories from chats" | It changes side | 5 s |
| 22 | Click the switch "Include sensitive topics in memory" | It changes side; under it a line starting "Remember your health, race or ethnicity, religious beliefs" | 5 s |
| 23 | Click the switch "Allow memory generation from tool-assisted chats" | It changes side, under "Create memories from chats that use tools, connectors, code, or web search" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Refresh | Reload | The memory and the switches as left | 30 s |
| 25 | Input limits | Type three spaces in "Add a new fact" | "Add" stays greyed out | 3 s |
| 26 | Input limits | Clear the field "Add a new fact" | "0 / 20000" | 2 s |
| 27 | Input limits | Paste 20,001 letters `a` | The count stops at "20000 / 20000" | 5 s |
| 28 | Input limits | Look | The box holds 20,000 letters and no red line | 3 s |
| 29 | Input limits | Clear the field "Add a new fact" | "0 / 20000" | 2 s |
| 30 | Input limits | Type `QA <b>😀 سلام` | The characters stand as typed | 3 s |
| 31 | Repeated press | Rapid-click "Add" | One memory "QA <b>😀 سلام", shown as text | 15 s |
| 32 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 33 | Loading | Reload | "Loading memory from your Cloud account…" and "Cloud memories are not loaded." until the list arrives, never "No cloud memory facts yet" first | 40 s |
| 34 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 36 | Error | Reload | "Whether memory is allowed here could not be checked, so nothing here can be changed until it can." above "The network gate answered instead of the server." with "Try again"; the switches are greyed out ("Your workspace has memory off" is FAIL on an account of your own); lower down "Cloud memory is unavailable until your account and workspace are ready." with "Try again" | 40 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 38 | Error | Click "Try again" in the list, if it has not come back by itself | The memories are back | 15 s |
| 39 | Error | Look above the switches | The red words are gone and the switches can be used, with or without a click on "Try again" | 15 s |
| 40 | Error | Type `QA uncertain` in "Add a new fact" | The words stand in the field | 3 s |
| 41 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 42 | Error | Click "Add" | "The memory change could not be confirmed. Check your saved memories and reload before making another change.", the words stay and "Add" is greyed out | 15 s |
| 43 | Error | Reload | The browser asks whether to leave the page because changes may not be saved | 3 s |
| 44 | Error | Click the browser's button that reloads | No memory "QA uncertain" and an empty "Add a new fact" | 30 s |
| 45 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 46 | Offline | Click the switch "Search past chats" | A red box starting "Your memory settings were not saved, so nothing changed." with "Try again" | 20 s |
| 47 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 48 | Offline | Click "Try again" | The red box is gone | 15 s |
| 49 | Session ends mid-action | Type `QA kept?` in "Add a new fact" | The words stand in the field | 3 s |
| 50 | Session ends mid-action | Click "General" in the list at the left | A question "Discard unsaved changes?" with "A memory you were writing has not been saved. If you leave now, it will be lost." | 3 s |
| 51 | Session ends mid-action | Click "Keep editing" | The words are still in the box | 3 s |
| 52 | Session ends mid-action | Set up SESSION-REVOKED | The first browser still shows the box | 5 s |
| 53 | Session ends mid-action | Click "Add" | A red line "Your session has expired. Sign in again to continue." with the link "Sign in again", the words stay, no new memory | 15 s |
| 54 | Session ends while idle | Reload | The browser asks whether to leave the page because changes may not be saved | 3 s |
| 55 | Session ends while idle | Click the browser's button that reloads | The sign-in page | 15 s |
| 56 | Session ends while idle | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 57 | Session ends while idle | Open `http://localhost:3000/settings/memory` | No "QA kept?" in the list | 20 s |
| 58 | Empty | Type `zzz` in "Search memory" | `No memory matches “zzz”.` | 3 s |
| 59 | Empty | Click "Clear all memories" | A question "Delete all memory facts?" with "This cannot be undone. All 2 facts would have to be added again. Your chats are not deleted." and "Forget everything" | 3 s |
| 60 | Empty | Click "Forget everything" | "0 saved memories" and "No cloud memory facts yet." | 20 s |

### Pass

Each memory was added, changed and deleted once, deleting asked first, switching memory off stopped what depends on it, and a failed change said so.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete any memory left, put the switches as at the start ("Persistent memory" off) and delete the downloaded file.

## Flow SET-MEM-03: Words never to remember, sources and the summary

Covers: `panel:web/memory-exclusions`, `panel:web/memory-conflicts`, `panel:web/memory-summary-card`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/memory`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no saved memory and no excluded term. "Persistent memory" is on.
- Anchors: the box "What AGI knows about you", then "Never remember", "Where memories come from" and, at the bottom, "When memories disagree".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "What AGI knows about you" | "A summary only. Edit or delete memories below to change it." and "Nothing is saved yet, so there is nothing to summarise." | 15 s |
| 2 | Scroll to "Never remember" | "New memories with these terms are discarded. Existing memories stay until you delete them.", a box "Term to never remember" (grey words "e.g. my home address"), a greyed out "Add" and "No exclusions yet. Everything the assistant learns is eligible to be remembered." | 5 s |
| 3 | Type `Purple Kite` | "Add" can be pressed | 3 s |
| 4 | Press Return | The box empties and a small pill "purple kite", in small letters, with an x | 10 s |
| 5 | Click the x (read aloud as "Stop excluding purple kite") | The pill is gone | 10 s |
| 6 | Scroll to "Where memories come from" | "Suppressed sources stay saved but are kept out of answers." and boxes "Suppress: Automatically captured from chats", "Suppress: Saved on the web app", "Suppress: Saved on Desktop" and "Suppress: Saved on mobile" | 3 s |
| 7 | Click the box "Suppress: Saved on mobile" | It is ticked | 10 s |
| 8 | Click the box "Suppress: Saved on mobile" | It is not ticked | 10 s |
| 9 | Scroll to "When memories disagree" | "Pinned wins, then ones you added, then the newest. Replaced memories stay here." and "No memory has replaced another." | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Input limits | Type `ab` in "Term to never remember" | The words stand in the box | 2 s |
| 11 | Input limits | Press Return | "Enter at least 3 characters, shorter terms match almost anything." | 3 s |
| 12 | Input limits | Clear the field "Term to never remember" | The red line is gone | 2 s |
| 13 | Input limits | Type 101 letters `a` | The box holds 100 | 10 s |
| 14 | Input limits | Clear the field "Term to never remember" | The box is empty | 2 s |
| 15 | Input limits | Type `<b>😀 سلام` | The characters stand as typed | 2 s |
| 16 | Repeated press | Rapid-click "Add" | One pill, its characters shown as text | 15 s |
| 17 | Refresh | Reload | The pill is still there | 30 s |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 19 | Loading | Reload | A turning ring under "What AGI knows about you" and under "When memories disagree"; the exclusion box greyed out until loaded | 40 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 22 | Error | Reload | "The network gate answered instead of the server." in red under "Never remember" with "Try again", and the box for a term greyed out; the summary and "When memories disagree" are not on the page while the workspace cannot be read; the list says "Cloud memory is unavailable until your account and workspace are ready." with "Try again" | 40 s |
| 23 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Error | Click "Try again" in the list, if it has not come back by itself | The summary is back with "Nothing is saved yet, so there is nothing to summarise." | 15 s |
| 25 | Error | Click "Try again" under "Never remember" | The red words there are gone and the box for a term can be used | 15 s |
| 26 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 27 | Offline | Click the box "Suppress: Saved on Desktop" | "You appear to be offline. Check your connection." in red under "Never remember" and the box stays unticked | 20 s |
| 28 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the part | 5 s |
| 30 | Session ends mid-action | Type `QA secretword` in "Term to never remember" | The words stand in the box | 3 s |
| 31 | Session ends mid-action | Click "Add" | "Your session has expired. Sign in again to continue." in red with the link "Sign in again", "QA secretword" stays in the box, no new pill | 15 s |
| 32 | Session ends while idle | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 33 | Empty | Set up SIGN-IN new | A new account's chat page | 30 s |
| 34 | Empty | Open `http://localhost:3000/settings/memory` | No pill, no ticked box, "0 saved memories" | 20 s |

### Pass

A term was added once in small letters and removed, the source boxes kept their state, and every part that could not load said so with a way to try again.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. As `premium`, remove every pill and untick every box.

## Flow SET-MEM-04: Bring memories from another assistant

Covers: `dialog:web/import-memory`, `panel:web/memory-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/memory`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no saved memory. "Persistent memory" is on. `~/agi-qa-files/notes.txt` exists.
- Anchors: the row "Import memory from other AI providers" with "Bring what another assistant knows about you into your saved memories." and "Start import".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Start import" | A dialog "Import memory from other AI providers" with "Send the prompt below to your other assistant, then paste its reply to review before saving.", a link "Learn more", "Prompt for your other assistant", "Source", "Paste memories", "Cancel" and a greyed out "Preview" | 5 s |
| 2 | Click "Copy prompt" | The button says "Copied" | 3 s |
| 3 | Click the list "Source" | "ChatGPT" (chosen), "Claude", "Gemini", "Copilot" and "Other" | 3 s |
| 4 | Choose `Other` | A field "Assistant name" (read aloud as "Custom source name") | 3 s |
| 5 | Choose `Claude` in "Source" | The field is gone | 3 s |
| 6 | Look at the box "Paste memories" | Grey words "- Prefers concise answers&#10;- Works as a backend engineer&#10;- Lives in Berlin" on three lines and "0 / 200,000" | 3 s |
| 7 | Click "Upload file" (read aloud as "Upload a memory export file") | The Mac's file window | 3 s |
| 8 | Choose `notes.txt` | The box holds "The code word is VELA-74." | 5 s |
| 9 | Clear the box "Paste memories" | The box is empty | 3 s |
| 10 | Paste the two lines `- QA drinks tea` and `- QA lives on Mars` | "Preview" can be pressed | 3 s |
| 11 | Click "Preview" | Two ticked rows (each read aloud as "Import: " and its words), "Deselect all", "2 of 2 selected", "Back" and "Import 2 selected" | 15 s |
| 12 | Click the tick box "Deselect all" | Nothing ticked, "Select all", "0 of 2 selected" and the import button greyed out | 3 s |
| 13 | Click the tick box "Select all" | Both ticked | 3 s |
| 14 | Click "Back" | The first page with your text still there | 3 s |
| 15 | Click "Preview" | The two rows again | 15 s |
| 16 | Click "Import 2 selected" | "Imported 2 memories from Claude." and "Done" | 20 s |
| 17 | Click "Done" | The dialog closes and "2 saved memories" shows | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Input limits | Click "Start import" | An empty dialog | 3 s |
| 19 | Input limits | Type one space in "Paste memories" | "Preview" stays greyed out | 2 s |
| 20 | Input limits | Clear the box "Paste memories" | "0 / 200,000" | 2 s |
| 21 | Input limits | Paste 200,001 letters `a` | The count is red and "Preview" greyed out | 10 s |
| 22 | Input limits | Clear the box "Paste memories" | "0 / 200,000" | 2 s |
| 23 | Input limits | Paste the line `- QA <b>😀 سلام` | The characters stand as typed | 2 s |
| 24 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 25 | Loading | Click "Preview" | A turning ring in the button | 2 s |
| 26 | Loading | Wait 10 seconds | The row with the characters as text | 10 s |
| 27 | Repeated press | Rapid-click "Import 1 selected" | A turning ring; then "Imported 1 memory from ChatGPT." once | 20 s |
| 28 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Repeated press | Click "Done" | "3 saved memories" | 10 s |
| 30 | Error | Click "Start import" | The dialog | 3 s |
| 31 | Error | Paste the line `- QA drinks tea` | The line is in the box | 3 s |
| 32 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 33 | Error | Click "Preview" | "The network gate answered instead of the server." in red in the dialog, your text kept | 15 s |
| 34 | Error | Click "Preview" | The row with "Already saved" under it and not ticked | 15 s |
| 35 | Offline | Set up BROWSER-OFFLINE | The dialog stays | 2 s |
| 36 | Offline | Click the tick box "Select all" | The row is ticked | 2 s |
| 37 | Offline | Click "Import 1 selected" | "The memory change could not be confirmed. Check your saved memories and reload before making another change." in red in the dialog | 20 s |
| 38 | Offline | Set up BROWSER-ONLINE | The dialog stays | 2 s |
| 39 | Refresh | Reload | The dialog is closed and there are still 3 memories | 20 s |
| 40 | Session ends while idle | Click "Start import" | The dialog | 3 s |
| 41 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the dialog | 5 s |
| 42 | Session ends mid-action | Paste the line `- QA lost line` | The line is in the box | 3 s |
| 43 | Session ends mid-action | Click "Preview" | "Your session has expired. Sign in again to continue." in red in the dialog with the link "Sign in again", your line kept | 15 s |
| 44 | Session ends mid-action | Set up SIGN-IN premium | A signed-in chat page | 20 s |
| 45 | Empty | Open `http://localhost:3000/settings/memory` | No memory "QA lost line" | 20 s |

### Pass

Nothing was saved before the import button, each row was saved once, a row already saved was marked, and a failed step kept the text.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. As `premium`, click "Clear all memories", then "Forget everything".

## Needs more than this Mac

| What | Why it cannot run here |
| --- | --- |
| "Summarise my memories", "Update summary", "About you", "Your preferences", "Updated" and a date | A written summary needs a model that answers in the product's form; the test model does not. Press "Summarise my memories" once when there is time and write the words |
| "Use the replaced one instead", "Switching…", "Using:" and "Replaced:" | Needs two memories that the server judged to disagree. BLOCKED |
| "Forget everything" under the list of memories, "Other" group, "Learned from" "a chat", "Imported", "Only in" a project, "Not saved to your account. Delete it or add it again.", "Unsaved memory edit", "Discard edit" | The first is hidden in Settings (the button above the list does it). The others need a second device, a project or a learned memory. BLOCKED |
| "Your workspace has memory off. An owner or admin can turn it on in Workspace → Policy.", "Memory in this workspace is off until you turn it on." | Needs a workspace with memory off; see the workspace files |
| "Couldn’t refresh your Cloud memory. The loaded list may be out of date. Device-local memory was not used." with "Reload memories" | Needs a server that answers for the workspace and fails for the list; the gate fails both. When it shows, click "Reload memories": the memories are back |
| "Only the first 500 memories are shown" | Paste more than 500 lines when there is time |
