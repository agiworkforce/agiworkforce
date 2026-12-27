# Signing in another app and pairing a phone

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The web pages that let AGI CLI, AGI Desktop, VS Code and the Chrome extension sign in to an account, and the pairing pages for a phone. The screens inside each app are in that app's own files.

## Covers

- `web:/auth/device`
- `panel:web/auth-brand`
- `web:/auth/desktop`
- `web:/auth/desktop/complete`
- `panel:web/auth-submit-button`
- `web:/auth/chrome-extension`
- `web:/pair`
- `web:/pair/[code]`
- `panel:web/pair-body`
- `web:/device-auth`
- `panel:web/product-link-unavailable`
- `panel:web/frame-device-auth-error`
- `panel:web/desktop-sign-in-complete`
- `panel:web/desktop-sign-in-handoff`

## Flow ACCOUNT-DEVICE-01: Approve a device code

Covers: `web:/auth/device`, `panel:web/auth-brand`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/auth/device`, signed in as `free` (Set up SIGN-IN free), window 1280 by 800, gate on Normal.
- State: AGI CLI is built. In a new empty folder run `AGIWORKFORCE_API_BASE=http://localhost:3000 agi login`; it prints a code of the form ABCD-1234 and waits. Without the CLI, the steps that need a real code are BLOCKED. A code lasts 15 minutes.
- Anchors: "Authorize a device", the heading "Connect a device.", "Approving as" with your name, the field "Device code" with "ABCD-1234", and two buttons, "Approve device" and "Decline".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/auth/device` | "Connect a device.", "Confirm the code, signed-in account, and verified requesting app below. Only approve a request you started.", and "Approve device" greyed out | 15 s |
| 2 | Look | "Approving as" with your name and address and the button "Use a different account" (it reads "Switching…" while it works); below, "Using Cloud models?" with "Compare plans", and "Review the Terms of Service and Privacy Policy." | 3 s |
| 3 | Click the field "Device code" | The cursor blinks in it | 2 s |
| 4 | Type the code from the terminal without the dash, in small letters | It becomes capitals with a dash after four | 3 s |
| 5 | Look | "Verifying the requesting app…" and then "Verified requesting app" with "AGI CLI", "This approval grants:" and each granted item with a line of explanation | 15 s |
| 6 | Look | "Approve device" and "Decline" are dark. An account that still has to accept new terms gets a red line and the link "Review current policies" after pressing "Approve device"; no seeded account does | 2 s |
| 7 | Click "Approve device" | "Approving...", then "Device connected." with "Return to the app that opened this page. Sign-in finishes there automatically. You can close this tab." and "Manage linked devices" | 20 s |
| 8 | Switch to Terminal | The CLI says it is signed in | 30 s |
| 9 | Switch to the browser | "Manage linked devices" is on screen | 15 s |
| 10 | Click "Manage linked devices" | The settings open on "Account", where "Linked devices" is; "General" is FAIL | 15 s |
| 11 | Run `agi login` again in the same folder | Terminal is ready for the next command | 30 s |
| 12 | Open `http://localhost:3000/auth/device` | "Connect a device." with an empty "Device code" | 15 s |
| 13 | Type the new code | "Verified requesting app" and "Decline" is dark | 15 s |
| 14 | Click "Decline" | "Declining...", then "Request declined." with "No access was granted. The app that opened this page is told it was declined. You can close this tab." | 30 s |
| 15 | Switch to Terminal | The CLI says the request was declined and is not signed in | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 17 | Loading | Open `http://localhost:3000/auth/device` | After at least 5 seconds "Connect a device." | 30 s |
| 18 | Loading | Type a fresh code | "Verifying the requesting app…" for at least 5 seconds, and the button reads "Verifying request…", greyed out | 30 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 20 | Repeated press | Rapid-click "Approve device" on a page with a fresh verified code | "Device connected." once; the gate counts one approval; the CLI signs in once | 30 s |
| 21 | Session ends while idle | Set up SESSION-REVOKED while the page is open with a verified code | The code stays in the field, and the page has changed to "Sign in before approving this device request." with "Sign in required" greyed out | 75 s |
| 22 | Session ends while idle | Switch to Terminal | The CLI is still waiting and is not signed in | 30 s |
| 23 | Session ends mid-action | Set up SIGN-IN free | The chat page | 30 s |
| 24 | Session ends mid-action | Open `http://localhost:3000/auth/device` | "Connect a device." with "Approving as" | 30 s |
| 25 | Session ends mid-action | Type `AB` in "Device code" | "AB" stands in the field | 2 s |
| 26 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 30 s |
| 27 | Session ends mid-action | Switch to the first tab | The device page is in front | 10 s |
| 28 | Session ends mid-action | Open `http://localhost:3000/auth/device?user_code=ABCD-1234` | "Sign in before approving this device request." with "Sign in" and "Create account", "ABCD-1234" in the field and the button "Sign in required", greyed out | 30 s |
| 29 | Session ends mid-action | Click "Sign in" | The sign-in page "Log in or sign up" | 15 s |
| 30 | Session ends mid-action | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 31 | Session ends mid-action | Type the address of `free` | The address is in the field | 2 s |
| 32 | Session ends mid-action | Press Return | "Check your inbox" | 30 s |
| 33 | Session ends mid-action | Type `424242` | The device page again with "ABCD-1234" filled in and "Approving as", and in red "Code not found or expired. Check the requesting app and try again.", because it is no real code | 60 s |
| 34 | Input limits | Clear "Device code" | The field is empty | 2 s |
| 35 | Input limits | Type `!!<b>سلام😀` | Only "B" stays in the field | 3 s |
| 36 | Input limits | Clear | The field is empty | 2 s |
| 37 | Input limits | Type `abc` | "Approve device" stays greyed out and nothing is looked up | 3 s |
| 38 | Input limits | Clear | The field is empty | 2 s |
| 39 | Input limits | Type `ZZZZZZZZ` | "ZZZZ-ZZZZ" and in red "Code not found or expired. Check the requesting app and try again." | 15 s |
| 40 | Input limits | Clear the field | The field is empty | 2 s |
| 41 | Input limits | Type the code you already approved in step 7 | In red "This device code has already been processed"; after 15 minutes "Code not found or expired. Check the requesting app and try again." | 15 s |
| 42 | Empty | Clear the field | The requesting app box and the message are gone | 3 s |
| 43 | Empty | Click "Use a different account" | "Switching…", then "Logging you out" may cover the whole page for a moment, without your name and address, then the sign-in page | 20 s |
| 44 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 45 | Error | Clear the field | The field is empty | 2 s |
| 46 | Error | Type a fresh code | In red "The network gate answered instead of the server."; "Approve device" greyed out | 30 s |
| 47 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 48 | Error | Clear the field | The field is empty | 2 s |
| 49 | Error | Type the code again | "Verified requesting app" | 30 s |
| 50 | Offline | Set up BROWSER-OFFLINE on a page with a verified code | Chrome's Network panel says "Offline" | 5 s |
| 51 | Offline | Click "Approve device" | In red "You appear to be offline. Check your connection." The verified panel stays | 30 s |
| 52 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 53 | Offline | Click "Approve device" | "Device connected." | 30 s |
| 54 | Refresh | Reload | The form again with an empty "Device code", because the typed code was not in the address; nothing is approved twice | 15 s |

