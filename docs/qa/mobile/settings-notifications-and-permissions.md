# Phone settings: notifications, focus, permissions

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Notifications pages, Time and focus, and the phone's Permissions pages and questions in AGI Mobile. Capabilities and Action approvals are in `settings-capabilities-and-approvals.md`. Pushes that really arrive need a real phone and are in the last flow. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings/notifications`
- `mobile:/settings/notifications/[category]`
- `panel:mobile/notifications-index`
- `panel:mobile/notification-category-detail-screen`
- `dialog:mobile/time-picker`
- `mobile:/settings/time-and-focus`
- `panel:mobile/time-focus-screen`
- `mobile:/settings/permissions`
- `mobile:/settings/permissions/[permission]`
- `panel:mobile/permissions-index`
- `panel:mobile/detail`
- `outside:ios/permission-questions`
- `outside:android/permission-questions`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.

## Flow MOBILE-NOTIFY-01: Choose which notifications the phone gets

Covers: `mobile:/settings/notifications`, `mobile:/settings/notifications/[category]`, `panel:mobile/notifications-index`, `panel:mobile/notification-category-detail-screen`, `dialog:mobile/time-picker`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "Notifications", signed in as `lane-mobile` in Cloud mode (Set up PHONE-STACK, PHONE-SIGN-IN lane-mobile). Gate on Normal.
- State: AGI Mobile has never asked for notifications on this phone. "Daily brief" is off.
- Anchors: the title "Notifications"; "Recent notifications"; "Device permission"; "Notification types".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/notifications | "Notifications" with "Recent notifications" (and a count such as "2 unread" when there are any), then under "Device permission" a card "Turn on notifications" with "Get alerts when an agent needs approval, finishes or fails." and a button with the same words | 10 s |
| 2 | Tap "Recent notifications" | The page "Notifications" with the list of alerts, or "No notifications yet." with "Agent alerts, approvals, and task updates will appear here." when the account has none | 10 s |
| 3 | Tap the back arrow ("Go back") | "Notifications" with "Device permission" | 3 s |
| 4 | Tap the button "Turn on notifications" | The phone's own question: iPhone "Would Like to Send You Notifications", Android "Allow" and "Don't allow" | 5 s |
| 5 | Tap the button that refuses it | "Your device is blocking notifications", "Nothing below can reach you until notifications are allowed in Settings." and "Open Settings"; every type says "Blocked" and is faded | 5 s |
| 6 | Tap "Open Settings" | The phone's own settings page for AGI | 5 s |
| 7 | Tap the switch that allows notifications there | The phone's switch is on | 5 s |
| 8 | Switch to AGI Mobile | The card "AGI Cloud alerts cannot reach this device" with "This device couldn't get a push address." and "Try again", because a simulator has no push address; on a real phone "Your device is delivering notifications" with "Choose below which ones AGI sends.". The types below read "Push" or "Off" and take taps | 15 s |
| 9 | Look | "Chat replies", "Task and approval updates", "Scheduled tasks", "AGI Code" and "Product updates", each with one line; "Research complete" and "Service status" are there only when the server offers them | 3 s |
| 10 | Tap "Chat replies" | The page "Chat replies" with "Delivery channels" and "When a reply to your message is ready.", the switch "Push notifications", "Email notifications" with "Unavailable", and "No email for this category" | 5 s |
| 11 | Tap the switch "Push notifications" | The switch is off (on, when it was off) | 3 s |
| 12 | Tap the back arrow ("Go back") | "Chat replies" reads "Off" ("Push", when you turned it on) | 3 s |
| 13 | Tap "Task and approval updates" | Its page with "Approval requests and finished or failed tasks." and the same two rows | 5 s |
| 14 | Tap the back arrow ("Go back") | "Notifications" | 3 s |
| 15 | Tap "Scheduled tasks" | Its page; "Email notifications" reads "On the web" with "Set in your account settings on the web." | 5 s |
| 16 | Tap the back arrow ("Go back") | "Notifications" | 3 s |
| 17 | Tap "AGI Code" | Its page with "When a coding session finishes or needs you." | 5 s |
| 18 | Tap the back arrow ("Go back") | "Notifications" | 3 s |
| 19 | Scroll to "Agent runs" | The switch "Agent Run Push", on, with "Approvals, questions, and finished or failed runs"; under it "Applies on every device on this account." | 5 s |
| 20 | Tap the switch "Agent Run Push" | "Saving to your account…", then off and "Applies on every device on this account." | 15 s |
| 21 | Scroll to "Reminders" | "Usage limit resets" with "When you can send messages again after reaching a limit" and a switch; under it "Daily brief" with "A short morning summary of your calendar, email and recent chats." when this account can have it | 5 s |
| 22 | Tap the switch "Usage limit resets" | It fades while it saves, then stands in the other place | 15 s |
| 23 | Tap the switch "Daily brief" (BLOCKED when the row is absent) | A dialog "Daily Brief Time" with a field that reads "08:00", the times "07:00", "08:00" (marked) and "09:00", "Set Time" and "Cancel"; the switch is still off | 5 s |
| 24 | Tap "Cancel" | The dialog closes and the switch is off | 3 s |
| 25 | Tap the switch "Daily brief" | "Daily Brief Time" again | 3 s |
| 26 | Tap "09:00" (read aloud "Set time to 09:00") | The field reads "09:00" | 3 s |
| 27 | Tap "07:00" (read aloud "Set time to 07:00") | The field reads "07:00" | 3 s |
| 28 | Tap "Set Time" | The dialog closes; the switch is on, a row "Time" reads "07:00", and below the card "Each brief counts toward your usage limits." | 20 s |
| 29 | Tap the row "Time" (read aloud "Daily brief time, 07:00") | The dialog with "07:00" in the field | 3 s |
| 30 | Tap the x ("Close time picker") | The dialog closes and "Time" reads "07:00" | 3 s |
| 31 | Scroll to "Quiet hours" | "Quiet hours" with "Off" | 3 s |
| 32 | Tap "Quiet hours" | "Time and focus" | 5 s |
| 33 | Tap the back arrow ("Go back") | "Notifications" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 35 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 36 | Loading | Set up PHONE-LINK settings/notifications | "Loading your account settings…" under "Agent runs" and under "Reminders", with both switches faded, for about 5 seconds; then their values | 40 s |
| 37 | Repeated press | Rapid-tap the switch "Agent Run Push" | One change: "Saving to your account…" for about 5 seconds with the switch faded, then the other place from before | 20 s |
| 38 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 39 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 40 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 41 | Session ends mid-action | Set up PHONE-LINK settings/notifications | "Notifications" with the switch "Daily brief" on | 15 s |
| 42 | Session ends mid-action | Tap the row "Time" (BLOCKED without the daily brief) | The dialog is open | 3 s |
| 43 | Session ends mid-action | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue."; the dialog is gone | 120 s |
| 44 | Input limits | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 45 | Input limits | Set up PHONE-LINK settings/notifications | "Time" still reads "07:00" | 15 s |
| 46 | Input limits | Tap the row "Time" (BLOCKED without the daily brief) | The dialog with "07:00" in the field | 3 s |
| 47 | Input limits | Clear the field | The grey "HH:MM" | 3 s |
| 48 | Input limits | Tap "Set Time" | In red "That is not a time. Type hours and minutes from 00:00 to 23:59."; the dialog stays | 3 s |
| 49 | Input limits | Type `25:99` | The red line is gone and the field reads "25:99" | 3 s |
| 50 | Input limits | Tap "Set Time" | The red line is back and the dialog stays | 3 s |
| 51 | Input limits | Clear the field | The grey "HH:MM" | 3 s |
| 52 | Input limits | Type `abcdefg` | The field holds "abcde": 5 characters at most | 3 s |
| 53 | Input limits | Tap "Set Time" | The red line again | 3 s |
| 54 | Input limits | Tap "Cancel" | The dialog closes and "Time" reads "07:00" | 3 s |
| 55 | Empty | Tap "Recent notifications" as an account with none (`qadata` or a new one) | "No notifications yet." with "Agent alerts, approvals, and task updates will appear here." | 10 s |
| 56 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 57 | Error | Set up PHONE-LINK settings/notifications, after PHONE-RESTART | Under "Agent runs" "Could not load agent run notifications. Check your connection and retry." with "Retry"; under "Reminders" "Could not load your reminder settings. Check your connection and retry." with "Retry"; the switches are faded | 60 s |
| 58 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 59 | Error | Tap "Retry" under "Agent runs" (read aloud "Retry agent run notifications") | "Applies on every device on this account." and the switch takes taps | 15 s |
| 60 | Error | Tap "Retry" under "Reminders" (read aloud "Retry reminders") | The reminder switches show their values and take taps | 15 s |
| 61 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 62 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 63 | Offline | Tap the switch "Agent Run Push" | "Your notification preference could not be saved. The server may have received the change. Retry to reload it." with "Retry"; the switch is back in its place and faded | 30 s |
| 64 | Offline | Tap "Product updates" | Its page with "New features and tips." | 5 s |
| 65 | Offline | Tap the switch "Push notifications" | The switch changes at once: which types this phone shows is kept on the phone | 3 s |
| 66 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 67 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 68 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 69 | Refresh | Set up PHONE-LINK settings/notifications | "Chat replies" and "Product updates" read what you left, "Time" reads "07:00" | 20 s |

