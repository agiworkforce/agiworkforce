# AGI Code: browser preview, phones and simulators

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The browser inside the right panel, its floating window, and the tools for a phone simulator or emulator. In Chrome the page runs in a browser on the AGI Code server, which the server downloads the first time, so that step needs the network. Device steps need Xcode and Android Studio on the Mac.

## Covers

- `dialog:agi-code/server-browser-surface`
- `menu:agi-code/device-controls-rail`
- `menu:agi-code/preview-more`
- `panel:agi-code/browser-device-toolbar`
- `panel:agi-code/browser-surface-slot`
- `panel:agi-code/device-android-fold-controls`
- `panel:agi-code/device-duo-controls`
- `panel:agi-code/device-host-updates`
- `panel:agi-code/device-panel`
- `panel:agi-code/device-setup`
- `panel:agi-code/device-stream-view`
- `panel:agi-code/device-tools-panel`
- `panel:agi-code/preview-chrome-row`
- `panel:agi-code/preview-recent-url-card`
- `panel:agi-code/preview-unreachable`
- `panel:agi-code/thread-preview-mini-player`
- `shortcut:agi-code/preview-find`
- `shortcut:agi-code/preview-focus-url`
- `shortcut:agi-code/preview-refresh`
- `shortcut:agi-code/preview-reset-zoom`
- `shortcut:agi-code/preview-toggle`
- `shortcut:agi-code/preview-zoom-in`
- `shortcut:agi-code/preview-zoom-out`

## Set up for this file

Use the shared steps in the README (AGI-START, AGI-PROJECT, AGI-PAUSE, AGI-RESUME, AGI-SECOND, AGI-SIGNOUT, AGI-SIGNIN).

- **AGI-SITE.** Run `mkdir -p ~/agi-qa-files/site && printf '<title>QA site</title><h1>QA site</h1><a href="/two.html">two</a><p><input type="file">' > ~/agi-qa-files/site/index.html && printf '<title>Two</title><h1>Two</h1>' > ~/agi-qa-files/site/two.html`. Then in Terminal 7 Run `python3 -m http.server 8765 --directory ~/agi-qa-files/site`.

## Flow CODE-BROWSER-01: Open a local page in the browser panel and drive it

Covers: `dialog:agi-code/server-browser-surface`, `panel:agi-code/preview-chrome-row`, `panel:agi-code/preview-recent-url-card`, `panel:agi-code/preview-unreachable`, `panel:agi-code/browser-surface-slot`, `shortcut:agi-code/preview-toggle`, `shortcut:agi-code/preview-focus-url`, `shortcut:agi-code/preview-refresh`

First run: to confirm

### Preconditions and visual anchors

