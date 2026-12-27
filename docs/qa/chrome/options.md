# Chrome extension: settings

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The extension's settings page: permissions and sites, options, keys, theme, shortcuts, account, privacy, Desktop and help. Schedules on the same page are in [answers-artifacts-and-files.md](answers-artifacts-and-files.md). Do "Set up for this file" of [install-sign-in-and-panel.md](install-sign-in-and-panel.md) and of [page-control-and-approvals.md](page-control-and-approvals.md) first.

## Covers

`window:chrome/options`, `window:chrome/managed-site-policy`, `panel:chrome/all-sites-row`, `panel:chrome/appearance-section`, `panel:chrome/approval-history-section`, `panel:chrome/blocked-sites-section`, `panel:chrome/data-handling-section-build-toggle-row`, `panel:chrome/data-handling-section-build-link-row`, `panel:chrome/desktop-pairing-rows`, `panel:chrome/destinations`, `panel:chrome/history-access-row`, `panel:chrome/keyboard-shortcut-rows`, `panel:chrome/logout-control`, `panel:chrome/microphone-section`, `panel:chrome/notifications-row`, `panel:chrome/preference-rows-create-in-page-assistant-row`, `panel:chrome/preference-rows-create-dictation-language-row`, `panel:chrome/read-aloud-row`, `panel:chrome/shortcuts-section-create-shortcuts-section`, `panel:chrome/shortcuts-section-build-recording-rows`, `panel:chrome/site-permission-policy`, `panel:chrome/options-build-page`, `panel:chrome/options-refresh-allowlist`, `panel:chrome/report-form-create-report-section`, `panel:chrome/report-form-secondary-button`, `panel:chrome/report-form-refused-row`

"Open settings" below means: click the three-dot button in the panel, then "Extension settings". The page is titled "AGI Extension settings" with "Permissions", "Shortcuts", "Options", "Account" and "Help" at the left.

## Flow CHROME-OPTIONS-01: Sites AGI may use

Covers: `window:chrome/options`, `panel:chrome/all-sites-row`, `panel:chrome/site-permission-policy`, `panel:chrome/history-access-row`, `panel:chrome/blocked-sites-section`, `panel:chrome/options-refresh-allowlist`, `panel:chrome/approval-history-section`

First run: to confirm

First run: seen in part 2026-12-25 (the page signed out, with nothing approved or blocked)

### Preconditions and visual anchors

