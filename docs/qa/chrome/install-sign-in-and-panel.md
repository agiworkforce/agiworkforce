# Chrome extension: install, sign in, side panel, chat and history

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

Loading, first run, side panel, sign in, messages, model picker, plus menu and Recent chats. Answers and their buttons are in [answers-artifacts-and-files.md](answers-artifacts-and-files.md), acting on a page in [page-control-and-approvals.md](page-control-and-approvals.md), settings in [options.md](options.md).

## Covers

`window:chrome/toolbar-icon`, `window:chrome/side-panel`, `window:chrome/first-run`, `shortcut:chrome/execute-action`, `shortcut:chrome/capture-page`, `shortcut:chrome/stop-agent`, `shortcut:chrome/focus-side-panel`, `panel:chrome/first-run-popup`, `panel:chrome/error-screen`, `panel:chrome/startup-guard`, `outside:chrome/install-and-site-access`, `outside:chrome/debugger-bar`, `panel:chrome/side-panel-build-ui`, `panel:chrome/side-panel-build-start-actions`, `panel:chrome/side-panel-render-start-recent`, `panel:chrome/side-panel-build-model-option-row`, `panel:chrome/side-panel-picker-option-row`, `panel:chrome/side-panel-append-effort-section`, `panel:chrome/side-panel-render-model-dropdown`, `panel:chrome/side-panel-render-composer-document-chip`, `panel:chrome/side-panel-render-video-mode-chip`, `panel:chrome/side-panel-render-skill-chip`, `panel:chrome/side-panel-render-pending-page-chip`, `panel:chrome/side-panel-render-page-sharing-chip`, `panel:chrome/side-panel-render-slash-menu`, `panel:chrome/side-panel-render-mention-menu`, `panel:chrome/side-panel-render-queued-follow-ups`, `panel:chrome/side-panel-build-history-editor`, `panel:chrome/side-panel-start-history-rename`, `panel:chrome/side-panel-start-history-move`, `panel:chrome/side-panel-confirm-history-action`, `panel:chrome/side-panel-confirm-history-share`, `panel:chrome/side-panel-build-history-menu`, `panel:chrome/side-panel-render-drawer-history`

## Set up for this file

All four Chrome files use this. A person does it: an agent may be refused on `chrome://` pages, in Chrome's own permission bubbles and when another automation is attached. It then writes BLOCKED and asks a person.

1. Do "Start the stack" from the README. Keep the web server on port 3001 and the gate on 3000.
2. In the repository, copy `apps/extension/.env.local.example` to `apps/extension/.env.local`. Fill `CLERK_PUBLISHABLE_KEY` and `CLERK_FRONTEND_API` with the values of the same Clerk development instance as the web app. Keep `VITE_AGI_WEB_API_BASE_URL=http://localhost:3000`, `CLERK_SYNC_HOST=http://localhost:3000` and `VITE_ARTIFACT_SANDBOX_ORIGIN=http://127.0.0.1:3002`. Without this file the build talks to the live service.
3. Run `scripts/dev/heavy-job.sh pnpm --filter @agiworkforce/extension build`.
4. Run `grep -rhoE 'VITE_AGI_WEB_API_BASE_URL:.{0,24}' apps/extension/dist/src apps/extension/dist/assets | sort -u`. It must show only `http://localhost:3000`. Anything with `agiworkforce.com`: stop.
5. In Chrome, make a new profile named "AGI QA". Open `chrome://extensions`, turn on "Developer mode" (top right), click "Load unpacked", choose the folder `apps/extension/dist` and click "Select".
6. Copy the ID on the card "AGI Extension". In `apps/web/.env.local` add `chrome-extension://<ID>` to `CLERK_AUTHORIZED_PARTIES` and to `ALLOWED_ORIGINS`, then restart the web server. If sign-in never reaches the panel, the Clerk instance must also allow that origin.
7. In a new Terminal run `node infrastructure/sandbox/dev.mjs --extension-id <ID> --port 3002`. After a later build, click the reload arrow on the card; if old behaviour stays, quit Chrome and start it again.

The panel opens from the "AGI Extension" icon in the toolbar, at the right of the window. It has no reload: close it with its x.

## Flow CHROME-INSTALL-01: Install, first run and open the panel

Covers: `window:chrome/toolbar-icon`, `window:chrome/first-run`, `panel:chrome/first-run-popup`, `shortcut:chrome/execute-action`, `shortcut:chrome/capture-page`, `shortcut:chrome/stop-agent`, `shortcut:chrome/focus-side-panel`, `outside:chrome/install-and-site-access`, `outside:chrome/debugger-bar`, `panel:chrome/error-screen`, `panel:chrome/startup-guard`

