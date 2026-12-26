# Phone: artifacts, file viewers, study sets and generated files

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Things an answer makes that live outside the text: artifacts, files, tables, slides, study sets, publishing and export. Files that need a live model are written fully and marked BLOCKED with the test model.

## Covers

- `mobile:/artifacts`
- `dialog:mobile/artifacts-index`
- `dialog:mobile/artifact-full-screen`
- `sheet:mobile/artifact-export`
- `panel:mobile/inline-artifact-card`
- `panel:mobile/streaming-artifact-card`
- `panel:mobile/safe-artifact-preview`
- `panel:mobile/diagram-source-controls`
- `panel:mobile/published-artifact-controls`
- `panel:mobile/published-artifact-viewers`
- `panel:mobile/artifact-changes-review`
- `sheet:mobile/artifact-version-history`
- `panel:mobile/artifact-document-outline`
- `dialog:mobile/file-viewer-screen`
- `panel:mobile/generated-file-card`
- `panel:mobile/document-file-view`
- `panel:mobile/workbook-file-view`
- `panel:mobile/text-file-view`
- `panel:mobile/tabular-grid-view`
- `dialog:mobile/presentation-deck-view`
- `panel:mobile/study-flashcards-view`
- `panel:mobile/study-quiz-view`
- `dialog:mobile/file-export-button`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Open AGI Mobile. When a chat shows, tap the menu button at the top left, then "Settings", and use the row that signs in to AGI Cloud. On the screen "Log in or sign up", tap "Email address", type the account's address and tap "Continue". If "Enter your password" shows, tap "Use an email code instead". Type `424242`. If asked, finish "Your age" with `30` and agree to the Terms.
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- **PHONE-BACKGROUND.** iPhone: swipe up from the bottom edge. Android: tap the home button. Tap the AGI icon to return.
- **PHONE-FILES.** Put `notes.txt` and `items.csv` in the phone's files: drag each onto the simulator or emulator window.
- If "Share with AI providers?" shows after a first send, tap "Allow".
- GATE steps cut only the traffic to the test server. They work for the phone too, after `adb reverse` on Android.
- When a session is ended from outside, AGI Mobile moves to "Log in or sign up" by itself. After you sign in again it shows the start chat, not the screen you were on.

## Flow MOBILE-ARTIFACTS-01: Open, copy, download, save and publish an artifact

