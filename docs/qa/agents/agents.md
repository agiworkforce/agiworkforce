# AGI Agents

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

See the agents, make one, set what it is and may do, publish, share, pause and delete it. Its files, its schedule, its chat and its computer are in [files-schedules-and-chat.md](files-schedules-and-chat.md).

## Covers

- `web:/chat/agents`
- `panel:web/agents-page`
- `web:/chat/agents/new`
- `panel:web/agent-editor-page`
- `web:/chat/agents/[id]/edit`
- `panel:web/agent-config-form`
- `panel:web/agent-skill-selection`
- `panel:web/agent-publish-panel`
- `panel:web/agent-manage-panel`
- `panel:web/agent-header-controls`

## Set up for this file

- **MAKE-AGENT.** Open `http://localhost:3000/chat/agents/new`, type `QA Helper` in "Name" and click "Create agent". The notice says "Created QA Helper." and the settings page of "QA Helper" shows.
- **OPEN-SETTINGS.** Open `http://localhost:3000/chat/agents` and click the gear in the row "QA Helper".

## Flow AGENTS-01: See the list and make the first agent

Covers: `web:/chat/agents`, `panel:web/agents-page`, `web:/chat/agents/new`, `panel:web/agent-editor-page`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/agents`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: The account has no agent at all (delete any first).
- Anchors: the heading "Agents"; "Agents remember your work, take on tasks and report back."; "Import" and "New agent" at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | The heading and line, "Your assistant" with "Create assistant", and "Start from a template" with "Coding partner", "Brainstormer", "Writing editor", "Learning coach", "Career guide", "Research helper" | 15 s |
| 2 | Click "Create assistant" | The button greys with a turning ring, then a chat with "Assistant" opens | 30 s |
| 3 | Open `http://localhost:3000/chat/agents` | "Your agents" with "Assistant"; "Your assistant" is gone | 15 s |
| 4 | Click "New agent" | A page "New agent": "Agents" above it, "Not saved yet", "Create agent" at the top, and "Cancel" and "Create agent" at the bottom | 10 s |
| 5 | Type `QA Helper` in "Name" | "Unsaved changes" shows | 3 s |
| 6 | Click "Create agent" | The notice "Created QA Helper."; the page shows "QA Helper", "Active", "Only you", "Chat", a greyed "Save draft" and the tabs "Agent", "Sessions", "Deployments" | 30 s |
| 7 | Click "Chat" (read aloud "Chat with QA Helper") | A chat with "QA Helper" opens | 20 s |
| 8 | Open `http://localhost:3000/chat/agents` | "QA Helper" with a gear (read aloud "Settings for QA Helper") | 15 s |
| 9 | Open `http://localhost:3000/chat/agents/00000000-0000-0000-0000-000000000000/edit` | "Agent not found" with "Try again" and "Back to Agents" | 20 s |
| 10 | Click "Back to Agents" | The list "Agents" with "QA Helper" | 10 s |
| 11 | Run `printf 'no frontmatter\n' > ~/agi-qa-files/bad-agent.md` | Terminal is ready for the next command | 5 s |
| 12 | Click "Import" | The computer's file window | 5 s |
| 13 | Choose `bad-agent.md` | A notice "The file needs a name in its frontmatter, as a Claude Code agent has."; no new row | 20 s |
| 14 | Click the gear in the row "QA Helper" | The settings page of "QA Helper" | 10 s |
| 15 | Open `http://localhost:3000/chat/computer/` followed by the long id in the address of that settings page | "Loading the computer" at most briefly, then "QA Helper", "This agent does not have a cloud computer." and the link "Back to agents" | 20 s |
| 16 | Click "Back to agents" | The list "Agents" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Reload | Two grey bars (read aloud "Loading agents"), then the list; never an empty page | 40 s |
| 19 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Repeated press | Rapid-click the template "Career guide" | All templates grey at the first press, then one chat opens; the list gains one "Career guide" | 30 s |
| 21 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 30 s |
| 22 | Session ends while idle | Wait 90 s | The first browser may stay as it is or move to sign-in by itself; write which | 90 s |
| 23 | Session ends while idle | Reload | "Your session expired." with "Sign in again", or the sign-in page; write which. "Sign in to see your agents", "Your agents and their threads are safe. Sign in to see them." and "Sign in" show only if the page stayed and noticed | 30 s |
| 24 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 25 | Session ends mid-action | Open `http://localhost:3000/chat/agents/new` | The page "New agent" | 15 s |
| 26 | Session ends mid-action | Type `QA Mid` in "Name" | "Unsaved changes" | 3 s |
| 27 | Session ends mid-action | Set up SESSION-END | Sign-in, a question from the browser about leaving, or the page; write which | 30 s |
| 28 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 29 | Session ends mid-action | Open `http://localhost:3000/chat/agents` | No agent "QA Mid" | 15 s |
| 30 | Input limits | Click "New agent" | The page "New agent" | 10 s |
| 31 | Input limits | Click "Create agent" at the bottom | "Give the agent a name." in red and the cursor in "Name"; no agent | 5 s |
| 32 | Input limits | Paste 81 letters into "Name", the last one a "Z" | No "Z": the box stopped at 80 characters | 5 s |
| 33 | Empty | Set up SIGN-IN new | In a private window you are signed in as a new account | 60 s |
| 34 | Empty | Open `http://localhost:3000/chat/agents` | "Your assistant" and "Start from a template"; no "Your agents" | 30 s |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 36 | Error | Reload | "The network gate answered instead of the server." with "Try again" | 20 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 38 | Error | Click "Try again" | The list | 20 s |
| 39 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 40 | Offline | Click the template "Coding partner" | A notice "You appear to be offline. Check your connection."; the templates can be pressed again | 20 s |
| 41 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 42 | Refresh | Reload | The list as the server has it | 20 s |

