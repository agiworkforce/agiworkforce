# Council: follow, steer, stop and read a council at work

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

What a chat shows from the moment a council starts: the line of work in the answer, the panel beside the chat, messages to agents, pause, stop, a plan to approve, a limit that is reached, an answer with gaps and going on from it, a start that gets no answer, a message queued behind a council and a branch. Choosing the council is in `chat/council-setup.md`.

## Covers

- `panel:web/council-activity`
- `panel:web/council-panel`
- `panel:web/council-progress-view`
- `panel:web/council-agents-view`
- `panel:web/council-findings-view`
- `panel:web/council-controls`
- `panel:web/council-message-box`
- `panel:web/council-hold-actions`
- `panel:web/council-raise-limit`

## Set up for this file

- **COUNCIL-ON** and **COUNCIL-SETUP** are in `chat/council-setup.md`, with when Council counts as released.
- **COUNCIL-OWN.** COUNCIL-SETUP, click "Customize Council", click the list at the top left ("Start from"), choose "Low cost".
- Every step that sends to a council is marked **Uses usage**. A council is very high cost: with real models run it only where the run allows it, and mark the flow BLOCKED otherwise. With the test model it costs no money and uses only the share of the test account.
- The test model writes no plan, review or check a council can read. So on the test stack every council takes the standard plan, no critic can judge, and it ends "Finished with gaps.". Steps that need a real plan, a disagreement, a check or a team say BLOCKED for the test model. `QA long` makes each answer last about 40 seconds, which leaves time to act.
- Sentences in a report that say what is missing or was not checked come from the server in English, also when the page is in another language. That is known: do not write it as a FAIL.

## Flow CHAT-COUNCIL-RUN-01: Start the default council, follow it, write to it and read its answer after a reload