- Start: settings at "Permissions", signed in as `lane-chrome`, the test page open in another tab, gate Normal. State: nothing approved or blocked; remove the set-up approval first.
- Anchors: "Work on all websites", "Browser control", "Browsing history", "Blocked sites", "Approved sites", "Approval history".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Browser access", "Choose which sites AGI can read and control.", and "Work on all websites" off with "Not allowed yet" | 5 s |
| 2 | Click the switch beside "Work on all websites" | "Allowed on all websites" | 5 s |
| 3 | Click it again | "Not allowed yet" | 5 s |
| 4 | Click "How browser access works" | A paragraph opens that starts "Auto is the default" | 2 s |
| 5 | Choose "Ask first" in the list beside "Browser control" | "AGI asks before each action." under the words | 5 s |
| 6 | Choose "Auto" in that list | "AGI acts on its own and asks only when a step looks unsafe." ("YOLO" shows only while it is the saved mode) | 5 s |
| 7 | Click the switch beside "Browsing history" | Chrome asks to read your browsing history; a person answers | 10 s |
| 8 | Click "Allow" in Chrome's bubble | "On. AGI can ask to search your history." | 5 s |
| 9 | Click the switch beside "Browsing history" | "Off. AGI cannot search your history." | 5 s |
| 10 | Click "Add" under "Approved sites", beside `http://localhost:8800` | "AGI will be able to read and control this site", the address, a warning, "Grant full browser control" and "Cancel" | 3 s |
| 11 | Click "Cancel" | "Nothing was approved. Browser control was not granted." | 3 s |
| 12 | Click "Add" | The warning again | 3 s |
| 13 | Click "Grant full browser control" | "http://localhost:8800 approved with full browser control." and a line "http://localhost:8800, AGI can read and act here" | 10 s |
| 14 | Click the × of that line ("Remove http://localhost:8800") | "http://localhost:8800 removed. Browser control for it was revoked." and "No approved sites yet." | 10 s |
| 15 | Type `not a site` in the "Blocked sites" box | The words are in the box | 2 s |
| 16 | Click "Block" | "Enter a website address, for example bank.example." | 2 s |
| 17 | Clear the box | Empty, with the grey `example.com` | 2 s |
| 18 | Type `com` | The words are in the box | 2 s |
| 19 | Click "Block" | "\"com\" is a whole public suffix: blocking it would block every site under it. Block the site's own name, for example bank.com." | 2 s |
| 20 | Clear the box | The box is empty again | 2 s |
| 21 | Type `bank.example` | The words are in the box | 2 s |
| 22 | Click "Block" | "Blocked bank.example." and a line `bank.example` with "Remove" ("Remove bank.example from blocked sites") | 5 s |
| 23 | Click "Reset blocked sites" | "This clears your whole blocked-sites list…" and the button reads "Clear the list" | 2 s |
| 24 | Click "Clear the list" | "The blocked-sites list was cleared." and "No blocked sites." | 5 s |
| 25 | Look | "Approval history" says "No tool approvals yet." or lists "Allowed" and "Denied" rows with "Open chat" ("Open the chat where … was decided"), "Newer" and "Older" | 15 s |
| 26 | Click "How approvals work" | A help page on the local site opens in a new tab | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up GATE-SLOW | "Network gate: Slow" | 2 s |
| 28 | Loading | Reload | "Loading approval history…" while the rest of the page already works | 20 s |
| 29 | Loading | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 30 | Repeated press | Type `bank.example` in the blocked box | The words are in the box | 2 s |
| 31 | Repeated press | Rapid-click "Block" | One line `bank.example` | 5 s |
| 32 | Session ends while idle | Set up SESSION-END | The page still shows; the site lists are kept on this computer | 15 s |
| 33 | Session ends mid-action | Reload | "Sign in to see the approvals you decided on every device." and the block still listed | 15 s |
| 34 | Session ends mid-action | Set up SIGN-IN lane-chrome | Signed in again | 30 s |
| 35 | Input limits | Click "Reset blocked sites" | The question | 2 s |
| 36 | Input limits | Wait 9 seconds | The button reads "Reset blocked sites" again; one press never clears | 12 s |
| 37 | Empty | Click "Remove" beside `bank.example` | "bank.example is no longer blocked." and "No blocked sites." | 5 s |
| 38 | Error | Set up GATE-FAILING | "Network gate: Server errors" | 2 s |
| 39 | Error | Reload | "Approval history could not load. AGI answered HTTP 503." with "Try again" | 20 s |
| 40 | Error | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 41 | Error | Click "Try again" | The history | 15 s |
| 42 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 43 | Offline | Reload | "Approval history could not load." with "Try again"; the switches still work | 20 s |
| 44 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 45 | Refresh | Reload | The switches and lists as you left them | 10 s |

### Pass

Every switch and list keeps its choice after a reload, approving needs the warning, and clearing the block list needs two presses.

### Fail

Take a screenshot, and write the step number, what you saw word for word and the account.

### Reset

1. "Work on all websites" off, "Browsing history" off, "Browser control" on "Auto", no blocked sites.

## Flow CHROME-OPTIONS-02: Options, keys and theme

Covers: `panel:chrome/notifications-row`, `panel:chrome/microphone-section`, `panel:chrome/read-aloud-row`, `panel:chrome/preference-rows-create-dictation-language-row`, `panel:chrome/preference-rows-create-in-page-assistant-row`, `panel:chrome/keyboard-shortcut-rows`, `panel:chrome/appearance-section`

First run: to confirm

First run: seen in part 2026-12-25 (the rows as drawn, on Linux)

### Preconditions and visual anchors

