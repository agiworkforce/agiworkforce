# Settings: General, Appearance and Keyboard

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The "General" entry of the settings window, with its three parts "General", "Appearance" and "Keyboard": profile, preferences, language, custom commands, theme and shortcuts. Opening and searching the window is in `settings/settings-window-and-search.md`.

## Covers

- `panel:web/general-section`
- `panel:web/appearance-section`
- `menu:web/language-selector`
- `dialog:web/custom-commands-settings`
- `panel:web/media-model-preference-row`
- `settings:web/general`
- `settings:web/appearance`
- `settings:web/keyboard`

## Flow SET-GEN-01: Change the look, keep it after a reload, sign out

Covers: `settings:web/general`, `settings:web/appearance`, `panel:web/appearance-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/appearance`, signed in as `free` (Set up SIGN-IN free), window 1280 by 800, gate on Normal. System appearance Light.
- State: every look setting is at its default.
- Anchors: the window "Settings" on "General", scrolled to the heading "Appearance"; the three boxes "System", "Light" and "Dark" beside "Theme".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Theme" with three boxes, "Accent color" with four round colours, "Contrast", "Motion", "Chat font", "Chat text size", "Wrap long code lines" and "Code theme" | 5 s |
| 2 | Click "Dark" (read aloud as "Dark theme") | The whole app turns dark at once and the box "Dark" has the ring | 2 s |
| 3 | Reload | The app is still dark and "Dark" is still marked | 15 s |
| 4 | Click "Light" (read aloud as "Light theme") | The app is light | 2 s |
| 5 | Click "System" (read aloud as "System theme") | The app follows the Mac, which is Light | 2 s |
| 6 | Hover the second round colour | The words "Green" | 2 s |
| 7 | Click the second round colour (read aloud as "Green accent") | A tick in it, and marks take the green (the notice badge, "Upgrade" in the sidebar); "Save profile" stays blue and the other main buttons stay black | 2 s |
| 8 | Click the first round colour ("Blue accent") | The tick is back on blue. "Violet accent" and "Rose accent" are the other two | 2 s |
| 9 | Choose `High` in the list "Contrast" | Lines and text get stronger. The other value is "System", with "System follows your device setting." | 2 s |
| 10 | Choose `System` in the list "Contrast" | As before | 2 s |
| 11 | Click "Reduced" (read aloud as "Reduced motion") | It is marked, under "Less animation in replies and the interface. System follows your device." | 2 s |
| 12 | Click "System" beside "Motion" (read aloud as "System motion") | It is marked | 2 s |
| 13 | Choose `Serif` in the list "Chat font" | The list also offers "Default", "Sans" and "Dyslexic friendly"; under it "Applies to message text. Code always stays monospace." | 2 s |
| 14 | Choose `Large` in the list "Chat text size" | The list also offers "Small" and "Default" | 2 s |
| 15 | Click the switch "Wrap long code lines" | It changes side | 2 s |
| 16 | Click the list "Code theme" | "GitHub", "GitHub dimmed", "GitHub high contrast", "Catppuccin", "Dracula soft" and "Everforest", under "Colors code blocks in dark mode. Light mode keeps high contrast." | 2 s |
| 17 | Press Escape | The list closes | 1 s |
| 18 | Press Escape | The window closes | 3 s |
| 19 | Click the account button at the bottom of the sidebar | A menu with "Settings" and "Log out" | 2 s |
| 20 | Click "Log out" | The public home page ("Stop switching AI apps", with "Sign in" at the top). The chat list is gone | 15 s |
| 21 | Set up SIGN-IN free | The chat page, with large text in serif letters in any chat | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Empty | Open `http://localhost:3000/chat#settings/appearance` | The part shows the chosen values, never an empty row | 10 s |
| 23 | Repeated press | Rapid-click "Dark" | One change to dark, no flashing afterwards | 2 s |
| 24 | Repeated press | Rapid-click the switch "Wrap long code lines" | It ends on one side and stays there | 5 s |
| 25 | Input limits | Look | This part holds only buttons, lists and a switch; there is no box to type in | 2 s |
| 26 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 27 | Loading | Reload | The page comes in dark without a flash of the light design first | 40 s |
| 28 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 30 | Error | Click "Light" | The app turns light at once, and a red line "The network gate answered instead of the server. This device keeps your choice." with "Retry" shows | 20 s |
| 31 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 32 | Error | Click "Retry" | The red line is gone: the account now holds Light | 10 s |
| 33 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 34 | Offline | Click "Dark" | The app turns dark at once, and a red line "You appear to be offline. Check your connection. This device keeps your choice." with "Retry" shows | 20 s |
| 35 | Offline | Set up BROWSER-ONLINE | The window stays dark, and within a few seconds the red line is gone: the theme was sent by itself | 2 s |
| 36 | Refresh | Reload | Dark, with "Chat font" "Serif" and "Chat text size" "Large" | 20 s |
| 37 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 38 | Offline | Choose `Small` in the list "Chat text size" | A red line "You appear to be offline. Check your connection. This device keeps your choice." with "Retry" | 20 s |
| 39 | Offline | Switch to a second browser signed in as the same account, with "Appearance" open | "Chat text size" says "Large", the account's value | 10 s |
| 40 | Offline | Choose `Default` in the list "Chat text size" | The second browser shows "Default" | 10 s |
| 41 | Offline | Set up BROWSER-ONLINE | A toast "Changed more recently on your account, so the change made on this device was not sent: Chat text size." and "Chat text size" says "Default" | 20 s |
| 42 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 43 | Session ends mid-action | Click "Light" | The app turns light, and a red line "Your session has expired. Sign in again to continue." with the link "Sign in again"; the page does not go to sign-in by itself | 20 s |
| 44 | Session ends mid-action | Set up SIGN-IN free | The app is dark again, because signing in again clears what this browser had not sent | 20 s |