Covers: `panel:web/council-activity`, `panel:web/council-panel`, `panel:web/council-progress-view`, `panel:web/council-agents-view`, `panel:web/council-controls`, `panel:web/council-message-box`, `panel:web/council-findings-view`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset premium` first. No council works in any chat. This flow takes about 20 minutes.
- Anchors: the message box with "Council" in it after COUNCIL-ON; the line of work under your message; the side panel with a tab "Council", and in it the tabs "Progress", "Agents", "Findings" and "Usage".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up COUNCIL-ON | "Council" stands in the message box | 10 s |
| 2 | Type `QA long` | The words are in the box | 2 s |
| 3 | Press Return | **Uses usage.** Your words at the right; below them "Planning" with a clock that counts, "Follow along", and "Architect" with the name of its model under it | 30 s |
| 4 | Click "Follow along" | The side panel with a tab "Council": "Planning" and the clock at its top, four tabs with "Progress" selected, and at its bottom "Pause", "Finish now", "Message" and "Stop" | 5 s |
| 5 | Look at "Stages" | Eight lines: "Plan", "Plan review", "Research and preparation", "Independent answers", "Review", "Revision", "Decision" and "Checks". One is dark with a turning mark and "0 of 1"; the others say "Later" | 5 s |
| 6 | Look at "Tasks" | "In progress" with a number, and under it "Plan the work" with the agent and its model | 5 s |
| 7 | Click "Findings" | "The plan, disagreements and checks appear here." or the plan | 3 s |
| 8 | Click "Message", bottom of the panel | A list "Send to" that reads "Everyone", a box "Message to the council" with the grey words "Add a fact, a limit or a correction", and a greyed out "Send" | 3 s |
| 9 | Type `Keep it short.` | The words are in the box and "Send" can be pressed | 2 s |
| 10 | Press Return | "Sending…" for a moment, then the box closes | 10 s |
| 11 | Click "Progress" | "Activity" holds "You to Everyone, instruction" and "Keep it short." | 5 s |
| 12 | Wait | "Answering independently" in the chat and in the panel, and under it in the chat three agents, "Independent responder 1", "2" and "3", with their models | 180 s |
| 13 | Click "Agents" | One line for each agent with its model and "Working", "Waiting" or "Done"; whoever used something has a share, such as "Under 1%" | 5 s |
| 14 | Click "Independent responder 1" | "All agents" at the top, its name and model, "Working", tokens and a share "of this council", "Pause" and "Stop", the task "Answer independently" with text that grows, and at the end "Message Independent responder 1" | 5 s |
| 15 | Click "What it was asked" | Words open that say what this agent was asked. It never opens on nothing | 3 s |
| 16 | Click "Pause" under its name | "Pauses once the running work is done." above the buttons, and "Keep going" in the place of "Pause". BLOCKED when the agent was done already | 10 s |
| 17 | Click "Keep going" under its name | The sentence is gone and "Pause" is back: the agent goes on | 10 s |
| 18 | Click the box under "Message Independent responder 1" | The cursor is in it, and there is no list "Send to": it goes to this agent only | 3 s |
| 19 | Type `Name the last line.` | The words are in the box | 2 s |
| 20 | Click "Send" | The box is empty and "You to Independent responder 1, instruction" stands under "Messages" | 10 s |
| 21 | Click "All agents" | The list of agents | 3 s |
| 22 | Click "Critic 2" | "This agent has not started yet." or, later in the run, its task | 5 s |
| 23 | Click "Stop" under its name | A question "Stop Critic 2?" that says what it is writing is lost and that "It cannot be started again.", with "Keep going" and "Stop agent" | 3 s |
| 24 | Click "Keep going" | The question closes and the agent is as before | 3 s |
| 25 | Click "Pause" under its name | "Paused" beside its name and a button "Resume" | 10 s |
| 26 | Click "Resume" | The button "Pause" is back | 10 s |
| 27 | Click "Pause", bottom of the panel, and leave the "Keep going" that takes its place | "Pausing…" for a moment, "Pauses once the running work is done.", then, once the answers being written are finished, "Paused" at the top of the panel and "Council paused" with "You paused the council.", "Details", "Resume" and "Stop council" in the chat | 180 s |
| 28 | Look at the clock at the top of the panel | It stands still | 10 s |
| 29 | Type `QA long` in the message box of the chat | The words are in the box and the round button is the arrow: a paused council leaves the chat to you | 3 s |
| 30 | Press Return | An ordinary answer with "Line 1 of 120" under the card of the council | 20 s |
| 31 | Click the square ("Stop generation") | The lines stop. No question about the council: it is paused, and this answer is not its own | 5 s |
| 32 | Click "Resume" in the chat | "Resuming…", then the line of work with its clock | 30 s |
| 33 | Reload | The same chat with "Opening the council…" for a moment, then the line of work at the stage it is in now, not from the start | 20 s |
| 34 | Wait | The words of the answer appear while "Writing the final answer" stands above them | 600 s |
| 35 | Wait | Above the answer "Council of 7 agents" and a time, "Finished with gaps." with the test model, a sentence with the reason, "Open report" and "Continue from here" | 300 s |
| 36 | Click "Open report" | The panel on "Findings": "Limits of this answer" with sentences, and "Plan" | 5 s |
| 37 | Click "Usage" | "Used" and "Stops at" with shares of your week, "of its limit used", "Tokens" with "Input", "Input from cache" and "Output", "By agent" and "By model". No amount of money | 5 s |
| 38 | Reload | The answer and "Open report" are there at once, and nothing works any more | 20 s |
| 39 | Click the x of the tab ("Close Council") if the panel is open | No panel. Write PASS when the reload closed it already | 3 s |

Only with a real plan (BLOCKED for the test model): under "Tasks" a line "Waits for:" with the tasks it needs, "team lead" beside an agent, "Shared documents" with "version 1" in an agent, and under "Findings" the parts "Where answers differed", "Checks" and "Sources". "Stands in for" and a model shows when a model could not answer.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 40 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 41 | Loading | Click "Open report" | The panel opens at once with grey shapes or with what is known, never an empty page | 30 s |
| 42 | Loading | Click "Agents" | The list | 5 s |
| 43 | Loading | Click "Architect" | Grey shapes under its name, then its task; nothing above them moves | 30 s |
| 44 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 45 | Repeated press | Open `http://localhost:3000/chat` | A new chat | 10 s |
| 46 | Repeated press | Set up COUNCIL-ON | "Council" stands in the message box | 5 s |
| 47 | Repeated press | Type `QA long` | The words are in the box | 2 s |
| 48 | Repeated press | Press Return | **Uses usage.** "Planning" with "Follow along" | 30 s |
| 49 | Repeated press | Click "Follow along" | The panel | 5 s |
| 50 | Repeated press | Double-click "Pause", bottom of the panel | "Keep going" or "Pause", as the last press left it, and a council that does what the button says | 10 s |
| 51 | Repeated press | Wait | "Council paused" in the chat | 180 s |
| 52 | Repeated press | Rapid-click "Resume" in the chat | The council goes on once; no error about a second one | 30 s |
| 53 | Repeated press | Click the plus ("Add attachments and tools") | The menu, while the council works | 5 s |
| 54 | Repeated press | Click "Council" | "Council" stands in the message box | 3 s |
| 55 | Repeated press | Type `QA short` | The words are in the box | 2 s |
| 56 | Repeated press | Press Return | "Wait for this reply to finish, then start the council." No second council starts and the words stay | 5 s |
| 57 | Session ends while idle | Set up SESSION-REVOKED | The council's line still shows, or "Connection lost. The council keeps running." | 75 s |
| 58 | Session ends while idle | Click "Pause", bottom of the panel | "That did not reach the council. Try again.", words that the session ended, or the sign-in page | 20 s |
| 59 | Session ends while idle | Set up SIGN-IN premium | The chat is in the sidebar | 30 s |
| 60 | Session ends while idle | Click that chat | The council went on without you: a later stage or its answer | 30 s |
| 61 | Session ends mid-action | Not applicable: the council works on the server, so nothing unsaved is on this page but a half-typed message, which is thrown away on purpose when you log out. | - | - |
| 62 | Input limits | Click "Open report" or "Follow along" | The panel | 5 s |
| 63 | Input limits | Click "Message", bottom of the panel | The box. BLOCKED when the council has ended: send `QA long` to a new one, which **uses usage** | 5 s |
| 64 | Input limits | Type one space | "Send" stays greyed out | 2 s |
| 65 | Input limits | Paste 4001 letters into "Message to the council" | The box stops at 4,000 | 3 s |
| 66 | Input limits | Click "Send" | The box closes. Under "Progress" the message shows three lines with "Show more" | 10 s |
| 67 | Input limits | Click "Show more" | The whole message, and "Show less" | 3 s |
| 68 | Input limits | Click "Show less" | Three lines again | 3 s |
| 69 | Input limits | Look at "Activity" after more than six messages | Six of them and "Show all" with their number. BLOCKED with fewer | 3 s |
| 70 | Empty | Look at "Tasks" in the first second of a council | "The first task has not started yet." BLOCKED when the first task was faster | 3 s |
| 71 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 72 | Error | Wait | "Connection lost. The council keeps running." under the line of work; the last stage stays | 30 s |
| 73 | Error | Click "Agents" | The list as it was known | 3 s |
| 74 | Error | Click "Architect" | "This agent’s conversation did not load." with "Try again" | 15 s |
| 75 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 76 | Error | Click "Try again" | Its task and words | 10 s |
| 77 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 78 | Offline | Click "Pause", bottom of the panel | "That did not reach the council. Try again." or that the connection failed; the council is not shown as paused | 30 s |
| 79 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 80 | Offline | Wait | "Connection lost. The council keeps running." is gone and the stage is up to date without a reload | 45 s |
| 81 | Refresh | Reload | The line of work, or the answer, as before | 20 s |
| 82 | Refresh | Switch to the second browser, signed in as `premium`, and the same chat | The same council at the same stage | 30 s |

