# Sites

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The pages people publish from artifacts: the list, one site's settings, who can open it, its saved data and unpublishing. Making the artifact is in `chat/artifacts-panel.md`.

## Covers

- `web:/chat/sites`, `panel:web/sites-page`, `menu:web/site-card`, `dialog:web/site-dialogs`, `panel:web/site-sharing-options`
- `panel:web/site-viewers-editor`, `web:/chat/sites/[token]`, `panel:web/site-detail`, `panel:web/site-settings-tab`, `panel:web/site-data-tab`

## Flow LIBRARY-SITES-01: Publish a page and manage it from the list

Covers: `web:/chat/sites`, `panel:web/sites-page`, `menu:web/site-card`, `dialog:web/site-dialogs`, `panel:web/site-sharing-options`, `panel:web/site-viewers-editor`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/sites`, signed in as `premium` (Set up SIGN-IN premium), 1280 by 800, gate on Normal.
- State: `premium` has no published site. If publishing is refused because the local stack has no file store, mark steps after "Publish" BLOCKED.
- Anchors: Heading "Sites" with "Your published apps.", a "Refresh sites" button, "Create", a field "Search sites".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | With nothing published: "No sites yet", "Ask AGI to build an app, then publish it from the artifact panel." and "Start a chat" | 15 s |
| 2 | Click "Start a chat" | A new chat | 10 s |
| 3 | Type `QA html` | The words are in the message box | 2 s |
| 4 | Press Return | An answer with a small web page titled "Test page" and its panel or card | 30 s |
| 5 | Click the artifact's card | The panel opens beside the chat with "Publish" | 5 s |
| 6 | Click "Publish" | A question "Create a public link?" with "Publish" | 5 s |
| 7 | Click "Publish" in the question | The page is published and a link shows | 30 s |
| 8 | Open `http://localhost:3000/chat/sites` | One card with the name, a short address and "Visit" | 15 s |
| 9 | Click "Copy link to " the name (the copy icon on the card) | "Link copied" | 3 s |
| 10 | Click "Visit" | The published page opens with "Press me" | 10 s |
| 11 | Close the new tab | The sites list | 3 s |
| 12 | Click the card's "More actions for " the name | A menu "Rename", "Sharing", "Open in chat", "Unpublish" | 3 s |
| 13 | Click "Rename" | A dialog "Rename site" with "Name", "Cancel", "Save" | 3 s |
| 14 | Clear the "Name" field | The field is empty | 2 s |
| 15 | Type `QA site` | The words are in the field | 2 s |
| 16 | Click "Save" | "Saving…", then the card reads "QA site" | 10 s |
| 17 | Click "More actions for QA site" | The menu | 3 s |
| 18 | Click "Sharing" | "Choose who can open “QA site”.", the choices (read aloud "Who can open this site") "Anyone with the link", "Your workspace", "Only people you invite" | 3 s |
| 19 | Look | "Your workspace" may say "Join or create a workspace to share with its members only." | 3 s |
| 20 | Click "Only people you invite" | It is chosen | 2 s |
| 21 | Click "Save" | The dialog closes or shows "Nobody yet. Add each person's sign-in email, then send them the link." | 10 s |
| 22 | Look | The field "Email address to share with" (grey "name@example.com") with "Add"; if the list failed to load, "Retry" | 3 s |
| 23 | Type `abc` in "Email address to share with" | The words are in the field | 2 s |
| 24 | Click "Add" | "Enter a full email address" | 3 s |
| 25 | Clear the field | The field is empty | 2 s |
| 26 | Type `agi-dev-free+clerk_test@example.com` | The address is in the field | 2 s |
| 27 | Click "Add" | "Updating access…", then the address is listed with a button "Stop sharing with " the address | 10 s |
| 28 | Click "Stop sharing with agi-dev-free+clerk_test@example.com" | The list is empty again | 10 s |
| 29 | Press Escape | The dialog closes | 3 s |
| 30 | Click "Search sites" | The cursor is in it | 2 s |
| 31 | Type `zzz` | "No sites on this page match your search." | 3 s |
| 32 | Clear the field | The card is back | 3 s |
| 33 | Click "Refresh sites" | The list reloads | 10 s |
| 34 | Look | With many sites the field reads "Search this page" and the buttons "Older" and "Back to newest" move between pages; with one site they are absent | 3 s |
| 35 | Look | A notice card, when one shows, stands in its own strip under the header and pushes the page down; it covers neither the heading nor "Refresh sites". With none shown write "no notice" | 3 s |
| 36 | Set up PHONE-WIDTH | The heading, "Search sites" and the card fit 390 wide with no sideways scrolling | 5 s |
| 37 | Resize the window to 1280 by 800 | The wide layout is back | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 38 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 39 | Loading | Reload | A turning ring with "Loading your sites…", never "Ask AGI to build an app" before the answer | 60 s |
| 40 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Repeated press | Click "More actions for QA site" | The menu | 3 s |
| 42 | Repeated press | Click "Rename" | The dialog | 3 s |
| 43 | Repeated press | Rapid-click "Save" | One save, one request on the gate's page | 10 s |
| 44 | Session ends while idle | Set up SESSION-REVOKED | The list still shows | 5 s |
| 45 | Session ends while idle | Click "Refresh sites" | The sign-in page or "Your sites could not be loaded." | 10 s |
| 46 | Session ends while idle | Set up SIGN-IN premium | Back at Sites with "QA site" | 30 s |
| 47 | Session ends mid-action | Click "More actions for QA site" | The menu | 3 s |
| 48 | Session ends mid-action | Click "Rename" | The dialog | 3 s |
| 49 | Session ends mid-action | Type ` two` | The words are added | 2 s |
| 50 | Session ends mid-action | Set up SESSION-REVOKED | The dialog stays | 5 s |
| 51 | Session ends mid-action | Click "Save" | "Failed to rename this site" or the sign-in page; the name is not changed | 10 s |
| 52 | Session ends mid-action | Set up SIGN-IN premium | The list shows "QA site" | 30 s |
| 53 | Input limits | Click "More actions for QA site" | The menu | 3 s |
| 54 | Input limits | Click "Rename" | The dialog | 3 s |
| 55 | Input limits | Clear the "Name" field | "Save" is greyed or refuses | 2 s |
| 56 | Input limits | Type `<b>😀 سلام` | The characters stand as typed; the field takes at most 300 | 2 s |
| 57 | Input limits | Click "Cancel" | The name is unchanged | 3 s |
| 58 | Empty | Look | The empty state is checked at the start of this flow and again after unpublishing | 3 s |
| 59 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 60 | Error | Reload | "Your sites could not be loaded." with "Try again" | 20 s |
| 61 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 62 | Error | Click "Try again" | The card is back | 15 s |
| 63 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 64 | Offline | Click "Refresh sites" | "Your sites could not be loaded." | 10 s |
| 65 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 66 | Refresh | Reload | "QA site" with the name you gave | 20 s |