### Pass

Every control changed the look at once, the theme was still there after a reload and after signing in again, and "Log out" ended the session.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited. For a look that is wrong, add which part of the screen did not change.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. In "Appearance" set "Theme" to "System", the colour to blue, "Chat font" and "Chat text size" to "Default" and "Wrap long code lines" as it was.

## Flow SET-GEN-02: Name and photo

Covers: `panel:web/general-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/general`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: the account has no photo. Note the full name shown now. `agi-qa-files` holds `picture.png` and `too-large.txt`.
- Anchors: the heading "Profile", a round with your initials, the account's address, "Upload photo", the field "Full name" and "Save profile".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "PNG, JPEG, GIF, or WebP. Up to 5 MB.", and a line "Response style, instructions and what AGI knows about you are in Personalization." | 10 s |
| 2 | Click "Upload photo" | The Mac's file window. The button is read aloud through the field "Profile photo" | 3 s |
| 3 | Choose `picture.png` | "Working…", then the picture in the round (read aloud as "Your profile photo"), the button says "Change photo" and "Remove" shows. If storage is missing, a red line instead: write it and mark the photo steps BLOCKED | 20 s |
| 4 | Click "Remove" | The initials are back and the button says "Upload photo" | 15 s |
| 5 | Clear the field "Full name" | Grey words "Your name", and "Save profile" is greyed out | 2 s |
| 6 | Type `QA Name` | "Save profile" can be pressed | 2 s |
| 7 | Click "Save profile" | "Saving...", then "Saved"; the name at the bottom of the sidebar is "QA Name" | 15 s |
| 8 | Click "Personalization" in the line above the button | The window shows "Personalization" | 5 s |
| 9 | Click "General" | "Full name" holds "QA Name" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Empty | Clear the field "Full name" | Grey words "Your name" | 2 s |
| 11 | Input limits | Type three spaces | "Save profile" stays greyed out | 2 s |
| 12 | Input limits | Clear the field "Full name" | The field is empty | 2 s |
| 13 | Input limits | Type 81 letters `a` | The field holds 80, not one more | 10 s |
| 14 | Input limits | Clear the field "Full name" | The field is empty | 2 s |
| 15 | Input limits | Type `QA <b>😀 سلام` | The characters stand as typed | 2 s |
| 16 | Repeated press | Rapid-click "Save profile" | One "Saved"; the gate's page counts one request to save | 15 s |
| 17 | Refresh | Reload | "Full name" holds "QA <b>😀 سلام" as text, also in the sidebar | 15 s |
| 18 | Input limits | Click "Upload photo" | The file window | 3 s |
| 19 | Input limits | Look at `too-large.txt` in the file window | It is greyed out and cannot be chosen, because only pictures are offered | 3 s |
| 20 | Input limits | Press Escape | The file window closes | 2 s |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 22 | Loading | Reload | "Loading profile…" beside a greyed out "Save profile" until the name is there | 40 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Error | Type `x` at the end of "Full name" | The letter is added | 2 s |
| 25 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 26 | Error | Click "Save profile" | "The network gate answered instead of the server." beside the button, no "Saved", the field keeps your text | 15 s |
| 27 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 28 | Offline | Click "Save profile" | "You appear to be offline. Check your connection." beside the button, the text is kept | 20 s |
| 29 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 30 | Offline | Click "Save profile" | "Saved" and the red message is gone | 15 s |
| 31 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the field | 5 s |
| 32 | Session ends mid-action | Type `y` at the end of "Full name" | The letter is added | 2 s |
| 33 | Session ends mid-action | Click "Save profile" | "Your session has expired. Sign in again to continue." with the link "Sign in again" beside the button, never "Saved" | 15 s |
| 34 | Session ends while idle | Set up SIGN-IN free | A signed-in chat page | 20 s |
| 35 | Session ends while idle | Open `http://localhost:3000/chat#settings/general` | "Full name" does not end in "y" | 10 s |

