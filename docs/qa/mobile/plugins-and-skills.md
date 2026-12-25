# Phone: Customize, skills and plugins

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Customize screen of AGI Mobile with its search and suggestions, the Skills screens and the Plugins screens. Connectors are in `connectors.md`; agents are in `agents-and-sites.md`.

## Covers

- `mobile:/customize`
- `mobile:/skills`
- `mobile:/skills/[name]`
- `mobile:/plugins`
- `mobile:/plugins/[id]`
- `mobile:/plugins/installed`
- `mobile:/plugins/sources`
- `panel:mobile/customize-search`
- `panel:mobile/discover-section`
- `panel:mobile/skills-screen`
- `panel:mobile/skill-detail-screen`
- `sheet:mobile/new-skill`
- `menu:mobile/skill-mention-palette`
- `panel:mobile/plugins-screen`
- `panel:mobile/plugin-detail-screen`
- `panel:mobile/installed-plugins-screen`
- `panel:mobile/installed-plugin-tiles`
- `panel:mobile/plugin-sources-screen`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND, PHONE-OFFLINE and PHONE-FILES. Every flow starts with the app already on the simulator or emulator.

- **PHONE-SEND words.** Type the words in the message box, then tap the arrow ("Send message").
- **PHONE-NEW-CHAT.** Open the side menu and tap "New chat".
- **PHONE-LOG-OUT.** Tap the menu button at the top left, tap "Settings", scroll to the end, tap "Log out", then "Log out" in the question.
- **PHONE-LINK path.** Opens one screen of the app. iPhone: Run `xcrun simctl openurl booted "agiworkforce:///path"`. Android: Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce:///path"`. Put the path named in the step.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.

## Flow MOBILE-PLUGINS-01: Look around Customize and search it

Covers: `mobile:/customize`, `panel:mobile/customize-search`, `panel:mobile/discover-section`

First run: to confirm

### Preconditions and visual anchors

