# AGI Agents: files, schedules, chat and computer

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Give an agent files and a schedule, chat with it and look at what it did. An agent's own computer is in the last flow, because the test stack has no cloud computer. Making and publishing an agent is in [agents.md](agents.md).

## Covers

- `panel:web/agent-knowledge-panel`
- `menu:web/agent-deployments-panel`
- `web:/chat/agents/[id]`
- `panel:web/agent-thread-opener`
- `panel:web/agent-thread-header`
- `panel:web/agent-thread-intro`
- `panel:web/agent-thread-panel`
- `panel:web/agent-panel`
- `panel:web/agent-thread-card`
- `web:/chat/computer/[agentId]`
- `panel:web/agent-computer-view`
- `panel:web/agent-computer-page`
- `panel:web/agent-header-controls`

## Set up for this file

- **MAKE-AGENT.** Open `http://localhost:3000/chat/agents/new`, type `QA Helper` in "Name" and click "Create agent". The notice says "Created QA Helper." and the settings page of "QA Helper" shows.
- **OPEN-SETTINGS.** Open `http://localhost:3000/chat/agents` and click the gear in the row "QA Helper".

## Flow AGENTS-04: Give it files and a schedule

Covers: `panel:web/agent-knowledge-panel`, `menu:web/agent-deployments-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: the settings page of "QA Helper" (Set up MAKE-AGENT), signed in as `premium`, window 1280 by 800, gate on Normal.
- State: No file and no schedule. The test files of the README exist.
- Anchors: the part "Knowledge" with "Add files"; the tab "Deployments".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Knowledge" | "Files the agent reads in every chat, up to 20. Text, PDF, Word, Excel and PowerPoint files are stored as their text.", "Add files" and "No files yet." | 10 s |
| 2 | Click "Add files" | The computer's file window | 5 s |
| 3 | Choose `notes.txt` | A turning ring on the button, then "notes.txt", its size "of text" and "Remove" (read aloud "Remove notes.txt") | 30 s |
| 4 | Click "Remove" | A dialog "Remove notes.txt?" with "Cancel" and "Remove file" | 3 s |
| 5 | Click "Remove file" | "No files yet." | 20 s |
| 6 | Click the tab "Deployments" | "Deployments", "New deployment" and "No deployments yet." | 15 s |
| 7 | Click "New deployment" | The Scheduled page with a window "New task": "Task name" reads "QA Helper" and so does "Run as agent" | 20 s |
| 8 | Type `QA short` in "Task instructions" | The words are in the field | 3 s |
| 9 | Click the box "Frequency" | "One time", "Daily" and more | 3 s |
| 10 | Choose "Daily" | "Local time" reads 09:00 | 3 s |
| 11 | Click "Create task" | "Saving…", then the window closes and "Task created." shows | 20 s |
| 12 | Set up OPEN-SETTINGS | The settings page | 20 s |
| 13 | Click the tab "Deployments" | A row "QA Helper" with "Draft", its times, "Not run yet", "View sessions", "Run now" and three dots | 20 s |
| 14 | Click "Run now" (read aloud "Run QA Helper now") | A turning ring, then "Started QA Helper." and "Last run" with a time. If the answer to an earlier press was lost, "No new run started, because your earlier Run now already ran. Press Run now again to start another." instead | 30 s |
| 15 | Click the three dots (read aloud "More actions for QA Helper") | A list "Edit task", "Pause" | 3 s |
| 16 | Click "Pause" | The row shows "Paused" and "Run now" is grey | 15 s |
| 17 | Click the three dots | "Resume" in place of "Pause" | 3 s |
| 18 | Click "Resume" | "Paused" is gone | 15 s |
| 19 | Click "View sessions" | The Scheduled page with "QA Helper" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up OPEN-SETTINGS | The settings page | 20 s |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 22 | Loading | Reload | "Loading files…" in "Knowledge" | 60 s |
| 23 | Loading | Click the tab "Deployments" | A grey bar (read aloud "Loading deployments"), then "QA Helper" | 40 s |
| 24 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 25 | Repeated press | Rapid-click "Run now" | The button greys at the first press and one "Started QA Helper." | 30 s |
| 26 | Offline | Click the three dots | "Edit task" and "Pause" | 3 s |
| 27 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 28 | Offline | Click "Pause" | A notice "Could not reach the schedules service. Check your connection and retry."; no "Paused" | 20 s |
| 29 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 30 | Session ends mid-action | Click the three dots | "Edit task" and "Pause" | 3 s |
| 31 | Session ends mid-action | Set up SESSION-END | Sign-in or still the list; write which | 30 s |
| 32 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 33 | Session ends while idle | Set up OPEN-SETTINGS | The settings page | 20 s |
| 34 | Session ends while idle | Click the tab "Deployments" | "QA Helper", not paused | 15 s |
| 35 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 30 s |
| 36 | Session ends while idle | Wait 90 s | The first browser may stay as it is or move to sign-in by itself; write which | 90 s |
| 37 | Session ends while idle | Click "Run now" | A notice with words about signing in, or sign-in already shows; write which | 20 s |
| 38 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 39 | Input limits | Set up OPEN-SETTINGS | The settings page with "Add files" | 20 s |
| 40 | Input limits | Click "Add files" | The file window | 5 s |
| 41 | Input limits | Choose `empty.txt` | A notice "empty.txt has no text an agent can read." | 20 s |
| 42 | Input limits | Click "Add files" | The file window | 5 s |
| 43 | Input limits | Choose `too-large.txt` | A notice "That is too large to send. The limit is 4 MB."; not listed | 30 s |
| 44 | Input limits | Run `yes word \| head -c 600000 > ~/agi-qa-files/many-words.txt` | Terminal is ready for the next command | 5 s |
| 45 | Input limits | Click "Add files" | The file window | 5 s |
| 46 | Input limits | Choose `many-words.txt` | A notice "many-words.txt has more text than an agent file holds (512 KB)."; not listed | 30 s |
| 47 | Empty | Set up MAKE-AGENT | A second new agent | 30 s |
| 48 | Empty | Click the tab "Deployments" | "No deployments yet." | 15 s |
| 49 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 50 | Error | Click the tab "Agent" | The settings | 10 s |
| 51 | Error | Click the tab "Deployments" | "The network gate answered instead of the server." with "Try again" | 20 s |
| 52 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 53 | Error | Click "Try again" | "No deployments yet." | 20 s |
| 54 | Refresh | Reload | The settings open on the "Agent" tab | 20 s |
| 55 | Refresh | Click the tab "Deployments" | "No deployments yet.", as before the reload | 20 s |

### Pass

A file was added and removed once, refused files were not listed, and the schedule could be run, paused and resumed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the run state.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the schedule "QA Helper" and both agents.

## Flow AGENTS-05: Chat with an agent and look at what it keeps

Covers: `web:/chat/agents/[id]`, `panel:web/agent-thread-opener`, `panel:web/agent-thread-header`, `panel:web/agent-thread-intro`, `panel:web/agent-thread-panel`, `panel:web/agent-panel`, `panel:web/agent-thread-card`

First run: to confirm

### Preconditions and visual anchors

- Start: the settings page of "QA Helper" (Set up MAKE-AGENT) with one conversation starter `Say hello` saved, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: No chat with "QA Helper" yet.
- Anchors: "Chat" at the top of the settings page; in the chat the header with "QA Helper" and, as its last button, "Open side panel".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Chat" | A turning ring (read aloud "Opening agent") at most briefly, then a chat showing "QA Helper" and the button "Say hello" (in a list read aloud "Conversation starters") | 20 s |
| 2 | Click "Say hello" | "Say hello" is in the message box, not sent | 10 s |
| 3 | Press Return | The message is sent and the test model answers | 30 s |
| 4 | Click "Open side panel" at the top right | The start page of the panel; its first line is "QA Helper" | 5 s |
| 5 | Click "QA Helper" in the panel | A tab "QA Helper" with "Settings", the tabs "Activity" (chosen), "Upcoming", "Memory", "Outputs" and no "Computer"; under "Activity" the runs or "No runs yet.", write which | 15 s |
| 6 | Click the tab "Upcoming" | "Nothing scheduled." | 15 s |
| 7 | Click the tab "Outputs" | "No files yet." | 15 s |
| 8 | Click the tab "Memory" | "Use memory" with "On", "Use my account memory" with "Also lets QA Helper read what you saved in your account memory.", and "Nothing saved." | 15 s |
| 9 | Click "On" beside "Use memory" | It reads "Off", "Memory is off. The agent neither reads nor saves memory." and the second switch is gone | 10 s |
| 10 | Click "Off" beside "Use memory" | "On" again and the second switch is back | 10 s |
| 11 | Click the button beside "Use my account memory" | It changes between "On" and "Off" | 10 s |
| 12 | Click the x of the tab (read aloud "Close QA Helper") | The panel closes | 3 s |
| 13 | Open `http://localhost:3000/chat/agents/00000000-0000-0000-0000-000000000000` | "Agent not found" with "Try again" and "Back to Agents" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Click the row "QA Helper" | The chat with "QA Helper" | 20 s |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Click "Open side panel" at the top right | The panel opens on its start page | 5 s |
| 17 | Loading | Click "QA Helper" in the panel | The tab with a turning ring (read aloud "Loading") | 30 s |
| 18 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 19 | Repeated press | Rapid-click the last button at the top right | One panel at most; five presses from open leave it closed | 5 s |
| 20 | Input limits | Clear the message box | The field is empty | 3 s |
| 21 | Input limits | Press Return | Nothing is sent | 3 s |
| 22 | Empty | Click "Open side panel" at the top right | The panel opens on its start page | 5 s |
| 23 | Empty | Click "QA Helper" in the panel | The tab "QA Helper" with its runs | 5 s |
| 24 | Empty | Click the tab "Outputs" | "No files yet." | 15 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 26 | Error | Click the tab "Memory" | "The network gate answered instead of the server." with "Try again" | 30 s |
| 27 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Error | Click "Try again" | The switches and "Nothing saved." | 20 s |
| 29 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 30 | Offline | Click the button beside "Use my account memory" | It changes, changes back, and a notice says "You appear to be offline. Check your connection." | 20 s |
| 31 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 32 | Refresh | Reload | The same chat with the panel closed | 30 s |
| 33 | Session ends while idle | Click "Open side panel" at the top right | The panel opens on its start page | 5 s |
| 34 | Session ends while idle | Click "QA Helper" in the panel | The tab "QA Helper" with its runs | 5 s |
| 35 | Session ends while idle | Click the tab "Memory" | The two switches | 15 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 30 s |
| 37 | Session ends while idle | Wait 90 s | The first browser may stay as it is or move to sign-in by itself; write which | 90 s |
| 38 | Session ends while idle | Click the button beside "Use memory" | It changes back with a notice "Your session has expired. Sign in again to continue.", or sign-in already shows; write which | 20 s |
| 39 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 40 | Session ends mid-action | Open `http://localhost:3000/chat/agents` | The list | 15 s |
| 41 | Session ends mid-action | Click the row "QA Helper" | The same chat with "Say hello" and its answer | 20 s |
| 42 | Session ends mid-action | Type `QA half` in the message box | The words are in the box | 3 s |
| 43 | Session ends mid-action | Set up SESSION-END | Sign-in or still the chat; write which | 30 s |
| 44 | Session ends mid-action | Set up SIGN-IN premium | No "QA half" message was sent | 30 s |

### Pass

The panel opened and closed, each tab said what it holds, and the switches kept their state.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the tab.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and delete "QA Helper".

## Flow AGENTS-06: Needs more than this Mac

Covers: `web:/chat/computer/[agentId]`, `panel:web/agent-computer-view`, `panel:web/agent-computer-page`, `panel:web/agent-header-controls`, `panel:web/agent-thread-card`, `panel:web/agent-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Needs a cloud computer, or a model that saves memory and reports results. The test stack has neither.
- Anchors: the settings page of an agent, its chat, and `http://localhost:3000/chat/computer/` followed by its id.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look for what a cloud computer or a saved memory adds | BLOCKED: "Take over" in the header, a "Computer" tab; on the computer page "Opening the computer", "Watching" the name "You can take over at any time.", "Take over", "Return control", "Try again", "You have control.", "Back to agents"; saved items with "Delete" (read aloud "Delete memory:") and "Delete all memory" ("Delete this memory?"); a chat card with "View details"; "Connect one" once connectors are released | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 2 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 3 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 4 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 5 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 6 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 7 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 8 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 9 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 10 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was either run where the missing service exists, or written as BLOCKED.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the page address.

### Reset

1. Nothing was made. Close the page you opened.