### Pass

Each press made one agent or none, and the list never claimed to be empty while loading or failing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the notice word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Leave the new agent page with "Cancel" and "Discard". Delete every agent made here (gear, "Delete", "Delete agent") and the file `bad-agent.md`.

## Flow AGENTS-02: Set what an agent is and may do

Covers: `web:/chat/agents/[id]/edit`, `panel:web/agent-config-form`, `panel:web/agent-skill-selection`

First run: to confirm

### Preconditions and visual anchors

- Start: the settings page of "QA Helper" (Set up MAKE-AGENT), signed in as `premium`, window 1280 by 800, gate on Normal.
- State: The draft is saved.
- Anchors: the parts "Identity", "Instructions", "Model and tools", "Permissions", "Connectors and skills"; "Save draft" at the top and bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the second picture under "Icon" (its tip is its name, read aloud with "icon") | "Name", "Description" (grey "What it does, in one line"), "Icon" and "Colour" show; a frame marks the picture and the big one at the top changes | 3 s |
| 2 | Type `Short answers` in "Description" | "Unsaved changes" shows | 3 s |
| 3 | Type `Say hello` in the field with grey "Add a starter" | "What should this agent do, and how?" above has grey "Describe its role, the steps it follows, and what it should avoid.", "Output examples" has "A sample answer or two in the shape you want. The agent follows their format.", and a new empty "Add a starter" field appears under it (the filled one is read "Conversation starter 1") | 3 s |
| 4 | Scroll to "Model and tools" | "Web search", "Code execution" and "Image generation" are on, "Websites" under the first; "Preferred model" and "Reasoning effort" both "Whatever the chat uses"; "Used when a chat with this agent is on Auto. A model picked in the chat still wins." and "A level picked in the chat with reasoning on still wins." | 5 s |
| 5 | Click the box "example.com" (read aloud "Website") | The cursor is in it; "Allowed sites become the only ones it reads. Blocked sites are never read." | 3 s |
| 6 | Type `example.com` | "Allow" and "Block" are no longer grey | 3 s |
| 7 | Click "Allow" | "example.com" under "Only reads" with a small x (read aloud "Remove example.com") | 3 s |
| 8 | Click the small x beside "example.com" | It is gone | 3 s |
| 9 | Type `not a site` in "example.com" | "Enter a website address, like example.com."; "Allow" and "Block" are grey | 3 s |
| 10 | Type `5` in "Messages a day, per person" (grey "No limit") | "5", with "Messages each person can send a day. Resets at midnight UTC." | 3 s |
| 11 | Type `100` in "Credits a month, across everyone" | "100", with "The agent stops once it uses this many credits in a calendar month (UTC)." | 3 s |
| 12 | Look for "Permissions" | "When it acts" reads "Same as my account" with "Follows your account. Routines and other work you are not watching ask before changes." Under "Where it works", On a plan with cloud computers: "Cloud", "Searches the web, runs code and uses your connectors.", "Chosen when the agent was created."; "Cloud computer" is not listed | 3 s |
| 13 | Scroll to "Connectors and skills" | "Connectors" with "Connectors are coming soon." (once released: your connectors, or "Connect one"), then "Skills", "Skills are available only when the person chatting has them enabled.", "Use each person's enabled skills" ("Inherit their skills automatically, including ones they enable later.", chosen) and "Choose individual skills" ("Keep a fixed selection for this agent.") | 10 s |
| 14 | Click "Choose individual skills" (in the group read aloud "Skill selection") | "0 selected", "Search skills" with grey "Search names or descriptions", a count of results, "Select all", "Clear selection", the list "Skills" and "No skills selected. This agent will not load any skills." | 10 s |
| 15 | Type `zzz` in "Search names or descriptions" | "0 results", "No skills match your search.", and the buttons read "Select results" and "Clear results", both grey | 5 s |
| 16 | Click "Save draft" | The notice "Draft saved." and "All changes saved." at the bottom | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Reload | Grey blocks (read aloud "Loading agent"), then the fields; "Loading skills…" and "Loading files…" may follow | 60 s |
| 19 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Repeated press | Type ` more` in "Description" | "Unsaved changes" | 3 s |
| 21 | Repeated press | Rapid-click "Save draft" | One "Draft saved." and the button greys | 20 s |
| 22 | Session ends while idle | Type `q` in "Description" | "Unsaved changes" | 3 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 30 s |
| 24 | Session ends while idle | Wait 90 s | The first browser may stay as it is or move to sign-in by itself; write which | 90 s |
| 25 | Session ends while idle | Click "Save draft" | "Your session has expired. Sign in again to continue." in red above the bottom buttons, or sign-in already shows; write which. Never "Draft saved." | 20 s |
| 26 | Session ends while idle | Set up SIGN-IN premium | You are signed in | 30 s |
| 27 | Session ends mid-action | Set up OPEN-SETTINGS | The settings page with "Short answers more" and no "q" | 20 s |
| 28 | Session ends mid-action | Type ` half` in "Description" | "Unsaved changes" | 3 s |
| 29 | Session ends mid-action | Set up SESSION-END | Sign-in, a question from the browser about leaving, or the page; write which | 30 s |
| 30 | Session ends mid-action | Set up SIGN-IN premium | You are signed in | 30 s |
| 31 | Session ends mid-action | Set up OPEN-SETTINGS | "Description" without "half" | 20 s |
| 32 | Error | Type `<b>😀 سلام` in "Description" | The signs stand as typed and "Unsaved changes" shows | 3 s |
| 33 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 34 | Error | Click "Save draft" | "The network gate answered instead of the server." in red; the text stays | 20 s |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 36 | Error | Open `http://localhost:3000/chat/agents/new` | The browser may ask about leaving; then the page "New agent" | 20 s |
| 37 | Error | Scroll to "Connectors and skills" | Under "Skills" a red "Something went wrong on our side. Try again shortly." with "Try again" | 20 s |
| 38 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Error | Click "Try again" under "Skills" | The red line goes and "Inherited" shows how many skills are available to you | 20 s |
| 40 | Error | Set up OPEN-SETTINGS | The settings page of "QA Helper" | 20 s |
| 41 | Error | Type ` more` in "Description" | "Unsaved changes" | 3 s |
| 42 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 43 | Offline | Click "Save draft" | "You appear to be offline. Check your connection." in red; "Unsaved changes" stays | 20 s |
| 44 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 45 | Input limits | Paste 301 letters into "Description", the last one a "Z", over the old words | No "Z": it stopped at 300 characters | 5 s |
| 46 | Input limits | Paste 201 letters into the empty "Add a starter" field, the last one a "Z" | No "Z": a starter stops at 200 characters | 5 s |
| 47 | Input limits | Type `One` in "Add a starter" | "Add a starter" shows again under it | 3 s |
| 48 | Input limits | Type `Two` in "Add a starter" | "Add a starter" shows again under it | 3 s |
| 49 | Input limits | Type `Three` in "Add a starter" | "Add a starter" shows again under it | 3 s |
| 50 | Input limits | Type `Four` in "Add a starter" | Six starters and no "Add a starter": six is the most | 3 s |
| 51 | Empty | Clear the box "Description" | The box shows only grey "What it does, in one line" | 3 s |
| 52 | Refresh | Reload | The browser asks whether to reload and lose the typed signs | 5 s |

