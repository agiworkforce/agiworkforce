# Gallery, published artifacts and live artifacts

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The gallery of examples and your own artifacts, the public page of a published artifact, the list of live artifacts and the question before an artifact uses your connected apps. Publishing itself is in `chat/artifacts-panel.md`.

## Covers

- `web:/gallery`
- `web:/gallery/[templateId]`
- `dialog:web/gallery-client`
- `web:/chat/artifacts`
- `panel:web/spreadsheet-artifact`
- `panel:web/presentation-artifact`
- `panel:web/email-artifact`
- `panel:web/react-preview`
- `panel:web/chart-controls`
- `web:/shared-artifact/[token]`
- `panel:web/published-artifact-view`
- `panel:web/invite-only-artifact`
- `panel:web/unavailable-artifact`
- `web:/chat/live-artifacts`
- `menu:web/live-artifacts-view`
- `menu:web/live-artifact-controls`
- `panel:web/artifact-connector-consent`

## Flow SHARED-01: Browse the gallery, open an example, filter and start a new artifact

Covers: `web:/gallery`, `web:/gallery/[templateId]`, `dialog:web/gallery-client`, `web:/chat/artifacts`, `panel:web/spreadsheet-artifact`, `panel:web/presentation-artifact`, `panel:web/email-artifact`, `panel:web/react-preview`, `panel:web/chart-controls`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/gallery`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: The account has one chat with a made page (send `QA html` in a new chat).
- Anchors: the buttons "All", "Yours", "Shared with you" near the top; the search box "Search artifacts..."; "Filter by:"; a "New artifact" button; the heading "Inspiration" with example cards.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Under "Inspiration" the example cards "Animated gradient button", "Flow chart: CI pipeline", "SVG wordmark", "Python data pipeline", "Responsive card grid (HTML)" and "SQL schema: user accounts"; your own cards say "Created" and a time, with a type icon and no picture after a page load by address | 20 s |
| 2 | Click "Animated gradient button" | A side view with the name, a preview, "Open page" and an x ("Close artifact panel") | 10 s |
| 3 | Click the x ("Close artifact panel") | The view closes | 3 s |
| 4 | Click "Animated gradient button" again | The side view opens again with "Open page" | 5 s |
| 5 | Click "Open page" | The address ends in "/gallery/animated-gradient-button" with "Build one like it" and "Back to the gallery" | 10 s |
| 6 | Click "Back to the gallery" | The gallery | 10 s |
| 7 | Click "Animated gradient button" | The side view with "Open page" | 5 s |
| 8 | Click "Open page" | The example page with "Build one like it" | 5 s |
| 9 | Click "Build one like it" | A new chat whose message box holds 'Build something like the "Animated gradient button" example from the gallery:' and its description; nothing was sent | 15 s |
| 10 | Open `http://localhost:3000/gallery` | The address bar shows http://localhost:3000/gallery and the page has loaded | 15 s |
| 11 | Click your own card with "Created" | The chat that made it opens. (A card made since the last page load opens a side view with "Open chat" instead) | 10 s |
| 12 | Open `http://localhost:3000/gallery` | The address bar shows http://localhost:3000/gallery and the page has loaded | 15 s |
| 13 | Click "Yours" | Only your own cards; no "Inspiration" heading | 3 s |
| 14 | Click "Shared with you" | Grey cards for a moment, then "Artifacts people share with you will appear here." and "When someone invites your email to a published artifact, it shows up here." | 15 s |
| 15 | Click "All" | Everything again | 3 s |
| 16 | Type `zzzz` in "Search artifacts..." | "No artifacts match your search." and "Clear filters" | 3 s |
| 17 | Click "Clear filters" | The box is empty and the cards are back | 3 s |
| 18 | Click "Filter by:" | A menu "Type" with "All types" and kinds, then "Created" with "Any time", "Last 7 days", "Last 30 days" | 3 s |
| 19 | Choose "Last 7 days" | The button reads "Filter by: Last 7 days", "Clear filters" shows and the examples are hidden | 3 s |
| 20 | Look under "Shared with you" for "Load more" | Not there unless many items are shared with you; it reads "Loading..." while it loads | 3 s |
| 21 | Click "New artifact" | A box "What do you want to create?" with "Apps and websites", "Documents", "Games", "Productivity tools", "Creative projects", "Quiz or survey", "Start from scratch" | 3 s |
| 22 | Click "Games" | "Step 1 of 3, Games", "Describe your idea", a box with "What should it do? Be as specific or brief as you like.", "Skip and start now", "Next" and an x ("Close wizard") | 3 s |
| 23 | Type `QA game` | The typed words stand in the field | 5 s |
| 24 | Click "Next" | "Who is it for?" | 3 s |
| 25 | Type `me` | The typed words stand in the field | 5 s |
| 26 | Click "Next" | "Any extra requirements?" with "Create" | 3 s |
| 27 | Click "Create" | A new chat whose message box holds the chosen kind and your words; nothing was sent | 10 s |
| 28 | Open `http://localhost:3000/gallery` | The address bar shows http://localhost:3000/gallery and the page has loaded | 15 s |
| 29 | Click "New artifact" | The box "What do you want to create?" with "Start from scratch" | 5 s |
| 30 | Click "Start from scratch" | A new empty chat | 10 s |
| 31 | Open `http://localhost:3000/chat/artifacts` | The address becomes "/chat/library?surface=artifact" | 10 s |
| 32 | Click "New chat", top of the sidebar | An empty chat | 5 s |
| 33 | Type `QA chart` | The words stand in the message box | 3 s |
| 34 | Press Return | "Here is a chart." and a chart "Fruit sold" with the buttons "Chart" and "Table" | 15 s |
| 35 | Click "Table" | A table with Apple 12, Pear 7, Plum 3 in place of the bars | 3 s |
| 36 | Click "Chart" | The bars again | 3 s |
| 37 | Click the download button (tip "Download Fruit sold as PNG") | A picture file in Downloads | 10 s |
| 38 | Click the other download button (tip "Download Fruit sold data as CSV") | A CSV file in Downloads | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 39 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 40 | Loading | Reload `http://localhost:3000/gallery` | Grey cards while your artifacts load; never the words "Artifacts you create in conversations will appear here." before the load ends | 30 s |
| 41 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 42 | Repeated press | Click "New artifact" | The box "What do you want to create?" with "Games" | 5 s |
| 43 | Repeated press | Click "Games" | "Step 1 of 3, Games" with "Skip and start now" | 3 s |
| 44 | Repeated press | Rapid-click "Skip and start now" | One new chat with the starting words in the message box; nothing is sent | 10 s |
| 45 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 5 s |
| 46 | Session ends while idle | Click "Shared with you" on the gallery | "Shared artifacts could not be loaded" or "Your session has expired. Sign in again to continue." with "Try again"; never another person's items | 20 s |
| 47 | Session ends while idle | Set up SIGN-IN premium | You are signed in and the app is on screen | 30 s |
| 48 | Session ends while idle | Open `http://localhost:3000/gallery` | Your cards again | 30 s |
| 49 | Session ends mid-action | Click "New artifact" | The box "What do you want to create?" with "Games" | 5 s |
| 50 | Session ends mid-action | Click "Games" | "Step 1 of 3, Games", with the cursor in the box | 5 s |
| 51 | Session ends mid-action | Type `QA half` | The typed words stand in the field | 5 s |
| 52 | Session ends mid-action | Set up SESSION-END | The first tab keeps the wizard, or moves to the sign-in page; nothing is sent | 30 s |
| 53 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen; the typed "QA half" is gone | 30 s |
| 54 | Input limits | Paste 500 letters into the search box | "No artifacts match your search." and the page does not stretch sideways | 5 s |
| 55 | Input limits | Type `<b>😀 سلام` in the search box | The words stand as typed | 3 s |
| 56 | Input limits | Click "New artifact" | The box "What do you want to create?" with "Games" | 5 s |
| 57 | Input limits | Click "Games" | "Step 1 of 3, Games", with the cursor in the box | 5 s |
| 58 | Input limits | Type only spaces | The typed words stand in the field | 5 s |
| 59 | Input limits | Click "Next" | The next step: "Next" is never greyed out, even with only spaces | 3 s |
| 60 | Input limits | Click "Close wizard" | The box closes and nothing was sent | 3 s |
| 61 | Empty | Set up SIGN-IN new | You are signed in and the app is on screen | 30 s |
| 62 | Empty | Open `http://localhost:3000/gallery` | "Artifacts you create in conversations will appear here.", "Try asking AGI to build an HTML component, write a script, or create a diagram.", "New artifact", and the examples first | 30 s |
| 63 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 64 | Error | Click "Shared with you" | A message about the failure with "Try again"; never "Artifacts people share with you will appear here." | 20 s |
| 65 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 66 | Error | Click "Try again" | The list or its empty words | 20 s |
| 67 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 68 | Offline | Click "Animated gradient button" | The side view opens with its preview: the examples are part of the page | 10 s |
| 69 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 70 | Offline | Click "Open page" | The example page | 10 s |
| 71 | Refresh | Reload `http://localhost:3000/gallery` | "All" is selected again and the filters are empty | 15 s |

