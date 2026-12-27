# Share a chat, open a shared chat, continue it and revoke it

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The share dialog, the public read-only page, continuing a shared chat in your own account and the header of a chat that continues an earlier one. Workspaces are in the sidebar file; published artifacts have their own file.

## Covers

- `dialog:web/share-conversation`
- `web:/share/[token]`
- `panel:web/shared-session-viewer`
- `panel:web/expired-share-banner`
- `web:/chat/from-share/[token]`
- `panel:web/continue-shared-session`
- `panel:web/continued-from-header`

## Flow CHAT-SHARE-01: Make a link, change it and revoke it

Covers: `dialog:web/share-conversation`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat where you sent `QA short` and saw the answer, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: the chat was never shared. A text editor is open.
- Anchors: the button "Share" with its icon at the top right of the chat.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Share", top right | A dialog "Share chat": "Shares a read-only copy of the chat as it is now. Later messages aren’t added.", "Link expires after" with "1 day", "7 days" (chosen, "Recommended") and "30 days", "Anyone with the link can read the snapshot without signing in.", "Cancel" and "Create public link, 7 days" | 5 s |
| 2 | Click "1 day" | The button reads "Create public link, 1 day" | 2 s |
| 3 | Click "Create public link, 1 day" | "Creating…", then "Public link ready", "Anyone with this link can read this 2-message snapshot until" a time tomorrow and "Messages added after it was shared stay private until you update the link, which keeps the same address.", a box with the link, "Copy", "The link does not require sign-in. Remove secrets, personal data, and private files before sharing it.", "Revoke share", "Update link", "Done" | 15 s |
| 4 | Click "Copy" | The button reads "Copied" for two seconds and a toast says "Link copied" | 3 s |
| 5 | Click in the text editor | The text cursor is in it | 3 s |
| 6 | Press Command V | An address that starts `http://localhost:3000/share/` | 3 s |
| 7 | Switch to the browser | The dialog is still open | 3 s |
| 8 | Click "Done" | The dialog closes | 3 s |
| 9 | Click the message box | The cursor blinks in it | 2 s |
| 10 | Type `QA echo later` | The words are in the box | 2 s |
| 11 | Press Return | The answer "later" | 15 s |
| 12 | Click "Share" | A ring "Checking whether this chat is already shared", then "Public link ready" with the same link, still "2-message snapshot", and "Messages added after it was shared stay private until you update the link, which keeps the same address." | 10 s |
| 13 | Click "Update link" | A question "Update the shared link?": "Anyone with the link will see this chat as it is now, including 2 messages added since it was shared. The snapshot it shows today is replaced and cannot be restored." | 3 s |
| 14 | Click "Update link" in the question | A toast "Link updated" and the dialog says "4-message snapshot" | 15 s |
| 15 | Click "Revoke share" | A question "Revoke this share?": "Anyone holding the link loses access immediately. A new link can be created, but it will be a different URL, the old one stays dead." | 3 s |
| 16 | Press Escape | Only the question closes; the link is still there | 3 s |
| 17 | Click "Revoke share" | The same question | 3 s |
| 18 | Click "Revoke share" in the question | The dialog is "Share chat" again with the three expiry choices and no link | 10 s |
| 19 | Click "Cancel" | The dialog closes | 3 s |
| 20 | Set up SIGN-IN team in a second private window | The chat page of the workspace owner | 20 s |
| 21 | Type `QA short` | The words are in the box | 3 s |
| 22 | Press Return | "Short answer from the test model." | 15 s |
| 23 | Click "Share" | The dialog with one more field, "Who can open this", set to "Anyone with the link" | 10 s |
| 24 | Choose "Everyone in this workspace (2)" in "Who can open this" | "Only members of your workspace can open the link, and only while signed in. Nobody else can, link or not." and the button "Share with workspace, 7 days" | 3 s |
| 25 | Click "Share with workspace, 7 days" | "Shared with your workspace", "Everyone in your workspace can read this 2-message snapshot until" a time, "Nobody else can, link or not." and "The link now refuses everyone outside your workspace. Your 2 members can open it while signed in, until it expires." | 15 s |
| 26 | Choose "Anyone with the link" in "Who can open this" | A question "Make this readable by anyone with the link?" with "Open the link" | 3 s |
| 27 | Click "Open the link" | A toast "Anyone with the link can open this now" and the title "Public link ready" | 10 s |
| 28 | Click "Revoke share" | The question "Revoke this share?" | 3 s |
| 29 | Click "Revoke share" in the question | The dialog is "Share chat" again | 10 s |
| 30 | Close the second private window | The `premium` window is in front | 3 s |

