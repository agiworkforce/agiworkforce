# VS Code: the AGI Code view, the message box, sessions and signing in

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The chat view of the AGI Code extension: its first screen, the message box and its menus, the list of sessions, the more menu and signing in. Approvals, the `@agi` participant, dictation and the other panels are in `vscode/approvals-and-panels.md`, the commands of the Command Palette in the three `vscode/commands` files, settings in `vscode/settings.md`.

**Set up for this file.** **VSC-START**, once, by a person or by an agent's shell, in the repository's folder. It makes a separate VS Code with its own settings, its own `agi` and its own folder under `~/agi-qa-vscode`, and points all of it at the local stack, so nothing reaches the live service. "Start the stack" of the README runs first.

1. `scripts/dev/heavy-job.sh cargo install --path apps/cli --bin agi --root ~/agi-qa-vscode` builds the CLI.
2. `scripts/dev/heavy-job.sh pnpm --filter agi-workforce package` writes `apps/extension-vscode/agi-workforce-<version>.vsix`, and `pnpm --filter agi-workforce verify:package` checks it.
3. `mkdir -p ~/agi-qa-vscode/data/User ~/agi-qa-vscode/home ~/agi-qa-vscode/vscode-proj`
4. Write these lines, and nothing else, to `~/agi-qa-vscode/data/User/settings.json`:

   ```json
   {
     "agiWorkforce.apiEndpoint": "http://localhost:3000/api/llm/v1",
     "agiWorkforce.cliPath": "~/agi-qa-vscode/bin/agi",
     "agiWorkforce.model": "agi-test-model"
   }
   ```

5. In `~/agi-qa-vscode/vscode-proj`: `printf 'export function add(a, b) {\n  return a - b;\n}\n\nexport function label(n) {\n  return "n=" + n;\n}\n' > app.js`, `printf '{"scripts":{"test":"echo ok"}}\n' > package.json`, then `git init -q -b main`, `git add -A` and `git -c user.name=QA -c user.email=qa@example.com commit -qm base`.
6. `code --user-data-dir ~/agi-qa-vscode/data --extensions-dir ~/agi-qa-vscode/ext --install-extension` and the path of the file from step 2. It says "was successfully installed". By hand instead: in the window of step 7 press Command Shift X, click the three dots at the top of that view, click "Install from VSIX..." and choose the file.
7. Start it, every time, with this line and no other, because without the two values it would open your own AGI files: `AGIWORKFORCE_HOME=~/agi-qa-vscode/home AGIWORKFORCE_NO_KEYRING=1 code --user-data-dir ~/agi-qa-vscode/data --extensions-dir ~/agi-qa-vscode/ext ~/agi-qa-vscode/vscode-proj`

**VSC-FRESH** makes the first start happen again: quit that VS Code, delete `~/agi-qa-vscode/data` and `~/agi-qa-vscode/home`, then do steps 3, 4 and 7. **PALETTE name** means: press Command Shift P, type the name, and click the line with exactly that name. If no line has exactly that name, press Escape and write that it was not offered; never press Return on another line. **An agent that may only click in VS Code** writes settings and files with its shell, and a person does each row that starts with Type, Paste, Clear, Press or PALETTE; without a person those rows are BLOCKED.

## Covers

- `view:vscode/sidebar`, `walkthrough:vscode/install-cli`, `walkthrough:vscode/open-developer-session`
- `walkthrough:vscode/understand-task-handoff`, `walkthrough:vscode/review-changes`
- `walkthrough:vscode/review-trust-boundary`, `walkthrough:vscode/set-up-memory`, `outside:vscode/workspace-trust`
- `panel:vscode/webview-content-surface-menu-rows`, `panel:vscode/webview-content-get-webview-content`

## Flow VSC-CHAT-01: Open the view for the first time

