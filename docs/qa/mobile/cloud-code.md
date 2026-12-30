# Phone: AGI Code sessions in the cloud and GitHub

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

AGI Code on the phone: the list of cloud sessions, the sheet that starts one, the AGI Code settings, GitHub and saved environments. Running a session needs a cloud sandbox and GitHub, which the local stack does not have; those steps are in the last flow.

## Covers

- `mobile:/cloud-code`
- `mobile:/cloud-code/[sessionId]`
- `mobile:/settings/code`
- `mobile:/github/installed`
- `panel:mobile/cloud-code-sessions-screen`
- `panel:mobile/cloud-code-gate`
- `panel:mobile/code-approval-notice`
- `panel:mobile/code-devices-section`
- `sheet:mobile/new-cloud-code-session`
- `panel:mobile/code-index`
- `panel:mobile/cloud-agent-status`
- `panel:mobile/git-hub-connections`
- `panel:mobile/cloud-code-session-screen`
- `panel:mobile/cloud-code-composer`
- `panel:mobile/cloud-code-approval-card`
- `sheet:mobile/cloud-code-changes`
- `sheet:mobile/cloud-code-task-options`
- `panel:mobile/cloud-code-transcript`
- `panel:mobile/session-composer-field`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND, PHONE-OFFLINE and PHONE-FILES. Every flow starts with the app already on the simulator or emulator.

- **PHONE-LOG-OUT.** Tap the menu button at the top left, tap "Settings", scroll to the end, tap "Log out", then "Log out" in the question.
- **PHONE-LINK path.** Opens one screen of the app. iPhone: Run `xcrun simctl openurl booted "agiworkforce:///path"`. Android: Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce:///path"`. Put the path named in the step.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-CODE.** Tap the menu button at the top left, tap "AGI Code".

## Flow MOBILE-CODE-01: Look at the session list and fill in a new session

