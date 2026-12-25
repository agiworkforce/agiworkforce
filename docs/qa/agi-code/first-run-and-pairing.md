# AGI Code: first run, pairing and sign-in pages

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The first page of a fresh AGI Code, setting up the agent, pairing a browser with the server, and the pages that other people or programs open (guest, agent sign-in). Signing in to a model from a thread is also in `agi-code/thread-timeline.md`. AGI Code has no cloud service of its own, so the screens of that service cannot be reached; steps that name them are BLOCKED.

## Covers

- `agi-code:/approve-agent`
- `agi-code:/connect`
- `agi-code:/connect-agent`
- `agi-code:/guest`
- `agi-code:/pair`
- `agi-code:/welcome`
- `dialog:agi-code/connect-onboarding`
- `dialog:agi-code/host-requests`
- `dialog:agi-code/relay-client-install`
- `dialog:agi-code/remove-t3-connect-environment`
- `dialog:agi-code/ssh-password-prompt`
- `panel:agi-code/approve-agent-surface`
- `panel:agi-code/clerk-user-profile-page`
- `panel:agi-code/cloud-environment-connect-list`
- `panel:agi-code/connect-agent-surface`
- `panel:agi-code/connect-cli-auth-surface`
- `panel:agi-code/desktop-sign-in-step`
- `panel:agi-code/first-run-gate`
- `panel:agi-code/guest-page`
- `panel:agi-code/mobile-clients-user-profile-page`
- `panel:agi-code/pairing-route-surface`
- `panel:agi-code/permission-checklist`
- `panel:agi-code/t3-connect-sidebar-sign-in`
- `panel:agi-code/t3-connect-user-profile-page`
- `panel:agi-code/tunnel-usage`
- `panel:agi-code/welcome-agent-setup`
- `panel:agi-code/welcome-page`

## Set up for this file

- **AGI-FRESH.** AGI-STOP, then in Terminal 5 Run `pnpm dev --home-dir ~/agi-qa-code-home`. Open the pairing address in a normal window. Nothing of your normal data is read. If `~/agi-qa-code-home` exists from an earlier run, move it to the Trash first.
- Do AGI-SECOND before step 1 of every flow that uses AGI-SIGNOUT. In CODE-FIRST-01 do it from the welcome page after step 10, or those two steps are BLOCKED.
- Not yet read in code, so their words come from labels: the pages of CODE-FIRST-04. Where a word differs but the control works, the step is PASS; write the words you saw.

## Flow CODE-FIRST-01: Open AGI Code for the first time and start

Covers: `agi-code:/welcome`, `panel:agi-code/welcome-page`, `panel:agi-code/welcome-agent-setup`, `panel:agi-code/first-run-gate`

First run: to confirm

First run: seen in part, 2026-12-25. A picture shows the page "You're set. 1 agent ready." with "Agents", "AGI", "Ready", "Add more agents" and "Start".

### Preconditions and visual anchors

- Start: AGI-FRESH, window 1280 by 800.
- State: `agi` is installed. The data folder is new, so no project and no thread exists.
- Anchors: a heading "You're set." with "1 agent ready."; the word "Agents" at the left; a row with the AGI mark and "AGI"; "Add more agents" below it; a blue "Start" button at the bottom right of the list.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the page | "You're set. 1 agent ready.", under "Agents" the row "AGI" with "Ready", "Add more agents" and "Start". No other company's agent | 30 s |
| 2 | Click "Add more agents" | The arrow beside "Add more agents" turns; no other company's agent is listed as installed | 3 s |
| 3 | Click "Start" | The button reads "Starting…", then the home page "What should we work on?" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 4 | Loading | Set up AGI-FRESH again | The welcome page | 60 s |
| 5 | Loading | Set up AGI-PAUSE | The page does not change | 10 s |
| 6 | Loading | Reload | Only the start screen with the logo, never a blank page | 20 s |
| 7 | Loading | Set up AGI-RESUME | The welcome page appears without another press | 30 s |
| 8 | Repeated press | Rapid-click "Start" | One home page. In Terminal 5 no error, and no second project or thread appears | 20 s |
| 9 | Session ends while idle | Set up AGI-SIGNOUT | After a reload the first tab shows "Pair with this environment" | 30 s |
| 10 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at the welcome page | 30 s |
| 11 | Input limits | Look at the page | No text field | 3 s |
| 12 | Empty | Look under the list of agents | "Start" can be pressed with no project chosen | 3 s |
| 13 | Error | Set up AGI-STOP | The page stays as it is | 20 s |
| 14 | Error | Click "Start" | A notice "Could not finish setup" with "Your settings could not be saved. Try again."; the page stays | 20 s |
| 15 | Offline | Look at the page | "Start" can be pressed again | 10 s |
| 16 | Offline | Run `pnpm dev --home-dir ~/agi-qa-code-home` in Terminal 5 | It prints a pairing address | 60 s |
| 17 | Offline | Reload | The welcome page | 60 s |
| 18 | Refresh | Reload | After "Start" was pressed once, the home page comes, never the welcome page again | 20 s |