- Start: settings, "Options" at the left, window 1280 by 800. State: as installed.
- Anchors: the cards "Options", "Keyboard shortcuts" and "Appearance".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Task completion notifications" on, "Microphone access", "Read aloud", "Dictation", "Page assistant overlay" on | 5 s |
| 2 | Click the notifications switch | "Task completion notifications are off." | 5 s |
| 3 | Click it again | "Task completion notifications are on." | 5 s |
| 4 | Click "Allow microphone access" | Chrome's microphone bubble; a person answers. Before it: "Chrome will ask before the microphone is used." | 10 s |
| 5 | Click "Allow" in Chrome's bubble | "Microphone access is allowed." and the button is gone | 5 s |
| 6 | Choose "1.5×" in the list "Speed", beside the list "Voice" | It stays selected | 3 s |
| 7 | Click "Preview" | The sample sentence is spoken faster and the button reads "Stop" | 3 s |
| 8 | Click "Stop" | Silent and "Preview" again | 2 s |
| 9 | Choose "1×" | It is selected | 3 s |
| 10 | Choose another language under "Dictation" | "Dictation language saved." | 5 s |
| 11 | Click the "Page assistant overlay" switch | "Page assistant disabled." | 5 s |
| 12 | Click it again | "Page assistant enabled. It now shows on your approved sites." | 5 s |
| 13 | Look | "Keyboard shortcuts": "Open side panel" with its keys and "Configure", "Send page screenshot to Desktop", "Move focus to the side panel" and "Stop AGI" ("Not assigned") | 3 s |
| 14 | Click "Configure" | Chrome's keyboard shortcuts page opens in a new tab | 3 s |
| 15 | Close that tab | Settings again | 2 s |
| 16 | Choose "Dark" in "Theme" | The page turns dark and says "Always dark." | 3 s |
| 17 | Choose "Light" | The page turns light and says "Always light." | 3 s |
| 18 | Choose "System" | "Follows your device's appearance." | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Reload | Switches are greyed out for a moment, then show the saved choices | 3 s |
| 20 | Repeated press | Rapid-click the notifications switch | One final state that matches the line under it | 5 s |
| 21 | Session ends while idle | Set up SESSION-END | This page keeps working; these choices live in this browser | 15 s |
| 22 | Session ends mid-action | Set up SIGN-IN lane-chrome | Signed in again, choices unchanged | 30 s |
| 23 | Input limits | Look | These are switches and lists, no typing | 2 s |
| 24 | Empty | Look | A browser with no voices offers only "Browser default voice"; with no languages the line reads "This browser reports no languages for dictation." | 2 s |
| 25 | Error | Look | A choice that cannot be saved goes back and says "Could not save this preference. Please try again."; BLOCKED: the browser's own store does not fail on demand | 2 s |
| 26 | Offline | Set up BROWSER-OFFLINE | Chrome is offline | 5 s |
| 27 | Offline | Choose "Dark" | It applies; no network is needed | 3 s |
| 28 | Offline | Set up BROWSER-ONLINE | Chrome is online | 5 s |
| 29 | Refresh | Quit Google Chrome | Chrome is gone | 5 s |
| 30 | Refresh | Open Google Chrome with the "AGI QA" profile | The profile opens | 15 s |
| 31 | Refresh | Open the settings page again | "Dark" is kept, and so are the other choices | 10 s |

### Pass

Each choice saves with its own line and is kept after a restart.

### Fail

Take a screenshot, and write the step number, what you saw word for word and Chrome's version.

### Reset

1. "Theme" on "System", notifications on, overlay on, speed "1×", dictation language as before.

## Flow CHROME-OPTIONS-03: Saved shortcuts and recorded steps

Covers: `panel:chrome/shortcuts-section-create-shortcuts-section`, `panel:chrome/shortcuts-section-build-recording-rows`

First run: to confirm

### Preconditions and visual anchors

