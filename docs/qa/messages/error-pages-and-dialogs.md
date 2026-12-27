# Error pages, the confirm question, not found and shared pieces

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The pieces every screen shares: the page that does not exist, the crash pages, the question asked before an action that cannot be undone, the covers over an account that is being logged out, a success panel and the field that turns words into chips.

## Covers

- `panel:web/frame-root-error`
- `panel:web/frame-root-global-error`
- `panel:web/section-error-boundary`
- `panel:web/on-demand`
- `dialog:web/confirm-action`
- `dialog:web/idle-account-cover`
- `panel:web/success-state`
- `panel:web/chip-input`

## Flow MSG-ERROR-01: A page that does not exist and the crash pages

Covers: `panel:web/frame-root-error`, `panel:web/frame-root-global-error`, `panel:web/section-error-boundary`, `panel:web/on-demand`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/qa-no-such-page` in a new private window, window 1280 by 800, gate on Normal.
- State: nothing is needed. A crash cannot be forced from the screen, so the crash-page steps are a description to check if one happens.
- Anchors: "That page is not here." with a box to type in.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/qa-no-such-page` | "That page is not here." with "The address does not match a page on this site. It may have moved, or the link may have been mistyped. Look for it below, or start a chat with what you type." | 20 s |
| 2 | Look | A drawn window with an address line reading "agiworkforce.com/qa-no-such-page" (a picture, not the address you are on), the box "Find a page or ask a question", an arrow ("Ask in chat"), and at the side "Go to the home page", "Features", "AI models", "Pricing", "Docs", "Help" and "Contact us" | 5 s |
| 3 | Type `pricing` in the box | A list under the box with pages such as "Pricing" and, last, "Ask in chat" with your word | 10 s |
| 4 | Press Return | The first page of the list opens; it is not the same "not here" page | 20 s |
| 5 | Go back | "That page is not here." | 10 s |
| 6 | Look | A crashed page shows a heading, a sentence, "Try again", "Go to chat" or "Go home", "Sign in" when sign-in is the problem, "Reference for support:" or "Error ID:" with a code when there is one, and "If this keeps happening, contact support." Flow MSG-SHARED-01 has one way to reach it | 3 s |
| 7 | Look | A crashed part of a page shows the section's name with "didn't load" or "Something went wrong", "This section hit an error. Try again." and "Try Again"; a small one says "failed to load" with a turning-arrow button ("Retry loading this section"). On the development server also "Error details (development only)". It cannot be forced: BLOCKED A part whose code could not be fetched says "This part didn't load. Check your connection and try again." in its own place with "Try again", and loads by itself when the connection comes back | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 30 s |
| 9 | Loading | Reload | The page arrives whole | 30 s |
| 10 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 11 | Repeated press | Rapid-click the site's logo at the top left | One home page | 15 s |
| 12 | Session ends while idle | Set up SESSION-REVOKED signed in as `free` (Set up SIGN-IN free) | The first browser still shows its page | 60 s |
| 13 | Session ends while idle | Reload the missing page | "That page is not here.", with no account details | 60 s |
| 14 | Session ends mid-action | Type `half` in the box | Dots in the password field, one for each character | 2 s |
| 15 | Session ends mid-action | Set up SESSION-END | The page does not change by itself | 30 s |
| 16 | Input limits | Open `http://localhost:3000/<b>سلام😀` | "That page is not here."; the address is not shown as formatting | 20 s |
| 17 | Empty | Set up SIGN-IN free | The chat page | 60 s |
| 18 | Empty | Open `http://localhost:3000/chat/qa-no-such-chat` | A new chat with a message "This conversation is unavailable. It may have been deleted." | 20 s |
| 19 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 20 s |
| 20 | Error | Open `http://localhost:3000/qa-no-such-page` | "That page is not here." as before: with server errors the gate still lets pages load | 20 s |
| 21 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 20 s |
| 22 | Error | Reload | "That page is not here." | 20 s |
| 23 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 10 s |
| 24 | Offline | Reload | The browser's "no internet" page | 10 s |
| 25 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 20 s |
| 26 | Offline | Reload | The page | 20 s |
| 27 | Refresh | Reload | The same page | 20 s |

### Pass

A wrong address said so and offered a way on, and no error page showed code or another person's data.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the address and any reference code.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow MSG-CONFIRM-01: The question before an action that cannot be undone