### Pass

The name was saved only by "Save profile", at most 80 characters, shown as text everywhere, and a failed save kept what was typed.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Type the name noted at the start in "Full name", click "Save profile", and remove the photo if one is left.

## Flow SET-GEN-03: Preferences, language and the message box

Covers: `panel:web/general-section`, `menu:web/language-selector`, `panel:web/media-model-preference-row`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/general`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: "Display language" is English. "Send with Enter" is on.
- Anchors: the heading "Preferences" under "Profile", then "Composer", "Custom commands" and "Open source licenses" further down.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at "Sidebar items" | Buttons "Projects", "Library", "Sites", "Health", "Study", "Scheduled", "Live artifacts", "Agents" and maybe "Admin", under "Hide anything you do not use from the left rail." | 5 s |
| 2 | Click "Library" in "Sidebar items" | It loses its mark and "Library" leaves the sidebar | 3 s |
| 3 | Click "Library" in "Sidebar items" | It is back in the sidebar | 3 s |
| 4 | Click the list "Display language" | "English" and "Español", under "Translates menus, navigation, pricing and the names of most settings. Explanations stay in English. Conversations are unaffected." | 3 s |
| 5 | Choose `Español` | The sidebar's words and the settings window's own list turn Spanish ("Cuenta", "Facturación"), and so do the names of the settings beside it ("Modelo predeterminado"); the sentences under them stay English | 5 s |
| 6 | Choose `English` in that list ("Idioma de la interfaz") | English again | 5 s |
| 7 | Look at "Default model" | "Last used" is chosen, under "New chats start with this model." | 10 s |
| 8 | Click the list "Default model" | "Last used", the plan's models, and others as the model's name then "(needs Premium)" or "(needs Max)" | 3 s |
| 9 | Choose one that says "needs" | The list goes back, and under it a line with the model's name, "needs", the plan, and a link "Upgrade to use" | 3 s |
| 10 | Look at "Image model" | A list starting "Automatic", with "Used when you ask any model for an image. Picking a model for one image overrides it." | 10 s |
| 11 | Look at "Video model" | The same for video, with "Used when you ask any model for a video. Picking a model for one video overrides it." | 10 s |
| 12 | Click the switch "Show model name under responses" | It is on (it starts off). Under it: "Off hides the model line. It stays in the reply's menu, and notices about a change still show." | 3 s |
| 13 | Click the list "Reasoning effort" | Words from "none" upwards: "none", "low", "medium", "high", "xhigh", "max"; a level the plan lacks ends ", not on your plan" and is greyed out. On `free` with "Auto" those are "high", "xhigh" and "max", and "medium" stands in the box while nothing is picked; "max" in the box there is FAIL. For a model that always reasons "none" is not in the list. The box shows the level that is sent, for a level above the plan the most the plan allows. On a paid plan with "Auto" the box says "each model's own level" while nothing is picked, and after a pick a line under it starts "On Auto, some models" when some run at another level or have none. Under it "Each chat can change this in the composer." and a link "Choosing a model and effort" | 3 s |
| 14 | Press Escape | The list closes | 1 s |
| 15 | Click the switch "Suggest follow-ups after web searches" | It changes side | 3 s |
| 16 | Look at "Read-aloud voice" | A list starting "Browser default", a button "Preview" and "Audio plays on your system default output device." (with a cloud voice the row is "Backup read-aloud voice") | 3 s |
| 17 | Click "Preview" | A voice says "This is how read-aloud sounds in this voice." and the button says "Stop" | 5 s |
| 18 | Click "Stop" | The voice stops and the button says "Preview" | 3 s |
| 19 | Click "Fast" beside "Read-aloud speed" | It is marked; the others are "Slow" and "Normal" (read aloud as "Fast read-aloud speed") | 2 s |
| 20 | Click "Faster" beside "Voice conversation pace" | It is marked; the others are "Slower", "Normal" and "Fastest" (read aloud as "Faster voice conversation pace") | 2 s |
| 21 | Click "View shortcuts" beside "Keyboard shortcuts" | The window scrolls to "Keyboard" | 5 s |
| 22 | Scroll to "Composer" | "Send with Enter" with "Off: Enter starts a new line and Cmd + Enter sends.", and "Follow-up behavior" with "Queue" and "Steer" | 5 s |
| 23 | Click "Steer" | It is marked | 2 s |
| 24 | Click the switch "Send with Enter" | It is off | 2 s |
| 25 | Look | No row "Follow-ups while a coding agent works": that row, with "Steer" and "Queue", shows only in AGI Desktop | 2 s |
| 26 | Scroll to "Open source licenses" | "Third-party notices for bundled dependencies." and the button "View" (read aloud as "View open source licenses") | 3 s |
| 27 | Click "View" | A new tab with the notices | 10 s |
| 28 | Close the new tab | The settings window is still open | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Refresh | Reload | "Send with Enter" off, "Steer" marked, "Fast" and "Faster" marked, the model line switch on | 20 s |
| 30 | Repeated press | Rapid-click the switch "Send with Enter" | It ends on one side and stays there after 5 seconds | 5 s |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 32 | Loading | Reload | "Loading image models…" and "Loading video models…" until the lists come; the other rows do not jump | 40 s |
| 33 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 34 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 35 | Error | Reload | "Retry loading" beside "Image model" and "Video model", and a red line "The network gate answered instead of the server. This device keeps your choice." with "Retry" | 30 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 37 | Error | Click "Retry loading" beside "Image model" | The list of image models | 15 s |
| 38 | Error | Reload | The red line is gone | 20 s |
| 39 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 40 | Offline | Click "Queue" | It is marked, and a red line "You appear to be offline. Check your connection. This device keeps your choice." with "Retry" | 20 s |
| 41 | Offline | Set up BROWSER-ONLINE | The window stays, and within a few seconds the red line is gone: the choice was sent by itself | 2 s |
| 42 | Offline | Reload | "Queue" is still marked | 20 s |
| 43 | Input limits | Look | "Preferences" and "Composer" hold only lists, switches and buttons; there is no box to type in | 2 s |
| 44 | Empty | Set up SIGN-IN new | A new account's chat page | 30 s |
| 45 | Empty | Open `http://localhost:3000/chat#settings/general` | The defaults: "Last used", "Send with Enter" on, English | 15 s |
| 46 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 47 | Session ends mid-action | Click the switch "Send with Enter" | It moves, then a red line "Your session has expired. Sign in again to continue." with the link "Sign in again"; the page does not go to sign-in by itself | 20 s |
| 48 | Session ends mid-action | Set up SIGN-IN new | A signed-in chat page | 20 s |