Covers: `mobile:/cloud-code`, `panel:mobile/cloud-code-sessions-screen`, `panel:mobile/cloud-code-gate`, `panel:mobile/code-approval-notice`, `panel:mobile/code-devices-section`, `sheet:mobile/new-cloud-code-session`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode (Set up PHONE-SIGN-IN lane-mobile), phone upright.
- State: Gate on Normal. The account has no session. GitHub is not connected.
- Anchors: "AGI Code" with a back arrow ("Go back") and a sort button; filter pills; a floating "New session" button; a bottom field "Search sessions".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-CODE | A ring with "Loading cloud sessions", then "Sessions" with pills and "No sessions yet" with "Start one with New session." The first time on a phone a sheet "Code sessions use your approval setting" lies over it | 20 s |
| 2 | Look at that sheet; BLOCKED when it was closed on this phone before | A sentence about your approval choice, an x ("Close"), "Got it" and "Change the setting" | 3 s |
| 3 | Tap "Got it"; BLOCKED where the row above is | The sheet closes and does not come back | 3 s |
| 4 | Look for a "Devices" part | There is none, and no "Add device": Remote is off in this build | 3 s |
| 5 | Look at the pills | "Open" selected, then "Running", "Ready", "Provisioning", "Needs attention", "Closed", "Archived", "All" (swipe the row to see them) | 5 s |
| 6 | Tap "Closed" (read as "Filter sessions: Closed") | "No sessions match this filter" with "Try a different title, repository or branch." | 10 s |
| 7 | Tap "Open" | "No sessions yet" | 10 s |
| 8 | Tap the sort button (read "View and sort sessions: Most recent") | A menu "View" with "Group by repository", and "Sort" with "Most recent" and "Oldest first" | 3 s |
| 9 | Tap "Group by repository" | The menu closes; the sort button is read ", grouped by repository" | 3 s |
| 10 | Tap the sort button | The menu with a tick on "Group by repository" | 3 s |
| 11 | Tap "Oldest first" | The menu closes | 3 s |
| 12 | Tap "Search sessions" | The keyboard opens | 3 s |
| 13 | Type `zzz` | "No sessions match your search" | 10 s |
| 14 | Tap the x in the field ("Clear session search") | "No sessions yet" | 5 s |
| 15 | Tap "New session" (read as "New cloud session") | A sheet "New cloud session" with an x ("Close new session"), "Task" ("Describe what to build or fix"), "Repository", "Network access", "Coding harness", "Start session" and "Send and stay here" | 10 s |
| 16 | Look at the top of the sheet | A red "Managed environments are not enabled on this deployment. Existing sessions stay readable."; "Start session" and "Send and stay here" are faded and stay so | 5 s |
| 17 | Look at "Repository" without GitHub | "Two steps to work in your repository" with "Connect your GitHub account and install the GitHub app. Choose which repositories the environment may clone and push." and "Connect GitHub" | 15 s |
| 18 | Tap "Connect GitHub" | A red "GitHub cannot be connected right now.": GitHub is not set up on this stack | 15 s |
| 19 | Tap "Use a public repository URL" | A field "https://github.com/owner/repository" (read "Repository URL") and "Branch" ("Leave empty for the default branch") | 5 s |
| 20 | Type `https://github.com/octocat/Hello-World` in "Repository URL" | The words are in the field | 5 s |
| 21 | Tap "Choose from GitHub instead" | The GitHub list returns | 5 s |
| 22 | Look at "Network access" | "Isolated" ("Commands can reach only AGI, nothing else on the internet."), "Trusted hosts" ("Package registries and code hosts only. Required to clone a repository."), "Full internet" ("Unrestricted outbound access from this isolated environment.") | 5 s |
| 23 | Tap "Full internet" | A box to tick with "I understand commands in this session can contact any internet host. The environment stays isolated and receives no AGI credentials."; no extra hosts field | 5 s |
| 24 | Tap "Trusted hosts" | A field "registry.example.com, docs.example.com" (read "Extra allowed hosts") with "Comma separated, each host in full, up to 10 hosts." | 5 s |
| 25 | Look at "Coding harness" | "No agent, Python 3, Node.js, git, curl, build-essential, GitHub CLI" and "This cannot be changed after the session is created." | 5 s |
| 26 | Type `keep me` in "Task" | The words are in the field | 3 s |
| 27 | Tap the x ("Close new session") | The list | 5 s |
| 28 | Tap "New session" | The sheet still holds "keep me": closing it drops nothing | 8 s |
| 29 | Clear the field "Task" | The field is empty | 3 s |
| 30 | Tap the x ("Close new session") | The list | 5 s |
| 31 | Tap "Go back" | A chat or the screen before | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 33 | Loading | Set up PHONE-RESTART | The app opens | 20 s |
| 34 | Loading | Set up PHONE-CODE | A ring with "Loading cloud sessions", never "No sessions yet" before the answer | 40 s |
| 35 | Loading | Tap "New session" | The sheet with a ring under "Repository", then the two steps for GitHub | 30 s |
| 36 | Loading | Tap "Close new session" | The list | 5 s |
| 37 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 38 | Repeated press | Rapid-tap "New session" | One sheet | 8 s |
| 39 | Repeated press | Tap "Close new session" | The list | 5 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 41 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 42 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 43 | Session ends mid-action | Set up PHONE-CODE | The list | 20 s |
| 44 | Session ends mid-action | Tap "New session" | The sheet | 10 s |
| 45 | Session ends mid-action | Type `half a task` in "Task" | The words are in the field | 3 s |
| 46 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 47 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 48 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 49 | Session ends mid-action | Set up PHONE-CODE | The list; no session was started, and "half a task" is not in a new sheet | 20 s |
| 50 | Input limits | Tap "New session" | The sheet | 10 s |
| 51 | Input limits | Type three spaces in "Task" | "Start session" stays faded | 3 s |
| 52 | Input limits | Type `😀 <b>x</b> مرحبا` in "Task" | The characters show as text | 3 s |
| 53 | Input limits | Paste 8001 characters into "Task" | The field holds 8000 and the sheet still scrolls to the buttons | 10 s |
| 54 | Input limits | Tap "Use a public repository URL" | The field "Repository URL" | 5 s |
| 55 | Input limits | Type `not a link` in "Repository URL" | The words are kept; "Start session" stays faded on this stack | 5 s |
| 56 | Input limits | Tap "Close new session" | The list | 5 s |
| 57 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 58 | Empty | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 59 | Empty | Set up PHONE-CODE | "No sessions yet" with "Start one with New session." | 20 s |
| 60 | Empty | Tap "New session" | The sheet with the red sentence about this deployment, as for a paid account | 10 s |
| 61 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 62 | Empty | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 63 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 64 | Error | Set up PHONE-RESTART | The app opens | 20 s |
| 65 | Error | Set up PHONE-CODE | "Cloud sessions could not be loaded" with "The network gate answered instead of the server." and "Try again" | 30 s |
| 66 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 67 | Error | Tap "Try again" | "No sessions yet" | 20 s |
| 68 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 69 | Offline | Swipe from the top of the list downward | "No sessions yet" with a red "Could not reach managed Code. Check your connection and retry." above it | 30 s |
| 70 | Offline | Set up PHONE-OFFLINE | The phone shows that it has no network; BLOCKED for an agent on the iPhone simulator | 20 s |
| 71 | Offline | Swipe from the top of the list downward | The same red sentence; BLOCKED where the row above is | 30 s |
| 72 | Offline | Set up PHONE-ONLINE | The network is back | 20 s |
| 73 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 74 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 75 | Refresh | Set up PHONE-CODE | Grouping by repository is kept; the filter is "Open" and the search is empty | 20 s |
| 76 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 77 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 78 | Refresh | Set up PHONE-LINK cloud-code | "AGI Code" with "Start a cloud coding task or follow a session on a paired computer.", "Switch to AGI Cloud" and an arrow "Back to chat" | 10 s |
| 79 | Refresh | Tap "Switch to AGI Cloud" | The session list | 10 s |