Covers: `mobile:/artifacts`, `dialog:mobile/artifacts-index`, `dialog:mobile/artifact-full-screen`, `sheet:mobile/artifact-export`, `panel:mobile/inline-artifact-card`, `panel:mobile/streaming-artifact-card`, `panel:mobile/safe-artifact-preview`, `panel:mobile/diagram-source-controls`, `panel:mobile/published-artifact-controls`, `panel:mobile/published-artifact-viewers`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat as `lane-mobile` in Cloud mode.
- State: Gate on Normal. No artifacts yet.
- Anchors: under the answer a card titled "Test page" with "html"; full screen, a header with a globe, a download arrow, a copy mark, three dots and an x.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `xcrun simctl openurl booted agiworkforce:///artifacts` for the iPhone simulator | The screen "Artifacts" with "No artifacts yet" and "Artifacts you create in conversations will appear here" | 10 s |
| 2 | Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///artifacts` for the Android emulator, instead of the step above | The screen "Artifacts" with "No artifacts yet" and "Artifacts you create in conversations will appear here" | 10 s |
| 3 | Tap the menu button at the top left | The drawer is open | 3 s |
| 4 | Tap "New chat" | An empty chat with the message box | 3 s |
| 5 | Type `QA html` in the message box | The words are in the box | 5 s |
| 6 | Tap the arrow ("Send message") | "Here is a page." and under the answer a card with "Test page" and "html". While it is written a card "Generating artifact · HTML" with "Writing…" can flash | 20 s |
| 7 | Tap the card "Test page" | A full screen titled "Test page · HTML" with "Preview" selected, "Source" beside it, and the page "Test page" with the button "Press me" | 8 s |
| 8 | Tap "Press me" in the page | The button reads "Pressed" | 3 s |
| 9 | Tap "Source" | The page's code with line numbers and the word "html" above it | 3 s |
| 10 | Tap "Preview" | The page again, with "Press me" | 8 s |
| 11 | Tap the copy mark ("Copy content") | The mark turns into a tick, then back | 3 s |
| 12 | Tap the download arrow ("Download artifact") | The phone's share sheet with one HTML file. No list of formats comes first | 10 s |
| 13 | Swipe the share sheet down | The artifact screen again | 5 s |
| 14 | Tap the three dots ("More artifact actions") | A sheet titled "Test page" with "Refresh preview", "Ask for changes", "Edit source", "Save to Library", "Regenerate" and "Report this artifact" | 3 s |
| 15 | Tap "Save to Library" | "Saved to Library" with "“Test page” is in your Library." | 10 s |
| 16 | Tap "OK" | The artifact screen, with the line "Private. Only you can open it until you publish it." | 3 s |
| 17 | Tap the three dots | The sheet no longer has "Save to Library" | 3 s |
| 18 | Tap outside the sheet ("Dismiss artifact actions") | The artifact screen | 3 s |
| 19 | Tap the globe ("Publish artifact to a public link") | "Publish to a public link?" with "“Test page” will be uploaded from this device to AGI Cloud, and anyone with the link can open it.", "Cancel" and "Publish" | 3 s |
| 20 | Tap "Cancel" | No link appears; the line "Private. Only you can open it until you publish it." stays | 3 s |
| 21 | Tap the globe | "Publish to a public link?" again | 3 s |
| 22 | Tap "Publish" | A link, the globe now read aloud "Republish artifact link", then "Who can open this" with "Anyone with the link" marked, "Only people you invite", and "Unpublish" ("Unpublish artifact"). A team account also has "Everyone in this workspace (2)" | 20 s |
| 23 | Tap "Copy publication link" (the copy mark beside the link) | The mark turns into a tick | 5 s |
| 24 | Tap "Share publication link" (the share mark beside the link) | The share sheet with the link | 8 s |
| 25 | Swipe the share sheet down | The artifact screen | 5 s |
| 26 | Tap "Only people you invite" | "Limit to invited people?" with "Only people you invite can open the link; anyone else using it loses access.", "Cancel" and "Limit to invited people" | 5 s |
| 27 | Tap "Limit to invited people" | "Only people you invite" is marked; under it "Invited people", a field "Email address" (read aloud "Email address to invite"), "Invite" greyed out and "No one is invited yet. Only you can open it." | 10 s |
| 28 | Type `agi-dev-team-member+clerk_test@example.com` in "Email address" | The address is in the field and "Invite" is no longer greyed out | 5 s |
| 29 | Tap "Invite" | The address is listed with "Remove" and the field is empty | 10 s |
| 30 | Tap "Remove" | "Remove agi-dev-team-member+clerk_test@example.com?" with "They will lose access to the link right away.", "Cancel" and "Remove" | 3 s |
| 31 | Tap "Remove" in the question | The list reads "No one is invited yet. Only you can open it." | 8 s |
| 32 | Tap "Unpublish" | "Unpublish this artifact?" with "Anyone using the link for “Test page” will immediately lose access, and its visitor data will be deleted. This cannot be undone.", "Cancel" and "Unpublish" | 3 s |
| 33 | Tap "Unpublish" in the question | "Unpublishing…", then the link and "Who can open this" are gone and "Private. Only you can open it until you publish it." is back | 15 s |
| 34 | Tap the x ("Close") | The chat with the card | 3 s |
| 35 | Run `xcrun simctl openurl booted agiworkforce:///artifacts` again (on Android the `adb` line of step 2) | "Artifacts" with one tile: "HTML", "Test page" and its age (read aloud "Open artifact Test page," and the age) | 10 s |
| 36 | Tap the tile "Test page" | The same full screen. The three dots now offer no "Ask for changes" and no "Regenerate" | 8 s |
| 37 | Tap the x ("Close") | The "Artifacts" screen | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 38 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 39 | Loading | Tap the tile "Test page" | The full screen opens at once with the page; the line "Private. Only you can open it until you publish it." appears about 5 seconds later | 15 s |
| 40 | Loading | Tap the globe | "Publish to a public link?" | 3 s |
| 41 | Loading | Tap "Publish" | A ring ("Publishing…") replaces the globe while it works, and then the link appears | 30 s |
| 42 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 43 | Repeated press | Tap "Unpublish" | The unpublish question | 3 s |
| 44 | Repeated press | Rapid-tap "Unpublish" in the question | One change: the gate's page lists one more request and the link is gone | 15 s |
| 45 | Repeated press | Rapid-tap the globe | One question "Publish to a public link?"; after "Cancel" no second question is left | 5 s |
| 46 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 47 | Session ends while idle | Wait 90 s | AGI Mobile shows "Log in or sign up"; the artifact screen is gone | 90 s |
| 48 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat; the "Artifacts" screen lists "Test page" again after the sync | 90 s |
| 49 | Session ends mid-action | Tap the tile "Test page" | The full screen | 8 s |
| 50 | Session ends mid-action | Tap the globe | "Publish to a public link?" | 3 s |
| 51 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 52 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown. No link was made | 90 s |
| 53 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat; the artifact opened from "Artifacts" shows "Private. Only you can open it until you publish it." | 90 s |
| 54 | Input limits | Tap the globe on that artifact | "Publish to a public link?" | 3 s |
| 55 | Input limits | Tap "Publish" | The link and "Who can open this" | 20 s |
| 56 | Input limits | Tap "Only people you invite" | "Limit to invited people?" | 5 s |
| 57 | Input limits | Tap "Limit to invited people" | The field "Email address" | 10 s |
| 58 | Input limits | Type `qa` in "Email address" | "Invite" stays greyed out | 3 s |
| 59 | Input limits | Tap "Invite" | Nothing happens and no name is listed | 3 s |
| 60 | Input limits | Clear the field | The grey words "Email address" are back | 3 s |
| 61 | Input limits | Type `مرحبا 😀 <b>` in "Email address" | The text is shown as typed and "Invite" stays greyed out | 5 s |
| 62 | Empty | Look at the "Invited people" list | "No one is invited yet. Only you can open it." | 3 s |
| 63 | Error | Tap "Unpublish" | The unpublish question | 3 s |
| 64 | Error | Tap "Unpublish" in the question | The link is gone and "Private. Only you can open it until you publish it." is shown | 15 s |
| 65 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 66 | Error | Tap the globe | "Publish to a public link?" | 3 s |
| 67 | Error | Tap "Publish" | "Publish not confirmed" with "The network gate answered instead of the server. The sharing change could not be confirmed. It may have completed. Check the current publication before trying again." | 20 s |
| 68 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 69 | Error | Tap "OK" | "A publish is unconfirmed. Any link shown is the last known publication and may contain an earlier version. No automatic retry was made." and "Check publication status" | 3 s |
| 70 | Error | Tap "Check publication status" | "Checking publication…", then "The last check found no published link. Publish again, or check once more in a moment." and "Check publication status" again | 15 s |
| 71 | Offline | Tap the x ("Close") | The "Artifacts" screen | 3 s |
| 72 | Offline | Tap the tile "Test page" | The full screen with no unconfirmed words | 8 s |
| 73 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 74 | Offline | Tap the download arrow | The share sheet with the HTML file: the file is made on the phone | 10 s |
| 75 | Offline | Swipe the share sheet down | The artifact screen | 5 s |
| 76 | Offline | Tap the globe | "Publish to a public link?" | 3 s |
| 77 | Offline | Tap "Publish" | "Publish not confirmed" with "The sharing change could not be confirmed. It may have completed. Check the current publication before trying again." | 40 s |
| 78 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 79 | Offline | Tap "OK" | "Check publication status" is shown | 3 s |
| 80 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 81 | Refresh | Run `xcrun simctl openurl booted agiworkforce:///artifacts` (on Android the `adb` line of step 2) | The tile "Test page" is there | 20 s |
| 82 | Refresh | Tap the tile "Test page" | The page, and "Private. Only you can open it until you publish it."; the unconfirmed words are gone | 15 s |
| 83 | Refresh | Tap the three dots on an artifact of a Local chat that an earlier version of the app deleted (BLOCKED on a new install: a deleted Local chat now takes its artifacts with it) | The sheet ends with a red "Delete". It is not there while the chat is on the phone | 3 s |
| 84 | Refresh | Tap "Delete" | "Delete this artifact?" with the name, "is deleted from this device and cannot be restored.", "Cancel" and "Delete". "Delete" removes the tile | 5 s |

