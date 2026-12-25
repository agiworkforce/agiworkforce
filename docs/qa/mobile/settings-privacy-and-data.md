# Phone settings: privacy, data controls, archived chats

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Privacy pages, Data controls and Archived Chats of AGI Mobile. Shared Links, Storage and erasing the phone are in `settings-storage-and-shared-links.md`; deleting the account is in `settings-account-and-security.md`. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings/cloud-privacy`
- `panel:mobile/cloud-privacy-index`
- `panel:mobile/privacy-cloud-controls`
- `panel:mobile/privacy-article-cards`
- `panel:mobile/cloud-provider-sharing-group`
- `dialog:mobile/named-provider-consent`
- `panel:mobile/training-preference-groups`
- `panel:mobile/us-only-routing-group`
- `panel:mobile/product-analytics-consent-group`
- `mobile:/settings/chat-privacy`
- `mobile:/settings/data-use`
- `panel:mobile/chat-privacy-screen`
- `panel:mobile/data-use-screen`
- `mobile:/settings/data-controls`
- `mobile:/settings/archived-chats`
- `panel:mobile/data-controls-index`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.
- **PHONE-QA-DATA.** Make an account for this file once with `knowledge-base/70-qa/setup/web-local-kit/make-free-user.sh agi-dev-qadata+clerk_test@example.com` and sign in as `qadata`.

## Flow MOBILE-PRIVDATA-01: Read the Privacy page and choose how your data is used

Covers: `mobile:/settings/cloud-privacy`, `panel:mobile/cloud-privacy-index`, `panel:mobile/privacy-cloud-controls`, `panel:mobile/privacy-article-cards`, `panel:mobile/cloud-provider-sharing-group`, `dialog:mobile/named-provider-consent`, `panel:mobile/training-preference-groups`, `panel:mobile/us-only-routing-group`, `panel:mobile/product-analytics-consent-group`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode (Set up PHONE-STACK, then PHONE-SIGN-IN lane-mobile), gate on Normal.
- State: Every switch under "China-headquartered providers" is off. Under "Model training", "Provider location" and "Analytics" every switch is off; if not, set them so first. One active schedule "QA pause" exists (made as in flow MOBILE-SCHED-01), so that turning sharing off has something to pause.
- Anchors: the title "Privacy" with a shield and "Clear answers about privacy, and the controls for it."; "Explore your options"; "Data privacy".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/cloud-privacy | The page "Privacy" with a shield, "Explore your options" with "Personalization", "Chat privacy" and "Data use & access" | 10 s |
| 2 | Look | "Data privacy" with "Local chats stay on this device unless you sync them." and the link "Privacy Policy"; then "Our approach to privacy" with the card "Model training" and part of the next card | 3 s |
| 3 | Tap the link "Privacy Policy" in that sentence | The privacy policy of `localhost:3000` in a browser panel | 15 s |
| 4 | Close the browser panel | "Privacy" | 3 s |
| 5 | Swipe the cards to the left | "Telemetry off by default" | 3 s |
| 6 | Swipe the cards to the left | "Data retention" with "normally deleted for good after 30 days" | 3 s |
| 7 | Tap "Personalization" | The page "Cloud Personalization" | 5 s |
| 8 | Tap the back arrow ("Go back") | "Privacy" | 3 s |
| 9 | Tap "Chat privacy" | The page "Chat privacy" | 5 s |
| 10 | Tap the back arrow ("Go back") | "Privacy" | 3 s |
| 11 | Tap "Data use & access" | The page "Data use & access" | 5 s |
| 12 | Tap the back arrow ("Go back") | "Privacy" | 3 s |
| 13 | Scroll to "AI providers" | A switch "Share with AI providers", on, with "AGI Cloud needs this. Off keeps Local Mode." | 3 s |
| 14 | Tap the switch "Share with AI providers" | A question "Stop sharing with AI providers?" that says active schedules and running tasks are paused on every device, answers in progress on this phone stop, the app goes to Local Mode, nothing is deleted, and how to bring it back; "Cancel" and "Stop sharing". On an iPhone where "Ask from Siri" is on it adds that this turns off too | 5 s |
| 15 | Tap "Cancel" | The question closes and the switch is on | 3 s |
| 16 | Tap the switch "Share with AI providers" | The question shows again | 3 s |
| 17 | Tap "Stop sharing" | The switch is off and faded for a moment; a short message "Paused 1 schedule."; below, "AGI Cloud privacy controls" with "Switch to AGI Cloud", because the app is in Local Mode now | 30 s |
| 18 | Tap the switch "Share with AI providers" | "Share with AI providers?" with "AGI Cloud sends your messages, photos, files and voice to these AI providers to answer you:" and their names, "Details", "Not now" and "Allow" | 5 s |
| 19 | Tap "Details" | The page of `localhost:3000` that lists every provider, in a browser panel | 15 s |
| 20 | Close the browser panel | The question "Share with AI providers?" is back | 5 s |
| 21 | Tap "Not now" | The question closes and the switch is off | 3 s |
| 22 | Tap the switch "Share with AI providers" | The question shows again | 5 s |
| 23 | Tap "Allow" | The switch is on; the app is still in Local Mode | 10 s |
| 24 | Tap "AGI Cloud privacy controls" | The switches "Model training", "Provider location" and "Analytics" take its place: the app is in Cloud mode | 10 s |
| 25 | Set up PHONE-LINK schedules | "QA pause" is in the list and paused: turning sharing on did not start it again | 15 s |
| 26 | Set up PHONE-LINK settings/cloud-privacy | "Privacy" | 10 s |
| 27 | Scroll to "China-headquartered providers" | "Each stays off until you turn it on." and four switches "DeepSeek (China)", "Moonshot AI / Kimi (China)", "Alibaba Qwen (China)", "Zhipu AI / GLM (China)", all off | 3 s |
| 28 | Tap the switch "DeepSeek (China)" | A dialog "Enable DeepSeek (China)?" with "is based in China, and what you send its models, including files, goes to it.", "Read Privacy Policy", "Cancel" and "Enable DeepSeek (China)" | 3 s |
| 29 | Tap "Read Privacy Policy" | The privacy policy of `localhost:3000` in a browser panel | 15 s |
| 30 | Close the browser panel | The dialog is still open | 3 s |
| 31 | Tap "Cancel" | The dialog closes and the switch is off | 3 s |
| 32 | Tap the switch "DeepSeek (China)" | The dialog is open | 3 s |
| 33 | Tap "Enable DeepSeek (China)" (read aloud "Enable DeepSeek (China) for AI inference") | The switch is on | 3 s |
| 34 | Tap the switch "DeepSeek (China)" | The switch is off at once, without a question | 3 s |
| 35 | Tap the switch "Moonshot AI / Kimi (China)" | "Enable Moonshot AI / Kimi (China)?" | 3 s |
| 36 | Tap "Cancel" | The switch is off | 3 s |
| 37 | Tap the switch "Alibaba Qwen (China)" | "Enable Alibaba Qwen (China)?" | 3 s |
| 38 | Tap "Cancel" | The switch is off | 3 s |
| 39 | Tap the switch "Zhipu AI / GLM (China)" | "Enable Zhipu AI / GLM (China)?" | 3 s |
| 40 | Tap "Cancel" | The switch is off | 3 s |
| 41 | Scroll to "Model training" | A switch "Only use models that do not train on your chats" and "Keeps your chats off models whose provider may train on them." Lower, under "Help improve" and the company name, "Use my chats" and "Use my voice", each off, with "Both are off unless you turn them on. Nothing is used for this today." | 10 s |
| 42 | Tap the switch "Only use models that do not train on your chats" | All three switches of the two parts fade while it saves; then this one is on | 10 s |
| 43 | Tap the switch "Use my chats" | The switch is on | 10 s |
| 44 | Tap the switch "Use my voice" | The switch is on | 10 s |
| 45 | Scroll to "Provider location" | "Only use AI providers based in the US" with "Only use models served by US-based providers." under it, and it takes taps | 5 s |
| 46 | Tap the switch "Only use AI providers based in the US" | It fades while it saves, then it is on | 10 s |
| 47 | Scroll to "Analytics" | "Product analytics" with "Usage events like a stopped response, never your messages or files." | 5 s |
| 48 | Tap the switch "Product analytics" | It fades while it saves, then it is on | 10 s |
| 49 | Scroll to "Learn and act" | A row of cards that begins with "How privacy controls work" ("Privacy") | 3 s |
| 50 | Tap "How privacy controls work" | Its help article of `localhost:3000` in a browser panel | 15 s |
| 51 | Close the browser panel | "Privacy" | 3 s |
| 52 | Tap "Temporary chats" | Its help article in the panel | 15 s |
| 53 | Close the browser panel | "Privacy" | 3 s |
| 54 | Swipe the cards to the left | "Export a copy of your data" and "Delete your account" | 3 s |
| 55 | Tap "Export a copy of your data" | Its help article in the panel | 15 s |
| 56 | Close the browser panel | "Privacy" | 3 s |
| 57 | Tap "Delete your account" | Its help article in the panel; nothing is deleted | 15 s |
| 58 | Close the browser panel | "Privacy" | 3 s |
| 59 | Swipe the cards to the left | "Passkeys, two-factor and active sessions" | 3 s |
| 60 | Tap "Passkeys, two-factor and active sessions" | Its help article in the panel | 15 s |
| 61 | Close the browser panel | "Privacy" | 3 s |
| 62 | Scroll to "Helpful resources" | "Privacy Policy", "Data rights requests", "Terms of Service" and "Help Center" | 3 s |
| 63 | Tap "Privacy Policy" | The privacy policy of `localhost:3000` in the panel | 15 s |
| 64 | Close the browser panel | "Privacy" | 3 s |
| 65 | Tap "Data rights requests" | The page for privacy requests of `localhost:3000` in the panel. Only look | 15 s |
| 66 | Close the browser panel | "Privacy" | 3 s |
| 67 | Tap "Terms of Service" | The terms of `localhost:3000` in the panel | 15 s |
| 68 | Close the browser panel | "Privacy" | 3 s |
| 69 | Tap "Help Center" | The help page of `localhost:3000` in the panel | 15 s |
| 70 | Close the browser panel | "Privacy" | 3 s |
| 71 | Set up PHONE-LINK settings | "Settings" | 5 s |
| 72 | Tap "Local" | "Profile" is the first row | 3 s |
| 73 | Set up PHONE-LINK settings/cloud-privacy | The cards end with "Telemetry off by default"; no training, location or analytics switch, but "AGI Cloud privacy controls" with "Switch to AGI Cloud" and "Model training, routing and analytics choices apply to AGI Cloud chats." | 10 s |
| 74 | Tap "AGI Cloud privacy controls" | The training switches show and the app is in Cloud mode | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 75 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 76 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 77 | Loading | Set up PHONE-LINK settings/cloud-privacy | All texts at once; the training, location and analytics switches are off and faded for about 5 seconds, then show their values | 40 s |
| 78 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 79 | Repeated press | Rapid-tap the switch "Share with AI providers" | One question "Stop sharing with AI providers?" | 3 s |
| 80 | Repeated press | Tap "Cancel" | No second question is behind it and the switch is on | 3 s |
| 81 | Repeated press | Rapid-tap the switch "DeepSeek (China)" | One dialog "Enable DeepSeek (China)?" | 3 s |
| 82 | Repeated press | Tap "Cancel" | No second dialog is behind it and the switch is off | 3 s |
| 83 | Session ends while idle | Set up SESSION-REVOKED (account lane-mobile) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 84 | Session ends mid-action | Not applicable: every switch here saves as it is tapped, so a session that ends can lose no typed or half saved work. | - | - |
| 85 | Input limits | Not applicable: this page has switches, cards and links only, with no field to type in. | - | - |
| 86 | Empty | Not applicable: the page is fixed text and switches, so it has no state without content. | - | - |
| 87 | Error | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 88 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 89 | Error | Set up PHONE-LINK settings/cloud-privacy | "Your model training settings could not be loaded. Retry loading them.", "Your provider location setting could not be loaded. Retry loading it." and "Your product analytics choice could not be loaded. Retry loading it.", each with its own retry button | 30 s |
| 90 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 91 | Error | Tap "Retry loading model training settings" | The training switches show their values | 15 s |
| 92 | Error | Tap "Retry loading provider location" | The location switch shows its value | 15 s |
| 93 | Error | Tap "Retry loading analytics choice" | The analytics switch shows its value | 15 s |
| 94 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 95 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 96 | Offline | Tap the switch "Use my voice" | "The save could not be confirmed. Check the latest setting before choosing again. Your model training settings could not be loaded. Retry loading them." with "Retry loading model training settings"; the switches are faded | 40 s |
| 97 | Offline | Tap the switch "Share with AI providers" | The question shows without a connection | 3 s |
| 98 | Offline | Tap "Stop sharing" | The switch is off within about 10 seconds, with a short message that some tasks could not be paused, so pause them on the web | 40 s |
| 99 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 100 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 101 | Offline | Tap the switch "Share with AI providers" | "Share with AI providers?" | 5 s |
| 102 | Offline | Tap "Allow" | The switch is on | 5 s |
| 103 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 104 | Refresh | Set up PHONE-LINK settings/cloud-privacy | "Share with AI providers" is on and the four China switches are off | 15 s |

### Pass

Each data choice asked before it widened sharing or stopped work, saved to the account or said plainly that it could not, and kept its place after a restart, and every link opened a page of the test server, never `https://agiworkforce.com`.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the place of every switch.