Covers: `view:vscode/sidebar`, `walkthrough:vscode/install-cli`, `walkthrough:vscode/open-developer-session`, `walkthrough:vscode/understand-task-handoff`, `walkthrough:vscode/review-changes`, `walkthrough:vscode/review-trust-boundary`, `walkthrough:vscode/set-up-memory`, `outside:vscode/workspace-trust`, `panel:vscode/webview-content-surface-menu-rows`, `panel:vscode/webview-content-get-webview-content`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up VSC-FRESH, window 1280 by 800, gate on Normal.
- State: Nobody is signed in to the extension, and VS Code has never seen the folder.
- Anchors: the column of icons at the far left with the AGI symbol; the file list with `app.js`; the bar at the bottom.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | VS Code asks "Do you trust the authors of the files in this folder?" | 20 s |
| 2 | Click "No, I don't trust the authors" | The question closes and the bottom bar shows "Restricted Mode" | 10 s |
| 3 | Hover the AGI symbol in the far left column | A small label "AGI Code" | 5 s |
| 4 | Click the AGI symbol in the far left column | The view opens beside the column with "Review this workspace first" in its middle and, above that, a box "Workspace is in Restricted Mode" with "Manage trust", "Try again" and "Get help" | 30 s |
| 5 | Look | The message box at the bottom reads "Trust this workspace to start chatting" and is greyed out | 5 s |
| 6 | Look | A card "Getting started" under the middle text, whose first line reads "Trust this workspace so AGI can read files and run tools" | 5 s |
| 7 | Click "Manage trust" in the box "Workspace is in Restricted Mode" | VS Code opens its own tab about trust, with a button "Trust" | 10 s |
| 8 | Click "Trust" in that tab | The box is gone, and the view says "Start a conversation" and "Ask about your code or describe a change." | 40 s |
| 9 | Look | Under "Start a conversation" stand "Sign in to AGI", "Use your own key" and "Use a local model", and a button "Sign in" stands at the top right of the view | 5 s |
| 10 | Look | The card's first line now reads "Workspace trusted and the AGI CLI is running" with a filled mark; the line "Sign in, or use your own key or a local model" has an empty one | 10 s |
| 11 | Look | The card also says "Choose how actions are approved" with "Mode" beside it, and "Proposed edits open in VS Code's diff view before you accept them" | 5 s |
| 12 | Click "Mode" on the card | A menu opens above the message box with the headings "Mode" and "Reasoning effort" | 5 s |
| 13 | Press Escape | The menu closes | 5 s |
| 14 | Click "Use a local model" | The sheet "Models" opens above the message box, with "agi-test-model" in it | 10 s |
| 15 | Press Escape | The sheet closes | 5 s |
| 16 | Click "Use your own key" | A list at the top of the window titled "AGI Code, Provider API keys" with one line for each provider, each "No key" | 10 s |
| 17 | Press Escape | The list closes and no key was asked for | 5 s |
| 18 | Click "Permission docs" at the bottom of the card | The browser opens the documentation on `localhost:3000` | 20 s |
| 19 | Switch to the VS Code window | The view is as before | 5 s |
| 20 | Click "Privacy & data controls" at the bottom of the card | The browser opens the sign-in page of `localhost:3000`, since the browser is signed out | 20 s |
| 21 | Switch to the VS Code window | The view is as before | 5 s |
| 22 | Click "Get help" at the bottom of the card | The browser opens the help centre on `localhost:3000` | 20 s |
| 23 | Switch to the VS Code window | The view is as before | 5 s |
| 24 | Click the cross at the top right of the card ("Dismiss", read aloud as "Dismiss getting started") | The card is gone | 5 s |
| 25 | Set up PALETTE `Welcome: Open Walkthrough...` | A list of walkthroughs with "Get started with AGI Code" | 10 s |
| 26 | Choose "Get started with AGI Code" | A tab with six steps: "Install the AGI CLI", "Work in this repository", "Follow background work from the IDE", "Turn intent into a reviewed change", "Choose what runs without asking" and "Decide what AGI remembers" | 10 s |
| 27 | Click the step "Install the AGI CLI" | Its text and the button "Install AGI CLI" | 5 s |
| 28 | Click the button "Install AGI CLI" | A note "AGI Code: No signed AGI CLI release is published yet, so there is nothing to install." and nothing is installed | 20 s |
| 29 | Click the step "Work in this repository" | Its text and the button "Open chat" | 5 s |
| 30 | Click the button "Open chat" | The AGI Code view comes to the front | 10 s |
| 31 | Click the step "Follow background work from the IDE" | Its text and the button "Show Cloud Tasks" | 5 s |
| 32 | Click the button "Show Cloud Tasks" | A list titled "AGI Code, Cloud tasks" with one line, "Sign in to see your cloud tasks" | 15 s |
| 33 | Press Escape | The list closes | 5 s |
| 34 | Click the step "Turn intent into a reviewed change" | Its text and the button "Open chat" | 5 s |
| 35 | Click the step "Choose what runs without asking" | Its text and the button "Open Account & usage" | 5 s |
| 36 | Click the button "Open Account & usage" | A list titled "AGI Code, Account & Usage" with "Sign in to AGI Cloud" in it | 20 s |
| 37 | Press Escape | The list closes | 5 s |
| 38 | Click the step "Decide what AGI remembers" | Its text and the button "Open Memory" | 5 s |
| 39 | Click the button "Open Memory" | A list titled "AGI Code, Memory" | 10 s |
| 40 | Press Escape | The list closes | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 41 | Loading | Set up PALETTE `Developer: Reload Window` | The view says "Checking the developer runtime…" and "Connecting to the CLI for this workspace.", then "Start a conversation" without a step in between that is empty | 60 s |
| 42 | Repeated press | Double-click the AGI symbol in the far left column | The view hides and shows again; there is still one AGI symbol and one view | 10 s |
| 43 | Session ends while idle | Not applicable: nobody is signed in during this flow; signing out is in VSC-CHAT-03. | - | - |
| 44 | Session ends mid-action | Not applicable: nobody is signed in during this flow; signing out is in VSC-CHAT-03. | - | - |
| 45 | Input limits | Not applicable: the first screen has no field that takes words before the folder is trusted; the message box is in VSC-CHAT-02. | - | - |
| 46 | Empty | Look | There is no "Recent chats" under the headline, because no chat was made yet | 5 s |
| 47 | Error | Quit the VS Code window under test | The window is gone | 10 s |
| 48 | Error | Run `mv ~/agi-qa-vscode/bin/agi ~/agi-qa-vscode/bin/agi-away` | The command returns with no words | 2 s |
| 49 | Error | Set up VSC-START, step 7 only | A box "Developer runtime needs setup" with "Install CLI", "Try again" and "Get help", and the message box reads "Set up the developer runtime to start chatting" | 60 s |
| 50 | Error | Run `cp /usr/bin/false ~/agi-qa-vscode/bin/agi` | The command returns with no words | 2 s |
| 51 | Error | Click "Try again" | The box stays, and its first button now reads "Open setup": a file is there but it is not the CLI | 60 s |
| 52 | Error | Run `mv -f ~/agi-qa-vscode/bin/agi-away ~/agi-qa-vscode/bin/agi` | The command returns with no words | 2 s |
| 53 | Error | Click "Try again" | It reads "Checking…", then the box goes away and "Start a conversation" is back | 60 s |
| 54 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 55 | Offline | Set up PALETTE `Developer: Reload Window` | "Start a conversation" is back: the CLI and a Local model need no connection | 60 s |
| 56 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 57 | Refresh | Set up PALETTE `Developer: Reload Window` | The folder is still trusted and the dismissed card stays away | 60 s |

