# Phone: agents and sites

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Agents and Sites screens of AGI Mobile: make, publish and manage an agent, and manage a published site. Publishing a page from a chat is in `artifacts-and-files.md`; running an agent on a timer is in `schedules-and-reminders.md`.

## Covers

- `mobile:/agents`
- `mobile:/agents/[id]`
- `mobile:/sites`
- `mobile:/sites/[token]`
- `panel:mobile/agents-screen`
- `panel:mobile/agent-editor-screen`
- `panel:mobile/agent-config-sections`
- `panel:mobile/agent-manage-sections`
- `panel:mobile/sites-screen`
- `panel:mobile/shared-sites-list`
- `panel:mobile/site-detail-screen`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND, PHONE-OFFLINE and PHONE-FILES. Every flow starts with the app already on the simulator or emulator.

- **PHONE-SEND words.** Type the words in the message box, then tap the arrow ("Send message").
- **PHONE-LOG-OUT.** Tap the menu button at the top left, tap "Settings", scroll to the end, tap "Log out", then "Log out" in the question.
- **PHONE-LINK path.** Opens one screen of the app. iPhone: Run `xcrun simctl openurl booted "agiworkforce:///path"`. Android: Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce:///path"`. Put the path named in the step.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-AGENTS.** Tap the menu button at the top left, tap "More", tap "Agents".
- **PHONE-SITES.** Tap the menu button at the top left, tap "More", tap "Sites".

## Flow MOBILE-AGENTS-01: Make an agent, save it, publish it and chat with it