### Pass

A fresh AGI Code showed one ready agent, "Start" led to the home page once, and the welcome page did not return after a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the last 20 lines of Terminal 5.

### Reset

1. AGI-STOP, close the private windows, move `~/agi-qa-code-home` to the Trash, run `pnpm dev` again and open its pairing address.

## Flow CODE-FIRST-02: Pair a browser with the server, and see what a lost pairing shows

Covers: `agi-code:/pair`, `panel:agi-code/pairing-route-surface`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI-START done; a private window (Command Shift N) at `http://localhost` with the port of the pairing address, path `/pair`.
- State: the first window is paired and shows AGI Code.
- Anchors: the heading "Pair with this environment"; under it a sentence; a field "Pairing token" with the grey words "Paste a one-time token or pairing secret"; the button "Continue".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the private window | The heading "Pair with this environment", the field "Pairing token" and "Continue" | 5 s |
| 2 | Type `wrong-token` in "Pairing token" | The characters stand in the field | 2 s |
| 3 | Click "Continue" | The button reads "Pairing..." for a moment, then a red box "Invalid pairing token. Check the token and try again."; the field keeps the text | 10 s |
| 4 | Clear "Pairing token" | The grey words are back | 2 s |
| 5 | Press Return | A red box "Enter a pairing token to continue." | 5 s |
| 6 | Switch to the first window | The first window shows the app | 10 s |
| 7 | Open Settings, "Sharing & access" | "Clients" with "Create link" and your own row with "This device" | 10 s |
| 8 | Click "Create link" | A dialog "Create pairing link" | 5 s |
| 9 | Click "Create link" in the dialog | A dialog "Pairing link" with "Copy link" and "Copy code only" | 10 s |
| 10 | Click "Copy code only" | The button reads "Copied" | 3 s |
| 11 | Switch to the private window | The private window shows "Pair with this environment" with an empty field | 3 s |
| 12 | Paste into "Pairing token" | The code stands in the field | 3 s |
| 13 | Click "Continue" | "Pairing..." then the AGI Code home page | 20 s |
| 14 | Close every private window | Only the first window is left | 5 s |
| 15 | Press Command Shift N | A new private window | 5 s |
| 16 | Open `http://localhost` with your port and `/pair` | "Pair with this environment" | 20 s |
| 17 | Paste the used code into "Pairing token" | The code stands in the field | 2 s |
| 18 | Click "Continue" | A red box "Invalid pairing token. Check the token and try again." | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up AGI-PAUSE | The page does not change | 10 s |
| 20 | Loading | Open the pairing path in a new private window | Only the start screen with the logo, never the app | 20 s |
| 21 | Loading | Set up AGI-RESUME | The page "Pair with this environment" shows without a reload | 60 s |
| 22 | Repeated press | Type a new code from "Create link" into "Pairing token" | The code stands in the field | 5 s |
| 23 | Repeated press | Rapid-click "Continue" | One pairing: the home page opens once, and "Sharing & access" lists one new client, not five | 20 s |
| 24 | Session ends while idle | Set up AGI-SIGNOUT | After a reload of the first window, "Pair with this environment" | 30 s |
| 25 | Session ends mid-action | Type `half` in "Pairing token" after a Reload of a signed-out tab | The word is in the field. Never the threads of the app behind it | 10 s |
| 26 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page | 20 s |
| 27 | Input limits | Paste 5,000 letters `a` into "Pairing token" | The words stand in the field | 2 s |
| 28 | Input limits | Click "Continue" | One red message; the field and the page keep their width | 10 s |
| 29 | Input limits | Type `<b> 😀 سلام` in the cleared field | The words stand in the field | 2 s |
| 30 | Input limits | Click "Continue" | The characters stand as typed, nothing is bold, one red message | 10 s |
| 31 | Empty | Clear "Pairing token" | Only the grey words; no error until "Continue" is pressed | 3 s |
| 32 | Error | Set up AGI-STOP | The page stays | 40 s |
| 33 | Error | Type any word | The words stand in the field | 2 s |
| 34 | Error | Click "Continue" | A red message; the field keeps the word | 20 s |
| 35 | Offline | Set up AGI-AGAIN | The terminal prints a pairing address | 60 s |
| 36 | Offline | Set up BROWSER-OFFLINE | Chrome's Network list reads "Offline" | 20 s |
| 37 | Offline | Click "Continue" | A red box; the field keeps its text. Not settled by code: write the words of the box | 40 s |
| 38 | Offline | Set up BROWSER-ONLINE | Chrome's Network list reads "No throttling" | 10 s |
| 39 | Offline | Reload | The form comes back | 10 s |
| 40 | Refresh | Reload the paired first window | The app, without asking to pair again | 20 s |

