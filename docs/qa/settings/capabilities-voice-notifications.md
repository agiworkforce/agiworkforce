# Settings: Capabilities, voice, notifications, wellbeing, Slack and help

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The entries "Capabilities" (with "Voice"), "Notifications", "Wellbeing", "Slack" and "Help" of the settings window, the reminder that quiet hours show, and the page that connects a Slack account.

## Covers

- `settings:web/capabilities`
- `settings:web/voice`
- `settings:web/notifications`
- `settings:web/wellbeing`
- `settings:web/time-focus`
- `settings:web/reflect`
- `settings:web/slack`
- `settings:web/help`
- `panel:web/help-section`
- `web:/slack/link`
- `dialog:web/time-focus-reminder`
- `panel:web/capabilities-section`
- `panel:web/notifications-section`
- `panel:web/voice-section`
- `panel:web/reflect-section`
- `panel:web/time-focus-section`
- `panel:web/slack-section`
- `panel:web/tool-approval-defaults-panel`
- `panel:web/approval-history-panel`
- `panel:web/slack-channel-policies`
- `outside:slack/app-install`
- `outside:browser/notification-permission`

## Flow SET-CAP-01: What AGI may do and when it asks

Covers: `settings:web/capabilities`, `panel:web/capabilities-section`, `panel:web/tool-approval-defaults-panel`, `panel:web/approval-history-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/capabilities`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: note which approval choice is marked and which switches are on.
- Anchors: the title "Capabilities", "Control what AGI can do in your conversations." and under it "Synced to your account".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at "Code execution and file creation" | "Cloud code execution and file creation", "Run code and create files in a sandbox that can reach only GitHub, npm and PyPI." and a switch | 15 s |
| 2 | Click the switch "Cloud code execution and file creation" | "Saving..." then "Saved" | 10 s |
| 3 | Look at "Artifacts and visualizations" | "Artifacts" ("Create apps, documents and diagrams in a side preview.") and "Inline visualizations" ("Show charts and diagrams right in the chat."). With code execution on, "Artifacts" is on, greyed, with "Required by code execution" | 5 s |
| 4 | Click the switch "Inline visualizations" | It changes side and "Saved" shows | 10 s |
| 5 | Look at "Tool access" | "Choose when tools from your connected apps load in a chat." with "Auto" ("AGI chooses for you"), "On demand" ("Load tools when needed. More steps, lower accuracy") and "Always available" ("Ready from the start. Fewer messages, better accuracy"). The part may be missing: write that | 5 s |
| 6 | Click "On demand" | It is marked and "Saved" shows | 10 s |
| 7 | Click "Auto" | It is marked | 10 s |
| 8 | Scroll to "Tool approvals" | "Default for tool actions. Per-tool choices in Connectors win." and three choices: "Ask before every action", "Run read-only actions without asking", "Run actions without asking", one of them with the small word "Default" | 10 s |
| 9 | Click "Ask before every action" | "Every connector, plugin and tool action waits for your approval, reads included." stands under it and "Saved" shows | 10 s |
| 10 | Click "Run read-only actions without asking" | It is marked and "Saved" shows | 10 s |
| 11 | Scroll to "Approval history" | "Tool requests you allowed or denied in chats, newest first." and "No tool approvals yet." or rows that start "Allowed" or "Denied" | 15 s |
| 12 | Look for "Open chat" in a row | A link "Open chat" on rows that came from a chat; none when the list is empty | 3 s |
| 13 | Scroll to the last line of the part | A sentence that starts "Running models on your own provider keys belongs to the" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Refresh | Reload | "Run read-only actions without asking" marked and the switches as left | 30 s |
| 15 | Repeated press | Rapid-click the switch "Inline visualizations" | It ends on one side, "Saved", and a reload shows the same | 15 s |
| 16 | Input limits | Not applicable: this part holds only switches and single choices, so nothing can be typed. | - | - |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Reload | Every switch and approval choice greyed out with no choice marked, "Loading account settings..." under "Tool approvals", and "Loading approval history" turning under its heading | 40 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 21 | Error | Reload | "Your saved settings could not be loaded:" with "Try again", "Your saved default could not be loaded:" with "Try again", "Approval history could not load." with "Try again", and a red line with "Try again" under "Lockdown mode"; no approval choice marked and "Lockdown mode" greyed out | 40 s |
| 22 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Error | Click the first "Try again" | "Synced to your account" and working switches | 15 s |
| 24 | Error | Click "Try again" under "Tool approvals" | The saved approval choice is marked and the choices can be pressed | 15 s |
| 25 | Error | Click "Try again" under "Lockdown mode" | The switch shows its saved side and can be pressed; the red line is gone | 15 s |
| 26 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 27 | Offline | Click the switch "Inline visualizations" | "Save failed: You appear to be offline. Check your connection." with "Try saving again", and the switch back where it was | 20 s |
| 28 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 29 | Offline | Click "Try saving again" | The line says "Saved" | 15 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 31 | Session ends mid-action | Click "Ask before every action" | "Save failed: Your session has expired. Sign in again to continue." under "Tool approvals", or the sign-in page. The old choice stays marked | 20 s |
| 32 | Session ends mid-action | Set up SIGN-IN premium | A signed-in page | 30 s |
| 33 | Session ends while idle | Open `http://localhost:3000/chat#settings/capabilities` | "Run read-only actions without asking" still marked | 20 s |
| 34 | Empty | Set up SIGN-IN new | A new account's chat page | 30 s |
| 35 | Empty | Open `http://localhost:3000/chat#settings/capabilities` | "No tool approvals yet." and neither "Newer" nor "Older" | 20 s |