### Pass

One press started one council, every stage was named, your words reached whom you wrote to, leaving and reloading changed nothing, and the answer stands in the same chat, under the question it belongs to.

### Fail

Take a screenshot of the whole window with the panel open, and write the step number, what you saw word for word, the account, the window size, how long you waited and the address of the chat. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Click "Stop" and then "Stop council" for a council that still works.
2. Delete the chats you made, and run `pnpm dev:accounts reset premium`.

## Flow CHAT-COUNCIL-RUN-02: Approve a plan, reach a limit, stop a council and go on from it

Covers: `panel:web/council-activity`, `panel:web/council-hold-actions`, `panel:web/council-raise-limit`, `panel:web/council-controls`, `panel:web/council-panel`, `panel:web/council-findings-view`, `panel:web/council-progress-view`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset premium` first. No council works in any chat. This flow takes about 25 minutes.
- Anchors: the card "Review the plan" or "Council paused" in the place of the answer, with its buttons at the end; the panel at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up COUNCIL-OWN | "Customize Council" with "Low cost" in the list | 10 s |
| 2 | Click the switch "Ask me before starting" | It is on | 2 s |
| 3 | Click "Use this council" | The message box says "Your Council" | 3 s |
| 4 | Type `QA long` | The words are in the box | 2 s |
| 5 | Press Return | **Uses usage.** "Planning" with a clock | 30 s |
| 6 | Wait | A card "Review the plan" with "The plan is ready. Approve it to start the work.", the plan, "The standard plan is used for this request." with the test model, "Details", "Approve and start" and "Stop council". With a real plan also "Finished when" and a list | 180 s |
| 7 | Wait | Nothing starts: the card stays and the clock stands still | 30 s |
| 8 | Click "Details" | The panel with "Paused" at its top and the same plan and button; at its bottom no "Pause" | 5 s |
| 9 | Click "Approve and start" in the card | "Starting…", then the line of work goes on | 30 s |
| 10 | Click the square in the message box ("Stop generation") | A question "Stop this council?": "Answers still being written are lost and no final answer is written. What it already used stays used.", with "Keep going" and "Stop council" | 5 s |
| 11 | Click "Keep going" | The question closes and the council goes on | 3 s |
| 12 | Click "Stop", bottom right of the panel | The same question | 5 s |
| 13 | Click "Stop council" | "Stopping…", then "Council of 5 agents", a time and "Council stopped." | 60 s |
| 14 | Click "Continue from here" in the chat | **Uses usage.** No question, because there is no answer to lose. "Continuing…", then the line of work again in the same answer; your question is not sent a second time | 30 s |
| 15 | Click "Progress" in the panel | Finished tasks are kept under "Done", and one that was carried over says "Used an earlier result, at no cost." BLOCKED when none was finished before the stop | 10 s |
| 16 | Click "Finish now", bottom of the panel | A question "Finish now?": "No new task starts, and the final answer is written from what is there. Reviews and checks still open are skipped.", with "Keep going" and "Finish now" | 5 s |
| 17 | Click "Finish now" in the question | "Finishing…", then the council writes its answer. The button is not offered once it writes it | 300 s |
| 18 | Wait | The answer, with "Finished with gaps." and "Open report" | 300 s |
| 19 | Click "Open report" | "Limits of this answer" holds "You asked the council to finish early." | 5 s |
| 20 | Click "Continue from here" in the chat | A question "Continue this council?": "The council uses more. If it reaches a new answer, that replaces the one in this chat, and this one cannot be brought back.", with "Keep this answer" and "Continue council" | 5 s |
| 21 | Click "Keep this answer" | The question closes. The answer is as it was and nothing works | 3 s |
| 22 | Click "Continue from here" in the chat | The same question | 5 s |
| 23 | Click "Continue council" | **Uses usage.** The line of work above the answer; the answer of before stays readable until a new one is decided | 30 s |
| 24 | Click "Stop", bottom right of the panel | The question "Stop this council?" | 5 s |
| 25 | Click "Stop council" | "Council stopped." and under it, unchanged, the answer of before | 60 s |
| 26 | Open `http://localhost:3000/chat` | A new chat | 10 s |
| 27 | Set up COUNCIL-OWN | "Customize Council" with "Low cost" in the list | 10 s |
| 28 | Click "Limits" | The fields | 3 s |
| 29 | Type `1` in "Maximum usage" | The lowest share the council accepts stands there when you leave the field | 3 s |
| 30 | Type `10` in "Maximum share per agent" | "10" stands there: a small share makes the council reach its limit soon | 3 s |
| 31 | Click "Use this council" | The message box says "Your Council" | 3 s |
| 32 | Type `QA long` | The words are in the box | 2 s |
| 33 | Press Return | **Uses usage.** The council starts | 30 s |
| 34 | Wait | "Council paused" with "The council reached its limit. Raise it to go on, or finish with what is there.", a field "New limit, % of your week" with a higher number in it, "Raise limit" and "Stop council". Write BLOCKED when it finishes first: the test model uses very little | 600 s |
| 35 | Clear the field "New limit, % of your week" | "Raise limit" is greyed out | 2 s |
| 36 | Type `1` | "Raise limit" stays greyed out: a limit can only be raised | 2 s |
| 37 | Clear the field "New limit, % of your week" | The field is empty | 2 s |
| 38 | Type `20` | "Raise limit" can be pressed | 2 s |
| 39 | Click "Raise limit" | "Raising…", then the council goes on, or is held once more at the new limit and says so | 60 s |
| 40 | Wait | The answer, with "Finished with gaps." and "Continue from here" | 900 s |