### Pass

The page told the truth about the phone's permission, each switch kept its place, and account switches saved or offered "Retry".

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the phone's notification setting.

### Reset

1. Set up GATE-NORMAL. Turn "Daily brief" off and put the other switches back. Run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-NOTIFY-02: Set break reminders and quiet hours

Covers: `mobile:/settings/time-and-focus`, `panel:mobile/time-focus-screen`, `dialog:mobile/time-picker`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "General", "Time and focus", signed in as `lane-mobile` in Cloud mode, gate on Normal.
- State: Break reminders "Off" and "Enable quiet hours" off.
- Anchors: the title "Time and focus"; the headings "Break reminders" and "Quiet hours".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/time-and-focus | "Time and focus" with "Get a nudge to take a break from AGI.", a box "Off" and "Synced with web and desktop." | 15 s |
| 2 | Tap the box (read aloud "Break reminders. Off") | A sheet "Break reminders" with "Off" (ticked), "30 minutes", "1 hour", "2 hours", "4 hours" and "Cancel" | 3 s |
| 3 | Tap "30 minutes" | The box reads "After 30 min" and the line says "Saving to your account…", then "Synced with web and desktop." | 15 s |
| 4 | Tap the box | The sheet with the tick on "30 minutes" | 3 s |
| 5 | Tap "2 hours" | The box reads "After 2 hr" | 15 s |
| 6 | Tap the box | The sheet with the tick on "2 hours" | 3 s |
| 7 | Tap "4 hours" | The box reads "After 4 hr" | 15 s |
| 8 | Tap the box | The sheet with the tick on "4 hours" | 3 s |
| 9 | Tap "Off" | The box reads "Off" | 15 s |
| 10 | Tap the switch "Enable quiet hours" | It is on; below it "Days" with seven circles S M T W T F S, Monday to Friday filled, "Start time" "22:00", "End time" "08:00", and "Agent failures, emergency stops and approval requests still come through." | 15 s |
| 11 | Tap the first circle (read aloud "Sunday quiet hours") | The first S is filled | 10 s |
| 12 | Tap the second circle ("Monday quiet hours") | The M is empty | 10 s |
| 13 | Tap the third circle ("Tuesday quiet hours") | The first T is empty | 10 s |
| 14 | Tap the fourth circle ("Wednesday quiet hours") | The W is empty | 10 s |
| 15 | Tap the fifth circle ("Thursday quiet hours") | The second T is empty | 10 s |
| 16 | Tap the sixth circle ("Friday quiet hours") | The F is empty | 10 s |
| 17 | Tap the seventh circle ("Saturday quiet hours") | The last S is filled: only Sunday and Saturday are | 10 s |
| 18 | Tap "Start time" | A dialog "Quiet Hours Start" with "22:00" in the field, "21:00", "22:00" and "23:00", "Set Time" and "Cancel" | 3 s |
| 19 | Tap "23:00" (read aloud "Set time to 23:00") | The field reads "23:00" | 3 s |
| 20 | Tap "Set Time" | "Start time" reads "23:00" | 10 s |
| 21 | Tap "End time" | A dialog "Quiet Hours End" with "08:00" in the field and "06:00", "07:00", "08:00", "09:00" | 3 s |
| 22 | Tap "06:00" | The field reads "06:00" | 3 s |
| 23 | Tap "Set Time" | "End time" reads "06:00" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 25 | Loading | Set up PHONE-LINK settings/time-and-focus | "23:00" and "06:00" at once, with "Loading your account settings…" under the box for about 5 seconds, then "Synced with web and desktop." | 20 s |
| 26 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 27 | Repeated press | Rapid-tap the box | One sheet "Break reminders" | 3 s |
| 28 | Repeated press | Tap "Cancel" | No second sheet is behind it and the box reads "Off" | 3 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 30 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 31 | Session ends mid-action | Set up PHONE-LINK settings/time-and-focus | "Start time" "23:00" | 20 s |
| 32 | Session ends mid-action | Tap "Start time" | The dialog "Quiet Hours Start" | 3 s |
| 33 | Session ends mid-action | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue."; the dialog is gone and the time unchanged | 120 s |
| 34 | Input limits | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 35 | Input limits | Set up PHONE-LINK settings/time-and-focus | "Start time" still "23:00" | 20 s |
| 36 | Input limits | Tap "Start time" | The dialog with "23:00" in the field | 3 s |
| 37 | Input limits | Clear the field | The grey "HH:MM" | 3 s |
| 38 | Input limits | Type `7:5` | The field reads "7:5" | 3 s |
| 39 | Input limits | Tap "Set Time" | The dialog closes and "Start time" reads "07:05" | 10 s |
| 40 | Input limits | Tap "Start time" | The dialog with "07:05" in the field | 3 s |
| 41 | Input limits | Clear the field | The grey "HH:MM" | 3 s |
| 42 | Input limits | Type `24:00` | The field reads "24:00" | 3 s |
| 43 | Input limits | Tap "Set Time" | In red "That is not a time. Type hours and minutes from 00:00 to 23:59."; the dialog stays | 3 s |
| 44 | Input limits | Tap the dimmed area beside the dialog | The dialog closes and "Start time" reads "07:05" | 3 s |
| 45 | Empty | Tap the first circle ("Sunday quiet hours") | The first S is empty and only Saturday is filled | 10 s |
| 46 | Empty | Tap the seventh circle ("Saturday quiet hours") | No circle is filled, and "Pick at least one day, or quiet hours stay off." shows under them | 10 s |
| 47 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 48 | Error | Tap the first circle | It is filled at once; under the box, in red, "Could not save time and focus settings. Check your connection and try again." | 30 s |
| 49 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 50 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 51 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 52 | Offline | Tap the box | The sheet "Break reminders" | 3 s |
| 53 | Offline | Tap "1 hour" | The box reads "After 1 hr"; the red line about saving stands under it | 30 s |
| 54 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 55 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 56 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 57 | Refresh | Set up PHONE-LINK settings/time-and-focus | "Synced with web and desktop.". Write the box, the days and the two times: a change that could not be saved may give way to the account's value | 20 s |