### Pass

Every limit held, unsaved changes were said, and saved values were there after a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the field and its count.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and delete "QA Helper".

## Flow AGENTS-03: Publish, share, restore, pause, retire and delete

Covers: `panel:web/agent-publish-panel`, `panel:web/agent-manage-panel`, `panel:web/agent-header-controls`

First run: to confirm

### Preconditions and visual anchors

- Start: the settings page of "QA Helper" (Set up MAKE-AGENT), signed in as `team` (Set up SIGN-IN team), window 1280 by 800, gate on Normal.
- State: The workspace has `team-member`. The draft is saved and has no instructions.
- Anchors: under the "Agent" tab the parts "Publish", "Sharing", "Version history" and "Manage".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `first` in "What changed (optional)" | The word is in the box | 3 s |
| 2 | Click "Publish" | The notice "Published version 1.", and "Version history" lists "Version 1 · Published" with a date and "first"; "Publish changes" is grey | 20 s |
| 3 | Type `Answer in one line.` in "What should this agent do, and how?" | "Unsaved changes", "Save your draft before you publish it." and "Publish changes" grey | 5 s |
| 4 | Click "Save draft" | "Draft saved."; "Version 1 is what people you share with use. Your draft has changes they do not have yet." | 20 s |
| 5 | Click "Publish changes" | "Published version 2." | 20 s |
| 6 | Click "Restore" beside "Version 1" (read aloud "Restore version 1") | A dialog "Restore version 1?" saying your working copy is replaced, "Cancel", "Restore version" | 3 s |
| 7 | Click "Restore version" | The notice "Restored version 1 into your draft." and the instructions are empty | 20 s |
| 8 | Scroll to "Sharing" | "Only you" ("Nobody else can see or use it.", chosen), "Specific people" ("Members of this workspace you pick can chat with the published version."), "Everyone in the workspace in" the workspace name ("Every member can find it under Agents and chat with the published version."); "Save sharing" grey | 10 s |
| 9 | Click "Everyone in the workspace" | The members list goes; "Save sharing" is no longer grey | 3 s |
| 10 | Click "Save sharing" | "Sharing saved." and the line under the name reads "Shared with workspace" (with "Unpublished changes" after it) | 20 s |
| 11 | Click the tab "Sessions" | "Activity" with "Chats", "People", "Messages", "Everyone’s use in the last" some days, "Your chats with it" ("None yet.") and "Routines it runs" ("No routines yet. Give it a schedule."; one that ran shows "Last run" with a time) | 15 s |
| 12 | Scroll to "Manage" | "Pause", "Retire", "Export as Claude Code agent", "Paused agents take no new chats or runs. Export makes a Markdown agent file.", "Transfer ownership", then "Delete" and "Deletes its memories and routines. Its thread moves to Recently deleted." | 5 s |
| 13 | Click "Export as Claude Code agent" | "qa-helper.md" is saved in Downloads | 15 s |
| 14 | Click "Pause" | The label by the name reads "Paused", "Chat" is gone and the button reads "Resume" | 15 s |
| 15 | Click "Resume" | "Active" again and "Chat" is back | 15 s |
| 16 | Click "Retire" | A dialog "Retire QA Helper?" with "Cancel" and "Retire agent" | 3 s |
| 17 | Click "Retire agent" | "Retired"; the fields cannot be changed, the bottom says "Read-only agent" with "Back to Agents", and "Bring back" shows | 15 s |
| 18 | Click "Bring back" | "Active" and the fields can be changed | 15 s |
| 19 | Choose the member | The box, which read "Choose a workspace member", shows the name; "Transfer", grey until now, can be pressed | 3 s |
| 20 | Click "Transfer" | A dialog "Make" the name "the owner?" with "Cancel" and "Transfer ownership" | 3 s |
| 21 | Press Escape | The dialog closes and you are still the owner | 3 s |
| 22 | Click "Delete" under "Manage" | A dialog "Delete QA Helper?" saying its memories and routines are deleted and cannot be restored, "Cancel", "Delete agent" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 24 | Loading | Reload | "Loading sharing…" and "Loading versions…" before those parts show | 60 s |
| 25 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Repeated press | Type `Again.` in "What should this agent do, and how?" | "Unsaved changes" | 3 s |
| 27 | Repeated press | Click "Save draft" | "Draft saved." | 20 s |
| 28 | Repeated press | Rapid-click "Publish changes" | One "Published version 3." | 30 s |
| 29 | Input limits | Paste 301 letters into "What changed (optional)", the last one a "Z" | No "Z": it stopped at 300 characters | 5 s |
| 30 | Session ends mid-action | Click "Retire" | The dialog "Retire QA Helper?" | 3 s |
| 31 | Session ends mid-action | Set up SESSION-END | Sign-in or still the dialog; write which | 30 s |
| 32 | Session ends mid-action | Set up SIGN-IN team | You are signed in | 30 s |
| 33 | Session ends mid-action | Set up OPEN-SETTINGS | "Active": nothing was retired | 20 s |
| 34 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 30 s |
| 35 | Session ends while idle | Wait 90 s | The first browser may stay as it is or move to sign-in by itself; write which | 90 s |
| 36 | Session ends while idle | Click "Pause" | A notice "Your session has expired. Sign in again to continue.", or sign-in already shows; write which | 20 s |
| 37 | Session ends while idle | Set up SIGN-IN team | You are signed in | 30 s |
| 38 | Empty | Set up MAKE-AGENT | A second new agent "QA Helper" | 30 s |
| 39 | Empty | Scroll to "Version history" | "Every publish adds a version here."; the sharing choices are grey with "Publish the agent before you share it." | 10 s |
| 40 | Error | Click "Publish" | "Published version 1." | 20 s |
| 41 | Error | Click "Specific people" | The member list | 3 s |
| 42 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 43 | Error | Click "Save sharing" | A notice "The network gate answered instead of the server." | 20 s |
| 44 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 45 | Offline | Click "Save sharing" | A notice "You appear to be offline. Check your connection." | 20 s |
| 46 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 47 | Offline | Click "Save sharing" | "Sharing saved." | 20 s |
| 48 | Refresh | Reload | "Specific people" still chosen, and the version list | 30 s |
| 49 | Refresh | Click "Delete" under "Manage" | The dialog "Delete QA Helper?" | 3 s |
| 50 | Refresh | Click "Delete agent" | "Working…", then "Deleted QA Helper." and the list with one "QA Helper" left | 20 s |

### Pass

Publishing made one version each time, restoring asked first, sharing said what it did, and delete removed only one agent.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the version numbers shown.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the remaining "QA Helper" and the exported file.
