# Phone: connectors, API keys, banks and device access

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Connectors screens of AGI Mobile and the Device Integrations screen. The local stack has no vendor sign-in, so nothing on the Mac gets connected: one flow connects a real Todoist test account, and what needs still more is in the last flow.

## Covers

- `mobile:/connectors`
- `mobile:/settings/cloud-connectors`
- `mobile:/connectors/[id]`
- `mobile:/connectors/oauth`
- `mobile:/connectors/bank-complete`
- `mobile:/settings/integrations`
- `panel:mobile/cloud-connectors-index`
- `panel:mobile/connector-detail-screen`
- `panel:mobile/connector-trust-sections`
- `panel:mobile/connector-account-summary`
- `panel:mobile/connector-call-log`
- `panel:mobile/linked-banks`
- `sheet:mobile/connector-api-key`
- `dialog:mobile/add-custom-connector`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND, PHONE-OFFLINE and PHONE-FILES. Every flow starts with the app already on the simulator or emulator.

- **PHONE-LOG-OUT.** Tap the menu button at the top left, tap "Settings", scroll to the end, tap "Log out", then "Log out" in the question.
- **PHONE-LINK path.** Opens one screen of the app. iPhone: Run `xcrun simctl openurl booted "agiworkforce:///path"`. Android: Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce:///path"`. Put the path named in the step.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **TODOIST-ACCOUNT** and **TODOIST-SIGNED-IN** are under "Set up for this file" in `plugins/connectors.md`. **The Todoist flow leaves this Mac and goes to the company Todoist.** It is for a person, or an agent a person watches, and it never runs with a private account.

## Flow MOBILE-CONN-01: Browse the connectors and read one before connecting

Covers: `mobile:/connectors`, `mobile:/settings/cloud-connectors`, `mobile:/connectors/[id]`, `panel:mobile/cloud-connectors-index`, `panel:mobile/connector-detail-screen`, `panel:mobile/connector-trust-sections`

First run: to confirm

### Preconditions and visual anchors