- Start: the Customize screen (Set up PHONE-LINK customize), signed in as `lane-mobile` in Cloud mode.
- State: Gate on Normal.
- Anchors: the title "Customize" with a magnifier; rows for settings; four cards "Plugins", "Skills", "Connectors", "Agents".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK customize | "Customize" with rows such as "Personalization", "Memory", "Capabilities", "Device Integrations" and "Reflect" | 15 s |
| 2 | Look further down | "Customize your chats" with "Add tools and skills that fit how you work", groups such as "Everyday tools" or "Business essentials" with rows, and "Everything that shapes what the assistant can do for you, in one place." | 15 s |
| 3 | Look at the cards | "Plugins" ("Bundles of skills, connectors and agents from AGI, partners and marketplaces."), "Skills" ("Instructions and files the assistant loads when a task needs them."), "Connectors" ("Apps and data sources the assistant can read from and act in."), "Agents" ("Assistants with their own instructions, knowledge, tools and sharing.") | 5 s |
| 4 | Tap "Add" on a suggested skill (read "Add" and its name); BLOCKED when no skill is suggested | A ring (read "Adding" and the name), then a tick (read the name ", added") | 20 s |
| 5 | Tap a suggested row (read its name and sentence) | The skill's or app's own page | 10 s |
| 6 | Tap "Go back" | Customize | 5 s |
| 7 | Tap "Skills" | The Skills screen | 10 s |
| 8 | Tap "Go back" | Customize | 5 s |
| 9 | Tap the magnifier | A field "Search Customize" with "Cancel" (read "Cancel search") | 3 s |
| 10 | Type `a` | Groups of results with their names; a long group ends "Show all" a number | 15 s |
| 11 | Tap "Show all" and its number under a long group; BLOCKED when every group is short | The whole group | 5 s |
| 12 | Tap a result | Its page opens | 10 s |
| 13 | Tap "Go back" | Customize | 5 s |
| 14 | Tap the magnifier | The field | 3 s |
| 15 | Type `zzzqq` | "Nothing matches "zzzqq"" with "Clear" | 15 s |
| 16 | Tap "Clear" | The field is empty | 3 s |
| 17 | Type `skill` | Groups of results again | 10 s |
| 18 | Tap the x in the field ("Clear search") | The field is empty | 3 s |
| 19 | Tap "Cancel" | Customize without the field | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 21 | Loading | Set up PHONE-LINK customize | The rows at once; a ring (read "Loading suggestions") before the suggestions | 40 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 23 | Repeated press | Rapid-tap "Skills" | One Skills screen; one "Go back" returns | 8 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 25 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 26 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 27 | Session ends mid-action | Set up PHONE-LINK customize | Customize | 15 s |
| 28 | Session ends mid-action | Tap the magnifier | The field | 3 s |
| 29 | Session ends mid-action | Type `half` | Results that have "half" in them, or "Nothing matches "half"" | 10 s |
| 30 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 31 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 32 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 33 | Input limits | Set up PHONE-LINK customize | Customize | 15 s |
| 34 | Input limits | Tap the magnifier | The field | 3 s |
| 35 | Input limits | Type three spaces | No results part and no "Nothing matches" | 5 s |
| 36 | Input limits | Type `😀<b>` after the spaces | "Nothing matches" with the characters as text | 10 s |
| 37 | Input limits | Paste 1000 characters | The field stops at its limit; "Nothing matches" and its first words, and the screen still scrolls | 10 s |
| 38 | Input limits | Tap "Cancel" | Customize | 3 s |
| 39 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 40 | Empty | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 41 | Empty | Set up PHONE-LINK customize | The same rows and the same four cards | 15 s |
| 42 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 43 | Empty | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 44 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 45 | Error | Set up PHONE-RESTART | The app opens | 20 s |
| 46 | Error | Set up PHONE-LINK customize | A red box "Could not load suggestions" with "Retry" (read "Try again"); the four cards still open their screens | 30 s |
| 47 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 48 | Error | Tap "Retry" | The suggestions load | 15 s |
| 49 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 50 | Offline | Tap the magnifier | The field | 3 s |
| 51 | Offline | Type `a` | "Could not load all results" with "Retry", over the results that are kept on the phone | 30 s |
| 52 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 53 | Offline | Set up PHONE-OFFLINE | The phone shows that it has no network; BLOCKED for an agent on the iPhone simulator | 20 s |
| 54 | Offline | Tap "Cancel" | Customize with its rows and cards; BLOCKED where the row above is | 5 s |
| 55 | Offline | Set up PHONE-ONLINE | The network is back | 20 s |
| 56 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 57 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 58 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 59 | Refresh | Set up PHONE-LINK customize | The settings rows and "Tools and skills run in AGI Cloud; switching won’t upload your local chats." with "Switch to AGI Cloud"; no four cards | 10 s |

### Pass

Customize showed its parts, search found or said it found nothing, and nothing was added without a tap.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the group and row names.

### Reset

1. Set up GATE-NORMAL, set the mode to "Cloud" and uninstall any skill added.

## Flow MOBILE-PLUGINS-02: Install a skill, use it, and write one of your own

Covers: `mobile:/skills`, `mobile:/skills/[name]`, `panel:mobile/skills-screen`, `panel:mobile/skill-detail-screen`, `sheet:mobile/new-skill`, `menu:mobile/skill-mention-palette`

First run: to confirm

### Preconditions and visual anchors