- Start: A thread in project "code".
- State: AGI-SITE is running. No browser tab is open. AGI-SECOND is done.
- Anchors: The address box "Search or enter URL" in the right panel.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Shift J | A panel at the right with a browser tab and the box "Search or enter URL" | 10 s |
| 2 | Look at the empty tab | "No preview yet" and "Type a URL above, or run a dev script.", or a list "Local servers". Write which | 10 s |
| 3 | Click "Search or enter URL" | The cursor is in the box | 2 s |
| 4 | Type `localhost:8765` | The words stand in the box | 2 s |
| 5 | Press Return | "QA site" shows in the panel (named "Browser page" for a screen reader) with "You have control" and "Release control" above it. The first time, it can take a minute while the server downloads its browser | 120 s |
| 6 | Click "two" in the page | "Two" shows | 10 s |
| 7 | Click the left arrow ("Back") | "QA site" | 10 s |
| 8 | Click the right arrow ("Forward") | The page "Two" again | 10 s |
| 9 | Click the round arrow ("Refresh") | "Two" loads again; while it loads the button is "Stop" | 10 s |
| 10 | Click the page | The page has the cursor | 3 s |
| 11 | Press Command R | The page in the panel loads again; the app itself does not reload | 10 s |
| 12 | Press Command L | The cursor is in the address box | 3 s |
| 13 | Press Escape | The box shows the page's address and loses the cursor | 3 s |
| 14 | Click "Release control" | The words read "Watching" or "Agent has control" (write which), and the arrows and the address box are greyed out | 5 s |
| 15 | Click "Take control" | "You have control" | 5 s |
| 16 | Click the left arrow ("Back") | "QA site" | 10 s |
| 17 | Click the file button of the page | A box over the page, "Choose files for the page", with "The page asks for a file.", "Cancel" and "Choose file" | 10 s |
| 18 | Click "Cancel" | The box closes and the page shows no chosen file | 3 s |
| 19 | Look at the row above the page | "Open in system browser"; no camera button and no pick button: those are in the desktop app | 3 s |
| 20 | Click "Open in system browser" | A Chrome tab shows "QA site" | 10 s |
| 21 | Switch to the AGI Code tab | The panel with "QA site" | 3 s |
| 22 | Click "Search or enter URL" | The address is selected | 2 s |
| 23 | Type `file:///etc/hosts` | The words stand in the box | 2 s |
| 24 | Press Return | A toast "Could not open this address" with "Enter an http or https URL."; the page is unchanged | 10 s |
| 25 | Click "Search or enter URL" | The cursor is in the box | 2 s |
| 26 | Type `localhost:9` | The words stand in the box | 2 s |
| 27 | Press Return | "This site can’t be reached" with "localhost:9", a reason, "Try:", "Details" and "Reload" | 30 s |
| 28 | Click "Details" | More lines; the button reads "Hide details" | 3 s |
| 29 | Click the plus of the right panel | A menu with "Browser" | 3 s |
| 30 | Click "Browser" | A new tab with "Recently used" and a card for `localhost:8765` | 5 s |
| 31 | Click the x of that card ("Remove " the address " from history") | The card is gone | 3 s |
| 32 | Press Command Shift J | The panel closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Press Command Shift J | The panel opens again with its tabs | 10 s |
| 34 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 35 | Loading | Reload | Only the start screen with the logo | 20 s |
| 36 | Loading | Set up AGI-RESUME | The thread and the panel | 60 s |
| 37 | Repeated press | Type `localhost:8765` into "Search or enter URL" | The words stand in the box | 2 s |
| 38 | Repeated press | Press Return | "QA site" | 30 s |
| 39 | Repeated press | Rapid-click the round arrow ("Refresh") | "QA site" loads and there is still one tab for it | 15 s |
| 40 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on the thread | 30 s |
| 41 | Session ends while idle | Click "two" in the page | Nothing changes: "Two" does not show | 15 s |
| 42 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 43 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 44 | Input limits | Click the thread in the sidebar | The thread | 10 s |
| 45 | Input limits | Press Command Shift J | The panel | 10 s |
| 46 | Input limits | Click "Search or enter URL" | The cursor is in the box | 2 s |
| 47 | Input limits | Paste 2000 letters `a` | They stand in the box, which does not grow | 3 s |
| 48 | Input limits | Press Escape | The box shows the page's address again | 3 s |
| 49 | Input limits | Click "Search or enter URL" | The cursor is in the box | 2 s |
| 50 | Input limits | Type `<b> 😀 سلام` | The characters show as text. Do not press Return: it would search the web | 2 s |
| 51 | Input limits | Press Escape | The page's address is back | 3 s |
| 52 | Empty | Click the plus of the right panel | The menu | 3 s |
| 53 | Empty | Click "Browser" | A tab with no card for the address you removed | 5 s |
| 54 | Error | Press Control C in Terminal 7 | The server ends | 3 s |
| 55 | Error | Click the tab of "QA site" | The page as it was | 5 s |
| 56 | Error | Click the round arrow ("Refresh") | "This site can’t be reached" with "Reload" | 30 s |
| 57 | Offline | Set up AGI-PAUSE | The command returns without words | 10 s |
| 58 | Offline | Click "Reload" | Nothing loads | 10 s |
| 59 | Offline | Set up AGI-RESUME | The command returns without words | 30 s |
| 60 | Offline | Run `python3 -m http.server 8765 --directory ~/agi-qa-files/site` in Terminal 7 | "Serving HTTP" | 10 s |
| 61 | Offline | Click "Reload" | "QA site" | 60 s |
| 62 | Refresh | Reload | The tab "QA site" and its address are back | 30 s |

### Pass

A local page was opened, moved through, failed in words when its server was down, and came back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. A message from the server that names another product than AGI Code is a FAIL: write it word for word.

### Reset

1. Close the browser tabs.
2. Press Control C in Terminal 7 and close the private window.

## Flow CODE-BROWSER-02: Size, appearance, zoom and the floating window

Covers: `menu:agi-code/preview-more`, `panel:agi-code/browser-device-toolbar`, `panel:agi-code/thread-preview-mini-player`, `shortcut:agi-code/preview-find`, `shortcut:agi-code/preview-reset-zoom`, `shortcut:agi-code/preview-zoom-in`, `shortcut:agi-code/preview-zoom-out`

First run: to confirm

### Preconditions and visual anchors