### Pass

Every filter and button did what it said, no artifact was sent to a chat by itself, and a visitor's page never claimed your items.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the address and the chosen filter.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here.

## Flow SHARED-02: Open a published artifact as a visitor, save a copy, and follow a bad or private link

Covers: `web:/shared-artifact/[token]`, `panel:web/published-artifact-view`, `panel:web/invite-only-artifact`, `panel:web/unavailable-artifact`

First run: to confirm

### Preconditions and visual anchors

- Start: a private window (no account), window 1280 by 800, gate on Normal.
- State: Set up PUBLISH-PAGE in another window; keep the link. PREVIEW-FRAME of chat/artifacts-panel.md is running.
- Anchors: the heading "Test page" with "Save a copy to my chats" beside it; the framed page under it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open the link in the private window | The heading "Test page", "Save a copy to my chats", a line "Published", the date and "Shared conversation", the framed page with "Press me", and at the bottom "Report infringement or impersonation"; the tab's title is "Test page - AGI" | 15 s |
| 2 | Click "Press me" | The button reads "Pressed" (needs PREVIEW-FRAME, see chat/artifacts-panel.md) | 3 s |
| 3 | Click "Save a copy to my chats" | The page to create an account or sign in; no copy is made | 10 s |
| 4 | Set up SIGN-IN team-member | The app is on screen | 30 s |
| 5 | Open the link again | The same published page | 15 s |
| 6 | Click "Save a copy to my chats" | The button reads "Copying…", then a new chat that holds the page | 30 s |
| 7 | Open the link again, signed in as `premium` | The page, with "Shared conversation" under the title | 15 s |
| 8 | Switch to the owner window | That window is in front | 5 s |
| 9 | Choose "Only people you invite" under "Who can open this" | A dialog "Limit this to people you invite?" with "Limit to invited people" | 5 s |
| 10 | Click "Limit to invited people" | A toast "Only the people you invite can open this now" and a box "name@example.com" with "Add" | 10 s |
| 11 | Reload the private window | "Sign in to open this" and "This was shared with specific people. Sign in with the email address it was shared with." with "Sign in" | 15 s |
| 12 | Click "Sign in", sign in as `free` | "You do not have access" and "This was shared with specific people. Ask the person who shared it to invite the email address you signed in with." with "Open chat" | 30 s |
| 13 | Click "Open chat" | The chat page | 10 s |
| 14 | Switch to the owner window | That window is in front | 5 s |
| 15 | Type the `free` address below "Who can open this" | The typed words stand in the field | 5 s |
| 16 | Press Return | The address appears in the list of people the page is shared with | 10 s |
| 17 | Switch to the private window | That window is in front | 5 s |
| 18 | Reload it | The page, with "Shared with you" under the title | 30 s |
| 19 | Open `http://localhost:3000/shared-artifact/notarealtoken` | "Shared artifact unavailable" and "This link may have expired, been unpublished, or been entered incorrectly. Ask the sender" and an "Open chat" button | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Reload the public link | A ring or grey shapes, then the page; never a flash of "Shared artifact unavailable" | 30 s |
| 22 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 23 | Repeated press | Rapid-click "Save a copy to my chats" as `team-member` | The button greys at the first press: the sidebar gets one new chat | 30 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED for `team-member` | The session is ended for this browser | 30 s |
| 25 | Session ends while idle | Click "Save a copy to my chats" | The sign-in page, or "This copy could not be confirmed. Check your chats before trying again."; no chat is made | 20 s |
| 26 | Session ends while idle | Set up SIGN-IN team-member | The published page again, not the chat list | 30 s |
| 27 | Session ends mid-action | Click "Save a copy to my chats" | "Copying…", or the new chat has opened | 10 s |
| 28 | Session ends mid-action | Set up SESSION-END | At most one copy; a message that begins "A chat was created, but saving" or "This copy could not be confirmed" may show | 30 s |
| 29 | Session ends mid-action | Set up SIGN-IN team-member | At most one copy is in the chats | 30 s |
| 30 | Input limits | Open the link with ten extra letters added at the end | "Shared artifact unavailable"; no raw error | 10 s |
| 31 | Empty | Switch to the owner window | That window is in front | 5 s |
| 32 | Empty | Click "Unpublish" in the three-dot menu of the page's card at `http://localhost:3000/chat/sites` | A question that asks to confirm | 5 s |
| 33 | Empty | Click the button that confirms | The card leaves the list | 10 s |
| 34 | Empty | Reload the link | "Shared artifact unavailable" | 20 s |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 36 | Error | Reload a live link | An error page, or the page as before if the server renders it without a data request; never a blank page. "This artifact could not be rendered. Try again later or return to AGI." is the message when the frame fails | 20 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 38 | Error | Reload | The page | 20 s |
| 39 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 40 | Offline | Click "Save a copy to my chats" | "This copy could not be confirmed. Check your chats before trying again." and no chat is made | 15 s |
| 41 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 42 | Offline | Reload | The page | 20 s |
| 43 | Refresh | Reload | The same page with "Press me" again | 15 s |