### Pass

Each choice saved and said so, a failed save put the old value back or offered to try again, and the history showed only real decisions.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Sign in as `premium` and put the switches and the approval choice back as noted.

## Flow SET-CAP-02: Voice and dictation choices

Covers: `settings:web/voice`, `panel:web/voice-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/voice`, signed in as `premium`, window 1280 by 800, gate on Normal. Sound on.
- State: "Dictation" is on.
- Anchors: the heading "Voice", "Choose your voice and dictate with the microphone button.", "How voice works" and a voice name between two round arrows. No sample button shows: no voice samples are shipped yet.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | The rows "Voice" and "Language", each with one list, then "Dictation". No button to hear a sample | 10 s |
| 2 | Choose the next name in the list "Voice" | The new name stands in the list | 3 s |
| 3 | Click the left arrow ("Previous voice") | The first name again | 3 s |
| 4 | Look at "Language" | A list whose first value is "Auto-detect" | 3 s |
| 5 | Click the list beside "Language" | A list that starts with "Auto-detect", then each language in its own words | 3 s |
| 6 | Press Escape | The menu closes; "Auto-detect" stays | 3 s |
| 7 | Click the switch "Dictation" | It is off; "Microphone" and "Dictation language" are greyed out. Under "Dictation": "Speak into the message box with the microphone button." | 3 s |
| 8 | Click the switch "Dictation" | It is on | 3 s |
| 9 | Look at "Microphone" | "Used for dictation" with "System default" and the Mac's microphones. The row may be missing when the browser lists none | 5 s |
| 10 | Click the list "Dictation language" | A list of languages, each in its own words, such as "English" and "Español" | 3 s |
| 11 | Choose `Deutsch` | The list shows "Deutsch" | 3 s |
| 12 | Choose `English` in "Dictation language" | The list shows "English" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Refresh | Reload | The voice, "English" and "Dictation" on, as left | 20 s |
| 14 | Repeated press | Choose five names one after the other | The last name stands in the list; no sound starts by itself | 3 s |
| 15 | Input limits | Not applicable: this part holds arrows, a switch and lists, so nothing can be typed. | - | - |
| 16 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 17 | Loading | Reload | The part comes complete, with no jumping afterwards | 40 s |
| 18 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 19 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 20 | Error | Choose the next name in the list "Voice" | The new name: this part needs nothing from the server | 15 s |
| 21 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 23 | Offline | Choose another name in the list "Voice" | The name changes at once | 3 s |
| 24 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 26 | Session ends mid-action | Choose another name in the list "Voice" | The name changes; it is kept on this browser | 3 s |
| 27 | Session ends mid-action | Set up SIGN-IN premium | A signed-in page | 30 s |
| 28 | Empty | Open `http://localhost:3000/settings/voice` | A voice is always shown, never an empty name | 15 s |