- Start: settings at "Shortcuts", `lane-chrome`, the test page open and approved. State: no saved shortcuts.
- Anchors: "Saved shortcuts" with "Create shortcut", "Record steps" with "Start recording".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "No shortcuts yet. Create a prompt shortcut or record steps on a site." | 3 s |
| 2 | Click "Create shortcut" | A form with "Name", "Prompt" (grey words "Summarize the following in 3 bullet points: …"), "Create shortcut" and "Cancel" | 2 s |
| 3 | Click "Create shortcut" at the bottom of the form | "Give the shortcut a name with letters or numbers, so you can type it after /." | 2 s |
| 4 | Type `QA summary` in "Name" | Under it "Type /qa-summary in chat to use it." | 2 s |
| 5 | Click "Create shortcut" | "Write the prompt this shortcut sends." | 2 s |
| 6 | Type `QA short` in "Prompt" | The words are in the box | 2 s |
| 7 | Click "Create shortcut" | "Shortcut “QA summary” created." and a row with "Run", "Edit", "Delete" | 5 s |
| 8 | Click "Run" ("Run QA summary") | "Running QA summary…" then "QA summary completed." | 40 s |
| 9 | Click "Edit" ("Edit QA summary") | "Edit shortcut" with the words and "Save changes" | 2 s |
| 10 | Click "Save changes" | "Saving..." for a moment, then "QA summary updated." | 5 s |
| 11 | Click "Delete" ("Delete QA summary") | "Select delete again to remove QA summary. /qa-summary stops working in chat, and the shortcut cannot be recovered." with "Delete" and "Keep" | 2 s |
| 12 | Click "Keep" | The row stays | 2 s |
| 13 | Click "Start recording" | "Recording actions on localhost:8800. Do the steps in that tab, then come back and stop." and "Stop recording" | 10 s |
| 14 | Switch to the test page | The page | 3 s |
| 15 | Click "Say hello" | "Hello!" | 3 s |
| 16 | Switch to the settings tab | "Recording on localhost:8800: 1 actions so far." | 5 s |
| 17 | Click "Stop recording" | "Recording stopped. Name it to save the shortcut." with "Shortcut name", "Save", "Discard" | 5 s |
| 18 | Click "Save" | "Give the recording a name." | 2 s |
| 19 | Type `QA clicks` | The words are in "Shortcut name" | 2 s |
| 20 | Click "Save" | "Shortcut “QA clicks” created." and a row "1 recorded actions" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Reload | The list appears without a jump | 5 s |
| 22 | Repeated press | Click "Create shortcut" | The form | 2 s |
| 23 | Repeated press | Type `QA twice` in "Name" | The words are in the box | 2 s |
| 24 | Repeated press | Type `QA short` in "Prompt" | The words are in the box | 2 s |
| 25 | Repeated press | Rapid-click "Create shortcut" | One row "QA twice" | 5 s |
| 26 | Session ends while idle | Set up SESSION-END | The list is cleared, then loads again | 15 s |
| 27 | Session ends mid-action | Set up SIGN-IN lane-chrome | The rows again | 30 s |
| 28 | Input limits | Click "Create shortcut" | The form | 2 s |
| 29 | Input limits | Paste 61 letters into "Name" | The field stops at 60 | 3 s |
| 30 | Input limits | Press Escape | The form closes | 2 s |
| 31 | Empty | Look | With no rows the line of step 1 shows again | 3 s |
| 32 | Error | Look | With no website tab open "Start recording" says "Open a website in another tab first. The most recently used website tab is the one that gets recorded." | 5 s |
| 33 | Offline | Set up BROWSER-OFFLINE | Chrome is offline | 5 s |
| 34 | Offline | Click "Create shortcut" | The form opens; shortcuts are kept in this browser | 2 s |
| 35 | Offline | Set up BROWSER-ONLINE | Chrome is online | 5 s |
| 36 | Refresh | Reload | The saved rows stay | 5 s |

### Pass

A prompt shortcut and a recording are saved once, run, and are removed only after the question.

### Fail

Take a screenshot, and write the step number, what you saw word for word and the tabs open.

### Reset

1. Delete "QA summary", "QA twice" and "QA clicks" with "Delete", then "Delete".

## Flow CHROME-OPTIONS-04: Account, privacy and the autofill profile