### Reset

1. Set up GATE-NORMAL. Turn "Share with AI providers" on and the China switches off. Tap "AGI Cloud privacy controls" when it shows and turn every other switch off. Delete the schedule "QA pause" and run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-PRIVDATA-02: Chat privacy, where data goes, and exporting local data

Covers: `mobile:/settings/chat-privacy`, `mobile:/settings/data-use`, `panel:mobile/chat-privacy-screen`, `panel:mobile/data-use-screen`

First run: to confirm

### Preconditions and visual anchors

- Start: The Privacy page (Set up PHONE-LINK settings/cloud-privacy), signed in as `qadata` in Cloud mode, gate on Normal.
- State: "Temporary Chat" is off.
- Anchors: the rows "Chat privacy" and "Data use & access" under "Explore your options".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "Chat privacy" | "Temporary Chat" with one line about it, then "Shared links", "Archived chats", "Delete all chats" with "Data controls", and "Deleted and temporary chats are normally deleted for good after 30 days. A workspace legal hold can keep them longer." | 10 s |
| 2 | Tap the switch "Temporary Chat" | The switch is on | 3 s |
| 3 | Tap the switch "Temporary Chat" | The switch is off | 3 s |
| 4 | Tap "Shared links" | The page "Shared Links" | 10 s |
| 5 | Tap the back arrow ("Go back") | "Chat privacy" | 3 s |
| 6 | Tap "Archived chats" | The page "Archived Chats" | 10 s |
| 7 | Tap the back arrow ("Go back") | "Chat privacy" | 3 s |
| 8 | Tap "Delete all chats" | The page "Data controls"; no question and nothing is deleted | 5 s |
| 9 | Set up PHONE-LINK settings/data-use | "Data use & access" with "Your data": "Export local data", "Export Cloud data", "Submit a privacy request" | 10 s |
| 10 | Tap "Export local data" | "Exporting…" (read aloud "Exporting local data"), then the phone's share sheet with one file | 30 s |
| 11 | Close the share sheet | The row reads "Export local data" again | 3 s |
| 12 | Tap "Export Cloud data" | The page "Account details" | 5 s |
| 13 | Tap the back arrow ("Go back") | "Data use & access" | 3 s |
| 14 | Tap "Submit a privacy request" | The page for privacy requests of `localhost:3000` in a browser panel. Only look | 15 s |
| 15 | Close the browser panel | "Data use & access" | 3 s |
| 16 | Scroll to "Where each feature processes your data" | From "Chat in Local Mode" to "Text scanning and translation", 12 parts on iPhone and 11 on Android ("Ask from Siri" is only on iPhone); then "AGI Cloud runs in the US; every provider is listed at agiworkforce.com/subprocessors." | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 18 | Loading | Set up PHONE-LINK settings/data-use | The whole page at once, without rings | 10 s |
| 19 | Repeated press | Rapid-tap "Export local data" | One "Exporting…" and one share sheet | 30 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED (account qadata) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 21 | Session ends while idle | Set up PHONE-LINK settings/data-use | "Export Cloud data" reads "Sign in"; "Export local data" is there as before | 10 s |
| 22 | Session ends while idle | Tap "Export Cloud data" | "Log in or sign up" | 5 s |
| 23 | Session ends mid-action | Not applicable: nothing is typed or half saved on these two pages; an export is made on the phone and does not use the session. | - | - |
| 24 | Input limits | Not applicable: there is no field to type in on either page. | - | - |
| 25 | Empty | Set up PHONE-LINK settings/data-use | The three rows, also with no chat on the phone; an export then holds only settings | 10 s |
| 26 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 27 | Error | Tap "Export local data" | The share sheet, because the data is on the phone | 30 s |
| 28 | Error | Close the share sheet | "Data use & access" | 3 s |
| 29 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 30 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 31 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 32 | Offline | Set up PHONE-LINK settings/chat-privacy | "Temporary Chat" and "Delete all chats"; the page asks no server | 10 s |
| 33 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 34 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 35 | Refresh | Tap the switch "Temporary Chat" | The switch is on | 3 s |
| 36 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 37 | Refresh | Set up PHONE-LINK settings/chat-privacy | "Temporary Chat" is off: it lasts only until the app is closed | 10 s |

