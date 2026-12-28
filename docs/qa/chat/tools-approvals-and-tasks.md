# Tools, approvals, plans, tasks and research

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

A tool that asks before it acts, the steps and files of a running task, Deep Research from question to report, and the cards for connected apps. The Tasks page and schedules have their own files.

## Covers

- `panel:web/tool-call-card`
- `panel:web/agent-activity-timeline`
- `panel:web/work-session-panel`
- `panel:web/overview-section`
- `panel:web/outputs-list`
- `panel:web/home-active-tasks`
- `panel:web/agi-work-plan-review`
- `panel:web/research-offer-card`
- `panel:web/research-asking-card`
- `panel:web/research-plan`
- `panel:web/research-activity`
- `panel:web/research-panel`
- `dialog:web/research-report-view`
- `panel:web/research-reports-gallery`
- `panel:web/connector-connect-card`
- `panel:web/connector-offer-card`
- `panel:web/background-task-rows`
- `panel:web/plugin-draft-card`

## Flow CHAT-TOOLS-01: Allow a tool once, refuse it once

Covers: `panel:web/tool-call-card`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: "Persistent memory" is on under Settings, "Personalization"; a reset account has it off. For steps 23 to 28, make one finished task first: in another chat send `Gather facts about solar power, compare it with wind power, then write a short report document and review it. QA wait.`; on the Tasks page it stands under "All" as "Ready for review". A seeded account starts on "Routine actions", which saves memories without asking, so steps 3 and 4 choose "Ask for changes".
- Anchors: "Tool approvals" in the row of the message box; the message box. When an answer says "was not offered", write the tools it lists and BLOCKED.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Routine actions", at the end of the row under the message box | A list "Tool approvals": "Ask first", "Ask for changes", "Routine actions" with a grey tick, the numbers 1 to 3, and "Applies to every chat and session on this account." | 5 s |
| 2 | Choose "Ask for changes" | The row reads "Ask for changes" | 10 s |
| 3 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words stand in the field | 2 s |
| 4 | Press Return | Where the message box was stands the question "Save a memory?" with "code word VELA", "Deny", "Allow" and a button "More answers" with "Allow for this task" and "Say what to change" in it. "Deny" and "Allow" are wholly in view without scrolling | 30 s |
| 5 | Look at the chat and at the question | The answer keeps one line "Waiting for your answer" that names no tool, with no second pair of answers; the row with the model and how AGI asks is still under the question; no "All details", and no "Expires" while more than an hour is left; no answer about the tool has come yet | 3 s |
| 6 | Look at the words between the question and the buttons | "code word VELA" | 2 s |
| 7 | Click "Allow" | The question goes, the message box is back, the tool runs, and the answer reads "The tool save_memory answered. That is all." | 30 s |
| 8 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 9 | Press Return | A new question with "Deny" and "Allow" | 30 s |
| 10 | Click "Deny" | The question goes, the step reads "Save a memory" with "Error" in red (opened: "The user denied permission to run this tool" and "Tool use denied"), and the test model still answers "The tool save_memory answered. That is all." | 30 s |
| 11 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 12 | Press Return | The question waits; do not answer it | 30 s |
| 13 | Look at the header and at the chat's line in the list | The header has no button for approvals; the line in the list says "Needs you" | 5 s |
| 14 | Press Escape | The question is still at the message box | 3 s |
| 15 | Look at the question | "Deny", "Allow" and "More answers" stay in view under the words to save | 5 s |
| 16 | Click "Allow" | The question at the message box is gone, the message box is back, and the answer goes on. The decision is listed in Settings, "Capabilities", under "Approval history" | 30 s |
| 17 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 18 | Press Return | A question; "More answers" holds "Allow for this task" | 30 s |
| 19 | Click "More answers" | A menu with "Allow for this task" and "Say what to change" | 3 s |
| 20 | Click "Allow for this task" | The question goes and the answer reads "The tool save_memory answered. That is all." | 30 s |
| 21 | Click "Ask for changes" | The list "Tool approvals" with a filled dot at "Ask for changes" | 5 s |
| 22 | Press Escape | The list closes and the row is unchanged | 3 s |
| 23 | Open `http://localhost:3000/tasks` | The list of your tasks. Steps 24 to 28 need the finished task of "State", under "All"; else write BLOCKED | 10 s |
| 24 | Click a finished task | "Re-run this task" is on the page | 10 s |
| 25 | Click "Re-run this task" | A new chat with the goal in the box and, above it, "Some tools run without asking." with "Review" (read aloud "Review approvals") and an x | 10 s |
| 26 | Click "Review" | Settings opens at "Capabilities" | 5 s |
| 27 | Press Escape | Settings closes; the notice is still there | 3 s |
| 28 | Click the x of the notice ("Dismiss automatic approval notice") | The notice is gone; nothing opens | 3 s |
| 29 | Click "New chat" | A new chat with the message box | 5 s |
| 30 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 31 | Press Return | The question "Save a memory?" stands where the message box was | 30 s |
| 32 | Resize to 1280 by 720 | "Deny" and "Allow" are wholly in view without scrolling, and the row with the model is under them | 3 s |
| 33 | Resize to the narrowest width | "Deny" and "Allow" are still wholly in view | 3 s |
| 34 | Resize to 1280 by 800 | The question fits the chat again | 3 s |
| 35 | Click "More answers" | "Say what to change" with "Sending it closes this question." | 3 s |
| 36 | Click "Say what to change" | The message box is back, and the line in the chat has a button "Answer" | 3 s |
| 37 | Type `and also` | The words are in the box; nothing is sent | 2 s |
| 38 | Click "Answer" | The question is back above the message box, which keeps your words | 5 s |
| 39 | Press Return in the message box | The question stays; your words stand above it as "Queued: and also" with a pencil ("Edit") and an x ("Remove") | 5 s |
| 40 | Click "Deny" | The call is denied, the answer ends, then "and also" is sent | 60 s |
| 41 | Wait | The second answer has ended and the box is empty | 60 s |
| 42 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 43 | Press Return | The question is there | 30 s |
| 44 | Press Return | Nothing is answered: the question stays | 5 s |
| 45 | Press the down arrow | No other chat opens: the keys reach the question, and arrows, Page Up, Page Down and Space scroll a long change | 5 s |
| 46 | Set up SECOND-TAB | A second tab with your chats | 10 s |
| 47 | Open the same chat in the second tab | The same question stands there | 10 s |
| 48 | Click "Allow" in the second tab | The question goes in the second tab | 30 s |
| 49 | Switch to the first tab | The question is gone there too and the answer goes on | 30 s |

