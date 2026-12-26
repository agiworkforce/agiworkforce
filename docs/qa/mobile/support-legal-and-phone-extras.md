# Phone: about, legal, feedback, support tickets

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The About and legal pages, sending feedback and support tickets of AGI Mobile. The share sheet, the widget, app shortcuts and Siri are in `share-sheet-widget-and-siri.md`. The network gate steps cut only the traffic to the test server. Before flows 02 and 03 `apps/web/.env.local` has no mail key (no line with `RESEND_API_KEY`), so that nothing is mailed to a real person.

## Covers

- `mobile:/about`
- `mobile:/legal/licenses`
- `mobile:/legal`
- `mobile:/legal/article-50`
- `panel:mobile/help-article-link`
- `mobile:/feedback`
- `panel:mobile/feedback-form`
- `panel:mobile/feedback-attachments`
- `panel:mobile/kept-feedback`
- `menu:mobile/feedback-type-picker`
- `mobile:/support`
- `mobile:/support/[ticketId]`
- `panel:mobile/support-tickets-screen`
- `panel:mobile/support-ticket-screen`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted "agiworkforce:///name"`. Android emulator: Run `adb shell "am start -a android.intent.action.VIEW -d 'agiworkforce:///name'"`.

## Flow MOBILE-SUPPORT-01: Read About, the licences and the AI Act page

Covers: `mobile:/about`, `mobile:/legal/licenses`, `mobile:/legal`, `mobile:/legal/article-50`, `panel:mobile/help-article-link`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode (Set up PHONE-STACK, PHONE-SIGN-IN lane-mobile). Gate on Normal.
- State: No mail app is set up on the simulator.
- Anchors: the title "About"; "AGI Mobile" with a version; the cards "Build Info", "Resources" and "Support".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK about | "About" with the mark, "AGI Mobile", "v" and the version, "Private Local Mode and AGI Cloud, on your device.", then "Build", "Platform" and "Runtime", each with a value | 10 s |
| 2 | Tap "Privacy Policy" | The privacy policy of `localhost:3000` in a browser panel | 15 s |
| 3 | Close the browser panel | The page "About" | 3 s |
| 4 | Tap "Terms of Service" | The terms of `localhost:3000` in the panel | 15 s |
| 5 | Close the browser panel | The page "About" | 3 s |
| 6 | Tap "Acceptable Use Policy" | The acceptable use page of `localhost:3000` in the panel | 15 s |
| 7 | Close the browser panel | The page "About" | 3 s |
| 8 | Tap "Open Source Licenses" | "Open source licenses" with a number and "open source packages", then the names of licences with their number of packages and their texts | 10 s |
| 9 | Tap the back arrow ("Go back") | The page "About" | 3 s |
| 10 | Tap "Help Center" | The help page of `localhost:3000` in the panel | 15 s |
| 11 | Close the browser panel | The page "About" | 3 s |
| 12 | Tap "Service Status" | The status page of `localhost:3000` in the panel | 15 s |
| 13 | Close the browser panel | The page "About" | 3 s |
| 14 | Tap "Report App Issue" | The page "Report App Issue" | 5 s |
| 15 | Tap the back arrow ("Go back") | The page "About" | 3 s |
| 16 | Tap "Contact Support" | The page "Support" with "Raise a ticket" | 5 s |
| 17 | Tap the back arrow ("Go back") | The page "About" | 3 s |
| 18 | Tap "Email Support" | "No mail app" with "No mail app is set up on this device. Write to" and the support address, "Copy address", "Share address" and "OK" | 5 s |
| 19 | Tap "Copy address" | A short message "Copied" and the box is gone | 3 s |
| 20 | Tap "Email Support" | "No mail app" again | 5 s |
| 21 | Tap "Share address" | The phone's share sheet with the address | 5 s |
| 22 | Close the share sheet | "About"; nothing was sent | 3 s |
| 23 | Tap "Email Support" | "No mail app" again | 5 s |
| 24 | Tap "OK" | The box is gone | 3 s |
| 25 | Tap "EU AI Act Transparency" | "EU AI Act Article 50" with "Article 50(1) verbatim", "Article 50(2) verbatim", "Article 50(4) verbatim (deep fakes)" and "Penalty exposure" | 10 s |
| 26 | Scroll to the bottom | "Providers OFF by default" with "DeepSeek (China)", "Moonshot AI / Kimi (China)", "Alibaba Qwen (China)" and "Zhipu AI / GLM (China)", each "Off"; at the end "Read the full Article 50 on artificialintelligenceact.eu" and "It is not legal advice." | 5 s |
| 27 | Tap "Change these in Settings, Data controls, Privacy" (read aloud "Open Settings, Data controls, Privacy to change these providers") | The page "Privacy" | 5 s |
| 28 | Tap the back arrow ("Go back") | "EU AI Act Article 50" | 3 s |
| 29 | Tap "Read the full Article 50 on artificialintelligenceact.eu" (read aloud "Open the canonical EU AI Act Article 50 page in your browser") | The phone's browser opens artificialintelligenceact.eu, a public page that is not ours. Only look | 15 s |
| 30 | Switch to AGI Mobile | "EU AI Act Article 50" | 5 s |
| 31 | Set up PHONE-LINK settings/memory | The Memory page with the underlined link "How memory works" | 10 s |
| 32 | Tap "How memory works" | That help article of `localhost:3000` in the panel | 15 s |
| 33 | Close the browser panel | The Memory page | 3 s |
| 34 | Set up PHONE-LINK legal | "EU AI Act Article 50" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 35 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 36 | Loading | Set up PHONE-LINK about | "About" at once, without a ring | 5 s |
| 37 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 38 | Repeated press | Rapid-tap "Open Source Licenses" | "Open source licenses" | 5 s |
| 39 | Repeated press | Tap the back arrow ("Go back") | "About", so five presses opened one page | 3 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 41 | Session ends while idle | Set up PHONE-LINK about | "About" in full: it needs no account | 10 s |
| 42 | Session ends mid-action | Not applicable: these pages only show text, so there is no unsaved work for an ended session to lose. | - | - |
| 43 | Input limits | Not applicable: there is no field to type in on these pages. | - | - |
| 44 | Empty | Not applicable: the text and the licence list come with the app and cannot be empty. | - | - |
| 45 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 46 | Error | Tap "Service Status" | The status page opens in the panel, because pages still load; it says in its own words that the state cannot be read, and never that all is well | 20 s |
| 47 | Error | Close the browser panel | The page "About" | 3 s |
| 48 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 49 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 50 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 51 | Offline | Tap "Help Center" | The panel says in the browser's own words that the page cannot be opened | 30 s |
| 52 | Offline | Close the browser panel | The page "About" | 3 s |
| 53 | Offline | Tap "Open Source Licenses" | The whole list: it comes with the app | 10 s |
| 54 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 55 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 56 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 57 | Refresh | Set up PHONE-LINK about | "About" with the same version | 10 s |

### Pass

Every row opened its page or said that no mail app exists, the licences and the Act page showed without the server, and no live AGI page opened.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the version and build.

### Reset

1. Set up GATE-NORMAL.

## Flow MOBILE-SUPPORT-02: Send feedback to the team

Covers: `mobile:/feedback`, `panel:mobile/feedback-form`, `panel:mobile/feedback-attachments`, `panel:mobile/kept-feedback`, `menu:mobile/feedback-type-picker`

First run: to confirm

### Preconditions and visual anchors

- Start: "Report App Issue" (Set up PHONE-LINK feedback), signed in as `lane-mobile` in Cloud mode, gate on Normal. No mail key on the server.
- State: A picture and a picture over 4 MB are in the phone's photos. One Cloud chat with an answer exists (send `QA short` in a new chat). No words were left in the feedback form.
- Anchors: the title "Report App Issue"; "Type" with three tiles; a large field; "Send feedback".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK feedback | "Report App Issue" with "Type" and the tiles "Bug", "Feature request" and "General feedback" (marked), "Your feedback" with the grey "Tell us what you think..." (read aloud "Feedback message"), "0/10000", "Add a screenshot or photo", a switch with "Attach diagnostics: language, time zone, screen size, device type and app mode. Your chats and files are not included.", on (read aloud "Attach diagnostics"), a line "Sent with your report:" with the app version, the system and the phone model, and a faded "Send feedback" | 10 s |
| 2 | Tap "Feature request" | Only this tile is marked and the field says "Describe the feature you would like..." | 3 s |
| 3 | Tap "Bug" | Only this tile is marked; "Describe the issue" with "What happened? What did you expect to happen?" | 3 s |
| 4 | Type `QA test report` in the field (read aloud "Bug description") | "14/10000" and "Send feedback" is bright | 3 s |
| 5 | Tap "Add a screenshot or photo" | The phone's photo picker | 5 s |
| 6 | Choose the small picture | The picture in small (read aloud "Attached picture") with "Remove picture" beside it | 10 s |
| 7 | Tap "Remove picture" | "Add a screenshot or photo" is back | 3 s |
| 8 | Tap "Add a screenshot or photo" | The phone's photo picker | 5 s |
| 9 | Choose the picture over 4 MB | "Picture too large" with "Choose a picture under 3 MB."; when the phone made it smaller first, the picture is attached instead. Write which | 10 s |
| 10 | Tap the switch "Attach diagnostics" | The switch is off | 3 s |
| 11 | Tap the switch "Attach diagnostics" | The switch is on | 3 s |
| 12 | Tap "Send feedback" | "Sending...", then "Thank you" with "Your feedback has been submitted."; the gate's page lists "POST /api/feedback" | 20 s |
| 13 | Tap "OK" | "Settings" | 5 s |
| 14 | Set up PHONE-LINK chats | The list of chats | 5 s |
| 15 | Tap the chat you made | The chat with its answer | 5 s |
| 16 | Tap "Conversation menu" at the top right | A menu with "Report a problem" | 3 s |
| 17 | Tap "Report a problem" | "Report App Issue" with a switch "Let our team open this conversation", off, above "Attach diagnostics" | 5 s |
| 18 | Tap the switch "Let our team open this conversation" | The switch is on | 3 s |
| 19 | Tap the back arrow ("Go back") | The same chat; nothing was sent | 3 s |
| 20 | Set up PHONE-LINK settings | "Settings" | 5 s |
| 21 | Tap "Local" | "Profile" is the first row | 3 s |
| 22 | Set up PHONE-LINK feedback | "Report App Issue" with a faded "Email feedback" and no "Add a screenshot or photo", switch or "Sent with your report:" | 10 s |
| 23 | Type `QA local report` in the field | "Email feedback" is bright | 3 s |
| 24 | Tap "Email feedback" | "No mail app" with the support address: nothing went to the server | 5 s |
| 25 | Tap "OK" | "Report App Issue" with "QA local report" still in the field | 3 s |
| 26 | Clear the field | "0/10000" | 3 s |

A refused answer marked as one has "Report" (read aloud "Report this refusal as incorrect"), which opens "Report an incorrect refusal" with "What should the answer have been?", no types or picture, and a line that the ID of the refused answer and the ID of its chat go with the report. The test model's refusal is not marked, so this is BLOCKED.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up PHONE-LINK settings | "Settings" | 5 s |
| 28 | Loading | Tap "Cloud" | "Account" is the first row | 3 s |
| 29 | Loading | Set up PHONE-LINK feedback | An empty field with "General feedback" marked | 10 s |
| 30 | Loading | Type `QA slow` | "Send feedback" is bright | 3 s |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 32 | Loading | Tap "Send feedback" | "Sending..." (read aloud "Sending feedback") for about 5 seconds, then "Thank you" | 40 s |
| 33 | Loading | Tap "OK" | "Settings" | 5 s |
| 34 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 35 | Repeated press | Set up PHONE-LINK feedback | An empty field | 10 s |
| 36 | Repeated press | Type `QA rapid` | "Send feedback" is bright | 3 s |
| 37 | Repeated press | Rapid-tap "Send feedback" | One "Thank you"; the gate's page lists one new line "POST /api/feedback" | 20 s |
| 38 | Repeated press | Tap "OK" | "Settings" | 5 s |
| 39 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 40 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 41 | Session ends mid-action | Set up PHONE-LINK feedback | An empty field | 10 s |
| 42 | Session ends mid-action | Type `half a report` | The words are in the field | 3 s |
| 43 | Session ends mid-action | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 44 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 45 | Input limits | Set up PHONE-LINK feedback | "half a report" is still in the field: the same account keeps it | 10 s |
| 46 | Input limits | Clear the field | "0/10000" | 3 s |
| 47 | Input limits | Type `   ` | "Send feedback" stays faded | 3 s |
| 48 | Input limits | Clear the field | "0/10000" | 3 s |
| 49 | Input limits | Paste a text of 10100 letters | "10000/10000": the field takes no more | 5 s |
| 50 | Input limits | Clear the field | "0/10000" | 3 s |
| 51 | Input limits | Type `<b>7 😀 سلام` | The characters as typed | 3 s |
| 52 | Empty | Clear the field | "Send feedback" is faded, so empty feedback cannot be sent | 3 s |
| 53 | Error | Type `QA fails` | "Send feedback" is bright | 3 s |
| 54 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 55 | Error | Tap "Send feedback" | "Saved on this device" with "Your report could not be sent right now. The app sends it when the connection is back." | 30 s |
| 56 | Error | Tap "OK" | "Settings" | 5 s |
| 57 | Error | Set up PHONE-LINK feedback | An empty field and, above the button, "A report you wrote earlier is saved on this device. The app sends it when it can." | 10 s |
| 58 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 59 | Error | Set up PHONE-RESTART | AGI Mobile starts again and sends the report; the gate's page lists "POST /api/feedback" | 60 s |
| 60 | Error | Set up PHONE-LINK feedback | The line about an earlier report is gone | 10 s |
| 61 | Error | Look | A report the server will never take says "This report was not accepted. Remove the picture or shorten the text, then try again." One it refuses later stays above the button with "AGI did not accept this report.", your words, "Send again" and "Delete", for 14 days. One that could not be sent for 14 days leaves the line "Your report from" its date "could not be sent." with "OK". Too many in an hour say "Hourly limit reached". BLOCKED: the gate cannot make these | 3 s |
| 62 | Offline | Type `QA offline` | "Send feedback" is bright | 3 s |
| 63 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 64 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 65 | Offline | Tap "Send feedback" | "Saved on this device" with "Your report could not be sent right now. The app sends it when the connection is back." | 30 s |
| 66 | Offline | Tap "OK" | "Settings" | 5 s |
| 67 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 68 | Offline | Set up PHONE-ONLINE | The bar at the top is gone, and the gate's page lists "POST /api/feedback". Without PHONE-OFFLINE the report goes at the next step | 30 s |
| 69 | Offline | Set up PHONE-RESTART | AGI Mobile starts again | 60 s |
| 70 | Refresh | Set up PHONE-LINK feedback | An empty field and no line about an earlier report | 10 s |
| 71 | Refresh | Type `QA draft` | The words are in the field | 3 s |
| 72 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 73 | Refresh | Set up PHONE-LINK feedback | "QA draft" is still in the field | 10 s |
| 74 | Refresh | Clear the field | "0/10000" | 3 s |

### Pass

One press sent one report to the test server only, a report that could not go was kept and went out later, the typed words stayed for their account, and Local mode offered email and uploaded nothing.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Leave the mode on "Cloud".

## Flow MOBILE-SUPPORT-03: Raise, answer and close a support ticket

Covers: `mobile:/support`, `mobile:/support/[ticketId]`, `panel:mobile/support-tickets-screen`, `panel:mobile/support-ticket-screen`

First run: to confirm

### Preconditions and visual anchors

- Start: "Support" (Set up PHONE-LINK support), signed in as `premium` in Cloud mode, gate on Normal. No mail key on the server.
- State: No ticket named "QA phone ticket" yet.
- Anchors: the title "Support"; "Raise a ticket"; the row "New ticket".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK support | "Support" with "Raise a ticket", "Describe the problem. Support replies here and by email.", "New ticket", and "No tickets yet" or the tickets of this account | 15 s |
| 2 | Tap "New ticket" | Fields "Subject" and "What happened", the switch "Attach diagnostics", on, with "Attach diagnostics: app version, platform, language, time zone and screen size. Nothing you were working on is sent.", "Cancel" and "Raise ticket" | 3 s |
| 3 | Tap "Cancel" | The form is gone and "New ticket" is back | 3 s |
| 4 | Tap "New ticket" | The form again | 3 s |
| 5 | Tap the switch "Attach diagnostics" | The switch is off | 3 s |
| 6 | Type `QA phone ticket` in "Subject" | The words are in the field | 3 s |
| 7 | Type `This is a test.` in "What happened" | The words are in the field | 3 s |
| 8 | Tap "Raise ticket" | "Ticket raised" with "The ticket is saved, but if it's urgent, also email" and the support address, because this server has no mail key | 20 s |
| 9 | Tap "OK" | The form is gone; a row "QA phone ticket" with "Open ·" and today's date | 5 s |
| 10 | Tap the row "QA phone ticket" | "Ticket" with the subject, "Open · Raised. Nobody on the support team has replied yet.", and "This is a test." under "You ·" and a time | 10 s |
| 11 | Type `One more detail.` in the field "Write a reply" (read aloud "Reply") | "Send reply" is bright | 3 s |
| 12 | Tap "Send reply" | "One more detail." under a second "You ·" and a time, and the field is empty | 20 s |
| 13 | Tap "Close ticket" | "Close this ticket?" with "A closed ticket can't be reopened or replied to, but stays readable.", "Cancel" and "Close ticket" | 3 s |
| 14 | Tap "Cancel" | The question closes and "Send reply" is still there | 3 s |
| 15 | Tap "Close ticket" | "Close this ticket?" | 3 s |
| 16 | Tap "Close ticket" in the question | "Closed · Finished. Raise a new ticket and reference this one to carry on." and no field for a reply | 20 s |
| 17 | Tap the back arrow ("Go back") | "Support"; the row "QA phone ticket" reads "Closed ·" and today's date | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 19 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 20 | Loading | Set up PHONE-LINK support | "Loading your tickets" with "Checking…" for about 5 seconds, then the tickets | 40 s |
| 21 | Repeated press | Look | "New ticket" can be tapped | 3 s |
| 22 | Repeated press | Tap "New ticket" | The form with empty fields | 3 s |
| 23 | Repeated press | Type `QA rapid ticket` in "Subject" | The words are in the field | 3 s |
| 24 | Repeated press | Type `Only once.` in "What happened" | The words are in the field | 3 s |
| 25 | Repeated press | Rapid-tap "Raise ticket" | A ring in the button for about 5 seconds, then one "Ticket raised" | 30 s |
| 26 | Repeated press | Tap "OK" | One new row "QA rapid ticket" | 15 s |
| 27 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 28 | Session ends while idle | Set up SESSION-REVOKED (account premium) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 29 | Session ends mid-action | Set up PHONE-SIGN-IN premium | A chat in Cloud mode | 90 s |
| 30 | Session ends mid-action | Set up PHONE-LINK support | The two tickets | 15 s |
| 31 | Session ends mid-action | Tap "New ticket" | The form with empty fields | 3 s |
| 32 | Session ends mid-action | Type `unsent words` in "What happened" | The words are in the field | 3 s |
| 33 | Session ends mid-action | Set up SESSION-REVOKED (account premium) | "Log in or sign up" with "Your session ended. Sign in again to continue."; no ticket was raised | 120 s |
| 34 | Input limits | Set up PHONE-SIGN-IN premium | A chat in Cloud mode | 90 s |
| 35 | Input limits | Set up PHONE-LINK support | The two tickets and no third | 15 s |
| 36 | Input limits | Tap "New ticket" | Empty fields: "unsent words" is not kept | 3 s |
| 37 | Input limits | Tap "Raise ticket" | "Add a subject and a description" with "A ticket needs both to reach support." | 5 s |
| 38 | Input limits | Tap "OK" | The form with empty fields | 3 s |
| 39 | Input limits | Paste a text of 210 letters in "Subject" | The field holds 200 of them and takes no more | 5 s |
| 40 | Input limits | Paste a text of 8100 letters in "What happened" | The field holds 8000 of them and takes no more | 5 s |
| 41 | Empty | Set up PHONE-SIGN-IN free | A chat of an account that never raised a ticket | 90 s |
| 42 | Empty | Set up PHONE-LINK support | "No tickets yet" under "New ticket" | 15 s |
| 43 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 44 | Error | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 45 | Error | Set up PHONE-LINK support | "Your tickets could not be loaded" with "Retry" | 30 s |
| 46 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 47 | Error | Tap "Retry" | "No tickets yet" | 15 s |
| 48 | Offline | Tap "New ticket" | The form with empty fields | 3 s |
| 49 | Offline | Type `offline subject` in "Subject" | The words are in the field | 3 s |
| 50 | Offline | Type `offline words <b> 😀 سلام` in "What happened" | The characters as typed | 3 s |
| 51 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 52 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 53 | Offline | Tap "Raise ticket" | "That ticket was not raised" with "Could not reach the server. Check your connection and try again." | 30 s |
| 54 | Offline | Tap "OK" | The form with both texts still in it | 3 s |
| 55 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 56 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 57 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 58 | Refresh | Set up PHONE-LINK support | "No tickets yet" and no form: an unsent ticket is not kept | 15 s |
| 59 | Refresh | Look (BLOCKED unless the account has more tickets than one page) | At the end of the list "Show older tickets"; it reads "Older tickets could not be loaded" with "Retry" when they fail | 3 s |

### Pass

One press raised one ticket, replies and closing worked after a question, the fields kept their limits and no mail left the Mac.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. As `premium` close the ticket "QA rapid ticket". Run `pnpm dev:accounts reset premium`.