### Pass

The list, filters, sort and sheet worked without starting anything, and no session appeared by itself.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the words of any red line.

### Reset

1. Set up GATE-NORMAL, set the mode to "Cloud", tap the sort button and turn grouping off.

## Flow MOBILE-CODE-02: Set how AGI Code looks and what it connects to

Covers: `mobile:/settings/code`, `mobile:/github/installed`, `panel:mobile/code-index`, `panel:mobile/cloud-agent-status`, `panel:mobile/git-hub-connections`

First run: to confirm

### Preconditions and visual anchors

- Start: the AGI Code settings (Set up PHONE-LINK settings/code), signed in as `lane-mobile` in Cloud mode.
- State: Gate on Normal. GitHub is not connected.
- Anchors: the title "AGI Code" with a back arrow; "Appearance", "Connections", "Composer".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Appearance" with "Code font" and "Transcript font"; "Connections" with "Cloud", "No GitHub account connected" and "Add connection"; "Network access"; switches; "Composer" | 20 s |
| 2 | Tap "Code font" (read as "Code font." and the choice) | A list of fonts opens | 3 s |
| 3 | Tap another font | The row names it | 3 s |
| 4 | Tap "Transcript font" | "System", "Serif", "Mono" | 3 s |
| 5 | Tap "Serif" | The row names "Serif" | 3 s |
| 6 | Look at the "Cloud" row | "Not available on this server". Elsewhere it reads "Available" or "Not included in your account" | 20 s |
| 7 | Tap "Add connection" | A red "GitHub cannot be connected right now."; no page opens | 20 s |
| 8 | Tap "Network access" (read as "Network access." and the choice) | "Isolated", "Trusted hosts", "Full internet" with their sentences; under the list "Where new cloud sessions start. You can change it for each session. Full internet always asks first." | 5 s |
| 9 | Tap "Isolated" | The row names "Isolated" | 3 s |
| 10 | Tap the switch "Wrap long lines" ("Wrap code and diffs instead of scrolling sideways.") | It flips | 3 s |
| 11 | Tap the switch "Show + and - signs in diffs" ("Mark added and removed lines with + and -, as well as color.") | It flips | 3 s |
| 12 | Tap the switch "Dismiss keyboard after sending" | It flips | 3 s |
| 13 | Tap the switch "Show context window usage" | It flips | 3 s |
| 14 | Look for "Remote control" | No such row on this build | 3 s |
| 15 | Set up PHONE-LINK github/installed | "This GitHub connection expired or was started by another account. Start it again." with "Back" | 15 s |
| 16 | Tap "Back" | The screen before | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 18 | Loading | Set up PHONE-RESTART | The app opens | 20 s |
| 19 | Loading | Set up PHONE-LINK settings/code | The "Cloud" row reads "Checking" with a ring until the answer comes; the rows under it stay in place | 40 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 21 | Repeated press | Rapid-tap "Wrap long lines" | The switch ends in one state that matches the last tap | 8 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 23 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 24 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 25 | Session ends mid-action | Set up PHONE-LINK settings/code | The choices made above are kept | 15 s |
| 26 | Input limits | Look at the screen for a text field | There is none: only choices and switches | 5 s |
| 27 | Empty | Look at "Connections" | "No GitHub account connected" with "Add connection": an account with nothing | 5 s |
| 28 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 29 | Error | Set up PHONE-RESTART | The app opens | 20 s |
| 30 | Error | Set up PHONE-LINK settings/code | "Status unavailable" on "Cloud" (read "Cloud. Status unavailable. Tap to retry") and a red "Connections could not be loaded." with "Try again" | 30 s |
| 31 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 32 | Error | Tap "Try again" (read "Connections could not be loaded. Try again") | "No GitHub account connected" | 15 s |
| 33 | Error | Tap the "Cloud" row | "Not available on this server" | 15 s |
| 34 | Offline | Set up PHONE-LINK settings/code | The screen | 15 s |
| 35 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 36 | Offline | Tap the switch "Wrap long lines" | It flips: this setting is kept on the phone | 3 s |
| 37 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 38 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 39 | Refresh | Set up PHONE-LINK settings/code | The fonts, "Isolated" and the switches are as last set | 15 s |
| 40 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 41 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 42 | Refresh | Set up PHONE-LINK settings/code | "Appearance" without "Transcript font", and the two switches; no "Connections" and no "Composer" | 10 s |

