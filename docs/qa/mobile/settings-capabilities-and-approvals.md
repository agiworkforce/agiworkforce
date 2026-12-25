# Phone settings: capabilities, action approvals

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The page "Capabilities", which switches what AGI can use, and the page "Action approvals", which says when AGI asks first. The cards that ask in a chat are in `chat-answers-and-cards.md`. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings/capabilities`
- `panel:mobile/capabilities-index`
- `panel:mobile/tool-access-options`
- `mobile:/settings/auto-approve`
- `panel:mobile/approval-history`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.

## Flow MOBILE-SETCAP-01: Switch what AGI can use on Capabilities

Covers: `mobile:/settings/capabilities`, `panel:mobile/capabilities-index`, `panel:mobile/tool-access-options`

First run: to confirm

### Preconditions and visual anchors

- Start: The page "Capabilities" (Set up PHONE-LINK settings/capabilities; also found by search in Settings), signed in as `lane-mobile` in Cloud mode, gate on Normal.
- State: "Web search", "Image generation", "Code execution and file creation" and "Inline visualizations" are on, "Deep research" is off. If not, set them so first.
- Anchors: the title "Capabilities"; "What AGI can use"; the headings "On this device", "Workflows" and "AGI Cloud".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/capabilities | "Capabilities" with "What AGI can use", "Cloud options also depend on your model and plan." and "Local Mode" reading "Off" with "New chats run on AGI Cloud servers." | 10 s |
| 2 | Look | Under "On this device": "Memory", "Voice", "Camera and files". Under "Workflows": switches "Artifacts" (on and faded with "Required by code execution"), "Inline visualizations", "Code execution and file creation" and "Deep research", and the rows "Your artifacts" and "Action approvals". Under "AGI Cloud": switches "Web search" and "Image generation" and the row "Cross-device continuity". No "Desktop control" | 10 s |
| 3 | Tap "Memory" | The page "Cloud Memory" | 5 s |
| 4 | Tap the back arrow ("Go back") | "Capabilities" | 3 s |
| 5 | Tap "Voice" | The page "Voice" with "Voice on this device" | 5 s |
| 6 | Tap the back arrow ("Go back") | "Capabilities" | 3 s |
| 7 | Tap "Camera and files" | The page "Permissions" | 5 s |
| 8 | Tap the back arrow ("Go back") | "Capabilities" | 3 s |
| 9 | Tap "Your artifacts" | The page "Artifacts" | 5 s |
| 10 | Tap the back arrow ("Go back") | "Capabilities" | 3 s |
| 11 | Tap "Action approvals" | The page "Action approvals" with "Review before AGI acts" | 5 s |
| 12 | Tap the back arrow ("Go back") | "Capabilities" | 3 s |
| 13 | Tap "Cross-device continuity" | A page "Tasks" with "Keep Cloud work going when you're on the go", "Start a chat" and "Not now" | 5 s |
| 14 | Tap "Not now" | "Capabilities" | 3 s |
| 15 | Tap the switch "Web search" | It was on and is off | 5 s |
| 16 | Tap the switch "Deep research" | It was off and is on | 5 s |
| 17 | Tap the switch "Image generation" | It was on and is off | 5 s |
| 18 | Tap the switch "Code execution and file creation" | It was on and is off; "Artifacts" is no longer faded and "Required by code execution" is gone | 10 s |
| 19 | Tap the switch "Artifacts" | It is off | 10 s |
| 20 | Tap the switch "Artifacts" | It is on | 10 s |
| 21 | Tap the switch "Inline visualizations" | It was on and is off | 10 s |
| 22 | Scroll to "Tool access" | "Applies when you connect apps.", because this account has no connected app. With one: "Auto" ("AGI chooses for you"), "On demand" and "Always available", "Auto" ticked | 5 s |
| 23 | Tap "On demand" (BLOCKED without a connected app) | The tick is on "On demand" only | 10 s |
| 24 | Tap "Always available" (BLOCKED without a connected app) | The tick is on "Always available" only | 10 s |
| 25 | Tap "Auto" (BLOCKED without a connected app) | The tick is on "Auto" only | 10 s |
| 26 | Set up PHONE-LINK settings | "Settings" | 5 s |
| 27 | Tap "Local" | "Profile" is the first row | 3 s |
| 28 | Set up PHONE-LINK settings/capabilities | "Local Mode" reads "Active" with "Private chat runs on this device."; "Artifacts" and "Inline visualizations" are faded with "Cloud only"; no "Tool access" | 10 s |
| 29 | Set up PHONE-LINK settings | "Settings" | 5 s |
| 30 | Tap "Cloud" | "Account" is the first row | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 32 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 33 | Loading | Set up PHONE-LINK settings/capabilities | "Code execution and file creation", "Artifacts" and "Inline visualizations" are faded and "Action approvals" reads "Loading…" for about 5 seconds; "Web search" and "Image generation" are off from the start, as you left them | 40 s |
| 34 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 35 | Repeated press | Triple-tap the switch "Web search" | It was off and ends on: three presses are three changes | 5 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 37 | Session ends mid-action | Not applicable: each switch saves as it is tapped and nothing is typed, so an ended session finds nothing half done. | - | - |
| 38 | Input limits | Not applicable: the page has switches, rows and choices only. | - | - |
| 39 | Empty | Not applicable: the list comes with the app and always has its rows. | - | - |
| 40 | Error | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 41 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 42 | Error | Set up PHONE-LINK settings/capabilities | "Code execution and file creation", "Artifacts" and "Inline visualizations" are faded with "Could not load this setting from your account. Check your connection and try again."; "Action approvals" reads "Unavailable" | 30 s |
| 43 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 44 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 45 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 46 | Offline | Tap the switch "Web search" | It changes at once: this choice is kept on the phone | 5 s |
| 47 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 48 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 49 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 50 | Refresh | Set up PHONE-LINK settings/capabilities | "Web search" and "Image generation" as you left them; "Deep research" is off, because it lasts only until the app is closed | 20 s |

### Pass

Each row led to its page, switches saved, locked ones said why, and Local mode showed what needs the Cloud.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the plan of the account.

### Reset

1. Set up GATE-NORMAL. Turn "Web search", "Image generation", "Code execution and file creation" and "Inline visualizations" on. Leave the mode on "Cloud".

## Flow MOBILE-SETCAP-02: Choose when AGI asks before it acts

Covers: `mobile:/settings/auto-approve`, `panel:mobile/approval-history`

First run: to confirm

### Preconditions and visual anchors

- Start: The page "Action approvals" (Set up PHONE-LINK settings/auto-approve), signed in as `lane-mobile` in Cloud mode, gate on Normal.
- State: "Ask before every action" is marked; if another one is, tap it first. No tool has been allowed or denied in a chat of this account.
- Anchors: the title "Action approvals"; "Review before AGI acts"; three choices.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/auto-approve | "Action approvals" with "Review before AGI acts", "Applies when AGI uses tools, files, services or a paired desktop." and three choices; "Ask before every action" is marked and has the tag "Recommended" | 15 s |
| 2 | Look | The others are "Run read-only actions without asking" and "Run actions without asking"; under them "Safety default" with "Ask before every action is the safest setting, and it is on.", then "Approval history" | 3 s |
| 3 | Tap "Run read-only actions without asking" | Only this one is marked, and under "Safety default" "Ask before every action is the safest setting. Your account is set to Run read-only actions without asking." | 15 s |
| 4 | Tap "Run actions without asking" | Only this one is marked. In a workspace that forbids it the choice is faded with "Your workspace does not allow skipping approvals." | 15 s |
| 5 | Tap "Ask before every action" | Only this one is marked and "it is on." is back | 15 s |
| 6 | Scroll to "Approval history" | "No tool approvals yet."; after a chat in which a tool was asked for, a line with "Allowed" or "Denied", the tool's name and the time | 10 s |
| 7 | Tap a line (BLOCKED while there is none) | The chat it came from | 10 s |
| 8 | Tap the link "How action approvals work" | Its help article of `localhost:3000` in a browser panel | 15 s |
| 9 | Close the browser panel | "Action approvals" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 11 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 12 | Loading | Set up PHONE-LINK settings/auto-approve | "Loading account approval default…" with the three choices faded and none marked, for about 5 seconds; then the mark, and "Approval history" with a ring for about 5 more | 40 s |
| 13 | Repeated press | Rapid-tap "Run read-only actions without asking" | One change: the choices are faded for about 5 seconds, then this one is marked | 30 s |
| 14 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 15 | Repeated press | Tap "Ask before every action" | Only this one is marked | 15 s |
| 16 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 17 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 18 | Session ends mid-action | Set up PHONE-LINK settings/auto-approve | "Ask before every action" is marked | 15 s |
| 19 | Session ends mid-action | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 20 | Session ends mid-action | Tap "Run actions without asking" | The choices are faded while it saves | 5 s |
| 21 | Session ends mid-action | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 22 | Session ends mid-action | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 23 | Input limits | Not applicable: there is no field to type in. | - | - |
| 24 | Empty | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 25 | Empty | Set up PHONE-LINK settings/auto-approve | "Run actions without asking" is marked: the press reached the account before the session ended. "Approval history" says "No tool approvals yet." | 15 s |
| 26 | Empty | Tap "Ask before every action" | Only this one is marked | 15 s |
| 27 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 28 | Error | Tap the back arrow ("Go back") | The page before | 3 s |
| 29 | Error | Set up PHONE-LINK settings/auto-approve | "Approval history could not load. Tap to try again."; "Approval default not in sync" with "Your approval default could not be loaded. Check your connection and retry." and "Retry" may stand above it. Write which | 30 s |
| 30 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 31 | Error | Tap "Retry", when it is there (read aloud "Retry loading approval default") | "Safety default" is back | 15 s |
| 32 | Error | Tap "Approval history could not load. Tap to try again." (read aloud "Approval history could not load. Try again") | "No tool approvals yet." | 15 s |
| 33 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 34 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 35 | Offline | Tap "Run read-only actions without asking" | "Approval default not in sync" with "Your approval default could not be saved. The server may have received the change. Retry to reload it." and "Retry" | 30 s |
| 36 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 37 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 38 | Offline | Tap "Retry" | "Ask before every action" is marked: nothing reached the account | 15 s |
| 39 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 40 | Refresh | Set up PHONE-LINK settings/auto-approve | "Ask before every action" is marked | 20 s |

### Pass

The safest choice was marked as such, each change said whether it reached the account, and the history loaded or offered a retry.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the marked choice.

### Reset

1. Set up GATE-NORMAL. Mark "Ask before every action".
