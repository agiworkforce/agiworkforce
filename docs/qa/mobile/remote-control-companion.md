# Phone: Remote, pairing with a computer

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Remote pairs the phone with a computer and follows or steers its agents. This build has it switched off: every Remote screen says it is coming soon, and nothing in the app leads to it. The first flow checks that. The second lists every Remote control, all BLOCKED until a build switches Remote on.

## Covers

- `mobile:/companion`
- `mobile:/companion/agent/[id]`
- `mobile:/companion/code/[threadId]`
- `mobile:/settings/remote-control`
- `panel:mobile/code-sessions-card`
- `panel:mobile/agent-dashboard`
- `panel:mobile/emergency-stop-button`
- `panel:mobile/execution-stream`
- `panel:mobile/code-session-view`
- `sheet:mobile/code-session-changes`
- `panel:mobile/code-session-parts`
- `panel:mobile/qr-scanner`
- `dialog:mobile/companion-demo-walkthrough`
- `panel:mobile/status-banners`
- `panel:mobile/connection-state-views`
- `panel:mobile/desktop-info-card`
- `dialog:mobile/account-computers-card`
- `panel:mobile/desktop-setup-checklist-view`
- `panel:mobile/pairing-risk-disclosure`
- `panel:mobile/dispatch-task-composer`
- `panel:mobile/dispatch-task-reply`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND, PHONE-OFFLINE and PHONE-FILES. Every flow starts with the app already on the simulator or emulator.

- **PHONE-LOG-OUT.** Tap the menu button at the top left, tap "Settings", scroll to the end, tap "Log out", then "Log out" in the question.
- **PHONE-LINK path.** Opens one screen of the app. iPhone: Run `xcrun simctl openurl booted "agiworkforce:///path"`. Android: Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce:///path"`. Put the path named in the step.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.

## Flow MOBILE-REMOTE-01: See that Remote is not offered yet

Covers: `mobile:/companion`, `mobile:/companion/agent/[id]`, `mobile:/companion/code/[threadId]`, `mobile:/settings/remote-control`

First run: to confirm

### Preconditions and visual anchors

- Start: a chat in AGI Mobile, signed in as `lane-mobile` in Cloud mode (Set up PHONE-SIGN-IN lane-mobile), phone upright.
- State: Gate on Normal. No computer was ever paired.
- Anchors: the menu button at the top left. On a Remote screen: a clock in a circle, "Remote is coming soon", "It will turn on here when it launches. There is nothing to change." and "Go back" with an arrow.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the menu button | The side menu has no "Remote" row | 5 s |
| 2 | Tap "More" | "Schedules", "Tasks", "Sites", "Agents", "Reports" and no "Remote" | 5 s |
| 3 | Tap "Tasks" | The Tasks screen says "Every agent run on your AGI Cloud account." and has no "Open Remote" | 15 s |
| 4 | Set up PHONE-LINK settings | The settings list has no "Remote control" row | 10 s |
| 5 | Set up PHONE-LINK settings/code | The AGI Code settings have no "Remote control" row | 10 s |
| 6 | Set up PHONE-LINK companion | "Remote is coming soon" with its sentence and "Go back", and no camera question | 10 s |
| 7 | Tap "Go back" | The screen before | 5 s |
| 8 | Set up PHONE-LINK settings/remote-control | The same "coming soon" screen | 10 s |
| 9 | Tap "Go back" | The screen before | 5 s |
| 10 | Set up PHONE-LINK companion/agent/test | The same screen | 10 s |
| 11 | Tap "Go back" | The screen before | 5 s |
| 12 | Set up PHONE-LINK companion/code/test | The same screen | 10 s |
| 13 | Tap "Go back" | The screen before | 5 s |
| 14 | Set up PHONE-LINK companion | The "coming soon" screen | 10 s |
| 15 | Swipe from the left edge to the right (iPhone only; BLOCKED on Android) | The screen before | 5 s |
| 16 | Go back (Android only; BLOCKED on iPhone) | The screen before | 5 s |
| 17 | Run `xcrun simctl openurl booted "agiworkforce://pair?code=ABCD1234"` (iPhone only; BLOCKED on Android) | The app comes to the front on the screen it showed before: nothing pairs and no error shows | 10 s |
| 18 | Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce://pair?code=ABCD1234"` (Android only; BLOCKED on iPhone) | The app comes to the front on the screen it showed before: nothing pairs | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 20 | Loading | Set up PHONE-LINK companion | The "coming soon" screen at once, with no ring: it asks the server nothing | 5 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 22 | Repeated press | Rapid-tap "Go back" | The "coming soon" screen is gone after the first press; no empty screen follows. Write where you land | 8 s |
| 23 | Session ends while idle | Set up PHONE-LINK companion | The "coming soon" screen | 10 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 25 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 26 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 27 | Session ends mid-action | Set up PHONE-LINK companion/code/test | The "coming soon" screen: only "Go back", so nothing can be half done | 10 s |
| 28 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 29 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" replaces it | 100 s |
| 30 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen, not the Remote screen | 90 s |
| 31 | Input limits | Set up PHONE-LINK companion/agent/%F0%9F%98%80%3Cb%3E | The "coming soon" screen; the address is not shown anywhere | 10 s |
| 32 | Input limits | Set up PHONE-LINK companion/code/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa | The "coming soon" screen | 10 s |
| 33 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 34 | Empty | Set up PHONE-SIGN-IN free | The chat screen of an account with nothing | 90 s |
| 35 | Empty | Set up PHONE-LINK companion | The same "coming soon" screen, not a plan offer | 10 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 37 | Error | Set up PHONE-LINK companion | The "coming soon" screen with no error | 10 s |
| 38 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 39 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 40 | Offline | Set up PHONE-LINK settings/remote-control | The "coming soon" screen | 10 s |
| 41 | Offline | Set up PHONE-OFFLINE | The phone shows that it has no network; BLOCKED for an agent on the iPhone simulator | 20 s |
| 42 | Offline | Tap "Go back" | The screen before; no message about the network; BLOCKED where the row above is | 5 s |
| 43 | Offline | Set up PHONE-ONLINE | The network is back | 20 s |
| 44 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 45 | Refresh | Set up PHONE-RESTART | The app opens on a chat, not on a Remote screen | 15 s |

