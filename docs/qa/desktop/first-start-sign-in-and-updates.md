# AGI Desktop: first start, sign in, links and updates

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

What the program itself draws before and around the web page: the start, the sign-in screen, the screens for no connection and a crash, links that open the app, updates, and the question before unsaved words are lost. Sign-in pages in the browser are in `account/device-sign-in-and-pairing.md`; menus are in `desktop/menus-tray-and-shortcuts.md`.

## Covers

- `window:desktop/main-create-shell-window`
- `window:desktop/loading-overlay-show-loading-overlay`
- `window:desktop/shell-screens`
- `window:desktop/sign-in-screen`
- `dialog:web/desktop-browser-sign-in`
- `panel:web/desktop-route-message`
- `native-dialog:desktop/main-open-local-thread-from-link`
- `native-dialog:desktop/main-configure-session`
- `notification:desktop/main-register-ipc-handlers`
- `notification:desktop/main-native-notification`
- `native-dialog:desktop/desktop-cloud-update-desktop-update-prompt`
- `native-dialog:desktop/main-show-update-prompt`
- `panel:web/desktop-update-row`
- `outside:macos/gatekeeper-first-open`
- `native-dialog:desktop/main-offer-apps-folder-move`
- `notification:desktop/main-announce-update-ready`
- `panel:web/desktop-update-notice`
- `panel:web/desktop-update-ready-row`
- `native-dialog:desktop/main-leaves-unsaved-page`

## Set up for this file

All five desktop files use this part. There is no installer to test yet: a real one needs Apple's certificate. The tester runs the program from the repository, as `docs/MAC_STUDIO_SETUP.md` ("Building the apps on this Mac") says. A person does the first start, because macOS may ask for permissions.

- **DESK-BUILD.** Once, and after each change of the code: in the repository folder Run `scripts/dev/heavy-job.sh pnpm --filter @agiworkforce/desktop build:electron`.
- **DESK-START.** "Start the stack" runs. In Terminal 8, in the folder `apps/desktop`, Run `export VITE_CLERK_PUBLISHABLE_KEY="$(sed -n 's/^NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=//p' ../web/.env.local | tr -d '"')"` once, then `AGI_DESKTOP_USER_DATA_DIR="$HOME/agi-qa-desktop" AGI_CLOUD_APP_ORIGIN=http://localhost:3000 pnpm exec electron .` This is the **start line**. The program keeps its own data in `agi-qa-desktop` in your home folder, so an installed copy on this Mac is never touched. The terminal stays busy while the program runs.
- **DESK-SIGN-IN.** On the screen "Sign in to AGI" click "Continue in browser". In the browser sign in as `lane-desktop` when it asks. When the browser asks whether to open the app, allow it; in this run the app is named "Electron" there. If the browser asks nothing in 10 seconds, macOS did not know where the link goes: press Command Option J in that tab, copy the address in the line "Failed to launch" (it begins `agiworkforce-cloud://sign-in`) and do DESK-LINK with it. A link works once and for ten minutes; to cancel a request that waits, click "Cancel".
- **DESK-LINK address.** In a new Terminal in `apps/desktop` Run the start line with the address in single quotes at its end, after the dot. The second start hands the address to the open program and ends by itself.
- **DESK-FRESH.** Quit the program, then Run `mv ~/agi-qa-desktop ~/.Trash/agi-qa-desktop-$(date +%s)`. The next start is a first start.
- **DESK-OFFLINE, DESK-ONLINE.** Choose "Toggle Developer Tools" in the menu "View" (only a run from the repository has it), choose Network, and in the list that says "No throttling" choose "Offline", or "No throttling" again. Cuts the window only.
- **MENU.** 'Choose "Copy URL" in the menu "View"' is one movement: hold the mouse button on the name in the bar at the top of the screen, move to the line, let go.

What macOS may ask in this run, and who answers: notifications, the microphone, screen recording and accessibility, each at the first use, under the name "Electron" or "Terminal", because the program is not signed and Terminal started it. Once it may ask to use "AGI Desktop Safe Storage" from the keychain. A person answers; an agent writes BLOCKED and asks. After screen recording is allowed the program must be quit and started again. No question about a program "downloaded from the Internet" comes, since nothing was downloaded. If no notification ever shows although macOS allows it, write BLOCKED: "needs a signed build".