Covers: `panel:chrome/logout-control`, `panel:chrome/data-handling-section-build-toggle-row`, `panel:chrome/data-handling-section-build-link-row`, `panel:chrome/destinations`, `panel:chrome/options-build-page`

First run: to confirm

First run: seen in part 2026-12-25 (the signed-out cards)

### Preconditions and visual anchors

- Start: settings at "Account", nobody signed in (Set up SESSION-END), gate Normal. State: no saved profile.
- Anchors: "Privacy and data handling", "Account", "Your account", "Desktop app", "Autofill profile (optional)".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Six headed paragraphs from "A content script loads on every page" to "How long chats are kept" | 5 s |
| 2 | Look | "Save Managed Cloud chats to my account" on, "Share crash reports" off | 2 s |
| 3 | Click the crash reports switch | "Crash reports are sent when…" | 3 s |
| 4 | Click it again | "Crash reports stay off. Nothing is sent when an unhandled error occurs." | 3 s |
| 5 | Click the cloud chats switch | "Managed Cloud chats stay in this browser only." | 3 s |
| 6 | Click it again | "Managed Cloud chats are mirrored to your AGI account." | 3 s |
| 7 | Click "Manage" beside "Product analytics" | A local page about analytics choices opens | 10 s |
| 8 | Close that tab | Settings | 2 s |
| 9 | Click "Sign in" under "Account" | "Opening…", a local sign-in tab, and the button reads "Check sign-in" | 5 s |
| 10 | Set up SIGN-IN lane-chrome, in that tab | "Signed in to AGI Cloud." | 30 s |
| 11 | Switch to the settings tab | The same page | 2 s |
| 12 | Click "Check sign-in" | "Checking…" then a "Log out" row with "Sign out of AGI in this browser and in the AGI web app. Your running tasks stop, and your autofill profile, unsent reports, Desktop pairing and approval for all websites are removed. Your chats, shortcuts, schedules and choices for single sites stay on this computer." | 10 s |
| 13 | Click "Open" beside "Plan and usage" | The usage page of the local site in a new tab | 10 s |
| 14 | Close that tab | Settings | 2 s |
| 15 | Click "Open" beside "Memory" | The memory settings of the local site | 10 s |
| 16 | Close that tab | Settings | 2 s |
| 17 | Click "Autofill profile (optional)" | It opens: "First name", "Last name", "Email", "Phone", "City", "State / Province", "Country", "Current title", "Current company", "Years of experience", "LinkedIn URL", "GitHub URL", "Portfolio / Website URL", "Work authorization", "Salary expectation", "Cover letter (text)" | 3 s |
| 18 | Type `Ada` in "First name" | The word is in the box | 2 s |
| 19 | Click "Save profile" | "Saved" for two seconds | 5 s |
| 20 | Click "Delete profile" | "Click again to delete" and "Click again to erase every saved profile field from this device. It cannot be recovered." | 2 s |
| 21 | Click "Click again to delete" | "Deleted from this device" and the fields are empty | 5 s |
| 22 | Click "Log out" | "Yes, log out", "Cancel" and "Log out of AGI here and on the web app? Your running tasks stop, and your autofill profile, unsent reports, Desktop pairing and approval for all websites are removed. Your chats, shortcuts, schedules and choices for single sites stay on this computer." | 2 s |
| 23 | Click "Cancel" | "Log out" again; nothing was ended or removed | 2 s |
| 24 | Look | A "Computer Use, Cloud Auth" box with "Paste Clerk JWT here…" is only in a development build; this build has none | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Reload | "Checking your account…" first, then the row | 10 s |
| 26 | Repeated press | Click "Log out" | "Yes, log out" | 2 s |
| 27 | Repeated press | Rapid-click "Yes, log out" | "Logging out…" once, then the "Sign in" row | 20 s |
| 28 | Session ends while idle | Look | The page follows a log out on the web by itself, without a reload; step 45 checks it | 3 s |
| 29 | Session ends mid-action | Reload | The "Sign in" row | 15 s |
| 30 | Session ends mid-action | Set up SIGN-IN lane-chrome | Signed in | 30 s |
| 31 | Input limits | Click "Autofill profile (optional)" | It opens | 3 s |
| 32 | Input limits | Type `<b>Ada</b> 👍 مرحبا` in "First name" | The characters show as typed | 3 s |
| 33 | Input limits | Click "Save profile" | "Saved" shows beside the button | 5 s |
| 34 | Empty | Reload | After "Delete profile" was pressed twice, every field is empty | 15 s |
| 35 | Error | Set up GATE-FAILING | "Network gate: Server errors" | 2 s |
| 36 | Error | Click "Yes, log out" after "Log out" | The "Sign in" row: only our server fails here, and the sign-in service still confirms the log out | 30 s |
| 37 | Error | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 38 | Offline | Set up SIGN-IN lane-chrome | Signed in; the "Log out" row shows | 30 s |
| 39 | Offline | Set up BROWSER-OFFLINE | Chrome is offline | 5 s |
| 40 | Offline | Click "Yes, log out" after "Log out" | "Could not log out. Try again." on the button and "AGI could not confirm the log out, so nothing here was changed. Check your connection, then try again."; the account, the pairing and the approval for all websites are still there | 30 s |
| 41 | Offline | Type `Ada` in "First name" | The word is in the box | 2 s |
| 42 | Offline | Click "Save profile" | "Saved"; the profile stays on this computer | 5 s |
| 43 | Offline | Set up BROWSER-ONLINE | Chrome is online | 5 s |
| 44 | Refresh | Reload | The "Log out" row, the switches and the saved fields are as before | 10 s |
| 45 | Session ends while idle | Set up SESSION-END | Without a reload this page shows the "Sign in" row and the profile fields are empty | 15 s |
| 46 | Session ends while idle | Set up SIGN-IN lane-chrome | Signed in; the panel shows the card that asks to work on websites again | 30 s |
| 47 | Refresh | Reload | The profile fields are empty: what is removed when an account leaves does not come back for the same account | 15 s |
| 48 | Session ends while idle | Type `Ada` in "First name" | The word is in the box | 2 s |
| 49 | Session ends while idle | Click "Save profile" | "Saved" shows beside the button | 5 s |
| 50 | Session ends while idle | Set up SESSION-END | Signed out on the web | 15 s |
| 51 | Session ends while idle | Set up SIGN-IN free | Signed in as another account; the panel shows the card that asks to work on websites again | 30 s |
| 52 | Refresh | Reload | The profile fields are empty, and the chats and recorded shortcuts of `lane-chrome` are not listed | 15 s |
| 53 | Session ends while idle | Set up SESSION-END | Signed out on the web | 15 s |
| 54 | Session ends while idle | Set up SIGN-IN lane-chrome | Signed in; its chats and recorded shortcuts are listed again | 30 s |
| 55 | Refresh | Click the cloud chats switch | "Managed Cloud chats stay in this browser only." | 3 s |
| 56 | Refresh | Open the panel and a chat that is already in the web app | The chat | 10 s |
| 57 | Refresh | Type `Say hello` | The words are in the box | 2 s |
| 58 | Refresh | Press Return | The answer shows in the panel; the same chat in the web app gets neither the question nor the answer | 30 s |
| 59 | Error | Open a panel chat that is in a project | The chat | 10 s |
| 60 | Error | Type `Say hello` | The words are in the box | 2 s |
| 61 | Error | Press Return | "This chat is in a project, and projects need chats saved to your account. Turn on "Save Managed Cloud chats to my account" in settings, or start a chat outside the project." | 10 s |