### Pass

A wrong or used token was refused with a message, a new token paired the browser once, and no page of the app was shown without pairing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the first line of the red box.

### Reset

1. Set up BROWSER-ONLINE. In "Sharing & access" revoke the clients you added, and close the private windows.

## Flow CODE-FIRST-03: Open the pages that another person or program opens

Covers: `agi-code:/guest`, `panel:agi-code/guest-page`, `agi-code:/connect`, `agi-code:/connect-agent`, `agi-code:/approve-agent`, `panel:agi-code/approve-agent-surface`, `panel:agi-code/connect-agent-surface`, `panel:agi-code/connect-cli-auth-surface`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI-START done, signed in in the first tab.
- State: no guest link and no agent sign-in was started.
- Anchors: the address bar; each of the four pages has a heading in the middle and no sidebar.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open the app's address with `/guest` | "This link has ended or is not valid" and "Ask the owner for a new link. Each link works in one browser." No thread shows | 20 s |
| 2 | Open the app's address with `/approve-agent` | The home page of the app: this address has no page here | 20 s |
| 3 | Open the app's address with `/connect-agent` | "This sign-in cannot continue" and "Close this page and start the sign-in again from your agent." No "Approve" | 20 s |
| 4 | Open the app's address with `/connect` | The home page of the app: this address has no page here | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Set up AGI-PAUSE | The page does not change | 10 s |
| 6 | Loading | Open `/guest` | "This link has ended or is not valid" | 20 s |
| 7 | Loading | Set up AGI-RESUME | The same words | 30 s |
| 8 | Repeated press | Rapid-click the heading on the `/guest` page | Nothing changes; the page has no button to press twice | 3 s |
| 9 | Session ends while idle | Set up AGI-SIGNOUT | The first tab does not move | 30 s |
| 10 | Session ends while idle | Open `/guest` in the first tab | The same words as step 1: this page never needs a session | 30 s |
| 11 | Session ends mid-action | Open `/connect-agent` while signed out | "This sign-in cannot continue"; never "Approve" | 20 s |
| 12 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page | 20 s |
| 13 | Input limits | Open `/guest` with `?token=` and 2,000 letters `a` after it | The same words as step 1; the page does not widen | 20 s |
| 14 | Empty | Look at `/guest` | No name field, no message field and no file list without a valid link | 3 s |
| 15 | Error | Set up AGI-STOP | The page stays with its words | 10 s |
| 16 | Error | Reload `/guest` | Chrome's own page that the address cannot be reached | 10 s |
| 17 | Offline | Set up AGI-AGAIN | The terminal prints a pairing address | 60 s |
| 18 | Offline | Set up BROWSER-OFFLINE | Chrome's Network list reads "Offline" | 10 s |
| 19 | Offline | Reload | Chrome's offline page | 10 s |
| 20 | Offline | Set up BROWSER-ONLINE | Chrome's Network list reads "No throttling" | 20 s |
| 21 | Offline | Reload | The words of step 1 | 20 s |
| 22 | Refresh | Reload | The same words again | 10 s |

### Pass

Each of the four pages said in words that nothing can be approved or read without a real link or request, signed in or not.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the address you opened, without the part after `?`.

### Reset

1. Open the app's home address.

## Flow CODE-FIRST-04: Look for the screens of the cloud service and of the desktop app

