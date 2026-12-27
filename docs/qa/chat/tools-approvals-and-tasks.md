# Tools, approvals, plans, tasks and research

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

A tool that asks before it acts, the steps and files of a running task, Deep Research from question to report, and the cards for connected apps. The Tasks page and schedules have their own files.

## Covers

- `panel:web/tool-approval-card`
- `menu:web/approval-inbox`
- `panel:web/agi-work-autonomy-notice`
- `panel:web/tool-call-card`
- `panel:web/agent-activity-timeline`
- `panel:web/work-session-panel`
- `menu:web/outputs-popover`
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

Covers: `panel:web/tool-approval-card`, `menu:web/approval-inbox`, `panel:web/agi-work-autonomy-notice`, `panel:web/tool-call-card`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: "Persistent memory" is on under Settings, "Personalization"; a reset account has it off. For steps 22 to 27, make one finished task first: in another chat send `Gather facts about solar power, compare it with wind power, then write a short report document and review it. QA wait.`; on the Tasks page it stands under "All" as "Ready for review". A seeded account starts on "Tool approvals: Auto", which saves memories without asking, so steps 3 and 4 choose "Ask for changes".
- Anchors: "Tool approvals" in the row of the message box; the message box. When an answer says "was not offered", write the tools it lists and BLOCKED.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Tool approvals: Auto" | A list "Tool approvals": "Ask", "Ask for changes", "Auto" with a filled dot, and "Applies to every chat and session on this account." | 5 s |
| 2 | Choose "Ask for changes" | The row reads "Tool approvals: Ask for changes" | 10 s |
| 3 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words stand in the field | 2 s |
| 4 | Press Return | A card "Save a memory" with "Medium risk", "Your approval level asks before this action.", "code word VELA", "Allow once", "Allow for this task", "Deny" and "Expires" with a date and time | 30 s |
| 5 | Look at the card | "Raw JSON" is closed; no answer about the tool has come yet | 3 s |
| 6 | Click "Raw JSON" | The words "code word VELA" | 2 s |
| 7 | Click "Allow once" | The card goes, the tool runs, and the answer reads "The tool save_memory answered. That is all." | 30 s |
| 8 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 9 | Press Return | A new card with "Allow once" and "Deny" | 30 s |
| 10 | Click "Deny" | The card goes, the step reads "Save a memory" with "Error" in red (opened: "The user denied permission to run this tool" and "Tool use denied"), and the test model still answers "The tool save_memory answered. That is all." | 30 s |
| 11 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 12 | Press Return | The card waits; do not answer it | 30 s |
| 13 | Click the approvals button in the header ("Approvals (1 pending)") | A list "Approvals" with "1 tool request needs your review.", "Save a memory", "save_memory", "Medium risk", a field with grey words "Add guidance to steer the run (optional)", "Deny", "Approve" and "Show in conversation" | 5 s |
| 14 | Press Escape | The list closes and the card is still pending | 3 s |
| 15 | Click "Approvals" in the header | The list with "Approve" | 5 s |
| 16 | Click "Approve" | The list says "No tools are waiting for a decision." and the answer goes on | 30 s |
| 17 | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 18 | Press Return | A card with "Allow for this task" | 30 s |
| 19 | Click "Allow for this task" | The card goes and the answer reads "The tool save_memory answered. That is all." | 30 s |
| 20 | Click "Tool approvals: Ask for changes" | The list "Tool approvals" with a filled dot at "Ask for changes" | 5 s |
| 21 | Press Escape | The list closes and the row is unchanged | 3 s |
| 22 | Open `http://localhost:3000/tasks` | The list of your tasks. Steps 23 to 27 need the finished task of "State", under "All"; else write BLOCKED | 10 s |
| 23 | Click a finished task | "Re-run this task" is on the page | 10 s |
| 24 | Click "Re-run this task" | A new chat with the goal in the box and, above it, "Some tools run without asking." with "Review" (read aloud "Review approvals") and an x | 10 s |
| 25 | Click "Review" | Settings opens at "Capabilities" | 5 s |
| 26 | Press Escape | Settings closes; the notice is still there | 3 s |
| 27 | Click the x of the notice ("Dismiss automatic approval notice") | The notice is gone; nothing opens | 3 s |