### Pass

Each choice was kept on the phone, and no failure showed a connection that does not exist.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the words on the "Cloud" row.

### Reset

1. Set up GATE-NORMAL, set the mode to "Cloud", and put the fonts, "Trusted hosts" and the switches back as they were.

## Flow MOBILE-CODE-03: Needs more than this Mac

Covers: `mobile:/cloud-code/[sessionId]`, `mobile:/cloud-code`, `mobile:/github/installed`, `panel:mobile/cloud-code-session-screen`, `panel:mobile/cloud-code-composer`, `panel:mobile/cloud-code-approval-card`, `sheet:mobile/cloud-code-changes`, `sheet:mobile/cloud-code-task-options`, `panel:mobile/cloud-code-transcript`, `panel:mobile/session-composer-field`, `panel:mobile/git-hub-connections`, `sheet:mobile/new-cloud-code-session`, `panel:mobile/code-devices-section`, `panel:mobile/code-index`, `panel:mobile/cloud-agent-status`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`. Each step needs a cloud sandbox, a connected GitHub test account or a paired computer.
- State: Write each step BLOCKED with what is missing. Never use a real person's repository.
- Anchors: the words the step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "Start session" on a filled sheet; BLOCKED without a sandbox | "Starting…", then the session screen with "Go back", the title, a state badge and "Changes" | 120 s |
| 2 | Look while the agent works; BLOCKED | Your task as a bubble, "Working", the field "You can write your next message. Send it when this is done." and a stop button | 30 s |
| 3 | Look at the message box; BLOCKED | "Describe a task or ask a question" (read "Message for this session"), "Send to this session", a microphone, a button read "Task options and usage", and a line with the number of files "changed." | 10 s |
| 4 | Tap the microphone; BLOCKED | Dictation; a failure says "Didn't catch that" with "Audio isn't saved, so say it again." or "Voice input unavailable" | 15 s |
| 5 | Look at an approval card; BLOCKED | "Approval required" with "Approve and continue" and "Deny" | 30 s |
| 6 | Look under a reply; BLOCKED | "Share reply" and "Report this reply"; a failed share says "Could not share" | 10 s |
| 7 | Tap "Task options and usage"; BLOCKED | "Task options" with "Mode", "Usage", "Context window", "See detailed usage" and "Close task options", or "Usage is not available right now." | 10 s |
| 8 | Tap "Changes"; BLOCKED | "Changes", "Refresh the changes", "Close changes", file rows with "Include in the commit:" and "Discard the changes to", "No changes to show" when clean | 20 s |
| 9 | Look at committing; BLOCKED | "Commit message", "Commit and push", "Choose at least one file to commit." and "Pushed to the repository." | 20 s |
| 10 | Tap the discard button on a file; BLOCKED | "Discard these changes?" with a sentence that the file goes back to its last committed version and a new file is deleted, and "Discard changes" | 10 s |
| 11 | Look at the pull request part; BLOCKED | "Create pull request", "Creating pull request", then "Pull request #" with a number, check words such as "Checks running" and "Refresh the checks" | 60 s |
| 12 | Look at "Commands"; BLOCKED | "No commands have run in this session.", a field "Run a command" (read "Command") and "Run" | 20 s |
| 13 | Open an archived or closed session; BLOCKED | "This session is archived. Unarchive it to keep working in this session." with "Unarchive", or "This session is closed, so it cannot run tasks. Its transcript stays readable." | 15 s |
| 14 | Set up PHONE-LINK cloud-code/nothing | "That session is not available. It may have been deleted." with "Back to AGI Code" | 20 s |
| 15 | Look at a session that could not be read; BLOCKED without a session | The reason with "Try again", or a red line with "Dismiss" over the transcript | 20 s |
| 16 | Tap "Connect GitHub" with a test account; BLOCKED without one | "Link GitHub installation" and the account, "Only link it if you just started this from the AGI Mobile app yourself.", "Link GitHub" and "Cancel" | 60 s |
| 17 | Look at a connected account in settings; BLOCKED | Its name, "Personal" or "Organization", and "Disconnect" which asks "Disconnect" the name "?" with "Cloud sessions can no longer clone or push its repositories. You can connect it again later." | 10 s |
| 18 | Look at the new session sheet with a paired computer; BLOCKED because Remote is off | "New session" with "Where it runs", "In the cloud", the computer, "Folder" | 10 s |
| 19 | Look at the sheet with many repositories; BLOCKED without them | "More repositories exist. Search to narrow the list.", "Some branches are not listed. Type the full name to use one.", "Search or type a branch name", "Default branch" or "Default (" a branch ")", "Use branch", "Protected" | 20 s |
| 20 | Look at "Repository" with a connected account; BLOCKED without one | A field "Search repositories" and "No repository" as the first choice | 15 s |
| 21 | Set up PHONE-LINK cloud-code while logged out; BLOCKED after sign-in until you log out | "AGI Code" with "Sign in to AGI Cloud", which opens "Log in or sign up" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 23 | Loading | Set up PHONE-LINK cloud-code/nothing | A ring, then the sentence of the step before | 40 s |
| 24 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 25 | Repeated press | Rapid-tap "Start session"; BLOCKED without a sandbox | One session | 60 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 27 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 28 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 29 | Session ends mid-action | Type into a session's box, then end the session; BLOCKED without a session | Sign-in shows and nothing is sent | 100 s |
| 30 | Input limits | Paste a very long command into "Run a command"; BLOCKED | It is kept or cut with a reason | 10 s |
| 31 | Empty | Set up PHONE-LINK cloud-code/nothing | "That session is not available. It may have been deleted." | 15 s |
| 32 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 33 | Error | Set up PHONE-LINK cloud-code/nothing | "The network gate answered instead of the server." with "Try again", not a blank screen | 30 s |
| 34 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 35 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 36 | Offline | Set up PHONE-LINK cloud-code/nothing | "Could not reach managed Code. Check your connection and retry." with "Try again" | 30 s |
| 37 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 38 | Refresh | Set up PHONE-RESTART | The app opens; a running session is still listed; BLOCKED without one | 20 s |

### Pass

Every row was seen with its service, or written BLOCKED with what is missing. BLOCKED is never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service was used.

### Reset

1. Set up GATE-NORMAL. Delete the sessions, disconnect the test GitHub account.
