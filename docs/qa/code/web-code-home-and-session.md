# AGI Code on the web: home, sessions, transcript and message box

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The page "Code": first set-up, the session list, the box that starts a task, the choices around it and a running session. The changes panel, pull request, sharing and security scan are in `code/web-code-changes-and-share.md`. A running session needs a cloud sandbox and GitHub, which the local stack does not have, so those steps are BLOCKED there.

## Covers

- `web:/code`
- `web:/chat/code`
- `panel:web/code-first-run-wizard`
- `menu:web/code-start-heading`
- `panel:web/code-git-hub-authorization-link`
- `panel:web/placement-choice`
- `outside:github/app-install`
- `dialog:web/code-composer`
- `menu:web/code-send`
- `menu:web/code-permission`
- `menu:web/code-model-panel`
- `panel:web/code-draft-side-panel`
- `dialog:web/cloud-code-page`
- `menu:web/code-rail`
- `panel:web/code-rail-row`
- `panel:web/agi-code-surface`
- `dialog:web/code-customize-sidebar`
- `web:/code/[sessionId]`
- `menu:web/code-session`
- `panel:web/code-transcript`
- `panel:web/code-live-line`
- `panel:web/code-turn-steps`
- `panel:web/code-panes`
- `dialog:web/code-session-sections`
- `menu:web/approval-prompt`

## Flow CODE-HOME-01: First set-up and the home page

Covers: `web:/code`, `web:/chat/code`, `panel:web/code-first-run-wizard`, `menu:web/code-start-heading`, `panel:web/code-git-hub-authorization-link`, `panel:web/placement-choice`, `outside:github/app-install`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/code`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: the account has never opened Code. A free account sees "AGI Code is on paid plans" instead.
- Anchors: either the set-up card "Set up AGI Code", or the home page with "What should we work on?" and a message box at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/chat/code` | The Code page (the address may change to `/code`) | 30 s |
| 2 | Look | If this account is new: "Set up AGI Code", "Hand coding tasks to an agent from any device.", three lines about cloud environments, network access and continuing elsewhere, "Step 1 of" a number, and "Get started". If not shown, write that and go to step 9 | 10 s |
| 3 | Click "Get started" | "Connect your terminal" with "Sign-in command", `agi login`, a "Copy" button, "Install the AGI CLI first" and "Continue" | 3 s |
| 4 | Click "Copy" | The button says "Copied". If the clipboard is refused: "Could not copy the command" | 3 s |
| 5 | Click "Continue" | "Connect GitHub" with "Choose the repositories the environment may clone and push.", "Install the GitHub app", "Pick repositories on GitHub. Organization ones may need admin approval.", "Skip this step" and "Back" | 3 s |
| 6 | Click "Back" | The terminal step again | 3 s |
| 7 | Click "Continue" | "Skip this step" is on screen | 2 s |
| 8 | Click "Skip this step" | The home page "What should we work on?" | 15 s |
| 9 | Look | With GitHub not connected, "Connect GitHub" with "Use your repositories" under the greeting, or the words "GitHub is not configured" and "This deployment has no GitHub App, so repositories cannot be listed. A public repository URL still works.". Write which | 5 s |
| 10 | Look | The other GitHub notices are "GitHub account linking is not available", "Finish connecting GitHub" with "Finish GitHub authorization", "Reconnect GitHub", "Review GitHub access" and "Approve updated access", with "Your draft stays here. Finish in the new tab, then refresh repositories.". Under the repository list, "Some repositories in these accounts could not be read. If one is missing, reconnect GitHub:" names the accounts. Each needs a connected GitHub app: BLOCKED | 3 s |
| 11 | Look | A connected account with one repository sees "Two steps to work in your repository" with "Connect your GitHub account", "Install the GitHub app" and "Connect GitHub". GitHub's own install page opens there: do not install anything. BLOCKED | 3 s |
| 12 | Click the word under the greeting that names the place, if one shows | A list with "Add a folder" or "Add a repository"; a choice in progress reads "Choosing…". In a browser without AGI Desktop there may be none. Write which | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 30 s |
| 14 | Loading | Reload | A loading state ("Loading sessions" in the list), then the page; the set-up card never flashes over a set-up account | 30 s |
| 15 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 16 | Repeated press | Run `pnpm dev:accounts reset premium` | Terminal is ready for the next command | 10 s |
| 17 | Repeated press | Reload | "Get started" is on screen | 10 s |
| 18 | Repeated press | Rapid-click "Get started" | One step forward only: "Connect your terminal" | 10 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 60 s |
| 20 | Session ends while idle | Click "Continue" or the box | The screen is ready for the next step | 2 s |
| 21 | Session ends while idle | Reload | The sign-in page; after Set up SIGN-IN premium you are back on Code | 60 s |
| 22 | Session ends mid-action | Set up SESSION-END on "Connect GitHub" | The shared steps are done and this screen is in front again | 30 s |
| 23 | Session ends mid-action | Click "Skip this step" | A sign-in page or the home page that then asks to sign in; no other account's sessions | 30 s |
| 24 | Input limits | Look | The set-up card has no field to type in | 3 s |
| 25 | Empty | Look at the session list | "Sessions you start show up here." | 10 s |
| 26 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 27 | Error | Reload | "Something went wrong. Try again." with "Retry", or an error page. Write which | 30 s |
| 28 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 30 s |
| 29 | Error | Click "Retry" or reload | The page | 30 s |
| 30 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 15 s |
| 31 | Offline | Click "Continue" or "Retry" | A message or the same card; no blank page | 15 s |
| 32 | Offline | Set up BROWSER-ONLINE | The shared steps are done and this screen is in front again | 30 s |
| 33 | Offline | Reload | The page works | 30 s |
| 34 | Refresh | Reload after finishing the set-up | The set-up card does not come back | 30 s |

