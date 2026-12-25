# Phone settings: import memories, memory summary, Reflect

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Importing memories from another assistant, the memory summary, replaced memories, "Reset memory" and Reflect in AGI Mobile. The Memory page itself is in `settings-memory-and-personalization.md`. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings/memory-import`
- `mobile:/settings/memory-summary`
- `mobile:/settings/memory-conflicts`
- `mobile:/settings/reflect`
- `mobile:/settings/memory`
- `panel:mobile/memory-controls-card`
- `panel:mobile/memory-item`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-QAMEM.** Make the account once with `knowledge-base/70-qa/setup/web-local-kit/make-free-user.sh agi-dev-qamem+clerk_test@example.com`. Then Set up PHONE-SIGN-IN qamem.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.

## Flow MOBILE-MEMORY-04: Import memories from another assistant

Covers: `mobile:/settings/memory-import`

First run: to confirm

### Preconditions and visual anchors

- Start: The Memory page, signed in as `qamem` in Cloud mode, gate on Normal. "Memory" is on.
- State: A file `memories.txt` with the two lines `Likes blue` and `Lives in Lyon` is in the phone's files (drag it onto the simulator).
- Anchors: the upward arrow at the top right of the Memory page ("Import memories").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/memory | "Cloud Memory" with an upward arrow at the top right | 15 s |
| 2 | Tap the arrow ("Import memories") | "Import Memories" with "Saved to your AGI Cloud account", "Only the memories you import are saved." and "Paste what your other assistant remembers about you, one per line." | 5 s |
| 3 | Look | "From" with "ChatGPT" marked, "Claude", "Gemini", "Copilot" and "Other"; a box with the grey "Paste memories here, one per line" (read aloud "Memories to import"); "Choose a text or JSON file"; a faded "Preview" | 3 s |
| 4 | Tap "Claude" | Only "Claude" is marked | 2 s |
| 5 | Tap "Gemini" | Only "Gemini" is marked | 2 s |
| 6 | Tap "Copilot" | Only "Copilot" is marked | 2 s |
| 7 | Tap "Other" | Only "Other" is marked | 2 s |
| 8 | Tap "ChatGPT" | Only "ChatGPT" is marked | 2 s |
| 9 | Tap "Choose a text or JSON file" | The phone's file chooser | 5 s |
| 10 | Choose `memories.txt` | The two lines are in the box and "Preview" is bright | 5 s |
| 11 | Tap "Preview" | "2 memories found" with "Select none", both lines ticked, "Back" and "Import 2 memories" | 20 s |
| 12 | Tap "Select none" | No line is ticked, "Import 0 memories" is faded, and the control reads "Select all" | 2 s |
| 13 | Tap "Select all" | Both lines are ticked and the control reads "Select none" | 2 s |
| 14 | Tap "Select none" | No line is ticked | 2 s |
| 15 | Tap "Likes blue" | It is ticked and the button reads "Import 1 memory" | 2 s |
| 16 | Tap "Lives in Lyon" | Both are ticked and the button reads "Import 2 memories" | 2 s |
| 17 | Tap "Import 2 memories" | "Import complete" with "Added 2 memories", "Import Another" and "Done" | 20 s |
| 18 | Tap "Import Another" | The first page with an empty box and "ChatGPT" marked | 3 s |
| 19 | Type `Likes blue` | "Preview" is bright | 3 s |
| 20 | Tap "Preview" | "1 memory found"; under "Likes blue" the words "Already in memory", and it is not ticked | 20 s |
| 21 | Tap the back arrow ("Go back") | "Cloud Memory" with the cards "Likes blue" and "Lives in Lyon", each with "Imported" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up PHONE-LINK settings/memory-import | The empty form | 5 s |
| 23 | Loading | Type `QA slow one` | "Preview" is bright | 3 s |
| 24 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 25 | Loading | Tap "Preview" | A ring on the button for about 5 seconds, then "1 memory found" | 40 s |
| 26 | Repeated press | Rapid-tap "Import 1 memory" | "Import complete" with "Added 1 memory" | 40 s |
| 27 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 28 | Repeated press | Tap "Done" | "Cloud Memory" with one card "QA slow one" | 15 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED (account qamem) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 30 | Session ends mid-action | Set up PHONE-SIGN-IN qamem | A chat in Cloud mode | 90 s |
| 31 | Session ends mid-action | Set up PHONE-LINK settings/memory-import | The empty form | 10 s |
| 32 | Session ends mid-action | Type `QA lost line` | The line is in the box | 3 s |
| 33 | Session ends mid-action | Set up SESSION-REVOKED (account qamem) | "Log in or sign up" with "Your session ended. Sign in again to continue."; nothing was imported | 120 s |
| 34 | Input limits | Set up PHONE-SIGN-IN qamem | A chat in Cloud mode | 90 s |
| 35 | Input limits | Set up PHONE-LINK settings/memory-import | An empty box: "QA lost line" is not kept | 10 s |
| 36 | Input limits | Type `   ` | "Preview" stays faded | 3 s |
| 37 | Input limits | Clear the box | The grey "Paste memories here, one per line" | 3 s |
| 38 | Input limits | Paste a text of 200100 characters | The box holds all of it | 30 s |
| 39 | Input limits | Tap "Preview" | "That text is too long to import at once. Split it and import each part."; the text stays in the box | 30 s |
| 40 | Input limits | Clear the box | The message is gone and "Preview" is faded | 3 s |
| 41 | Input limits | Type `<b>7 😀 سلام` | The characters as typed | 3 s |
| 42 | Input limits | Tap "Preview" | "1 memory found" with the line `<b>7 😀 سلام`, the tag as text | 20 s |
| 43 | Empty | Tap "Back" | The box with your text and no list | 2 s |
| 44 | Empty | Clear the box | "Preview" is faded, so an empty import cannot start | 3 s |
| 45 | Empty | Choose `empty.txt` with "Choose a text or JSON file" | The box stays empty and "Preview" stays faded | 10 s |
| 46 | Error | Type `QA fail` | "Preview" is bright | 3 s |
| 47 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 48 | Error | Tap "Preview" | "Something went wrong on our side. Try again shortly." in red; "QA fail" stays in the box | 30 s |
| 49 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 50 | Offline | Tap "Preview" | "1 memory found" with "QA fail" ticked | 20 s |
| 51 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 52 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 53 | Offline | Tap "Import 1 memory" | "Import could not finish. Some memories may have been saved. Check your memories before trying again."; the button is faded, so it cannot be sent twice | 40 s |
| 54 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 55 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 56 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 57 | Refresh | Set up PHONE-LINK settings/memory-import | An empty box; the text is not kept | 15 s |

### Pass

Only the ticked lines were saved, once, duplicates were marked, and a failed save was reported instead of repeated.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the number of memories before and after.

### Reset

1. Set up GATE-NORMAL.

## Flow MOBILE-MEMORY-05: See the summary and Reflect, then reset memory

Covers: `mobile:/settings/memory-summary`, `mobile:/settings/memory-conflicts`, `mobile:/settings/reflect`

First run: to confirm

### Preconditions and visual anchors

- Start: WARNING: this flow deletes every memory of the account. Use only `qamem`, after flows 02 or 04 have made memories.
- State: Read the address on "Account details" before "Reset memory". It must be the `qamem` address. Gate on Normal.
- Anchors: the rows "Memory summary", "Replaced memories" and "Reset memory" on the Memory page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/memory | "Cloud Memory" with memories | 15 s |
| 2 | Tap "Memory summary" | "Memory summary" with "Cloud account memory", your memories in groups with a heading each, and "Generated from", the number of memories, "on" today's date and "Source: your AGI account memories." | 10 s |
| 3 | Tap the back arrow ("Go back") | "Cloud Memory" | 3 s |
| 4 | Tap "Replaced memories" | "Replaced memories" with "When memories disagree" and "No memory has replaced another." | 10 s |
| 5 | Set up PHONE-LINK settings/reflect | "Reflect" with "Patterns in how you use AGI, without scores or judgment." and "30 days" (marked), "3 months", "6 months", "1 year" | 10 s |
| 6 | Look | After "Building your recap…" the parts "Conversations", "Active days", "Most active day" and "Peak start time", each with a value, and at the bottom "Excludes temporary chats and tasks." | 30 s |
| 7 | Tap "3 months" (read aloud "Show the past 3 months") | "3 months" is marked and the four values are read again | 30 s |
| 8 | Tap "6 months" (read aloud "Show the past 6 months") | "6 months" is marked and the values are read again | 30 s |
| 9 | Tap "1 year" (read aloud "Show the past 1 year") | "1 year" is marked and the values are read again | 30 s |
| 10 | Tap "30 days" (read aloud "Show the past 30 days") | "30 days" is marked, with the values of the first look | 30 s |
| 11 | Tap a row under "Work in progress" (read aloud "Open" and its title; BLOCKED when the part is not there) | That chat opens | 10 s |
| 12 | Set up PHONE-LINK settings/memory | The Memory page | 10 s |
| 13 | Tap "Reset memory" | "Reset memory?" with "This permanently deletes every memory in your personal AGI Cloud memory, on every device. Your chats are not deleted. This cannot be undone.", "Cancel" and "Reset memory" | 3 s |
| 14 | Tap "Cancel" | The question closes and the number of memories is unchanged | 3 s |
| 15 | Tap "Reset memory" | "Reset memory?" | 3 s |
| 16 | Tap "Reset memory" in the question | "0 memories" and "No memories yet"; no warning about an unfinished deletion | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 18 | Loading | Set up PHONE-LINK settings/memory-conflicts | A ring for about 5 seconds, then "No memory has replaced another." | 40 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 20 | Repeated press | Set up PHONE-LINK settings/memory | The Memory page | 10 s |
| 21 | Repeated press | Rapid-tap "Reset memory" | One question "Reset memory?" | 3 s |
| 22 | Repeated press | Tap "Cancel" | No second question behind it | 3 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED (account qamem) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 24 | Session ends mid-action | Not applicable: nothing is typed or half saved on these pages, and memories are deleted only after the question is answered. | - | - |
| 25 | Input limits | Not applicable: these pages have rows and range buttons only, with nothing to type. | - | - |
| 26 | Empty | Set up PHONE-SIGN-IN qamem | A chat in Cloud mode | 90 s |
| 27 | Empty | Set up PHONE-LINK settings/memory-summary | "Nothing learned yet" with "Saved memories are grouped here." | 10 s |
| 28 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 29 | Error | Set up PHONE-LINK settings/reflect | "Reflect could not load" with "Reflect could not load. Check your connection and try again." and "Retry" | 30 s |
| 30 | Error | Set up PHONE-LINK settings/memory-conflicts | "Something went wrong on our side. Try again shortly." in red, or "Could not load replaced memories. Try again later."; never "No memory has replaced another." Write which | 30 s |
| 31 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 32 | Error | Tap the back arrow ("Go back") | The page before | 3 s |
| 33 | Error | Set up PHONE-LINK settings/reflect | "Reflect" with the values, or with "Retry" when the page was kept open | 30 s |
| 34 | Error | Tap "Retry" (read aloud "Retry loading Reflect"; BLOCKED when the values already show) | The four values | 30 s |
| 35 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 36 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 37 | Offline | Swipe down from the top of "Reflect" | "Reflect could not load" with "Retry" | 30 s |
| 38 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 39 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 40 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 41 | Refresh | Set up PHONE-LINK settings/memory | "0 memories" | 20 s |

### Pass

The summary and Reflect showed only this account's data, reset asked first and emptied the list on this account only.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the address and the count.

### Reset

1. Set up GATE-NORMAL.

## Flow MOBILE-MEMORY-06: Needs more than this Mac

Covers: `mobile:/settings/memory`, `mobile:/settings/memory-conflicts`, `mobile:/settings/reflect`, `panel:mobile/memory-controls-card`, `panel:mobile/memory-item`

First run: to confirm

### Preconditions and visual anchors

- Start: Accounts that already hold what the test model cannot make: two memories that disagree, memories learned from chats, and a failed deletion.
- State: Write steps BLOCKED with what is missing. Before the step that opens Reflect, turn the switch "Memory" off on the Memory page.
- Anchors: "Replaced memories" with entries; a card that says "Learned from".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at "Replaced memories" of an account with two memories that disagree | A card with "Using:" and the memory in use, "Replaced:" and the other one, and "Use the replaced one instead" | 10 s |
| 2 | Tap "Use the replaced one instead" (read aloud "Use “…” instead", with the old words between the marks) | "Switching…", then "Using:" shows the memory that was replaced before | 20 s |
| 3 | Look at a card on the Memory page that was learned from a chat | "Learned from" and the chat's name, underlined | 5 s |
| 4 | Tap that line (read aloud "Learned from “…”. Open the chat", with the chat's name) | The chat it was learned from | 10 s |
| 5 | Set up PHONE-LINK settings/reflect | "Memory is off" with "Turn on memory to see your patterns here." and "Open memory settings" | 10 s |
| 6 | Tap "Open memory settings" | "Cloud Memory" with the switch "Memory" off | 5 s |
| 7 | Look at the Memory page after a reset that only partly worked | "Deletion didn't finish. Some memories may still be saved." under the switches, with "Try again" and an x ("Dismiss") | 5 s |
| 8 | Tap "Try again" | "Reset memory?" with "Cancel" and "Reset memory" | 3 s |
| 9 | Tap "Cancel" | The warning is still there | 3 s |
| 10 | Tap the x ("Dismiss") | The warning is gone | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Look at the card with the gate on Slow, after the press | "Switching…" for about 5 seconds; the other cards take no press | 40 s |
| 12 | Repeated press | Rapid-tap "Use the replaced one instead" | One switch: the pair has changed places once | 30 s |
| 13 | Session ends while idle | Not applicable: ending the session is checked on the memory pages in flows 02 and 05. | - | - |
| 14 | Session ends mid-action | Set up SESSION-REVOKED while "Switching…" shows | Sign-in shows and the account holds one of the two, not both | 120 s |
| 15 | Input limits | Not applicable: these steps only tap. | - | - |
| 16 | Empty | Look at "Replaced memories" of an account whose memories agree | "No memory has replaced another." | 5 s |
| 17 | Error | Tap "Use the replaced one instead" with the gate on Server errors | A red line at the top, and the pair is unchanged | 30 s |
| 18 | Offline | Tap "Use the replaced one instead" with the gate on No connection | A red line at the top, and the pair is unchanged | 40 s |
| 19 | Refresh | Set up PHONE-RESTART | "Replaced memories", opened again, shows the pair as you left it | 40 s |

### Pass

Replaced memories could be brought back, and the warnings showed when memory was off or a deletion did not finish.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the two memories.

### Reset

1. Set up GATE-NORMAL and switch the memories back.