- Start: A thread in project "code" with the browser panel showing `localhost:8765`.
- State: AGI-SITE is running. Zoom 100%, no device toolbar. AGI-SECOND is done.
- Anchors: The three dots ("Preview menu") at the right of the address row.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the three dots ("Preview menu") | "Hard reload", "Show device toolbar", "Appearance", "Zoom" with 100%, "Profile: " and a name, "Clear cookies" and "Clear cache". No "Find on page" and no "Toggle DevTools" in Chrome | 5 s |
| 2 | Click "Appearance" | "System", "Light" and "Dark" | 3 s |
| 3 | Choose "System" | The menus close | 3 s |
| 4 | Click "Preview menu" | The menu | 3 s |
| 5 | Click the plus beside "Zoom" ("Zoom in") | The number rises above 100% and the menu stays open | 5 s |
| 6 | Click the minus beside "Zoom" ("Zoom out") | "Zoom" reads 100% again | 5 s |
| 7 | Click the plus | The number rises | 3 s |
| 8 | Click the round arrow beside "Zoom" ("Reset zoom") | "Zoom" reads 100% | 5 s |
| 9 | Click "Show device toolbar" | A row "Dimensions" with "Responsive", "Viewport width", "Viewport height", a lock, a rotate button and an x | 5 s |
| 10 | Clear "Viewport width" | The width field is empty | 2 s |
| 11 | Type `390` into "Viewport width" | `390` stands in the field | 2 s |
| 12 | Press Return | The page is narrow | 5 s |
| 13 | Click the lock ("Lock viewport aspect ratio") | It is now "Unlock viewport aspect ratio" | 3 s |
| 14 | Click the lock ("Unlock viewport aspect ratio") | It is "Lock viewport aspect ratio" again | 3 s |
| 15 | Click "Rotate viewport" | Width and height change places | 5 s |
| 16 | Click the x ("Close device toolbar") | The row is gone, the page fills the panel and the menu line "Hide device toolbar" is "Show device toolbar" again | 5 s |
| 17 | Click the page | The page has the cursor | 3 s |
| 18 | Press Command = | The page is larger | 3 s |
| 19 | Press Command - | It is as before | 3 s |
| 20 | Press Command = | The page is larger again | 3 s |
| 21 | Press Command 0 | The page is back at 100% | 3 s |
| 22 | Press Command F | Chrome may open its own find bar; the panel has no find box of its own. Write what shows | 3 s |
| 23 | Press Escape | Any find bar closes | 3 s |
| 24 | Click "Float preview over chat" | The right panel closes and a small window with the page lies over the chat | 10 s |
| 25 | Hover the small window | "Open preview in right panel", "Pop preview into separate window" (after that "Close popped-out preview") and "Close floating preview" | 3 s |
| 26 | Click "Pop preview into separate window" | A separate window with the page, or a toast "Unable to pop out preview". Write which | 10 s |
| 27 | Close the separate window | The small window is over the chat | 5 s |
| 28 | Click "Open preview in right panel" | The panel is back with the page | 5 s |
| 29 | Click "Float preview over chat" | The small window | 5 s |
| 30 | Click "Close floating preview" | The small window is gone | 3 s |
| 31 | Press Command Shift J | The panel with the page | 10 s |
| 32 | Click "Preview menu" | The menu | 3 s |
| 33 | Click "Clear cache" | The menu closes with no error | 5 s |
| 34 | Click "Preview menu" | The menu | 3 s |
| 35 | Click "Clear cookies" | The menu closes with no error and no question | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 36 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 37 | Loading | Reload | Only the start screen with the logo | 20 s |
| 38 | Loading | Set up AGI-RESUME | The thread with the panel | 60 s |
| 39 | Repeated press | Rapid-click "Float preview over chat" | One small window | 10 s |
| 40 | Repeated press | Click "Open preview in right panel" | The panel | 5 s |
| 41 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on the thread | 30 s |
| 42 | Session ends while idle | Click "two" in the page | "Two" does not show | 15 s |
| 43 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 44 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 45 | Input limits | Click the thread in the sidebar | The thread | 10 s |
| 46 | Input limits | Press Command Shift J | The panel | 10 s |
| 47 | Input limits | Click "Preview menu" | The menu | 3 s |
| 48 | Input limits | Click "Show device toolbar" | The row "Dimensions" | 5 s |
| 49 | Input limits | Clear "Viewport width" | The width field is empty | 2 s |
| 50 | Input limits | Type `100` into "Viewport width" | `100` stands in the field | 2 s |
| 51 | Input limits | Press Return | The field goes back to the old width: the smallest is 240 | 5 s |
| 52 | Input limits | Clear "Viewport width" | The width field is empty | 2 s |
| 53 | Input limits | Type `999999` into "Viewport width" | The digits stand in the field | 2 s |
| 54 | Input limits | Press Return | The field goes back to the old width: the largest is 3840 | 5 s |
| 55 | Input limits | Type `<b>` into "Viewport width" | The field takes no letters | 3 s |
| 56 | Empty | Click the x ("Close device toolbar") | The page fills the panel | 5 s |
| 57 | Error | Press Control C in Terminal 7 | The server ends | 3 s |
| 58 | Error | Click "Preview menu" | The menu | 3 s |
| 59 | Error | Click "Hard reload" | "This site can’t be reached" | 30 s |
| 60 | Offline | Set up AGI-PAUSE | The command returns without words | 10 s |
| 61 | Offline | Click "Reload" | Nothing loads | 10 s |
| 62 | Offline | Set up AGI-RESUME | The command returns without words | 30 s |
| 63 | Offline | Run `python3 -m http.server 8765 --directory ~/agi-qa-files/site` in Terminal 7 | "Serving HTTP" | 10 s |
| 64 | Offline | Click "Reload" | The page | 60 s |
| 65 | Refresh | Reload | The page at the width and zoom you left; write both | 30 s |