### Pass

An artifact opens, is saved, is published only after the question, and unpublishing removes the link.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the publication words and the link.

### Reset

1. Unpublish if a link shows. Delete the artifact's chat and the file "Test page" in the Library.

## Flow MOBILE-ARTIFACTS-02: Edit, use versions and review changes

Covers: `dialog:mobile/artifact-full-screen`, `sheet:mobile/artifact-export`, `panel:mobile/artifact-changes-review`, `sheet:mobile/artifact-version-history`, `panel:mobile/artifact-document-outline`

First run: to confirm

### Preconditions and visual anchors

- Start: The chat of flow 01 as `lane-mobile`, with the card "Test page" that has one version.
- State: Gate on Normal. Version arrows are hidden while there is one version.
- Anchors: the card "Test page"; after a save, a row with two arrows, "v2/2" and "Show changes".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the card "Test page" | The full screen, with no version arrows | 8 s |
| 2 | Tap the three dots ("More artifact actions") | The sheet with "Edit source" | 3 s |
| 3 | Tap "Edit source" | A screen with the code in a box you can type in, "Cancel" ("Cancel editing") at the left, "Save" ("Save as a new version") at the right and the box read aloud "Artifact source" | 5 s |
| 4 | Clear the words `Press me` in the code | The button line has nothing between its tags | 10 s |
| 5 | Type `Tap me` in their place | The new words are in the code | 5 s |
| 6 | Tap "Save" | The page shows "Tap me" and the row reads "v2/2" (the letter v, then 2 / 2; read aloud "Version 2 of 2") with "Show changes" | 10 s |
| 7 | Tap the left arrow ("Previous version") | "Press me", "v1/2" and "Restore" | 3 s |
| 8 | Tap the right arrow ("Next version") | "Tap me" and "v2/2" | 3 s |
| 9 | Tap "Show changes" | The removed line and the added line are marked | 5 s |
| 10 | Tap "Show changes" again | The page is back | 3 s |
| 11 | Tap "v2/2" | A sheet "Version history" with "Version 2, current" and "Version 1", "Restore" ("Restore version 1") beside "Version 1" only, and an x ("Close version history") | 5 s |
| 12 | Tap "Restore" | The sheet closes, "Press me" is back and the row reads "v3/3" | 10 s |
| 13 | Tap the x ("Close") | The chat | 3 s |
| 14 | Type `QA markdown` in the message box | The words are in the box | 5 s |
| 15 | Tap the arrow ("Send message") | An answer with "Test heading" and two lists | 20 s |
| 16 | Long-press the answer | A list of actions with "Save as document" | 3 s |
| 17 | Tap "Save as document" | A full screen "Test heading · MARKDOWN" with the heading and the lists | 8 s |
| 18 | Tap the download arrow ("Download artifact") | A sheet "Download as" with "Markdown", "PDF", "Word", "Plain text" and an x ("Close download options"); the dimmed page behind is "Dismiss download options" | 5 s |
| 19 | Tap "PDF" | A ring on that row, then the share sheet with a PDF file | 15 s |
| 20 | Swipe the share sheet down | The document; the "Download as" sheet is closed | 5 s |
| 21 | Tap the three dots | The sheet with "Edit source" and no "Review changes" yet | 3 s |
| 22 | Tap "Edit source" | The text of the document in the edit box | 5 s |
| 23 | Type `## Second` on a new last line | The line is in the box | 5 s |
| 24 | Type `## Third` on another new last line | The line is in the box | 5 s |
| 25 | Tap "Save" | "v2/2" and above the text an outline button reading "Outline · 3" (read aloud "Outline, 3 sections") | 10 s |
| 26 | Tap "Outline · 3" | The headings "Test heading", "Second" and "Third" are listed | 3 s |
| 27 | Tap "Third" in the list ("Go to Third") | The page scrolls to "Third" | 3 s |
| 28 | Tap the three dots | The sheet now has "Review changes" and "Undo last change" | 3 s |
| 29 | Tap "Review changes" | "Keep all", "Undo all", "Cancel", "Save my choices" greyed out, and each change with "Undo" | 8 s |
| 30 | Tap "Undo" on the first change | That change now offers "Keep" ("Keep change 1") and "Save my choices" is no longer greyed out | 3 s |
| 31 | Tap "Keep all" | Every change offers "Undo" ("Undo change 1") and "Save my choices" is greyed out | 3 s |
| 32 | Tap "Undo all" | Every change offers "Keep" | 3 s |
| 33 | Tap "Save my choices" | "Saved your choices as a new version" | 10 s |
| 34 | Tap "OK" | "v3/3" and the lines "Second" and "Third" are gone | 5 s |
| 35 | Tap the three dots | The sheet with "Undo last change" | 3 s |
| 36 | Tap "Undo last change" | "Second" and "Third" are back | 8 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 37 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 38 | Loading | Tap the three dots | The sheet opens | 3 s |
| 39 | Loading | Tap "Edit source" | The edit box, at once | 3 s |
| 40 | Loading | Type ` slow` at the end of the text | The word is in the box | 3 s |
| 41 | Loading | Tap "Save" | The new version at once: a save is written on the phone first | 5 s |
| 42 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 43 | Repeated press | Tap the three dots | The sheet opens | 3 s |
| 44 | Repeated press | Tap "Edit source" | The edit box | 3 s |
| 45 | Repeated press | Type ` again` at the end of the text | The words are in the box | 3 s |
| 46 | Repeated press | Rapid-tap "Save" | The version number goes up by exactly one | 5 s |
| 47 | Input limits | Tap the three dots | The sheet opens | 3 s |
| 48 | Input limits | Tap "Edit source" | The edit box | 3 s |
| 49 | Input limits | Clear the whole text | The box is empty | 5 s |
| 50 | Input limits | Tap "Save" | "Save" is greyed out and nothing happens; the edit box stays open | 5 s |
| 51 | Input limits | Tap "Cancel" | "Discard your edits?" | 3 s |
| 52 | Input limits | Tap "Keep editing" | The edit box, still empty | 3 s |
| 53 | Input limits | Paste `😀 مرحبا <b>x</b>` in the box | The text is shown as typed and "Save" is no longer greyed out | 5 s |
| 54 | Input limits | Tap "Cancel" | "Discard your edits?" with "Your changes to “Test heading” will be lost.", "Keep editing" and "Discard" | 3 s |
| 55 | Input limits | Tap "Discard" | The document without the pasted text | 3 s |
| 56 | Empty | Look at the artifact "Test page" before any edit of a new chat's `QA html` answer | No arrows, no "v1/1" and no "Show changes" | 5 s |
| 57 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 58 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 59 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 60 | Session ends mid-action | Run `xcrun simctl openurl booted agiworkforce:///artifacts` (on Android use `adb` as in flow 01) | "Artifacts" with "Test page" and "Test heading" | 30 s |
| 61 | Session ends mid-action | Tap the tile "Test heading" | The full screen | 8 s |
| 62 | Session ends mid-action | Tap the three dots | The sheet opens | 3 s |
| 63 | Session ends mid-action | Tap "Edit source" | The edit box | 3 s |
| 64 | Session ends mid-action | Type ` unsent` at the end of the text | The word is in the box | 3 s |
| 65 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 66 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the edit box is gone | 90 s |
| 67 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 68 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 69 | Error | Tap the tile "Test heading" on the "Artifacts" screen | The edit box opens by itself with "unsent" and "Restored your unsaved edits to this artifact." | 3 s |
| 70 | Error | Look at "Save" | It is not greyed out | 3 s |
| 71 | Error | Type ` failing` at the end of the text | The word is in the box | 3 s |
| 72 | Error | Tap "Save" | The new version is shown with no error: the save is kept on the phone | 10 s |
| 73 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 74 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 75 | Offline | Tap the three dots | The sheet opens | 3 s |
| 76 | Offline | Tap "Edit source" | The edit box | 3 s |
| 77 | Offline | Type ` offline` at the end of the text | The word is in the box | 3 s |
| 78 | Offline | Tap "Save" | The new version with "offline", and no message that it has not reached the server | 10 s |
| 79 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 80 | Refresh | Tap the three dots | The sheet opens | 3 s |
| 81 | Refresh | Tap "Edit source" | The edit box | 3 s |
| 82 | Refresh | Type ` kept` at the end of the text | The word is in the box | 3 s |
| 83 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 84 | Refresh | Run `xcrun simctl openurl booted agiworkforce:///artifacts` (on Android use `adb` as in flow 01) | The "Artifacts" screen | 20 s |
| 85 | Refresh | Tap the tile "Test heading" | The edit box opens by itself with "Restored your unsaved edits to this artifact." and "kept" in the text | 10 s |