With two or more live links the words become "Update all links" and "Revoke all links". A temporary chat has no "Share" button.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 32 | Loading | Click "Share" | A ring "Checking whether this chat is already shared" with "Create public link, 1 day" greyed out, then after about 5 seconds the expiry choices. The number of days is the one last chosen | 30 s |
| 33 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 34 | Repeated press | Click "7 days" | The button reads "Create public link, 7 days" | 2 s |
| 35 | Repeated press | Rapid-click "Create public link, 7 days" | One link is shown; the gate's page counts one "POST /api/share" | 20 s |
| 36 | Input limits | Click the link box | The cursor can select the link; typing does not change it | 3 s |
| 37 | Session ends while idle | Set up SESSION-REVOKED | The dialog is still there | 10 s |
| 38 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 39 | Session ends while idle | Click "Update link" | The question opens, or the page has already asked you to sign in. Write which | 10 s |
| 40 | Session ends while idle | Click "Update link" in the question | "Your session has expired. Sign in again to continue." with "Cancel" and "Sign in again" in place of the link, or a sign-in page. Write which | 20 s |
| 41 | Session ends while idle | Set up SIGN-IN premium | The account button at the bottom left shows the account | 20 s |
| 42 | Session ends mid-action | Open the same chat from the sidebar | The chat with its four messages | 15 s |
| 43 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 44 | Session ends mid-action | Click "Share" | No link is shown: "Your session has expired. Sign in again to continue." with "Sign in again", a sign-in page, or "Sharing is unavailable until your account and workspace are ready. Close this dialog and try again." Write which | 20 s |
| 45 | Empty | Set up SIGN-IN premium | A new chat page | 20 s |
| 46 | Empty | Look | A chat with no message has no "Share" button | 3 s |
| 47 | Error | Open the chat from the sidebar | The chat with "Share" at the top right | 15 s |
| 48 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 49 | Error | Click "Share" | "Chat links", "Some older links may not be shown. Their access could not be confirmed.", "Could not check whether this chat already has a shared link.", "Revoke every link" and the create button | 15 s |
| 50 | Error | Press Escape | The dialog closes | 3 s |
| 51 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 52 | Error | Click "Share" | "Public link ready" with the link of step 35 | 10 s |
| 53 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 54 | Offline | Click "Update link" | The question opens | 3 s |
| 55 | Offline | Click "Update link" in the question | "Could not reach the server." in red; the link stays | 20 s |
| 56 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 57 | Refresh | Reload | The chat, with no dialog | 15 s |
| 58 | Refresh | Click "Share" | "Public link ready" with the same link | 10 s |

### Pass

A link was made once, showed only what was shared until you updated it, and every failure was said in words.

### Fail

Take a screenshot of the dialog, and write the step number, the words on it and the link's last four characters only.

### Reset

1. Set up GATE-NORMAL. Click "Share", "Revoke share", then "Revoke share" in the question.
2. Delete the chats you made as `premium` and `team`, and run `pnpm dev:accounts reset premium` and `pnpm dev:accounts reset team`.

## Flow CHAT-SHARE-02: Open a shared chat and continue it

Covers: `web:/share/[token]`, `panel:web/shared-session-viewer`, `panel:web/expired-share-banner`, `web:/chat/from-share/[token]`, `panel:web/continue-shared-session`, `panel:web/continued-from-header`

First run: to confirm

### Preconditions and visual anchors