- Start: the Skills screen (Set up PHONE-LINK skills), signed in as `lane-mobile` in Cloud mode.
- State: Gate on Normal. No skill of your own.
- Anchors: "Go back", the title of the catalog, a field "Search skills", buttons "New skill" and "Import".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK skills | Grey rows, then "Install a Skill to use it in your AGI Cloud messages." when none is installed, or a line such as "2 SKILLS INSTALLED", with "New skill" and "Import" and a list of skills | 20 s |
| 2 | Look at a row | The name, a sentence or "No description provided.", "Built in" or "Managed", "Installed" or "Not installed" or "Coming later", sometimes "Needs" and tool names, and "Details" | 5 s |
| 3 | Tap "Install" on one row (read "Install" and the name) | The button changes to "Uninstall", "Use in chat" appears and the count grows by one | 20 s |
| 4 | Tap "Details" (read "Open" the name "details") | A screen with the name, a version, the sentence, a switch "Turned on" ("Turned-on skills load in your Cloud chats when a task needs them.") and "Files" | 15 s |
| 5 | Tap the switch "Turned on" | It turns off and stays off after a moment | 10 s |
| 6 | Tap the switch "Turned on" | It is on again | 10 s |
| 7 | Look at "Needs" when it shows | "Tools:" and names, and for a connector "Connected" or "Not connected" with "Connect" (read "Connect" its name) | 5 s |
| 8 | Tap a file under "Files" (read "Open" and its path) | Its words show with "Close file"; a file with no preview is read ", no preview" | 10 s |
| 9 | Tap "Close file" | The list of files | 3 s |
| 10 | Look at "Make your own" | "Use as a template" on a built in skill; "Edit instructions" and "Delete skill" on your own | 5 s |
| 11 | Tap "Go back" | The Skills screen | 5 s |
| 12 | Tap "Use in chat" (read "Use" the name "in chat") | A chat with the skill's name above the box and an x | 10 s |
| 13 | Set up PHONE-LINK skills | The Skills screen | 15 s |
| 14 | Tap "New skill" | A sheet "New skill" with "Only you can use it. Name it with lowercase letters, numbers and hyphens.", fields "weekly-report" ("Skill name"), "When to use this skill" ("Skill description"), "Instructions the assistant follows when this skill is used" ("Skill instructions"), "Cancel" and "Create" (read "Create skill") greyed out | 8 s |
| 15 | Type the name `qa-skill` in "Skill name" | The words are in the field | 3 s |
| 16 | Type `QA steps` in "Skill description" | The words are in the field | 3 s |
| 17 | Type `Answer briefly.` in "Skill instructions" | "Create" is filled | 3 s |
| 18 | Tap "Create" | The button shows a ring, the sheet closes and the list has "qa-skill" marked "Personal" | 20 s |
| 19 | Tap "Details" on "qa-skill" (read "Open qa-skill details") | The skill's page with "Edit instructions" and "Delete skill"; no switch "Turned on": your own skills are always on | 10 s |
| 20 | Tap "Edit instructions" | A sheet "Edit skill" with "Save" (read "Save skill") | 8 s |
| 21 | Type ` Be kind.` at the end of "Skill instructions" | The words are in the field | 3 s |
| 22 | Tap "Save" | The sheet closes and the page shows the change | 15 s |
| 23 | Set up PHONE-NEW-CHAT | An empty chat | 8 s |
| 24 | Type `@qa` in the message box | A list above it with "qa-skill" (read "Use the qa-skill skill") | 8 s |
| 25 | Tap that row | The skill's name stands above the box and "@qa" is gone | 5 s |
| 26 | Set up PHONE-LINK skills/qa-skill | The skill's page | 15 s |
| 27 | Tap "Delete skill" | "Delete qa-skill?" with "The skill and its instructions are deleted from your account and stop loading in every chat. This cannot be undone.", "Cancel" and "Delete" | 5 s |
| 28 | Tap "Delete" | The list without "qa-skill" | 20 s |
| 29 | Tap "Import" (read "Import a skill from a SKILL.md or zip file") | The phone's file picker | 8 s |
| 30 | Choose `notes.txt` | A red box with the reason the server gives and "Retry" (read "Try again"); it does not start with "Refresh failed", and no skill is added | 20 s |
| 31 | Tap "Search skills" | The keyboard opens | 3 s |
| 32 | Type `zzz` | "No matching Skills" with "No Skills match “zzz”. Try a different name, description, or source." and "Clear search" | 8 s |
| 33 | Tap "Clear search" | The list | 5 s |
| 34 | Type `z` in "Search skills" | An x shows in the field (read "Clear skill search") | 5 s |
| 35 | Tap the x | The field is empty | 3 s |
| 36 | Tap the row's "Uninstall" button | "Install" again and the count drops | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 37 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 38 | Loading | Set up PHONE-RESTART | The app opens | 20 s |
| 39 | Loading | Set up PHONE-LINK skills | Grey rows, never "No managed Skills yet" before the list | 40 s |
| 40 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 41 | Repeated press | Rapid-tap one "Install" button | The button shows a ring and is faded after the first press; the count grows by one | 20 s |
| 42 | Repeated press | Tap the same row's "Uninstall" | "Install" again | 20 s |
| 43 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 44 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 45 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 46 | Session ends mid-action | Set up PHONE-LINK skills | The list | 15 s |
| 47 | Session ends mid-action | Tap "New skill" | The sheet | 8 s |
| 48 | Session ends mid-action | Type `half` in "Skill name" | The words are in the field | 3 s |
| 49 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 50 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 51 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 52 | Input limits | Set up PHONE-LINK skills | No "half" skill in the list | 15 s |
| 53 | Input limits | Tap "New skill" | The sheet with "Create" greyed out | 8 s |
| 54 | Input limits | Type three spaces in every field | "Create" stays greyed out | 10 s |
| 55 | Input limits | Type `Bad Name 😀` in "Skill name" | The words show as typed | 3 s |
| 56 | Input limits | Type `x` in "Skill description" | The letter is in the field | 3 s |
| 57 | Input limits | Type `x` in "Skill instructions" | "Create" is filled | 3 s |
| 58 | Input limits | Tap "Create" | A red sentence about the name; the sheet and its words stay, and no skill is made | 15 s |
| 59 | Input limits | Paste 100000 characters into "Skill instructions" | The field holds them and the sheet still scrolls to "Create" | 20 s |
| 60 | Input limits | Tap "Cancel" | "Discard changes?" with "You have unsaved changes.", "Discard" and "Keep Editing" | 5 s |
| 61 | Input limits | Tap "Keep Editing" | The sheet with your words | 3 s |
| 62 | Input limits | Tap "Cancel" | The same question | 3 s |
| 63 | Input limits | Tap "Discard" | The list and no new skill | 5 s |
| 64 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 65 | Empty | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 66 | Empty | Set up PHONE-LINK skills/nothing-here | "Skill not found" with "It may have been removed or renamed." | 15 s |
| 67 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 68 | Empty | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 69 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 70 | Error | Set up PHONE-RESTART | The app opens | 20 s |
| 71 | Error | Set up PHONE-LINK skills | "Could not load Skills" with "Could not load Skills. Check your connection and try again." and "Try again" | 30 s |
| 72 | Error | Set up PHONE-LINK skills/qa-skill | "Could not load this skill" with "Could not load this skill. Check your connection and try again." and "Try again" | 30 s |
| 73 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 74 | Error | Tap "Try again" | "Skill not found" with "It may have been removed or renamed.": "qa-skill" was deleted | 15 s |
| 75 | Offline | Set up PHONE-LINK skills | The list, read again | 15 s |
| 76 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 77 | Offline | Tap an "Install" button | The button shows a ring, then a red "Could not install this skill. Try again." on that row; the button still says "Install" | 30 s |
| 78 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 79 | Offline | Set up PHONE-OFFLINE | The phone shows that it has no network; BLOCKED for an agent on the iPhone simulator | 20 s |
| 80 | Offline | Swipe from the top of the list downward | The rows stay under a red "Refresh failed: Could not load Skills. Check your connection and try again." with "Retry" (read "Retry refreshing Skills"); BLOCKED where the row above is | 30 s |
| 81 | Offline | Set up PHONE-ONLINE | The network is back | 20 s |
| 82 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 83 | Refresh | Set up PHONE-LINK skills | Installed skills are still installed; "qa-skill" is gone | 20 s |
| 84 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 85 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 86 | Refresh | Set up PHONE-LINK skills | "Skills are available in AGI Cloud" with "Skills run in AGI Cloud; switching won’t upload your local chats." and "Switch to AGI Cloud" | 10 s |