### Pass

Each preference changed at once, was still there after a reload, and a choice that did not reach the account said so.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Set "Send with Enter" on, "Queue" or "Steer" as it was, the model line switch off, the follow-ups switch as it was, both speeds to "Normal", language English.

## Flow SET-GEN-04: Make, change and delete a custom command

Covers: `dialog:web/custom-commands-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/general`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: no custom commands.
- Anchors: the heading "Custom commands" with "Your own slash commands, saved to your account on every device." and the button "New command".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Custom commands" | "No custom commands yet. Create one to get started." | 3 s |
| 2 | Click "New command" | A dialog "New custom command" with "Name" "(slug, no spaces)" (grey word "summarize"), "Description" "(shown in the slash menu)" (grey words "Summarize the selected text"), "Template" "(use {{input}} for user text)", "Cancel" and "Create command" | 3 s |
| 3 | Look at "Template" | Grey words "Summarize the following in 3 bullet points:" and `{{input}}` | 2 s |
| 4 | Type `qa-echo` in "Name" | The word stands in the field | 2 s |
| 5 | Type `QA command` in "Description" | "10/100" under the field | 2 s |
| 6 | Type `QA echo {{input}}` in "Template" | The words stand in the field | 2 s |
| 7 | Click "Create command" | The dialog closes; "1 custom command" and a row "/qa-echo" with "QA command" and the template | 3 s |
| 8 | Press Escape | The settings window closes | 3 s |
| 9 | Type `/qa` in the message box | A list with "/qa-echo" | 3 s |
| 10 | Press Escape | The list closes | 2 s |
| 11 | Open `http://localhost:3000/chat#settings/general` | The row "/qa-echo" | 10 s |
| 12 | Click the pencil on the row (read aloud as "Edit /" followed by the name) | A dialog "Edit command" with the three fields filled and "Save changes" | 3 s |
| 13 | Type ` two` at the end of "Description" | The words are added | 2 s |
| 14 | Click "Save changes" | The row says "QA command two" | 3 s |
| 15 | Click the bin on the row (read aloud as "Delete /" followed by the name) | A question "Delete /qa-echo?" with "This custom command will be permanently removed. This cannot be undone.", "Cancel" and "Delete" | 3 s |
| 16 | Click "Cancel" | The row stays | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Input limits | Click "New command" | The empty dialog | 3 s |
| 18 | Input limits | Click "Create command" | "Name must be 2-32 characters: lowercase letters, numbers, and hyphens only. No spaces." and "Template is required." | 2 s |
| 19 | Input limits | Type `A B` in "Name" | The words stand in the field and the red line stays | 2 s |
| 20 | Input limits | Clear the field "Name" | The field is empty | 2 s |
| 21 | Input limits | Type `qa-echo` in "Name" | "A command with this name already exists." | 2 s |
| 22 | Input limits | Type 120 letters `a` in "Description" | The field stops at 100 and the count says "100/100" | 10 s |
| 23 | Input limits | Clear the field "Description" | The count says "0/100" | 2 s |
| 24 | Input limits | Clear the field "Name" | The field is empty | 2 s |
| 25 | Input limits | Type `qa-two` in "Name" | The red line is gone | 2 s |
| 26 | Input limits | Type `<b>😀 سلام` in "Template" | The characters stand as typed | 2 s |
| 27 | Repeated press | Rapid-click "Create command" | One row "/qa-two", shown with its characters as text | 3 s |
| 28 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 29 | Loading | Reload | The rows "/qa-echo" and "/qa-two" show as soon as the part does, from this browser's own copy | 40 s |
| 30 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Refresh | Reload | "2 custom commands" | 20 s |
| 32 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 33 | Error | Click the bin on "/qa-two" | The question "Delete /qa-two?" | 2 s |
| 34 | Error | Click "Delete" | The row is gone, and a red line "The network gate answered instead of the server. This device keeps your choice." with "Retry" shows at the foot of the window. Do not click it | 20 s |
| 35 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 36 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 37 | Offline | Click the bin on "/qa-echo" | The question | 2 s |
| 38 | Offline | Click "Delete" | The row is gone and the words "No custom commands yet. Create one to get started." show | 10 s |
| 39 | Offline | Set up BROWSER-ONLINE | The window stays, and within a few seconds the red line is gone: both removals were sent by themselves | 2 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 41 | Session ends mid-action | Click "New command" | The dialog | 3 s |
| 42 | Session ends mid-action | Type `qa-lost` in "Name" | The word stands in the field | 2 s |
| 43 | Session ends mid-action | Type `hello` in "Template" | The word stands in the field | 2 s |
| 44 | Session ends mid-action | Click "Create command" | A row "/qa-lost", and at the foot of the window the red line "Your session has expired. Sign in again to continue." with the link "Sign in again" | 15 s |
| 45 | Session ends mid-action | Set up SIGN-IN free | A signed-in chat page | 20 s |
| 46 | Empty | Open `http://localhost:3000/chat#settings/general` | "No custom commands yet. Create one to get started.": both removals reached the account, and "/qa-lost" never did | 15 s |