### Pass

Times were saved as two-digit hours and minutes, wrong times were refused with a sentence, and the choices survived a restart.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the values on the page.

### Reset

1. Set up GATE-NORMAL. Set the break box to "Off", turn "Enable quiet hours" off.

## Flow MOBILE-NOTIFY-03: See and change what the phone lets AGI use

Covers: `mobile:/settings/permissions`, `mobile:/settings/permissions/[permission]`, `panel:mobile/permissions-index`, `panel:mobile/detail`, `outside:ios/permission-questions`, `outside:android/permission-questions`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "General", "Permissions", in Local mode. No sign-in is needed.
- State: AGI Mobile freshly installed, so nothing has been asked yet.
- Anchors: the title "Permissions"; "App Permissions"; rows with a word at the right such as "Ask".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/permissions | "Permissions" with "App Permissions": "Microphone", "Camera", "Notifications" and "Calendar", and on iPhone "Speech Recognition", "Reminders" and "Face ID" | 10 s |
| 2 | Look | Each row has a line about its use and the word "Ask" at the right; below, "AGI asks only when a feature you started needs access." and "Get help with permissions" | 3 s |
| 3 | Tap "Camera" (read aloud "Camera permission. Access level: Ask. Tap to manage.") | The page "Camera" with "Not Requested", "Used for photo capture and document scanning.", "Nothing is accessed until you allow it." and "Allow Camera" | 5 s |
| 4 | Tap "Allow Camera" | The phone's own question about the camera, with the app's reason | 5 s |
| 5 | Tap the button that allows it | "Access Granted", "You can revoke this in Settings any time." and the button "Open Settings" | 10 s |
| 6 | Tap the back arrow ("Go back") | "Permissions"; "Camera" reads "While using" | 3 s |
| 7 | Tap "Microphone" | The page "Microphone" with "Not Requested" and "Allow Microphone" | 5 s |
| 8 | Tap "Allow Microphone" | The phone's question about the microphone | 5 s |
| 9 | Tap the button that refuses it | "Access Denied", "Only Settings can change this." and "Open Settings" | 10 s |
| 10 | Tap "Open Settings" | The phone's own settings page for AGI | 5 s |
| 11 | Switch to AGI Mobile | The page "Microphone" with "Access Denied" as before | 5 s |
| 12 | Tap the back arrow ("Go back") | "Permissions"; "Microphone" reads "Never" | 3 s |
| 13 | Tap "Calendar" | The page "Calendar" with "Not Requested" and "Allow Calendar" | 5 s |
| 14 | Tap "Allow Calendar" | The phone's calendar question | 5 s |
| 15 | Tap the button that allows it | "Access Granted" | 10 s |
| 16 | Tap the back arrow ("Go back") | "Permissions"; "Calendar" no longer reads "Ask" | 3 s |
| 17 | Tap "Notifications" | iPhone "Not Requested", Android "Not Allowed Yet", with "Allow Notifications" | 5 s |
| 18 | Tap "Allow Notifications" | The phone's question about notifications | 5 s |
| 19 | Tap the button that allows it | "Access Granted" and "Open Settings" | 10 s |
| 20 | Set up PHONE-LINK settings/permissions/speechRecognition (iPhone only) | The page "Speech Recognition" with "Allow Speech Recognition" | 5 s |
| 21 | Tap "Allow Speech Recognition" (iPhone only) | The iPhone's question about speech | 5 s |
| 22 | Tap the button that allows it (iPhone only) | "Access Granted" | 10 s |
| 23 | Set up PHONE-LINK settings/permissions/reminders (iPhone only) | The page "Reminders" with "Allow Reminders" | 5 s |
| 24 | Tap "Allow Reminders" (iPhone only) | The iPhone's question about reminders | 5 s |
| 25 | Tap the button that allows it (iPhone only) | "Access Granted" | 10 s |
| 26 | Set up PHONE-LINK settings/permissions/faceId (iPhone only) | The page "Face ID" with "Not Confirmed" and "Check Face ID" | 5 s |
| 27 | Tap "Check Face ID" (iPhone only; BLOCKED without Face ID enrolled) | The iPhone's Face ID question "Check Face ID for App Lock" | 5 s |
| 28 | Press the simulator's matching face (Features, Face ID, Matching Face) | "Access Granted" | 10 s |
| 29 | Set up PHONE-LINK settings/permissions | "Camera" "While using", "Microphone" "Never" and no "Ask" on the rows you answered | 10 s |
| 30 | Tap "Get help with permissions" (read aloud "Get help with permissions, opens the help centre") | The help page of `localhost:3000` in a browser panel | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 32 | Loading | Set up PHONE-LINK settings/permissions | The rows with the words from before, at once; "Reminders" and "Face ID" may join within a second | 10 s |
| 33 | Repeated press | Set up PHONE-LINK settings/permissions/calendar | The page "Calendar" with "Open Settings" | 5 s |
| 34 | Repeated press | Rapid-tap "Open Settings" | The phone's settings page for AGI | 5 s |
| 35 | Repeated press | Switch to AGI Mobile | The page "Calendar", with no message | 5 s |
| 36 | Session ends while idle | Not applicable: these pages show the phone's own answers and use no account. | - | - |
| 37 | Session ends mid-action | Not applicable: no account takes part in asking the phone for access. | - | - |
| 38 | Input limits | Set up PHONE-LINK settings/permissions/nearby-devices | "Permission" with "Unknown permission type." and a "Back" arrow | 5 s |
| 39 | Input limits | Tap the back arrow ("Back") | The page before this one | 3 s |
| 40 | Empty | Not applicable: the list comes with the app and always has rows. | - | - |
| 41 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 42 | Error | Set up PHONE-LINK settings/permissions | The same words as before and no message: the phone answers, not the server | 10 s |
| 43 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 44 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 45 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 46 | Offline | Tap "Camera" | The page "Camera" with "Access Granted" | 5 s |
| 47 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 48 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 49 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 50 | Refresh | Set up PHONE-LINK settings/permissions | "Camera" "While using" and "Microphone" "Never" | 10 s |