When a turn asks more than once, the questions come one after the other and each says which it is, such as "Question 1 of 2". Long text scrolls inside the question and its answers stay under it. An empty message box gives its place to the question; one with words, a file or a word still being composed stays below it. A message sent while the question is open waits in line until the run after the answer ends. A request whose time runs out leaves by itself, the message box is back, and the chat says "Did not run:" and "This request expired. Ask again to run it."; it no longer counts at "Approvals" or in the list of chats. An answer given in a second window or on a phone takes the question away here too. A question for a tool that can destroy data also says "This tool can change or delete data, and its effect may not be reversible." A connector's tool also offers "Allow in this chat" and "Always allow", each asked twice when it can destroy data, with "Conversation approvals last until you delete this chat or reset the tool in Settings, Connectors for this workspace." A built-in tool such as "Save a memory" offers neither. "Show in conversation" in the list of approvals closes the list, scrolls to the message with the card and outlines it for a moment. In other places the card says "This tool requires approval before execution.", "Running on this device. Approve it if your desktop asks.", "Allow", "Cancel", "Resend" after "This approval request expired or is no longer active.", and code has "Copy code" ("Code copied") and "Copy" ("Copied").

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 50 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 51 | Loading | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 52 | Loading | Press Return | The question comes after the server answers; before that there is no "Allow" to press | 40 s |
| 53 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 30 s |
| 54 | Repeated press | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 55 | Repeated press | Press Return | "Allow" is on the question | 30 s |
| 56 | Repeated press | Rapid-click "Allow" | The question goes at the first press that counts (presses in its first half second are ignored); one sentence "The tool save_memory answered. That is all." and one numbered line in Terminal 1 for it | 30 s |
| 57 | Session ends while idle | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 58 | Session ends while idle | Press Return | "Allow" is on the question | 30 s |
| 59 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 60 | Session ends while idle | Wait 70 seconds | The sign-in page still stands | 75 s |
| 61 | Session ends while idle | Look | No "Allow" is left to press, and Terminal 1 has no new numbered line: the tool did not run | 5 s |
| 62 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name; in the chat of step 57 the question is still there | 20 s |
| 63 | Session ends mid-action | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 64 | Session ends mid-action | Press Return | "Allow" is on the question | 30 s |
| 65 | Session ends mid-action | Set up SESSION-END | Within a few seconds your chat and name are gone from the first tab | 20 s |
| 66 | Session ends mid-action | Open `http://localhost:3000/chat` | No chat of yours is shown: the sign-in page or the guest chat | 15 s |
| 67 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 68 | Input limits | Type `QA tool save_memory {"fact":"<b>😀 سلام"}` | The words are in the box | 2 s |
| 69 | Input limits | Press Return | The question "Save a memory?" | 30 s |
| 70 | Input limits | Look at the words to save | The characters show as text, not as bold | 30 s |
| 71 | Empty | Open a new chat | The header has two buttons at the right, "Temporary chat" and "Open side panel" | 5 s |
| 72 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 20 s |
| 73 | Error | Click "Allow" on a pending question | "The network gate answered instead of the server.", the question is back with "Allow", and with it "Your answer was not sent. Try again." | 20 s |
| 74 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 10 s |
| 75 | Offline | Click "Deny" | The question stays, with "Allow" and "Deny" to press again, and says "Your answer was not sent. Try again." | 10 s |
| 76 | Offline | Set up BROWSER-ONLINE | The list in Chrome's Network tab says "No throttling" | 30 s |
| 77 | Offline | Reload | The question is still there with "Allow" and "Deny" | 30 s |
| 78 | Offline | Click "Deny" | The question goes and the step reads "Save a memory" with "Error" | 30 s |
| 79 | Refresh | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 80 | Refresh | Press Return | The question is there | 30 s |
| 81 | Refresh | Reload | The question is there again, not run | 20 s |