## Flow DESK-START-01: Start the program, close it, and find it again

Covers: `window:desktop/main-create-shell-window`, `window:desktop/loading-overlay-show-loading-overlay`, `window:desktop/shell-screens`

First run: to confirm

### Preconditions and visual anchors

- Start: nothing runs under Terminal 8; gate on Normal; Set up DESK-BUILD is done.
- State: a first start (Set up DESK-FRESH). The browser is signed in as `lane-desktop`.
- Anchors: the Dock at the bottom of the screen; the AGI symbol in the menu bar at the top right; in the window three round buttons at the top left and no title text.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up DESK-START | The AGI icon is in the Dock and one window opens, never an empty white one. After a moment it reads "Sign in to AGI" with the button "Continue in browser" | 30 s |
| 2 | Look at the window | About 1280 by 800, in the middle of the screen, with the three round buttons over the page and no bar of its own | 3 s |
| 3 | Look at the top right of the screen | The AGI symbol in the menu bar | 5 s |
| 4 | Set up DESK-SIGN-IN | The program is in front with a greeting and the message box | 60 s |
| 5 | Type `QA short` | The words are in the message box | 2 s |
| 6 | Press Return | "Short answer from the test model." | 20 s |
| 7 | Drag the window by the empty strip at its very top, to the right | The window moves with the pointer | 3 s |
| 8 | Resize the window to 1000 by 700 | The page fits the new size, nothing is cut off | 3 s |
| 9 | Close the window | The window is gone. The Dock icon and the symbol in the menu bar stay | 3 s |
| 10 | Click the AGI icon in the Dock | The same window with the same chat, at once and without loading | 3 s |
| 11 | Quit AGI Desktop | Window, Dock icon and symbol are gone, and Terminal 8 is ready for a command | 10 s |
| 12 | Set up DESK-START | The window opens at the same place and size, signed in, with the same chat | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Quit AGI Desktop | The program is gone | 10 s |
| 14 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 15 | Loading | Set up DESK-START | Within 2 seconds a window with the AGI symbol, a turning ring and "Opening AGI Desktop"; then the chat, never a white window | 40 s |
| 16 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 17 | Loading | Quit AGI Desktop | The program is gone | 10 s |
| 18 | Loading | Run `pkill -STOP -f network-gate.mjs` | Terminal is ready for the next command. The gate now holds every request | 2 s |
| 19 | Loading | Set up DESK-START | "Opening AGI Desktop" for about 20 seconds, then "Can't reach AGI", "The service did not respond. Try again in a moment.", "Try again" and "Reference: net-7" | 30 s |
| 20 | Loading | Run `pkill -CONT -f network-gate.mjs` | The chat comes back by itself, without pressing "Try again" | 70 s |
| 21 | Repeated press | Set up DESK-START in a second Terminal while the program runs | No second program: the second start ends by itself and the open window comes to the front | 20 s |
| 22 | Repeated press | Rapid-click the AGI icon in the Dock | One window | 5 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The window shows the chat, or already "Sign in to AGI" | 75 s |
| 24 | Session ends while idle | Reload | "Sign in to AGI" with "Continue in browser". The window never shows a page with a password field | 20 s |
| 25 | Session ends while idle | Set up DESK-SIGN-IN | The chat you were in, not a new one | 60 s |
| 26 | Session ends mid-action | Type `HALF` | The word is in the message box | 2 s |
| 27 | Session ends mid-action | Click the account button at the bottom of the sidebar | A menu with "Log out" | 3 s |
| 28 | Session ends mid-action | Click "Log out" | "Sign in to AGI" | 20 s |
| 29 | Session ends mid-action | Set up DESK-SIGN-IN | The chat, or a new chat, with an empty message box: logging out throws away unsent words | 60 s |
| 30 | Input limits | Resize the window to 600 by 400 | It stops at 800 by 600 and no control is hidden | 3 s |
| 31 | Empty | Look | The program has no empty start: without an account it shows "Sign in to AGI", with one a greeting | 2 s |
| 32 | Error | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 33 | Error | Reload | "Can't reach AGI", "The service did not respond. Try again in a moment.", "Try again" and a "Reference:" | 15 s |
| 34 | Error | Click "Try again" | The same screen, not a blank one | 15 s |
| 35 | Error | Set up GATE-NORMAL | The chat comes back by itself | 70 s |
| 36 | Error | Run `pkill -KILL -f 'Electron Helper .Renderer'` | The page goes blank for a moment and comes back by itself where it was | 15 s |
| 37 | Error | Run `pkill -KILL -f 'Electron Helper .Renderer'` again within 30 seconds of the first | "This window stopped responding" with "It stopped twice in a row, so it was not reloaded again.", the button "Reload" and "Reference: renderer-killed" | 15 s |
| 38 | Error | Click "Reload" | The chat page | 20 s |
| 39 | Error | Look | BLOCKED: "This page is temporarily unavailable" with "The app will retry automatically. You can also try again now." and "Try again" shows only when the server itself answers a page with an error; the gate lets pages load | 2 s |
| 40 | Offline | Set up DESK-OFFLINE | The list in the tools reads "Offline" | 3 s |
| 41 | Offline | Reload | "You're offline", "This device is not connected to the internet. Reconnect and try again.", "Try again" and "Reference: net-106" | 10 s |
| 42 | Offline | Set up DESK-ONLINE | The chat comes back by itself | 70 s |
| 43 | Offline | Look | BLOCKED: "Can't connect to AGI" with "Check your internet connection and any VPN, proxy or firewall, then try again." needs an address on the internet that cannot be looked up | 2 s |
| 44 | Refresh | Reload | The same chat, the same window size | 15 s |

