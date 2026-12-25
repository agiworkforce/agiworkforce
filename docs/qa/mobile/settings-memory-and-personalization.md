# Phone settings: personalization, memory

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Personalization page, the Memory page and "Never remember" in AGI Mobile. Importing memories, the summary, replaced memories, Reflect and "Reset memory" are in `settings-memory-import-and-reflect.md`; skills and connectors are in other files. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings/personalization`
- `panel:mobile/personalization-index`
- `sheet:mobile/trait-level`
- `mobile:/settings/memory`
- `panel:mobile/memory-controls-card`
- `sheet:mobile/add-memory`
- `panel:mobile/memory-item`
- `mobile:/settings/memory-exclusions`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-QAMEM.** Make the account once with `knowledge-base/70-qa/setup/web-local-kit/make-free-user.sh agi-dev-qamem+clerk_test@example.com`. Then Set up PHONE-SIGN-IN qamem.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.

## Flow MOBILE-MEMORY-01: Set how AGI answers on the Personalization page

Covers: `mobile:/settings/personalization`, `panel:mobile/personalization-index`, `sheet:mobile/trait-level`

First run: to confirm

### Preconditions and visual anchors

- Start: The page "Privacy" (Set up PHONE-STACK, PHONE-QAMEM, PHONE-LINK settings/cloud-privacy), signed in as `qamem` in Cloud mode. Gate on Normal.
- State: All fields are empty and every choice is on its default.
- Anchors: the title "Cloud Personalization"; a back arrow; "Save" with a tick at the top right; the fields "Full Name" and "Nickname".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "Personalization" | "Cloud Personalization" with "Save" faded and the empty fields "Full Name" (grey "Your full name"), "Nickname" ("What should AGI call you?"), "Occupation" ("e.g. Founder & Engineer"), "More about you" ("Interests, values or background to keep in mind") and "Custom Instructions" ("e.g. I prefer direct, technical answers...") | 10 s |
| 2 | Type `Sam QA` in "Full Name" | "Save" is bright | 3 s |
| 3 | Type `Sammy` in "Nickname" | The word is in the field, above "AGI uses your nickname in chat." | 3 s |
| 4 | Type `Tester` in "Occupation" | The word is in the field | 3 s |
| 5 | Type `Likes short lists` in "More about you" | The words are in the field | 3 s |
| 6 | Type `Answer briefly.` in "Custom Instructions" | The words are in the field, above "Used in every chat, within our acceptable use policy." | 3 s |
| 7 | Tap "acceptable use policy" | The acceptable use page of `localhost:3000` in a browser panel | 15 s |
| 8 | Close the browser panel | The five fields still hold your words | 3 s |
| 9 | Tap "Concise" under "Style Preset" (read aloud "Concise style") | "Concise" is the only marked one of "Default", "Concise", "Explanatory", "Learning" and "Formal" | 2 s |
| 10 | Tap "Explanatory" | Only "Explanatory" is marked | 2 s |
| 11 | Tap "Learning" | Only "Learning" is marked | 2 s |
| 12 | Tap "Formal" | Only "Formal" is marked | 2 s |
| 13 | Tap "Default" under "Style Preset" | Only "Default" is marked | 2 s |
| 14 | Tap "Shorter" under "Response Length" | Only "Shorter" is marked, of "Default", "Shorter" and "Longer" | 2 s |
| 15 | Tap "Longer" | Only "Longer" is marked | 2 s |
| 16 | Tap "Beginner" under "Technical Level" | Only "Beginner" is marked, of "Not set", "Beginner", "Intermediate" and "Expert" | 2 s |
| 17 | Tap "Intermediate" | Only "Intermediate" is marked | 2 s |
| 18 | Tap "Expert" | Only "Expert" is marked | 2 s |
| 19 | Tap "Español" under "Response Language" | Only "Español" is marked, of "Match my message", "English" and "Español" | 2 s |
| 20 | Tap "English" | Only "English" is marked; the words of the app do not change | 2 s |
| 21 | Tap "Warmth" under "Response style" (it reads "Default") | A sheet "Warmth" with "Less", "Default" (ticked) and "More" | 3 s |
| 22 | Tap "More" (read aloud "Warmth More") | The sheet closes and "Warmth" reads "More" | 3 s |
| 23 | Tap "Enthusiasm" | A sheet "Enthusiasm" with the same three lines | 3 s |
| 24 | Tap "Less" | The sheet closes and "Enthusiasm" reads "Less" | 3 s |
| 25 | Tap "Headers and lists" | A sheet "Headers and lists" | 3 s |
| 26 | Tap "More" | The sheet closes and "Headers and lists" reads "More" | 3 s |
| 27 | Tap "Emoji" | A sheet "Emoji" | 3 s |
| 28 | Tap the dimmed area above the sheet | The sheet closes and "Emoji" still reads "Default" | 3 s |
| 29 | Tap "Reset response style" | The marks are on "Default", "Default", "Not set" and "Match my message", the four rows read "Default", and the five fields keep their words | 3 s |
| 30 | Tap "Save" (read aloud "Save personalization settings") | "Privacy", with no message | 10 s |
| 31 | Tap "Personalization" | Your five texts, the marks where the reset put them, and "Save" faded | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 33 | Loading | Set up PHONE-LINK settings/personalization | The saved words at once, without a ring: they are kept on the phone | 5 s |
| 34 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 35 | Repeated press | Type ` x` in "Occupation" | "Tester x", and "Save" is bright | 3 s |
| 36 | Repeated press | Rapid-tap "Save" | The page before this one, not the page before that | 10 s |
| 37 | Session ends while idle | Set up SESSION-REVOKED (account qamem) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 38 | Session ends mid-action | Set up PHONE-SIGN-IN qamem | A chat in Cloud mode | 90 s |
| 39 | Session ends mid-action | Set up PHONE-LINK settings/personalization | Your words, once the account's settings have arrived | 20 s |
| 40 | Session ends mid-action | Type ` unsaved` in "Occupation" | "Save" is bright | 3 s |
| 41 | Session ends mid-action | Set up SESSION-REVOKED (account qamem) | "Log in or sign up" with "Your session ended. Sign in again to continue.", with no question about the unsaved words | 120 s |
| 42 | Session ends mid-action | Set up PHONE-SIGN-IN qamem | A chat in Cloud mode | 90 s |
| 43 | Session ends mid-action | Set up PHONE-LINK settings/personalization | "Occupation" reads "Tester x": " unsaved" is not kept | 20 s |
| 44 | Input limits | Clear the field "Nickname" | The grey "What should AGI call you?" | 3 s |
| 45 | Input limits | Paste a text of 70 letters in "Nickname" | The field holds 60 of them and takes no more | 3 s |
| 46 | Input limits | Clear the field "Occupation" | The grey "e.g. Founder & Engineer" | 3 s |
| 47 | Input limits | Paste a text of 130 letters in "Occupation" | The field holds 120 of them and takes no more | 3 s |
| 48 | Input limits | Clear the field "More about you" | Its grey example | 3 s |
| 49 | Input limits | Paste a text of 1503 letters in "More about you" | The field holds all of it, and in red "Too long by 3. This field can hold 1500 characters. Shorten it to save."; "Save" is faded | 5 s |
| 50 | Input limits | Clear the field "More about you" | The red line is gone and "Save" is bright | 3 s |
| 51 | Input limits | Clear the field "Custom Instructions" | Its grey example | 3 s |
| 52 | Input limits | Paste a text of 2003 letters in "Custom Instructions" | The field holds all of it, and in red "Too long by 3. This field can hold 2000 characters. Shorten it to save."; "Save" is faded | 5 s |
| 53 | Input limits | Clear the field "Custom Instructions" | The red line is gone and "Save" is bright | 3 s |
| 54 | Input limits | Clear the field "Full Name" | "Enter your full name." in red under it and "Save" faded | 3 s |
| 55 | Input limits | Paste a text of 123 letters in "Full Name" | "Too long by 3. This field can hold 120 characters. Shorten it to save." in red and "Save" faded | 3 s |
| 56 | Input limits | Clear the field "Full Name" | "Enter your full name." | 3 s |
| 57 | Input limits | Type `<b>Sam</b> 😀 سلام` in "Full Name" | The characters stand as typed and "Save" is bright | 3 s |
| 58 | Input limits | Tap the back arrow ("Go back") | "Discard changes?" with "You have unsaved changes.", "Discard" and "Keep Editing" | 3 s |
| 59 | Input limits | Tap "Keep Editing" | The question closes and "Full Name" still holds the text | 3 s |
| 60 | Input limits | Tap the back arrow ("Go back") | "Discard changes?" | 3 s |
| 61 | Input limits | Tap "Discard" | The page before this one | 3 s |
| 62 | Empty | Set up PHONE-LINK settings/personalization | "Sam QA", "Sammy" and "Tester x", not the discarded texts; a field never filled shows its grey example | 10 s |
| 63 | Error | Type ` Two` in "Full Name" | "Sam QA Two", and "Save" is bright | 3 s |
| 64 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 65 | Error | Tap "Save" | The page closes, and "Name not saved to your account" with "Something went wrong on our side. Try again shortly." | 30 s |
| 66 | Error | Tap "OK" | The page before this one | 3 s |
| 67 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 68 | Error | Set up PHONE-LINK settings/personalization | "Full Name" reads "Sam QA" again, so that the new name can be saved again | 10 s |
| 69 | Error | Type ` Two` in "Full Name" | "Save" is bright | 3 s |
| 70 | Error | Tap "Save" | The page closes with no message | 10 s |
| 71 | Error | Set up PHONE-LINK settings/cloud-account | "Account details" shows the name "Sam QA Two" | 10 s |
| 72 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 73 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 74 | Offline | Set up PHONE-LINK settings/personalization | Your saved words, held on the phone | 10 s |
| 75 | Offline | Tap "Learning" | Only "Learning" is marked and "Save" is bright | 2 s |
| 76 | Offline | Tap "Save" | The page closes with no message: the choice waits on the phone | 10 s |
| 77 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 78 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 79 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 80 | Refresh | Set up PHONE-LINK settings/personalization | "Learning" is marked | 15 s |

### Pass

The page kept every saved word and choice, asked before throwing away unsaved ones, kept its field limits, and said when the name did not reach the account.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Clear every field except "Full Name", tap "Reset response style", tap "Save". Delete nothing else.

## Flow MOBILE-MEMORY-02: Switch memory on and off and manage memories

Covers: `mobile:/settings/memory`, `panel:mobile/memory-controls-card`, `sheet:mobile/add-memory`, `panel:mobile/memory-item`

First run: to confirm

### Preconditions and visual anchors

- Start: The Memory page (Set up PHONE-LINK settings/memory), signed in as `qamem` in Cloud mode, gate on Normal.
- State: No memories. "Memory" is on.
- Anchors: the title "Cloud Memory"; "Memory controls"; the round plus button at the bottom right ("Add memory").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/memory | "Cloud Memory" with "Memory controls": the switches "Memory", "Search and reference chats", "Generate memory from chat history" and "Include sensitive topics in memory", then "Cloud memories are stored on your AGI account and sync across devices.", "How memory works", the rows "Memory summary", "Replaced memories", "Never remember" and a red "Reset memory", then "0 memories" and "Personal memories. Workspace memories stay in their workspace." | 15 s |
| 2 | Tap "How memory works" | Its help article of `localhost:3000` in a browser panel | 15 s |
| 3 | Close the browser panel | "Cloud Memory" | 3 s |
| 4 | Tap the switch "Search and reference chats" | It changes at once and stays; no "Not saved" | 10 s |
| 5 | Tap the switch "Generate memory from chat history" | It changes at once and stays; no "Not saved" | 10 s |
| 6 | Tap the switch "Include sensitive topics in memory" | It changes at once and stays; no "Not saved" | 10 s |
| 7 | Scroll to the list | "Search memories...", chips "All" and "Pinned", and "No memories yet" with "Add notes manually or import from another app." | 3 s |
| 8 | Tap the plus ("Add memory") | A sheet "Add Memory" with the grey "What should AGI remember?", "Cancel" and a faded "Save" | 3 s |
| 9 | Tap the dimmed area above the sheet ("Close memory editor") | The sheet closes without a question, because nothing was typed | 3 s |
| 10 | Tap the plus ("Add memory") | The sheet "Add Memory" | 3 s |
| 11 | Type `QA likes green tea` in "Memory content" | "Save" is bright | 3 s |
| 12 | Tap "Save" (read aloud "Save memory") | The sheet closes; a card with the words, "Added by you" and "Added just now", and "1 memory" | 15 s |
| 13 | Tap the card (read aloud "Memory:" and its words) | The whole text. A card with a long text ends in "…" and is read aloud with "Tap to expand"; the next tap makes it short again | 3 s |
| 14 | Tap the pin ("Pin memory") | A "Pinned" badge | 10 s |
| 15 | Tap the "Pinned" chip (read aloud "Pinned memories") | The card is in the list, with its badge "Pinned" | 3 s |
| 16 | Tap the "All" chip (read aloud "All memories") | The card is in the list | 3 s |
| 17 | Tap the pin ("Unpin memory") | The badge "Pinned" is gone | 10 s |
| 18 | Tap the pencil ("Edit memory") | "Edit Memory" with the words, "Delete Memory", "Cancel" and "Update" | 3 s |
| 19 | Type ` daily` | "Update" is bright | 3 s |
| 20 | Tap "Update" (read aloud "Update memory") | The sheet closes and the card reads "QA likes green tea daily" | 15 s |
| 21 | Tap the pencil ("Edit memory") | "Edit Memory" with the words | 3 s |
| 22 | Tap "Delete Memory" | "Delete memory?" over the sheet, with "Cancel" and "Delete" | 3 s |
| 23 | Tap "Cancel" in the question | The sheet with the words | 3 s |
| 24 | Tap "Cancel" | The sheet closes and the card is unchanged | 3 s |
| 25 | Type `tea` in "Search memories..." | Only cards with "tea" are in the list | 5 s |
| 26 | Tap the x ("Clear search") | The field is empty and every card shows | 3 s |
| 27 | Swipe the card to the left | A red bin at its right ("Delete memory") | 3 s |
| 28 | Tap the bin | "Delete memory?" with "This permanently deletes", the words, "from your account and every synced device. It cannot be restored.", "Cancel" and "Delete" | 3 s |
| 29 | Tap "Cancel" | The question closes and the card is still there | 3 s |
| 30 | Tap the switch "Memory" | It is off and the two switches "Generate memory from chat history" and "Include sensitive topics in memory" are faded; "Memory is off. Existing entries stay on your account until you delete them."; no import arrow and no plus; the card is pale; "Memory is off, so new memories can't be added or imported." with "Turn on" | 10 s |
| 31 | Tap "Turn on" (read aloud "Turn on Memory") | The switch "Memory" is on and the plus is back | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 33 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 34 | Loading | Set up PHONE-LINK settings/memory | The switches at once; under them "Loading…" with the saved card, or with grey shapes when the phone holds none | 40 s |
| 35 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 36 | Repeated press | Tap the plus ("Add memory") | The sheet "Add Memory" | 3 s |
| 37 | Repeated press | Type `QA once` | "Save" is bright | 3 s |
| 38 | Repeated press | Rapid-tap "Save" | One new card "QA once" and "2 memories" | 15 s |
| 39 | Session ends while idle | Set up SESSION-REVOKED (account qamem) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 40 | Session ends mid-action | Set up PHONE-SIGN-IN qamem | A chat in Cloud mode | 90 s |
| 41 | Session ends mid-action | Set up PHONE-LINK settings/memory | "2 memories" | 15 s |
| 42 | Session ends mid-action | Tap the plus ("Add memory") | The sheet opens | 3 s |
| 43 | Session ends mid-action | Type `half a memory` | The words stand in the sheet | 3 s |
| 44 | Session ends mid-action | Set up SESSION-REVOKED (account qamem) | "Log in or sign up" with "Your session ended. Sign in again to continue."; the sheet is gone | 120 s |
| 45 | Input limits | Set up PHONE-SIGN-IN qamem | A chat in Cloud mode | 90 s |
| 46 | Input limits | Set up PHONE-LINK settings/memory | "2 memories": the half memory was not saved | 15 s |
| 47 | Input limits | Tap the plus ("Add memory") | An empty field and a faded "Save"; the half memory is not kept | 3 s |
| 48 | Input limits | Type `   ` | "Save" stays faded | 3 s |
| 49 | Input limits | Clear the field | The field is empty | 3 s |
| 50 | Input limits | Paste a text of 20100 characters | The field holds 20000 of them and takes no more | 10 s |
| 51 | Input limits | Tap "Cancel" | "Discard changes?" with "You have unsaved changes.", "Discard" and "Keep Editing" | 3 s |
| 52 | Input limits | Tap "Discard" | The sheet closes and still "2 memories" | 3 s |
| 53 | Input limits | Tap the plus ("Add memory") | An empty field | 3 s |
| 54 | Input limits | Type `<b>7 😀 سلام` | The characters as typed | 3 s |
| 55 | Input limits | Tap "Save" | "3 memories" and a card that reads `<b>7 😀 سلام`, with the tag as text | 15 s |
| 56 | Empty | Type `zzzz` in "Search memories..." | "No results found" and "Try a different search term" | 5 s |
| 57 | Empty | Tap the x ("Clear search") | The three cards | 3 s |
| 58 | Empty | Tap the "Pinned" chip | "No pinned memories" and "Pin a memory to keep it at the top" | 3 s |
| 59 | Empty | Tap the "All" chip | The three cards | 3 s |
| 60 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 61 | Error | Tap the switch "Memory" | "Not saved" with "This memory setting could not be saved to your account. Check your connection and try again." and the switch back on | 30 s |
| 62 | Error | Tap "OK" | The message closes | 3 s |
| 63 | Error | Tap the plus ("Add memory") | The sheet opens | 3 s |
| 64 | Error | Type `kept on the phone` | "Save" is bright | 3 s |
| 65 | Error | Tap "Save" | The sheet closes, a card "kept on the phone" and "4 memories": a new memory is kept on the phone and sent when the server answers | 5 s |
| 66 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 67 | Error | Open `http://localhost:3000/settings/memory` on the Mac, signed in as `qamem` | "kept on the phone" is in the list there too, within a minute | 60 s |
| 68 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 69 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 70 | Offline | Tap the switch "Memory" | "Not saved" with "Check your connection and try again."; behind it the switch is on again | 30 s |
| 71 | Offline | Tap "OK" | The message closes | 3 s |
| 72 | Offline | Tap the pin of the first card ("Pin memory") | The badge "Pinned" at once; the change is sent when the server answers | 30 s |
| 73 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 74 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 75 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 76 | Refresh | Set up PHONE-LINK settings/memory | "4 memories" and the four switches as you left them | 20 s |