### Pass

Each voice choice changed at once and was kept after a reload, and dictation off greyed out its two lists.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account and the window size.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, turn "Dictation" on and set the first voice.

## Flow SET-CAP-03: Choose what notifies you

Covers: `settings:web/notifications`, `panel:web/notifications-section`, `outside:browser/notification-permission`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/notifications`, signed in as `premium`, window 1280 by 800, gate on Normal. Chrome has not been asked about notifications for this address.
- State: note the value of each list.
- Anchors: the title "Notifications", a note "Browser notifications are not allowed yet." and rows "Reply ready", "Scheduled task finished", "Security alerts", "Usage" and "Agent run updates".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Under "Reply ready" the words "When a reply finishes while this tab is in the background." and under the note "Covers Reply ready, Usage and Agent run updates. Saved channels are kept; email and mobile delivery are separate." | 10 s |
| 2 | Click the list "Reply ready" | "Off" and "Browser" | 3 s |
| 3 | Choose `Off` | "Saving..." then "Saved" | 10 s |
| 4 | Click the list "Scheduled task finished" | "Off" and "Email" | 3 s |
| 5 | Choose `Email` | "Saved" at the top | 10 s |
| 6 | Click "Delivery details" under "Scheduled task finished" | "Runs continue on the server while you are away. Results remain available in Tasks." and a link "Manage tasks" | 3 s |
| 7 | Click the list "Security alerts" | "Off" and "Email", under "Always shown in-app, including quiet hours." | 3 s |
| 8 | Press Escape | The list closes | 2 s |
| 9 | Click the list "Usage" | "Off" and "Push", under "Usage-limit resets on registered browsers and mobile devices." | 3 s |
| 10 | Press Escape | The list closes | 2 s |
| 11 | Click the switch "Agent run updates" | Chrome's own question whether this site may show notifications. A person answers browser permission questions; an agent closes it | 10 s |
| 12 | Press Escape | The question is gone, the switch stays off and the note is as before | 5 s |
| 13 | Click "Delivery details" under "Agent run updates" | "Enable separately in each browser. Alerts show run status, not run output." | 3 s |
| 14 | Click "Manage tasks" | The window closes and the tasks page opens | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Refresh | Open `http://localhost:3000/settings/notifications` | "Reply ready" says "Off" and "Scheduled task finished" says "Email" | 20 s |
| 16 | Repeated press | Rapid-click the switch "Agent run updates" | One question of Chrome at most | 10 s |
| 17 | Repeated press | Press Escape | The switch is off | 5 s |
| 18 | Input limits | Not applicable: this part holds only lists and one switch, so nothing can be typed. | - | - |
| 19 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 20 | Loading | Reload | "Loading account settings..." and greyed out lists | 40 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 23 | Error | Reload | A red line with "Retry loading" and the lists greyed out | 40 s |
| 24 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 25 | Error | Click "Retry loading" | The saved values | 15 s |
| 26 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 27 | Offline | Choose `Browser` in "Reply ready" | A red line "You appear to be offline. Check your connection." with "Retry loading", and the lists greyed out | 30 s |
| 28 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 29 | Offline | Click "Retry loading" | "Reply ready" says "Off": the offline change did not happen | 15 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 31 | Session ends mid-action | Choose `Off` in "Scheduled task finished" | A red line "Your session has expired. Sign in again to continue.", or the sign-in page. Never "Saved" | 20 s |
| 32 | Session ends mid-action | Set up SIGN-IN premium | A signed-in page | 30 s |
| 33 | Empty | Set up SIGN-IN new | A new account's chat page | 30 s |
| 34 | Empty | Open `http://localhost:3000/settings/notifications` | "Reply ready" says "Browser", "Scheduled task finished" says "Email", "Security alerts" says "Email" and "Usage" says "Push" | 20 s |

### Pass

Every saved choice came back after a reload, a failed save never said "Saved", and no browser permission was given.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Sign in as `premium` and put each list back as noted.