Other reasons a council waits, each with "Resume": your usage ran out (the sentence says when it is back; BLOCKED, or use `window-nearly-full`), and "The council is waiting for an agent you paused.", which also has "See agents". Resuming that agent there lets the council go on. An agent that used its own share says "An agent used its share of the limit. Raise the limit to go on, or finish with what is there." As `window-full-extra-usage`, where bought credits pay, the field reads "New limit in credits".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 41 | Loading | Reload | The answer at once; nothing says "Opening the council…" for longer than a moment | 20 s |
| 42 | Repeated press | Double-click "Continue from here" | The question "Continue this council?" once; nothing works yet | 5 s |
| 43 | Repeated press | Double-click "Continue council" | **Uses usage.** The council goes on once; one line of work in one answer | 30 s |
| 44 | Repeated press | Click "Follow along" | The panel | 5 s |
| 45 | Repeated press | Click "Stop", bottom right of the panel | The question "Stop this council?" | 5 s |
| 46 | Repeated press | Double-click "Stop council" | It stops once, with no error | 60 s |
| 47 | Repeated press | Look at the answer | It is the one from before the council went on | 3 s |
| 48 | Session ends while idle | Not applicable: the end of a session while a council works is in CHAT-COUNCIL-RUN-01; a held council waits on the server in the same way. | - | - |
| 49 | Session ends mid-action | Not applicable: nothing is typed here but the new limit, which is not kept when the page is left. | - | - |
| 50 | Input limits | Look at the field "New limit, % of your week" of a held council | A number of 101 or more leaves "Raise limit" greyed out. BLOCKED when no council is held | 3 s |
| 51 | Empty | Click "Open report" | The panel on "Findings" | 5 s |
| 52 | Empty | Look | "Limits of this answer" and "Plan", or "This council ended before it found anything." | 3 s |
| 53 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 54 | Error | Click "Continue from here" in the chat | The question "Continue this council?" | 5 s |
| 55 | Error | Click "Continue council" | "That did not reach the council. Try again.", the button is back and the answer is unchanged | 20 s |
| 56 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 57 | Error | Click "Continue from here" in the chat | The question "Continue this council?" | 5 s |
| 58 | Error | Click "Continue council" | **Uses usage.** The line of work | 30 s |
| 59 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 60 | Offline | Click the square in the message box ("Stop generation") | The question "Stop this council?" | 5 s |
| 61 | Offline | Click "Stop council" | "That did not reach the council. Try again." or that the connection failed. The council is not shown as stopped | 30 s |
| 62 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 63 | Refresh | Reload | The council at the stage it is in now. When it has ended meanwhile, write BLOCKED for the next two steps | 20 s |
| 64 | Refresh | Click the square in the message box ("Stop generation") | The question "Stop this council?" | 5 s |
| 65 | Refresh | Click "Stop council" | "Council stopped." | 60 s |