### Pass

A visitor saw the page but nothing private, a private link asked for the right account, and copies happened once.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the link without its last ten letters, and which account was signed in.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Unpublish the page at `http://localhost:3000/chat/sites` and delete the chats made by both accounts.

## Flow SHARED-03: Look at live artifacts and the permission questions

Covers: `web:/chat/live-artifacts`, `menu:web/live-artifacts-view`, `menu:web/live-artifact-controls`, `panel:web/artifact-connector-consent`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/live-artifacts`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: No artifact is allowed to read a connected app.
- Anchors: the heading "Live artifacts"; under it "Artifacts that refresh with data from your connected apps."; a tile "New live artifact".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Live artifacts", the line under it, the words "No live artifacts yet. An artifact becomes live when you let it read your connected" and a little more | 15 s |
| 2 | Click "New live artifact" | A new chat whose box begins "Build a live dashboard that reads my connected apps and shows the numbers I track each week:" | 10 s |
| 3 | Open `http://localhost:3000/chat/live-artifacts` in a private window | The sign-in page | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 4 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 5 | Loading | Reload | A spinner ("Loading live artifacts"), never the empty words first | 30 s |
| 6 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 7 | Repeated press | Rapid-click "New live artifact" | One new chat | 10 s |
| 8 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 9 | Session ends while idle | Reload | The sign-in page, or "Your session expired." with "Sign in again" | 20 s |
| 10 | Session ends while idle | Set up SIGN-IN premium | The page "Live artifacts" again | 30 s |
| 11 | Session ends mid-action | Click "New live artifact" | A new chat with the starting words in the message box | 5 s |
| 12 | Session ends mid-action | Type `words` | The typed words stand in the field | 5 s |
| 13 | Session ends mid-action | Set up SESSION-END | The first tab moves to the sign-in page; nothing was sent | 30 s |
| 14 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen; the unsent words are gone | 30 s |
| 15 | Input limits | Not applicable: this page has no field; the message box is checked in chat/composer-new-chat.md. | - | - |
| 16 | Empty | Look at the page with no live artifact | The words "No live artifacts yet." and the tile | 10 s |
| 17 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 18 | Error | Reload | The error page of the site, or "Your live artifacts could not be loaded." or the server's words with "Try again" | 20 s |
| 19 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Error | Click "Try again" | The empty words | 20 s |
| 21 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 22 | Offline | Click "New live artifact" | A new chat or the browser's offline page; nothing is sent | 15 s |
| 23 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 24 | Offline | Open `http://localhost:3000/chat/live-artifacts` | The page | 20 s |
| 25 | Refresh | Reload | The same empty page | 15 s |