## Flow SET-CAP-04: Quiet hours, the break reminder and the recap

Covers: `settings:web/wellbeing`, `settings:web/time-focus`, `settings:web/reflect`, `panel:web/time-focus-section`, `panel:web/reflect-section`, `dialog:web/time-focus-reminder`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/wellbeing`, signed in as `premium`, window 1280 by 800, gate on Normal. Note the time now.
- State: "Break reminder" is "Off" and quiet hours are off.
- Anchors: "Time and focus" with "Optional boundaries you choose for yourself. Reminders never lock you out of AGI." and "Saved"; under it "Reflect" with "Show Reflect".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the list "Break reminder" | "Off", "30 minutes", "1 hour", "2 hours" and "4 hours", under "Get one gentle nudge after this much visible time in AGI each day." | 10 s |
| 2 | Press Escape | The list closes | 2 s |
| 3 | Click the switch "Enable quiet hours" | It is on, under "Quiet hours" with "Hold notifications and slow down opening AGI. Approvals and failures still arrive."; the line at the top says "Unsaved changes" | 3 s |
| 4 | Look at "Days" | Seven round buttons "S", "M", "T", "W", "T", "F", "S" (read aloud from "Sunday" to "Saturday"), none chosen; "Start" 22:00, "End" 08:00 and "Times use" your time zone, "These reminders currently apply on the Website." | 3 s |
| 5 | Click "Save changes" (read aloud as "Save time and focus settings") | "Choose at least one quiet-hours day." | 3 s |
| 6 | Click the round button "Sunday" | It is filled, 1 of 7 chosen | 3 s |
| 7 | Click the round button "Monday" | It is filled, 2 of 7 chosen | 3 s |
| 8 | Click the round button "Tuesday" | It is filled, 3 of 7 chosen | 3 s |
| 9 | Click the round button "Wednesday" | It is filled, 4 of 7 chosen | 3 s |
| 10 | Click the round button "Thursday" | It is filled, 5 of 7 chosen | 3 s |
| 11 | Click the round button "Friday" | It is filled, 6 of 7 chosen | 3 s |
| 12 | Click the round button "Saturday" | It is filled, 7 of 7 chosen | 3 s |
| 13 | Type the time one hour ago in "Start" (read aloud as "Quiet hours start") | The field shows it | 5 s |
| 14 | Type the time one hour from now in "End" (read aloud as "Quiet hours end") | The field shows it | 5 s |
| 15 | Click "Save changes" | "Saving..." then a dialog "Quiet hours are active" with "You set this time aside. You can continue whenever you choose, this is a reminder, not a lock.", "Come back later" and "Continue in AGI" | 10 s |
| 16 | Click "Continue in AGI" | The dialog closes; settings say "Saved" | 3 s |
| 17 | Reload | No quiet hours dialog again in this tab | 20 s |
| 18 | Open `http://localhost:3000/settings/reflect` | "Reflect" with "Patterns in how you use AGI, without scores. Built only when you open this page.", a list "Reflect range" and "Refresh" (read aloud as "Refresh recap") | 20 s |
| 19 | Look | "Reading eligible conversation activity for this account." and then a recap, "Turn on Memory and Save memories from chats to create a recap." with "Open Personalization settings", or a message with "Try again". Write which | 60 s |
| 20 | Click the list "Reflect range" | "Past 30 days", "Past 3 months", "Past 6 months" and "Past year" | 3 s |
| 21 | Choose `Past year` | The recap is read again | 60 s |
| 22 | Look for a suggestion with a button that starts "Open" | A link "Open" followed by its title, or none when there is no recap | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Repeated press | Rapid-click "Refresh" | The button is greyed out while it reads; one recap | 60 s |
| 24 | Input limits | Open `http://localhost:3000/settings/time-focus` | "Time and focus" with the seven days filled | 20 s |
| 25 | Input limits | Clear the field "Start" | The field is empty | 3 s |
| 26 | Input limits | Click "Save changes" | "Enter both a start and an end time." | 3 s |
| 27 | Input limits | Type the value of "End" in "Start" | Both fields show the same time | 5 s |
| 28 | Input limits | Click "Save changes" | "Choose different start and end times." | 3 s |
| 29 | Refresh | Reload | The browser may warn about unsaved changes; after it the saved start time is back | 20 s |
| 30 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 31 | Loading | Reload | "Loading account settings..." and greyed out controls | 40 s |
| 32 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 33 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 34 | Error | Reload | A line "Load failed:" with the reason, and greyed out controls. There is no button to try again: the next step is a reload | 40 s |
| 35 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 36 | Error | Reload | The saved values and "Saved" | 30 s |
| 37 | Offline | Reload | The saved values | 30 s |
| 38 | Offline | Click the switch "Enable quiet hours" | It is off, "Unsaved changes" | 3 s |
| 39 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 40 | Offline | Click "Save changes" | "Save failed: You appear to be offline. Check your connection.", and the switch stays off | 20 s |
| 41 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 42 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 43 | Session ends mid-action | Click "Save changes" | "Save failed: Your session has expired. Sign in again to continue.", or the sign-in page. Never "Saved" | 20 s |
| 44 | Session ends mid-action | Set up SIGN-IN premium | A signed-in page, maybe with the quiet hours dialog | 30 s |
| 45 | Repeated press | Look | If the dialog is shown: it has "Come back later" | 5 s |
| 46 | Repeated press | Click "Come back later" | The dialog closes and you are on the home page | 10 s |
| 47 | Empty | Set up SIGN-IN new | A new account's chat page | 30 s |
| 48 | Empty | Open `http://localhost:3000/settings/reflect` | A recap with no conversations, or the line about turning Memory on. Write which | 60 s |