### Pass

Every Remote address showed the "coming soon" screen with a way back, and no menu, list or link offered to pair.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the address used and what the screen offered.

### Reset

1. Set up GATE-NORMAL and PHONE-SIGN-IN lane-mobile.

## Flow MOBILE-REMOTE-02: Needs more than this Mac

Covers: `mobile:/companion`, `mobile:/companion/agent/[id]`, `mobile:/companion/code/[threadId]`, `mobile:/settings/remote-control`, `panel:mobile/code-sessions-card`, `panel:mobile/agent-dashboard`, `panel:mobile/emergency-stop-button`, `panel:mobile/execution-stream`, `panel:mobile/code-session-view`, `sheet:mobile/code-session-changes`, `panel:mobile/code-session-parts`, `panel:mobile/qr-scanner`, `dialog:mobile/companion-demo-walkthrough`, `panel:mobile/status-banners`, `panel:mobile/connection-state-views`, `panel:mobile/desktop-info-card`, `dialog:mobile/account-computers-card`, `panel:mobile/desktop-setup-checklist-view`, `panel:mobile/pairing-risk-disclosure`, `panel:mobile/dispatch-task-composer`, `panel:mobile/dispatch-task-reply`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`, a build with Remote switched on, and a paired computer running AGI Desktop.
- State: This build has neither, so write every step BLOCKED with "Remote is off in this build".
- Anchors: the words each step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the Remote screen before pairing; BLOCKED | "Go back", "Show companion walkthrough" and "Refresh agents" at the top | 10 s |
| 2 | Look at the setup list; BLOCKED | "Install AGI Desktop on your computer and open it", "Email me the desktop app link" and "Done, continue to pairing"; without a mail app "No mail app" | 10 s |
| 3 | Tap "Learn how to use this safely"; BLOCKED | A web page opens outside the app (read "Learn how to use Dispatch safely. Opens agiworkforce.com in your browser.") | 10 s |
| 4 | Tap "Show companion walkthrough"; BLOCKED | Pages "Pair with Desktop", "Monitor Agents", "Approve Actions", "Remote Control" with "Skip walkthrough", "Previous step", "Next" (read "Next step"), "Done" (read "Finish walkthrough") and "Dismiss walkthrough" | 10 s |
| 5 | Look at the pairing view; BLOCKED | "Scan QR Code" (read "Scan a new pairing code" or "Scan a new code"), "Show desktop setup steps again" and "Cancel" | 10 s |
| 6 | Tap "Scan QR Code"; BLOCKED | The camera asks for permission; "Request Permission", "Open Settings", "Close", "Close scanner", "Turn on flashlight" and "Turn off flashlight" | 10 s |
| 7 | Look after a failed pairing; BLOCKED | "Try Again", "Show error details" (word "Details") and "Hide error details", "Scan New QR Code" and "Reconnect" (read "Reconnect to desktop") | 20 s |
| 8 | Look at "Your computers"; BLOCKED | Rows read by name with ", connected", a kind such as "Computer", "Refresh your computers" and "Close" | 15 s |
| 9 | Look at the card of the connected computer; BLOCKED | Its name and "Disconnect", which asks first: "This ends the pairing. To connect again, scan a new QR code on the computer." | 10 s |
| 10 | Look when the connection drops; BLOCKED | "Desktop connection lost." or "Reconnecting automatically." with "Reconnect now" | 30 s |
| 11 | Look at "Remote control" in settings; BLOCKED | "Connection" with the state ("Connected", "Not connected", "Session expired"), "Open Remote", "Pair a computer", "Reconnect", "Disconnect", "Follow-up behavior" and, on a plan without it, "Remote Control comes with paid plans." with "See plans" | 15 s |
| 12 | Look at "New Desktop task"; BLOCKED | A field "What should Desktop work on?", "Send" (read "Send task to Desktop", "Sending…") | 10 s |
| 13 | Look at a sent task; BLOCKED | "Cancel" (read "Cancel" and its title), "Show the full result" and "Show less of the result" | 30 s |
| 14 | Look at a task that asks; BLOCKED | "Send answer" (read "Send answer:" and the question), "Approve" and "Deny" (read with what they allow) | 30 s |
| 15 | Look at the agent list; BLOCKED | Cards read "Agent:" name "status:", "View details for" the name, "Pause agent", "Resume agent", "Cancel agent", "View thread for" and "Stop agent" the name, and "3/5 steps" style counts | 15 s |
| 16 | Open a card; BLOCKED | "Steps", "Live execution", "Quick actions", "View Thread", "Pause", "Resume", "Cancel", "Stop Agent" | 10 s |
| 17 | Look at tool calls and results; BLOCKED | "Tool calls (" a number ")" with "Expand tool call log" and "Collapse tool call log", "Artifacts" with "Show more artifacts" (words: a "+", a number, then "more") and "Show less" (read "Show fewer artifacts"), "File results (" a number ")" with "Expand file results" and "Collapse file results" | 20 s |
| 18 | Look at one tool result; BLOCKED | A line read with the agent's name, "task result", its state and "Tap to expand" or "Tap to collapse", marked "Done" or "Failed", and "Approve" and "Reject" (read with the tool's name) on a waiting one | 15 s |
| 19 | Look at a long log; BLOCKED | "Showing 20 of 50 tool calls" with "Show 20 earlier" (read "Showing 20 of 50 tool calls, show 20 earlier") | 15 s |
| 20 | Tap the red button; BLOCKED | "Emergency Stop" (read "Emergency stop, cancel all running tasks") asks "This will immediately cancel ALL running tasks on the desktop. This cannot be undone." with "Stop Everything" | 10 s |
| 21 | Look at one agent's page; BLOCKED | "Go back", "Back to Dashboard", "Refresh agent status", "Reconnect to your computer" (word "Reconnect"), "Pause agent", "Resume agent", "Cancel agent" which asks "Cancel Task" or "Keep Running" | 15 s |
| 22 | Look at the sessions card; BLOCKED | A field "Describe a task for AGI Code" (read "Task for a new AGI Code session"), "Start session" (read "Start the session", "Starting…") and "This computer's sessions are in" AGI Code | 15 s |
| 23 | Open a computer's session; BLOCKED | "Go back", "More about this session", "Load earlier messages", "Restore draft", "Jump to latest", "Message this session", and while it works "Stop this turn and send" or "Queue for after this turn"; "Pair with Desktop" and "Reconnect" when not paired | 20 s |
| 24 | Look at its changes; BLOCKED | "Changes" with a count, "changed." lines, "Test results", "Tests passed" or "Tests failed", "Close changes"; "Plan usage" and "This computer" in its menu | 15 s |
| 25 | Look at its messages; BLOCKED | "Thinking", "Thought process", "Read aloud", "Stop reading", "Approve" and "Deny" (read with what they allow), "Answer:" choices, "Type your answer", "Skip", "Send answer" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Look at the Remote screen while it connects; BLOCKED | "Connecting", "Reconnecting automatically." or "Reconnecting in" and seconds, never a blank screen | 30 s |
| 27 | Repeated press | Rapid-tap "Send"; BLOCKED | "Sending…" after the first press; one task card | 30 s |
| 28 | Session ends while idle | Set up SESSION-REVOKED on a paired phone; BLOCKED | Sign-in shows and the pairing is dropped | 100 s |
| 29 | Session ends mid-action | Set up SESSION-REVOKED with a typed task; BLOCKED | Sign-in shows and no task is sent | 100 s |
| 30 | Input limits | Paste 20001 characters into "What should Desktop work on?"; BLOCKED | The field holds 20000 | 10 s |
| 31 | Empty | Look at a paired computer with no agents; BLOCKED | "No agents running on the desktop." | 10 s |
| 32 | Error | Tap "Send" while the computer is off; BLOCKED | "Task was not sent. Check the Desktop connection and try again."; the words stay in the field | 30 s |
| 33 | Offline | Set up GATE-OFFLINE on a paired phone; BLOCKED | "Desktop connection lost." with "Reconnect now"; "Approval may be outdated" stands on a waiting approval | 30 s |
| 34 | Refresh | Set up PHONE-RESTART on a paired phone; BLOCKED | The pairing is still there | 20 s |

### Pass

Nothing here can pass on this build. Every step is written BLOCKED with "Remote is off in this build".

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which step could be run at all, because that would mean Remote is on.

### Reset

1. Nothing was made, so nothing to undo. Set up GATE-NORMAL.