### Pass

Every save makes one version, a discarded change never appears, and restore brings back the old text.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the version label.

### Reset

1. Delete the artifact's chat.

## Flow MOBILE-ARTIFACTS-03: Open sent files and export an answer

Covers: `dialog:mobile/artifacts-index`, `dialog:mobile/file-viewer-screen`, `panel:mobile/text-file-view`, `panel:mobile/tabular-grid-view`, `dialog:mobile/file-export-button`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat as `lane-mobile`. Set up PHONE-FILES. Attach `notes.txt` and `items.csv` with the plus ("Add to chat") and "Files", type `QA short` and send.
- State: Gate on Normal.
- Anchors: the two sent files above your message; a viewer sheet with the file name, a share mark and an x.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the sent file `notes.txt` | A sheet titled "notes.txt" with the size, the line "The code word is VELA-74.", a share mark and an x. There is no "Open chat" here | 8 s |
| 2 | Tap the share mark ("Share notes.txt") | The phone's share sheet with notes.txt | 8 s |
| 3 | Swipe the share sheet down | The viewer | 5 s |
| 4 | Tap the x ("Close file") | The chat | 3 s |
| 5 | Tap the sent file `items.csv` | A grid with "1 row · 2 columns", the column heads "item" and "count", and the row "pencil", "12" | 8 s |
| 6 | Tap the column head "count" | An up arrow stands beside "count", read aloud "count, sorted ascending" | 3 s |
| 7 | Tap the column head "count" again | A down arrow stands beside "count" | 3 s |
| 8 | Tap the cell "pencil" | The cell is marked and "Copy cell" appears above the grid | 2 s |
| 9 | Tap "Copy cell" | The words change to show it was copied | 3 s |
| 10 | Long-press the cell "12" | The cell is marked and copied | 3 s |
| 11 | Tap "Copy as Markdown" (the copy mark above the grid) | The mark turns into a tick | 3 s |
| 12 | Tap "Share as CSV" (the share mark above the grid) | The share sheet with a CSV file | 8 s |
| 13 | Swipe the share sheet down | The grid | 5 s |
| 14 | Tap the x ("Close file") | The chat | 3 s |
| 15 | Long-press the answer "Short answer from the test model." | A list of actions with "Export Message…" | 3 s |
| 16 | Tap "Export Message…" | A sheet "Export Message" with "Export as PDF", "Export as Text", "Copy to Clipboard", "Share Text", "Share..." and an x; the dimmed page behind is "Dismiss export menu" | 5 s |
| 17 | Tap "Copy to Clipboard" | The row reads "Done!" for a moment | 5 s |
| 18 | Tap "Export as Text" | The share sheet with a text file | 10 s |
| 19 | Swipe the share sheet down | The "Export Message" sheet | 5 s |
| 20 | Tap the x ("Close export menu") | The chat | 3 s |
| 21 | Tap the message box | The keyboard comes up | 3 s |
| 22 | Paste the clipboard into the box | "Short answer from the test model." is in the box | 3 s |
| 23 | Clear the box | The box is empty | 5 s |
| 24 | Run `xcrun simctl openurl booted agiworkforce:///images` (on Android the `adb` line with `images`) | The "Images" screen | 10 s |
| 25 | Type `a blue square` in "Describe an image" | The words are in the box | 5 s |
| 26 | Tap the arrow ("Create image") | A chat with a blue square | 40 s |
| 27 | Run `xcrun simctl openurl booted agiworkforce:///artifacts` (on Android the `adb` line of flow 01) | "Artifacts" with a tile for the picture | 10 s |
| 28 | Tap the picture's tile | A sheet with the picture, x ("Close artifact preview"), a copy mark, a share mark ("Share artifact") and three dots | 8 s |
| 29 | Tap "Share artifact" | The share sheet with the picture | 8 s |
| 30 | Swipe the share sheet down | The picture's sheet | 5 s |
| 31 | Tap the three dots ("More artifact actions") | A question with "Report this image" and "Cancel" | 3 s |
| 32 | Tap "Cancel" | The picture's sheet | 3 s |
| 33 | Tap "Close artifact preview" | The "Artifacts" screen | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 35 | Loading | Tap the sent file `notes.txt` | A large ring until the words show, or the words at once when the phone already has the file. Write which | 30 s |
| 36 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 37 | Loading | Tap the x ("Close file") | The chat | 3 s |
| 38 | Repeated press | Rapid-tap the sent file `notes.txt` | One viewer; one tap on the x returns to the chat | 8 s |
| 39 | Repeated press | Tap the sent file `notes.txt` | The viewer | 8 s |
| 40 | Repeated press | Rapid-tap the share mark | One share sheet | 8 s |
| 41 | Repeated press | Swipe the share sheet down | The viewer | 5 s |
| 42 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 43 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown; the file is gone from the screen | 90 s |
| 44 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 45 | Session ends mid-action | Tap the chat in the drawer | The chat with its two sent files | 30 s |
| 46 | Session ends mid-action | Long-press the answer | The list of actions | 3 s |
| 47 | Session ends mid-action | Tap "Export Message…" | The "Export Message" sheet | 5 s |
| 48 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 49 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown and the sheet is gone | 90 s |
| 50 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 51 | Input limits | Tap the chat in the drawer | The chat | 30 s |
| 52 | Input limits | Tap the sent file `items.csv` | The grid; one row and two columns are all it has, so nothing is cut | 8 s |
| 53 | Input limits | Tap the x ("Close file") | The chat | 3 s |
| 54 | Empty | Run `printf 'item,count\n' > ~/agi-qa-files/header.csv` | The file is made | 5 s |
| 55 | Empty | Set up PHONE-FILES for `header.csv` | The phone's files hold header.csv | 30 s |
| 56 | Empty | Tap the plus ("Add to chat") | The sheet with "Files" | 3 s |
| 57 | Empty | Tap "Files" | The phone's file picker | 5 s |
| 58 | Empty | Choose `header.csv` | A card with "header.csv" in the message box | 15 s |
| 59 | Empty | Tap the arrow ("Send message") | The sent file above your message | 20 s |
| 60 | Empty | Tap the sent file `header.csv` | The column heads "item" and "count" with "No rows" | 8 s |
| 61 | Empty | Tap the x ("Close file") | The chat | 3 s |
| 62 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 63 | Error | Tap the sent file `notes.txt` | The words, because the phone holds the file; a phone that does not shows "Could not open this file" with "Retry". Write which | 20 s |
| 64 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 65 | Error | Tap the x ("Close file") | The chat | 3 s |
| 66 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 67 | Offline | Tap the sent file `items.csv` | The grid opens | 15 s |
| 68 | Offline | Tap "Share as CSV" | The share sheet opens: the CSV is made on the phone | 10 s |
| 69 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 70 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 71 | Refresh | Tap the AGI icon | AGI Mobile opens | 15 s |
| 72 | Refresh | Tap the chat in the drawer | The chat with both sent files | 15 s |
| 73 | Refresh | Tap the sent file `notes.txt` | "The code word is VELA-74." | 15 s |