### Pass

Nothing was done before the plan was approved, no council was stopped or finished without a question that named what is lost, a held council used nothing, and going on asked first where there was an answer, kept that answer until a new one was decided, and kept what was finished.

### Fail

Take a screenshot of the whole window with the panel open, and write the step number, what you saw word for word, the account, the window size, how long you waited and the address of the chat. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Stop a council that still works.
2. Delete the chats you made, and run `pnpm dev:accounts reset premium`.

## Flow CHAT-COUNCIL-RUN-03: Read a finished council on a phone's width and with the keys

Covers: `panel:web/council-panel`, `panel:web/council-activity`, `panel:web/council-findings-view`, `panel:web/council-agents-view`, `panel:web/council-progress-view`

First run: to confirm

### Preconditions and visual anchors

- Start: the chat of CHAT-COUNCIL-RUN-01 with its finished council, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: the council has ended and no panel is open. No step here starts a council, so it uses nothing.
- Anchors: "Open report" above the answer; the side panel with the tab "Council".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Open report" | The panel beside the chat on "Findings" | 5 s |
| 2 | Drag the left edge of the panel ("Width of the side panel") to the left | The panel becomes wider and the chat narrower; both stay readable | 5 s |
| 3 | Click the x of the tab ("Close Council") | The panel is gone and the chat has its width back | 3 s |
| 4 | Set up PHONE-WIDTH | The page at 390 by 844; the line above the answer breaks into two and nothing is cut off | 5 s |
| 5 | Click "Open report" | The side panel over the whole width with the tab "Council" and its x ("Close Council"), "Finished with gaps" or "Finished" and the time | 5 s |
| 6 | Click "Agents" | The list; long names are shortened and nothing moves sideways | 3 s |
| 7 | Click "Independent responder 1" | Its answer, readable without moving the page sideways, and no "Pause", "Stop" or box to write in: the council is over | 5 s |
| 8 | Click "All agents" | The list | 3 s |
| 9 | Click the x of the tab ("Close Council") | The panel is gone and the chat is where it was | 3 s |
| 10 | Resize the window to 1280 by 800, without the phone view | The wide page | 5 s |
| 11 | Press Tab until "Open report" has the ring | A ring stands around it | 15 s |
| 12 | Press Return | The panel | 5 s |
| 13 | Press Tab until the tab "Findings" has the ring | The ring is on it | 15 s |
| 14 | Press Right arrow | "Usage" is selected and shown | 3 s |
| 15 | Press Left arrow | "Findings" is selected again | 3 s |
| 16 | Press Left arrow | "Agents" is selected | 3 s |
| 17 | Press Tab until "Architect" has the ring | The ring is on its line | 10 s |
| 18 | Press Return | Its task | 5 s |
| 19 | Press Tab | The ring moves to a control inside the panel, not to the top of the page | 3 s |
| 20 | Press Shift Tab until "Close Council" has the ring | The ring is on the x | 15 s |
| 21 | Press Return | The panel is gone | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 23 | Loading | Reload | The answer with "Open report" | 30 s |
| 24 | Loading | Click "Open report" | The report, or grey shapes first. Never an empty panel | 30 s |
| 25 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Repeated press | Rapid-click "Open report" | One panel | 5 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED | The chat still shows | 75 s |
| 28 | Session ends while idle | Click "Agents" | The list as it was read before | 3 s |
| 29 | Session ends while idle | Click "Critic 1" | "This agent’s conversation did not load.", words that the session ended, or the sign-in page | 20 s |
| 30 | Session ends while idle | Set up SIGN-IN premium | The chat is in the sidebar and has its answer and report | 30 s |
| 31 | Session ends mid-action | Not applicable: nothing can be typed in the report of a council that has ended. | - | - |
| 32 | Input limits | Not applicable: nothing can be typed in the report of a council that has ended. | - | - |
| 33 | Empty | Click a chat in the sidebar that never had a council | No "Open report" and no panel: it closes with the chat it belongs to | 10 s |
| 34 | Empty | Go back | The chat with the council | 10 s |
| 35 | Error | Reload | The answer | 20 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 37 | Error | Click "Open report" | The report as it was read, or "The council’s progress could not be read." with "Try again" | 20 s |
| 38 | Error | Click "Agents" | The list as it was read, or the same words | 5 s |
| 39 | Error | Click "Critic 1" | "This agent’s conversation did not load." with "Try again" | 20 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Error | Click "Try again" | Its task | 10 s |
| 42 | Offline | Set up BROWSER-OFFLINE | The page stays | 3 s |
| 43 | Offline | Click "Usage" | What was read before still shows | 3 s |
| 44 | Offline | Set up BROWSER-ONLINE | The page works again | 5 s |
| 45 | Refresh | Reload | The answer and "Open report"; the panel is closed | 20 s |