### Pass

The view said why it could not work before the folder was trusted, worked after it, and nothing was installed or signed in to without a press.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run "AGI Code: Show Getting Started" to see the card again, or Set up VSC-FRESH to start from nothing.

## Flow VSC-CHAT-02: Write, send, queue, stop and use the menus

Covers: `panel:vscode/webview-content-surface-menu-rows`, `panel:vscode/webview-content-get-webview-content`

First run: to confirm

### Preconditions and visual anchors

- Start: the AGI Code view, set up VSC-START, the folder trusted.
- State: A new chat ("New chat", the plus at the top right), mode "Edit and run", an empty message box, `app.js` open in the editor with no words highlighted.
- Anchors: the word "Chat", or the name of the chat, at the top left of the view; the message box at the bottom with a row of buttons inside it; under the box, where the chat runs.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | The message box shows the grey words "Describe a task. @ adds files, / runs commands" | 5 s |
| 2 | Look | Inside the box, from left to right: a plus ("Attach or use tools"), the mode "Edit and run" ("Mode: Edit and run"), the model button "agi-test-model" ("Model: agi-test-model"), and at the right the send arrow ("Send", resting shows "Send (Enter)"), greyed out | 10 s |
| 3 | Click the model button | A list opens over the button: a field "Search models", a line "Filters" with "All models", the line "Auto" with the AGI symbol, and the heading "On this device" with "agi-test-model" ticked. No "Reasoning effort" stands at the bottom, since the test model takes none | 15 s |
| 4 | Click "Filters" | Small buttons to filter by appear under the line | 5 s |
| 5 | Press Escape | The sheet closes and the model is unchanged | 5 s |
| 6 | Click in the message box | The cursor blinks in it | 5 s |
| 7 | Type `QA long` | The words are in the box and the send arrow is no longer greyed out | 5 s |
| 8 | Press Return | "QA long" stands in the conversation, numbered lines appear, the send button now reads "Queue", and a stop button ("Stop response") stands beside it | 15 s |
| 9 | Look | Under the message box stands "Local" with a small computer | 5 s |
| 10 | Type `QA short` | The words are in the box while the lines go on | 5 s |
| 11 | Press Return | Your message stands below with a pencil ("Edit") and a cross ("Cancel"), and under the box "Queued for the next turn (1 waiting)." | 5 s |
| 12 | Click the stop button ("Stop response") | The lines stop and "Response stopped." with "Retry" stands below them | 15 s |
| 13 | Look | "QA short" is back in the message box, unsent | 5 s |
| 14 | Clear the message box | The grey words are back | 5 s |
| 15 | Scroll up to the tenth line of the long answer | A bar with "QA long" stands above the conversation ("Jump to prompt") | 5 s |
| 16 | Click that bar | The conversation jumps to your message "QA long" and the bar goes away | 5 s |
| 17 | Click the plus ("Attach or use tools") | A menu "Add context" with "Attach workspace files Include text files in your next message", "Picture", "Selection", "Open editors", "Problems", "Git changes", "Terminal output" and "Web page", then a line, "Commands Or type / in the message box" and "Browse the web Search the web (off in Local mode)" | 5 s |
| 18 | Look | Below "Browse the web" also stands "Set up web search Configure a search key for Local or Your key", because the chat is Local and no search key is saved | 5 s |
| 19 | Look | Under "Selection" stands "Select code in an editor first" and the line is greyed out; under "Open editors" stands the name of an attachment that can be pressed | 5 s |
| 20 | Click "Attach workspace files Include text files in your next message" | A file window titled "Attach Workspace Files to Chat" | 5 s |
| 21 | Choose `app.js` | A small card "app.js" with a cross stands above the box | 10 s |
| 22 | Click the cross on the card "app.js" | The card is gone | 5 s |
| 23 | Click the plus ("Attach or use tools") | The menu opens | 5 s |
| 24 | Click "Browse the web Search the web (off in Local mode)" | A line "Browse the web for current sources" with a cross ("Remove web browsing") stands above the box | 5 s |
| 25 | Click the cross ("Remove web browsing") | The line is gone | 5 s |
| 26 | Click the plus in the message box, then "Commands" | The box holds "/", and a list opens over it with "/model" marked, then "/plan", "/compact", "/rewind", "/clear" and "/resume", then the others by name | 10 s |
| 27 | Type `usage`, so the box holds "/usage" | Only "/usage" stays | 5 s |
| 28 | Press Escape | The list closes and the box still holds "/usage" | 5 s |
| 29 | Clear the message box | The grey words are back | 5 s |
| 30 | Click the mode button "Edit and run" | A menu opens over the button with "Plan", "Ask first", "Edit automatically", "Edit and run" (ticked) and "Bypass permissions", each with one short sentence | 5 s |
| 31 | Choose "Ask first" | The menu closes and the button reads "Ask first" | 5 s |
| 32 | Click the mode button "Ask first" | The menu opens with "Ask first" ticked | 5 s |
| 33 | Choose "Bypass permissions" | A question "Turn on Bypass Permissions?" with "Cancel" and "Turn On Bypass Permissions" | 5 s |
| 34 | Click "Cancel" | The button still reads "Ask first" | 5 s |
| 35 | Click the mode button "Ask first" | The menu opens | 5 s |
| 36 | Choose "Plan" | The mode button reads "Plan" | 5 s |
| 37 | Click the mode button "Plan" | The menu opens | 5 s |
| 38 | Choose "Edit and run" | The button reads "Edit and run" | 5 s |
| 39 | Type `/btw QA short` in the message box | The words are in the box | 5 s |
| 40 | Press Return | A small box "Side question" with "Not added to this chat", your question and "Short answer from the test model." | 20 s |
| 41 | Click the cross of that box ("Close the side question") | The box is gone and the conversation has no new message | 5 s |
| 42 | Type `@` | The files open in tabs are listed over the box, each with an icon, its name and its folder | 10 s |
| 43 | Type `app` | The list holds "app.js" | 10 s |
| 44 | Press Return | The box holds "@app.js" | 5 s |
| 45 | Clear the message box | The grey words are back | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 46 | Loading | Type `QA wait` | The words are in the box | 5 s |
| 47 | Loading | Press Return | The AGI symbol pulses under your message within 2 seconds, then the short answer comes | 25 s |
| 48 | Repeated press | Type `QA echo once` | The words are in the box | 5 s |
| 49 | Repeated press | Rapid-click the send arrow | One message "QA echo once" stands in the conversation, and Terminal 1 has one new line with it | 15 s |
| 50 | Session ends while idle | Not applicable: a chat on a Local model holds no session; the Cloud case is in VSC-CHAT-03. | - | - |
| 51 | Session ends mid-action | Not applicable: a chat on a Local model holds no session; the Cloud case is in VSC-CHAT-03. | - | - |
| 52 | Input limits | Type a single space | The send arrow stays greyed out | 5 s |
| 53 | Input limits | Clear the message box | The grey words are back | 5 s |
| 54 | Input limits | Type `QA echo <b>7 😀 سلام` | The characters stand as typed | 5 s |
| 55 | Input limits | Press Return | The answer is `<b>7 😀 سلام` with the tag shown as text | 15 s |
| 56 | Input limits | Paste 100,001 letters `a` | The box holds them | 10 s |
| 57 | Input limits | Press Return | Under the box "Too long to send (100,001 / 100,000 characters)", and nothing was sent | 10 s |
| 58 | Input limits | Clear the message box | The line about the length goes away with the letters | 5 s |
| 59 | Empty | Press Return in the empty message box | Nothing is sent | 5 s |
| 60 | Error | Type `QA error` | The words are in the box | 5 s |
| 61 | Error | Press Return | A row that says the provider "had a problem and could not answer. Try again." with "Retry" and "Details", and your message stays above it | 90 s |
| 62 | Error | Type `QA cut` | The words are in the box | 5 s |
| 63 | Error | Press Return | Half a sentence, then a row with a reason and "Retry" | 90 s |
| 64 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 65 | Offline | Type `QA short` | The words are in the box | 5 s |
| 66 | Offline | Press Return | "Short answer from the test model.": a Local model needs no connection | 20 s |
| 67 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 68 | Refresh | Type `Kept draft` | The words are in the box | 5 s |
| 69 | Refresh | Set up PALETTE `Developer: Reload Window` | The same conversation is back with its answers, and "Kept draft" is in the box, unsent | 60 s |
| 70 | Refresh | Choose "Ask first" in the mode menu | The button reads "Ask first" | 5 s |
| 71 | Refresh | Set up PALETTE `AGI Code: Open Chat in Editor` | A tab "AGI Code" with an empty chat whose mode button reads "Ask first" | 15 s |
| 72 | Refresh | Choose "Edit and run" in the mode menu of that tab | The tab reads "Edit and run", and the chat at the side still reads "Ask first": each chat keeps its own mode | 5 s |
| 73 | Refresh | Press Command W | The tab is gone | 5 s |
| 74 | Refresh | Type `My own words` in the message box | The words are in the box | 5 s |
| 75 | Refresh | Drag over the first three lines of `app.js` | They are highlighted | 5 s |
| 76 | Refresh | Set up PALETTE `AGI Code: Explain Selection` | The question about the code and its answer stand in the chat, and the box still holds "My own words", unsent | 30 s |
| 77 | Refresh | Clear the message box | The grey words are back | 5 s |
| 78 | Refresh | Type `QA long` | The words are in the box | 5 s |
| 79 | Refresh | Press Return | Numbered lines appear | 30 s |
| 80 | Refresh | Set up PALETTE `AGI Code: Restart Local Runtime` | A question "AGI Code: Restarting the AGI CLI now stops 1 running reply." with "Restart now" and "When replies end", and the lines go on. If a command still runs in the background, the question says that it stops too | 10 s |
| 81 | Refresh | Click "When replies end" | The lines go on to their end, then the note "AGI Code: Local runtime restarted in 1 workspace." | 90 s |
| 82 | Refresh | Type `QA long` | The words are in the box | 5 s |
| 83 | Refresh | Press Return | Numbered lines appear | 30 s |
| 84 | Refresh | Choose "Edit and run" in the mode menu | The button reads "Edit and run", and a line says "Edit and run counts from your next message. The running reply stays in Ask first." | 5 s |
| 85 | Refresh | Choose "Plan" in the mode menu | The button reads "Plan", and a line says "Plan counts at once for everything that comes next. Only the running reply stays in Ask first until it ends or you stop it." | 5 s |
| 86 | Refresh | Press Stop | The lines end | 5 s |
| 87 | Refresh | Choose "Edit and run" in the mode menu | The button reads "Edit and run", and no new line appears | 5 s |