### Pass

Each press installed, saved or deleted once, delete asked first, and a failure said so on the row or screen.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the skill's name and any red line.

### Reset

1. Set up GATE-NORMAL, set the mode to "Cloud", delete "qa-skill", uninstall what was installed and delete the chat.

## Flow MOBILE-PLUGINS-03: Browse plugins, add one and remove it

Covers: `mobile:/plugins`, `mobile:/plugins/[id]`, `mobile:/plugins/installed`, `mobile:/plugins/sources`, `panel:mobile/plugins-screen`, `panel:mobile/plugin-detail-screen`, `panel:mobile/installed-plugins-screen`, `panel:mobile/installed-plugin-tiles`, `panel:mobile/plugin-sources-screen`

First run: to confirm

### Preconditions and visual anchors

- Start: the Plugins screen (Set up PHONE-LINK plugins), signed in as `lane-mobile` in Cloud mode.
- State: Gate on Normal. No plugin added. If the list says "No plugins yet", mark the steps that need a plugin BLOCKED.
- Anchors: the title "Plugins" (a tap on it opens a menu); "Permissions"; pills "All", "Built in", "Partners", "Marketplace"; "Search plugins" at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK plugins | A ring, then "Permissions" ("Choose when AGI asks before a plugin acts."), the pills and plugin rows under headings such as "Popular" or "All plugins" | 20 s |
| 2 | Tap "Built in" | Only plugins marked as built in; "No matching plugins" with "Try a different name, category or source." when there is none | 15 s |
| 3 | Tap "All" | Every plugin | 10 s |
| 4 | Swipe the row of pills to its end | After "Marketplace" the pills "Popular" (read "Sort by popular") and "Name" (read "Sort by name") | 5 s |
| 5 | Tap "Name" | It is selected and the rows are in the order of their names | 10 s |
| 6 | Look for "Every category" and section titles | "Recommended for you" ("They use connectors you already connected"), "Popular" ("Verified plugins people install most") or a category; write which show | 5 s |
| 7 | Tap "Show more"; BLOCKED when every section is short | More rows | 15 s |
| 8 | Tap "Install" on one row (read "Install" and the name) | A question "Install" with the plugin's name and "?" that lists what it needs, with "Cancel" and "Install" | 10 s |
| 9 | Tap "Install" in the question; BLOCKED when the plugin needs nothing and none came | A ring, a toast "Installed" with the name, then the row says "Installed" and an "Installed" part with its picture appears at the top (read the name ", installed") | 30 s |
| 10 | Tap the three dots on that row (read "More actions for" the name) | A menu with "View details", "Turn off" ("Turn on" when it is off) and "Remove" | 5 s |
| 11 | Tap "View details" | The plugin's page with the name, "Verified" when so, "Version", "Works with" and a switch "Turned on" ("Its skills and agents load in your Cloud chats while this is on.") | 15 s |
| 12 | Look down the page | "What it includes" (skills, agents, MCP servers, commands), "Connectors" ("Each connector stays off until you connect it yourself."), "Permissions" ("What this plugin says it needs. Installing it agrees to these; you can remove it at any time."), "Security scan", sometimes "Try asking" and "More from" its maker | 10 s |
| 13 | Tap "Homepage"; BLOCKED when the plugin lists none | A web page opens over the app | 15 s |
| 14 | Tap the button that closes it | The plugin's page | 5 s |
| 15 | Look at "Customize"; BLOCKED for a plugin without skills | "Choose which of its skills load in your chats." with a switch for each skill | 10 s |
| 16 | Look for "Update to" and "Switch version" | Each shows only when there is a newer or another version | 3 s |
| 17 | Tap "Remove plugin" | "Remove" the name "?" with "Its skills and agents stop loading in your Cloud chats and its settings are cleared. You can install it again later.", "Cancel" and "Remove" | 5 s |
| 18 | Tap "Cancel" | Nothing changes | 3 s |
| 19 | Tap "Go back" | The Plugins screen | 5 s |
| 20 | Tap the title "Plugins" | A menu "Customize" with "Skills", "Connectors", "Sources" and others, and "Cancel" | 5 s |
| 21 | Tap "Sources" | "Plugin sources" with "Add a marketplace" and "Sync a plugin marketplace from a GitHub repository or git URL." | 15 s |
| 22 | Look at the two fields | "https://github.com/owner/marketplace" ("Repository URL") and "Branch or tag (optional)", with "Sync marketplace" | 5 s |
| 23 | Set up PHONE-LINK plugins/installed | "Added" with "Permissions", the plugin's picture and row, and "Search plugins" | 15 s |
| 24 | Type `zzz` in "Search plugins" | "No matching plugins" with "Try a different name." | 8 s |
| 25 | Tap the x in the field ("Clear plugin search") | The row is back | 5 s |
| 26 | Tap the plugin's row | Its page | 10 s |
| 27 | Tap "Remove plugin" | The question | 5 s |
| 28 | Tap "Remove" | "Remove plugin" says "Loading...", then the page offers "Install" again | 20 s |
| 29 | Set up PHONE-LINK plugins/installed | "No plugins added yet" with "Plugins you add appear here." and "Browse plugins" | 15 s |
| 30 | Tap "Browse plugins" | The Plugins screen | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 32 | Loading | Set up PHONE-RESTART | The app opens | 20 s |
| 33 | Loading | Set up PHONE-LINK plugins | A ring, never "No plugins yet" before the list | 40 s |
| 34 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 35 | Repeated press | Rapid-tap one "Install" button | At most one question; after "Install" in it the plugin is added once and one toast shows | 30 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 37 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 38 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 39 | Session ends mid-action | Set up PHONE-LINK plugins/sources | "Plugin sources" | 15 s |
| 40 | Session ends mid-action | Type `https://github.com/x` in "Repository URL" | The words are in the field | 5 s |
| 41 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 42 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 43 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 44 | Input limits | Set up PHONE-LINK plugins | The screen | 15 s |
| 45 | Input limits | Type `😀<b>` in "Search plugins" | "No matching plugins" | 8 s |
| 46 | Input limits | Paste 1000 characters into "Search plugins" | The field holds them; "No matching plugins", and the screen still scrolls | 10 s |
| 47 | Input limits | Set up PHONE-LINK plugins/sources | "Sync marketplace" is greyed out with an empty address | 10 s |
| 48 | Empty | Set up PHONE-LINK plugins/installed | The plugin of the rapid press above, once | 15 s |
| 49 | Empty | Tap the plugin's row | Its page | 10 s |
| 50 | Empty | Tap "Remove plugin" | The question | 5 s |
| 51 | Empty | Tap "Remove" | The page offers "Install" again | 20 s |
| 52 | Empty | Set up PHONE-LINK plugins/installed | "No plugins added yet" with "Plugins you add appear here." and "Browse plugins" | 15 s |
| 53 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 54 | Error | Set up PHONE-RESTART | The app opens | 20 s |
| 55 | Error | Set up PHONE-LINK plugins | A red box "Could not load plugins. Check your connection." with "Retry" (read "Try again") | 30 s |
| 56 | Error | Set up PHONE-LINK plugins/installed | A red box "Could not load your plugins." with "Retry" | 30 s |
| 57 | Error | Set up PHONE-LINK plugins/sources | A red box "Could not load your plugin sources." with "Retry" | 30 s |
| 58 | Error | Set up PHONE-LINK plugins/nothing-here | "Could not load this plugin" with "Could not load this plugin." and "Try again" | 30 s |
| 59 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 60 | Error | Tap "Try again" | "Could not load this plugin" with "Plugin not found" | 15 s |
| 61 | Offline | Set up PHONE-LINK plugins | The list | 15 s |
| 62 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 63 | Offline | Tap an "Install" button; BLOCKED with no plugin | A box with the plugin's name and "Could not install" the name; the row still offers "Install" | 30 s |
| 64 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 65 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 66 | Refresh | Set up PHONE-LINK plugins/installed | The same plugins as before the restart | 15 s |
| 67 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 68 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 69 | Refresh | Set up PHONE-LINK plugins | "Plugins are available in AGI Cloud" with "Plugins live in AGI Cloud; switching won’t upload your local chats." and "Switch to AGI Cloud" | 10 s |