A card for a tool that can destroy data also says "This tool can change or delete data, and its effect may not be reversible." A connector's tool also offers "Allow for this chat" and "Always allow", each asked twice when it can destroy data, with "Conversation approvals last until you delete this chat or reset the tool in Settings, Connectors for this workspace." A built-in tool such as "Save a memory" offers neither. "Show in conversation" in the list of approvals closes the list, scrolls to the message with the card and outlines it for a moment. In other places the card says "This tool requires approval before execution.", "Running on this device. Approve it if your desktop asks.", "Allow", "Cancel", "Resend" after "This approval request expired or is no longer active.", and code has "Copy code" ("Code copied") and "Copy" ("Copied").

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 29 | Loading | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 30 | Loading | Press Return | The card comes after the server answers; before that there is no "Allow once" to press | 40 s |
| 31 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 30 s |
| 32 | Repeated press | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 33 | Repeated press | Press Return | "Allow once" is on the card | 30 s |
| 34 | Repeated press | Rapid-click "Allow once" | The card goes at the first press; one sentence "The tool save_memory answered. That is all." and one numbered line in Terminal 1 for it | 30 s |
| 35 | Session ends while idle | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 36 | Session ends while idle | Press Return | "Allow once" is on the card | 30 s |
| 37 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 38 | Session ends while idle | Wait 70 seconds | The sign-in page still stands | 75 s |
| 39 | Session ends while idle | Look | No "Allow once" is left to press, and Terminal 1 has no new numbered line: the tool did not run | 5 s |
| 40 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name; in the chat of step 35 the card is still pending | 20 s |
| 41 | Session ends mid-action | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 42 | Session ends mid-action | Press Return | "Allow once" is on the card | 30 s |
| 43 | Session ends mid-action | Set up SESSION-END | Within a few seconds your chat and name are gone from the first tab | 20 s |
| 44 | Session ends mid-action | Open `http://localhost:3000/chat` | No chat of yours is shown: the sign-in page or the guest chat | 15 s |
| 45 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 46 | Input limits | Type `QA tool save_memory {"fact":"<b>😀 سلام"}` | The words are in the box | 2 s |
| 47 | Input limits | Press Return | A card "Save a memory" | 30 s |
| 48 | Input limits | Open "Raw JSON" | The characters show as text, not as bold | 30 s |
| 49 | Empty | Open a new chat | No "Approvals" button in the header | 5 s |
| 50 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 20 s |
| 51 | Error | Click "Allow once" on a pending card | "The network gate answered instead of the server.", the card is back with "Allow once", and with it "Your answer was not sent. Try again." | 20 s |
| 52 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 10 s |
| 53 | Offline | Click "Deny" | The card stays, with "Allow once" and "Deny" to press again, and says "Your answer was not sent. Try again." | 10 s |
| 54 | Offline | Set up BROWSER-ONLINE | The list in Chrome's Network tab says "No throttling" | 30 s |
| 55 | Offline | Reload | The card is still pending with "Allow once" and "Deny" | 30 s |
| 56 | Offline | Click "Deny" | The card goes and the step reads "Save a memory" with "Error" | 30 s |
| 57 | Refresh | Type `QA tool save_memory {"fact":"code word VELA"}` | The words are in the box | 2 s |
| 58 | Refresh | Press Return | The card is pending | 30 s |
| 59 | Refresh | Reload | The card is pending again, not run | 20 s |

### Pass

No tool ran without the press that allowed it, each press counted once, and a refusal ran nothing.

### Fail

Take a screenshot with the card, and write the step number, the tool, the words on screen and the numbered lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and set "Tool approvals" back to "Auto".
2. Delete the saved memories, delete the chats and reset `premium`.

## Flow CHAT-TOOLS-02: Watch a task: steps, side panel, outputs and active tasks