Covers: `mobile:/agents`, `mobile:/agents/[id]`, `panel:mobile/agents-screen`, `panel:mobile/agent-editor-screen`, `panel:mobile/agent-config-sections`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode (Set up PHONE-SIGN-IN lane-mobile), phone upright.
- State: Gate on Normal. The account has no agent of its own.
- Anchors: the title "Agents" with a back arrow ("Go back") and "New" at the right; under it "All", "Yours", "By AGI".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-AGENTS | Grey rows, then "Import from file" and the group "By AGI" with "Coding partner", "Brainstormer", "Writing editor", "Learning coach", "Career guide", "Research helper"; no "Your agents" | 15 s |
| 2 | Tap "New" (read as "Create an agent") | "New agent" with "Create" greyed out, and the cards "Identity", "Behaviour", "Model and tools" and "Skills" | 10 s |
| 3 | Look at "Identity" | "Name" ("Research assistant"), "Description" ("What this agent is for, in a sentence"), "Icon" and "Colour" with choices | 5 s |
| 4 | Look at "Behaviour" | "Instructions" ("How the agent should think, answer and use its tools"), "Output examples" with "Show the shape of a good answer. The agent follows the format, not the facts.", "Conversation starter" ("Something a person might ask first") | 5 s |
| 5 | Look at "Model and tools" and "Skills" | "Whatever the chat uses" with "Choose", switches "Web search", "Code execution", "Image generation", "Messages a day, per person" ("No limit"); "The agent can load only the skills turned on here." with "Every skill turned on for the person chatting". No "Connectors" part | 10 s |
| 6 | Type the name `QA helper` in "Name" | "Create" is no longer greyed out | 3 s |
| 7 | Type `Short helper` in "Description" | The words are in the field | 3 s |
| 8 | Type `Answer briefly.` in "Instructions" | The words are in the field | 3 s |
| 9 | Type `QA short` in "Conversation starter" | "Add starter" is no longer greyed out | 3 s |
| 10 | Tap "Add starter" | "QA short" is listed with an x ("Remove conversation starter 1") | 3 s |
| 11 | Tap the x ("Remove conversation starter 1") | The starter is gone | 3 s |
| 12 | Tap "Choose" (read as "Choose the agent's model") | The model sheet opens | 8 s |
| 13 | Tap a model row | The sheet closes and its name replaces "Whatever the chat uses", with "Clear" | 5 s |
| 14 | Tap "Clear" (read as "Use whatever model the chat uses") | "Whatever the chat uses" again | 3 s |
| 15 | Tap "Create" (read as "Create the agent") | The button says "Loading...", then grey rows, then the screen is titled "QA helper" with "Save" faded, "Chat with QA helper", and the cards "Knowledge", "Publish", "Sharing", "Activity" and "Manage" below | 30 s |
| 16 | Tap "Chat with QA helper" | The button says "Loading...", then an empty chat of this agent | 20 s |
| 17 | Type `QA short` | The words are in the box | 3 s |
| 18 | Tap the arrow ("Send message") | "Short answer from the test model." | 20 s |
| 19 | Set up PHONE-AGENTS | "QA helper" under "Your agents" with "Short helper", "Draft" and a button "Chat" (read as "Chat with QA helper"), without pulling the list down | 15 s |
| 20 | Tap "Yours" | Only "Your agents" | 3 s |
| 21 | Tap "By AGI" | Only the group "By AGI" | 3 s |
| 22 | Tap "All" | Both groups | 3 s |
| 23 | Tap "New" | "New agent" with every field empty: nothing of "QA helper" stands in it | 10 s |
| 24 | Tap "Go back" | The list, with no question | 5 s |
| 25 | Tap the row "QA helper" (read as "QA helper. Draft") | The editor with your words | 10 s |
| 26 | Scroll to "Publish" | "Others use the published version. Saving keeps a draft until you publish.", "Draft", "What changed" ("Optional note for this version") and "Publish" | 5 s |
| 27 | Type `first` in "What changed" | The words are in the field | 3 s |
| 28 | Tap "Publish" (read as "Publish this agent") | The button says "Loading...", then "Only you" replaces "Draft" and "Version history" shows "Version 1 · Live" with the date and "first" | 20 s |
| 29 | Type ` Be kind.` at the end of "Instructions" | "Save" is no longer faded; "Publish update" is faded under "Save your changes before publishing." | 5 s |
| 30 | Tap "Save" (read as "Save changes as a draft") | "Save" says "Loading...", then is faded again; the state says "Only you · Unpublished changes" and "Publish update" is filled | 15 s |
| 31 | Tap "Publish update" (read as "Publish this update") | "Version 2 · Live", and "Version 1" has "Restore" | 20 s |
| 32 | Type ` Maybe.` at the end of "Instructions" | "Save" is no longer faded | 5 s |
| 33 | Tap "Go back" | "Discard changes?" with "You have unsaved changes.", "Discard" and "Keep Editing" | 5 s |
| 34 | Tap "Keep Editing" | The editor with " Maybe." still there | 3 s |
| 35 | Tap "Go back" | The same question | 5 s |
| 36 | Tap "Discard" | The list | 5 s |
| 37 | Tap the row "QA helper" | "Instructions" ends with "Be kind."; " Maybe." is gone | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 38 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 39 | Loading | Set up PHONE-LINK agents/new | The empty form at once; the skills list says "Loading…" until it arrives | 40 s |
| 40 | Loading | Set up PHONE-RESTART | The app opens | 20 s |
| 41 | Loading | Set up PHONE-LINK agents | Grey rows, never "No agents here yet", then the list | 40 s |
| 42 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 43 | Repeated press | Tap "New" | "New agent" with empty fields | 10 s |
| 44 | Repeated press | Type `QA once` in "Name" | The words are in the field | 3 s |
| 45 | Repeated press | Rapid-tap "Create" | The button says "Loading..." after the first press; the screen is titled "QA once" | 30 s |
| 46 | Repeated press | Tap "Go back" | One row "QA once", not two | 10 s |
| 47 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 48 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 49 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 50 | Session ends mid-action | Set up PHONE-LINK agents/new | "New agent" | 10 s |
| 51 | Session ends mid-action | Type `Half an agent` in "Name" | The words are in the field | 3 s |
| 52 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 53 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 54 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 55 | Session ends mid-action | Set up PHONE-AGENTS | No "Half an agent"; the unsaved form is not kept | 15 s |
| 56 | Input limits | Tap "New" | An empty form with "Create" greyed out | 10 s |
| 57 | Input limits | Type three spaces in "Name" | "Create" stays greyed out and "Give the agent a name." shows | 5 s |
| 58 | Input limits | Paste 81 characters into "Name" | The field holds 80 | 5 s |
| 59 | Input limits | Paste 301 characters into "Description" | The field holds 300 | 5 s |
| 60 | Input limits | Type `😀 <b>x</b> مرحبا` in "Instructions" | The characters show as text | 3 s |
| 61 | Input limits | Type `abc` in "Messages a day, per person" | The field stays empty, with "No limit" | 3 s |
| 62 | Input limits | Type `99999` in "Messages a day, per person" | The field reads "10000", the most it takes | 3 s |
| 63 | Input limits | Type `QA starter` in "Conversation starter" | "Add starter" is no longer faded; without a tap on it the words are not part of the agent | 3 s |
| 64 | Input limits | Tap "Go back" | "Discard changes?" with "Discard" and "Keep Editing" | 8 s |
| 65 | Input limits | Tap "Discard" | The list, with no new agent | 5 s |
| 66 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 67 | Empty | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 68 | Empty | Set up PHONE-AGENTS | The "By AGI" rows and no "Your agents" | 15 s |
| 69 | Empty | Tap "Yours" | "No agents here yet" with "Create an agent with its own instructions, files, tools and model, then chat with it or share it." and "Create an agent" | 5 s |
| 70 | Empty | Tap "Create an agent" in the middle of the screen | "New agent" with empty fields | 8 s |
| 71 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 72 | Empty | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 73 | Error | Set up PHONE-LINK agents/new | "New agent" | 10 s |
| 74 | Error | Type `QA fail` in "Name" | The words are in the field | 3 s |
| 75 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 76 | Error | Tap "Create" | The button says "Loading...", then a red box "Could not save this agent. Try again."; the words stay | 30 s |
| 77 | Error | Set up PHONE-LINK agents | A red box "Could not load agents. Check your connection." with "Retry" (read "Try again") | 30 s |
| 78 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 79 | Error | Tap "Retry" | The list with "QA helper" and "QA once"; no "QA fail" | 15 s |
| 80 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 81 | Offline | Tap "Chat" on "QA helper" | A red box "Could not start a chat with QA helper." | 30 s |
| 82 | Offline | Tap the row "QA helper" | Grey rows, then "Could not load this agent" with "Could not load this agent." and "Try again" | 30 s |
| 83 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 84 | Offline | Tap "Try again" | The editor loads | 15 s |
| 85 | Offline | Set up PHONE-OFFLINE | The phone shows that it has no network; BLOCKED for an agent on the iPhone simulator | 20 s |
| 86 | Offline | Tap "Chat with QA helper" | The button says "Loading...", then a red box "Could not start a chat with this agent."; BLOCKED where the row above is | 30 s |
| 87 | Offline | Set up PHONE-ONLINE | The network is back | 20 s |
| 88 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 89 | Refresh | Set up PHONE-AGENTS | "QA helper" under "Your agents" with "Only you" | 15 s |