### Pass

Switches keep their state, the profile is saved and deleted only after two presses, and logging out asks first, says what is removed and what stays, and changes nothing when it cannot be confirmed.

### Fail

Take a screenshot, and write the step number, what you saw word for word and the account.

### Reset

1. Delete the profile. Sign in as `lane-chrome` again. Cloud chats on, crash reports off.

## Flow CHROME-OPTIONS-05: Desktop pairing, help and diagnostics

Covers: `panel:chrome/desktop-pairing-rows`, `panel:chrome/options-build-page`, `panel:chrome/report-form-create-report-section`, `panel:chrome/report-form-secondary-button`, `panel:chrome/report-form-refused-row`, `window:chrome/managed-site-policy`

First run: to confirm

### Preconditions and visual anchors

- Start: settings at "Account", `lane-chrome`, AGI Desktop not running. State: not paired.
- Anchors: "Desktop app" with "Desktop connection"; "Help" at the left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Not paired" and "Pair with Desktop" | 3 s |
| 2 | Click "Pair with Desktop" | "Pairing…" then "Pairing failed" with a reason and "Retry Pairing" | 30 s |
| 3 | Click "Retry Pairing" | The same outcome | 30 s |
| 4 | Click "Help" at the left | "Help center" / "Open help center", "Documentation" / "Open documentation", "Contact support" / "Open support", "Report a problem" / "Write a report" and "Export diagnostics" / "Export" | 3 s |
| 5 | Click "Open help center" | The local help page | 10 s |
| 6 | Close that tab | Settings | 2 s |
| 7 | Click "Open documentation" | The local docs page | 10 s |
| 8 | Close that tab | Settings | 2 s |
| 9 | Click "Open support" | The local support page | 10 s |
| 10 | Close that tab | Settings | 2 s |
| 11 | Click "Export" | "Preparing…", a downloaded file and a line that sums it up | 30 s |
| 12 | Click "Write a report" | A form with "Kind" on "Something is broken", "What happened, or what would you like?" with the cursor in it, a ticked "Attach diagnostics", "What is in the diagnostics", a line that starts "Every report also says which versions of the extension and Chrome you use", and "Send report" | 3 s |
| 13 | Click "What is in the diagnostics" | A list with each value by name, such as "Extension version", "Browser and system", "Language", "Time zone" and "Window size" | 3 s |
| 14 | Click the list "Kind" | "Something is broken", "An idea or a request" and "Something else" | 2 s |
| 15 | Choose "An idea or a request" | It is selected | 2 s |
| 16 | Type `QA extension report` in the large box | The words are in the box | 3 s |
| 17 | Click "Send report" | "Sending…" then "Thank you. Your report reached the team." and the box is empty | 30 s |
| 18 | Click "Account" at the top right of the page | The "Account" cards again | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up GATE-SLOW | "Network gate: Slow" | 2 s |
| 20 | Loading | Click "Help" | The card | 3 s |
| 21 | Loading | Click "Export" | "Preparing…" with the button greyed out | 30 s |
| 22 | Loading | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 23 | Repeated press | Rapid-click "Export" | One file | 20 s |
| 24 | Session ends while idle | Set up SESSION-END | The page is unchanged | 15 s |
| 25 | Session ends mid-action | Click "Export" | "Sign in first, the bundle is redacted on the server." | 10 s |
| 26 | Session ends mid-action | Set up SIGN-IN lane-chrome | Signed in | 30 s |
| 27 | Input limits | Look | Without a pairing code there is nothing to type | 2 s |
| 28 | Empty | Look | With no Desktop the card holds only "Not paired" and the button | 2 s |
| 29 | Error | Set up GATE-FAILING | "Network gate: Server errors" | 2 s |
| 30 | Error | Click "Export" | A failure line in words; no file | 30 s |
| 31 | Error | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 32 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 33 | Offline | Click "Export" | "No diagnostics file was saved. Check your connection and export again." | 30 s |
| 34 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 35 | Input limits | Click "Help" | "Report a problem" | 3 s |
| 36 | Input limits | Click "Write a report" | The form | 3 s |
| 37 | Input limits | Type three spaces in the large box | The box holds only spaces | 2 s |
| 38 | Input limits | Click "Send report" | "Describe what happened first." | 3 s |
| 39 | Error | Set up GATE-FAILING | "Network gate: Server errors" | 2 s |
| 40 | Error | Type `QA failing report` in the large box | The words are in the box | 2 s |
| 41 | Error | Click "Send report" | "Your report could not be sent right now. It is saved in this browser and goes out by itself.", and under the form "A report is saved in this browser and waiting to be sent." with "Send now" | 30 s |
| 42 | Error | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 43 | Error | Click "Send now" | The waiting line is gone | 30 s |
| 44 | Offline | Set up GATE-OFFLINE | "Network gate: No connection" | 2 s |
| 45 | Offline | Type `QA offline report` in the large box | The words are in the box | 2 s |
| 46 | Offline | Click "Send report" | "Your report could not be sent right now. It is saved in this browser and goes out by itself." | 30 s |
| 47 | Offline | Set up GATE-NORMAL | "Network gate: Normal" | 2 s |
| 48 | Offline | Click "Send now" | The waiting line is gone | 30 s |
| 49 | Session ends mid-action | Look | A report written signed out waits while an account is signed in, with "A report you wrote while signed out is waiting." and "Send with my account". When an attempt got no answer, it also says that the team may already have it and that sending can leave a second copy | 3 s |
| 50 | Error | Look | A report the server refused later stays under the form with "AGI did not accept this report.", your words, "Send again" and "Delete", which becomes "Yes, delete it" beside a line that the words cannot be recovered. One that could not be sent for 14 days leaves a line with its date and "OK". BLOCKED: the gate cannot make these | 3 s |
| 51 | Refresh | Reload | "Not paired" again | 10 s |