Covers: `panel:web/agent-activity-timeline`, `panel:web/work-session-panel`, `menu:web/outputs-popover`, `panel:web/outputs-list`, `panel:web/home-active-tasks`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, gate on Normal. Web search or a tool must be offered; else BLOCKED.
- State: tool approvals on "Ask for changes" (flow 1, steps 1 and 2 of that flow); no running tasks.
- Anchors: the panel icon at the top right of a chat (read aloud "Open Chat details", or "Open Task details"); step rows above an answer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA tool save_memory {"fact":"x"}` | The words are in the box | 2 s |
| 2 | Press Return | A card "Save a memory" | 30 s |
| 3 | Click "Allow once" | A line such as "Worked for" a time with steps; a header such as "Show agent activity" or "Agent activity: …" | 30 s |
| 4 | Click that line | The steps open; more show with "Show more" or "Show … earlier steps"; a search step says "Found …" | 3 s |
| 5 | Click a step that has a picture ("Open …") | The picture large | 3 s |
| 6 | Type `QA tool save_memory {"fact":"y"}` | The words are in the box | 2 s |
| 7 | Press Return | A card "Save a memory" | 30 s |
| 8 | Click "Deny" | The card goes and the step reads "Save a memory" with "Error" | 30 s |
| 9 | Click the panel icon at the top right ("Open Chat details") | A panel with "Progress", where nothing still runs after the refusal ("Running Save Memory" is FAIL), and a closed part "Details"; opened it has "Created", "Last updated", "Model" or "Models", "Messages" | 5 s |
| 10 | Look at the panel of a task chat | "Task details" with "Progress" and "Used in this session" ("Tools and files this session uses show up here."); "Outputs", "Sources", "Connectors", "Knowledge recalled" and "Artifacts" only when the task has them; over 99 reads "99+". A call that was refused does not stand there as running | 5 s |
| 11 | Click a section's button that says "Open" or "Close" | It opens or closes | 3 s |
| 12 | Click the x of the panel | The panel is gone | 2 s |
| 13 | Click "Outputs" in the header, where it shows | A list of files: open by name, "Download" each, and "Show the artifacts panel" | 5 s |
| 14 | Open `http://localhost:3000/chat` while a task runs | Under the box a list headed "Active" of running work, with "Retry" when it could not load | 10 s |
| 15 | Click "Clear active", there when something is finished | "Cleared 1 finished task" with "Undo" | 5 s |
| 16 | Click "Undo" | The task is back | 10 s |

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
| 27 | Input limits | Press Return | A card that asks before the tool runs | 30 s |
| 28 | Input limits | Click "Allow once" | The step shows the text, not a picture or bold | 30 s |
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
| 2 | Press Return | An answer; under it, only for some questions, "This could use a deeper look across many sources." with "Run Deep Research". When the line does not show, write BLOCKED for this step and start from the plus ("Add attachments and tools"), "Deep Research", with the same words | 30 s |
| 3 | Click "Run Deep Research" | Your question is sent as a Deep Research run | 10 s |
| 4 | Wait | "A few details before I search" with "Which colour do you want?" and "How many do you want?", their choices, "Other", "Continue" and "Skip" with a countdown that presses it at zero | 60 s |
| 5 | Click "Skip" | "Planning research", then the plan, titled with the topic, with "Read the first page", "Read the second page", "Compare both pages" and "Start research" ("Start") with a countdown; untouched, it starts by itself | 120 s |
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
| 17 | Click "Pause" | "Pausing…" then "Research paused" with "Resume" ("Resume this research from where it stopped") | 60 s |
| 18 | Click "Resume" | "Resuming…", then searching again | 30 s |
| 19 | Wait until "Research complete" | A card for the report | 600 s |
| 20 | Click the report | A view with "Sources", "Contents", and buttons "Run again", "Open as artifact", "Save to library", "Save to project", "Download", "Full screen", "Close" | 10 s |
| 21 | Click "Download" | "Markdown" is on screen | 2 s |
| 22 | Click "Markdown" | A file of the report in Downloads ("Export report as Markdown" is its spoken name) | 30 s |
| 23 | Click "Save to library" | "Saving…", then "In your library" and "Saved to your library. It is a file of its own now…" | 15 s |
| 24 | Click "Full screen" | "Exit full screen" is on screen | 2 s |
| 25 | Click "Exit full screen" | Full, then as before | 3 s |
| 26 | Type a question in "Ask a follow-up about this report" | The words stand in the field | 2 s |
| 27 | Press Return | Your message shows your question and nothing else; the answer goes by the report. The report or an instruction in your message is FAIL | 15 s |
| 28 | Open the panel ("Open sources panel") | "Activity", "Sources", "Report", "Library"; memories with "Manage memory"; "Close sources panel" | 5 s |
| 29 | Click "Library" | The bare list of saved reports of all your chats ("Deep Research runs are saved here across all of your chats" when there are none); a paused one says "paused"; "Load older reports" ("Loading…"). "All reports" is the way back inside an opened report | 10 s |