- Start: as `premium`, a new chat where you sent `QA code`, shared with "7 days", the link copied. One private window, nobody signed in. Gate on Normal.
- State: keep the `premium` window open on the chat for the revoke step.
- Anchors: the title "Test chat QA code" at the top of the shared page; "Open in AGI" beside it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open the copied link in the private window | A bar "Read-only shared session. Create an account or sign in to start your own.", the title, "2 messages", "Expires in 7 days", "Open in AGI" and both messages. There is no message box | 20 s |
| 2 | Look at the code block | The same three lines, with a copy button | 5 s |
| 3 | Click "Create an account" | The sign-up page | 10 s |
| 4 | Go back | The shared chat | 10 s |
| 5 | Click "Open in AGI" | The sign-up page | 10 s |
| 6 | Go back | The shared chat | 10 s |
| 7 | Click "sign in" | The sign-in page | 10 s |
| 8 | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 9 | Type `agi-dev-free+clerk_test@example.com` | The address is in the field | 3 s |
| 10 | Press Return | A field for the code, or a password field with "Email me a code"; click that and the code field comes | 10 s |
| 11 | Type `424242` | The shared chat again, and the bar now reads only "Read-only shared session." | 30 s |
| 12 | Click "Open in AGI" | The chat's title, "2 messages from a shared chat will be copied into a new chat in your personal workspace.", "Continue in a new chat" and "Cancel" | 15 s |
| 13 | Click "Cancel" | A new chat; nothing was copied, the sidebar has no "Test chat QA code" | 10 s |
| 14 | Go back | The same question page | 15 s |
| 15 | Click "Continue in a new chat" | "Setting up your conversation…", then a chat of your own named "Test chat QA code" with both messages | 30 s |
| 16 | Type `QA short` | The words are in the box | 3 s |
| 17 | Press Return | The answer, in your copy only | 15 s |
| 18 | Open `http://localhost:3000/share/abcdefghijklmnopqrstuvwx` | "Shared conversation unavailable", "This link may have expired, been revoked, or been entered incorrectly. Ask the sender for a new link." and "Open chat" | 15 s |
| 19 | Click "Open chat" | A new chat of the signed-in account | 10 s |
| 20 | Open `http://localhost:3000/chat/from-share/bad` | "This share link is invalid." and "Start a new chat" | 10 s |
| 21 | Click "Start a new chat" | A new chat | 10 s |
| 22 | Open `http://localhost:3000/chat/from-share/abcdefghijklmnopqrstuvwx` | "This shared conversation could not be found." and "Start a new chat" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 24 | Loading | Open the copied link with `/share/` changed to `/chat/from-share/` | "Loading chat", then a ring "Opening the shared chat…" for a moment, then the question with "Continue in a new chat" | 60 s |
| 25 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Repeated press | Reload | The same question | 15 s |
| 27 | Repeated press | Rapid-click "Continue in a new chat" | One new chat in the sidebar, not five; the gate counts one "POST /api/chat/conversations" | 30 s |
| 28 | Session ends while idle | Open the copied link | The read-only page | 15 s |
| 29 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged: it can be read without an account | 10 s |
| 30 | Session ends mid-action | Set up SIGN-IN free | The account button shows the account | 20 s |
| 31 | Session ends mid-action | Open the copied link with `/share/` changed to `/chat/from-share/` | The question with "Continue in a new chat" | 15 s |
| 32 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 33 | Session ends mid-action | Click "Continue in a new chat" | "Could not start a new conversation from this share." with "Try again" and "Start a new chat"; write it if the sign-in page came by itself instead | 30 s |
| 34 | Error | Set up SIGN-IN free | The account button shows the account | 20 s |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 36 | Error | Open the copied link with `/share/` changed to `/chat/from-share/` | "Your workspace could not be confirmed." with "Try again" and "Start a new chat" | 20 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 38 | Error | Click "Try again" | The question with "Continue in a new chat" | 15 s |
| 39 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 2 s |
| 40 | Offline | Click "Continue in a new chat" | "You appear to be offline. Check your connection." with "Try again" | 20 s |
| 41 | Offline | Set up BROWSER-ONLINE | The list says "No throttling"; the error stays until you press "Try again" | 3 s |
| 42 | Offline | Click "Try again" | The question again | 15 s |
| 43 | Input limits | Open the copied link with its last character changed | "Shared conversation unavailable", never another chat | 15 s |
| 44 | Empty | Open `http://localhost:3000/share/` | "That page is not here." with a search field | 15 s |
| 45 | Refresh | Open the copied link | The read-only page | 15 s |
| 46 | Refresh | Switch to the `premium` window | The shared chat | 3 s |
| 47 | Refresh | Click "Share" | "Public link ready" | 10 s |
| 48 | Refresh | Click "Revoke share" | The question "Revoke this share?" | 3 s |
| 49 | Refresh | Click "Revoke share" in the question | "Share chat" with no link | 15 s |
| 50 | Refresh | Switch to the private window | The shared page, not yet reloaded, still shows the chat | 3 s |
| 51 | Refresh | Reload | "Shared conversation unavailable" | 15 s |

### Pass

A reader saw only the shared snapshot, continuing made one private copy, and a wrong or revoked link showed no content.

### Fail

Take a screenshot of the page, and write the step number, the account and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.
2. As `free` delete the copied chats; as `premium` delete the chat; reset both accounts.

## Flow CHAT-SHARE-03: Needs more than this Mac

Covers: `panel:web/continued-from-header`

First run: to confirm

### Preconditions and visual anchors

- Start: a chat that continued a chat which had reached its full length. BLOCKED: the local stack has no such chat and the test model does not fill one.
- Anchors: a line across the top of the transcript.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the top | A line that starts "Continued from" and names the earlier chat as a link, with "Summary" under it | 10 s |
| 2 | Click "Summary" | The summary text the new chat started from opens under it | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 3 | Loading | Reload | The line comes with the transcript | 20 s |
| 4 | Repeated press | Rapid-click "Summary" | The summary opens and closes; nothing else changes | 3 s |
| 5 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 10 s |
| 6 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 7 | Input limits | Look at a very long earlier title | It wraps to more lines and never leaves the column | 3 s |
| 8 | Empty | Look at a chat whose earlier chat you deleted | The line reads "Continued from an earlier chat" with no link | 10 s |
| 9 | Error | Set up GATE-FAILING | The line already on screen stays | 3 s |
| 10 | Offline | Set up GATE-OFFLINE | "Summary" still opens: it is already on the page | 3 s |
| 11 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 12 | Refresh | Reload | The same line | 20 s |

### Pass

The new chat said where it came from and showed the summary it started with.

### Fail

Take a screenshot of the top of the chat and write the words you saw.

### Reset

1. Set up GATE-NORMAL and delete the chats you made.