Covers: `dialog:web/confirm-action`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `free` (Set up SIGN-IN free), window 1280 by 800, gate on Normal.
- State: one chat you made with `QA short`.
- Anchors: the chat in the sidebar; a dialog with a title, one sentence, "Cancel" and a red button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Right-click your "Test chat" in the sidebar | A menu with "Delete" | 2 s |
| 2 | Click "Delete" | A dialog "Delete chat?", words that your chat and its messages "move to Recently deleted in Settings, where you can restore them for 30 days", "Cancel" and a red "Delete chat" | 5 s |
| 3 | Press Escape | The dialog closes; the chat stays | 3 s |
| 4 | Right-click your "Test chat" | "Delete" is in the menu | 2 s |
| 5 | Click "Delete" | The same dialog | 3 s |
| 6 | Click "Cancel" | The dialog closes; the chat stays | 3 s |
| 7 | Right-click your "Test chat" | "Delete" is in the menu | 2 s |
| 8 | Click "Delete" | The same dialog | 3 s |
| 9 | Click "Delete chat" | "Working…" may show on the button, then the dialog closes and the chat is gone from the sidebar | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Type `QA short` in a new chat | The words are in the box | 2 s |
| 11 | Loading | Press Return | The chat appears in the sidebar | 20 s |
| 12 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 13 | Loading | Right-click a "Test chat" in the sidebar | "Delete" is in the menu | 2 s |
| 14 | Loading | Click "Delete" | The dialog "Delete chat?" | 5 s |
| 15 | Loading | Click "Delete chat" | The button reads "Working…" and "Cancel" is greyed out for at least 5 seconds, then the dialog closes | 40 s |
| 16 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 17 | Repeated press | Rapid-click "Delete chat" on another chat's question | One deletion; the gate counts one | 20 s |
| 18 | Session ends while idle | Set up SESSION-REVOKED with the dialog open | The dialog is still open | 40 s |
| 19 | Session ends while idle | Wait 90 seconds | The dialog is on screen | 95 s |
| 20 | Session ends while idle | Click "Delete chat" | "Could not delete this conversation" or the sign-in page; after signing in the chat is still there | 40 s |
| 21 | Session ends mid-action | Set up SIGN-IN free | The chat page | 40 s |
| 22 | Session ends mid-action | Right-click a "Test chat" in the sidebar | "Delete" is in the menu | 2 s |
| 23 | Session ends mid-action | Click "Delete" | The dialog "Delete chat?" | 5 s |
| 24 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 40 s |
| 25 | Session ends mid-action | Click "Delete chat" | "Could not delete this conversation" or the sign-in page; after signing in the chat is still there | 40 s |
| 26 | Input limits | Click outside the dialog | The dialog stays open; nothing happens | 3 s |
| 27 | Empty | Look | A new chat with no message has no row in the sidebar, so there is nothing to ask about. A question that names no button of its own shows "Confirm" | 3 s |
| 28 | Error | Set up GATE-FAILING with the dialog open | The gate's page says "Network gate: Server errors" | 3 s |
| 29 | Error | Click "Delete chat" | The dialog closes, a message "Could not delete this conversation" shows and the chat stays | 30 s |
| 30 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 31 | Error | Right-click a "Test chat" in the sidebar | "Delete" is in the menu | 2 s |
| 32 | Error | Click "Delete" | The dialog "Delete chat?" | 5 s |
| 33 | Error | Click "Delete chat" | The chat is gone | 20 s |
| 34 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 35 | Offline | Click "Delete chat" on the question of another chat | The dialog closes, a message "Could not delete this conversation" shows and the chat stays | 20 s |
| 36 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 37 | Offline | Right-click a "Test chat" in the sidebar | "Delete" is in the menu | 2 s |
| 38 | Offline | Click "Delete" | The dialog "Delete chat?" | 5 s |
| 39 | Offline | Click "Delete chat" | The chat is gone | 20 s |
| 40 | Refresh | Reload with the dialog open | No dialog; the chat is still there | 20 s |

### Pass

Nothing was deleted without pressing the red button, and one press deleted once.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the dialog's title and button words.

### Reset

1. Delete the chats you made, set up GATE-NORMAL and BROWSER-ONLINE, `pnpm dev:accounts reset free`.

## Flow MSG-IDLE-01: The cover after the inactivity limit