### Pass

One window per start, never blank, back at its place, size and page; every screen that says something went wrong also led back by itself.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the last ten lines of Terminal 8 and the words after "Reference:".

### Reset

1. Set up GATE-NORMAL and DESK-ONLINE, and run `pkill -CONT -f network-gate.mjs`.
2. Delete the chat you made.

## Flow DESK-SIGNIN-01: Sign in through the browser

Covers: `window:desktop/sign-in-screen`, `dialog:web/desktop-browser-sign-in`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop started (Set up DESK-START), signed out, gate on Normal.
- State: the browser is signed in as `lane-desktop`.
- Anchors: in the middle of the window "Sign in to AGI"; under it one button "Continue in browser". No field for a name or password anywhere.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Sign in to AGI" and "Continue in browser" | 3 s |
| 2 | Click "Continue in browser" | The browser comes to the front with "Open AGI Desktop to finish signing in" | 20 s |
| 3 | Switch to AGI Desktop | "Finish signing in in your browser" with "Open browser again" and "Cancel" | 3 s |
| 4 | Click "Cancel" | "Sign in to AGI" again | 3 s |
| 5 | Click "Continue in browser" | A new tab in the browser | 15 s |
| 6 | Switch to AGI Desktop | "Finish signing in in your browser" | 3 s |
| 7 | Click "Open browser again" | One more tab of the same page | 15 s |
| 8 | Set up DESK-SIGN-IN from the browser part on | The program comes to the front, "Signing you in" for a moment, then the chat page | 60 s |
| 9 | Look at the bottom of the sidebar | The name of `lane-desktop` | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Click the account button at the bottom of the sidebar | A menu with "Log out" | 3 s |
| 11 | Loading | Click "Log out" | "Sign in to AGI" | 20 s |
| 12 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 13 | Loading | Set up DESK-SIGN-IN | "Signing you in" with a turning ring for at least 5 seconds, then the chat page | 90 s |
| 14 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 15 | Repeated press | Click the account button at the bottom of the sidebar | A menu with "Log out" | 3 s |
| 16 | Repeated press | Click "Log out" | "Sign in to AGI" | 20 s |
| 17 | Repeated press | Rapid-click "Continue in browser" | The browser opens one or more tabs and the program shows "Finish signing in in your browser" once | 20 s |
| 18 | Repeated press | Set up DESK-SIGN-IN from the browser part on, in the last tab | Signed in once | 60 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED | The window shows the chat page or "Sign in to AGI" | 75 s |
| 20 | Session ends while idle | Reload | "Sign in to AGI" | 20 s |
| 21 | Session ends mid-action | Click "Continue in browser" | The browser shows the page that finishes the sign-in | 15 s |
| 22 | Session ends mid-action | Quit AGI Desktop before the browser is allowed to open it | The program is gone | 10 s |
| 23 | Session ends mid-action | Set up DESK-LINK with the address of that tab | The program starts and shows "Sign-in link expired." with "Try again": a new start does not know the old request | 40 s |
| 24 | Session ends mid-action | Click "Try again" | The browser opens, and the program shows "Finish signing in in your browser" | 15 s |
| 25 | Input limits | Set up DESK-LINK `agiworkforce-cloud://sign-in?code=abc&challenge=abc` | "Sign-in link expired." and "Try again". Nobody is signed in | 20 s |
| 26 | Empty | Set up DESK-SIGN-IN in a browser that is signed out | The browser first shows "Log in or sign up"; after signing in it goes on by itself | 90 s |
| 27 | Error | Click the account button at the bottom of the sidebar | A menu with "Log out" | 3 s |
| 28 | Error | Click "Log out" | "Sign in to AGI" | 20 s |
| 29 | Error | Click "Continue in browser" | The browser asks whether to open the app. Leave the question open | 20 s |
| 30 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 31 | Error | Click the button in the browser's question that opens the app | The program shows "Sign-in did not finish" with a red sentence, "Continue in your browser", a line about your organization's single sign-on, and "Sign in here instead" | 30 s |
| 32 | Error | Click "Continue in your browser" | A dialog "Continue in your browser" with "Finish signing in in your browser. Desktop opens again when you are done.", "Open the browser again" and "Cancel sign-in" | 15 s |
| 33 | Error | Click "Cancel sign-in" | The dialog closes. If it stays and reads "Sign-in needs attention", its second button is "Back to sign in" | 10 s |
| 34 | Error | Click "Sign in here instead" | "Sign in to AGI", the program's own screen | 15 s |
| 35 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 36 | Error | Look | BLOCKED: "Your browser didn't open." with "Try again" needs a Mac without a browser | 2 s |
| 37 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 38 | Offline | Click "Continue in browser" | The browser shows its own error page; the program keeps "Finish signing in in your browser" with "Cancel" | 15 s |
| 39 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 40 | Offline | Click "Open browser again" | The page that finishes the sign-in | 20 s |
| 41 | Refresh | Quit AGI Desktop | The program is gone | 10 s |
| 42 | Refresh | Set up DESK-START | "Sign in to AGI" from the start: a sign-in that was waiting is not kept | 30 s |