### Pass

No tool ran without the press that allowed it, each press counted once, and a refusal ran nothing.

### Fail

Take a screenshot with the question, and write the step number, the tool, the words on screen and the numbered lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and set "Tool approvals" back to "Auto".
2. Delete the saved memories, delete the chats and reset `premium`.

## Flow CHAT-TOOLS-02: Watch a task: steps, side panel, outputs and active tasks

Covers: `panel:web/agent-activity-timeline`, `panel:web/work-session-panel`, `panel:web/overview-section`, `panel:web/outputs-list`, `panel:web/home-active-tasks`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, gate on Normal. Web search or a tool must be offered; else BLOCKED.
- State: tool approvals on "Ask for changes" (flow 1, steps 1 and 2 of that flow); no running tasks.
- Anchors: the button with lines at the top right of a chat (tip "Overview"); step rows above an answer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA tool save_memory {"fact":"x"}` | The words are in the box | 2 s |
| 2 | Press Return | The question "Save a memory?" where the message box was | 30 s |
| 3 | Click "Allow" | A line such as "Worked for" a time with steps; a header such as "Show agent activity" or "Agent activity: …" | 30 s |
| 4 | Click that line | The steps open; more show with "Show more" or "Show … earlier steps"; a search step says "Found …" | 3 s |
| 5 | Click a step that has a picture ("Open …") | The picture large | 3 s |
| 6 | Type `QA tool save_memory {"fact":"y"}` | The words are in the box | 2 s |
| 7 | Press Return | The question "Save a memory?" where the message box was | 30 s |
| 8 | Click "Deny" | The question goes and the step reads "Save a memory" with "Error" | 30 s |
| 9 | Click "Overview" at the top right | A column or a card: "Progress", where nothing still runs after the refusal ("Running Save Memory" is FAIL), and "About this chat" with "Created", "Last used", "Model", "Messages" | 5 s |
| 10 | Look at the overview of a chat that used tools | The sections "Files made", "Sources", "Side chats", "Connections" and "Progress", each only when it has something; "Progress" starts folded to one line such as "4 of 4 steps". Drag a heading to move its section, or press Option and an arrow key on it | 5 s |
| 11 | Click the heading "Progress" | It opens to the steps, with "Knowledge recalled" when a memory was read; a second press folds it, and the choice stays after a reload. In the Mac and Windows app "About this chat" ends with "Open in a window of its own", in that window "Move back to the main window" | 3 s |
| 12 | Click "Overview" again | The overview is gone | 2 s |
| 13 | Click a file under "Files made" | It opens as a tab of the side panel; "Download" shows on the line under the mouse | 5 s |
| 14 | Open `http://localhost:3000/chat` while a task runs | Under the box up to three rows "Continue:" with the name of the work, or one line with "Retry" when they could not load | 10 s |
| 15 | Click one of these rows | The chat with that work opens | 5 s |
| 16 | Open `http://localhost:3000/chat` again when the work is finished | The row is gone | 10 s |

