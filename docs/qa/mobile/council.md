# Phone: ask a council, follow it and read its report

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

Council in AGI Mobile: choosing one from the Add to Chat sheet, the card while it works, messages, pause, stop, a plan or a limit that waits for you, and the report. The phone runs nothing: it asks, shows and controls. Roles, models and limits are changed on the web (`chat/council-setup.md`).

## Covers

- `panel:mobile/council-chip`
- `sheet:mobile/council-setup`
- `dialog:mobile/council-parts`
- `panel:mobile/council-working-card`
- `panel:mobile/council-run-parts`
- `sheet:mobile/council-report`
- `panel:mobile/council-done-line`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-STACK, PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND and PHONE-OFFLINE.

- **PHONE-COUNCIL.** In a new Cloud chat tap the plus ("Add to chat"), then tap "Council". The sheet "Council" opens.
- **PHONE-LOG-OUT.** Tap the menu button at the top left, tap "Settings", scroll to the end, tap "Log out", then "Log out" in the question.
- **WEB-COUNCILS.** In a browser, signed in as `lane-mobile`, do the first steps of CHAT-COUNCIL-SETUP-02 in `chat/council-setup.md` to save two councils from "Low cost": "QA phone" without any change, and "QA phone plan" with "Ask me before starting" on.
- Only a step marked **Uses usage** starts a council. A council is very high cost: with real models run it only where the run allows it, and mark it BLOCKED otherwise. With the test model it costs no money, uses the share of the test account, and ends "Finished with gaps." because the test model writes no plan and no review a council can read.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.

## Flow MOBILE-COUNCIL-01: Choose a council and turn it on for one message