First run: to confirm

First run: seen in part 2026-12-25 (the small first-run page was opened directly, on Linux)

### Preconditions and visual anchors

- Start: the "AGI QA" profile, "Set up for this file" steps 1 to 4 done, the extension not yet loaded, window 1280 by 800.
- State: no AGI Desktop paired. A person does the `chrome://extensions` clicks.
- Anchors: the puzzle icon at the right of the toolbar; the "Developer mode" switch at the top right of the extensions page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up steps 5 and 6 of "Set up for this file" | A card "AGI Extension", version 0.0.6, and no "Errors" button | 30 s |
| 2 | Look | Once, a small box hangs from the toolbar: "AGI is ready", the button "Open side panel", "Press ⇧⌘K to open AGI." and "Select the puzzle icon, then the pin next to AGI." | 5 s |
| 3 | Click "Open side panel" | The box closes and the panel "AGI" opens at the right | 3 s |
| 4 | Click the x of the side panel | The panel closes | 2 s |
| 5 | Click the puzzle icon in the toolbar | A list with "AGI Extension" and a pin | 2 s |
| 6 | Click the pin beside "AGI Extension" | The AGI icon stands in the toolbar; resting on it shows "AGI Extension" | 2 s |
| 7 | Click the AGI icon in the toolbar | The panel opens | 3 s |
| 8 | Press Command Shift K | The panel opens ("Open AGI side panel") | 3 s |
| 9 | Press Command Shift Y | A notification "Page capture not sent": "Page capture needs AGI Desktop. …" (the key is "Send a screenshot of the page to Desktop") | 10 s |
| 10 | Open `chrome://extensions/shortcuts` | Four lines under "AGI Extension": "Open AGI side panel" and "Send a screenshot of the page to Desktop" with keys, "Stop AGI" and "Move focus to the AGI side panel" with none | 5 s |
| 11 | Click the pencil beside "Move focus to the AGI side panel" | The field waits for keys | 2 s |
| 12 | Press Control Shift 9 | The keys stand in the field | 2 s |
| 13 | Switch to a tab with `http://localhost:3000` | The home page is in front | 3 s |
| 14 | Press Control Shift 9 | The panel opens and, when signed in, the cursor is in the message box | 3 s |
| 15 | Open `chrome://extensions` | The card "AGI Extension" | 3 s |
| 16 | Click "Details" on the card | A section "Site access"; Chrome's words "Read and change all your data on all websites" are on the page | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Look | The panel drawn in step 3 had no blank frame longer than a second | 2 s |
| 18 | Repeated press | Rapid-click the AGI icon in the toolbar | One panel only; the presses open or keep it, never a second copy | 3 s |
| 19 | Session ends while idle | Look | This flow uses no account; the small box and the panel open the same signed out | 2 s |
| 20 | Session ends mid-action | Look | Nothing is typed in this flow, so no words can be lost | 2 s |
| 21 | Input limits | Look | The small box has no field, only one button | 2 s |
| 22 | Input limits | Look | The first-run box has one button and no field | 2 s |
| 23 | Empty | Look | With nothing bound, the box says "Set keyboard shortcuts for AGI on the Chrome shortcuts page." instead of the keys. BLOCKED unless a person removed the keys before the install | 2 s |
| 24 | Error | Look | A panel or settings page that cannot start shows "AGI hit a problem", "Something stopped this page from loading. Try again to continue." and "Try again". BLOCKED: nothing in the build makes a page fail; report it if you meet it | 2 s |
| 25 | Offline | Set up BROWSER-OFFLINE | Chrome is offline | 5 s |
| 26 | Offline | Click the AGI icon in the toolbar | The panel still opens; its files are on this Mac | 5 s |
| 27 | Offline | Set up BROWSER-ONLINE | Chrome is online again | 5 s |
| 28 | Refresh | Quit Google Chrome | Chrome is gone | 5 s |
| 29 | Refresh | Open Google Chrome with the "AGI QA" profile | The icon is still pinned and the small first-run box does not come again | 15 s |

### Pass

The extension loads with no error, the box comes once, and the icon and Command Shift K open the panel.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word and the Chrome version. Note any "Errors" button on the extension card and what it lists.

### Reset

1. In `chrome://extensions/shortcuts` click the pencil beside "Move focus to the AGI side panel" and press Delete.
2. Keep the extension loaded for the next flows.

## Flow CHROME-INSTALL-02: See the signed-out panel and sign in

Covers: `window:chrome/side-panel`, `panel:chrome/side-panel-build-ui`

First run: to confirm