### Pass

Quiet hours were saved only with days and two different times, the reminder could always be passed, and nothing said "Saved" after a failure.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the time, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Sign in as `premium`, turn quiet hours off, "Break reminder" "Off", and click "Save changes".

## Flow SET-CAP-05: Slack and Help

Covers: `settings:web/slack`, `settings:web/help`, `panel:web/help-section`, `panel:web/slack-section`, `panel:web/slack-channel-policies`, `web:/slack/link`, `outside:slack/app-install`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/slack`, signed in as `premium`, window 1280 by 800, gate on Normal. No Slack keys on the local stack.
- State: no Slack account is linked.
- Anchors: the entry "Slack" marked in the list at the left, and "Help" under the list.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Slack app" with "AGI answers in Slack threads, using each person's own plan and settings." and "AGI in Slack is not set up on this service yet." | 20 s |
| 2 | Look at the cards, if shown | Three cards: "Nothing is waiting for you.", "No Slack accounts are linked yet." and "You have not added the app to a Slack workspace." No "Add to Slack" button on a stack without Slack keys | 5 s |
| 3 | Look for "Add to Slack" | Not shown. With Slack keys it opens Slack's own page: BLOCKED without a test Slack workspace | 3 s |
| 4 | Open `http://localhost:3000/slack/link` | "Connect Slack to AGI", a line that AGI answers as the app on your account, "This link is missing its code. Send AGI a message in Slack to get a new one.", a greyed out "Continue with Slack" and "Cancel" | 15 s |
| 5 | Open `http://localhost:3000/slack/link?token=nothing` | "Checking the link…" and then a message that the link could not be used, such as "This link could not be checked. Send AGI a message in Slack to get a new one." | 20 s |
| 6 | Open `http://localhost:3000/slack/link?result=denied` | "Slack was not connected", "Slack sign-in was cancelled, so nothing was connected. Open the link from Slack again." and "Open Slack settings" | 15 s |
| 7 | Click "Open Slack settings" | The settings window on "Slack" | 15 s |
| 8 | Open `http://localhost:3000/slack/link?result=linked` | "Slack account connected", "Your Slack account is connected", "Go back to Slack and send AGI a message. It answers in the thread, as the app." and "Manage in Settings". Nothing was really connected: the words come from the address | 15 s |
| 9 | Click "Manage in Settings" | "Slack" with "No Slack accounts are linked yet.", or the message of step 1 | 15 s |
| 10 | Click "Help" under the list | "Documentation, support, and service status.", your support conversations, a button "Report a bug" ("Tell us what broke and how to reproduce it."), links "Documentation", "Help center", "Contact support", "Release notes", "System status" and "Legal", and "Keyboard shortcuts" with "anywhere in chat to see the full list." | 10 s |
| 11 | Click "Report a bug" | "Share feedback" in front of Settings, with "Something is broken" marked and the "Attach diagnostics:" box ticked. On a screen with no feedback form the button opens "/support" in a new tab | 5 s |
| 12 | Press Escape | The feedback dialog closes and "Help" is still shown | 3 s |
| 13 | Click "Documentation" | A new tab titled "Documentation" | 15 s |
| 14 | Close the new tab | The "Help" part is shown | 3 s |
| 15 | Click "System status" | A new tab titled "Service status" | 15 s |
| 16 | Close the new tab | The "Help" part is shown | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Repeated press | Rapid-click "Release notes" | New tabs with the release notes, one for each press the browser counted. Write how many | 15 s |
| 18 | Repeated press | Close every new tab | The "Help" part is shown | 5 s |
| 19 | Input limits | Open `http://localhost:3000/slack/link?result=%3Cb%3Ehi` | "Connect Slack to AGI" with the missing code line; the typed words appear nowhere | 15 s |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Open `http://localhost:3000/chat#settings/slack` | A turning ring ("Loading Slack settings") before the cards | 40 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 24 | Error | Reload | A red line with "Retry" | 40 s |
| 25 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Error | Click "Retry" | The same as step 1 | 15 s |
| 27 | Offline | Click "Help" | The links | 10 s |
| 28 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 29 | Offline | Click "Contact support" | A new tab with the support page "/support": Chrome's offline setting holds only for the first tab | 15 s |
| 30 | Offline | Set up BROWSER-ONLINE | The page or window is in front | 2 s |
| 31 | Offline | Close the new tab | The "Help" part is shown | 3 s |
| 32 | Refresh | Reload | "Help" again, or "Slack" if the address still names it. Write which | 20 s |
| 33 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 34 | Session ends mid-action | Open `http://localhost:3000/slack/link?token=nothing` | "Sign in to the AGI account Slack should answer as." with "Sign in" or "create an account" | 20 s |
| 35 | Session ends mid-action | Click "Sign in" | The sign-in page | 15 s |
| 36 | Session ends mid-action | Set up SIGN-IN premium | The new chat page | 30 s |
| 37 | Session ends while idle | Open `http://localhost:3000/chat#settings/slack` | The part as in step 1 | 20 s |
| 38 | Empty | Set up SIGN-IN free | The chat page of `free` | 30 s |
| 39 | Empty | Open `http://localhost:3000/chat#settings/slack` | "AGI in Slack is not set up on this service yet." | 20 s |