### Pass

The set-up could be finished or skipped, showed once, and said honestly what GitHub can do here.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the account and which card or notice showed.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Run `pnpm dev:accounts reset premium`.

## Flow CODE-HOME-02: The task box and everything around it

Covers: `web:/code`, `dialog:web/code-composer`, `menu:web/code-send`, `menu:web/code-permission`, `menu:web/code-model-panel`, `panel:web/code-draft-side-panel`, `dialog:web/cloud-code-page`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/code`, signed in as `premium`, set-up finished, window 1280 by 800, gate on Normal.
- State: managed environments may be off on this stack: then "Managed environments are not enabled on this deployment. Existing sessions stay readable." shows, starting a task is BLOCKED, and the menus below still open.
- Anchors: "What should we work on?"; the box with "Describe a task or ask a question"; under or beside it chips for repository, network access ("Cloud · Isolated"), approval mode and model; a microphone and a send button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the box "Describe a task or ask a question" | The cursor blinks; under it may be "Runs in the cloud. Your local files and credentials stay untouched." with a cross ("Dismiss hint") | 3 s |
| 2 | Click the cross ("Dismiss hint") | The line goes away | 3 s |
| 3 | Type `QA task` | The words are in the box and the send button ("Start the task") turns active | 3 s |
| 4 | Click "Add to this session" (the plus) | A menu with "Add images", "Add connectors", "MCP servers" and "Plan" ("Reads the code and proposes changes without making any") | 3 s |
| 5 | Press Escape | The menu closes | 2 s |
| 6 | Click the usage ring, when there is one | "Usage", "Context window", "Plan usage limits", "5-hour usage", "Weekly, all models", "Weekly, top model", "Resets in" times or "Usage is not available right now.", "See detailed breakdown" and, on some plans, "Upgrade" | 5 s |
| 7 | Press Escape | It closes | 2 s |
| 8 | Click the approval chip | "Approval mode" with "Ask first", "Ask for changes" and "Edit and run", and under "Account approval defaults" or "Task mode" the choice "Plan" | 3 s |
| 9 | Choose "Ask for changes" | The chip shows it | 3 s |
| 10 | Click the model chip | "Choose a model" with "Search models", "Favourites", "Default" and rows of models | 3 s |
| 11 | Type `zzzz` | No model row; then clear the field and the rows come back | 5 s |
| 12 | Hover a model row | A star that reads "Add ... to favourites"; a starred one reads "Remove ... from favourites"; a model of another kind may offer "New session with" its name | 3 s |
| 13 | Press Escape | The panel closes | 2 s |
| 14 | Click the chip "Select repository" or "No repository" | "Search repositories", a list or "Loading repositories", "Refresh repositories", "Manage repository access on GitHub", "Use a repository URL instead" and "Close repository picker". Without GitHub the list is empty with a notice | 10 s |
| 15 | Click "Use a repository URL instead" | Fields "Repository URL" with `https://github.com/owner/repository` and "Branch" with "Leave empty for the default branch", "Use this repository" and "Hide the repository URL". With a connected repository: "Change repository", "Change the branch", "Search branches", "Search or type a branch name", "Use this branch" | 3 s |
| 16 | Type `not a url` in "Repository URL" | The words stand in the field | 2 s |
| 17 | Click "Use this repository" | "Only public HTTPS GitHub repository URLs in owner/repository form are supported." | 5 s |
| 18 | Click "Hide the repository URL" | "Close repository picker" is on screen | 2 s |
| 19 | Click "Close repository picker" | The picker is gone | 3 s |
| 20 | Click the chip that starts with "Cloud" | "Network access" with "Isolated", "Trusted hosts" and "Full internet", each with a line; "Coding harness" with "No agent, Python 3, Node.js, git, curl, build-essential, GitHub CLI" under "Environments" and agents under "Coding agents", or "Managed Code is not configured for this deployment, so no harness can be started."; also "Local" ("AGI Desktop app only", "Download the desktop app", "Cannot run here") and "Open an empty environment" | 5 s |
| 21 | Choose "Full internet" | A box "I understand commands in this session can contact any internet host. The environment stays isolated and receives no AGI credentials." and "Extra allowed hosts" (`api.example.com, docs.example.com`, "Comma separated, each host in full, up to 10 hosts.") may show | 5 s |
| 22 | Look | With a coding agent chosen: "Your API key for this agent", "Model for this agent" with "Automatic", and "Uses your own key, kept in this session’s sandbox and not saved to your account.". Never type a real key | 3 s |
| 23 | Choose "Isolated" | The screen is ready for the next step | 2 s |
| 24 | Press Escape | The chip reads "Cloud · Isolated" | 3 s |
| 25 | Click the arrow beside send ("Send options") | "Start the task" with "Opens the session and starts the task." and "Send and stay here" with "Starts it in the background and keeps this page." | 3 s |
| 26 | Press Escape | It closes | 2 s |
| 27 | Click the side-panel button ("Side panel") if shown | A panel with "Browser", "Files", "Terminal", "iOS Simulator" (the file one may say "Files (⌘P)") and "Choose a local folder"; in a plain browser they may say they need AGI Desktop | 5 s |
| 28 | Click the microphone ("Start voice input") | The browser asks for the microphone, or "Voice input requires a supported Cloud session.". Do not allow | 5 s |
| 29 | Look | Under the microphone a "Microphone" list may offer devices | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 30 s |
| 31 | Loading | Open the repository chip | "Loading repositories" or a ring, then the list or notice | 30 s |
| 32 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 33 | Repeated press | Rapid-click "Start the task" with `QA rapid` typed | At most one session or one refusal. If environments are off: BLOCKED | 30 s |
| 34 | Session ends while idle | Set up SESSION-REVOKED | The shared steps are done and this screen is in front again | 60 s |
| 35 | Session ends while idle | Click "Start the task" | A sign-in page or a message that the session expired. No task starts; write whether "QA task" is still in the box | 60 s |
| 36 | Session ends mid-action | Type `Half a task` | The words stand in the field | 2 s |
| 37 | Session ends mid-action | Set up SESSION-END | The shared steps are done and this screen is in front again | 60 s |
| 38 | Session ends mid-action | Reload | The page or window is in front and has loaded | 60 s |
| 39 | Session ends mid-action | Set up SIGN-IN premium | The box is empty: logging out erases a task that was never sent | 60 s |
| 40 | Input limits | Type only spaces in an empty box | "Start the task" stays inactive | 3 s |
| 41 | Input limits | Paste 9000 letters into the box | It keeps 8000 at most | 5 s |
| 42 | Input limits | Clear | The field is empty | 2 s |
| 43 | Input limits | Type `<b>سلام😀` | The characters as typed | 3 s |
| 44 | Input limits | Paste 600 letters in "Repository URL" | The words stand in the field | 2 s |
| 45 | Input limits | Type `-bad branch` in "Branch" | The words stand in the field | 2 s |
| 46 | Input limits | Click "Use this repository" | The URL field stops at 500; "Branch must be a plain git ref: letters, digits, dot, dash, underscore and slash, starting with a letter or digit." or the URL message | 10 s |
| 47 | Empty | Click "Search repositories" with no GitHub | "The installed app can reach no repositories yet. Give it access to one on GitHub." or the notice of step 8 of flow 1 | 10 s |
| 48 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 49 | Error | Open the repository chip | "Repositories could not be loaded." or a red message | 30 s |
| 50 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 30 s |
| 51 | Error | Click "Refresh repositories" | The list or notice again | 30 s |
| 52 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 20 s |
| 53 | Offline | Click "Start the task" with words typed | A message; the words stay | 20 s |
| 54 | Offline | Set up BROWSER-ONLINE | Nothing is sent by itself | 10 s |
| 55 | Refresh | Reload | The typed task and chosen approval mode are still there, or write what was lost | 30 s |