First run: seen in part 2026-12-25 (the header, the review card, the three-dot menu without an account, and the line shown when the server cannot be reached)

### Preconditions and visual anchors

- Start: the tab `http://localhost:3000` in front, nobody signed in (Set up SESSION-END if unsure), the panel closed.
- State: gate on Normal. A new profile, so the review card has never been answered.
- Anchors: in the panel, the three-dot button ("More") at the top right; the card that starts "Before you start"; "Sign in".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the AGI icon in the toolbar | The AGI mark, the heading "Sign in to chat", "Chat beside the page you’re viewing." and the button "Sign in". No message box, no clock button, no new-chat button, no model name | 10 s |
| 2 | Look | A card: "Before you start, here is what AGI can reach and what it keeps.", six lines from "AGI adds its own code to every page you open" to "How long chats are kept", "Got it" and "Read the details" | 2 s |
| 3 | Click "Read the details" | A settings tab opens at "Privacy and data handling" | 5 s |
| 4 | Close that tab | The panel again | 3 s |
| 5 | Click "Got it" | The card is gone | 2 s |
| 6 | Click the three-dot button ("More"), top right of the panel | A menu: "Close tabs…", "Extension settings", "Shortcuts", "Help", and "AGI Extension v0.0.6" at the bottom. No name, no "Sign out" | 2 s |
| 7 | Press Escape | The menu closes | 2 s |
| 8 | Click "Sign in" | One new tab on the local site opens; the panel says "Finish sign-in in the new tab, then return here." with "Check sign-in" | 5 s |
| 9 | Set up SIGN-IN lane-chrome, in that new tab | The page "Signed in to AGI Cloud." with "Return to the AGI side panel in Chrome to continue with your account." | 30 s |
| 10 | Look | The start of a new chat: "New chat" at the top left; above the message box "What do you need from this page?", a card with the page's name, and four cards ("Summarize", "Find the facts", "Explain", "Translate"), or a greeting with the first name on a page AGI cannot read; the message box with "How can I help you today?"; at the top right the clock ("Recent chats"), new chat ("New chat") and three dots. Later steps call either start "the greeting" | 15 s |
| 11 | Look | A short card about the open tab ends with "Next"; if it shows, the old "Sign in" line is gone | 3 s |
| 12 | Click the three-dot button | The name, the plan, "Settings", "Usage", "Tasks", "Memory", then "Close tabs…", "Extension settings", "Shortcuts", "Help", "Sign out" | 3 s |
| 13 | Press Escape | The menu closes | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 15 | Loading | Close the panel with its x | The panel is gone | 2 s |
| 16 | Loading | Click the AGI icon in the toolbar | "Checking your AGI Cloud account…" first, then the greeting; nothing else jumps | 25 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Click the three-dot button | The menu with "Sign out" | 2 s |
| 19 | Repeated press | Click "Sign out" | The row becomes "Yes, sign out", with "Sign out of AGI here and on the web app? Your running tasks stop, and your autofill profile, unsent reports, Desktop pairing and approval for all websites are removed. Your chats, shortcuts, schedules and choices for single sites stay on this computer." and "Cancel" | 2 s |
| 20 | Repeated press | Click "Cancel" | "Sign out" again; still signed in | 2 s |
| 21 | Session ends while idle | Set up SESSION-END | The panel changes by itself to "Sign in to chat"; the old messages are gone | 15 s |
| 22 | Session ends while idle | Rapid-click "Sign in" | One new tab only | 5 s |
| 23 | Session ends while idle | Set up SIGN-IN lane-chrome, in that tab | The panel shows the greeting again by itself | 30 s |
| 24 | Session ends mid-action | Type `QA half` in the message box | The words are in the box | 2 s |
| 25 | Session ends mid-action | Set up SESSION-END | "Sign in to chat"; the box is gone | 15 s |
| 26 | Session ends mid-action | Set up SIGN-IN lane-chrome | The box comes back empty; signing out throws away words never sent | 30 s |
| 27 | Input limits | Look | The signed-out panel has no field, so nothing can be typed there | 2 s |
| 28 | Empty | Click the new-chat button ("New chat") | The greeting and the empty message box | 3 s |
| 29 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 30 | Error | Close the panel with its x | The panel is gone | 2 s |
| 31 | Error | Click the AGI icon in the toolbar | A line with "Retry" under the transcript, such as "Couldn’t reach AGI. Try again."; write the words | 20 s |
| 32 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 33 | Error | Click "Retry" | The message box is usable again | 15 s |
| 34 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 35 | Offline | Click the AGI icon in the toolbar | "Couldn’t reach AGI. Try again." with "Retry" | 20 s |
| 36 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 37 | Offline | Click "Retry" | The greeting and the message box | 15 s |
| 38 | Refresh | Quit Google Chrome | Chrome is gone | 5 s |
| 39 | Refresh | Open Google Chrome with the "AGI QA" profile | The profile opens | 15 s |
| 40 | Refresh | Click the AGI icon in the toolbar | Still signed in; the review card does not come back | 15 s |
| 41 | Error | Set up SIGN-IN suspended | A line that the account cannot be used, with "Open account" | 30 s |
| 42 | Error | Look | Other lines: "View plans" (no plan for chat), "Manage billing" (failed payment), "Open AGI" (a build with no sign-in). With the plan's usage spent and bought or given credits left, the message box stays open under "Plan limit reached. Your credits are covering usage." The card about websites offers "Allow all websites", "Not now" and "Review how AGI handles your data". BLOCKED on this stack "Reconnect" shows only after a paired AGI Desktop goes away (BLOCKED) | 2 s |
| 43 | Session ends mid-action | Set up SIGN-IN lane-chrome | The greeting again | 30 s |
| 44 | Empty | Look | Lines from a chat memory request end in "Forget", "Keep" or "Dismiss"; a retired model offers "Choose model"; see answers-artifacts-and-files.md. "Stop using this project", "Keep chatting", "Dismiss tab cleanup notice", "Search chats", "Ask first" and "YOLO" are in the other files | 2 s |