- Start: the Connectors screen (Set up PHONE-LINK connectors), signed in as `lane-mobile` in Cloud mode, phone upright.
- State: Gate on Normal. No connector is connected.
- Anchors: the title "Connectors" with a back arrow; "Connect your tools to AGI Cloud"; a field "Search connectors" at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK connectors | A ring, then "Connect your tools to AGI Cloud" with "Open a connector to see what it can do before you connect it." | 20 s |
| 2 | Look | A row "Action approvals" ("Choose when AGI asks before a connected tool acts."), a switch "Connector discovery" ("Suggest connectors you haven’t connected in new chats."), filter pills starting "All", "Connected", and rows of apps | 15 s |
| 3 | Look for "Add custom MCP" (read "Add custom MCP connector") and "Link a bank account" | Neither shows: connectors are not released on this build | 3 s |
| 4 | Scroll to the bottom of the list | A link "How connectors work" | 5 s |
| 5 | Tap "How connectors work" | A help page opens over the app | 15 s |
| 6 | Tap the button that closes it | The Connectors screen | 5 s |
| 7 | Tap "Action approvals" | The approvals screen | 8 s |
| 8 | Tap "Go back" | The Connectors screen | 5 s |
| 9 | Tap the switch "Connector discovery" | It flips | 3 s |
| 10 | Tap the switch "Connector discovery" | It is as before | 3 s |
| 11 | Tap "Connected" (read as "Connected connectors") | "No connectors connected yet." and no rows | 5 s |
| 12 | Tap a category pill (read as its name and "connectors") | Only that kind of app is listed | 15 s |
| 13 | Tap "All" | The full list | 10 s |
| 14 | Tap "Show more" (read as "Show more connectors"); BLOCKED when the list is shorter than one page | A ring (read "Loading connectors"), then more rows under the ones shown | 20 s |
| 15 | Tap "Search connectors" | The keyboard opens | 3 s |
| 16 | Type `notion` | Rows that have "notion" in the name, maker or text. When the directory of this stack is empty: "No connectors found" with "The directory is still being indexed. Try again shortly."; then mark the rows about Notion BLOCKED | 15 s |
| 17 | Tap the Notion row (read as its name, maker and "Not connected") | A screen "Notion" with a logo, the name, "By" its maker and a sentence about it | 20 s |
| 18 | Look | "Connect", a row "Sign-in" with "Account sign-in", "What it can do" and the card "Before you connect" with "Tools AGI does not recognise ask before they act", "A Deny is absolute" and more | 10 s |
| 19 | Tap "Documentation"; BLOCKED when this app lists none | A web page opens over the app; do not sign in | 15 s |
| 20 | Tap the button that closes it | The Notion screen | 5 s |
| 21 | Tap "Website"; BLOCKED when this app lists none | A web page opens over the app | 15 s |
| 22 | Tap the button that closes the page | The Notion screen | 5 s |
| 23 | Look for "Support" and "Privacy policy" | Each shows only when the app lists one | 3 s |
| 24 | Tap "Connect" (read as "Connect Notion") | "Connecting…", then a box "Could not connect Notion" with a reason: no Notion test app is set up on this stack. If a sign-in page opens instead, close it and write that | 30 s |
| 25 | Tap "Go back" | The Connectors screen with no connected row | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 27 | Loading | Set up PHONE-LINK connectors | A ring, never "No connectors found" before the answer | 40 s |
| 28 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 29 | Repeated press | Rapid-tap a row | One detail screen; one "Go back" returns to the list | 10 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 31 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 32 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 33 | Session ends mid-action | Set up PHONE-LINK connectors | The list | 20 s |
| 34 | Session ends mid-action | Type `half` in "Search connectors" | The words are in the field | 3 s |
| 35 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 36 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 37 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 38 | Input limits | Set up PHONE-LINK connectors | An empty search field | 20 s |
| 39 | Input limits | Type three spaces in "Search connectors" | The same rows as before | 5 s |
| 40 | Input limits | Type `😀<b>` after the spaces | "No connectors found"; the characters stand as text in the field | 10 s |
| 41 | Input limits | Paste 1000 characters | The field holds them; "No connectors found" | 10 s |
| 42 | Input limits | Clear the field | The list returns | 10 s |
| 43 | Empty | Tap "Connected" | "No connectors connected yet." | 5 s |
| 44 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 45 | Empty | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 46 | Empty | Set up PHONE-LINK connectors | The same screen and rows as for the paid account: Free may open connectors too | 20 s |
| 47 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 48 | Empty | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 49 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 50 | Error | Set up PHONE-RESTART | The app opens | 15 s |
| 51 | Error | Set up PHONE-LINK connectors | A red box "Could not load connectors. Retry." with "Retry" (read "Retry loading connectors"), which says "Retrying…" while it works; "No connectors found" is not claimed. Under the pills a second box can read "Could not load the connector directory. Retry." (read "Retry loading the connector directory") | 30 s |
| 52 | Error | Set up PHONE-LINK connectors/notion | "Could not load connector" with "Could not load this connector. Retry." and "Try again" (read "Retry loading connector") | 30 s |
| 53 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 54 | Error | Tap "Try again" | The Notion screen | 15 s |
| 55 | Error | Set up PHONE-LINK connectors/nothing-here | "Connector not found" with "This connection may have been removed on another device. Return to Connectors to refresh the directory." | 15 s |
| 56 | Error | Set up PHONE-LINK connectors/%20 | "This connector link is invalid." | 15 s |
| 57 | Offline | Set up PHONE-LINK connectors | The list | 20 s |
| 58 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 59 | Offline | Tap a row | "Loading connector…", then "Could not load connector" with "Try again" | 30 s |
| 60 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 61 | Offline | Tap "Try again" | The detail screen | 15 s |
| 62 | Offline | Set up PHONE-OFFLINE | The phone shows that it has no network; BLOCKED for an agent on the iPhone simulator | 20 s |
| 63 | Offline | Set up PHONE-LINK connectors | The rows read before stay; BLOCKED where the row above is | 15 s |
| 64 | Offline | Set up PHONE-ONLINE | The network is back | 20 s |
| 65 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 66 | Refresh | Set up PHONE-LINK settings/cloud-connectors | The same Connectors screen; the filter is "All" and the search is empty | 20 s |
| 67 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 68 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 69 | Refresh | Set up PHONE-LINK connectors | "Connect your tools to AGI Cloud" and a box "Switch to AGI Cloud to connect your apps and choose what they may do." with "Switch to AGI Cloud"; no pills and no apps | 10 s |
| 70 | Refresh | Tap "Switch to AGI Cloud" | The pills and the rows | 15 s |