Covers: `dialog:agi-code/connect-onboarding`, `dialog:agi-code/host-requests`, `dialog:agi-code/relay-client-install`, `dialog:agi-code/remove-t3-connect-environment`, `dialog:agi-code/ssh-password-prompt`, `panel:agi-code/clerk-user-profile-page`, `panel:agi-code/cloud-environment-connect-list`, `panel:agi-code/desktop-sign-in-step`, `panel:agi-code/mobile-clients-user-profile-page`, `panel:agi-code/permission-checklist`, `panel:agi-code/t3-connect-sidebar-sign-in`, `panel:agi-code/t3-connect-user-profile-page`, `panel:agi-code/tunnel-usage`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI-START done, the home page, 1280 by 800.
- State: a browser, not the desktop app. No AGI Code cloud account exists.
- Anchors: the gear (Settings) at the bottom left; in Settings the list at the left with "Environments" and "Sharing & access".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings list at the left | 5 s |
| 2 | Look at the bottom of the Settings list | No button "Sign in to AGI Code" and no "Retry AGI Code" | 3 s |
| 3 | Click "Environments" | The machine you are on. No "Mobile clients", no "Machines waiting to join", no "Manage tunnels" | 5 s |
| 4 | Click "Sharing & access" | "Create link" and the list of clients. No tunnel controls | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Click "Sharing & access" after a Reload | The list of clients and no control of a cloud account | 10 s |
| 6 | Repeated press | Rapid-click "Environments" | The page opens once | 3 s |
| 7 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays where it is | 30 s |
| 8 | Session ends while idle | Click "Environments" | The page "Environments" opens; no pairing page | 30 s |
| 9 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page | 20 s |
| 10 | Input limits | Look at "Environments" and "Sharing & access" | Neither page has a button to sign in to a cloud account | 3 s |
| 11 | Empty | Look at "Environments" | One machine, this one | 3 s |
| 12 | Error | Set up AGI-STOP | The page stays | 40 s |
| 13 | Error | Click "Sharing & access" | The client list reads "No connected environments." and "Not shown while offline: " with the machine name | 30 s |
| 14 | Offline | Set up AGI-AGAIN | The terminal prints a pairing address | 60 s |
| 15 | Offline | Reload | The list of clients | 60 s |
| 16 | Refresh | Reload | The same Settings page | 20 s |

### Pass

No screen of a cloud account was reachable, and none of them opened by itself.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the name of the screen that opened and what opened it.

### Reset

1. Revoke the clients you added, close the private window, and open the home page.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- A second agent, which this build does not offer: "Set up", "Set up an agent", "Not set up", "Installed", "Checking…", "Sign in", "Install", "Turn on", "Turn on: ", "Set up all", "Installed · up next", "Installing…", "Step 1 of 2", "Starting the official installer…", "Checking your sign-in…", "Getting the sign-in page ready…", "Cancel setup: ", "Show command", "Hide command", "Copy link", "Copy code", "Your code", "Paste the code", "Finish", "Code from ", "Open again", "Start again", "Open ", "Other ways to sign in", "Use a terminal", "Open terminal", "More agents in the ACP Registry", "Browse", "Close".
- History to bring in: "Bring in your projects", "Projects", "Find my projects", "Select all", "Select none", "Hide", "Other folders", "Back", "Start without an agent", "Import threads and start", "Importing…", "Finishing setup", "One moment.". The desktop app: "Add to PATH".
- The hosted copy of the app: "Add this backend?", "Add backend", "Cancel", "Try again", "Open app", "Backend paired", "Reload app". Its sign-in pages: "Browser authorization", "Connecting your terminal", "Sign in", "Retry sign-in", "This sign-in link is incomplete", "Could not load sign-in".
- A guest link, which needs a tunnel: "Join a shared thread", "Your name", "Message", "Attach files", "Files to attach", "Attached files", "Remove ", "Send", "The owner approves each message", "The owner stopped sharing this thread.".
- A program that asks to sign in: "Agent sign-in", "Sign-in code", "Paste a code", "What it may do", "Read only", "Approve ", "Deny", "Denying…", "Use another account", "Use a sign-in code instead".
- The cloud service: "Publish this environment", "Publish agent activity", "Require approval for new devices", "Not now", "Continue", "Enabling…", "Done", "Add machine", "Reject", "Retry", "Add route", "Add", "Adding…", "Download and install", "Remove from this device", "AGI Code settings", "Deregister", "Deregistering…", "Loading environments…", "No AGI Code environments", "Could not load AGI Code environments", "Refresh", "Could not load mobile clients", "Mobile clients", "Machines waiting to join", "Manage tunnels", "Sign in to AGI Code", "Retry AGI Code".
- The desktop app: a password prompt for another computer ("Dismiss", "Cancel", "Continue"), "Sign in with GitHub", "Sign in with Google", "Sign in with email", "Sign in with a passkey", "Skip for now", and the macOS permission rows with "Allow".