### Pass

Signed out the panel offers only signing in; signing in on the web unlocks it without a reload, and signing out on the web locks it again.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account and how long you waited. If sign-in never reaches the panel, write that step 6 of "Set up for this file" was done.

### Reset

1. Choose "Cancel" on any open "Sign out" question. Stay signed in for the next flows.

## Flow CHROME-CHAT-01: Write, send, stop and queue a message

Covers: `panel:chrome/side-panel-build-ui`, `panel:chrome/side-panel-build-start-actions`, `panel:chrome/side-panel-render-start-recent`, `panel:chrome/side-panel-render-queued-follow-ups`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000` in the tab, panel open, signed in as `lane-chrome`, gate on Normal, Terminal 1 visible.
- State: a new chat (click "New chat").
- Anchors: the box "Message AGI" with "How can I help you today?"; a plus ("Add attachment") at its left; a microphone ("Voice input") and, once there are words, an arrow-up button ("Send message").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA short` | The arrow-up button shows ("Send message"; resting on it says "Send", not "Send (Enter, Shift+Enter for a new line)") | 2 s |
| 2 | Press Return | The box empties, "QA short" stands at the right, and Terminal 1 prints one line with "QA short" | 5 s |
| 3 | Look | "Short answer from the test model." | 15 s |
| 4 | Open `https://example.com` in the tab | The page "Example Domain"; the panel keeps its chat | 10 s |
| 5 | Click the new-chat button ("New chat") | Above the message box "What do you need from this page?", a card "Example Domain" and four cards, "Summarize" first | 5 s |
| 6 | Click "Summarize" | At the right your message "Summarize this page", not "/summarize"; an answer follows | 20 s |
| 7 | Open `http://localhost:3000` in the tab | The site; the panel keeps its chat | 10 s |
| 8 | Type `QA long` | The words are in the box | 2 s |
| 9 | Press Return | Numbered lines start to appear; the arrow becomes a square ("Stop generating"); the box reads "Reply to send it after this answer" | 10 s |
| 10 | Type `QA echo after` | The words are in the box | 2 s |
| 11 | Press Return | The box empties; above it "Queued: QA echo after" with "Edit" and "Cancel" | 2 s |
| 12 | Click "Edit" | "QA echo after" is back in the box and the queued line is gone (its buttons read "Edit queued message: …" and "Cancel queued message: …") | 2 s |
| 13 | Press Return | "Queued: QA echo after" again | 2 s |
| 14 | Click "Cancel" beside it | The queued line is gone and is never sent | 2 s |
| 15 | Click the square ("Stop generating") | The lines stop growing, the square goes away and the text so far stays | 5 s |
| 16 | Type `QA echo unsent` | The words are in the box | 2 s |
| 17 | Close the panel with its x | The panel is gone | 2 s |
| 18 | Click the AGI icon in the toolbar | The same chat, "QA echo unsent" still in the box, and "Restored your unsent text." | 10 s |
| 19 | Click the microphone ("Voice input") | A note that the microphone listens only while you dictate, with "Not now" and "Continue" | 10 s |
| 20 | Click "Not now" | The note closes and nothing is recorded | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Type `QA wait` | The words are in the box | 2 s |
| 22 | Loading | Press Return | A sign of work under the message, then the answer after about 10 seconds | 20 s |
| 23 | Repeated press | Type `QA echo once` | The arrow shows | 2 s |
| 24 | Repeated press | Rapid-click the arrow ("Send message") | One "QA echo once" and at most one numbered line in Terminal 1. A later press lands on the square and may stop it: a reply cut short is right then | 15 s |
| 25 | Session ends while idle | Set up SESSION-END | "Sign in to chat" | 15 s |
| 26 | Session ends while idle | Set up SIGN-IN lane-chrome | The greeting and an empty box | 30 s |
| 27 | Session ends mid-action | Type `QA long` | The words are in the box | 2 s |
| 28 | Session ends mid-action | Press Return | Lines appear | 10 s |
| 29 | Session ends mid-action | Set up SESSION-END | The reply stops and "Sign in to chat" shows | 15 s |
| 30 | Session ends mid-action | Set up SIGN-IN lane-chrome | The greeting; the chat is under "Recent chats" | 30 s |
| 31 | Input limits | Press Return | With an empty box nothing is sent | 2 s |
| 32 | Input limits | Type `QA echo <b>x</b> 👍 مرحبا` | The words are in the box | 3 s |
| 33 | Empty | Click the new-chat button ("New chat") | "What do you need from this page?" with its four cards, or a greeting; the AGI mark gone, and no messages | 3 s |
| 34 | Error | Type `QA error` | The words are in the box | 2 s |
| 35 | Error | Press Return | A red line under your message with "Retry" and "Switch model"; write the words. No raw code | 60 s |
| 36 | Error | Type `QA stall` | The words are in the box | 2 s |
| 37 | Error | Press Return | Three words, then nothing; after 90 seconds "AGI Cloud sent nothing for 90 seconds, so this reply was stopped. Use Retry to send your message again." | 100 s |
| 38 | Offline | Click the new-chat button ("New chat") | An empty chat | 3 s |
| 39 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 40 | Offline | Type `QA short` | The words are in the box | 2 s |
| 41 | Offline | Press Return | Under the message an error, "Network error reaching AGI cloud. Check your connection." with "Retry" | 30 s |
| 42 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 43 | Offline | Click "Retry" | The short answer arrives under the same message | 20 s |
| 44 | Refresh | Quit Google Chrome | Chrome is gone | 5 s |
| 45 | Refresh | Open Google Chrome with the "AGI QA" profile | The profile opens | 15 s |
| 46 | Refresh | Click the AGI icon in the toolbar | The last chat with its messages | 15 s |