### Pass

Only the account on screen was given to the app that showed the code, Decline gave nothing, and a wrong or used code was refused.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the code, the app name shown and what Terminal says.

### Reset

1. Run `agi logout` in the test folder and remove the device in Settings, Account.
2. Set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ACCOUNT-DEVICE-02: Hand a browser sign-in to AGI Desktop

Covers: `web:/auth/desktop`, `web:/auth/desktop/complete`, `panel:web/auth-submit-button`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/auth/desktop`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: for the steps that open the app, start AGI Desktop against this stack (README). Without it they are BLOCKED.
- Anchors: the site bar with the AGI symbol, one heading and at most one button with links under it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/auth/desktop` | "Start from the desktop app" and "This link is missing part of the sign-in. Open AGI Desktop on your computer and choose Continue in your browser again." | 15 s |
| 2 | Open `http://localhost:3000/auth/desktop?challenge=abc` | The same words: a short value is not accepted | 15 s |
| 3 | Open `http://localhost:3000/auth/desktop/complete` | "Signing you in", then "Sign-in did not finish" with "This sign-in could not be finished here. It only finishes inside AGI Desktop: open the app and choose Continue in your browser again." and "Sign in here instead" | 30 s |
| 4 | Look | There is no button "Continue in your browser": it shows only inside AGI Desktop, where it opens the browser again | 5 s |
| 5 | Click "Sign in here instead" | The chat page, because `free` is signed in | 30 s |
| 6 | Switch to AGI Desktop, signed out | Its signed-out screen is in front | 60 s |
| 7 | Choose to continue in your browser | The browser opens "Open AGI Desktop to finish signing in" with "Allow your browser to open AGI Desktop, then close this tab." and "Preparing your sign-in" | 60 s |
| 8 | Look | The browser asks to open AGI Desktop, or the button "Open AGI Desktop" shows. Allow it | 15 s |
| 9 | Switch to AGI Desktop | It shows the signed-in product | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW and repeat step 7 | "Preparing your sign-in" with a ring for at least 5 seconds | 40 s |
| 11 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 12 | Repeated press | Rapid-click "Open AGI Desktop" | The button turns into "Preparing your sign-in" at the first press, so one request goes. The app signs in once | 30 s |
| 13 | Session ends while idle | Switch to AGI Desktop with the browser signed out, and start the sign-in there | The sign-in page first, then "Open AGI Desktop to finish signing in" | 90 s |
| 14 | Session ends mid-action | Set up SESSION-END while the handover page is open | The second tab is signed out | 30 s |
| 15 | Session ends mid-action | Click "Open AGI Desktop" | The sign-in page, or a red line that says to sign in again; the app is not signed in. "Invalid or missing CSRF token" is FAIL | 30 s |
| 16 | Input limits | Open `http://localhost:3000/auth/desktop?challenge=<b>` | "Start from the desktop app"; nothing from the address is shown | 15 s |
| 17 | Empty | Look | Without a challenge the page offers no button that could sign anything in | 3 s |
| 18 | Error | Set up GATE-FAILING while the handover page is open | The gate's page says "Network gate: Server errors". A page under `/auth/` opened now shows the gate's answer instead of the page | 5 s |
| 19 | Error | Click "Open AGI Desktop" | Under the button in red "The network gate answered instead of the server." | 40 s |
| 20 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 21 | Error | Click "Open AGI Desktop" | The browser asks to open the app | 30 s |
| 22 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 23 | Offline | Click "Open AGI Desktop" | In red "You appear to be offline. Check your connection." Nothing opens | 20 s |
| 24 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 25 | Offline | Click "Open AGI Desktop" | The browser asks to open AGI Desktop | 30 s |
| 26 | Refresh | Reload `http://localhost:3000/auth/desktop/complete` | The same words again: the one-time code is never kept in the address | 20 s |

