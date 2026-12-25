# Phone: event triggers of a schedule

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What starts a schedule besides its timer: GitHub, Slack and signed webhooks, their conditions and their secret. Making the schedule itself is in `schedules-and-reminders.md`.

## Covers

- `mobile:/schedules/triggers/[id]`
- `panel:mobile/schedule-triggers-screen`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND, PHONE-OFFLINE and PHONE-FILES. Every flow starts with the app already on the simulator or emulator.

- **PHONE-LINK path.** Opens one screen of the app. iPhone: Run `xcrun simctl openurl booted "agiworkforce:///path"`. Android: Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce:///path"`. Put the path named in the step.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-SCHEDULES.** Tap the menu button at the top left, tap "More", tap "Schedules".
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.

## Flow MOBILE-SCHED-03: Add an event trigger to a schedule

Covers: `mobile:/schedules/triggers/[id]`, `panel:mobile/schedule-triggers-screen`

First run: to confirm

### Preconditions and visual anchors

- Start: the "Edit Schedule" form of a schedule "QA daily", signed in as `lane-mobile`.
- State: Gate on Normal. The schedule has no trigger.
- Anchors: "Triggers" at the top right (read "Event triggers for this schedule").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "Triggers" | "Triggers for QA daily" with "Add" at the right, "An event from these sources starts this task and is attached to the run." and "No triggers yet. This schedule runs only on its timer." | 10 s |
| 2 | Tap "Add" (read as "Add trigger") | A card "New trigger" with "GitHub", "Slack", "Anything else (signed webhook)", and the button now says "Cancel" ("Cancel adding a trigger") | 5 s |
| 3 | Look | "GitHub" is chosen: "Fires for repositories your GitHub App installation covers.", "Name" ("GitHub trigger"), "Repository" ("owner/name"), "Event types" ("Every event") with "Comma separated:" and examples, "Wait before running (seconds)" with 0 and "Events that arrive inside this window start one run, not several.", "Run only when every condition matches. Leave empty to run on every event." | 5 s |
| 4 | Tap "Slack" | "Workspace (team) id" with "T0123ABCD" and "Post the verification code shown after saving in that workspace to prove it is yours." | 3 s |
| 5 | Tap "Anything else (signed webhook)" | "You get a URL and a signing secret to post events to." and no account field | 3 s |
| 6 | Tap "Add condition" | "Condition 1" with an x ("Remove condition 1"), a choice of fields with "Other field", comparisons "is", "is not", "contains", "does not contain", "starts with", "is one of", "is present", and "Value" ("Value to compare") | 5 s |
| 7 | Tap "Other field" | A field "Field path" with "data.field" | 3 s |
| 8 | Type `data.kind` in "Field path" | The words are in the field | 3 s |
| 9 | Tap "is one of" | "Value" now shows "one, two, three" | 3 s |
| 10 | Type `a, b` in "Value" | The words are in the field | 3 s |
| 11 | Type `QA hook` in "Name" | The words are in the field | 3 s |
| 12 | Tap "Save trigger" | The button says "Loading...", then a card "Trigger added" with "Copy these now. The signing secret is shown only once." and "Webhook URL:" with a `localhost` address, and a card "QA hook" with "Webhook", "not fired yet", "Only when", "Turned on", "Edit conditions" and "Delete trigger" | 20 s |
| 13 | Tap "Copy webhook URL" | The button says "Copied" for two seconds | 3 s |
| 14 | Tap "Share" beside it (read as "Share webhook URL") | The phone's share sheet | 8 s |
| 15 | Swipe the share sheet down to close it | The screen as before | 5 s |
| 16 | Tap "Copy signing secret" | The button says "Copied" for two seconds | 3 s |
| 17 | Tap "Share" beside it (read as "Share signing secret") | The share sheet | 8 s |
| 18 | Swipe the share sheet down to close it | The screen as before | 5 s |
| 19 | Tap the switch "Turned on" | It turns off and stays off | 15 s |
| 20 | Tap "Edit conditions" | The condition can be changed, with "Save conditions" | 5 s |
| 21 | Tap the x ("Remove condition 1") | The condition is gone | 3 s |
| 22 | Tap "Save conditions" | The card no longer has "Only when" | 15 s |
| 23 | Tap "Delete trigger" | "Delete the Webhook trigger “QA hook”?" with "QA daily stops running on these events, and the trigger’s URL, secret and history are deleted for good.", "Cancel" and "Delete trigger" | 5 s |
| 24 | Tap "Cancel" | The card stays | 3 s |
| 25 | Tap "Delete trigger" | The same question | 3 s |
| 26 | Tap "Delete trigger" in the question | "No triggers yet. This schedule runs only on its timer." | 15 s |
| 27 | Tap "Go back" | The form | 5 s |
| 28 | Look for "Gmail" and "Google Calendar" in "New trigger"; BLOCKED until connectors are released | Neither is offered. With connectors Gmail shows "Mailbox address" and later "Register mailbox watch" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 30 | Loading | Tap "Triggers" | Two grey rows, never "No triggers yet" before the answer; then "No triggers yet. This schedule runs only on its timer." | 40 s |
| 31 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 32 | Repeated press | Tap "Add" | "New trigger" | 5 s |
| 33 | Repeated press | Tap "Anything else (signed webhook)" | Its note shows | 3 s |
| 34 | Repeated press | Rapid-tap "Save trigger" | The button says "Loading..." after the first press; one card "Webhook trigger" is added, not two | 20 s |
| 35 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 36 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 37 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 38 | Session ends mid-action | Set up PHONE-SCHEDULES | The list | 15 s |
| 39 | Session ends mid-action | Tap the card "QA daily" | "Edit Schedule" | 10 s |
| 40 | Session ends mid-action | Tap "Triggers" | The card made above; no card "Trigger added": the signing secret is not shown again | 10 s |
| 41 | Session ends mid-action | Tap "Go back" | The form | 5 s |
| 42 | Session ends mid-action | Tap "Triggers" | The same card | 10 s |
| 43 | Input limits | Tap "Add" | "New trigger" with "GitHub" chosen | 5 s |
| 44 | Input limits | Tap "Save trigger" | A red box "GitHub triggers need a repository as owner/name", and no card is added | 15 s |
| 45 | Input limits | Tap "Add condition" | "Condition 1" with "Value to compare" in "Value" | 3 s |
| 46 | Input limits | Tap "Save trigger" | A red box "Give every condition a value to compare against."; the gate counts no request | 5 s |
| 47 | Input limits | Tap "Add condition" until the button goes | "Condition 10" is the last | 30 s |
| 48 | Input limits | Tap "Cancel" (read "Cancel adding a trigger") | The card "New trigger" is gone | 3 s |
| 49 | Empty | Set up PHONE-LINK schedules/triggers/00000000-0000-4000-8000-000000000000 | "Triggers for this schedule" with "No triggers yet. This schedule runs only on its timer." | 15 s |
| 50 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 51 | Error | Tap "Go back" | The screen before | 5 s |
| 52 | Error | Set up PHONE-SCHEDULES | The cards, with a red bar "Could not load scheduled tasks. Check your connection and retry." | 15 s |
| 53 | Error | Tap the card "QA daily" | "Edit Schedule" | 10 s |
| 54 | Error | Tap "Triggers" | A red box "Could not read the triggers for this schedule." with "Retry" (read "Try again"), and no grey rows under it | 30 s |
| 55 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 56 | Error | Tap "Retry" | The card made above | 15 s |
| 57 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 58 | Offline | Tap the switch "Turned on" on a card | It moves back, with a red box "Could not change that trigger." | 30 s |
| 59 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 60 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 61 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 62 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 63 | Refresh | Set up PHONE-LINK schedules/triggers/x | "Triggers are available in AGI Cloud" with "Event triggers run in AGI Cloud; switching won’t upload your local chats." and "Switch to AGI Cloud" | 10 s |
| 64 | Refresh | Tap "Switch to AGI Cloud" | "Triggers for this schedule" with the list or its empty words | 10 s |
| 65 | Refresh | Set up PHONE-LINK settings | The settings screen; "Cloud" is marked | 10 s |

### Pass

One press saved one trigger, the secret showed once, and delete needed a second tap.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the source chosen and the words of the red box. Never copy a signing secret into the notes.

### Reset

1. Set up GATE-NORMAL. Delete the triggers and the schedule. Set the mode back to "Cloud" and run `pnpm dev:accounts reset lane-mobile`.