### Pass

Pairing without Desktop says why, each help button opens its local page, a report is sent once or kept until it can go, and Export saves one file or says why not.

### Fail

Take a screenshot, and write the step number and what you saw word for word.

### Reset

1. Close the help tabs and delete the downloaded file.

## Flow CHROME-OPTIONS-06: Needs more than this Mac

Covers: `panel:chrome/desktop-pairing-rows`, `window:chrome/managed-site-policy`

First run: to confirm

### Preconditions and visual anchors

- Start: settings. These need AGI Desktop or a managed Chrome profile. State: none.
- Anchors: "Desktop app".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | With AGI Desktop showing a code: "Enter the code shown in Desktop", a box `ABCD-EFGH` and "Confirm Code"; then "Paired" and "Unpair" | 5 s |
| 2 | Look | "Unpair" asks "Unpair the desktop app? Browser actions that run through Desktop stop working until you pair again." with "Keep paired" and "Unpair" | 5 s |
| 3 | Open the side panel of the extension | The panel, without the line "Desktop tools are optional and currently disconnected." | 5 s |
| 4 | Quit the paired AGI Desktop | The panel says "Desktop tools are optional and currently disconnected." | 90 s |
| 5 | Wait 3 minutes | The line stays | 180 s |
| 6 | Open AGI Desktop | The line goes by itself; nothing has to be pressed in Chrome | 90 s |
| 7 | Look | A managed Chrome profile can set blocked and allowed sites ("AGI site policy", "Blocked sites", "Allowed sites"); a blocked one is refused | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Look | The button reads "Pairing…" while it waits | 3 s |
| 9 | Repeated press | Look | "Confirm Code" is greyed while the code is checked | 2 s |
| 10 | Session ends while idle | Look | The pairing belongs to the account that made it. It ends with a log out on the web too, also while this page is closed | 2 s |
| 11 | Session ends mid-action | Look | A log out unpairs, and the page asks to pair again; one that could not be confirmed keeps the pairing | 2 s |
| 12 | Input limits | Look | The code box takes at most 12 characters | 2 s |
| 13 | Empty | Look | With no code shown there is no box | 2 s |
| 14 | Error | Look | A wrong code shows the reason in red | 2 s |
| 15 | Offline | Set up BROWSER-OFFLINE | Chrome is offline; pairing is between two programs on this Mac | 5 s |
| 16 | Offline | Set up BROWSER-ONLINE | Chrome is online | 5 s |
| 17 | Refresh | Reload | The pairing state is kept | 10 s |

### Pass

Each state of pairing shows its own words and unpairing asks first. BLOCKED where the program or the profile is missing.

### Fail

Take a screenshot, and write the step number and what you saw word for word.

### Reset

1. Unpair if this flow paired.