### Pass

A link without the app's proof signed nothing in, and a real one signed in only the app that started it.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the app version and the address without its long code.

### Reset

1. Sign out in AGI Desktop. Set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ACCOUNT-DEVICE-03: The Chrome extension page and phone pairing

Covers: `web:/auth/chrome-extension`, `web:/pair`, `web:/pair/[code]`, `panel:web/pair-body`

First run: confirmed 2026-12-26 (Mac, Chromium, test model)

### Preconditions and visual anchors

- Start: `http://localhost:3000/auth/chrome-extension` in a new private window, window 1280 by 800, gate on Normal.
- State: account `free` exists. Phone pairing is not released.
- Anchors: a card with a heading and links.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/auth/chrome-extension` | "Checking your account." with "Checking your Cloud session…", then "Sign in to continue.", "Sign in on the web so OAuth and your existing AGI session can be securely shared with the extension.", "Sign in to Cloud" and "Create an account" | 20 s |
| 2 | Click "Sign in to Cloud" | The sign-in page | 15 s |
| 3 | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 4 | Type the address of `free` | The address is in the field | 2 s |
| 5 | Press Return | "Check your inbox" | 30 s |
| 6 | Type `424242` | The extension page again, "Signed in to AGI Cloud." and "Return to the AGI side panel in Chrome to continue with your account." | 60 s |
| 7 | Open `http://localhost:3000/pair` | "Pairing is coming soon.", "Pairing a phone to follow and steer your computer is coming soon." and "See mobile availability" | 15 s |
| 8 | Open `http://localhost:3000/pair/ABC123` | The same words; the code is not used | 15 s |
| 9 | Click "See mobile availability" | The download page | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 11 | Loading | Open `http://localhost:3000/auth/chrome-extension` | "Checking your account." until the answer, never "Signed in" first | 30 s |
| 12 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 13 | Repeated press | Rapid-click "See mobile availability" on the pair page | One download page; Go back returns once | 15 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED while signed in on the extension page | The page changes by itself to "Sign in to continue." | 75 s |
| 15 | Session ends while idle | Wait 90 seconds | "Sign in to continue." is still on screen | 95 s |
| 16 | Session ends while idle | Reload | "Sign in to continue." | 30 s |
| 17 | Session ends mid-action | Set up SIGN-IN free | The chat page | 60 s |
| 18 | Session ends mid-action | Open `http://localhost:3000/auth/chrome-extension` | "Signed in to AGI Cloud." | 30 s |
| 19 | Session ends mid-action | Set up SESSION-END | After a reload "Sign in to continue." | 30 s |
| 20 | Input limits | Open `http://localhost:3000/pair/<b>سلام😀` | "Pairing is coming soon." with nothing from the address on the page | 15 s |
| 21 | Empty | Look | The pair page has no field to type a code into | 3 s |
| 22 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 23 | Error | Reload | The page loads as before: with server errors the gate still lets pages load | 30 s |
| 24 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 25 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 26 | Offline | Reload | The browser's "no internet" page | 10 s |
| 27 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 15 s |
| 28 | Offline | Reload | The page again | 15 s |
| 29 | Refresh | Reload | The same words as before | 15 s |