### Pass

The report can be read at both widths, reached and left with the keys alone, and shows no control for a council that is over.

### Fail

Take a screenshot of the whole window with the panel open, and write the step number, what you saw word for word, the account, the window size, how long you waited and the address of the chat. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and close Chrome's tools.
2. Delete the chat of the council when no other flow needs it.

## Flow CHAT-COUNCIL-RUN-04: Lose the start, stop during it, queue behind a council and branch from it

Covers: `panel:web/council-activity`, `panel:web/council-controls`, `panel:web/council-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset premium` first. In Settings, General, "Follow-up behavior" is "Queue". This flow takes about 25 minutes.
- Anchors: the message box with the plus ("Add attachments and tools") and, while something works, a square ("Stop generation"); the place of the answer under your last message.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA short` | The words are in the box | 2 s |
| 2 | Press Return | An ordinary answer, so that the chat is saved | 30 s |
| 3 | Click the plus ("Add attachments and tools") | The menu | 5 s |
| 4 | Click "Council" | "Council" stands in the message box | 3 s |
| 5 | Type `QA long` | The words are in the box; above it "Very high cost" and "Usually" with a share of your week | 10 s |
| 6 | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 7 | Press Return | "QA long" stands once in the transcript and under it "No answer came back, so it is not known yet whether the council started. Asking again…" The message box is empty and "Council" is gone from it | 30 s |
| 8 | Wait | The same sentence: nothing was given back and no second message appears | 15 s |
| 9 | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 10 | Wait | **Uses usage.** The page asked again by itself: "Planning" with a clock, once, under the one "QA long" | 45 s |
| 11 | Type `QA short` | The words are in the box | 2 s |
| 12 | Press Return | A row above the box: "Queued: QA short" | 3 s |
| 13 | Click "Follow along" | The panel | 5 s |
| 14 | Click "Pause", bottom of the panel | After "Pauses once the running work is done.", "Council paused" in the chat. The row "Queued: QA short" is still there | 180 s |
| 15 | Type `QA echo between` | The words are in the box | 2 s |
| 16 | Press Return | "between" as an ordinary answer. The row "Queued: QA short" waits on: it belongs behind the council | 30 s |
| 17 | Click "Resume" in the chat | The line of work with its clock | 30 s |
| 18 | Wait | The council's answer under "QA long"; only then the row goes and "QA short" is answered | 900 s |
| 19 | Click "Branch conversation from here" under the council's answer | A new chat that ends at this answer; above it "Council of 7 agents" and "Open report", and no "Continue from here" | 15 s |
| 20 | Click "Open report" | The panel with the report and no button at its bottom | 5 s |
| 21 | Go back | The first chat, where "Continue from here" stands above the same answer | 10 s |
| 22 | Open `http://localhost:3000/chat` | A new chat | 10 s |
| 23 | Set up COUNCIL-ON | "Council" stands in the message box | 5 s |
| 24 | Type `QA long` | The words are in the box | 2 s |
| 25 | Press Return | **Uses usage.** "QA long" in the transcript | 1 s |
| 26 | Click the square ("Stop generation") at once | No question: "If the council has started, it is stopped as soon as it answers." for a moment, then "Council stopped." When "Planning" was there first, the question "Stop this council?" is right: write it down | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 28 | Loading | Reload | The chat with "Council stopped."; nothing starts again | 30 s |
| 29 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Repeated press | Click the plus ("Add attachments and tools") | The menu | 5 s |
| 31 | Repeated press | Click "Council" | "Council" stands in the message box | 3 s |
| 32 | Repeated press | Type `QA long` | The words are in the box | 2 s |
| 33 | Repeated press | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 34 | Repeated press | Press Return | "No answer came back, so it is not known yet whether the council started. Asking again…" | 30 s |
| 35 | Repeated press | Rapid-click the square ("Stop generation") | "If the council has started, it is stopped as soon as it answers." once, and the arrow is back in the message box | 5 s |
| 36 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 37 | Repeated press | Wait | "QA long" and the line under it go without an error: no council had begun, and none begins. Nothing is put back in the message box | 60 s |
| 38 | Session ends while idle | Not applicable: a session that ends beside a council is in CHAT-COUNCIL-RUN-01. | - | - |
| 39 | Session ends mid-action | Not applicable: a session that ends while a council is sent is in CHAT-COUNCIL-SETUP-01. | - | - |
| 40 | Input limits | Not applicable: the limits of the message to a council are in CHAT-COUNCIL-RUN-01. | - | - |
| 41 | Empty | Click "Open report" beside "Council stopped." | "This council ended before it found anything.", or its plan | 5 s |
| 42 | Error | Not applicable: the server that fails is steps 6 to 10 of this flow. | - | - |
| 43 | Offline | Click the plus ("Add attachments and tools") | The menu | 5 s |
| 44 | Offline | Click "Council" | "Council" stands in the message box | 3 s |
| 45 | Offline | Type `QA short` | The words are in the box | 2 s |
| 46 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 47 | Offline | Press Return | "No answer came back, so it is not known yet whether the council started. Asking again…" | 60 s |
| 48 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 49 | Offline | Wait | **Uses usage.** One council, under the one "QA short" | 45 s |
| 50 | Refresh | Reload | The council at the stage it is in now, or its answer | 20 s |

### Pass

A lost start made one council and no second message, a stop pressed during a start reached it, the queued message was sent only after the council's answer, and the branch had the report without a control.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, how long you waited, how many councils the chat shows and its address. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Stop a council that still works.
2. Delete the chats you made, the branch included, and run `pnpm dev:accounts reset premium`.
