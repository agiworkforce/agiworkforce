# AGI Code on the web: home, sessions, transcript and message box

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-27

The page "Code": first set-up, the session list, the box that starts a task, the choices around it and a running session. The changes panel, pull request, sharing and security scan are in `code/web-code-changes-and-share.md`. A running session needs a cloud sandbox and GitHub, which the local stack does not have, so those steps are BLOCKED there.

## Covers

- `web:/code`
- `web:/chat/code`
- `panel:web/code-first-run-wizard`
- `panel:web/code-rail-project`
- `panel:web/code-git-hub-authorization-link`
- `menu:web/usage-ring`
- `panel:web/code-place-item`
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

## Flow CODE-HOME-01: First set-up and the home page

Covers: `web:/code`, `web:/chat/code`, `panel:web/code-first-run-wizard`, `panel:web/code-git-hub-authorization-link`, `outside:github/app-install`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/code`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: the account has never opened Code. A free account sees "AGI Code is on paid plans" instead.
- Anchors: either the set-up card "Set up AGI Code", or the start page with "What should we work on?" right above the message box (on a phone the box is at the foot).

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
| 9 | Look | With GitHub not connected, one row "Connect GitHub to use your repositories" under the box (on a phone above it) with "Your draft stays here. Finish in the new tab, then refresh repositories.", or the words "GitHub is not configured" and "This deployment has no GitHub App, so repositories cannot be listed. A public repository URL still works.". Write which | 5 s |
| 10 | Look | The other GitHub notices are "GitHub account linking is not available", "Finish connecting GitHub" with "Finish GitHub authorization", "Reconnect GitHub", "Review GitHub access" and "Approve updated access", with "Your draft stays here. Finish in the new tab, then refresh repositories.". Under the repository list, "Some repositories in these accounts could not be read. If one is missing, reconnect GitHub:" names the accounts. Each needs a connected GitHub app: BLOCKED | 3 s |
| 11 | Look | A connected account with one repository sees "Two steps to work in your repository" with "Connect your GitHub account", "Install the GitHub app" and "Connect GitHub". GitHub's own install page opens there: do not install anything. BLOCKED | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 30 s |
| 13 | Loading | Reload | A loading state ("Loading chats" in the list), then the page; the set-up card never flashes over a set-up account | 30 s |
| 14 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 15 | Repeated press | Run `pnpm dev:accounts reset premium` | Terminal is ready for the next command | 10 s |
| 16 | Repeated press | Reload | "Get started" is on screen | 10 s |
| 17 | Repeated press | Rapid-click "Get started" | One step forward only: "Connect your terminal" | 10 s |
| 18 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 60 s |
| 19 | Session ends while idle | Click "Continue" or the box | The screen is ready for the next step | 2 s |
| 20 | Session ends while idle | Reload | The sign-in page; after Set up SIGN-IN premium you are back on Code | 60 s |
| 21 | Session ends mid-action | Set up SESSION-END on "Connect GitHub" | The shared steps are done and this screen is in front again | 30 s |
| 22 | Session ends mid-action | Click "Skip this step" | A sign-in page or the home page that then asks to sign in; no other account's sessions | 30 s |
| 23 | Input limits | Look | The set-up card has no field to type in | 3 s |
| 24 | Empty | Look at the session list | "Chats you start show up here." | 10 s |
| 25 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 26 | Error | Reload | "Something went wrong. Try again." with "Retry", or an error page. Write which | 30 s |
| 27 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 30 s |
| 28 | Error | Click "Retry" or reload | The page | 30 s |
| 29 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 15 s |
| 30 | Offline | Click "Continue" or "Retry" | A message or the same card; no blank page | 15 s |
| 31 | Offline | Set up BROWSER-ONLINE | The shared steps are done and this screen is in front again | 30 s |
| 32 | Offline | Reload | The page works | 30 s |
| 33 | Refresh | Reload after finishing the set-up | The set-up card does not come back | 30 s |

### Pass

The set-up could be finished or skipped, showed once, and said honestly what GitHub can do here.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the account and which card or notice showed.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Run `pnpm dev:accounts reset premium`.

## Flow CODE-HOME-02: The task box and everything around it

Covers: `web:/code`, `dialog:web/code-composer`, `menu:web/usage-ring`, `panel:web/code-place-item`, `menu:web/code-send`, `menu:web/code-permission`, `menu:web/code-model-panel`, `panel:web/code-draft-side-panel`, `dialog:web/cloud-code-page`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/code`, signed in as `premium`, set-up finished, window 1280 by 800, gate on Normal.
- State: managed environments may be off on this stack: then a card right above the box says "You cannot start a new chat in AGI Code here right now." and "Your earlier chats stay here, and you can still open and read them.", the box stays where it was, starting a task is BLOCKED, and the menus below still open.
- Anchors: "What should we work on?"; the box with "Ask AGI" (read "Message input"), the plus at its left, the microphone and send at its right; one row under it with "Choose a repository" and "Cloud, no internet" at the left, the model and the permission as plain words at the right. On a phone the left words are icons.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the box "Ask AGI" | The cursor blinks | 3 s |
| 2 | Look at the row under the box | The place, the model and the permission stand there once each, without a company mark and without arrows | 3 s |
| 3 | Type `QA task` | The words are in the box and the send button ("Start the task") turns active | 3 s |
| 4 | Click the plus (read "Add attachments and tools") | In a browser a menu with "Add connectors" only. In AGI Desktop also "Add images" for a chat in a folder on this computer, and "MCP servers" | 3 s |
| 5 | Press Escape | The menu closes | 2 s |
| 6 | Click the grey and white ring at the foot of the list | The Settings window on Usage. A chat on this computer in AGI Desktop also has a ring in the row under its box, with "Usage", "Context window", "Plan usage limits", "5-hour usage", "Weekly, all models", "Weekly, top model", "Resets in" times or "Usage is not available right now.", "See detailed breakdown" and, on some plans, "Upgrade" | 5 s |
| 7 | Close the window | The start page again, the words still in the box | 2 s |
| 8 | Click the permission word at the right end of the row under the box | "Tool approvals", the same list as on Home, with "Ask first", "Ask for changes" and "Routine actions", a grey tick at the one in use, the numbers 1 to 3 and "Applies to every chat and session on this account."; below a line "Plan" ("Reads the code and proposes changes without making any"). A number key picks its row. "Routine actions" is missing where the workspace does not allow it | 3 s |
| 9 | Choose "Ask for changes" | The row shows it | 3 s |
| 10 | Click the model word in the row under the box | "Choose a model" with "Search models", "Favorites", "Default" and rows of models | 3 s |
| 11 | Type `zzzz` | No model row; then clear the field and the rows come back | 5 s |
| 12 | Hover a model row | A star that reads "Add ... to favorites"; a starred one reads "Remove ... from favorites"; a model of another kind may offer "New chat with" its name | 3 s |
| 13 | Press Escape | The panel closes | 2 s |
| 14 | Click "Choose a repository" in the row under the box | "Search repositories", a list or "Loading repositories", "Refresh repositories", "Manage repository access on GitHub", "Use a repository URL instead" and "Close repository picker". Without GitHub the list is empty with a notice | 10 s |
| 15 | Click "Use a repository URL instead" | Fields "Repository URL" with `https://github.com/owner/repository` and "Branch" with "Leave empty for the default branch", "Use this repository" and "Hide the repository URL". With a connected repository: "Change repository", "Change the branch", "Search branches", "Search or type a branch name", "Use this branch" | 3 s |
| 16 | Type `not a url` in "Repository URL" | The words stand in the field | 2 s |
| 17 | Click "Use this repository" | "Only public HTTPS GitHub repository URLs in owner/repository form are supported." | 5 s |
| 18 | Click "Hide the repository URL" | "Close repository picker" is on screen | 2 s |
| 19 | Click "Close repository picker" | The picker is gone | 3 s |
| 20 | Click the word that starts with "Cloud" | "Cloud" with "No internet" ("What AGI runs here cannot open a website or download anything."), "Code sites only" and "Full internet", each with a line, and "Edit environment", which opens a window with "Internet", the same three choices, each with a round mark at its left, and "Agent that does the work" with "AGI, with the usual tools", other tools under "AGI, with other tools" and agents under "Other agents", or "No other agent can be chosen here right now."; also "Local" (in AGI Desktop with the folders and "Add a folder", which reads "Choosing…" while you choose; in a browser "AGI Desktop app only", "Download the desktop app", "Cannot run here") and "Open an empty environment" | 5 s |
| 21 | Choose "Full internet" | A box "I understand commands in this chat can contact any internet host. The environment stays isolated and receives no AGI credentials." and with the other two choices "More websites AGI may open" (`api.example.com, docs.example.com`, "Write the addresses with commas between them, up to 10.") | 5 s |
| 22 | Look | With a coding agent chosen: "Your API key for this agent", "Model for this agent" with "Automatic", and "Uses your own key, kept in this chat’s sandbox and not saved to your account.". Never type a real key | 3 s |
| 23 | Choose "No internet" | The screen is ready for the next step | 2 s |
| 24 | Press Escape | The row reads "Cloud, no internet" | 3 s |
| 25 | Click the three dots left of the microphone ("Send options", there once something is typed) | "Start the task" with "Opens the chat and starts the task." and "Send and stay here" with "Starts it in the background and keeps this page." | 3 s |
| 26 | Press Escape | It closes | 2 s |
| 27 | Click the side-panel button ("Side panel") if shown | A panel with "Browser", "Files", "Terminal", "iOS Simulator" (the file one may say "Files (⌘P)") and "Choose a local folder"; in a plain browser they may say they need AGI Desktop | 5 s |
| 28 | Click the microphone ("Start voice input") | The browser asks for the microphone, or "Voice input requires a supported Cloud chat.". Do not allow | 5 s |
| 29 | Look | Under the microphone a "Microphone" list may offer devices | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 30 s |
| 31 | Loading | Open "Choose a repository" | "Loading repositories" or a ring, then the list or notice | 30 s |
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
| 49 | Error | Open "Choose a repository" | "Couldn't load your repositories. Try again, or paste a URL." with "Try again" or a red message | 30 s |
| 50 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 30 s |
| 51 | Error | Click "Refresh repositories" | The list or notice again | 30 s |
| 52 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 20 s |
| 53 | Offline | Click "Start the task" with words typed | A message; the words stay | 20 s |
| 54 | Offline | Set up BROWSER-ONLINE | Nothing is sent by itself | 10 s |
| 55 | Refresh | Reload | The typed task and chosen approval mode are still there, or write what was lost | 30 s |