### Pass

The window never asked for a password, one sign-in came from many presses, and every link that was old, wrong or used said so and led back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the words on the browser page. Never write the code from the link.

### Reset

1. Set up GATE-NORMAL, then DESK-SIGN-IN.

## Flow DESK-LINK-01: Links and notifications that open the program

Covers: `panel:web/desktop-route-message`, `native-dialog:desktop/main-open-local-thread-from-link`, `native-dialog:desktop/main-configure-session`, `notification:desktop/main-register-ipc-handlers`, `notification:desktop/main-native-notification`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, on a new chat, gate on Normal.
- State: the folder `/tmp` is not allowed in AGI Desktop. Notifications for the program are allowed in macOS.
- Anchors: the message box; the strip with back, forward and new chat at the top left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up DESK-LINK `agiworkforce-cloud://settings/desktop` | The program comes to the front with the Settings window on "General desktop settings" | 20 s |
| 2 | Click the x at the top right ("Close settings") | The chat page | 3 s |
| 3 | Set up DESK-LINK `agiworkforce-cloud://settings/qa-none` | The program comes to the front and stays on the chat page: a link to nothing is dropped | 20 s |
| 4 | Set up DESK-LINK `agiworkforce-cloud://code/local/qa1?folder=/tmp` | The Code page and a question "Add this folder in AGI Code first, then open the session again." that names the folder, with "OK" | 20 s |
| 5 | Click "OK" | The question closes. The folder was not added | 3 s |
| 6 | Click the button for a new chat at the top left | A new chat | 10 s |
| 7 | Type `QA wait` | The words are in the message box | 2 s |
| 8 | Press Return | A sign of work under your message | 5 s |
| 9 | Switch to Finder | Finder is in front | 2 s |
| 10 | Look at the top right of the screen | A notification with the name of the chat and "Short answer from the test model." | 25 s |
| 11 | Click the notification | AGI Desktop is in front with that chat | 5 s |
| 12 | Look for a page that does not exist inside the program | BLOCKED: "This page doesn't exist.", "The address does not match anything in the app." and "Go to chat" show only when the page moves to a wrong address by itself; an address that is opened goes to a new chat | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up DESK-LINK `agiworkforce-cloud://settings/desktop` with the program closed | The program starts and then opens Settings on "General desktop settings" | 40 s |
| 14 | Repeated press | Set up DESK-LINK `agiworkforce-cloud://settings/desktop` twice | One Settings window | 30 s |
| 15 | Session ends while idle | Set up SESSION-REVOKED | The window shows the page or "Sign in to AGI" | 75 s |
| 16 | Session ends while idle | Set up DESK-LINK `agiworkforce-cloud://settings/desktop` | "Sign in to AGI", or Settings that then ask to sign in. Write which | 20 s |
| 17 | Session ends mid-action | Set up DESK-SIGN-IN within ten minutes of that link | Signed in, and the link that waited opens Settings | 60 s |
| 18 | Input limits | Set up DESK-LINK `agiworkforce-cloud://chat/%3Cb%3E` | A new chat, with a message that the conversation is unavailable, or nothing. Write which; no part of the address is shown as formatting | 20 s |
| 19 | Empty | Set up DESK-LINK `agiworkforce-cloud://` | The program comes to the front and nothing else happens | 20 s |
| 20 | Error | Look | BLOCKED: on macOS 26 the system draws its own window to share a screen. Where it does not, the program asks "Choose what to share with AGI Desktop" with a button for each screen and window, and "Cancel" | 2 s |
| 21 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 22 | Offline | Set up DESK-LINK `agiworkforce-cloud://settings/desktop` | The Settings window opens from what is loaded, or "Can't reach AGI". Write which | 20 s |
| 23 | Offline | Set up GATE-NORMAL | The page works again | 70 s |
| 24 | Refresh | Reload | The same page, and no old link opens a second time | 20 s |