Covers: `sheet:mobile/council-setup`, `dialog:mobile/council-parts`, `panel:mobile/council-chip`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat in AGI Mobile, signed in as `lane-mobile` in Cloud mode (Set up PHONE-SIGN-IN lane-mobile), phone upright, gate on Normal.
- State: run `pnpm dev:accounts reset lane-mobile`, then set up WEB-COUNCILS. The message box is empty. No step here starts a council.
- Anchors: the plus ("Add to chat"); in the sheet "Add to Chat" the line "Council" with "Very high cost" under it, below "Deep research"; in the setup the title "Council" and an x ("Close") at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the plus ("Add to chat") | The sheet, with "Council" and "Very high cost" and a small arrow at its right | 5 s |
| 2 | Tap "Council" | The sheet "Council": "Several models plan, answer, review and decide as a team. This uses much more than one reply.", then "Default Council" (selected), "Saved" with your two councils, and "Ready-made" with six | 15 s |
| 3 | Look below the choices | "Usually" with a share of your week, then "At most, then it stops", or "Up to" and "Stops at"; "Who takes part" with each role and its model; "Change roles, models and limits on the web." No amount of money | 10 s |
| 4 | Tap "Low cost" | It is selected; new figures and fewer names after a turning ring | 10 s |
| 5 | Tap "QA phone" | It is selected | 10 s |
| 6 | Tap "Use this council" | The sheet closes and "QA phone" with a pair of scales stands above the message box, with an x ("Turn off Council") | 5 s |
| 7 | Tap "QA phone" above the message box ("Set up Council, QA phone") | The sheet opens again with "QA phone" selected, and now "Turn off Council" under "Use this council" | 10 s |
| 8 | Tap "Default Council" | It is selected | 10 s |
| 9 | Tap the x ("Close") | The sheet closes and "QA phone" is still above the message box: only "Use this council" changes it | 3 s |
| 10 | Tap "QA phone" above the message box | The sheet | 10 s |
| 11 | Tap "Turn off Council" | The sheet closes and nothing stands above the message box | 3 s |
| 12 | Set up PHONE-COUNCIL | The sheet on "Default Council" | 10 s |
| 13 | Tap "Use this council" | "Council" stands above the message box | 5 s |
| 14 | Tap the x ("Turn off Council") above the message box | It is gone | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Set up PHONE-COUNCIL | A turning ring under the title, then the choices; "Use this council" is greyed out until the figures are there | 30 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Double-tap "Use this council" | The sheet closes once and one "Council" stands above the message box | 5 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED | The app comes to the sign-in screen with "Your session ended. Sign in again to continue." | 90 s |
| 20 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The app, with no council turned on | 60 s |
| 21 | Session ends mid-action | Set up PHONE-COUNCIL | The sheet | 10 s |
| 22 | Session ends mid-action | Tap "Use this council" | "Council" above the message box | 5 s |
| 23 | Session ends mid-action | Type `Not sent yet` | The words are in the box | 3 s |
| 24 | Session ends mid-action | Set up PHONE-LOG-OUT | The signed-out app; no council is turned on | 30 s |
| 25 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | No council was started and none is turned on | 60 s |
| 26 | Input limits | Set up PHONE-COUNCIL | The sheet | 10 s |
| 27 | Input limits | Tap "Use this council" | "Council" above the message box | 5 s |
| 28 | Input limits | Tap the arrow with an empty message box | Nothing can be sent; the arrow is not there | 3 s |
| 29 | Input limits | Tap the plus ("Add to chat") | The sheet | 3 s |
| 30 | Input limits | Tap "File" | The phone's file picker | 10 s |
| 31 | Input limits | Choose `notes.txt` | A card "notes.txt" beside "Council" | 15 s |
| 32 | Input limits | Type `Read this` | The words are in the box | 3 s |
| 33 | Input limits | Tap the arrow ("Send message") | A question "Council" with "Council reads the text of this chat, not attached files.", "Cancel" and "Turn off Council". Nothing is sent | 5 s |
| 34 | Input limits | Tap "Cancel" | The file, the words and "Council" are still there | 3 s |
| 35 | Empty | Set up PHONE-LOG-OUT | The signed-out app | 30 s |
| 36 | Empty | Set up PHONE-SIGN-IN free | The app, signed in as `free` | 60 s |
| 37 | Empty | Tap the plus ("Add to chat") | No line "Council": the phone leaves out what the plan does not have, and names no plan and no price | 5 s |
| 38 | Empty | Set up PHONE-LOG-OUT | The signed-out app | 30 s |
| 39 | Empty | Set up PHONE-SIGN-IN lane-mobile | The app, signed in as `lane-mobile` | 60 s |
| 40 | Empty | Tap the temporary chat icon ("Enable temporary chat") | The chat is a temporary one | 3 s |
| 41 | Empty | Tap the plus ("Add to chat") | "Council" is greyed out with "Council needs a saved chat. Turn off temporary chat." | 5 s |
| 42 | Empty | Tap "Close Add to Chat" | The sheet is gone | 3 s |
| 43 | Empty | Tap the temporary chat icon | An ordinary chat again | 3 s |
| 44 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 45 | Error | Set up PHONE-COUNCIL | "The council setup did not load." with "Try again", and no "Use this council" | 30 s |
| 46 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 47 | Error | Tap "Try again" | The choices and the figures | 15 s |
| 48 | Offline | Tap the x ("Close") | The sheet closes | 3 s |
| 49 | Offline | Set up PHONE-OFFLINE | The phone is offline | 5 s |
| 50 | Offline | Set up PHONE-COUNCIL | Words that the setup did not load or that the connection is gone, with "Try again" | 30 s |
| 51 | Offline | Set up PHONE-ONLINE | The phone is online | 10 s |
| 52 | Offline | Tap "Try again" | The choices | 15 s |
| 53 | Refresh | Tap "Use this council" | "Council" above the message box | 5 s |
| 54 | Refresh | Set up PHONE-KILL | The app is closed | 5 s |
| 55 | Refresh | Tap the AGI icon | A new chat with no council turned on | 20 s |

### Pass

A council is chosen in one sheet with its use shown first, holds for one message, and is never on by itself.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the phone, the version of the system and how long you waited.

### Reset

1. Set up GATE-NORMAL and PHONE-ONLINE, and turn off Council above the message box.
2. Keep the two saved councils for the next flow; delete them on the web afterwards.