Covers: `dialog:web/idle-account-cover`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `free` (Set up SIGN-IN free), window 1280 by 800, gate on Normal.
- State: one chat you made with `QA short`, open on the screen, and "Sign out after inactivity" at 15 minutes (SESSION-IDLE names the clicks).
- Anchors: the chat's words; later a plain page with one box, a title and one button, and nothing of the account behind it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `keep these words` in the message box without sending | The words are in the box | 2 s |
| 2 | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 3 | Wait 960 seconds without touching the mouse or the keyboard | After 13 minutes a warning; after 15 the whole page is covered: "We could not log you out yet", "your account is hidden until you are logged out" and "Retry". No chat, name or word of yours shows | 965 s |
| 4 | Hover over the middle of the page | The cover stays | 5 s |
| 5 | Press Escape | The cover stays | 3 s |
| 6 | Press Command K | The cover stays and no search opens | 3 s |
| 7 | Click beside the box | The cover stays | 3 s |
| 8 | Click "Retry" | The cover stays and says the same again | 15 s |
| 9 | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 10 | Wait 45 seconds without pressing anything | The page leaves by itself, and "Signed out due to inactivity" stays until you close it | 50 s |
| 11 | Open `http://localhost:3000/chat` | The sign-in page, or the chat for visitors without your name and chats | 20 s |

### Edge cases

Each case starts signed in, with the chat open and the limit at 15 minutes.

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 13 | Loading | Wait 960 seconds without touching anything | "Logging you out" covers the page, up to a minute, then the page leaves. On the next page "Signed out due to inactivity. Anything you had not sent stays on this device for 7 days, or until another account signs in here.", without the second sentence when nothing was unsent. It is there again after a reload, and on `/login`, until you close it | 1020 s |
| 14 | Empty | Look | The cover holds nothing of the account, so it has no empty state | 3 s |
| 15 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 16 | Error | Wait 960 seconds without touching anything | The log out works without our server: the page leaves and "Signed out due to inactivity" shows | 965 s |
| 17 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 18 | Offline | Wait 960 seconds without touching anything | The cover with "Retry" | 965 s |
| 19 | Repeated press | Rapid-click "Retry" | One cover, no second message | 15 s |
| 20 | Input limits | Press Tab ten times | The focus stays on "Retry" | 5 s |
| 21 | Refresh | Reload the page | Chrome's own page for no connection | 10 s |
| 22 | Refresh | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 23 | Refresh | Reload the page | You are signed out; your chats do not show at any moment | 45 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED while the cover shows | The cover stays, or the page leaves; the account never shows again | 100 s |
| 25 | Session ends mid-action | Click "Retry" | The page leaves; the account never shows again | 45 s |
| 26 | Session ends while idle | Set up SIGN-IN free | The chat page, with the limit still at 15 minutes | 60 s |
| 27 | Session ends while idle | Set up SECOND-TAB | The chat in a second tab | 20 s |
| 28 | Session ends while idle | Wait 960 seconds without touching anything | The home page, with "Signed out due to inactivity." | 1020 s |
| 29 | Session ends while idle | Switch to the first tab | The same page and the same message | 10 s |
| 30 | Session ends while idle | Set up SIGN-IN premium in this tab | The chat page, without the message | 60 s |
| 31 | Session ends while idle | Switch to the second tab | The message is gone there too | 10 s |
| 32 | Session ends while idle | Reload the second tab | The chat page of `premium` | 20 s |
| 33 | Session ends while idle | Click "Log out" in the account menu of the first tab at once | The first tab shows the home page | 30 s |
| 34 | Session ends while idle | Switch to the second tab | Signed out too, and "Signed out due to inactivity." does not show | 30 s |

### Pass

From the moment the limit was up nothing of the account could be read or used, and it was signed out as soon as the connection allowed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Say whether any chat text could be read.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, sign in as `free`, set "Sign out after inactivity" back to "Never", then `pnpm dev:accounts reset free`.

## Flow MSG-LOGOUT-01: The cover while a log out takes long