### Pass

Size, zoom and the floating window changed only what they named and closed again.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the width and zoom shown.

### Reset

1. Close the browser tabs, press Control C in Terminal 7 and close the private window.

## Flow CODE-BROWSER-03: Set up devices and use a simulator

Covers: `panel:agi-code/device-setup`, `panel:agi-code/device-panel`, `panel:agi-code/device-stream-view`, `menu:agi-code/device-controls-rail`, `panel:agi-code/device-tools-panel`, `panel:agi-code/device-android-fold-controls`, `panel:agi-code/device-duo-controls`, `panel:agi-code/device-host-updates`

First run: to confirm

### Preconditions and visual anchors

- Start: A thread in project "code" with the right panel open.
- State: The device hub was never turned on. Xcode with one iPhone simulator and Android Studio with one emulator are installed. The first set-up needs the network. AGI-SECOND is done.
- Anchors: The plus of the right panel.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the plus of the right panel | A menu with "Device" | 3 s |
| 2 | Click "Device" | A dialog "Set up devices" with "Review what runs on this environment before using simulators and emulators.", the steps "Device hub", "Simulators", "Agent access", "Enable the device hub", "Cancel" and a greyed "Continue" | 10 s |
| 3 | Click "Cancel" | The dialog closes and nothing was turned on | 3 s |
| 4 | Click the plus of the right panel | The menu | 3 s |
| 5 | Click "Device" | The dialog again, the switch off | 5 s |
| 6 | Click the switch "Enable device hub" | "Installing device hub…", "Starting device hub…", then "Device hub is ready." and "Continue" can be clicked | 180 s |
| 7 | Click "Continue" | "Check simulator support", "You can use either platform. Fixing a missing platform does not block the other one." and "Check again" | 30 s |
| 8 | Click "Check again" | "Checking…", then "Xcode and iOS Simulator are available." | 60 s |
| 9 | Click "Continue" | "Allow agent control" with a switch ("Allow agents to control devices") that is off and "Leave this off to keep manual device controls without giving agents access." | 5 s |
| 10 | Click "Done" | "Saving…" and the dialog closes | 20 s |
| 11 | Look at the device panel | "iOS Simulators" with your simulator, "Android Emulators" with your emulator, and "Refresh devices" | 60 s |
| 12 | Click the iPhone simulator ("Start " and its name) | "Starting device…", then "Waiting for device video…", then the iPhone screen ("iOS Simulator screen") | 180 s |
| 13 | Click "Home" | The home screen | 10 s |
| 14 | Click "Rotate device" | "Portrait" and "Landscape" | 3 s |
| 15 | Click "Landscape" | The screen lies on its side | 15 s |
| 16 | Click "Rotate device" | The two choices | 3 s |
| 17 | Click "Portrait" | Upright again | 15 s |
| 18 | Click "Switch device to dark mode" | The device turns dark and the button reads "Switch device to light mode" | 15 s |
| 19 | Click "Switch device to light mode" | Light again | 15 s |
| 20 | Click "Device tools" | A panel "Tools": a box "Bundle ID to launch", "Simulator" with "Appearance", "Text size" ("Small", "Default", "Large", "Extra large"), "Color filter" and "Orientation", then "Location" with "Latitude", "Longitude" and "Set", "Permissions" with "App ID", "Accessibility", "Push notification" and "Event log" | 10 s |
| 21 | Type `https://example.com` into the box "https://… or myapp://" | The words stand in the box | 2 s |
| 22 | Press Return | The device opens its browser on that page | 30 s |
| 23 | Click "Close tools" | The tools close | 3 s |
| 24 | Click "Save screenshot" | "Capturing screenshot", then a saved picture | 30 s |
| 25 | Click "More device actions" | "Float device over chat", "Close device panel" and "Power off device" | 3 s |
| 26 | Click "Float device over chat" | A small window with the device over the chat | 10 s |
| 27 | Click "Close floating preview" | The small window is gone | 3 s |
| 28 | Click the plus of the right panel | The menu | 3 s |
| 29 | Click "Device" | The device list, with no set-up dialog | 30 s |
| 30 | Click "Stop " and the simulator's name | The simulator shuts down and its row offers "Start " again | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 32 | Loading | Click "Refresh devices" | No new list arrives | 10 s |
| 33 | Loading | Set up AGI-RESUME | The list | 30 s |
| 34 | Repeated press | Rapid-click "Start " and the simulator's name | One simulator starts | 180 s |
| 35 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on the thread | 30 s |
| 36 | Session ends while idle | Click "Home" | The device does not react | 15 s |
| 37 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 38 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 39 | Input limits | Click the thread in the sidebar | The thread and its panel with the device | 30 s |
| 40 | Input limits | Click "Device tools" | The panel "Tools" | 10 s |
| 41 | Input limits | Type `999` into "Latitude" | The digits stand in the field and "Set" is greyed out: a latitude ends at 90 | 2 s |
| 42 | Input limits | Type `<b> 😀` into "App ID" | The characters show as text and nothing opens | 3 s |
| 43 | Empty | Click "Close tools" | The device screen | 3 s |
| 44 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 45 | Error | Wait 30 seconds | The device picture stops moving. Whether "Input disconnected, reconnecting…" also shows is not settled: write it | 40 s |
| 46 | Offline | Click "Home" | Nothing happens | 5 s |
| 47 | Offline | Set up AGI-RESUME | The picture moves again | 90 s |
| 48 | Refresh | Reload | The device hub is still on and the list shows the simulator | 60 s |