In AGI Desktop the panel also has "Add working folder" and "Attach from local folder". BLOCKED in a browser.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 18 | Loading | Click the panel icon at the top right | Grey places or a ring, then the figures; no zeros that later change | 30 s |
| 19 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 20 | Repeated press | Rapid-click the panel icon | The panel ends open or closed; one panel only | 3 s |
| 21 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 22 | Session ends mid-action | Wait 70 seconds | The sign-in page still stands | 75 s |
| 23 | Session ends while idle | Look | No chat, no panel and no panel icon | 5 s |
| 24 | Session ends mid-action | Reload | The sign-in page again, or a page headed "Your session expired." with "Sign in again". Write which | 15 s |
| 25 | Session ends mid-action | Set up SIGN-IN premium | The chat with the same steps | 15 s |
| 26 | Input limits | Type `QA tool save_memory {"fact":"<b>😀"}` | The words are in the box | 2 s |
| 27 | Input limits | Press Return | A question that asks before the tool runs | 30 s |
| 28 | Input limits | Click "Allow" | The step shows the text, not a picture or bold | 30 s |
| 29 | Empty | Open a new chat | The page or window is in front and has loaded | 5 s |
| 30 | Empty | Look for the panel | "Steps appear here once the session plans its work" or no panel at all | 5 s |
| 31 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 20 s |
| 32 | Error | Reload the home page | "Could not load your active tasks." with "Retry" when you have a task, and it comes back once the server answers. Only an account without tasks shows no such line | 20 s |
| 33 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 15 s |
| 34 | Offline | Click a "Download" | The file downloads: it is made from what the page holds | 15 s |
| 35 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 36 | Offline | Click it again | The file downloads again | 15 s |
| 37 | Refresh | Reload during a step | The steps and the files are still there | 20 s |

### Pass

The panel and lines showed only what the task did, and clearing could be undone.

### Fail

Take a screenshot with the panel open, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL. Delete the chats, saved memories and downloaded files, and reset `premium`.

## Flow CHAT-TOOLS-03: Deep Research from question to report