### Pass

The two pages explained the choices, each row led to its page, nothing was deleted, and the export reached the share sheet without being sent.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the row you tapped.

### Reset

1. Set up GATE-NORMAL. Turn "Temporary Chat" off.

## Flow MOBILE-PRIVDATA-03: Archive, restore and delete all chats of a test account

Covers: `mobile:/settings/data-controls`, `mobile:/settings/archived-chats`, `panel:mobile/data-controls-index`

First run: to confirm

### Preconditions and visual anchors

- Start: WARNING: this flow deletes every chat of the account. Use only `qadata` (Set up PHONE-QA-DATA). Make two chats by sending `QA short` in two new chats.
- State: Read the address on "Account details" before you start. It must be the `qadata` address. Gate on Normal, Cloud mode.
- Anchors: the title "Data controls" with "Privacy", "Shared Links", "Model training", "Local data".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/data-controls | "Privacy", "Shared Links", "Model training", "Local data" with "Export Local Data", and "Chat history" with "Archived chats", "Archive all chats" and "Delete all chats" | 10 s |
| 2 | Tap "Privacy" | The page "Privacy" | 5 s |
| 3 | Tap the back arrow ("Go back") | "Data controls" | 3 s |
| 4 | Tap "Shared Links" | The page "Shared Links" | 5 s |
| 5 | Tap the back arrow ("Go back") | "Data controls" | 3 s |
| 6 | Tap "Export Local Data" (read aloud "Export local data") | "Exporting…", then the phone's share sheet with one file | 30 s |
| 7 | Close the share sheet | The row reads "Export Local Data" again | 3 s |
| 8 | Scroll to the bottom | "Sync to AGI Cloud" with "Sync Local Chats to Cloud", "AGI Cloud account" with "Export Cloud data" and "Delete account", and the link "How privacy controls work" | 3 s |
| 9 | Tap "How privacy controls work" | Its help article of `localhost:3000` in a browser panel | 15 s |
| 10 | Close the browser panel | "Data controls" | 3 s |
| 11 | Tap "Sync Local Chats to Cloud" (read aloud "Sync local chats to AGI Cloud") | "No eligible text to copy", because no local chat with an answer is on this phone | 5 s |
| 12 | Tap "OK" | The message closes and the row still reads "Sync Local Chats to Cloud" | 3 s |
| 13 | Tap "Export Cloud data" | "Account details" | 5 s |
| 14 | Tap the back arrow ("Go back") | "Data controls" | 3 s |
| 15 | Tap "Delete account" | "Account details"; no question and nothing is deleted | 5 s |
| 16 | Tap the back arrow ("Go back") | "Data controls" | 3 s |
| 17 | Tap "Archive all chats" (read aloud "Archive all cloud chats") | "Archive all chats?" with "Every AGI Cloud chat moves to Archived chats, where you can restore it.", "Cancel" and "Archive all" | 3 s |
| 18 | Tap "Cancel" | The question closes and the row reads "Archive all chats" | 3 s |
| 19 | Tap "Archive all chats" | "Archive all chats?" | 3 s |
| 20 | Tap "Archive all" | "Archive every cloud chat?" with "Cancel" and "Yes, archive all" | 3 s |
| 21 | Tap "Yes, archive all" | "Archiving…", then "Chats archived" with "2 chats moved to Archived chats." | 20 s |
| 22 | Tap "OK" | "Data controls" with "Archive all chats" again | 3 s |
| 23 | Tap "Archived chats" | "Loading your archived chats…", then two cards with "Updated" and today's date, "Restore" and "Delete"; "Delete all archived chats" under them and "Search archived chats" at the bottom | 15 s |
| 24 | Type `zzzz` in the field "Search archived chats" at the bottom | "No archived chats match this search." | 5 s |
| 25 | Tap the x ("Clear archived chat search") | Both cards are back | 5 s |
| 26 | Tap "Restore" on the first card (read aloud "Restore" and its title) | "Working…", "Loading your archived chats…", then one card | 15 s |
| 27 | Tap "Delete" on the other card (read aloud "Delete" and its title) | "Delete this chat?" with its title and "is removed from every device; restore it from Recently deleted on the web. Its share links stop working, and pages published from it are deleted for good.", "Cancel" and "Delete" | 3 s |
| 28 | Tap "Cancel" | The question closes and the card is still there | 3 s |
| 29 | Tap "Delete all archived chats" | "Delete all archived chats?" with "Every archived chat is removed from every device; restore them from Recently deleted on the web. Their share links stop working, and pages published from them are deleted for good.", "Cancel" and "Delete all" | 3 s |
| 30 | Tap "Delete all" | "Archived chats deleted" with "Deleted 1 archived chat." | 20 s |
| 31 | Tap "OK" | "No archived chats" with "Chats you archive appear here to restore any time." | 5 s |
| 32 | Tap the back arrow ("Go back") | "Data controls" | 3 s |
| 33 | Tap "Delete all chats" (read aloud "Delete all cloud chats") | "Delete all chats?" with "Deletes every AGI Cloud chat, archived ones too, on all devices; restorable on the web for 30 days.", "Cancel" and "Delete all" | 3 s |
| 34 | Tap "Delete all" | "Are you absolutely sure?" with "Your entire AGI Cloud chat history will be deleted.", "Cancel" and "Yes, delete all chats" | 3 s |
| 35 | Tap "Yes, delete all chats" | "Deleting…", then "Chats deleted" with "1 chat deleted." | 20 s |
| 36 | Tap "OK" | "Data controls" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 37 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 38 | Loading | Set up PHONE-LINK settings/archived-chats | "Loading your archived chats…" for about 5 seconds, then "No archived chats" | 40 s |
| 39 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 40 | Repeated press | Set up PHONE-LINK settings/data-controls | "Data controls" | 10 s |
| 41 | Repeated press | Rapid-tap "Delete all chats" | One question "Delete all chats?"; the row fades behind it | 3 s |
| 42 | Repeated press | Tap "Cancel" | No second question is behind it | 3 s |
| 43 | Session ends while idle | Set up SESSION-REVOKED (account qadata) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 44 | Session ends mid-action | Set up PHONE-SIGN-IN qadata | A chat in Cloud mode | 90 s |
| 45 | Session ends mid-action | Set up PHONE-LINK settings/data-controls | "Data controls" | 10 s |
| 46 | Session ends mid-action | Tap "Archive all chats" | "Archive all chats?" | 3 s |
| 47 | Session ends mid-action | Set up SESSION-REVOKED (account qadata) | "Log in or sign up" with "Your session ended. Sign in again to continue."; nothing was archived | 120 s |
| 48 | Input limits | Set up PHONE-SIGN-IN qadata | A chat in Cloud mode | 90 s |
| 49 | Input limits | Set up PHONE-LINK settings/archived-chats | "No archived chats": the question that was open archived nothing | 15 s |
| 50 | Input limits | Look | No search field at the bottom: it shows only while there are archived chats, and was typed into above | 3 s |
| 51 | Empty | Look | "No archived chats" with "Chats you archive appear here to restore any time.", and no "Delete all archived chats" | 5 s |
| 52 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 53 | Error | Set up PHONE-LINK settings/data-controls | "Data controls" | 5 s |
| 54 | Error | Tap "Archived chats" | "Could not load archived chats", under it "Could not load archived chats. Retry." and "Retry" | 30 s |
| 55 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 56 | Error | Tap "Retry" (read aloud "Retry loading archived chats") | "No archived chats" | 15 s |
| 57 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 58 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 59 | Offline | Tap the back arrow ("Go back") | "Data controls" | 3 s |
| 60 | Offline | Tap "Archive all chats" | "Archive all chats?" | 3 s |
| 61 | Offline | Tap "Archive all" | "Archive every cloud chat?" | 3 s |
| 62 | Offline | Tap "Yes, archive all" | "Archiving…", then "Archive outcome unknown" with "The change could not be confirmed. Some chats may already have changed. Check your Cloud chat history before starting another bulk action." | 40 s |
| 63 | Offline | Tap "OK" | "Data controls" | 3 s |
| 64 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 65 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 66 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 67 | Refresh | Set up PHONE-LINK settings/archived-chats | Still "No archived chats" | 15 s |

### Pass

Every bulk action asked twice, a single delete asked once, restore brought a chat back, and only the chats of `qadata` changed.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the address of the account and the numbers in the messages.

### Reset

1. Set up GATE-NORMAL. Sign out of `qadata`.