### Pass

A published page is listed, renamed and shared with a named person, and every refusal keeps the old state.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Leave "QA site" for the next flow.

## Flow LIBRARY-SITES-02: Open one site, restore a version, clear data and unpublish

Covers: `web:/chat/sites/[token]`, `panel:web/site-detail`, `panel:web/site-settings-tab`, `panel:web/site-data-tab`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/sites`, signed in as `premium`, gate on Normal.
- State: "QA site" of LIBRARY-SITES-01 exists.
- Anchors: The card "QA site".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "QA site" | Its page with "Sites" above, "Copy link", "Visit", "Edit in chat", tabs "Settings" and "Data" | 10 s |
| 2 | Click "Copy link" | "Link copied" | 3 s |
| 3 | Click "Visit" | The published page in a new tab | 10 s |
| 4 | Close the new tab | The site page | 3 s |
| 5 | Click "Edit in chat" | The chat that made it | 10 s |
| 6 | Go back | The site page | 10 s |
| 7 | Look | "Settings" shows "Name", "Shown on the site and in your list of sites.", "Site name", "Sharing" with "Changing this keeps the same link.", "Versions" with "Each publish is kept. Restoring one republishes it as the newest.", "URL" with "Links you already shared keep working.", "Unpublish" | 5 s |
| 8 | Look | "Loading versions…" first, then the versions; a "Restore" button only on an older one | 10 s |
| 9 | Click "Restore" on an older version if there is one | "Restoring…", then "Version 1 is live again"; with one version write BLOCKED | 20 s |
| 10 | Click the "Data" tab | "Loading this site’s data…", then "Only apps built as HTML or React can save data between visits." or "Nothing shared yet." or a table with "Key", "Value", "Size", "Updated" | 10 s |
| 11 | Look | "Clear shared data" shows only when the site has saved data; then it asks "Clear shared data?" and says every visitor loses it. Without data write BLOCKED | 5 s |
| 12 | Click the "Settings" tab | The settings | 3 s |
| 13 | Click "Unpublish site" | "Unpublish “QA site”?" saying the link stops working for everyone and saved data is deleted, "Unpublish" | 5 s |
| 14 | Press Escape | Nothing changes | 3 s |
| 15 | Click "Unpublish site" | The question again | 5 s |
| 16 | Click "Unpublish" | "Unpublished “QA site”. The link no longer works." and the list without it | 15 s |
| 17 | Open the link you copied before | A not-found or no-longer-shared page | 10 s |
| 18 | Open `http://localhost:3000/chat/sites/no-such-site` | "It may have been unpublished, or it belongs to a different account." with "Try again" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 20 | Loading | Reload | A turning ring with "Loading site…", never the "unpublished" words before the answer | 60 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Repeated press | Look | Publish a new page as in LIBRARY-SITES-01, name it "QA site" and open it from the list; its page shows | 120 s |
| 23 | Repeated press | Rapid-click "Unpublish site" | One question, not several | 5 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | The question and page stay | 5 s |
| 25 | Session ends while idle | Click "Unpublish" | "Failed to unpublish this site" or the sign-in page | 10 s |
| 26 | Session ends while idle | Set up SIGN-IN premium | The site still exists | 30 s |
| 27 | Session ends mid-action | Click "QA site" in the list | Its page | 10 s |
| 28 | Session ends mid-action | Type ` draft` at the end of "Site name" | The words are in the field | 2 s |
| 29 | Session ends mid-action | Set up SESSION-REVOKED | The words stay | 5 s |
| 30 | Session ends mid-action | Click "Save" | "Failed to rename this site" or the sign-in page | 10 s |
| 31 | Session ends mid-action | Set up SIGN-IN premium | The old name stands | 30 s |
| 32 | Input limits | Look | "Site name" takes at most 300 characters | 2 s |
| 33 | Empty | Look | A site with no saved data says so on the "Data" tab | 3 s |
| 34 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 35 | Error | Reload | "This site could not be loaded." with "Try again" | 20 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 37 | Error | Click "Try again" | The site page | 15 s |
| 38 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 39 | Offline | Click the "Data" tab | "This site's data could not be loaded." or the loaded data. Write which | 10 s |
| 40 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 41 | Refresh | Reload | The settings tab with the saved name | 15 s |

### Pass

The site's buttons work, unpublishing asks first, stops the link and removes it from the list.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Unpublish every "QA site".
2. Delete the chats you made and run `pnpm dev:accounts reset premium`.