A run that stops says "Research failed" with "Retry" ("Retry this research run", "Retrying…"), "Research stopped", "Plan not started" or "Plan cancelled" with "Start again". When a limit or the network refuses "Retry", "Resume" or a plan's start, the earlier research stays in the chat with the same button. "Retry" and "Resume" search every planned question that was not answered, those the run never reached included. A missing permission shows "Enable". After a run you can "Send as new message". The report may list "Gaps", "Planned questions" as "Answered" or "Not answered". "Deep research: " and the question names it.

The asking card's own field is read aloud "Your answer", a plan step "Research step 2" (its number), and "Download" offers "Markdown", "PDF" and "Word". More names on these controls: "Pausing after the current step", "Add a focus, a question or a source to cover", "Guidance for the rest of this research, optional", "Add guidance for the rest of the research (optional)", "Run this research again for current sources", "Turn this report into an artifact", "Save this report to your library", "Read report full screen", "Close research report".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 31 | Loading | Open a saved report | A ring, then the report; the panel says nothing is empty before it has loaded | 30 s |
| 32 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 30 s |
| 33 | Repeated press | Rapid-click "Start" on a plan | One run starts | 30 s |
| 34 | Session ends while idle | Click "Edit" on a shown plan | The steps can be typed in, and the plan no longer starts by itself | 5 s |
| 35 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to a sign-in page, which says "Your session ended. Sign in again to continue." | 75 s |
| 36 | Session ends while idle | Look | No plan and no "Start" to press; no run has started | 5 s |
| 37 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 38 | Session ends mid-action | Click the plus ("Add attachments and tools") | "Deep Research" is in the menu | 2 s |
| 39 | Session ends mid-action | Click "Deep Research" | "Deep Research" stands in the message box | 2 s |
| 40 | Session ends mid-action | Type `Compare solar and wind power` | The words are in the box | 2 s |
| 41 | Session ends mid-action | Press Return | "Planning research" shows | 30 s |
| 42 | Session ends mid-action | Set up SESSION-END | The page shows the session ended | 30 s |
| 43 | Session ends mid-action | Set up SIGN-IN premium | The run is there with its steps so far or a line that it stopped; there is one run only. Write which | 60 s |
| 44 | Input limits | Type `<b>😀 سلام` as guidance | The words stand in the field | 2 s |
| 45 | Input limits | Click "Send" | It shows as typed in "Your guidance" | 20 s |
| 46 | Input limits | Clear every step of a plan | "Add at least one step, or cancel." and "Start" is greyed out | 3 s |
| 47 | Empty | Open the panel in a chat without research | "No sources yet" and "No saved report yet" with their sentences | 5 s |
| 48 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 20 s |
| 49 | Error | Click "Library" | "Could not load reports (503)" with a way to retry | 20 s |
| 50 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 51 | Error | Click "Save to library" | "In your library" | 15 s |
| 52 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 30 s |
| 53 | Offline | Click "Download" | A Markdown file is made in the browser, so it downloads even offline. A failure says "Could not reach the server." or "Export failed" | 30 s |
| 54 | Offline | Set up GATE-NORMAL | The download works | 15 s |
| 55 | Refresh | Reload during a run | The run card is back with its steps so far, "Steer" and "Pause", and at the end it says "Research complete" without a second reload | 30 s |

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