### Pass

The page was honest about having nothing live and no permission was granted without a question.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the words under the heading.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here.

## Flow SHARED-04: Needs more than this Mac

Covers: `web:/gallery`, `web:/gallery/[templateId]`, `dialog:web/gallery-client`, `web:/chat/artifacts`, `panel:web/spreadsheet-artifact`, `panel:web/presentation-artifact`, `panel:web/email-artifact`, `panel:web/react-preview`, `panel:web/chart-controls`, `web:/shared-artifact/[token]`, `panel:web/published-artifact-view`, `panel:web/invite-only-artifact`, `panel:web/unavailable-artifact`, `web:/chat/live-artifacts`, `menu:web/live-artifacts-view`, `menu:web/live-artifact-controls`, `panel:web/artifact-connector-consent`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/gallery`, signed in as `premium`, window 1280 by 800.
- State: Needs a model that answers with charts, sheets and slides, and a connected app.
- Anchors: the gallery cards and the page "Live artifacts".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look for a chart with "Chart" and "Table", a sheet with worksheet tabs, an email card with "Copy email as text" ("Copy", "Copied", "Retry", read aloud "Retry copying email as text"), a slide card with "Previous slide", "Next slide", "Go to slide 2", "Toggle fullscreen" and a React preview with "Reload preview", "Maximize", "Minimize" and "View source" | BLOCKED: the test model cannot make a chart, sheet, email, slide or React answer, and no example of these kinds is in the gallery | 3 s |
| 2 | Look at a workspace artifact for "Shared with your workspace" | Run as `team-member` on a page published by `team` with "Everyone in this workspace"; when no workspace is seeded write BLOCKED | 3 s |
| 3 | Look for "Connected apps" and "Refresh data" on the page | BLOCKED: the page uses no connected app, and connections are marked coming soon | 3 s |
| 4 | Look on a live artifact card for "Options for" and its name, then "Open", "Refresh only when I ask", "Refresh when opened", "Stop live updates" | BLOCKED: no connected app can be given on the test stack | 3 s |
| 5 | Look on a live artifact for "Live", "Refresh data", "Live options", "Updated" or "Not refreshed yet" and "Connect" followed by an app and "to refresh" | BLOCKED for the same reason | 3 s |
| 6 | Look for the question before an artifact uses connected apps, with "Allow" and "Don't allow" ("AI permission", "Checking your connected apps", "Not connected. Connect it in Settings, Plugins, Connectors, to use this part of the app.") | BLOCKED for the same reason A published app that uses AI also shows a visitor "Create an account" and "Sign in". | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 7 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 8 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 9 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 10 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 11 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 12 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 13 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 14 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 15 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was either run where the missing service exists, or written as BLOCKED with what is missing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Nothing was made. Close the panel or window you opened.