### Pass

A plugin was added and removed only by a press, removing asked first, and a failure added nothing.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the plugin's name and any red box.

### Reset

1. Set up GATE-NORMAL, set the mode to "Cloud" and remove any plugin added.

## Flow MOBILE-PLUGINS-04: Needs more than this Mac

Covers: `panel:mobile/plugin-sources-screen`, `panel:mobile/plugin-detail-screen`, `panel:mobile/plugins-screen`, `panel:mobile/installed-plugin-tiles`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`. Each step needs a real marketplace, a workspace or a plugin with versions.
- State: Write each step BLOCKED with what is missing.
- Anchors: the words the step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "Sync marketplace" with a real address; BLOCKED without internet to GitHub | A card with the marketplace's name, a count of plugins, "Install", "Remove" and "Submit to directory" (read "Submit" the name "to the directory"), "Sync again" (read "Sync" the name "again") and "Remove marketplace" | 60 s |
| 2 | Tap "Remove marketplace"; BLOCKED | "Remove" the name "?" with "Its plugins leave your directory. Plugins you already installed from it stay installed." | 10 s |
| 3 | Look at "Your submissions"; BLOCKED | "Plugins you sent to the public directory and where each review stands.", a status with "scan passed" or "scan needs review", and "Withdraw" | 20 s |
| 4 | Look at a workspace's plugins; BLOCKED without a workspace | "From" the workspace with "Plugins your workspace publishes for its members.", switches "Installed" and "Turned on", or "Your workspace has not published any plugins." | 20 s |
| 5 | Look at a plugin with a newer version; BLOCKED | "Updates available", "Version" with "Installed version", "Update to" a number, "Choose a version to stay on", "(installed)" and "Switch version", which asks "Switch to version" with "Switch" | 30 s |
| 6 | Look at a plugin whose skills did not load; BLOCKED | "Needs attention" with "These skills did not load:" and "Reinstall" (read "Reinstall" the name) | 20 s |
| 7 | Look at a plugin that uses an app; BLOCKED without one | "Connected" or "Not connected" with "Connect" (read "Connect" the app), and on its scan "Blocks:" or "Review:" lines | 20 s |
| 8 | Look at the top with more plugins added than fit; BLOCKED | A last tile read "more installed plugins" with a number, which opens "Added" | 20 s |
| 9 | Look at "More from" a maker; BLOCKED with one plugin per maker | Rows read "Open" and the name | 10 s |
| 10 | Look at a plugin the phone cannot run; BLOCKED without one | Its button reads "Not available on mobile" and is faded | 10 s |
| 11 | Set up PHONE-LINK plugins while logged out; BLOCKED after sign-in until you log out | "Plugins are available in AGI Cloud" with "Sign in to AGI Cloud" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 13 | Loading | Set up PHONE-LINK plugins/sources | A ring before the cards | 40 s |
| 14 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 15 | Repeated press | Rapid-tap "Sync marketplace"; BLOCKED | One card is added | 60 s |
| 16 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 17 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 18 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 19 | Session ends mid-action | Tap "Sync marketplace" on a typed address while the gate is on "Server errors"; BLOCKED | A red "That marketplace could not be synced."; the address stays in its field | 30 s |
| 20 | Input limits | Type `not an address` in "Repository URL"; BLOCKED without internet | A red sentence that the address cannot be used; no card is added | 30 s |
| 21 | Empty | Set up PHONE-LINK plugins/sources | "Add a marketplace" with no cards under it | 15 s |
| 22 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 23 | Error | Set up PHONE-LINK plugins/sources | A red box "Could not load your plugin sources." with "Retry" | 30 s |
| 24 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 25 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 26 | Offline | Tap "Retry" | The red box stays | 30 s |
| 27 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 28 | Refresh | Set up PHONE-RESTART | A synced marketplace is still listed; BLOCKED without one | 20 s |

### Pass

Every row was seen with its service, or written BLOCKED with what is missing. BLOCKED is never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service was used.

### Reset

1. Set up GATE-NORMAL. Remove any marketplace and plugin added.