### Pass

The Slack part said what it could not do, the link page connected nothing without a real link, and every help link opened its page.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the address, the account and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE and sign out of `free`.

## Needs more than this Mac

| What | Why it cannot run here |
| --- | --- |
| "Play sample" and "Stop" under a voice, "The sample could not play. Try again later." | No voice sample files are shipped |
| "Mobile push" beside "Email" under "Scheduled task finished" | Offered once AGI Mobile is released |
| "Add to Slack", "Answers in Slack are available on" the plans with "Upgrade" | Need Slack keys on the server |
| A linked Slack account or added workspace: "Approve", "Deny", "View task", "Disconnect", "Remove", "Slack workspaces you added" | Needs a test Slack workspace and keys. BLOCKED |
| Channel choices: "What AGI may do in" a channel, "Default: answers and runs tasks", "Turn it off in another channel", "Channel ID, such as C0123ABCD" | Same |
| On the link page with a real link: "Workspace answers run in", "See plans", "Continue with Slack", "Opening Slack…" | A link comes only from a message in Slack |
| "Older" and "Newer" in "Approval history" | Needs more than 20 decisions |
| The break reminder "Time for a break?" | Needs 30 minutes of the page in front. By hand: set "30 minutes" and wait |
| Allowed or blocked browser notifications: "Browser notifications are allowed.", "Browser notifications are blocked.", "How to allow", "Registered in this browser." | A person answers Chrome's permission question, then removes the permission again |