### Pass

Each message was sent once, a stopped reply gave the queued message back, every menu showed the lines above, and a reload lost neither the chat nor the draft.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Clear the message box, and choose "Edit and run" in the mode menu.
2. Click "New chat", the plus at the top right.

## Flow VSC-CHAT-03: Sessions, the more menu and signing in

Covers: `panel:vscode/webview-content-surface-menu-rows`, `panel:vscode/webview-content-get-webview-content`

First run: to confirm

### Preconditions and visual anchors

- Start: the AGI Code view, set up VSC-START. The browser is signed in at `localhost:3000` as `lane-vscode` (Set up SIGN-IN lane-vscode); the extension is signed out.
- State: At least two chats from VSC-CHAT-02 exist. No session group exists.
- Anchors: the row at the top right of the view: "Chats" (a clock), "New chat" (a plus), "More actions" (three dots) and the button "Sign in".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "New chat", the plus at the top right | "Start a conversation", and under it "Recent chats" with your earlier chats | 10 s |
| 2 | Click "Chats", the clock at the top right | A sheet "Chats" with "Local" and "Cloud", a field "Search chats", a box "Unread only" and one row for each chat | 15 s |
| 3 | Look | At the top right of the sheet: "Select chats", "Archived sessions" and a cross ("Close", read aloud as "Close chats") | 5 s |
| 4 | Hover the first row | Small buttons at its right: "Pin session", "Move to group" and "Mark as unread" | 5 s |
| 5 | Click "Mark as unread" on the first row | The row says "Unread" | 5 s |
| 6 | Click the box "Unread only" | Only that row is listed | 5 s |
| 7 | Click the box "Unread only" | All rows are back | 5 s |
| 8 | Click "Select chats" | Each row has a box, and a line "0 selected" with "Move to group" greyed out stands above them | 5 s |
| 9 | Click the box of the first row | "1 selected", and "Move to group" can be pressed | 5 s |
| 10 | Click "Move to group" above the rows | A list at the top of the window titled "Move session to group" with "New session group…" | 10 s |
| 11 | Choose "New session group…" | A field titled "New session group" | 5 s |
| 12 | Type `QA group` | The words are in the field | 5 s |
| 13 | Press Return | The row says "QA group"; a list "Chat group" that reads "All groups" and a gear ("Manage chat groups") stand in the sheet | 10 s |
| 14 | Click the gear ("Manage chat groups") | A list titled "Manage session groups" with "QA group" | 5 s |
| 15 | Choose "QA group" | A list with "Rename group" and "Delete group…" | 5 s |
| 16 | Choose "Delete group…" | A question `Delete the session group "QA group"?` that says the conversations stay, with "Delete group" | 5 s |
| 17 | Click "Delete group" | The row no longer names a group, and the gear is gone | 5 s |
| 18 | Type `long` in "Search chats" | The chat that holds "QA long" is listed | 10 s |
| 19 | Clear "Search chats" | All rows are back | 5 s |
| 20 | Click "Cloud" at the top of the sheet | "Sign in to AGI Cloud to see cloud chats and AGI Code sessions.", and a button "Continue in the cloud" at the top right of the sheet | 15 s |
| 21 | Click "Local" at the top of the sheet | Your chats again, and "Continue in the cloud" is gone | 10 s |
| 22 | Click "Archived sessions" | The sheet closes and a note says "AGI Code: there are no archived sessions in this workspace." | 15 s |
| 23 | Click "More actions", the three dots at the top right ("More") | A menu: "Focus view", "Reply bookmarks", "Answered questions", "Background commands", then "Projects", "Artifacts", "Tasks" and "Customize" with an arrow, then "Settings" and "Help", then "Not signed in", "AGI Cloud account", "Sign in" and "Account & usage" | 5 s |
| 24 | Click "Customize" | It opens to "Output style", "Next message effort", "Connectors", "Memory", "Personalization", "Skills", "Plugins", "MCP servers", "Agents", "Hooks" and "Instructions" | 5 s |
| 25 | Click "Output style" | A list titled "Output style" with "Default" (marked "Current style"), "Proactive", "Concise", "Explanatory", "Learning", "Study" and "New custom style…" | 10 s |
| 26 | Press Escape | The list closes | 5 s |
| 27 | Click "More actions" | The menu opens | 5 s |
| 28 | Click "Customize" | It opens to its list | 5 s |
| 29 | Click "Next message effort" | A note "The selected model does not offer reasoning effort.", since the test model has none | 10 s |
| 30 | Click "More actions" | The menu opens | 5 s |
| 31 | Click "Focus view" | The menu closes | 5 s |
| 32 | Click "More actions" | "Focus view" has a tick | 5 s |
| 33 | Click "Focus view" | The menu closes and the tick is gone next time | 5 s |
| 34 | Click "More actions" | The menu opens | 5 s |
| 35 | Click "Reply bookmarks" | A note "No replies have been bookmarked in this workspace." | 10 s |
| 36 | Click "More actions" | The menu opens | 5 s |
| 37 | Click "Answered questions" | A note "This chat has no saved answers yet." | 10 s |
| 38 | Click "More actions" | The menu opens | 5 s |
| 39 | Click "Background commands" | In a new chat a note "Open a chat to see its background commands." | 10 s |
| 40 | Click "Sign in to AGI" in the middle of the view | A note "Signing in…" with a code at the bottom right; the browser opens the page "Connect a device."; and the view says "Waiting for approval · code" with the same code, "Copy code", "Open sign-in page" and "Cancel" | 30 s |
| 41 | Click "Copy code" in the view | The bottom bar says "Sign-in code copied." for a moment | 5 s |
| 42 | Click "Open sign-in page" in the view | The browser shows the same page with the same code | 20 s |
| 43 | Click "Approve device" in the browser | "Device connected." | 20 s |
| 44 | Switch to the VS Code window | A note "Signed in."; the waiting lines are gone, and the button at the top right shows letters and the plan of the account | 30 s |
| 45 | Click that button at the top right (resting shows "Signed in as", the "Account" button) | A list titled "AGI Code, Account & Usage" with the account's name and plan | 20 s |
| 46 | Press Escape | The list closes | 5 s |
| 47 | Click "More actions" | The menu names the account's address and plan, and offers "Sign out" | 5 s |
| 48 | Press Escape | The menu closes | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 49 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 50 | Loading | Click "Chats" | The rows under "Local" show within 5 seconds | 10 s |
| 51 | Loading | Click "Cloud" at the top of the sheet | "Loading cloud sessions…" and then rows or "No cloud chats or AGI Code sessions yet" | 20 s |
| 52 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 53 | Loading | Click the cross of the sheet ("Close") | The sheet closes | 5 s |
| 54 | Repeated press | Rapid-click "New chat" | "Start a conversation"; "Recent chats" lists no empty chat | 10 s |
| 55 | Session ends while idle | Set up SESSION-REVOKED | The view still shows the account | 75 s |
| 56 | Session ends while idle | Click "Chats" | "Local" lists the same chats | 15 s |
| 57 | Session ends while idle | Click "Cloud" at the top of the sheet | The line that asks to sign in to AGI Cloud, never the chats of the ended session | 30 s |
| 58 | Session ends while idle | Click the cross of the sheet ("Close") | The button at the top right reads "Sign in again" | 10 s |
| 59 | Session ends mid-action | Click that button at the top right | A new code is waiting in the view | 30 s |
| 60 | Session ends mid-action | Double-click "Open sign-in page" in the view | The browser opens the page; there is still one code in the view | 20 s |
| 61 | Session ends mid-action | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A note "A sign-in is already waiting for approval in your browser." with "Open sign-in page" and "Cancel"; the code in the view is the same | 15 s |
| 62 | Session ends mid-action | Click "Cancel" in the view | The code is gone, a note says "Sign-in cancelled. The code no longer signs you in.", and nobody is signed in | 15 s |
| 63 | Input limits | Click "Chats" | The sheet opens | 15 s |
| 64 | Input limits | Type `zzzz<b>😀` in "Search chats" | `No sessions match "zzzz<b>😀"` with the tag shown as text | 10 s |
| 65 | Input limits | Clear "Search chats" | All rows are back | 5 s |
| 66 | Empty | Click "Cloud" at the top of the sheet | Signed out, the line asks to sign in; there are no rows | 15 s |
| 67 | Error | Click the cross of the sheet ("Close") | The sheet closes | 5 s |
| 68 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 69 | Error | Click "Sign in" at the top right of the view | An error note "Could not start AGI Cloud sign-in. Try again.", and no code waits in the view | 30 s |
| 70 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 71 | Offline | Click "Sign in" at the top right of the view | An error note "Could not start AGI Cloud sign-in: AGI Cloud could not be reached, check your connection.", and no code waits in the view | 30 s |
| 72 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 73 | Refresh | Set up PALETTE `Developer: Reload Window` | The same chats are listed under "Recent chats" of a new chat, and nobody is signed in | 60 s |

