# Phone settings: list, search, general, appearance

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings list of AGI Mobile, its search and help menu, and the General pages. The image model and the Performance page are in `settings-media-and-performance.md`; account pages are in `settings-account-and-security.md`; data pages are in `settings-privacy-and-data.md`; Time and focus and Permissions are in `settings-notifications-and-permissions.md`; the Quick Access page is in `support-legal-and-phone-extras.md`. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings`
- `panel:mobile/settings-index`
- `panel:mobile/settings-search`
- `panel:mobile/common`
- `mobile:/settings/general`
- `mobile:/settings/appearance`
- `mobile:/settings/accent-color`
- `panel:mobile/general-index`
- `panel:mobile/appearance-index`
- `panel:mobile/accent-color-index`
- `mobile:/settings/app-language`
- `mobile:/settings/map-provider`
- `panel:mobile/app-language-screen`
- `panel:mobile/map-provider-screen`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-SETTINGS.** Do PHONE-LINK settings. It opens the Settings page from every screen.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.

## Flow MOBILE-SETLOOK-01: Find a setting in the list, the search and the help menu

Covers: `mobile:/settings`, `panel:mobile/settings-index`, `panel:mobile/settings-search`, `panel:mobile/common`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up PHONE-STACK, then PHONE-SIGN-IN lane-mobile. AGI Mobile shows a chat in Cloud mode, phone upright.
- State: Gate on Normal.
- Anchors: the drawer's "Settings" row; on the Settings page an x at the top left, the title "Settings", an i in a circle at the top right, a search field and a switch with "Local" and "Cloud".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the menu button at the top left ("Open navigation drawer") | The drawer slides in from the left with a row "Settings" | 3 s |
| 2 | Tap "Settings" | The title "Settings", the x ("Close settings") at the left, the i ("Help and information") at the right, the field "Search settings", and "Local" and "Cloud" with "Cloud" marked | 5 s |
| 3 | Look | Rows "Account" with the account's name and a round picture, "Switch account" with its address, "Customize" with "Personality, memory, connectors and more", "General", "Notifications", "Voice", "Safety", "Security and login", "AGI Code", "Storage", "Data controls" and a red "Log out" with the address | 3 s |
| 4 | Tap "Local" (read aloud "Local Mode") | The first card is one row "Profile" with "Local profile"; "Switch account" and "Security and login" are gone, and "Customize" reads "Personality, memory and more" | 3 s |
| 5 | Tap "Profile" | The page "Profile" | 5 s |
| 6 | Tap the back arrow ("Go back") | "Settings" with "Local" marked | 3 s |
| 7 | Tap "Cloud" (read aloud "AGI Cloud") | "Account" and "Security and login" are back | 3 s |
| 8 | Tap "Account" | The page "Account" with the row "Account details" | 5 s |
| 9 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 10 | Tap "Switch account" | The page "Switch account" with a row "Log out" and the line "Log out on this phone, then sign in with the account you want to use." When the sign-in service allows several accounts at once: the account with a tick, and "Add account". Write which | 5 s |
| 11 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 12 | Tap "Customize" | The page "Customize" | 5 s |
| 13 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 14 | Tap "Notifications" | The page "Notifications" | 5 s |
| 15 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 16 | Tap "Voice" | The page "Voice" with "Voice on this device" | 5 s |
| 17 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 18 | Tap "Safety" | The page "Safety" with "Content safeguards" | 5 s |
| 19 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 20 | Tap "Security and login" | The page "Security and login" | 5 s |
| 21 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 22 | Tap "AGI Code" | The page "AGI Code" | 5 s |
| 23 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 24 | Tap "Storage" | The page "Storage" | 5 s |
| 25 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 26 | Tap "Data controls" | The page "Data controls" | 5 s |
| 27 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 28 | Tap "Log out" at the bottom | A question "Log out" with "Log out of", the address and "on this device?", "Cancel" and "Log out" | 3 s |
| 29 | Tap "Cancel" | The question closes and "Settings" still shows the account | 3 s |
| 30 | Tap the field "Search settings" | The keyboard comes up | 3 s |
| 31 | Type `theme` | One card with one row, "Appearance" and under it "General", instead of the settings rows; "Local" and "Cloud" are gone; an x at the right of the field | 3 s |
| 32 | Tap "Appearance" | The page "Appearance" opens | 3 s |
| 33 | Tap the back arrow ("Go back") | "Settings" with `theme` still in the field and the one result under it | 3 s |
| 34 | Clear the search field | The cards are back | 3 s |
| 35 | Type `email` | A row "Account details" with "Account" under it | 3 s |
| 36 | Tap the x ("Clear settings search") | The field is empty and the cards are back | 3 s |
| 37 | Tap the i ("Help and information") | A sheet "Help and information" with "Help Center", "Privacy Center", "Terms of Service", "Privacy Policy", "Report App Issue", "Export diagnostics", "About" with "v" and a version number, and "Cancel" | 3 s |
| 38 | Tap "Privacy Center" | The sheet closes and the page "Privacy" opens | 5 s |
| 39 | Tap the back arrow ("Go back") | "Settings", with no sheet | 3 s |
| 40 | Tap the i ("Help and information") | The sheet is open | 3 s |
| 41 | Tap "About" | The page "About" with "AGI Mobile", "v" and the version the sheet showed | 5 s |
| 42 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 43 | Tap the i ("Help and information") | The sheet is open | 3 s |
| 44 | Tap "Report App Issue" | The page "Report App Issue" with three tiles, "General feedback" marked | 5 s |
| 45 | Tap the back arrow ("Go back") | "Settings" | 3 s |
| 46 | Tap the i ("Help and information") | The sheet is open | 3 s |
| 47 | Tap "Help Center" | A browser panel over the app shows the help page of `localhost:3000` | 15 s |
| 48 | Close the browser panel | "Settings" | 3 s |
| 49 | Tap the i ("Help and information") | The sheet is open | 3 s |
| 50 | Tap "Terms of Service" | The browser panel shows the terms page of `localhost:3000` | 15 s |
| 51 | Close the browser panel | "Settings" | 3 s |
| 52 | Tap the i ("Help and information") | The sheet is open | 3 s |
| 53 | Tap "Privacy Policy" | The browser panel shows the privacy policy of `localhost:3000` | 15 s |
| 54 | Close the browser panel | "Settings" | 3 s |
| 55 | Tap the i ("Help and information") | The sheet is open | 3 s |
| 56 | Tap the dimmed area above the sheet ("Dismiss help menu") | The sheet closes and no page opened | 3 s |
| 57 | Tap the i ("Help and information") | The sheet is open | 3 s |
| 58 | Tap "Export diagnostics" | A question "Share diagnostics?" with "It never includes your messages, files or passwords.", "Cancel" and "Continue" | 3 s |
| 59 | Tap "Cancel" | The question closes and no share sheet opens | 3 s |
| 60 | Tap the i ("Help and information") | The sheet is open | 3 s |
| 61 | Tap "Export diagnostics" | The question "Share diagnostics?" | 3 s |
| 62 | Tap "Continue" | The phone's share sheet with one file whose name ends in ".json" | 10 s |
| 63 | Close the share sheet | "Settings", with no message | 3 s |
| 64 | Tap the x ("Close settings") | The chat you had before Settings | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 65 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 66 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 30 s |
| 67 | Loading | Set up PHONE-SETTINGS | All rows at once, with no ring; "Account" shows a name, which may change once to the name you saved, and no row moves | 30 s |
| 68 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 69 | Repeated press | Rapid-tap "General" | The page "General" | 5 s |
| 70 | Repeated press | Tap the back arrow ("Go back") | "Settings", so five presses opened one page | 3 s |
| 71 | Repeated press | Rapid-tap the i ("Help and information") | One sheet "Help and information" | 3 s |
| 72 | Repeated press | Tap "Cancel" | No sheet is left and the row "General" can be tapped | 3 s |
| 73 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 74 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode; the phone does not go back to Settings by itself | 90 s |
| 75 | Session ends mid-action | Set up PHONE-SETTINGS | The Settings page | 5 s |
| 76 | Session ends mid-action | Type `them` in the field "Search settings" | The one result "Appearance" | 3 s |
| 77 | Session ends mid-action | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 78 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 79 | Session ends mid-action | Set up PHONE-SETTINGS | The field "Search settings" is empty: the half word is not kept | 5 s |
| 80 | Input limits | Type one space | The cards stay; spaces alone are not a search | 3 s |
| 81 | Input limits | Clear the search field | The field is empty | 3 s |
| 82 | Input limits | Type `<b>zz 😀 سلام` | The line `No settings match "<b>zz 😀 سلام"`, with the tag shown as text | 3 s |
| 83 | Input limits | Clear the search field | The cards are back | 3 s |
| 84 | Input limits | Paste a text of 300 letters | The field takes it, and the line `No settings match` with the letters wraps inside the page | 3 s |
| 85 | Input limits | Tap the x ("Clear settings search") | The cards are back | 3 s |
| 86 | Empty | Type `zzzz` | `No settings match "zzzz"` and no rows | 3 s |
| 87 | Empty | Tap the x ("Clear settings search") | The full list is back | 3 s |
| 88 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 89 | Error | Tap "General" | The "General" page opens in full; its settings are kept on the phone | 5 s |
| 90 | Error | Tap the back arrow ("Go back") | The Settings page with all its rows | 3 s |
| 91 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 92 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 93 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 94 | Offline | Type `theme` | The one result "Appearance", found on the phone | 3 s |
| 95 | Offline | Tap the x ("Clear settings search") | The list is back | 3 s |
| 96 | Offline | Tap the i ("Help and information") | The sheet is open | 3 s |
| 97 | Offline | Tap "Help Center" | The browser panel says in the browser's own words that the page cannot be opened | 30 s |
| 98 | Offline | Close the browser panel | "Settings" | 3 s |
| 99 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 100 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 101 | Refresh | Type `voice` | Rows "Voice" and "Voice language", each with "Settings" under it | 3 s |
| 102 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 30 s |
| 103 | Refresh | Set up PHONE-SETTINGS | The search field is empty and "Cloud" is still marked | 10 s |

### Pass

Every row opened its own page and came back, the search found pages by their words and said when it found none, the help menu opened each of its lines, and nothing was sent from the phone.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Leave the mode on "Cloud" and close Settings.

## Flow MOBILE-SETLOOK-02: Change the appearance and the accent colour

Covers: `mobile:/settings/general`, `mobile:/settings/appearance`, `mobile:/settings/accent-color`, `panel:mobile/general-index`, `panel:mobile/appearance-index`, `panel:mobile/accent-color-index`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "General", signed in as `lane-mobile` in Cloud mode. The phone's own appearance is Light.
- State: "Appearance" reads "System" and "Accent color" reads "Neutral" in both Cloud and Local. If not, set them back first.
- Anchors: the title "General"; a row "Appearance" with a sun and moon; a row "Accent color" with a palette; a back arrow at the top left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SETTINGS | "Settings" with "Cloud" marked | 5 s |
| 2 | Tap "General" | Rows "Appearance", "Accent color", "Quick Access", "Time and focus", "Permissions", then a note "Local defaults" with "These apply to this device only, not AGI Cloud." | 3 s |
| 3 | Tap "Appearance" | "Theme", "AGI follows your system appearance by default.", and three rows "System" ("Match this device."), "Light" ("Bright neutral interface."), "Dark" ("Dark neutral interface."); a tick on "System" | 3 s |
| 4 | Tap "Dark" (read aloud "Set appearance to Dark") | The page turns dark at once and the tick is on "Dark" | 2 s |
| 5 | Tap "Light" (read aloud "Set appearance to Light") | The page turns light and the tick is on "Light" | 2 s |
| 6 | Tap "System" (read aloud "Set appearance to System") | The page follows the phone, so light, with the tick on "System" | 2 s |
| 7 | Tap "Dark" | The page is dark | 2 s |
| 8 | Tap the back arrow ("Go back") | "General" is dark and "Appearance" reads "Dark" | 3 s |
| 9 | Tap "Accent color" | "Accent", "Colors selected controls and highlights. Neutral is the default.", and ten rows with a dot each: "Neutral", "Blue", "Cyan", "Green", "Lime", "Yellow", "Orange", "Rose", "Magenta", "Violet"; a tick on "Neutral" | 3 s |
| 10 | Tap "Blue" (read aloud "Set accent color to Blue") | The tick moves to "Blue" and is drawn in blue | 2 s |
| 11 | Tap "Cyan" | The tick is on "Cyan" only, drawn in cyan | 2 s |
| 12 | Tap "Green" | The tick is on "Green" only, drawn in green | 2 s |
| 13 | Tap "Lime" | The tick is on "Lime" only, drawn in lime | 2 s |
| 14 | Tap "Yellow" | The tick is on "Yellow" only, drawn in yellow | 2 s |
| 15 | Tap "Orange" | The tick is on "Orange" only, drawn in orange | 2 s |
| 16 | Tap "Rose" | The tick is on "Rose" only, drawn in pink | 2 s |
| 17 | Tap "Magenta" | The tick is on "Magenta" only, drawn in magenta | 2 s |
| 18 | Tap "Neutral" | The tick is on "Neutral" only, drawn in white on the dark page | 2 s |
| 19 | Tap "Violet" | The tick is on "Violet" only, drawn in violet | 2 s |
| 20 | Tap the back arrow ("Go back") | "Accent color" reads "Violet" | 3 s |
| 21 | Tap the back arrow ("Go back") | "Settings", still dark | 3 s |
| 22 | Tap "Local" | The app turns light: Local keeps its own appearance | 3 s |
| 23 | Tap "General" | "Appearance" reads "System" and "Accent color" reads "Neutral" | 3 s |
| 24 | Tap the back arrow ("Go back") | "Settings", light, with "Local" marked | 3 s |
| 25 | Tap "Cloud" | "Settings" is dark again | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Tap "General" | The page is there at once with its values, no ring and no empty values | 2 s |
| 27 | Repeated press | Tap "Accent color" | The ten rows with the tick on "Violet" | 3 s |
| 28 | Repeated press | Rapid-tap "Blue" | One tick, on "Blue", and no flicker back to "Violet" | 2 s |
| 29 | Repeated press | Rapid-tap "Violet" | One tick, on "Violet" | 2 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 31 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | A chat; the app turns dark once the account's settings have arrived, because the choice is kept with the account | 90 s |
| 32 | Session ends mid-action | Not applicable: every choice here is saved the moment you tap it, so there is never unsaved work for an ended session to lose. | - | - |
| 33 | Input limits | Not applicable: these pages have no field to type in; they offer only the fixed rows seen above. | - | - |
| 34 | Empty | Not applicable: the three themes and ten colours are built into the app, so these lists can never be empty. | - | - |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 36 | Error | Set up PHONE-SETTINGS | "Settings" | 10 s |
| 37 | Error | Tap "General" | The page opens with its values | 3 s |
| 38 | Error | Tap "Appearance" | "System", "Light" and "Dark" with the tick on "Dark" | 3 s |
| 39 | Error | Tap "Light" | The page turns light and no error message shows | 3 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 41 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 42 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 43 | Offline | Tap "Dark" | The page turns dark without a connection | 2 s |
| 44 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 45 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 46 | Refresh | Set up PHONE-RESTART | AGI Mobile opens on a dark chat page | 30 s |
| 47 | Refresh | Set up PHONE-SETTINGS | "Settings", dark | 10 s |
| 48 | Refresh | Tap "General" | "Appearance" reads "Dark" and "Accent color" reads "Violet" | 3 s |

### Pass

Each tap changed the look at once, the two rows on General showed the choice, Local and Cloud kept their own values, and the choice was still there after the app was closed.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Add whether the mode switch showed "Local" or "Cloud".

### Reset

1. Set up GATE-NORMAL. In "Appearance" tap "System"; in "Accent color" tap "Neutral". Do the same in Local mode if you changed it there, then return to "Cloud".

## Flow MOBILE-SETLOOK-03: Change the General switches, default effort and open its links

Covers: `mobile:/settings/general`, `mobile:/settings/app-language`, `mobile:/settings/map-provider`, `panel:mobile/general-index`, `panel:mobile/app-language-screen`, `panel:mobile/map-provider-screen`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "General", signed in as `lane-mobile` in Cloud mode.
- State: "Auto-correct spelling" and "Haptic Feedback" on, "Temporary Chat" off, "Map provider" on "Apple Maps" (iPhone). Write the value of "Models" before you start.
- Anchors: the title "General"; the note "Local defaults"; three switches; a row "Models" with a box icon; a row "Performance" with a bar chart.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SETTINGS | "Settings" with "Cloud" marked | 5 s |
| 2 | Tap "General" | The page "General" with "Appearance" as its first row | 3 s |
| 3 | Tap "Time and focus" | The page "Time and focus" | 5 s |
| 4 | Tap the back arrow ("Go back") | "General" | 3 s |
| 5 | Tap "Permissions" | The page "Permissions" | 5 s |
| 6 | Tap the back arrow ("Go back") | "General" | 3 s |
| 7 | Scroll down | On iPhone a row "Map provider" with "Apple Maps"; on Android no such row. Then "Auto-correct spelling", "Haptic Feedback" (not on an iPad), "Temporary Chat", then "Models" and "Performance" | 3 s |
| 8 | Look | No row "App language" and no row "Browser": both are switched off in this release | 3 s |
| 9 | Tap "Map provider" (iPhone only; BLOCKED on Android) | The page "Map provider" with "Apple Maps" ticked, "Google Maps" and the line "Controls which map app opens places from AGI." | 3 s |
| 10 | Tap "Google Maps" (BLOCKED on Android) | The tick moves to "Google Maps" | 2 s |
| 11 | Tap "Apple Maps" (BLOCKED on Android) | The tick moves to "Apple Maps" | 2 s |
| 12 | Tap "Google Maps" (BLOCKED on Android) | The tick moves to "Google Maps" | 2 s |
| 13 | Tap the back arrow ("Go back") (BLOCKED on Android) | "Map provider" reads "Google Maps" | 3 s |
| 14 | Set up PHONE-LINK settings/app-language | No language page: "General" shows instead. The words "Match device" are reachable only when the row "App language" is switched on | 5 s |
| 15 | Tap the switch "Auto-correct spelling" | The switch is off | 2 s |
| 16 | Tap the switch "Haptic Feedback" | The switch is off | 2 s |
| 17 | Tap the switch "Temporary Chat" | The switch is on | 2 s |
| 18 | Look | Under the switches, a card "Default effort" with a slider when the chosen model has effort levels, otherwise no card. Write which | 3 s |
| 19 | Tap another dot on the slider (read aloud "Reasoning effort" and the level) | The level's name above the slider changes, and the line under it describes it, for example "Some reasoning; quick replies." (BLOCKED when there is no card) | 2 s |
| 20 | Tap "Models" | The page "Models" | 5 s |
| 21 | Tap the back arrow ("Go back") | "General" | 3 s |
| 22 | Tap "Quick Access" | The page "Quick Access" with "Reach AGI Mobile from anywhere" | 5 s |
| 23 | Tap the back arrow ("Go back") | "General" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 30 s |
| 25 | Loading | Set up PHONE-SETTINGS | "Settings" | 10 s |
| 26 | Loading | Tap "General" | "Auto-correct spelling" and "Haptic Feedback" are off, as you left them, from the first moment; "Temporary Chat" is off, because it lasts only until the app is closed | 3 s |
| 27 | Repeated press | Triple-tap the switch "Haptic Feedback" | It was off and ends on: three presses are three changes | 3 s |
| 28 | Repeated press | Rapid-tap the switch "Temporary Chat" | It was off and ends on after five changes, and does not move by itself afterwards | 3 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 30 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 31 | Session ends mid-action | Not applicable: each switch and the slider save as you touch them, so an ended session finds no unsaved work on this page. | - | - |
| 32 | Input limits | Set up PHONE-LINK settings/general | "General" | 5 s |
| 33 | Input limits | Drag the knob of the effort slider past its right end (BLOCKED when there is no card) | The knob stops on the last level | 3 s |
| 34 | Empty | Not applicable: this page always lists its own rows and switches, so there is no state without content. | - | - |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 36 | Error | Tap the switch "Auto-correct spelling" | The switch changes and no error shows | 3 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 38 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 39 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 40 | Offline | Tap the switch "Auto-correct spelling" | The switch changes at once | 3 s |
| 41 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 42 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 43 | Refresh | Look | The places of "Auto-correct spelling" and "Haptic Feedback", written down | 3 s |
| 44 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 30 s |
| 45 | Refresh | Set up PHONE-SETTINGS | "Settings" | 10 s |
| 46 | Refresh | Tap "General" | "Auto-correct spelling" and "Haptic Feedback" are where you wrote them, "Temporary Chat" is off, and on iPhone "Map provider" reads "Google Maps" | 3 s |

### Pass

Each switch and choice changed at once and stayed after a restart, except "Temporary Chat", which a restart turns off, the two rows that are switched off did not show, and every link opened a page.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the value of "Models".

### Reset

1. Set up GATE-NORMAL. Turn "Auto-correct spelling" and "Haptic Feedback" on and "Temporary Chat" off. Tap "Map provider" and choose "Apple Maps". Put the effort slider back to where it was.