### Pass

Each row showed what the phone really allows, the app asked only after a press, and a refused access pointed to Settings.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the phone model and the words in its question.

### Reset

1. In the phone's Settings turn the AGI accesses back off, or delete AGI Mobile and install it again.

## Flow MOBILE-NOTIFY-04: Needs more than this Mac

Covers: `mobile:/settings/notifications`, `panel:mobile/notifications-index`, `outside:ios/permission-questions`, `outside:android/permission-questions`

First run: to confirm

### Preconditions and visual anchors

- Start: A real iPhone and a real Android phone signed in as `lane-mobile`, with a test server that can send pushes.
- State: Write steps BLOCKED with "no real push on this Mac".
- Anchors: "Your device is delivering notifications".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA wait` in a new chat | The words are in the box | 3 s |
| 2 | Tap the arrow ("Send message") | Your message is in the transcript | 3 s |
| 3 | Set up PHONE-BACKGROUND | A push with the title of the chat arrives when the answer is ready, about 10 seconds later | 60 s |
| 4 | Tap the push | AGI Mobile opens on that chat with the answer | 5 s |
| 5 | Look at the bottom of "Notifications" on Android | "Vibration" with "Vibrate per priority level" and the switches "Critical", "High", "Normal" and "Low" | 5 s |
| 6 | Tap the switch "Critical" (read aloud "Critical vibration") | It stands in the other place | 3 s |
| 7 | Tap the switch "High" (read aloud "High vibration") | It stands in the other place | 3 s |
| 8 | Tap the switch "Normal" (read aloud "Normal vibration") | It stands in the other place | 3 s |
| 9 | Tap the switch "Low" (read aloud "Low vibration") | It stands in the other place | 3 s |
| 10 | Look at the switches after turning a vibration off in Android's own settings for AGI | Under them "Device settings turned vibration off for a channel, overriding these switches." | 5 s |
| 11 | Tap "Try again" on a phone that could not register | The card changes to "Your device is delivering notifications" | 30 s |
| 12 | Tap the camera button of a chat for the first time after an install | The phone's question about the camera, the same as on the Permissions page | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Look at the card with the gate on Slow, after a press on "Try again" | "Try again" is faded for about 5 seconds and takes no press | 40 s |
| 14 | Repeated press | Rapid-tap "Turn on notifications" on a fresh install | One question from the phone | 10 s |
| 15 | Session ends while idle | Not applicable: ending the session is checked on the notification pages in flow 01. | - | - |
| 16 | Session ends mid-action | Set up SESSION-REVOKED just before a push is due | No push of this account arrives after the sign-in screen shows | 180 s |
| 17 | Input limits | Not applicable: these steps tap switches and buttons only. | - | - |
| 18 | Empty | Look at "Recent notifications" with no unread ones | The row has no number | 5 s |
| 19 | Error | Tap "Try again" with the gate on Server errors | "AGI Cloud alerts cannot reach this device" with "AGI Cloud couldn't register this device yet." stays | 30 s |
| 20 | Offline | Tap "Try again" with the gate on No connection | "AGI Cloud alerts cannot reach this device" stays | 40 s |
| 21 | Refresh | Set up PHONE-RESTART | Pushes still arrive with the app closed | 60 s |

### Pass

Real pushes arrived only for the types switched on, and Android vibration followed the switches or said why not.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the phone and the time the push came.

### Reset

1. Set up GATE-NORMAL and put the switches back.