### Pass

A command was made, offered in the message box, changed and deleted only after the question, and every bad value was refused with its own words.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete "/qa-echo", "/qa-two" and "/qa-lost" if they are listed.

## Flow SET-GEN-05: Keyboard shortcuts

Covers: `settings:web/keyboard`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/keyboard`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: no shortcut was changed or turned off.
- Anchors: the heading "Keyboard" with "To change a shortcut, select its keys, then press the new combination.", a box "Search shortcuts" and the group "App".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Groups "App", "Composer", "Code" and "Everywhere" (with "Open command palette"), each row with its keys; "Restore defaults" at the bottom is greyed out | 5 s |
| 2 | Click the keys of "Copy last message" | The box says "Press keys" | 2 s |
| 3 | Press Command Shift E | The row shows the new keys, "1 shortcut uses your keys" at the bottom | 3 s |
| 4 | Click the keys of "Toggle artifacts panel" | "Press keys" | 2 s |
| 5 | Press Command Shift E | A red line ending "is already used by Copy last message." | 3 s |
| 6 | Press Escape | The old keys are back, the red line is gone and the window stays open | 2 s |
| 7 | Click the switch of "Toggle sidebar" | It is off and the bottom says "1 shortcut turned off" | 2 s |
| 8 | Press Escape | The window closes | 3 s |
| 9 | Click an empty place on the page | The message box loses its cursor | 2 s |
| 10 | Press Command B | The sidebar does not open or close | 3 s |
| 11 | Open `http://localhost:3000/chat#settings/keyboard` | The new keys and the off switch are still there | 10 s |
| 12 | Click "Restore defaults" | A question "Restore default shortcuts?" with "Every key combination you recorded goes back to its default and every shortcut turns back on. To use your own keys again you would record them again." and "Restore defaults" | 3 s |
| 13 | Click "Restore defaults" in the question | Both rows are as at the start and the button is greyed out | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Input limits | Click the keys of "Copy last message" | "Press keys" | 2 s |
| 15 | Input limits | Press E | A red line "Hold Cmd, and Shift if you like, while you press one key." | 3 s |
| 16 | Input limits | Press Command D | A red line ending "is already used by the browser or your system." | 3 s |
| 17 | Input limits | Press Tab | The old keys are back and the red line is gone | 2 s |
| 18 | Empty | Click "Search shortcuts" | The cursor is in the box | 1 s |
| 19 | Empty | Type `<b>😀` | No shortcuts match, followed by the words you typed, as text | 2 s |
| 20 | Input limits | Clear the box "Search shortcuts" | All groups are back | 2 s |
| 21 | Repeated press | Rapid-click the switch of "Toggle sidebar" | It ends on one side; the bottom line agrees with it | 3 s |
| 22 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 23 | Loading | Click "Restore defaults" | The switch of "Toggle sidebar" goes on at once, with no question and without waiting for the server | 3 s |
| 24 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 26 | Error | Click the switch of "Toggle sidebar" | It turns off at once | 5 s |
| 27 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 29 | Offline | Click the switch of "Toggle sidebar" | It turns on at once | 3 s |
| 30 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 31 | Refresh | Reload | The switch of "Toggle sidebar" is on | 15 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the list | 5 s |
| 33 | Session ends mid-action | Click the keys of "Copy last message" | "Press keys" | 2 s |
| 34 | Session ends mid-action | Press Command Shift E | The new keys show; the choice is kept on this browser | 3 s |
| 35 | Session ends mid-action | Set up SIGN-IN free | A signed-in page | 20 s |
| 36 | Session ends while idle | Open `http://localhost:3000/chat#settings/keyboard` | "Copy last message" still shows Command Shift E, because shortcuts are kept in this browser | 15 s |

### Pass

A shortcut was recorded, refused when taken, switched off so that it stopped working, and everything went back with "Restore defaults".

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the keys you pressed, the account and the window size.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. In "Keyboard" click "Restore defaults" and confirm, if the button is not greyed out.

## Needs more than this Mac

| What | Why it cannot run here |
| --- | --- |
| "Another command uses this name. Edit one of them to give it a unique name." | Two commands with one name can only come from two computers that synced. BLOCKED |
| "Follow-ups while a coding agent works" | AGI Desktop only; the desktop files test it |
| "Account email unavailable", "Could not upload your photo. Try again.", "Upload failed.", "Could not remove the photo.", "Pick a PNG, JPEG, GIF, or WebP image.", a file name with "was not uploaded. The location and camera details in a picture are removed before it leaves your device, and this file could not be read well enough to do that. Save a copy from a photo app and upload that instead." | Need an account without an address, a storage failure, a file of a refused kind that the file window lets you pick, or a damaged picture. BLOCKED |
| "Automatic (" a model's name ")" under "Image model" and "Video model", "Saved." | Needs a picture or video provider on the stack |