### Pass

Each link opened its own page once, a folder was never added by a link, and the notification led to its chat.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the link word for word.

### Reset

1. Set up GATE-NORMAL, close Settings and delete the chat you made.

## Flow DESK-UPDATE-01: Ask for an update

Covers: `native-dialog:desktop/desktop-cloud-update-desktop-update-prompt`, `native-dialog:desktop/main-show-update-prompt`, `panel:web/desktop-update-row`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Desktop signed in as `lane-desktop`, gate on Normal.
- State: a run from the repository, version 0.0.1. It asks our own local server for versions, never the live site.
- Anchors: the first menu after the Apple symbol; in Settings, "Desktop app", "General" a row "App version · 0.0.1".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Choose "Check for Updates…" in the first menu | A question of the program with "OK". Its words are "You have the latest AGI Desktop version.", "No installer is published for this update channel.", "No newer version is available.", "AGI Desktop 1.0.0 is available." with its own number, or "AGI Desktop update information is currently unavailable." Write which | 20 s |
| 2 | Click the button that closes it ("OK" or "Later") | It is gone. Nothing was downloaded | 3 s |
| 3 | Press Command , (comma) | The Settings window | 10 s |
| 4 | Click "General" under "Desktop app" | "General desktop settings" | 5 s |
| 5 | Scroll to "App version" | The version and the button "Check for updates" | 3 s |
| 6 | Click "Check for updates" | "Checking…" greyed out, then one line such as "This is the latest version.", "No installer is published for this update channel.", "No newer version is available." or "Version" with a number and "is available.", and "Last checked" with the time | 20 s |
| 7 | Look | If a version is available there is also "Download installer". Do not click it: it opens the browser and loads a file | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 9 | Loading | Click "Check for updates" | "Checking…" for at least 5 seconds; the row keeps its height | 20 s |
| 10 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 11 | Repeated press | Triple-click "Check for updates" | The button is greyed out after the first press, and one new "Last checked" line shows | 20 s |
| 12 | Session ends while idle | Set up SESSION-REVOKED | The window shows the page or "Sign in to AGI" | 75 s |
| 13 | Session ends while idle | Choose "Check for Updates…" in the first menu | The same question as in step 1: an update needs no account | 20 s |
| 14 | Session ends mid-action | Look | Nothing is typed here, so a session that ends loses nothing | 2 s |
| 15 | Input limits | Look | There is no field to fill in | 2 s |
| 16 | Empty | Set up DESK-SIGN-IN | The chat page, or the page you left | 60 s |
| 17 | Empty | Press Command , (comma) | The row "App version" has no line under it until you ask | 10 s |
| 18 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 19 | Error | Choose "Check for Updates…" in the first menu | "AGI Desktop update information is currently unavailable." with "AGI Desktop update information is unavailable (503)." and "OK" | 20 s |
| 20 | Error | Click "OK" | It is gone | 2 s |
| 21 | Error | Click "Check for updates" | "AGI Desktop update information is unavailable (503)." in red under "App version"; the button works again | 20 s |
| 22 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 24 | Offline | Click "Check for updates" | "AGI Desktop could not reach the update service. Check your connection and try again." in red | 20 s |
| 25 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Offline | Click "Check for updates" | The line of step 6 again | 20 s |
| 27 | Refresh | Reload | The row is back without its last answer | 20 s |