### Pass

Every chip opened, showed only choices that work here or said why not, and no typed task was lost or sent twice.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the chip, the choices shown and the account.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, clear the box, choose "Ask first" and "Isolated" again, and unstar models you starred.

## Flow CODE-HOME-03: The session list

Covers: `web:/code`, `menu:web/code-rail`, `panel:web/code-rail-row`, `panel:web/agi-code-surface`, `dialog:web/code-customize-sidebar`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/code`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: steps that need a session in the list are BLOCKED while none can be made.
- Anchors: at the left the column with "Home", "Code", "New chat", "Search", "Artifacts", "Plugins", "More" and the list "Cloud", as wide as the list on Home, and the person, bell and usage ring at its foot.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Home" at the top of the left column ("Switch between Home and Code") | The chat home | 15 s |
| 2 | Click "Code" | The Code page again | 15 s |
| 3 | Click "More" | "Scheduled", "Your computer", "Use the terminal", "Open in the editor extension", "Work with local code" or "Edit sidebar". Write what is listed | 3 s |
| 4 | Click "Edit sidebar" | A window "Edit sidebar" with "Choose which items appear in your sidebar.", a switch for each item and "Done" | 3 s |
| 5 | Click the "Plugins" switch off | "Done" is on screen | 2 s |
| 6 | Click "Done" | "Plugins" left the column | 3 s |
| 7 | Open "Edit sidebar" again, turn "Plugins" on | "Close" is on screen | 5 s |
| 8 | Click the close cross ("Close") | "Plugins" is back | 5 s |
| 9 | Click "Filter sessions" | "Search sessions", "Status", "Environment", "Sort by" with "Last activity", "Created", "Title", a choice "All", "Show closed sessions" or "Hide closed sessions", and "Clear filters" | 3 s |
| 10 | Press Escape | The menu is gone | 2 s |
| 11 | Click "Filter sessions" | "Search sessions" stands first in the menu | 2 s |
| 12 | Click "Search sessions" | A field "Search sessions" with "Close search" | 3 s |
| 13 | Type `zzzz` | "No sessions match that search." | 3 s |
| 14 | Click "Close search" | The list as before | 3 s |
| 15 | Click the button beside the mark ("Toggle sidebar") | The column narrows; "Expand the session list" stands there | 3 s |
| 16 | Click "Expand the session list" | The column is back | 3 s |
| 17 | Right-click a session row, or click its three dots ("Session options") | "Rename", "Share", "Archive", "Delete"; rows group under "Pinned", "Archived" and "Needs you". Without a session: BLOCKED | 5 s |
| 18 | Click "Use the terminal" under "More" | A card or page about signing the CLI in | 10 s |
| 19 | Look in AGI Desktop with "AGI Code" on | The Code tab shows AGI Code itself, or the screen that says why it does not. "Earlier sessions" in Settings, "Desktop app", "General", leads to this page, whose column then starts with "Back to AGI Code". The steps are in `desktop/windows-tabs-and-panes.md`, flow DESK-CODE-01. In a browser neither is there | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 30 s |
| 21 | Loading | Reload | "Loading sessions" in the column, never "Sessions you start show up here." first | 30 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 23 | Repeated press | Rapid-click "New chat" | One empty home page, one row at most; nothing is created on the server: the gate counts no change | 10 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | The shared steps are done and this screen is in front again | 30 s |
| 25 | Session ends while idle | Click "More" | "Scheduled" is listed | 3 s |
| 26 | Session ends while idle | Click "Scheduled" | The sign-in page | 30 s |
| 27 | Session ends mid-action | Set up SIGN-IN premium | The shared steps are done and this screen is in front again | 60 s |
| 28 | Session ends mid-action | Click "Filter sessions" | "Search sessions" stands first in the menu | 5 s |
| 29 | Session ends mid-action | Click "Search sessions" | The field "Search sessions" has the cursor | 5 s |
| 30 | Session ends mid-action | Type `abc` | The words stand in the field | 2 s |
| 31 | Session ends mid-action | Set up SESSION-END | The shared steps are done and this screen is in front again | 60 s |
| 32 | Session ends mid-action | Reload | The sign-in page; after signing in the search box is closed | 60 s |
| 33 | Input limits | Click "Open session list" in the window at 390 by 844 (PHONE-WIDTH) | The column opens as a drawer | 10 s |
| 34 | Input limits | Type `<b>سلام😀` in "Search sessions" | "No sessions match that search." | 3 s |
| 35 | Empty | Look | "Sessions you start show up here." or "No open sessions." | 10 s |
| 36 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 37 | Error | Reload | A red message with "Retry" in the column or page | 30 s |
| 38 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 30 s |
| 39 | Error | Click "Retry" | The list | 30 s |
| 40 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 10 s |
| 41 | Offline | Click "Filter sessions" | The menu opens; nothing disappears | 10 s |
| 42 | Offline | Set up BROWSER-ONLINE | The list is as before | 10 s |
| 43 | Refresh | Click "Plugins" off | "Done" is on screen | 2 s |
| 44 | Refresh | Click "Done" | The screen is ready for the next step | 2 s |
| 45 | Refresh | Reload | "Plugins" is still off; turn it on again | 30 s |

### Pass

The column can be filtered, searched, folded and edited, and its choices survive a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add which menu and which line.

### Reset

1. Turn every sidebar item on, clear filters, expand the column, set up GATE-NORMAL and BROWSER-ONLINE.

## Flow CODE-SESSION-01: Work in a session

Covers: `web:/code/[sessionId]`, `dialog:web/cloud-code-page`, `menu:web/code-session`, `panel:web/code-transcript`, `panel:web/code-live-line`, `panel:web/code-turn-steps`, `panel:web/code-panes`, `dialog:web/code-session-sections`, `menu:web/approval-prompt`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/code`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: needs managed environments switched on. Without them every step after step 4 is BLOCKED ("no sandbox").
- Anchors: a title at the top with "Changes" and "Share"; the transcript; the box at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/code/qa-no-such-session` | "That session is not available. It may have been deleted." | 20 s |
| 2 | Open `http://localhost:3000/code` | The page or window is in front and has loaded | 180 s |
| 3 | Type `List the files` | The words stand in the field | 2 s |
| 4 | Click "Start the task" | "Preparing the environment", then "Initialized session" with "Set up a cloud container", "Started the coding agent" and, with a repository, "Cloning repository" and "Cloned the repository" | 180 s |
| 5 | Look | While it works: a live line, the box reads "The agent is working. Your next task can wait here." and a "Stop the task" button. Failures read "Could not set up a cloud container", "Could not clone the repository", "The repository was not cloned", "No repository was attached", "The coding agent was not started", "Provisioning did not finish", "The environment is still being prepared. Run the task again once it is ready." or "The environment could not be prepared." | 10 s |
| 6 | Look | When a card "Approval required" shows, it names the command and offers "Approve and continue" and "Deny" | 120 s |
| 7 | Click "Approve and continue" | The step runs and its result appears | 120 s |
| 8 | Click "Show every step" or choose "Verbose" under "Transcript view" | Each step is listed; a step may offer "Open" and a file name | 5 s |
| 9 | Choose "Normal" | The short view | 3 s |
| 10 | Hover your own answer text | "Copy" (then "Copied"), "Read aloud" (then "Stop reading") and "Run this task again" | 5 s |
| 11 | Click "Session actions" (three dots by the title) | "Artifacts", "Terminal", "Rename", "Normal", "Verbose", "Share", "Security scan", "Edit environment", "Archive", "Close session", "Delete" | 3 s |
| 12 | Click "Rename" | The title becomes a field ("Session title") with "Rename the session" and "Keep the current title" | 3 s |
| 13 | Type `QA renamed` | The words stand in the field | 2 s |
| 14 | Press Return | The title and the list row read "QA renamed" | 10 s |
| 15 | Click "Session actions" | "Edit environment" is on screen | 2 s |
| 16 | Click "Edit environment" | "Environment settings" with "Add repository…", "Download", and a state that may read "Failed" | 10 s |
| 17 | Press Escape, then "Close pane" on an open side pane | The pane closes | 5 s |
| 18 | Click "Session actions" | "Archive" is on screen | 2 s |
| 19 | Click "Archive" | "This session is archived. Unarchive it to keep working in this session." with "Unarchive" | 15 s |
| 20 | Click "Unarchive" | The box is back | 15 s |
| 21 | Click "Session actions" | "Close session" is on screen | 2 s |
| 22 | Click "Close session" | "Close this session?" with "The environment and its files are destroyed. Uncommitted work is lost and the session cannot be reopened. The transcript stays readable." | 5 s |
| 23 | Click "Close session" in the question | "This session is closed. Start a new one to keep working." with "New session" | 60 s |
| 24 | Click "Session actions" | "Delete" is on screen | 2 s |
| 25 | Click "Delete" | "Delete this session?" with "The transcript, every command it ran and its approvals go with it. Nothing here can be recovered.", "Delete session" and a box "Delete them too" when there is more to delete | 5 s |
| 26 | Click "Delete session" | The session left the list. An open session first says "Close or archive the session before deleting it." | 30 s |
| 27 | Look | A background task says "Task started in the background.", "Cloud task submitted.", "Cloud task needs approval.", "Cloud task needs attention." with "Open task"; other notices read "Waiting for your answer", "Set up a local model", "Open Capabilities", "Dismiss", "Choose a local folder" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 30 s |
| 29 | Loading | Open the session | "Opening session", then the transcript | 30 s |
| 30 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 31 | Repeated press | Triple-click "Approve and continue" on a new task | The command runs once | 120 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED with the session open | The shared steps are done and this screen is in front again | 60 s |
| 33 | Session ends while idle | Click the send button `QA` | A sign-in page or a message; after signing in the same session | 60 s |
| 34 | Session ends mid-action | Set up SESSION-END while a task runs | The shared steps are done and this screen is in front again | 120 s |
| 35 | Session ends mid-action | Reload | The sign-in page; after signing in the task is there once, finished or running | 120 s |
| 36 | Input limits | Type 200 letters as the new name, then nothing | The title stops at 120; an empty one is not saved | 20 s |
| 37 | Input limits | Type 8001 letters in the box | 8000 at most | 5 s |
| 38 | Empty | Look at a session with nothing run | The pane "Terminal" says "No commands have run in this session." | 10 s |
| 39 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 40 | Error | Click the send button a task | "Something went wrong. Try again." or a red message with "Retry"; your words stay | 30 s |
| 41 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 120 s |
| 42 | Error | Click "Retry" | The task runs once | 120 s |
| 43 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 20 s |
| 44 | Offline | Click "Stop the task" | A message; the task keeps its state | 20 s |
| 45 | Offline | Set up BROWSER-ONLINE | The transcript catches up; nothing is doubled | 30 s |
| 46 | Refresh | Reload while a task runs | The same transcript, with the running task | 60 s |

### Pass

A task ran once, asked before acting, and the session could be renamed, archived, closed and deleted with each consequence named first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the session title and the step line shown.

### Reset

1. Close and delete the sessions you made. Set up GATE-NORMAL and BROWSER-ONLINE.