### Pass

Every message is sent once, Stop keeps the text so far, a queued message can be edited or cancelled, and unsent words survive closing the panel.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account and Terminal 1's last lines.

### Reset

1. Open "Recent chats" (the clock), and for each chat made here click its three dots, "Delete chat", then "Delete chat".

## Flow CHROME-PLUS-01: Choose a model, then add things to a message

Covers: `panel:chrome/side-panel-build-model-option-row`, `panel:chrome/side-panel-picker-option-row`, `panel:chrome/side-panel-append-effort-section`, `panel:chrome/side-panel-render-model-dropdown`, `panel:chrome/side-panel-render-composer-document-chip`, `panel:chrome/side-panel-render-video-mode-chip`, `panel:chrome/side-panel-render-skill-chip`, `panel:chrome/side-panel-render-pending-page-chip`, `panel:chrome/side-panel-render-page-sharing-chip`, `panel:chrome/side-panel-render-slash-menu`, `panel:chrome/side-panel-render-mention-menu`, `panel:chrome/side-panel-build-ui`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, `lane-chrome`, a tab on `http://localhost:3000`, gate Normal.
- State: the test files of the README exist. "Set up for this file" of page-control-and-approvals.md is running on port 8800 for steps about the page.
- Model steps: sign in as `free` for steps 1 to 4 (Set up SIGN-IN free), then as `lane-chrome`.
- Anchors: the model name at the bottom right of the message box; the plus at the left of the message box ("Add attachment").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the model name | A panel titled "Models" with an x ("Close model picker"), "Filters" ("All models"), the box "Search models", "Auto" with "Picks a model for each message" first, then one line for each maker | 3 s |
| 2 | Click a locked line | A tab opens on the plans page and the picker closes. The line was read aloud as "model, available on plan. Opens plans in a new tab." | 5 s |
| 3 | Close that tab | The panel again | 3 s |
| 4 | Set up SIGN-IN lane-chrome | The greeting | 30 s |
| 5 | Click the model name | "Models", with no locked line for this plan | 3 s |
| 6 | Click the small arrow at the right of one maker's line ("More … models") | That maker's other models open under it | 2 s |
| 7 | Click one of them | The picker closes and the model name changes | 3 s |
| 8 | Click "Effort" if the row shows | A list of levels, one marked "Default" | 2 s |
| 9 | Click another level | It is ticked and stands beside the model name | 2 s |
| 10 | Click the line "Auto" | The model name reads "Auto" | 2 s |
| 11 | Click the model name | "Models" opens; "Filters" now also offers "Quick" ("Answers faster on a cheaper route, good for summaries and quick lookups" when you rest on it) | 3 s |
| 12 | Click the x ("Close model picker") | The picker closes and the cursor is on the model name | 2 s |
| 13 | Click the plus ("Add attachment") | A menu: "Upload from device", "Take a screenshot", "Add the browser page", "Add selected text", "Attach tabs", "Add a web page by link", "Create a video", "Skills", "Connectors", "Deep Research", "Council" ("Very high cost", a moment later than the rest; its tip "Several models work as a team. This uses much more than one reply."), "Extended thinking" (if the model has it), "Share the open page by default" (ticked), "Temporary chat" | 3 s |
| 14 | Choose "Upload from device" | The file window opens | 3 s |
| 15 | Choose `notes.txt` | A chip "notes.txt" with "Uploading…", then "Ready to send" | 15 s |
| 16 | Click the x of the chip ("Remove notes.txt") | The chip is gone | 2 s |
| 17 | Click the plus | The menu | 2 s |
| 18 | Click "Create a video" | A chip "Video", "Describe the video to create" | 2 s |
| 19 | Click the x of the chip ("Stop creating a video") | The chip is gone | 2 s |
| 20 | Click the plus | The menu | 2 s |
| 21 | Click "Skills" | A list "Skills": your skills, or "No skills of your own yet.", and "Manage skills" | 10 s |
| 22 | Click one skill of yours | A chip with its name, "Skill for this message", and an x ("Remove the … skill"). BLOCKED with "No skills of your own yet." | 3 s |
| 23 | Press Escape | Any open list closes and nothing is added | 2 s |
| 24 | Click the plus ("Add attachment") | The menu | 2 s |
| 25 | Click "Add a web page by link" | A field with `https://`, "Add", "Cancel" and "Reads a public page through your account, without your browser’s sign-in." ("Link to the page") | 3 s |
| 26 | Type `ftp://x` | The words are in the field | 2 s |
| 27 | Click "Add" | "Enter a link that starts with https:// or http://." | 2 s |
| 28 | Click "Cancel" | The field closes | 2 s |
| 29 | Type `/` in the message box | A list of commands: "/summarize", "/tldr", "/explain", "/translate", "/extract", "/code", each with a line of help | 2 s |
| 30 | Press Return | The box reads "/summarize " and the list closes | 2 s |
| 31 | Clear the message box | The message box is empty | 2 s |
| 32 | Type `@` | A list with "Tabs" (the tabs of this window) and "Projects"; "Skills" when the account has some | 5 s |
| 33 | Press Escape | The list closes and nothing is attached | 2 s |
| 34 | Clear the message box | The message box is empty | 2 s |
| 35 | Switch to the tab `http://localhost:8800/index.html` after approving it as page-control-and-approvals.md says | A small chip "localhost" at the message box; resting on it shows "localhost · Shared with your next message" | 10 s |
| 36 | Click the x of that chip ("Stop sharing localhost with this message") | The chip is gone | 3 s |
| 37 | Click the plus | The menu | 2 s |
| 38 | Click "Add the browser page" | A chip with the page title and "Snapshot of localhost", "Refresh" ("Refresh snapshot of …") and an x ("Remove …") | 10 s |
| 39 | Click "Refresh" | "Snapshot refreshed." | 10 s |
| 40 | Click the x of the chip | The chip is gone | 2 s |
| 41 | Look | On a bank or health site the open-page card offers "Share this page" and "Always on this site"; BLOCKED: no real sites | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 42 | Loading | Look | While a file uploads the chip says "Uploading…" or "Checking file…" and a press of Return says "Wait for the file check to finish, then send." | 5 s |
| 43 | Repeated press | Rapid-click the plus | The menu is open or closed, never two | 3 s |
| 44 | Session ends while idle | Set up SESSION-END | "Sign in to chat"; no menu and no chips | 15 s |
| 45 | Session ends mid-action | Set up SIGN-IN lane-chrome | The greeting; the model is "Auto" and no chip from before | 30 s |
| 46 | Session ends mid-action | Type `QA half` | The words are in the box | 2 s |
| 47 | Session ends mid-action | Set up SESSION-END | "Sign in to chat"; the box is gone | 15 s |
| 48 | Session ends mid-action | Set up SIGN-IN lane-chrome | The box comes back empty, with no chip | 30 s |
| 49 | Input limits | Click the plus | The menu | 2 s |
| 50 | Input limits | Choose "Upload from device" | The file window opens | 3 s |
| 51 | Input limits | Choose `too-large.txt` | "too-large.txt is too large. Each file must be under 25 MB." | 10 s |
| 52 | Input limits | Click the plus | The menu | 2 s |
| 53 | Input limits | Choose "Upload from device" | The file window opens | 3 s |
| 54 | Input limits | Choose `empty.txt` | "empty.txt is empty." | 10 s |
| 55 | Input limits | Click the plus | The menu | 2 s |
| 56 | Input limits | Choose "Upload from device" | The file window opens | 3 s |
| 57 | Input limits | Choose `notes.txt` and five copies of it, holding Command | Five chips, then a line ending "Only 5 files can be sent with one message." | 30 s |
| 58 | Empty | Look | With no chips the row above the message box takes no room at all | 2 s |
| 59 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 60 | Offline | Click the plus | The menu | 2 s |
| 61 | Offline | Choose "Upload from device" | The file window opens | 3 s |
| 62 | Offline | Choose `notes.txt` | The chip ends red with words of the failure and "Retry" | 30 s |
| 63 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 64 | Offline | Click "Retry" | "Ready to send" | 15 s |
| 65 | Error | Look | A picture over 20 MB is refused on its chip with the words "Images can be up to 20 MB each. Attach a smaller image." BLOCKED: no such test file | 2 s |
| 66 | Refresh | Close the panel with its x | The panel is gone | 2 s |
| 67 | Refresh | Click the AGI icon in the toolbar | The model set for new chats is kept; chips and files are gone | 10 s |