### Pass

Files open with their words, share and copy work, and nothing is lost on close.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the file name and the viewer title.

### Reset

1. Delete the chat and the uploaded files in the Library.

## Flow MOBILE-ARTIFACTS-04: Needs more than this Mac

Covers: `panel:mobile/diagram-source-controls`, `panel:mobile/generated-file-card`, `panel:mobile/document-file-view`, `panel:mobile/workbook-file-view`, `dialog:mobile/presentation-deck-view`, `panel:mobile/study-flashcards-view`, `panel:mobile/study-quiz-view`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` with a live model that can make files, slides, diagrams and study sets.
- State: With the test model, write every step BLOCKED with "no live model". Each step needs what its "Do" names.
- Anchors: the control or words that the step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at a diagram artifact | A control "Share diagram source" | 8 s |
| 2 | Look at an answer that made a file | A card for the file with its name, state and size | 10 s |
| 3 | Tap the generated file card | The file opens; a PDF or Word file shows its pages | 15 s |
| 4 | Look at a workbook file | The sheet names as tabs above a grid, or "This workbook is too large to show here" | 10 s |
| 5 | Look at a presentation | Slides with "1 / " and the count, arrows, dots, a speech mark, three dots and a full-screen mark ("Present") | 10 s |
| 6 | Tap the three dots ("Slide 1 actions") | "Edit slide", "New slide after this", "Duplicate slide", "Move later", "Delete slide" and "Cancel"; "Move earlier" is absent on slide 1 | 5 s |
| 7 | Tap "Delete slide" | "Delete slide 1?" with "You can bring it back by restoring the previous version.", "Cancel" and "Delete" | 5 s |
| 8 | Tap "Cancel" | The slide is still there | 3 s |
| 9 | Tap the speech mark ("Ask about slide 1") | A field "What should change on slide 1?" whose grey words read "What should change on slide (its number)?", "Rewrite slide" and a greyed tick | 5 s |
| 10 | Type `shorter` in "What should change on slide 1?" | The tick is no longer greyed | 3 s |
| 11 | Tap the tick ("Send the change request") | The full screen closes and the chat's message box holds the request, not yet sent | 8 s |
| 12 | Look at a set of flashcards | A card marked "Front", two arrows, "Still learning", "Got it" and a shuffle mark ("Shuffle cards") | 10 s |
| 13 | Tap the card | It reads "Back" with the other side | 3 s |
| 14 | Look at a quiz before choosing | "Check answer" is greyed out; a typed question has "Type your answer" | 10 s |
| 15 | Look at a presentation on its first slide | "Previous slide" is greyed out, "Next slide" is not, and each dot is "Go to slide" and its number | 5 s |
| 16 | Tap "Present" | The slide fills the screen with "Previous slide", "Next slide" and an x ("Stop presenting") | 5 s |
| 17 | Tap "Stop presenting" | The deck as before | 3 s |
| 18 | Tap "Edit slide" in "Slide 1 actions" | "Edit slide 1" with "Cancel" ("Cancel editing"), "Save" ("Save the slide") and the box "Slide 1 text" ("Slide text" when no slide is named) | 5 s |
| 19 | Look at a finished flashcard set | "Previous card" and, when some were marked "Still learning", "Review 1 still learning" | 5 s |
| 20 | Look at a typed quiz question | The box "Your answer" and, after a wrong answer, "Ask whether my wording also counts" | 5 s |
| 21 | Look at a checked question | "Next question", or "See results" on the last one | 5 s |
| 22 | Tap "See results" | The score with "Retake" and "Explain what I missed", or "What should I study next?" when nothing was missed | 5 s |
| 23 | Look at an answer cut off inside a code block | A card "Stopped artifact" with "Stopped before it finished. Regenerate for the whole document." | 30 s |
| 24 | Look at a page whose script fails | "This preview stopped with an error." with "Retry" ("Run the preview again") and "View source" ("Show the artifact source") | 8 s |
| 25 | Look at a type with no live preview | "Live preview isn’t available for this type" with "View Source" ("Switch to source view") | 8 s |
| 26 | Look at a file an answer made, full screen | A share mark ("Share generated file") in the header | 8 s |
| 27 | Look at a shared-with list that cannot be read | "Could not load who this is shared with" with "Retry" ("Retry loading invited people") | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Tap a Word file whose pages are not on the phone yet | A large ring, then the pages; "Could not open this file" with "Retry" when it cannot be fetched | 30 s |
| 29 | Repeated press | Rapid-tap "Check answer" on a chosen answer | One result, "Correct." or "Not quite. The answer is" with the answer | 5 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED while a quiz is open | The second browser has logged the account out of all devices | 30 s |
| 31 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the quiz and its answers are gone from the screen | 90 s |
| 32 | Input limits | Look at the last card of a flashcard set | The right arrow ("Next card") is greyed out | 3 s |
| 33 | Empty | Look at a presentation with no slides | "No slides found" | 5 s |
| 34 | Error | Look at a protected PDF | "This file could not be shown here" with "It is protected by a password. Share it to open it in another app." | 10 s |
| 35 | Offline | Look at a file the phone never opened, with the connection off | "Could not open this file" with "This file could not be opened. Check your connection." and "Retry" | 20 s |
| 36 | Refresh | Look at a quiz again after PHONE-KILL | It starts at question 1 with nothing answered | 10 s |

### Pass

Every step that could be run shows what it says; a step that could not be run is written BLOCKED with what was missing, never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service, device or account was used.

### Reset

1. Delete any chat or file these steps made.