### Pass

One press made one agent, a published version changed only by "Publish", and every failure left the typed words on screen.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the agent's name, state line and any red box.

### Reset

1. Set up GATE-NORMAL. Delete "QA helper" and "QA once" with "Delete agent" (flow 2) and delete the agent's chat.
2. Run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-AGENTS-02: Manage an agent, try a ready-made one and import a file

Covers: `panel:mobile/agents-screen`, `panel:mobile/agent-editor-screen`, `panel:mobile/agent-manage-sections`

First run: to confirm

### Preconditions and visual anchors

- Start: the published agent "QA helper" open in its editor, signed in as `lane-mobile`. A file `notes.txt` is on the phone.
- State: Gate on Normal.
- Anchors: "Save" at the top right; "Chat with QA helper".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Knowledge" | "Files the agent can read in every chat.", "Loading files…" then "No files yet." and "Add file" | 10 s |
| 2 | Tap "Add file" | The phone's file picker | 8 s |
| 3 | Choose `notes.txt` | "Add file" says "Loading...", then a row "notes.txt" with its size and an x ("Remove notes.txt") | 30 s |
| 4 | Tap the x ("Remove notes.txt") | "Remove notes.txt?" with "QA helper will stop using this file in new chats. You can add it again later.", "Cancel" and "Remove" | 5 s |
| 5 | Tap "Remove" | "No files yet." | 15 s |
| 6 | Scroll to "Sharing" | "Choose who can chat with the published version." with "Only you" and "Specific people" | 10 s |
| 7 | Tap "Specific people" | "Specific people" is chosen, with "Join or create a workspace to share with specific people."; no person is offered | 10 s |
| 8 | Tap "Only you" | It is chosen | 10 s |
| 9 | Scroll to "Activity" | "Loading…" first, then "Last 30 days:" with chats, people and messages; "Recent chats" with a title; "Add a routine" | 10 s |
| 10 | Tap a title under "Recent chats" (read as "Open" and the title) | That chat | 10 s |
| 11 | Set up PHONE-LINK agents | The list | 10 s |
| 12 | Tap the row "QA helper" | The editor | 10 s |
| 13 | Tap "Add a routine" | "New Schedule" with "QA helper" chosen under "Agent" | 10 s |
| 14 | Tap "Go back" | The editor, with no question | 5 s |
| 15 | Scroll to "Manage" | "Pause agent", "Export as Markdown", "Retire agent" and "Delete agent"; "Transfer ownership" shows only when the agent is shared with someone | 5 s |
| 16 | Tap "Pause agent" | The button says "Loading...", then reads "Resume agent"; "Chat with QA helper" is gone | 15 s |
| 17 | Tap "Resume agent" | "Pause agent" again | 15 s |
| 18 | Tap "Export as Markdown" | The button says "Loading...", then the phone's share sheet with the agent's text | 15 s |
| 19 | Swipe the share sheet down to close it | The editor | 5 s |
| 20 | Scroll to "Version history" | "Version 1" with "Restore" (read as "Restore version 1 as the draft") | 5 s |
| 21 | Type ` x` at the end of "Instructions" | "Save" is filled | 3 s |
| 22 | Tap "Restore" | "Replace your unsaved changes?" with "Restoring version 1 replaces the edits you have not saved. They cannot be brought back.", "Cancel" and "Restore" | 5 s |
| 23 | Tap "Restore" in the question | The fields show version 1 | 15 s |
| 24 | Tap "Retire agent" | "Retire QA helper?" with "Nobody can start new chats with it, including people you shared it with. Its existing chats stay readable.", "Cancel", "Retire" | 5 s |
| 25 | Tap "Cancel" | Nothing changes | 3 s |
| 26 | Tap "Retire agent" | The same question | 3 s |
| 27 | Tap "Retire" | "Retire agent", "Pause agent" and "Chat with QA helper" are gone; "Publish" says "Retired" | 15 s |
| 28 | Set up PHONE-AGENTS | "QA helper" under "Retired" | 15 s |
| 29 | Tap the row "QA helper" | The editor | 10 s |
| 30 | Tap "Delete agent" | "Delete QA helper?" with "The agent, its files and its version history are deleted for everyone it is shared with. This cannot be undone.", "Cancel", "Delete" | 5 s |
| 31 | Tap "Delete" | The list without "QA helper" | 15 s |
| 32 | Tap "Chat" on "Brainstormer" (read as "Chat with Brainstormer") | "Chat" says "Loading...", then a chat with that agent | 20 s |
| 33 | Set up PHONE-AGENTS | "Brainstormer" under "Your agents" | 15 s |
| 34 | Tap "Import from file" | The phone's file picker | 8 s |
| 35 | Choose `notes.txt` | "Import from file" says "Loading...", then a red box "The file needs a name in its frontmatter, as a Claude Code agent has."; no agent is made | 30 s |
| 36 | Tap "Import from file" | The phone's file picker | 8 s |
| 37 | Close the file picker without choosing | The list as before and no red box | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 38 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 39 | Loading | Tap a row of "Your agents" | Grey rows, then the editor, with "Loading files…" and "Loading sharing…" until they arrive | 40 s |
| 40 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 41 | Repeated press | Rapid-tap "Export as Markdown" | The button says "Loading..." after the first press; one share sheet | 15 s |
| 42 | Repeated press | Swipe the share sheet down to close it | The editor | 5 s |
| 43 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 44 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 45 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 46 | Session ends mid-action | Set up PHONE-AGENTS | The list | 15 s |
| 47 | Session ends mid-action | Tap a row of "Your agents" | The editor | 10 s |
| 48 | Session ends mid-action | Tap "Delete agent" | The question | 5 s |
| 49 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 50 | Session ends mid-action | Wait 90 seconds | "Log in or sign up". If the phone's question still lies over it, tap "Cancel" | 100 s |
| 51 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 52 | Input limits | Set up PHONE-AGENTS | "Brainstormer" is still under "Your agents" | 15 s |
| 53 | Input limits | Tap the row "Brainstormer" | The editor | 10 s |
| 54 | Input limits | Paste 301 characters into "What changed" | The field holds 300 | 5 s |
| 55 | Empty | Scroll to "Knowledge" | "No files yet." and "Add file" | 10 s |
| 56 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 57 | Error | Tap "Pause agent" | The button says "Loading...", then a red box "Could not change the agent status."; it still reads "Pause agent" | 30 s |
| 58 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 59 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 60 | Offline | Tap "Export as Markdown" | The button says "Loading...", then a red box "Could not export."; no share sheet | 30 s |
| 61 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 62 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 63 | Refresh | Set up PHONE-AGENTS | "Brainstormer" is there and "QA helper" is not | 15 s |