Covers: `panel:web/research-offer-card`, `panel:web/research-asking-card`, `panel:web/research-plan`, `panel:web/research-activity`, `panel:web/research-panel`, `dialog:web/research-report-view`, `panel:web/research-reports-gallery`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: the test model writes the research plan, and asks its two questions when your own question holds `QA question`. Its run ends in about 2 seconds: at step 6 also type `QA wait` into the first step of the plan, so each round takes 10 seconds. Searching needs web search on this stack, or every step is BLOCKED ("search is not configured").
- Anchors: "Deep Research" in the plus menu; a "Research" panel button ("Research sources").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA question Compare solar and wind power across many sources` | The words are in the box | 5 s |
| 2 | Press Return | An answer; under it "This could use a deeper look across many sources." with "Run Deep Research". The server chooses the questions that get this line; on Free without credits and in Lockdown mode no answer has it. When it does not show, write that down and start from the plus ("Add attachments and tools"), "Deep Research", with the same words | 30 s |
| 3 | Click "Run Deep Research" | Your question is sent as a Deep Research run, and the line under the first answer is gone, also after a reload | 10 s |
| 4 | Wait | "A few details before I search" with "Which colour do you want?" and "How many do you want?", their choices, "Other", "Continue" and "Skip" with a countdown that presses it at zero | 60 s |
| 5 | Click "Skip" | "Planning research", then the plan, titled with the topic, with "Read the first page", "Read the second page", "Compare both pages" and "Start research" ("Start") with a countdown; untouched, it starts by itself in the page that asked for it, and nowhere else | 120 s |
| 6 | Click "Edit" | "Add a step" is on screen | 2 s |
| 7 | Click "Add a step" | An empty numbered step appears | 3 s |
| 8 | Click the x on that step ("Remove this step") | The step is gone; with no step left "Add at least one step, or cancel." | 3 s |
| 9 | Look at the options | "Deliverable" with "Executive summary", "Full report"; "Format" with "Prose", "Prose with comparison tables", "Bullet brief"; "Done when it has at least"; "Stop once a round of searching stops finding anything new"; "Save the finished report to my library" | 3 s |
| 10 | Choose `Only this site` in the list "Add a source" ("What kind of source to add"), under the plan | A field "Site to add" with grey words "nature.com, who.int"; "Never this site", "My files", "Connected app" are the other kinds ("Which connected app to read from", "Choose an app") | 3 s |
| 11 | Type `example.com` in "Site to add" | The words stand in the field | 2 s |
| 12 | Click "Add" | A chip with an x ("Remove example.com from this research run") | 5 s |
| 13 | Click the x of the chip | The chip is gone; a run held to one site ends at once on this stack with "No web search was available on this route" | 3 s |
| 14 | Click "Start" | "Searching the web", then "Writing report"; the running card has "Steer" and "Pause" ("Pause this research after the current step"); with "My files" added as a source a step "Search your files", and under it "Nothing matched in your files that are ready to search" or "Your files could not be searched" when none was read; a search that failed says "The search failed, so this was not researched" | 120 s |
| 15 | Type `focus on prices` in "Guidance for the rest of this research", which "Steer" opens | The words stand in the field | 2 s |
| 16 | Click "Send" | "Sending…", then "Your guidance is applied when the current step finishes…", a step "Your guidance" | 20 s |
| 17 | Click "Pause", which is greyed out until the guidance has been taken up | "Pausing…" then "Research paused" with "Resume" ("Resume this research from where it stopped") | 60 s |
| 18 | Click "Resume" | "Resuming…", then searching again | 30 s |
| 19 | Wait until "Research complete" | A card for the report | 600 s |
| 20 | Click the report | A view with "Sources", "Contents", and buttons "Run again", "Open as artifact", "Save to library", "Save to project", "Download", "Full screen", "Close" | 10 s |
| 21 | Click "Download" | "Markdown" is on screen | 2 s |
| 22 | Click "Markdown" | A file of the report in Downloads ("Export report as Markdown" is its spoken name) | 30 s |
| 23 | Click "Save to library" | "Saving…", then "In your library" and "Saved to your library. It is a file of its own now…" | 15 s |
| 24 | Click "Full screen" | "Exit full screen" is on screen | 2 s |
| 25 | Click "Exit full screen" | Full, then as before | 3 s |
| 26 | Type a question in "Ask a follow-up about this report" | The words stand in the field | 2 s |
| 27 | Click "Open side panel" | The start page of the panel with "Research reports" | 5 s |
| 28 | Press Return | Your message shows your question and nothing else; the answer goes by the report. The report or an instruction in your message is FAIL | 15 s |
| 29 | Click "Research reports" | A tab "Research" with "Activity", "Sources", "Report" and "Library"; under "Sources" memories with "Manage memory" | 5 s |
| 30 | Click "Library" | The bare list of saved reports of all your chats ("Deep Research runs are saved here across all of your chats" when there are none); a paused one says "paused"; "Load older reports" ("Loading…"). "All reports" is the way back inside an opened report | 10 s |

A run that stops says "Research failed" with "Retry" ("Retry this research run", "Retrying…"), "Research stopped", "Plan not started" or "Plan cancelled" with "Start again". A run you stop yourself says "Research stopped" with "Resume", also after a reload and in another tab, and its open steps say "Not run"; "Research failed" there is FAIL. A plan you cancel is cancelled after a reload, in every tab and on the phone, and costs nothing more; one that was started or cancelled in another tab says so when you press "Start" ("This research plan was cancelled, so it was not started. To research it after all, send your question again, or reload or update the app and start the plan again." or "This research plan was already started or replaced"). "Cancel" on a plan whose research was started elsewhere is refused with "This research plan was already started or replaced." "Retry", "Resume" and "Start again" always work, on the web and on the phone, also when the plan stands beside its research. A plan that is read back, after a reload or in another tab, waits for you without a countdown. When a limit or the network refuses "Retry", "Resume" or a plan's start, the earlier research stays in the chat with the same button. "Retry" and "Resume" search every planned question that was not answered, those the run never reached included. A missing permission shows "Enable". After a run you can "Send as new message". The report may list "Gaps", "Planned questions" as "Answered" or "Not answered". "Deep research: " and the question names it.

The asking card's own field is read aloud "Your answer", a plan step "Research step 2" (its number), and "Download" offers "Markdown", "PDF" and "Word". More names on these controls: "Pausing after the current step", "Add a focus, a question or a source to cover", "Guidance for the rest of this research, optional", "Add guidance for the rest of the research (optional)", "Run this research again for current sources", "Turn this report into an artifact", "Save this report to your library", "Read report full screen", "Close research report".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 32 | Loading | Open a saved report | A ring, then the report; the panel says nothing is empty before it has loaded | 30 s |
| 33 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 30 s |
| 34 | Repeated press | Rapid-click "Start" on a plan | One run starts | 30 s |
| 35 | Refresh | Set up SECOND-TAB | The chat page opens in the second tab | 10 s |
| 36 | Refresh | Type `QA question Compare solar and wind power across many sources` in a new chat of the first tab | The words are in the box | 5 s |
| 37 | Refresh | Press Return | An answer with "Run Deep Research" under it | 30 s |
| 38 | Refresh | Click "Run Deep Research" | "A few details before I search" | 60 s |
| 39 | Refresh | Click "Skip" | The plan with a countdown | 120 s |
| 40 | Refresh | Open the same chat in the second tab | The same plan with "Edit", "Cancel" and "Start", without a countdown | 15 s |
| 41 | Refresh | Click "Cancel" in the first tab | "Plan cancelled" with "Start again" | 5 s |
| 42 | Refresh | Click "Start" in the second tab | "This research plan was cancelled, so it was not started. To research it after all…", then "Plan cancelled" there too; when it already says so without the click, that is right | 15 s |
| 43 | Refresh | Reload the first tab | "Plan cancelled" with "Start again" | 15 s |
| 44 | Refresh | Wait | Nothing starts by itself in either tab | 60 s |
| 45 | Session ends while idle | Click "Edit" on a shown plan | The steps can be typed in, and the plan no longer starts by itself | 5 s |
| 46 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 47 | Session ends while idle | Look | No plan and no "Start" to press; no run has started | 5 s |
| 48 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 49 | Session ends mid-action | Click the plus ("Add attachments and tools") | "Deep Research" is in the menu | 2 s |
| 50 | Session ends mid-action | Click "Deep Research" | "Deep Research" stands in the message box | 2 s |
| 51 | Session ends mid-action | Type `Compare solar and wind power` | The words are in the box | 2 s |
| 52 | Session ends mid-action | Press Return | "Planning research" shows | 30 s |
| 53 | Session ends mid-action | Set up SESSION-END | The page shows the session ended | 30 s |
| 54 | Session ends mid-action | Set up SIGN-IN premium | The run is there with its steps so far or a line that it stopped; there is one run only. Write which | 60 s |
| 55 | Input limits | Type `<b>😀 سلام` as guidance | The words stand in the field | 2 s |
| 56 | Input limits | Click "Send" | It shows as typed in "Your guidance" | 20 s |
| 57 | Input limits | Clear every step of a plan | "Add at least one step, or cancel." and "Start" is greyed out | 3 s |
| 58 | Empty | Open the panel in a chat without research | "No sources yet" and "No saved report yet" with their sentences | 5 s |
| 59 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 20 s |
| 60 | Error | Click "Library" | "Could not load reports (503)" with a way to retry | 20 s |
| 61 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 62 | Error | Click "Save to library" | "In your library" | 15 s |
| 63 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 30 s |
| 64 | Offline | Click "Download" | A Markdown file is made in the browser, so it downloads even offline. A failure says "Could not reach the server." or "Export failed" | 30 s |
| 65 | Offline | Set up GATE-NORMAL | The download works | 15 s |
| 66 | Refresh | Reload during a run | The run card is back with its steps so far, "Steer" and "Pause", and at the end it says "Research complete" without a second reload | 30 s |
| 67 | Refresh | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 68 | Refresh | Type `QA question Compare solar and wind power across many sources` in a new chat | The words are in the box | 5 s |
| 69 | Refresh | Press Return | The answer begins | 30 s |
| 70 | Refresh | Reload before the answer ends | The answer goes on to its end, and under it stands "This could use a deeper look across many sources." with "Run Deep Research". BLOCKED when the answer had ended before the reload | 60 s |
| 71 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 72 | Refresh | Type `QA echo thanks` in the same chat | The words are in the box | 2 s |
| 73 | Refresh | Press Return | An answer without the line about a deeper look; the line under the answer before it stays | 20 s |

### Pass

One question made one plan and one run, the report named its sources, and nothing ran after you paused or cancelled.

### Fail

Take a screenshot, and write the step number, the run's state words and how long it took.

### Reset

1. Set up GATE-NORMAL. Delete saved report files, the chats, and reset `premium`.

## Flow CHAT-TOOLS-04: Connected apps, background tasks, plans to approve and drafts

Covers: `panel:web/connector-connect-card`, `panel:web/connector-offer-card`, `panel:web/background-task-rows`, `panel:web/agi-work-plan-review`, `panel:web/plugin-draft-card`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`. Connected apps do not work on the test stack: steps 2 to 14 are BLOCKED there.
- State: a connector is needed by a request and is not connected.
- Anchors: the card under your message.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type a request that needs a mail app | The words are in the box | 5 s |
| 2 | Press Return | A card "Needs" the app "to continue" (or "Needs one of these apps to continue") with "Connect", "Not now"; "Coming soon" or "Upgrade" where it applies | 30 s |
| 3 | Click "Not now" | The card goes and the answer says what it could not do | 10 s |
| 4 | Type the same request again | The words are in the box | 5 s |
| 5 | Press Return | The card with "Connect" | 30 s |
| 6 | Click "Connect" | "Connecting…", then the app's sign-in page. Stop there | 10 s |
| 7 | Type a request for an app whose connection expired | The words are in the box | 5 s |
| 8 | Press Return | "Reconnect" the app, the sentence that the authorization expired or was revoked, "This will request" the permissions, "Retry this turn", "After connecting, run this turn again." | 30 s |
| 9 | Type a request that starts a long connector job | The words are in the box | 5 s |
| 10 | Press Return | A row "Background tasks" with "Checking status" and "Cancel" | 30 s |
| 11 | Click "Cancel" | A dialog "Cancel this background task?" with "Cancel task" and "Keep running" | 2 s |
| 12 | Click "Keep running" | The dialog closes and the task still runs | 2 s |
| 13 | Click "Cancel" | The dialog "Cancel this background task?" again | 2 s |
| 14 | Click "Cancel task" | The dialog closes and the task is cancelled. In a chat whose task ended weeks ago the row says "Status no longer kept", with no spinner and no "Cancel" | 10 s |
| 15 | Type a task for the agent to run | The words are in the box | 5 s |
| 16 | Press Return | No "Plan" card asks before the work starts: the web app starts at once. "Plan" with "Edit any step before the task starts…", "Add a step", "Remove this step", "Start task" and "Cancel" comes only for a task another program sent with plan review; BLOCKED. After a failed step: "Retry from this step" | 60 s |
| 17 | Type `QA tool draft_plugin {"name":"qa-one","description":"Greets people","skills":[{"name":"qa-one-skill","description":"Says hello when asked","instructions":"Say hello politely."}]}` | The words are in the box | 5 s |
| 18 | Press Return | A card "Plugin draft": "Not saved yet. Nothing changes until you save it.", "Instructions for" each skill, "Save plugin", "Save as a skill", "Open" | 60 s |
| 19 | Click "Save plugin" | "Saved as a plugin. Its skills are on in your chats." | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 21 | Loading | Open a chat with a draft card | "Loading the draft", then the card | 30 s |
| 22 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 23 | Repeated press | Rapid-click "Save as a skill" | One skill is made, "Saving" once | 15 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 25 | Session ends while idle | Look | No draft card and no "Save plugin" | 3 s |
| 26 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name; in the chat a draft you had not saved still says "Not saved yet. Nothing changes until you save it." | 15 s |
| 27 | Session ends mid-action | Look at the plan card | "Plan" with its steps and "Start task". BLOCKED unless such a card exists (step 16) | 5 s |
| 28 | Session ends mid-action | Set up SESSION-END | The session ended is shown | 15 s |
| 29 | Session ends mid-action | Set up SIGN-IN premium | The plan with its first wording: a change you had not sent with "Start task" is kept only on screen | 15 s |
| 30 | Input limits | Type `<b>😀` as a new step | It shows as typed | 3 s |
| 31 | Empty | Click "Remove this step" on every step of a plan | "Add at least one step, or cancel." | 5 s |
| 32 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 20 s |
| 33 | Error | Open an unsaved draft | "This draft could not be loaded. Ask for it again to see it." or the save error | 20 s |
| 34 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 15 s |
| 35 | Offline | Click "Cancel task" | "The task was not cancelled. Try again." | 15 s |
| 36 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 37 | Offline | Click "Cancel task" | The task is cancelled | 15 s |
| 38 | Refresh | Reload | Cards and drafts are back as they were | 15 s |
| 39 | Refresh | Open `http://localhost:3000/settings/plugins` | Settings on "Plugins" | 20 s |
| 40 | Refresh | Click "Skills" | The list of skills, with the one saved in step 23; a loading sign that stays is FAIL | 20 s |

### Pass

Nothing was connected, cancelled or saved without your press, and each said what it did.

### Fail

Take a screenshot of the card, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL. Delete the plugin or skill made, the chats, and reset `premium`.