### Pass

The extension page told the truth about being signed in, and the pairing pages promised nothing that does not work.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add whether you were signed in.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window and run `pnpm dev:accounts reset free`.

## Flow ACCOUNT-DEVICE-04: Open a link to something that cannot be opened

Covers: `web:/device-auth`, `panel:web/product-link-unavailable`, `panel:web/frame-device-auth-error`, `panel:web/desktop-sign-in-complete`, `panel:web/desktop-sign-in-handoff`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: no chat, file or task has the number made of zeros.
- Anchors: a small card with a heading, one sentence and one link.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/open/chat/00000000-0000-0000-0000-000000000000` | "This chat isn’t available" with "The link points to something that no longer exists, or never did. It may have been removed for good." and "Back to chats" | 20 s |
| 2 | Click "Back to chats" | The chat page | 15 s |
| 3 | Open `http://localhost:3000/open/file/00000000-0000-0000-0000-000000000000` | "This file isn’t available" and "Open Library" | 20 s |
| 4 | Open `http://localhost:3000/open/work/00000000-0000-0000-0000-000000000000` | "This Task isn’t available" and "Open Tasks" | 20 s |
| 5 | Open `http://localhost:3000/open/schedule/00000000-0000-0000-0000-000000000000` | "This schedule isn’t available" and "Open Scheduled" | 20 s |
| 6 | Open `http://localhost:3000/device-auth` | The address changes to `/auth/device` and "Connect a device." shows | 20 s |
| 7 | Open `http://localhost:3000/open/artifact/00000000-0000-0000-0000-000000000000` | "This artifact isn’t available" and "Open Library" | 20 s |
| 8 | Open `http://localhost:3000/open/research/00000000-0000-0000-0000-000000000000` | "This research report isn’t available" and "Back to chats" | 20 s |
| 9 | Open `http://localhost:3000/open/browser-task/00000000-0000-0000-0000-000000000000` | "This browser task isn’t available" and "Open Tasks" | 20 s |
| 10 | Look | The other headings, "This chat was deleted", "This schedule has ended" and "You don’t have access to this", need a thing that was deleted, ended or shared elsewhere: BLOCKED here. A crash of the old device page would show "Something went wrong" with "Try Again" and "Go Home"; that address only forwards, so it cannot be forced: BLOCKED | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW and repeat step 1 | After at least 5 seconds the card; never the chat of someone else | 30 s |
| 12 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 13 | Repeated press | Rapid-click "Back to chats" | One chat page | 15 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself, with "Your session ended. Sign in again to continue." | 75 s |
| 15 | Session ends while idle | Wait 90 seconds | The sign-in page is still on screen | 95 s |
| 16 | Session ends while idle | Open `http://localhost:3000/open/chat/00000000-0000-0000-0000-000000000000` | The sign-in page | 30 s |
| 17 | Session ends mid-action | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 18 | Session ends mid-action | Type the address of `free` | The address is in the field | 2 s |
| 19 | Session ends mid-action | Press Return | "Check your inbox" | 30 s |
| 20 | Session ends mid-action | Type `424242` | "This chat isn’t available": the same link again after signing in | 60 s |
| 21 | Input limits | Open `http://localhost:3000/open/chat/<b>` | "That page is not here."; nothing from the address is formatted | 20 s |
| 22 | Empty | Look | The card never shows a name, a title or any content of the missing thing | 3 s |
| 23 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 24 | Error | Open `http://localhost:3000/open/chat/00000000-0000-0000-0000-000000000000` | "This chat isn’t available" as before: the page is built on the server, which the gate still lets through | 30 s |
| 25 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 26 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 27 | Offline | Click "Back to chats" | The browser's "No internet" page | 15 s |
| 28 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 29 | Offline | Reload | The page opens | 20 s |
| 30 | Refresh | Reload | The same card | 20 s |

### Pass

A link to something missing said so without revealing anything, and offered one way back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the address.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the second browser, and run `pnpm dev:accounts reset free`.