Covers: `dialog:web/idle-account-cover`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: one chat you made with `QA short`, with a model that Free does not include, open in two tabs of the same window.
- Anchors: the chat's words; later a plain page with one box, a title and a turning ring, and nothing of the account behind it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `keep these words` in the message box without sending | The words are in the box | 2 s |
| 2 | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 3 | Click the account button at the bottom of the sidebar | The menu with "Log out" is open | 3 s |
| 4 | Click "Log out" | "We could not log you out. Check your connection and try again." The chat and your words stand as they were, and no cover shows | 20 s |
| 5 | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 6 | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 7 | Click "Retry" in that message | "Logging you out…" while the chat still shows, then the whole page is covered by "Logging you out". From then on no chat, name or word of yours shows, also not in the title of the tab, and at no moment "is not available on your plan" or "Upgrade" | 15 s |
| 8 | Wait 60 seconds without pressing anything | The home page, signed out | 65 s |
| 9 | Look at the second tab | "You are logged out" from the moment the first tab was covered until the sign-in page is there, never an empty white page and never "Your session ended. Sign in again to continue." | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Look at your notes of steps 7 and 8 | The cover stood until the home page was there | 2 s |
| 11 | Empty | Look at your notes of step 7 | The cover held nothing of the account, so it has no empty state | 2 s |
| 12 | Offline | Look at your notes of step 4 | Without a connection nothing was covered and nothing was lost | 2 s |
| 13 | Refresh | Press Back in the first tab | A sign-in page; nothing of the account shows at any moment | 60 s |
| 14 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 15 | Error | Set up SIGN-IN premium | A signed-in page | 20 s |
| 16 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 17 | Error | Click the account button | The menu with "Log out" is open | 3 s |
| 18 | Error | Click "Log out" | The log out works without our server, and the account does not show again | 60 s |
| 19 | Input limits | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 20 | Input limits | Set up SIGN-IN premium | A signed-in page | 20 s |
| 21 | Input limits | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 22 | Repeated press | Click the account button | The menu with "Log out" is open | 3 s |
| 23 | Repeated press | Rapid-click "Log out" | One "Logging you out…" about a second after the press, then one cover | 15 s |
| 24 | Input limits | Press Command K | The cover stays and no search opens | 3 s |
| 25 | Input limits | Press Escape | The cover stays until the home page is there | 60 s |
| 26 | Session ends while idle | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 27 | Session ends while idle | Set up SIGN-IN premium | A signed-in page | 20 s |
| 28 | Session ends while idle | Open your chat in five tabs, and `http://localhost:3000/` and `http://localhost:3000/agi-work` in two more | The chat shows in the five, a new chat in the two | 30 s |
| 29 | Session ends mid-action | Type `half a thought` in the message box of the last tab | The words are in the box | 2 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | Every tab is on a sign-in page with "Your session ended. Sign in again to continue.", the two short addresses too; none stays on grey shapes, and the words do not show again | 100 s |
| 31 | Repeated press | Set up SIGN-IN premium | A signed-in page | 20 s |
| 32 | Repeated press | Open `http://localhost:3000/` in two tabs | A new chat in both | 20 s |
| 33 | Repeated press | Click the account button in the first tab | The menu with "Log out" is open | 3 s |
| 34 | Repeated press | Click "Log out" | The home page for visitors. In the next 60 seconds "Logging you out…" does not show on it | 65 s |
| 35 | Refresh | Look at the second tab | The home page for visitors too, without "Your session ended. Sign in again to continue." | 5 s |

### Pass

Once the session was over nothing of the account could be read in any tab, every tab moved by itself, and a log out that failed changed nothing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Say whether any chat text could be read after the session was over.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the extra tabs, delete the chats you made, then `pnpm dev:accounts reset premium`.

## Flow MSG-SHARED-01: The success panel and the chip field