### Pass

Each switch saved or said it could not, one press saved one memory, delete asked first, and the list matched the account after a restart.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the number of memories shown.

### Reset

1. Set up GATE-NORMAL. Turn the three lower switches back. Memories are removed in flow 05.

## Flow MOBILE-MEMORY-03: Tell memory what never to remember

Covers: `mobile:/settings/memory-exclusions`

First run: to confirm

### Preconditions and visual anchors

- Start: The Memory page, signed in as `qamem` in Cloud mode, gate on Normal. Local mode has no such row.
- State: No excluded terms; all four source switches on.
- Anchors: the title "Never remember"; "Cloud account memory"; a field and "Add".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/memory | "Cloud Memory" | 15 s |
| 2 | Tap "Never remember" | "Never remember" with "Cloud account memory", "New memories with these terms aren't saved. Existing ones stay.", a field (grey "e.g. my home address", read aloud "Term to never remember"), a faded "Add" and "No exclusions yet." | 10 s |
| 3 | Type `Home Address` | "Add" is bright | 3 s |
| 4 | Tap "Add" (read aloud "Add term") | A chip "home address" in small letters, and the field is empty | 10 s |
| 5 | Scroll to "Where memories come from" | Four switches, all on: "Automatically captured from chats", "Saved on the web app", "Saved on Desktop", "Saved on mobile"; under them "Off keeps a source out of answers without deleting it." | 3 s |
| 6 | Tap the switch "Automatically captured from chats" | The four fade while it saves, then this one is off | 10 s |
| 7 | Tap the switch "Saved on the web app" | It is off | 10 s |
| 8 | Tap the switch "Saved on Desktop" | The switch is off | 10 s |
| 9 | Tap the switch "Saved on mobile" | It is off | 10 s |
| 10 | Tap the x on the chip (read aloud "Stop excluding home address") | The chip is gone and "No exclusions yet." is back | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 12 | Loading | Set up PHONE-LINK settings/memory-exclusions | A ring for about 5 seconds; the field takes no typing and no switch shows until then | 40 s |
| 13 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 14 | Repeated press | Type `abc` | "Add" is bright | 3 s |
| 15 | Repeated press | Rapid-tap "Add" | One chip "abc" | 10 s |
| 16 | Session ends while idle | Set up SESSION-REVOKED (account qamem) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 17 | Session ends mid-action | Set up PHONE-SIGN-IN qamem | A chat in Cloud mode | 90 s |
| 18 | Session ends mid-action | Set up PHONE-LINK settings/memory-exclusions | The chip "abc" | 15 s |
| 19 | Session ends mid-action | Type `halfterm` | The word is in the field | 3 s |
| 20 | Session ends mid-action | Set up SESSION-REVOKED (account qamem) | "Log in or sign up" with "Your session ended. Sign in again to continue."; no chip "halfterm" was made | 120 s |
| 21 | Input limits | Set up PHONE-SIGN-IN qamem | A chat in Cloud mode | 90 s |
| 22 | Input limits | Set up PHONE-LINK settings/memory-exclusions | Only the chip "abc", and an empty field | 15 s |
| 23 | Input limits | Type `ab` | "Add" is bright | 3 s |
| 24 | Input limits | Tap "Add" | "Enter at least 3 characters, shorter terms match almost anything." in red, and no new chip | 3 s |
| 25 | Input limits | Clear the field | The red line is gone | 3 s |
| 26 | Input limits | Paste a text of 120 letters | The field holds 100 of them and takes no more | 3 s |
| 27 | Input limits | Clear the field | The field is empty | 3 s |
| 28 | Input limits | Type `ABC` | "Add" is bright | 3 s |
| 29 | Input limits | Tap "Add" | The field is empty and there is still one chip "abc" | 5 s |
| 30 | Input limits | Type `<b> 😀 سلام` | The characters stand as typed | 3 s |
| 31 | Input limits | Tap "Add" | A chip that reads `<b> 😀 سلام`, with the tag as text | 10 s |
| 32 | Empty | Look | The two chips; "No exclusions yet." showed under the field only while there was none | 3 s |
| 33 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 34 | Error | Set up PHONE-LINK settings | "Settings" | 5 s |
| 35 | Error | Set up PHONE-LINK settings/memory-exclusions | "Something went wrong on our side. Try again shortly." in red, and "Retry"; no chips and no switches | 30 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 37 | Error | Tap "Retry" (read aloud "Retry loading what memory leaves out") | The two chips and the four switches | 15 s |
| 38 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 39 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 40 | Offline | Type `offline term` | The words are in the field | 3 s |
| 41 | Offline | Tap "Add" | "Could not reach the server. Check your connection and try again." in red; "offline term" stays in the field and there is no new chip | 30 s |
| 42 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 43 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 44 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 45 | Refresh | Set up PHONE-LINK settings/memory-exclusions | The two chips, without "offline term" | 20 s |

### Pass

Terms were saved once in small letters, short and repeated ones were refused, failures kept the typed words, and the switches saved.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the chips shown.

### Reset

1. Set up GATE-NORMAL. Turn the four switches on. Tap the x on every chip.