### Pass

Every button of the top row and the menu opened what is written, one sign-in gave one code, and the chats of this computer outlived the account.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run "AGI Code: Sign Out of AGI Cloud".
2. `pnpm dev:accounts reset lane-vscode`.
3. Sign out in the browser.

## Flow VSC-CHAT-04: What shows only with a Cloud account

Covers: `panel:vscode/webview-content-surface-menu-rows`, `panel:vscode/webview-content-get-webview-content`

First run: to confirm

### Preconditions and visual anchors

- Start: the AGI Code view, set up VSC-START, then signed in as `lane-vscode` as in VSC-CHAT-03.
- State: A project "QA VS" exists on the account (Set up MAKE-PROJECT QA VS in the browser). `window-nearly-full` was reset.
- Anchors: the message box; the button with the plan at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "New chat", the plus at the top right | "Start a conversation", and under it a heading "Projects" with "QA VS" | 20 s |
| 2 | Click "QA VS" | A list titled "QA VS" with "Use in this chat" under "Actions" | 20 s |
| 3 | Choose "Use in this chat" | A note that turns in this workspace now name "QA VS", and a small card "QA VS" with a cross ("Stop using this project") above the message box | 15 s |
| 4 | Click the cross ("Stop using this project") | The card is gone | 5 s |
| 5 | Click the model button in the message box | The list now has the heading "Managed Cloud" with providers under it, and "Reasoning effort" with its levels at the bottom when the chosen model takes one | 15 s |
| 6 | Click "Auto" | The list closes, the button reads "Auto" and an effort such as "Medium", and a microphone ("Dictate with AGI Cloud") stands left of the send arrow | 10 s |
| 7 | Click "More actions" | The menu opens | 5 s |
| 8 | Click "Customize" | It opens to its list | 5 s |
| 9 | Click "Next message effort" | A list titled "Reasoning effort for the next message" | 10 s |
| 10 | Choose "high" | A line "high effort for the next message" with a cross ("Clear next message effort") above the box | 5 s |
| 11 | Click the cross ("Clear next message effort") | The line is gone | 5 s |
| 12 | Type `QA short` in the message box | The words are in the box | 5 s |
| 13 | Press Return | The answer, and under the message box stands "Cloud" with a small cloud | 40 s |
| 14 | Click the ring at the right under the message box (its hint ends with "Shorten this chat") | A question "Summarize this session to free context?" with "Summarize" and "Cancel" | 10 s |
| 15 | Click "Cancel" | The chat is unchanged | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 17 | Loading | Click "New chat" | "Start a conversation" at once; "Projects" may follow a few seconds later without moving the message box | 20 s |
| 18 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 19 | Repeated press | Type `QA echo cloud` | The words are in the box | 5 s |
| 20 | Repeated press | Rapid-click the send arrow | One message, one answer, and one new line in Terminal 1 | 40 s |
| 21 | Session ends while idle | Set up SESSION-REVOKED | The conversation is unchanged | 75 s |
| 22 | Session ends while idle | Type `QA short` | The words are in the box | 5 s |
| 23 | Session ends while idle | Press Return | A row that says to sign in to AGI again, with a button that signs in; "QA short" is not lost. Write where it stands | 40 s |
| 24 | Session ends mid-action | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A code waits in the view | 30 s |
| 25 | Session ends mid-action | Click "Approve device" in the browser | "Device connected.", and the view names the account again | 40 s |
| 26 | Session ends mid-action | Type `QA long` | The words are in the box | 5 s |
| 27 | Session ends mid-action | Press Return | Numbered lines appear | 40 s |
| 28 | Session ends mid-action | Set up PALETTE `AGI Code: Sign Out of AGI Cloud` | A note "Signed out of AGI Cloud."; the lines already written stay | 30 s |
| 29 | Input limits | Not applicable: the message box is the same as in VSC-CHAT-02, where its limits are tested. | - | - |
| 30 | Empty | Click "New chat" | With nobody signed in there is no heading "Projects" | 15 s |
| 31 | Error | Set up PALETTE `AGI Code: Sign In to AGI Cloud` | A code waits in the view | 30 s |
| 32 | Error | Click "Use a different account" in the browser | The sign-in page of `localhost:3000` | 20 s |
| 33 | Error | Set up SIGN-IN window-nearly-full | The approval page is back or the home page shows. Write which | 30 s |
| 34 | Error | Click "Approve device" in the browser | "Device connected."; in the view a line about usage with "Upgrade" and a cross ("Collapse meter", read aloud as "Collapse usage meter") above the conversation | 60 s |
| 35 | Error | Click that cross | The line shrinks to a small button "Usage" ("Show usage details") | 5 s |
| 36 | Error | Click "Usage" | The line is back | 5 s |
| 37 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 38 | Offline | Type `QA short` | The words are in the box | 5 s |
| 39 | Offline | Press Return | A row that says AGI or the provider could not be reached, with "Retry" | 90 s |
| 40 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Offline | Click "Retry" | The answer comes and the row is gone | 60 s |
| 42 | Refresh | Set up PALETTE `Developer: Reload Window` | The conversation and the account are back | 60 s |

### Pass

A Cloud chat was marked "Cloud", a lost session or connection was said in words with a way on, and no message was lost or sent twice.

### Fail

Take a screenshot of the whole VS Code window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the last lines of Terminal 1.

### Reset

1. Run "AGI Code: Sign Out of AGI Cloud".
2. Choose "agi-test-model" in the sheet "Models".
3. Delete the project "QA VS" on the web, then `pnpm dev:accounts reset lane-vscode` and `pnpm dev:accounts reset window-nearly-full`.