### Pass

Nothing was turned on without a press, agent control stayed off, and each control changed the device.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the device and system version.

### Reset

1. Stop every device you started.
2. In Settings, "Devices", switch "Device hub" off.

## Needs more than this Mac

These cannot be produced by the steps above. When one shows, write where.

- The desktop app's browser: "Find on page", "Toggle DevTools", "Open separate preview window", "Close separate preview window", "Annotate preview" ("Annotate elements, regions, and drawings"), "Cancel annotation", "Capture screenshot" ("Screenshot · Shift-click to record"), "Stop recording", "Recording preview", "This tab is open in the AGI Code desktop app.".
- A thread in its own window: "Return to main window to view browser".
- A page that asks: "Browser dialog", "Dialog response", "Accept", "Dismiss", "Username", "Password", "Take control to respond.", "Page select options", "PDF document", "Choose files", "The page asks for files.", "The page copied text", "Downloaded " a file, "This file can’t be shown here", "Open in browser".
- A refused or broken browser stream: "Browser connection was refused." with "Reconnect", "Reconnecting preview…", "Try again", "Another viewer has control", "Read-only".
- An Android emulator, a folding or special device, or a device pool: "Android Emulator screen", "Recents", "Back", "Package name to launch", "Fold device", "Unfold device", "Laptop stand", "Tent stand", "3D view", "Flat view", "Attach Magic Keyboard", "Detach Magic Keyboard", "Restore 3D view", "Show 3D phone", "Liquid Glass", "Clear", "Tinted", "Return device to the pool".
- An app on the device: permissions "Camera", "Microphone", "Photos", "Contacts", "Calendar", "Reminders", "Notifications", "Media library", "Motion", "Physical activity", "Face ID" with "Grant", "Revoke" and "Reset"; "Relaunch", "Terminate", "Overlay element frames", "Alert text", "Color filter" ("None", "Grayscale", "Red / green (protanopia)", "Green / red (deuteranopia)", "Blue / yellow (tritanopia)"), "Rotate to…" ("Portrait", "Landscape left", "Upside down", "Landscape right"), "Reduce Motion", "Increase Contrast", "Reduce Transparency", "Show Borders", "VoiceOver", "Network", "Accessibility", "San Francisco", "New York", "London", "Stockholm", "Tokyo".
- A failing host: "Device support could not start.", "Check the host connection and network access, then retry. Your device settings are saved.", "Retry", "Retrying…", "Finding devices…", "No simulators or emulators were found on this environment.", "Stop all devices", "Retry device discovery on " a machine, "Details for " a machine, "Dismiss device error", "Dismiss device warning for " a machine.