A temporary chat that holds a message has "End temporary chat" above the message box. It asks "End this temporary chat?"; "End and discard" empties the panel once the server has deleted the chat, and "Keep chatting" leaves it. With GATE-OFFLINE the chat stays and the line reads "This temporary chat could not be ended. Try again."

### Pass

Every row of the menu does what its words say, each refusal names the file and the reason, and chips can be removed.

### Fail

Take a screenshot of the panel, and write the step number, what you saw word for word, the file and the account.

### Reset

1. Remove every chip. Turn "Share the open page by default" back on if you turned it off.

## Flow CHROME-HISTORY-01: Recent chats, rename, pin, share, delete

Covers: `panel:chrome/side-panel-render-drawer-history`, `panel:chrome/side-panel-build-history-menu`, `panel:chrome/side-panel-build-history-editor`, `panel:chrome/side-panel-start-history-rename`, `panel:chrome/side-panel-start-history-move`, `panel:chrome/side-panel-confirm-history-action`, `panel:chrome/side-panel-confirm-history-share`, `panel:chrome/side-panel-build-ui`

First run: to confirm

### Preconditions and visual anchors

- Start: the panel, `lane-chrome`, gate Normal. Send `QA short` in a new chat, then `QA echo second` in another new chat.
- State: one project exists (Set up MAKE-PROJECT QA Chrome).
- Anchors: the clock button ("Recent chats") at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the clock ("Recent chats") | A full panel "Recent chats" with an x ("Close recent chats"); two rows, each with a title, a short age such as "2m" and three dots; the newest first. Each row is read aloud as "Open chat: title, age" | 5 s |
| 2 | Click the three dots of the older chat ("More actions for …") | "Share", "Rename", "Pin", "Move to project", "Archive", "Open in Web", "Copy session ID", "Delete chat" | 3 s |
| 3 | Click "Rename" | A field with the title ("Chat name") with "Save" and "Cancel" | 2 s |
| 4 | Type `QA renamed` | The new words are in the field | 2 s |
| 5 | Press Return | The row reads "QA renamed"; "Chat renamed." | 5 s |
| 6 | Click its three dots | The menu | 2 s |
| 7 | Click "Pin" | "Chat pinned to the top."; the row is first and says "Pinned" | 5 s |
| 8 | Click its three dots | The menu shows "Unpin" | 2 s |
| 9 | Click "Move to project" | A list ("Project for this chat") with "No project" and the project, "Save", "Cancel" | 5 s |
| 10 | Choose "QA Chrome" | It is selected | 2 s |
| 11 | Click "Save" | "Moved to QA Chrome." | 5 s |
| 12 | Click its three dots | The menu | 2 s |
| 13 | Click "Share" | "Create a link that anyone who has it can use to read this chat?", "How sharing works", "Create link" and "Cancel" | 3 s |
| 14 | Click "Create link" | "Link copied." with or without "It works until" and a date; if the chat is not saved yet, "Save changes now" is offered first | 15 s |
| 15 | Click its three dots | The menu | 2 s |
| 16 | Click "Archive" | "Archive this chat? It leaves your recent chats and moves to Archived, on this device and in your AGI account. You can restore it from there." with "Archive" and "Cancel" | 3 s |
| 17 | Click "Archive" | "Chat archived. Find it under Archived."; the row is gone and a button "Archived" appears at the top | 5 s |
| 18 | Click "Archived" | The archived chat | 3 s |
| 19 | Click its three dots | "Unarchive" among the rows | 2 s |
| 20 | Click "Unarchive" | "Chat returned to recents." | 5 s |
| 21 | Click "Archived" | The recent chats again | 2 s |
| 22 | Click the row of the newer chat | The list closes and that chat shows | 5 s |
| 23 | Click the small arrow beside the title, under the header | "Schedule…", "Rename", "Pin", "Add to project", "Archive", "Continue on phone", "Copy session ID", "Delete chat" | 3 s |
| 24 | Click "Copy session ID" | "Session ID copied." | 3 s |
| 25 | Click the clock | "Recent chats" | 3 s |
| 26 | Click the three dots of "QA renamed" | The menu | 2 s |
| 27 | Click "Delete chat" | "Delete this chat from this device and from your AGI account? It stays in Recently deleted on the web for 30 days, where you can restore it." with "Delete chat" and "Cancel" | 3 s |
| 28 | Click "Delete chat" | "Deleting chat…" then "Chat deleted." | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Look | When the panel opens, rows from this browser show at once; the account copy arrives later without moving them under the pointer | 2 s |
| 30 | Repeated press | Click the three dots of the chat | The menu | 2 s |
| 31 | Repeated press | Click "Delete chat" | The question | 2 s |
| 32 | Repeated press | Rapid-click "Delete chat" | One "Chat deleted." and no error | 10 s |
| 33 | Session ends while idle | Set up SESSION-END | "Recent chats" closes by itself and "Sign in to chat" shows | 15 s |
| 34 | Session ends mid-action | Set up SIGN-IN lane-chrome | The greeting | 30 s |
| 35 | Input limits | Click the clock | "Recent chats"; "Search recent chats" shows only with more than 10 chats | 5 s |
| 36 | Input limits | Click the three dots of a chat | The menu | 2 s |
| 37 | Input limits | Click "Rename" | The field with the title | 2 s |
| 38 | Input limits | Paste 201 letters | The field holds 200 and no more | 3 s |
| 39 | Input limits | Press Escape | The old title is unchanged | 2 s |
| 40 | Input limits | Click the three dots of a chat | The menu | 2 s |
| 41 | Input limits | Click "Rename" | The field with the title | 2 s |
| 42 | Input limits | Clear the field | The field is empty | 2 s |
| 43 | Input limits | Press Return | The chat takes its automatic title again; "Chat renamed." | 5 s |
| 44 | Empty | Look | After the last chat is deleted the list says "No saved conversations"; with others left in the account this is BLOCKED | 2 s |
| 45 | Error | Set up GATE-FAILING | "Network gate: Server errors" | 2 s |
| 46 | Error | Click the x of "Recent chats" | The chat | 2 s |
| 47 | Error | Click the clock | "Account history could not be refreshed. Your saved chats remain on this device." | 20 s |
| 48 | Error | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 49 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 50 | Offline | Press Escape | "Recent chats" closes | 2 s |
| 51 | Offline | Click the clock | The same line as step 44 | 20 s |
| 52 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 53 | Refresh | Close the panel with its x | The panel is gone | 2 s |
| 54 | Refresh | Click the AGI icon in the toolbar | The titles, pins and deletions are kept | 15 s |
| 55 | Loading | Look | A row with a running task says "Task running" and has a square ("Stop the task in …"); see page-control-and-approvals.md | 2 s |
| 56 | Error | Look (BLOCKED: the account must refuse a deletion for a day, for example a chat of a workspace the person has left) | A Chrome notification "Not deleted from your account": "A chat you deleted here is still in your AGI account. If it is in a workspace you left, ask its admin to delete it. If not, delete it on the web." Chats deleted after it are still removed from the account | 5 s |

### Pass

Rename, pin, move, archive, share and delete each do one thing once, ask first where they lose something, and are still true after the panel is reopened.

### Fail

Take a screenshot of the panel, and write the step number, what you saw word for word and the chat's title.

### Reset

1. Delete the chats of this flow. In the web app delete the project "QA Chrome" and remove the share link under Settings.