## Flow MOBILE-COUNCIL-02: Start a council, write to it, pause it and read its report

Covers: `panel:mobile/council-working-card`, `panel:mobile/council-run-parts`, `sheet:mobile/council-report`, `panel:mobile/council-done-line`, `dialog:mobile/council-parts`, `panel:mobile/council-chip`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat in AGI Mobile, signed in as `lane-mobile` in Cloud mode, phone upright, gate on Normal.
- State: the two saved councils of WEB-COUNCILS exist and no council works in any chat. This flow takes about 25 minutes.
- Anchors: the card of the council in the place of the answer; its buttons "Follow along", "Message", "Pause" and "Stop" at the end of the card.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-COUNCIL | The sheet | 10 s |
| 2 | Tap "QA phone plan" | It is selected | 10 s |
| 3 | Tap "Use this council" | "QA phone plan" above the message box | 5 s |
| 4 | Type `QA long` | The words are in the box | 3 s |
| 5 | Tap the arrow ("Send message") | **Uses usage.** Your words, and a card "Planning" with a thin bar, "1 of 8", "Agents working now" with "Architect" and its model, and four buttons. "QA phone plan" is gone from above the box. "Share with AI providers?" may ask first; "Allow" lets it go on | 60 s |
| 6 | Wait | The card says "Review the plan" with "The plan is ready. Approve it to start the work.", the plan, "Approve and start", "Stop" and "Details" | 180 s |
| 7 | Tap "Approve and start" | "Starting…", then the card at work | 30 s |
| 8 | Tap "Follow along" | A sheet "Council" on "Agents" with the tabs "Findings", "Agents" and "Usage"; each agent with its model and "Working", "Waiting" or "Done"; at the bottom "Pause", "Finish now", "Message" and "Stop" | 10 s |
| 9 | Tap "Usage" | "Used" and "Stops at" with shares of your week, a bar "of its limit used", "New limit, % of your week" with "Raise limit", "Tokens", "By agent" and "By model" | 5 s |
| 10 | Tap "Findings" | "Plan", or "The plan, disagreements and checks appear here." | 5 s |
| 11 | Tap "Message" | The keyboard and a box "Message to the council" with "Add a fact, a limit or a correction" above it, and "Send" greyed out | 5 s |
| 12 | Type `Keep it short.` | "Send" can be tapped | 3 s |
| 13 | Tap "Send" | "Sending…", then the box is empty | 10 s |
| 14 | Tap the x ("Close") | The chat with the card | 3 s |
| 15 | Tap "Pause" on the card, and leave the "Keep going" that takes its place | "Pauses once the running work is done."; once the answers being written are finished "Council paused" with "You paused the council.", "Resume", "Stop" and "Details" | 180 s |
| 16 | Tap "Details" | The sheet with the same words and buttons above its tabs | 5 s |
| 17 | Tap "Resume" | "Resuming…", then the council goes on | 30 s |
| 18 | Tap the x ("Close") | The card at work | 3 s |
| 19 | Set up PHONE-BACKGROUND | The home screen | 5 s |
| 20 | Wait | Nothing to see: the council works in your account, not on the phone | 60 s |
| 21 | Tap the AGI icon | The card at the stage it is in now. Leaving stopped nothing | 20 s |
| 22 | Tap "Stop" on the card | A question "Stop this council?" with "Answers still being written are lost and no final answer is written. What it already used stays used.", "Keep going" and "Stop council" | 5 s |
| 23 | Tap "Keep going" | The council goes on | 3 s |
| 24 | Wait | The answer, above it "Council of 5 agents" and a time, "Finished with gaps." with a reason, "Open report" and "Continue from here" | 900 s |
| 25 | Tap "Open report" | The sheet on "Findings" with "What it could not do" and "Plan"; at the bottom only "Continue from here" | 10 s |
| 26 | Tap "Continue from here" | **Uses usage.** "Continuing…", then the council works again in the same answer | 30 s |
| 27 | Tap "Finish now" | A question "Finish now?" with "Keep going" and "Finish now" | 5 s |
| 28 | Tap "Finish now" in the question | "Finishing…", then the answer once more | 300 s |
| 29 | Tap the x ("Close") | The chat with the answer | 3 s |
| 30 | Open the same chat on the web as `lane-mobile` | The same question and the same answer, with "Open report" | 30 s |