### Pass

Removing, retiring and deleting each asked first, naming what is lost, and "Cancel" changed nothing.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the agent's name and the words of the question or red box.

### Reset

1. Set up GATE-NORMAL. Delete "Brainstormer", any imported agent and the chats, then run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-SITES-01: Look after a published site

Covers: `mobile:/sites`, `mobile:/sites/[token]`, `panel:mobile/sites-screen`, `panel:mobile/site-detail-screen`, `panel:mobile/shared-sites-list`

First run: to confirm

### Preconditions and visual anchors

- Start: the Sites screen signed in as `lane-mobile`, phone upright.
- State: Gate on Normal. One site is published from a chat: ask `QA html`, open the page and publish it (steps in `artifacts-and-files.md`). If publishing is refused, mark the steps that need a site BLOCKED.
- Anchors: "Sites" with a back arrow and a plus ("New site") at the right; "Yours" and "Shared with you".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SITES | Grey rows, then one row with the page's name, "Anyone with the link" and "Version 1" with "Updated" and a date | 20 s |
| 2 | Tap "Shared with you" | Grey rows, then "No shared sites yet" with "Sites people share with you will appear here." | 15 s |
| 3 | Tap "Yours" | Your row again | 3 s |
| 4 | Tap the row (read as the name and who can open it) | A screen titled with the name, with "Link", "Who can open it", "Name", "Publish history" and "Take it down" | 15 s |
| 5 | Tap "Copy link" | The button says "Copied" for two seconds | 3 s |
| 6 | Tap "Share" | The phone's share sheet with the `localhost` address | 8 s |
| 7 | Swipe the share sheet down to close it | The site screen | 5 s |
| 8 | Tap "Open" | The page with "Press me" in a browser sheet inside the app | 8 s |
| 9 | Tap the button that closes the browser sheet | The site screen | 5 s |
| 10 | Tap "Open its chat" | The chat that made the page | 10 s |
| 11 | Set up PHONE-SITES | The list | 15 s |
| 12 | Tap the row | The site screen | 10 s |
| 13 | Look at "Who can open it" | "Anyone with the link" is chosen; "Only your workspace" shows only with a workspace, else "Join or create a workspace to limit a site to its members."; "Invited people" shows only when it is chosen | 5 s |
| 14 | Clear the field "Site name" | "Rename" is faded | 3 s |
| 15 | Type `QA site` | "Rename" is filled | 3 s |
| 16 | Tap "Rename" | The button says "Loading...", then grey rows, then the screen is titled "QA site" | 15 s |
| 17 | Tap "Go back" | The list, where the row reads "QA site" without pulling it down | 8 s |
| 18 | Tap the row "QA site" | The site screen | 10 s |
| 19 | Look at "Publish history" | "Version 1 · Live" with a date and time | 5 s |
| 20 | Tap "Put live" on an older version (read as "Put version 1 live"); BLOCKED until the page was published twice | That version reads "· Live" | 15 s |
| 21 | Look for "Data"; BLOCKED unless the page can save data | It shows only when the page can save data: "What visitors saved through this page.", a count of shared entries and "Clear shared data" | 5 s |
| 22 | Tap "Clear shared data"; BLOCKED until a visitor saved something | "Clear shared data?" with "Everything visitors saved to this page for everyone is erased. Each visitor’s personal data stays theirs. This cannot be undone.", "Cancel" and "Clear" | 5 s |
| 23 | Tap "Cancel" in that question; BLOCKED where the row above is | Nothing changes | 3 s |
| 24 | Tap "Unpublish" | "Unpublish QA site?" with "The link stops working for everyone, and all shared and personal data visitors saved in this site is permanently erased. The original artifact stays in its chat. The deleted data cannot be recovered.", "Cancel", "Unpublish" | 5 s |
| 25 | Tap "Cancel" | The site is unchanged | 3 s |
| 26 | Tap "Delete site and its data" | "Delete QA site and its data?" with the same sentence, "Cancel" and "Delete" | 5 s |
| 27 | Tap "Delete" | The button says "Loading...", then the list without it: "Nothing published" with "Tap + to build a site, or publish an artifact from a Cloud chat." | 20 s |
| 28 | Tap the plus ("New site") | A new chat with "Build a one-page website for " in the message box, not sent | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 30 | Loading | Set up PHONE-RESTART | The app opens | 20 s |
| 31 | Loading | Set up PHONE-LINK sites | Grey rows with "Loading sites…", never "Nothing published" before the answer | 40 s |
| 32 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 33 | Repeated press | Rapid-tap the plus ("New site") | The plus fades after the first press; one new chat opens | 10 s |
| 34 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 35 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 36 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 37 | Session ends mid-action | Set up PHONE-LINK sites/nothing | "This site is not available" with "It was unpublished, or this account cannot manage it." and "Try again" | 15 s |
| 38 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 39 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 40 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 41 | Input limits | Paste 301 characters into "Site name" on a published site; BLOCKED after the delete above until one is published again | The field holds 300 | 30 s |
| 42 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 43 | Empty | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 44 | Empty | Set up PHONE-SITES | "Nothing published" with its sentence, on an account that published nothing | 15 s |
| 45 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 46 | Empty | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 47 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 48 | Error | Set up PHONE-LINK sites | A red box "Could not load your published sites." with "Retry" (read "Try again"); "Nothing published" is not claimed | 30 s |
| 49 | Error | Tap "Shared with you" | A red box "Could not load sites shared with you." with "Retry" | 30 s |
| 50 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 51 | Error | Tap "Retry" | "No shared sites yet" | 15 s |
| 52 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 53 | Offline | Tap "Yours" | The red box "Could not load your published sites." with "Retry" still stands: only "Shared with you" was asked again | 5 s |
| 54 | Offline | Swipe from the top of the list downward | A red box "Could not load your published sites." with "Retry" | 30 s |
| 55 | Offline | Tap the plus ("New site") | The plus fades, then a red box "Could not start a new site."; no chat opens | 30 s |
| 56 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 57 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 58 | Refresh | Set up PHONE-SITES | "Nothing published": the site stayed deleted | 15 s |
| 59 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 60 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 61 | Refresh | Set up PHONE-LINK sites | "Sites are available in AGI Cloud" with "Sites live in AGI Cloud; switching won’t upload your local chats." and "Switch to AGI Cloud" | 10 s |
| 62 | Refresh | Set up PHONE-LINK agents | "Agents are available in AGI Cloud" with "Agents run in AGI Cloud; switching won’t upload your local chats." and the same button | 10 s |
| 63 | Refresh | Tap "Switch to AGI Cloud" | The Agents list | 10 s |