### Pass

The program always said in one plain sentence what it found, and an answer that did not come said so and could be asked again.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the version shown and the words of the question.

### Reset

1. Set up GATE-NORMAL and close Settings.

## Flow DESK-PACKAGE-01: Needs more than this Mac

Covers: `outside:macos/gatekeeper-first-open`, `native-dialog:desktop/main-offer-apps-folder-move`, `notification:desktop/main-announce-update-ready`, `panel:web/desktop-update-notice`, `panel:web/desktop-update-ready-row`

First run: to confirm

### Preconditions and visual anchors

- Start: only with a packaged AGI Desktop: signed and downloaded, or for the last steps a Windows or Linux PC.
- State: this Mac runs the program from the repository, so every step here is BLOCKED until there is an installer.
- Anchors: the file that was downloaded; the folder "Applications".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open the downloaded AGI Desktop for the first time | BLOCKED: needs a signed installer. macOS says that it was downloaded from the internet and asks whether to open it. A copy that is not signed is refused; only a person may then allow it in System Settings, Privacy & Security, "Open Anyway" | 30 s |
| 2 | Look | BLOCKED: from outside "Applications" the program asks once "Move AGI Desktop to Applications?" with "It keeps itself up to date from there.", "Move to Applications" and "Not now" | 10 s |
| 3 | Click "Not now" | BLOCKED: the program works on, and never asks again | 5 s |
| 4 | Wait for a newer version to be loaded | BLOCKED: a notification "AGI Desktop update ready" with "Version" and its number "is downloaded. Restart AGI Desktop to finish updating." and the button "Relaunch to update" | 600 s |
| 5 | Look at the foot of the sidebar | BLOCKED: above your name a row "Update ready" with "Restart". Only on a page without a sidebar, as the sign-in page, a bar "AGI Desktop 1.0.1 is ready to install" stands at the top with "Relaunch to update" and "Later". When only an installer exists the bar reads "is available" with "Download installer" and "Later" | 30 s |
| 6 | Click "Later" | BLOCKED: where the bar was, it goes; in Settings the row still says "is ready. Restart Desktop to finish updating." with "Relaunch to update" | 5 s |
| 7 | Choose "Check for Updates…" in the first menu | BLOCKED: "AGI Desktop 1.0.1 is ready to install." with "Relaunch to update" and "Later". While it loads: "An update for AGI Desktop is downloading." On a personal hotspot or in Low Data Mode: "It is not downloading, because this network is in Low Data Mode or is a personal hotspot.", and the row in Settings says "It waits for another network" When that failed: "AGI Desktop 1.0.1 could not be downloaded." with "Download Installer" and "Later" | 20 s |
| 8 | Click "Restart" in the sidebar | BLOCKED: with work running, the question "Quitting stops the work running on this computer."; after yes the program restarts in the new version, at the same page | 120 s |
| 9 | Look on Windows | BLOCKED, needs a Windows PC: the window has no title bar of its own: its three buttons stand at the right end of the first row, back and forward behind the sidebar button, empty places in the row move the window, and the menu opens with Alt; "Settings", "Launch at Login" and Exit are in the menu "File", "Check for Updates" is in "Help", and the program does not update itself | 10 s |
| 10 | Look on Linux | BLOCKED, needs a Linux PC: the same places as on Windows; closing the last window keeps the program in the tray, or ends it when there is no tray | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Look | BLOCKED: an update loads without a bar and is only announced when it is ready | 2 s |
| 12 | Repeated press | Triple-click "Relaunch to update" | BLOCKED: one restart | 60 s |
| 13 | Session ends while idle | Look | BLOCKED: an update needs no account | 2 s |
| 14 | Session ends mid-action | Look | BLOCKED: unsent words are in the message box again after the restart | 2 s |
| 15 | Input limits | Look | There is no field to fill in | 2 s |
| 16 | Empty | Look | BLOCKED: without a newer version none of these show | 2 s |
| 17 | Error | Click "Relaunch to update" when the file is not complete | BLOCKED: "The update has not finished downloading. Check for updates again in a few minutes." in red | 10 s |
| 18 | Offline | Click "Download installer" without a connection | BLOCKED: the browser shows its own error page and the bar stays | 10 s |
| 19 | Refresh | Reload | BLOCKED: the bar comes back until the program was restarted | 15 s |