A council that reached its limit says "Council paused" with "The council reached its limit. Raise it to go on, or finish with what is there.", then "New limit, % of your week" (or "New limit in credits"), "Raise limit" ("Raising…"), "Finish now" and "Stop". CHAT-COUNCIL-RUN-02 in `chat/council-run.md` says how to reach one; open that chat on the phone. With real models "Findings" also has "Where answers differed", "Checks" and "Sources".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up PHONE-KILL | The app is closed | 5 s |
| 32 | Loading | Tap the AGI icon | The app; the chat is in the list | 20 s |
| 33 | Loading | Tap that chat | The answer and "Open report"; "Opening the council…" only for a council at work | 20 s |
| 34 | Repeated press | Double-tap "Open report" | One sheet | 5 s |
| 35 | Repeated press | Double-tap "Continue from here" | **Uses usage.** One council goes on, in one answer | 30 s |
| 36 | Repeated press | Tap the square in the message box | The question "Stop this council?" | 5 s |
| 37 | Repeated press | Tap "Stop council" | "Stopping…" or the card for a moment, then "Council stopped." above the words "You stopped the council before it had an answer." | 60 s |
| 38 | Session ends while idle | Set up SESSION-REVOKED | The app comes to the sign-in screen | 90 s |
| 39 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The chat has its council as it was | 60 s |
| 40 | Session ends mid-action | Not applicable: a council works on the server, so the end of a session on the phone cannot lose any of it; words typed for it are thrown away on purpose when you log out. | - | - |
| 41 | Input limits | Tap "Continue from here" | **Uses usage.** The card at work | 30 s |
| 42 | Input limits | Tap "Message" on the card | The sheet with the keyboard and the box | 5 s |
| 43 | Input limits | Paste 4001 letters into "Message to the council" | The box stops at 4,000 and "Send" can be reached above the keyboard | 5 s |
| 44 | Input limits | Clear the box | "Send" is greyed out | 3 s |
| 45 | Input limits | Tap "Usage" | The figures and "New limit, % of your week" | 5 s |
| 46 | Input limits | Clear the field "New limit, % of your week" | "Raise limit" is greyed out | 3 s |
| 47 | Input limits | Type `1` | "Raise limit" stays greyed out unless the limit is under 1 percent | 3 s |
| 48 | Empty | Tap "Findings" | "The plan, disagreements and checks appear here." in the first seconds of a council, or its plan | 5 s |
| 49 | Empty | Tap the x ("Close") | The chat | 3 s |
| 50 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 51 | Error | Tap "Pause" on the card | "That did not reach the council. Try again." in red on the card | 30 s |
| 52 | Error | Wait | "Connection lost. The council keeps running." and the last stage stays | 60 s |
| 53 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 54 | Offline | Set up PHONE-OFFLINE | The phone is offline | 5 s |
| 55 | Offline | Tap "Stop" on the card | The question "Stop this council?" | 5 s |
| 56 | Offline | Tap "Stop council" | "That did not reach the council. Try again." or that the connection failed. The council is not shown as stopped | 30 s |
| 57 | Offline | Set up PHONE-ONLINE | The phone is online; within a minute the card shows the stage it is in now | 60 s |
| 58 | Refresh | Tap the menu button at the top left | The side menu | 3 s |
| 59 | Refresh | Tap the same chat | The card or the answer, as it is now | 15 s |

### Pass

One tap started one council, the phone could be left at any time, every stop or early finish asked first, and phone and web show the same answer.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the phone, the version of the system and how long you waited.

### Reset

1. Set up GATE-NORMAL and PHONE-ONLINE. Stop a council that still works with "Stop" and "Stop council".
2. Delete the chats you made, and the councils "QA phone" and "QA phone plan" on the web.
3. Run `pnpm dev:accounts reset lane-mobile`.