### Pass

A site's name, audience and life changed only by a press, taking it down asked first, and no failure removed a row.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the site's name and the words of the question or red box.

### Reset

1. Set up GATE-NORMAL, set the mode to "Cloud", delete the sites and chats, run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-SITES-02: Needs more than this Mac

Covers: `panel:mobile/shared-sites-list`, `panel:mobile/sites-screen`, `panel:mobile/agent-manage-sections`, `panel:mobile/agent-config-sections`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`. Each step needs a second person, a workspace, connectors or many sites.
- State: Write each step BLOCKED with what is missing.
- Anchors: the words the step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at "Shared with you" after someone shared a site to this account; BLOCKED without that | A row with the name, "Updated" and "Shared by" and three dots (read "More options for" the name) | 20 s |
| 2 | Tap the three dots; BLOCKED without a shared row | "Report" and "Hide" the sharer, or "Hide this site" which asks "It will no longer show in Shared with you on this device." | 5 s |
| 3 | Tap "Load more" under a long shared list; BLOCKED with one page | "Loading more sites…", then more rows | 20 s |
| 4 | Look at "Yours" with more than one page of sites; BLOCKED with one page | "Showing your" a number "newest sites.", "Older", then "Back to first page" | 20 s |
| 5 | Look at an account whose email is not confirmed; BLOCKED without one | "Verify your email to see sites shared with you" with "Sharing matches the confirmed email on your account." | 10 s |
| 6 | Look at an agent someone shared with you; BLOCKED without a second account | "Shared by" the person, a "⋯" button (read "Report or hide" the name), and "Only the owner can change this agent." in its editor | 20 s |
| 7 | Look at "Manage" on an agent shared with a person; BLOCKED without a workspace | "Transfer ownership to someone it is shared with", their names, "Transfer ownership" which asks "Give" the agent "to" the person with "Transfer" | 10 s |
| 8 | Look for "Connectors" in an agent's editor; BLOCKED until connectors are released | "Connectors and skills" with "Every connector the person has connected" | 10 s |
| 9 | Set up PHONE-LINK sites while logged out; BLOCKED after sign-in until you log out | "Sites are available in AGI Cloud" with "Sign in to AGI Cloud", which opens "Log in or sign up" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 11 | Loading | Set up PHONE-LINK sites | Grey rows first | 40 s |
| 12 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 13 | Repeated press | Rapid-tap "Load more"; BLOCKED with one page | Rows are added once | 20 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 15 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 16 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 17 | Session ends mid-action | Tap "Transfer ownership" with GATE-FAILING on; BLOCKED without a workspace | A red box "Could not transfer the agent."; you are still the owner | 30 s |
| 18 | Input limits | Look at "Add file" on an agent with 20 files; BLOCKED without file storage | "Add file" is greyed out | 60 s |
| 19 | Empty | Set up PHONE-LINK sites | "Shared with you" has "No shared sites yet" on an account nobody shared with | 15 s |
| 20 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 21 | Error | Tap "Shared with you" | A red box with "Retry" | 30 s |
| 22 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 23 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 24 | Offline | Tap "Retry" | The red box stays | 30 s |
| 25 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 26 | Refresh | Set up PHONE-RESTART | A hidden shared site stays hidden; BLOCKED without one | 20 s |

### Pass

Every row was seen with its service, or written BLOCKED with what is missing. BLOCKED is never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service was used.

### Reset

1. Set up GATE-NORMAL. Delete what this flow made.