### Pass

The list, filters, search and one app's page showed what connecting would mean, and nothing got connected.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the app's name and the words of any red box.

### Reset

1. Set up GATE-NORMAL and set the mode to "Cloud".

## Flow MOBILE-CONN-02: Device access, and the screens a sign-in returns to

Covers: `mobile:/settings/integrations`, `mobile:/connectors/oauth`, `mobile:/connectors/bank-complete`

First run: to confirm

### Preconditions and visual anchors

- Start: Device Integrations (Set up PHONE-LINK settings/integrations), signed in as `lane-mobile`.
- State: Calendar access was never asked (iPhone: `xcrun simctl privacy booted reset calendar com.agiworkforce.app` run before).
- Anchors: the title "Device Integrations" with a back arrow; a "Calendar" card with a switch.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/integrations | "Device features AGI can use, shared only when you start a chat.", "Calendar" with "Not asked", a switch that is off, "Lets AGI suggest times around your upcoming events." and "Open Device Settings"; "Checking permissions..." can stand there first | 15 s |
| 2 | Tap the switch beside "Calendar" | The phone asks for Calendar access | 8 s |
| 3 | Tap the button that allows access | The card says "Granted" and the switch is on | 8 s |
| 4 | Tap the switch | "Revoke Calendar Access" with "To revoke calendar access, go to your device Settings and disable calendar permissions for this app." and "Open Settings" | 5 s |
| 5 | Tap "Cancel" | The card is unchanged | 5 s |
| 6 | Tap "Open Device Settings" (read "Open device settings") | The phone's settings for AGI. iPhone opens the app's page; Android the app info page | 8 s |
| 7 | Switch to AGI Mobile | Device Integrations again | 5 s |
| 8 | Set up PHONE-LINK connectors/bank-complete | The Connectors screen | 10 s |
| 9 | Set up PHONE-LINK connectors/oauth | A ring with "Cancel", then a box "Could not finish connecting" with "The authorization did not finish. Nothing was connected. Try again in a moment." | 20 s |
| 10 | Tap "OK" in the box | The Connectors screen | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up PHONE-LINK settings/integrations | "Checking permissions..." or the card at once, never "Granted" or "Denied" that then changes | 10 s |
| 12 | Repeated press | Rapid-tap "Open Device Settings" | The settings open once | 8 s |
| 13 | Session ends while idle | Switch to AGI Mobile | Device Integrations | 5 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 15 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 16 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 17 | Session ends mid-action | Set up PHONE-LINK connectors/oauth | The ring with "Cancel"; the box can come first | 10 s |
| 18 | Session ends mid-action | Tap "Cancel", or "OK" when the box came first | The Connectors screen | 8 s |
| 19 | Input limits | Look at Device Integrations for a field | There is none: a switch and a button | 5 s |
| 20 | Empty | Set up PHONE-LINK settings/integrations on a phone where access was never asked | "Not asked" | 10 s |
| 21 | Error | Set up PHONE-LINK settings/integrations after access was refused | "Denied"; a tap on the switch gives "Calendar Access Denied" with "Calendar access was previously denied. Please enable it in your device Settings." and "Open Settings" | 15 s |
| 22 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 23 | Offline | Set up PHONE-LINK settings/integrations | The card works: it needs no server | 10 s |
| 24 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 25 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 26 | Refresh | Set up PHONE-LINK settings/integrations | The calendar state matches the phone's setting | 10 s |

### Pass

Calendar access changed only through the phone's own question or settings, and a sign-in return with nothing in it connected nothing.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the word on the Calendar card.

### Reset

1. Set up GATE-NORMAL and reset Calendar access for the app.

## Flow MOBILE-CONN-04: Connect Todoist from the phone, use it and take it back