### Pass

On a packaged copy the first start, the move and an update each asked once and in plain words. On this Mac: every step is written as BLOCKED with what is missing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the version, the macOS version and where the program lay.

### Reset

1. Remove the test copy from "Applications" and empty its folder "AGI Cloud" only if this Mac had none before.

## Flow DESK-LEAVE-01: Leave a page with unsaved changes

Covers: `native-dialog:desktop/main-leaves-unsaved-page`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `lane-desktop`, nothing running, gate on Normal, the page "Scheduled" open.
- State: no schedule named "QA unsaved" exists.
- Anchors: "New task" at the top right of the page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "New task" | The dialog "New task" | 5 s |
| 2 | Type `QA unsaved` in the field for the name | The words are there | 2 s |
| 3 | Press Command Q | A question of the program "Discard unsaved changes?" with "Your changes have not been saved. If you leave now, they will be lost.", "Keep editing" and "Discard" | 5 s |
| 4 | Click "Keep editing" | The dialog "New task" with "QA unsaved" still in it | 3 s |
| 5 | Choose "Reload" in the menu "View" | The same question | 5 s |
| 6 | Click "Keep editing" | The words are still there | 3 s |
| 7 | Choose "Clear Cache and Restart…" under "Troubleshooting" in the menu "Help" | The question about the cache | 5 s |
| 8 | Click "Clear and Restart" | "Discard unsaved changes?" | 15 s |
| 9 | Click "Keep editing" | The words are still there and the program runs on | 3 s |
| 10 | Press Command Q | "Discard unsaved changes?" again | 5 s |
| 11 | Click "Discard" | The program is gone and does not start again by itself | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up DESK-START | The program opens without the question | 40 s |
| 13 | Empty | Click "New task" on the page "Scheduled" | An empty "New task" | 5 s |
| 14 | Empty | Press Command Q | The program ends without a question: nothing was typed | 12 s |
| 15 | Repeated press | Set up DESK-START | The program is open | 40 s |
| 16 | Repeated press | Click "New task" on the page "Scheduled" | An empty "New task" | 5 s |
| 17 | Repeated press | Type `QA unsaved` in the field for the name | The words are there | 2 s |
| 18 | Repeated press | Press Command Q three times quickly | One question | 5 s |
| 19 | Repeated press | Press Return | The question closes and the words are still there: "Keep editing" is the choice a key takes | 3 s |
| 20 | Input limits | Choose "Reload" in the menu "View" | The question has no field and names no text of the page | 5 s |
| 21 | Input limits | Click "Keep editing" | The words are still there | 3 s |
| 22 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 23 | Offline | Choose "Reload" in the menu "View" | The same question | 5 s |
| 24 | Offline | Click "Keep editing" | The words are still there | 3 s |
| 25 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The words stay, or the question comes before the page leaves for "Sign in to AGI" | 75 s |
| 27 | Session ends mid-action | Set up DESK-SIGN-IN | "Scheduled" again | 60 s |
| 28 | Error | Look at a quit with work running and unsaved words | First "Discard unsaved changes?" for the window with the words, then "Quitting stops the work running on this computer."; after "Keep editing" every window is still open and the work runs on | 5 s |
| 29 | Refresh | Reload | The page loads without the question: nothing is unsaved | 15 s |

### Pass

No unsaved word was lost without the question, "Keep editing" kept the page and the program as they were, and the program never did nothing without a word.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Close the dialog without saving and Set up GATE-NORMAL.