Covers: `panel:web/success-state`, `panel:web/chip-input`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/beta` in a new private window, window 1280 by 800, gate on Normal.
- State: use a made-up address at `example.com`. The chip field is in the workspace console and needs account `team`.
- Anchors: a form with "Your name", "Email", "What best describes your work?", "Which would you use?" and "Apply to test".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/beta` | The application form | 20 s |
| 2 | Type `QA Tester` in "Your name" and `qa-beta@example.com` in "Email" | The words stand in the field | 2 s |
| 3 | Press Return | Under the form in red "Choose the closest description of your work." Nothing was sent | 5 s |
| 4 | Choose "Software engineering" in "What best describes your work?" | It is shown in the list box | 2 s |
| 5 | Click "Web" under "Which would you use?" | "Web" is selected | 3 s |
| 6 | Click "Desktop app" | "Web" and "Desktop app" are both selected | 3 s |
| 7 | Click "Apply to test" | "Sending…", then a panel "Application received." with "One application per email address: submitting again updates this one. If you are picked we email the address you gave us." | 30 s |
| 8 | Set up SIGN-IN team in a new window | The chat page | 60 s |
| 9 | Open `http://localhost:3000/workspace/connectors` | "MCP server hosts" with "Press Enter or type a comma to add a host." and the field with the grey words "mcp.example.com" | 60 s |
| 10 | Type `mcp.example.com` | The words stand in the field | 2 s |
| 11 | Press Return | A chip "mcp.example.com" with a cross, read aloud as "Remove mcp.example.com from approved hosts" | 5 s |
| 12 | Click the cross on the chip | The chip is gone. Do not save the policy | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 14 | Loading | Open `http://localhost:3000/beta` | The form after a wait of at least 5 seconds | 40 s |
| 15 | Loading | Type `QA Slow` in "Your name" | The words stand in the field | 2 s |
| 16 | Loading | Type `qa-slow@example.com` in "Email" | The words stand in the field | 2 s |
| 17 | Loading | Choose "Other" in "What best describes your work?" | "Other" is shown | 2 s |
| 18 | Loading | Click "Web" | "Web" is selected | 2 s |
| 19 | Loading | Click "Apply to test" | "Sending…" with the button greyed out | 40 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 21 | Repeated press | Rapid-click "Apply to test" on a form you filled again | One panel "Application received."; the gate counts one request to `/api/beta/apply` | 30 s |
| 22 | Session ends while idle | Look | The form needs no account | 3 s |
| 23 | Session ends mid-action | Set up SESSION-END with the form half filled | The second tab is signed out | 30 s |
| 24 | Session ends mid-action | Click "Apply to test" | "Application received.": the form needs no account | 30 s |
| 25 | Input limits | Open `http://localhost:3000/beta` | The empty form | 20 s |
| 26 | Input limits | Click "Apply to test" | "Tell us what to call you." | 5 s |
| 27 | Input limits | Type `QA` in "Your name" | The words stand in the field | 2 s |
| 28 | Input limits | Click "Apply to test" | "Enter an email address we can reply to." | 5 s |
| 29 | Input limits | Type `qa-empty@example.com` in "Email" | The words stand in the field | 2 s |
| 30 | Input limits | Click "Apply to test" | "Choose the closest description of your work." | 5 s |
| 31 | Input limits | Choose "Other" in "What best describes your work?" | "Other" is shown | 2 s |
| 32 | Input limits | Click "Apply to test" | "Pick at least one surface you would test." | 5 s |
| 33 | Input limits | Type `<b>` in "MCP server host" in the team window | The words stand in the field | 2 s |
| 34 | Input limits | Press Return | "<b> was not added. Enter a host name, such as mcp.example.com or *.example.com." with the text kept in the field | 5 s |
| 35 | Input limits | Clear the field | The field is empty | 2 s |
| 36 | Input limits | Type `mcp.example.com,mcp.example.com,` | One chip "mcp.example.com" and an empty field | 5 s |
| 37 | Empty | Click the cross on that chip | No chips; the grey words "mcp.example.com" are back and above them "No host restriction." | 3 s |
| 38 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 39 | Error | Open `http://localhost:3000/beta` and fill the form as in the loading steps | The filled form | 40 s |
| 40 | Error | Click "Apply to test" | In red "Your application was not recorded, so nothing was stored." The fields stay | 30 s |
| 41 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 42 | Error | Click "Apply to test" | "Application received." | 30 s |
| 43 | Error | Open `http://localhost:3000/beta` and fill the form again | The filled form | 30 s |
| 44 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 3 s |
| 45 | Error | Click "Apply to test" | The form is replaced by a whole error page with "Try again" and "If this keeps happening, contact support." Write its heading and take a screenshot | 30 s |
| 46 | Error | Click "Try again" | The form again, or the same error page. Write which | 20 s |
| 47 | Error | Look | "Too many applications from this network. Try again later." needs more sends than the rate limit scale of the README allows: BLOCKED | 3 s |
| 48 | Offline | Set up BROWSER-OFFLINE on a filled form | Chrome's Network panel says "Offline" | 5 s |
| 49 | Offline | Click "Apply to test" | In red "Your application was not recorded, so nothing was stored." The fields stay | 20 s |
| 50 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 51 | Offline | Click "Apply to test" | "Application received." | 30 s |
| 52 | Refresh | Reload | An empty form; nothing sent again | 20 s |

### Pass

One application was recorded for one address, and a chip was added and removed exactly as typed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the field and the words.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the windows without saving the policy.