Covers: `mobile:/connectors/[id]`, `mobile:/connectors/oauth`, `panel:mobile/connector-detail-screen`, `panel:mobile/connector-call-log`, `panel:mobile/connector-account-summary`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode, gate on Normal. This flow leaves the Mac: a person or a watched agent.
- State: Set up TODOIST-ACCOUNT, then TODOIST-SIGNED-IN in the Mac's browser. Todoist is not connected. If the app answers "Todoist refused this app", write the flow BLOCKED with those words.
- Anchors: the screen "Todoist" with "Connect".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK connectors/todoist | A screen "Todoist" with "Connect" and "Before you connect"; when it says "Connector not found" the directory of this stack is empty: write the flow BLOCKED | 30 s |
| 2 | Tap "Connect" (read as "Connect Todoist") | A question "Connect Todoist?" that says it "can read data in the account you connect and can also change it", "Its exact permissions are named on the provider’s own consent screen.", "Deny" and "Allow" | 10 s |
| 3 | Tap "Deny" | The question closes and Todoist is not connected | 5 s |
| 4 | Tap "Connect" | The same question | 10 s |
| 5 | Tap "Allow" | A sign-in sheet for todoist.com opens over the app; on iPhone the system may first ask to use "todoist.com": a person taps "Continue" | 30 s |
| 6 | Look at the company's page | It is on todoist.com, names "AGI Workforce" or "AGI" as the app that asks, says it may read and change your data, and offers one way to agree and one to refuse | 20 s |
| 7 | Tap the button or link that refuses | The app again with "Todoist was not connected" and "The authorization was declined. Nothing was connected." | 30 s |
| 8 | Tap "OK" | The Todoist screen with "Connect" | 5 s |
| 9 | Tap "Connect" | The question | 10 s |
| 10 | Tap "Allow" | Todoist's page again | 30 s |
| 11 | Tap the button that agrees | The app again with "Connected to AGI Cloud" | 60 s |
| 12 | Scroll to "Tool permissions" | "Unset tools follow your Action approvals setting.", a row for each tool with "Allow", "Ask" and "Deny" | 30 s |
| 13 | Tap "Ask" on "find-tasks" (read as "Ask find-tasks") | "Ask" is marked | 10 s |
| 14 | Tap "Go back" | The Connectors screen | 8 s |
| 15 | Tap "Go back" | The app where you were before | 8 s |
| 16 | Set up PHONE-RESTART | The chat screen | 15 s |
| 17 | Type `QA tool mcp__todoist__find-tasks {"searchText":"QA"}` | The words are in the message box | 5 s |
| 18 | Tap the arrow ("Send message") | A card that asks before "find-tasks" runs, with "Allow once" and "Deny" | 30 s |
| 19 | Tap "Allow once" | The tool runs and its result holds "QA seed task" | 30 s |
| 20 | Tap "New chat" at the top | An empty chat | 8 s |
| 21 | Type `QA tool mcp__todoist__add-tasks {"tasks":[{"content":"QA from phone"}]}` | The words are in the message box | 5 s |
| 22 | Tap the arrow ("Send message") | A card that asks before "add-tasks" runs | 30 s |
| 23 | Tap "Allow once" | The tool runs | 30 s |
| 24 | Look at `https://app.todoist.com` on the Mac | A task "QA from phone" is there | 30 s |
| 25 | Set up PHONE-LINK connectors/todoist | "Recent calls" lists "find-tasks" and "add-tasks" with "Worked" | 30 s |
| 26 | Tap "Deny" on "add-tasks" | "Deny" is marked | 10 s |
| 27 | Set up PHONE-RESTART | The chat screen | 15 s |
| 28 | Tap "New chat" at the top | An empty chat | 8 s |
| 29 | Type `QA tool mcp__todoist__add-tasks {"tasks":[{"content":"QA blocked phone"}]}` | The words are in the message box | 5 s |
| 30 | Tap the arrow ("Send message") | An answer, and no card that asks | 60 s |
| 31 | Look at `https://app.todoist.com` on the Mac | No task "QA blocked phone" | 30 s |
| 32 | Set up PHONE-LINK connectors/todoist | The connected Todoist screen | 20 s |
| 33 | Tap "Disconnect" (read as "Disconnect Todoist") | "Disconnect Todoist?" with "This removes the connection and its saved tool permissions from your AGI Cloud account.", "Cancel" and "Disconnect" | 10 s |
| 34 | Tap "Cancel" | Still connected | 5 s |
| 35 | Tap "Disconnect" | The question again | 10 s |
| 36 | Tap "Disconnect" in the question | "Disconnecting…", then the Connectors screen without Todoist under "Connected" | 30 s |
| 37 | Set up PHONE-LINK connectors/todoist | "Connect" again | 20 s |
| 38 | Tap "Connect" | The question | 10 s |
| 39 | Tap "Allow" | Todoist's page | 30 s |
| 40 | Tap the button that agrees | "Connected to AGI Cloud" | 90 s |
| 41 | Switch to `https://app.todoist.com` in the Mac's browser | The list of apps that may use the account is in its integration settings | 30 s |
| 42 | Click the button that removes this app's access | The app leaves Todoist's list | 30 s |
| 43 | Switch to the simulator | The Todoist screen | 10 s |
| 44 | Set up PHONE-RESTART | The app opens | 15 s |
| 45 | Set up PHONE-LINK connectors/todoist | "Authorization expired" with "Reauthorize" | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 46 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 47 | Loading | Set up PHONE-LINK connectors/todoist | "Loading connector…", then the screen | 40 s |
| 48 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 49 | Repeated press | Rapid-tap "Reauthorize" | One sign-in sheet | 30 s |
| 50 | Input limits | Not applicable: nothing is typed to connect, allow or disconnect on these screens. | - | - |
| 51 | Empty | Close the sign-in sheet | "Connector" screen unchanged and nothing connected | 15 s |
| 52 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 53 | Error | Tap "Reauthorize" | "Could not reauthorize" with a reason | 30 s |
| 54 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 55 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 56 | Offline | Set up PHONE-LINK connectors/todoist | "Could not load connector" with "Try again" | 30 s |
| 57 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 58 | Refresh | Set up PHONE-RESTART | The app opens; Todoist still shows "Authorization expired" | 30 s |
| 59 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 60 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 61 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 62 | Session ends mid-action | Set up PHONE-LINK connectors/todoist | The Todoist screen | 20 s |
| 63 | Session ends mid-action | Tap "Disconnect" | The question | 10 s |
| 64 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 65 | Session ends mid-action | Wait 90 seconds | "Log in or sign up", and the question is gone | 100 s |
| 66 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |

### Pass

A refusal connected nothing; one tool read and one wrote a task seen in Todoist, "Ask" asked, "Deny" stopped it, disconnecting asked first, and access taken back showed as expired.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Never write the Todoist password or a token.

### Reset

1. Disconnect Todoist. In Todoist, no app has access; delete tasks that start with "QA from". Set up GATE-NORMAL.

## Flow MOBILE-CONN-03: Needs more than this Mac

Covers: `mobile:/connectors/[id]`, `mobile:/connectors`, `panel:mobile/connector-detail-screen`, `panel:mobile/connector-account-summary`, `panel:mobile/connector-call-log`, `panel:mobile/connector-trust-sections`, `panel:mobile/linked-banks`, `sheet:mobile/connector-api-key`, `dialog:mobile/add-custom-connector`, `panel:mobile/cloud-connectors-index`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`. Each step needs more than the Todoist test account: a feature that is coming soon, another company or a bank sandbox.
- State: Write each step BLOCKED with what is missing. Never use a real account.
- Anchors: the words the step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open a connected app; BLOCKED without a vendor test account | "Connected to AGI Cloud" with "Choose how each of its tools runs.", rows "Account" (or "Reading the connected account"), "Publisher", "Connection method", "Connected" and "Granted access" | 30 s |
| 2 | Look at the account row when it fails; BLOCKED | "Could not be read. Tap to retry.", "The provider did not share the account name" or "Needs reconnecting" | 15 s |
| 3 | Look at "Tool permissions"; BLOCKED | "Unset tools follow your Action approvals setting.", "Loading tools…", a row for each tool with "Allow", "Ask" and "Deny", and a reset button read "Reset" the tool "to default" | 20 s |
| 4 | Tap "Deny" on a tool; BLOCKED | It is marked; a failure says "Could not update permission" with "The saved tool policy was not changed." | 15 s |
| 5 | Look when the tool list fails; BLOCKED | "Could not load the tool list" with "Try again" ("Retry loading tools") | 30 s |
| 6 | Look at "Recent calls"; BLOCKED | "What this connector was asked to do, without its arguments or results.", "Reading the call log", rows "Worked", "Failed" or "Blocked here" with a time, or "Not called yet.", or "The call log could not be read." with "Retry" ("Retry loading recent calls") | 20 s |
| 7 | Look at "Connection health"; BLOCKED | A sentence on what is measured, "Checking…", "Not called in the last hour." or the figures, with "Check again"; a failure "Connector health could not be read." | 20 s |
| 8 | Look at an app that stopped answering; BLOCKED | "Not responding" with "Check again" (read "Check" the name "again", "Checking…") | 30 s |
| 9 | Look at an app whose sign-in expired; BLOCKED | "Authorization expired", "Not connected: authorization expired", "Reauthorize" (read "Reauthorize" the name, "Opening authorization…") and on the list a card with "Dismiss" read "Dismiss the notice about" the name | 20 s |
| 10 | Tap "Disconnect" on a connected app; BLOCKED | "Disconnect" the name "?" with "This removes the connection and its saved tool permissions from your AGI Cloud account.", "Cancel" and "Disconnect"; then "Disconnecting…" | 20 s |
| 11 | Look at an app that takes a key; BLOCKED | A sheet "API key" with an x ("Close") with "needs an API key.", a field read the name "API key", "Sent as the" header name "header on every request.", "Where to find this key" (read "Where to find the" name "API key"), "Cancel" and "Test and save"; with a saved key "Replace API key" (read "Replace the" name "API key") and "Test and replace" | 20 s |
| 12 | Type a wrong key in that sheet; BLOCKED | The name "did not accept that key. Check it and try again." or "Keys cannot be stored right now. Nothing was saved. Try again later." | 20 s |
| 13 | Tap "Add custom MCP"; BLOCKED, coming soon | A sheet with "Name (e.g. My Tools)" ("Connector name"), "https://mcp.example.com/sse" ("Connector URL"), "Auth token (optional)", "Cancel" and "Add" ("Add connector") | 10 s |
| 14 | Type `http://example.com` as the address there; BLOCKED | "Use an address that starts with https://." | 5 s |
| 15 | Tap "Link a bank account"; BLOCKED because bank linking is off | "Read-only US bank balances and transactions via Plaid. Can’t move money.", then the bank window; after it "Link another bank", a switch read "Include" the account "in chats", "Remove" the bank and "Remove bank" | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 17 | Loading | Set up PHONE-LINK connectors/notion | "Loading connector…", then the screen of the app or "Connector not found" | 40 s |
| 18 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 19 | Repeated press | Rapid-tap "Disconnect"; BLOCKED without a connected app | One question | 10 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 21 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 22 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 23 | Session ends mid-action | Tap "Test and save" on a typed key while the gate is on "Server errors"; BLOCKED without a key connector | A red sentence in the sheet; the key stays in its field and nothing is saved | 30 s |
| 24 | Input limits | Tap "Add" with every field empty in "Add custom MCP"; BLOCKED, coming soon | "Add" is faded and nothing happens | 10 s |
| 25 | Empty | Open a connected app never used; BLOCKED | "Not called yet." | 15 s |
| 26 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 27 | Error | Set up PHONE-LINK connectors/notion | "Could not load connector" with "Could not load this connector. Retry." and "Try again" | 30 s |
| 28 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 29 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 30 | Offline | Set up PHONE-LINK connectors/notion | "Could not load connector" with "Could not load this connector. Retry." and "Try again" | 30 s |
| 31 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 32 | Refresh | Set up PHONE-RESTART | A connected app is still connected; BLOCKED without one | 20 s |

### Pass

Every row was seen with its service, or written BLOCKED with what is missing. BLOCKED is never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service was used. Never write a key into the notes.

### Reset

1. Set up GATE-NORMAL. Disconnect what was connected and remove test keys.