### Pass

Every choice opened, showed only choices that work here or said why not, and no typed task was lost or sent twice.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the word you clicked, the choices shown and the account.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, clear the box, choose "Ask first" and "No internet" again, and unstar models you starred.

## Flow CODE-HOME-03: The session list

Covers: `web:/code`, `menu:web/code-rail`, `panel:web/code-rail-row`, `panel:web/agi-code-surface`, `dialog:web/code-customize-sidebar`, `panel:web/code-rail-project`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/code`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: steps that need a session in the list are BLOCKED while none can be made.
- Anchors: at the left the column with "AGI", the switch "Home" and "Code", then "New chat", "Search", "Scheduled", "Artifacts", "More" and the list "Cloud" with each repository as a row with a folder, as wide as the list on Home and with its first rows in the same places, and the person and the usage ring at its foot.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Home" at the top of the left column ("Switch between Home and Code") | The chat home | 15 s |
| 2 | Click "Code" | The Code page again | 15 s |
| 3 | Click "More" | "Plugins", "Your computer", "Use the terminal", "Open in the editor extension", "Work with local code" or "Edit sidebar". Write what is listed | 3 s |
| 4 | Click "Edit sidebar" | A window "Edit sidebar" with "Choose which items appear in your sidebar.", a switch for each item and "Done" | 3 s |
| 5 | Click the "Plugins" switch on | "Done" is on screen | 2 s |
| 6 | Click "Done" | "Plugins" stands in the column | 3 s |
| 7 | Open "Edit sidebar" again, turn "Plugins" off | "Close" is on screen | 5 s |
| 8 | Click the close cross ("Close") | "Plugins" is back under "More" | 5 s |
| 9 | Click "Filter chats" | "Search chats", "Status", "Environment", "Sort by" with "Last activity", "Created", "Title", a choice "All", "Show closed chats" or "Hide closed chats", and "Clear filters" | 3 s |
| 10 | Press Escape | The menu is gone | 2 s |
| 11 | Click "Filter chats" | "Search chats" stands first in the menu | 2 s |
| 12 | Click "Search chats" | A field "Search chats" with "Close search" | 3 s |
| 13 | Type `zzzz` | "No chats match that search." | 3 s |
| 14 | Click "Close search" | The list as before | 3 s |
| 15 | Click the button at the top left ("Close list") | The column is gone; the button stands in the same place as "Open list", with "New chat" beside it | 3 s |
| 16 | Click "Open list" | The column is back | 3 s |
| 17 | Press Command Shift O | The Code page with an empty box, not a chat on Home | 5 s |
| 18 | Right-click a session row, or click its three dots ("Chat options") | "Rename", "Share", "Archive", "Delete"; rows group under "Pinned", "Archived" and "Needs you". Without a session: BLOCKED | 5 s |
| 19 | Click "Use the terminal" under "More" | A card or page about signing the CLI in | 10 s |
| 20 | Look in AGI Desktop with "AGI Code" on | The Code tab shows AGI Code itself, or the screen that says why it does not. "Earlier sessions" in Settings, "Desktop app", "General", leads to this page, whose column then starts with "Back to AGI Code". The steps are in `desktop/windows-tabs-and-panes.md`, flow DESK-CODE-01. In a browser neither is there | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 30 s |
| 22 | Loading | Reload | "Loading chats" in the column, never "Chats you start show up here." first | 30 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 24 | Repeated press | Rapid-click "New chat" | One empty home page, one row at most; nothing is created on the server: the gate counts no change | 10 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | The shared steps are done and this screen is in front again | 30 s |
| 26 | Session ends while idle | Look at the column | "Scheduled" is listed | 3 s |
| 27 | Session ends while idle | Click "Scheduled" | The sign-in page | 30 s |
| 28 | Session ends mid-action | Set up SIGN-IN premium | The shared steps are done and this screen is in front again | 60 s |
| 29 | Session ends mid-action | Click "Filter chats" | "Search chats" stands first in the menu | 5 s |
| 30 | Session ends mid-action | Click "Search chats" | The field "Search chats" has the cursor | 5 s |
| 31 | Session ends mid-action | Type `abc` | The words stand in the field | 2 s |
| 32 | Session ends mid-action | Set up SESSION-END | The shared steps are done and this screen is in front again | 60 s |
| 33 | Session ends mid-action | Reload | The sign-in page; after signing in the search box is closed | 60 s |
| 34 | Input limits | Click "Open list" in the window at 390 by 844 (PHONE-WIDTH) | The column opens as a drawer | 10 s |
| 35 | Input limits | Type `<b>سلام😀` in "Search chats" | "No chats match that search." | 3 s |
| 36 | Empty | Look | "Chats you start show up here." or "No open chats." | 10 s |
| 37 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 38 | Error | Reload | A red message with "Retry" in the column or page | 30 s |
| 39 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 30 s |
| 40 | Error | Click "Retry" | The list | 30 s |
| 41 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 10 s |
| 42 | Offline | Click "Filter chats" | The menu opens; nothing disappears | 10 s |
| 43 | Offline | Set up BROWSER-ONLINE | The list is as before | 10 s |
| 44 | Refresh | Click "Artifacts" off | "Done" is on screen | 2 s |
| 45 | Refresh | Click "Done" | The screen is ready for the next step | 2 s |
| 46 | Refresh | Reload | "Artifacts" is still off; turn it on again | 30 s |

### Pass

The column can be filtered, searched, folded and edited, and its choices survive a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add which menu and which line.

### Reset

1. Turn every sidebar item on, clear filters, expand the column, set up GATE-NORMAL and BROWSER-ONLINE.

## Flow CODE-SESSION-01: Work in a session

Covers: `web:/code/[sessionId]`, `dialog:web/cloud-code-page`, `menu:web/code-session`, `panel:web/code-transcript`, `panel:web/code-live-line`, `panel:web/code-turn-steps`, `panel:web/code-panes`, `dialog:web/code-session-sections`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/code`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: needs managed environments switched on. Without them every step after step 4 is BLOCKED ("no sandbox").
- Anchors: a title at the top with "Changes" and "Share"; the transcript; the box at the bottom. Under the box at the left the repository, the branch and "Cloud" with its internet choice. On a phone only the repository stands there, and a tap opens "Where this chat works" with "Repository", "Branch" and "Runs in".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/code/qa-no-such-session` | "That chat is not available. It may have been deleted." | 20 s |
| 2 | Open `http://localhost:3000/code` | The page or window is in front and has loaded | 180 s |
| 3 | Type `List the files` | The words stand in the field | 2 s |
| 4 | Click "Start the task" | "Preparing the environment", then "Chat set up" with "Set up a cloud container", "Started the coding agent" and, with a repository, "Cloning repository" and "Cloned the repository" | 180 s |
| 5 | Look | While it works: a live line, the box reads "You can write your next message. Send it when this is done." and a "Stop the task" button; Enter keeps your words in the box and says the same sentence above them, Escape in the box stops the task. Failures read "Could not set up a cloud container", "Could not clone the repository", "The repository was not cloned", "No repository was attached", "The coding agent was not started", "Provisioning did not finish", "The environment is still being prepared. Run the task again once it is ready." or "The environment could not be prepared." | 10 s |
| 6 | Look | When AGI asks, a card "Run this command?" stands in the place of the message box, shows the command and offers "Deny", "Allow" and three dots ("More answers") with "Say what to change", which brings the box back under the card | 120 s |
| 7 | Click "Allow" | The step runs and its result appears | 120 s |
| 8 | Click "Show every step" or choose "Verbose" under "Transcript view" | Each step is listed; a step may offer "Open" and a file name | 5 s |
| 9 | Choose "Normal" | The short view | 3 s |
| 10 | Hover your own answer text | "Copy" (then "Copied"), "Read aloud" (then "Stop reading") and "Run this task again" | 5 s |
| 11 | Click "Chat actions" (three dots by the title) | "Artifacts", "Terminal", "Rename", "Normal", "Verbose", "Share", "Security scan", "Edit environment", "Archive", "Close chat", "Delete" | 3 s |
| 12 | Click "Rename" | The title becomes a field ("Chat title") with "Rename the chat" and "Keep the current title" | 3 s |
| 13 | Type `QA renamed` | The words stand in the field | 2 s |
| 14 | Press Return | The title and the list row read "QA renamed" | 10 s |
| 15 | Click "Chat actions" | "Edit environment" is on screen | 2 s |
| 16 | Click "Edit environment" | "Environment settings" with "Add repository…", "Download", and a state that may read "Failed" | 10 s |
| 17 | Press Escape, then "Close pane" on an open side pane | The pane closes | 5 s |
| 18 | Click "Chat actions" | "Archive" is on screen | 2 s |
| 19 | Click "Archive" | "This session is archived. Unarchive it to keep working in this session." with "Unarchive" | 15 s |
| 20 | Click "Unarchive" | The box is back | 15 s |
| 21 | Click "Chat actions" | "Close chat" is on screen | 2 s |
| 22 | Click "Close chat" | "Close this chat?" with "The environment and its files are destroyed. Uncommitted work is lost and the chat cannot be reopened. The transcript stays readable." | 5 s |
| 23 | Click "Close chat" in the question | "This chat is closed. Start a new one to keep working." in the place of the box, with "New chat" | 60 s |
| 24 | Click "Chat actions" | "Delete" is on screen | 2 s |
| 25 | Click "Delete" | "Delete this chat?" with "The transcript, every command it ran and its approvals go with it. Nothing here can be recovered.", "Delete chat" and a box "Delete them too" when there is more to delete | 5 s |
| 26 | Click "Delete chat" | The session left the list. An open session first says "Close or archive the chat before deleting it." | 30 s |
| 27 | Look | A background task says "Task started in the background.", "Cloud task submitted.", "Cloud task needs approval.", "Cloud task needs attention." with "Open task"; other notices read "Waiting for your answer", "Set up a local model", "Open Capabilities", "Dismiss", "Choose a local folder" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 30 s |
| 29 | Loading | Open the session | "Opening chat", then the transcript | 30 s |
| 30 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 31 | Repeated press | Triple-click "Allow" on a new task | The command runs once | 120 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED with the session open | The shared steps are done and this screen is in front again | 60 s |
| 33 | Session ends while idle | Click the send button `QA` | A sign-in page or a message; after signing in the same session | 60 s |
| 34 | Session ends mid-action | Set up SESSION-END while a task runs | The shared steps are done and this screen is in front again | 120 s |
| 35 | Session ends mid-action | Reload | The sign-in page; after signing in the task is there once, finished or running | 120 s |
| 36 | Input limits | Type 200 letters as the new name, then nothing | The title stops at 120; an empty one is not saved | 20 s |
| 37 | Input limits | Type 8001 letters in the box | 8000 at most | 5 s |
| 38 | Empty | Look at a session with nothing run | The pane "Terminal" says "No commands have run in this chat." | 10 s |
| 39 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 40 | Error | Click the send button a task | "Something went wrong. Try again." or a red message with "Retry"; your words stay | 30 s |
| 41 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 120 s |
| 42 | Error | Click "Retry" | The task runs once | 120 s |
| 43 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 20 s |
| 44 | Offline | Click "Stop the task" | A message; the task keeps its state | 20 s |
| 45 | Offline | Set up BROWSER-ONLINE | The transcript catches up; nothing is doubled | 30 s |
| 46 | Refresh | Reload while a task runs | The same transcript, with the running task | 60 s |
| 47 | Refresh | Set up SECOND-TAB while a task runs | A second tab is in front | 20 s |
| 48 | Refresh | Open the address of the same chat there | The same chat in both tabs | 30 s |
| 49 | Refresh | Switch to the first tab | The task still runs | 5 s |
| 50 | Refresh | Type `QA here` as the new name (steps 11 to 14) | The title and the list row read "QA here", and the row stays at its place | 10 s |
| 51 | Refresh | Switch to the second tab | The same chat | 5 s |
| 52 | Refresh | Type `QA there` as the new name | The title and the list row read "QA there" | 10 s |
| 53 | Refresh | Switch to the first tab while the task runs | "QA there" shows by itself in the title and in the list | 20 s |

### Pass

A task ran once, asked before acting, and the session could be renamed, archived, closed and deleted with each consequence named first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the session title and the step line shown.

### Reset

1. Close and delete the sessions you made. Set up GATE-NORMAL and BROWSER-ONLINE.
