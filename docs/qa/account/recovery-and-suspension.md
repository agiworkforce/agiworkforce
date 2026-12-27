# Recovery, password change and refused accounts

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Asking for account recovery, appealing a suspension, setting a new password from "Forgot password?", the old password links and the screens an account that may not be used sees.

## Covers

- `web:/recover`
- `web:/auth/reset-password`
- `web:/auth/update-password`
- `web:/auth/error`
- `panel:web/account-recovery-form`
- `panel:web/auth-new-password-step`
- `web:/appeal`
- `panel:web/account-access-notice`

## Flow ACCOUNT-RECOVER-01: Ask for account recovery

Covers: `web:/recover`, `web:/auth/reset-password`, `web:/auth/update-password`, `web:/auth/error`, `panel:web/account-recovery-form`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/recover` in a new private window, window 1280 by 800, gate on Normal.
- State: use only made-up addresses ending in `@example.com`. A request is stored on this stack; nobody is asked to act on it.
- Anchors: "Recover your account"; three choices; the fields "Email address on the account", "Reply to (optional)" and "Anything that shows the account is yours"; the button "Request recovery".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/recover` | "Recover your account", "Try Forgot password or a backup code first." with the words after it, and under "What have you lost?" the choice "My password, and the reset email did not help" selected | 15 s |
| 2 | Look | The other choices read "Access to the email address on the account" and "My two-factor device and backup codes" | 3 s |
| 3 | Click "Access to the email address on the account" | It is selected and the second field is now "An email address we can reach you at" | 3 s |
| 4 | Click "My password, and the reset email did not help" | The second field is "Reply to (optional)" again | 3 s |
| 5 | Type `agi-dev-free+clerk_test@example.com` in "Email address on the account" | The words are in the field | 3 s |
| 6 | Click "Anything that shows the account is yours" | The cursor is there; grey "Roughly when you signed up, your plan, the last chat you remember" | 2 s |
| 7 | Type `QA test request, ignore` | The words are in the box | 3 s |
| 8 | Click "Request recovery" | A ring on the button, then the form is replaced by "If that address belongs to an account, your request is recorded. A person checks that the account is yours before restoring access and replies to the address you gave, and the account owner is told a recovery was requested. An account with Advanced Account Security recovers only with a recovery key." | 20 s |
| 9 | Open `http://localhost:3000/recover?lost=factor` | "My two-factor device and backup codes" is selected | 15 s |
| 10 | Open `http://localhost:3000/auth/reset-password` | "Redirecting to sign in…" for a moment and then the sign-in page | 15 s |
| 11 | Open `http://localhost:3000/auth/update-password` | "Redirecting to sign in…" for a moment and then the sign-in page | 15 s |
| 12 | Open `http://localhost:3000/auth/error?error=auth_route_removed` | "Authentication error", "Sign-in didn’t complete.", the code "auth_route_removed" with "This sign-in link has been retired. Sign in from the main sign-in page.", "Try sign-in again" and "Still stuck? Email" with "contact@agiworkforce.com". Do not write to it | 15 s |
| 13 | Click "Try sign-in again" | The sign-in page | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Open `http://localhost:3000/recover` | "Recover your account" with the form | 30 s |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 16 | Loading | Open `http://localhost:3000/recover` | The form | 30 s |
| 17 | Loading | Type `agi-qa-slow@example.com` in "Email address on the account" | The words are in the field | 3 s |
| 18 | Loading | Type `QA slow` in "Anything that shows the account is yours" | The words are in the box | 3 s |
| 19 | Loading | Click "Request recovery" | For at least 5 seconds the button shows a ring and is greyed out with the fields and choices | 30 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 21 | Repeated press | Rapid-click "Request recovery" on a form you filled again | One confirmation; the gate counts one request to `/api/support/recovery` | 20 s |
| 22 | Session ends while idle | Look | The page needs no account and asks for none | 3 s |
| 23 | Session ends mid-action | Set up SIGN-IN free | The chat page | 30 s |
| 24 | Session ends mid-action | Open `http://localhost:3000/recover` | "Recover your account" with the form | 30 s |
| 25 | Session ends mid-action | Type a sentence | The words stand in the field | 2 s |
| 26 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 30 s |
| 27 | Session ends mid-action | Click "Request recovery" with all fields filled | The confirmation: the page needs no account | 30 s |
| 28 | Input limits | Open `http://localhost:3000/recover` | "Request recovery" is on screen | 3 s |
| 29 | Input limits | Click "Request recovery" with all fields empty | "Fill in every field so a person can verify the account is yours." | 3 s |
| 30 | Input limits | Type only spaces in the three fields | The words stand in the field | 2 s |
| 31 | Input limits | Click "Request recovery" | "Fill in every field so a person can verify the account is yours." | 3 s |
| 32 | Input limits | Type `not-an-address` in the first field, any words below | The words stand in the field | 2 s |
| 33 | Input limits | Click "Request recovery" | "Check the email addresses. Each one needs a name, an @ and a domain." Nothing is sent | 10 s |
| 34 | Input limits | Paste 20000 characters into "Anything that shows the account is yours" | The box holds 8,000 of them; nothing errors | 5 s |
| 35 | Input limits | Clear "Email address on the account" | The field is empty | 2 s |
| 36 | Input limits | Type `agi-qa-long@example.com` in it | The words are in the field | 3 s |
| 37 | Input limits | Click "Request recovery" | The confirmation: the box kept only what can be sent | 20 s |
| 38 | Input limits | Type `<b>سلام😀` as the details with a good address | The words stand in the field | 2 s |
| 39 | Input limits | Click "Request recovery" | The confirmation; nothing from the text is shown | 20 s |
| 40 | Empty | Open `http://localhost:3000/auth/error` | The code "unknown" with "No additional details available." | 15 s |
| 41 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 42 | Error | Open `http://localhost:3000/recover` | The form loads as usual | 30 s |
| 43 | Error | Type `agi-qa-error@example.com` in "Email address on the account" | The words are in the field | 3 s |
| 44 | Error | Type `QA error` in "Anything that shows the account is yours" | The words are in the box | 3 s |
| 45 | Error | Click "Request recovery" | "Something went wrong on our side. Try again shortly." or "Your request was not sent. Try again." The words stay | 30 s |
| 46 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 47 | Error | Click "Request recovery" | The confirmation | 20 s |
| 48 | Error | Look | The words "Too many requests from this network. Wait a while and try again." need more requests than the rate limit scale of the README allows to reach: BLOCKED | 3 s |
| 49 | Offline | Set up BROWSER-OFFLINE on a filled form | Chrome's Network panel says "Offline" | 5 s |
| 50 | Offline | Click "Request recovery" | "You appear to be offline. Check your connection." | 20 s |
| 51 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 52 | Offline | Click "Request recovery" | The confirmation | 20 s |
| 53 | Refresh | Reload | The empty form; nothing is sent again | 15 s |

### Pass

One request was recorded per send, the answer never said whether the address has an account, and a failed send kept the words.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the choice selected and the gate's request list.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow ACCOUNT-RECOVER-02: Set a new password from Forgot password

Covers: `web:/auth/reset-password`, `web:/auth/update-password`, `panel:web/auth-new-password-step`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/login` in a new private window, window 1280 by 800, gate on Normal.
- State: an account whose sign-in asks for a password. Without one every step after 1 is BLOCKED ("no password account"). Use a made-up test password and note it.
- Anchors: "Enter your password", "Forgot password?", then "Check your inbox".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type the password account's address | The words stand in the field | 2 s |
| 2 | Press Return | "Enter your password" | 30 s |
| 3 | Click "Forgot password?" | "Sending your code", then "Check your inbox" with "We sent a code to" and the address | 30 s |
| 4 | Type `424242` | "Set a new password" with "This account needs a new password for" the address, the field "New password" and under it "Use at least 8 characters. Passwords that are easy to guess or found in a data breach are not accepted." | 30 s |
| 5 | Type `Vela-74-lantern-quartz` | Dots in the field | 3 s |
| 6 | Click "Continue" | "Checking what you entered", then "Signing you in" and the chat page. A command line or editor signed in to this account before the reset has to sign in again | 40 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 7 | Loading | Look | A slow answer cannot be made here, because the identity service, not the gate, answers this screen. After a press "Continue" turns into a ring with "Checking what you entered". Making an account's first password reads "Create a password", "You will use it with" the address "to log in", field "Password" | 3 s |
| 8 | Repeated press | Open `http://localhost:3000/login` in a new private window | The sign-in page | 30 s |
| 9 | Repeated press | Type the password account's address | The words stand in the field | 2 s |
| 10 | Repeated press | Press Return | "Enter your password" | 30 s |
| 11 | Repeated press | Click "Forgot password?" | "Check your inbox" | 30 s |
| 12 | Repeated press | Type `424242` | "Set a new password" | 30 s |
| 13 | Repeated press | Type another test password in "New password" | Dots in the field | 2 s |
| 14 | Repeated press | Rapid-click "Continue" | One change, one sign-in, no error about a used code | 40 s |
| 15 | Session ends while idle | Wait 12 minutes on "Set a new password" reached again | "Set a new password" is still on screen | 725 s |
| 16 | Session ends while idle | Click "Continue" with a password typed | The password is taken and you are signed in, or a red message in the identity service's words; never a blank page. Write which | 60 s |
| 17 | Session ends mid-action | Type a password | Dots in the password field, one for each character | 2 s |
| 18 | Session ends mid-action | Set up SECOND-TAB, sign in there as `free` | The second tab shows the chat page | 60 s |
| 19 | Session ends mid-action | Switch to back | "Continue" is on screen | 60 s |
| 20 | Session ends mid-action | Click "Continue" | The product or a clear red message | 60 s |
| 21 | Input limits | Type `abc` on "Set a new password" | Dots in the field | 2 s |
| 22 | Input limits | Click "Continue" | A red message in the identity service's words that the password is too short; the screen stays | 20 s |
| 23 | Input limits | Clear "New password" | The field is empty | 2 s |
| 24 | Input limits | Type `password123` | Dots in the field | 2 s |
| 25 | Input limits | Click "Continue" | A red message in the identity service's words that it is weak or found in a breach | 20 s |
| 26 | Input limits | Clear "New password" | The field is empty | 2 s |
| 27 | Input limits | Type 200 characters | Dots in the field | 10 s |
| 28 | Input limits | Click "Continue" | Accepted, or refused with the identity service's words; the page does not widen. Write which | 20 s |
| 29 | Empty | Look | "New password" is empty when the screen opens | 3 s |
| 30 | Error | Look | A refusal by the identity service cannot be planted: the new password goes to it, and the gate does not stand in front of it. Our own part is steps 36 to 45 | 3 s |
| 31 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 32 | Offline | Click "Continue" | A red message: "We could not reach the server. Check your connection and try again." or "Something went wrong. Try again." The screen stays. Write which | 40 s |
| 33 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 34 | Offline | Click "Continue" | The chat page | 40 s |
| 35 | Refresh | Reload on "Set a new password" in a fresh run | The first sign-in screen "Log in or sign up"; the password is not changed | 20 s |
| 36 | Error | Open `http://localhost:3000/login` in a new private window | The sign-in page | 30 s |
| 37 | Error | Type the password account's address | The words stand in the field | 2 s |
| 38 | Error | Press Return | "Enter your password" | 30 s |
| 39 | Error | Click "Forgot password?" | "Check your inbox" | 30 s |
| 40 | Error | Type `424242` | "Set a new password" | 30 s |
| 41 | Error | Type a new test password in "New password" | Dots in the field | 3 s |
| 42 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 43 | Error | Click "Continue" | In red "Your password was changed, but signing out your other devices did not finish. Try again." The screen stays | 40 s |
| 44 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 45 | Error | Click "Continue" | The chat page | 40 s |

### Pass

The new password signs in and the old one no longer does, and nothing was changed without the code.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add which screen and the red words.

### Reset

1. Repeat this flow to set the password back to the one you noted, then close the private window.

## Flow ACCOUNT-RECOVER-03: Suspended and refused accounts, and the appeal

Covers: `web:/appeal`, `panel:web/account-access-notice`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/appeal` in a new private window, window 1280 by 800, gate on Normal.
- State: a suspended account is made by staff in Admin, Users (see `admin/console-people-and-money.md`). Without a staff account the signed-in steps are BLOCKED.
- Anchors: "Appeal a suspension"; "Email address of the suspended account"; "Why should the suspension be lifted?"; "Submit appeal".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/appeal` | "Appeal a suspension", "Accounts are suspended for a breach of our Terms of Service or Acceptable Use Policy.", "A person reviews every appeal." and "Submit appeal" greyed out | 15 s |
| 2 | Type `agi-qa-nobody@example.com` in "Email address of the suspended account" | The words are in the field | 3 s |
| 3 | Type `QA appeal, ignore` in "Why should the suspension be lifted?" | "Submit appeal" is dark | 3 s |
| 4 | Click "Submit appeal" | "If that address belongs to a suspended account, your appeal is recorded and a receipt with its reference is on its way there. Replies come to the same address." | 20 s |
| 5 | Set up SIGN-IN with the suspended account in a second private window | "This account is suspended" with a message, the appeal box, "When accounts are suspended" and "Sign out" | 60 s |
| 6 | Type `QA appeal signed in` in "Why should the suspension be lifted?" | The words stand in the field | 2 s |
| 7 | Press Return | The cursor moves to a new line; nothing is sent | 2 s |
| 8 | Click "Submit appeal" | Above the form "Reference", a number and "Open", with your words under "You". The box is now "Add to your appeal" and the button "Send" | 30 s |
| 9 | Type `QA more` | The words stand in the field | 2 s |
| 10 | Click "Send" | The second message stands in the thread, once | 20 s |
| 11 | Look | Other refused accounts read "This account is locked" with "Reset your password", "Finish recovering this account" with "Continue recovery", "This account has been deleted" with "Back to sign-in", or "This account can't be used right now" with "Get help". They cannot be made here: BLOCKED | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW signed in as the suspended account | The gate's page says "Network gate: Slow" | 3 s |
| 13 | Loading | Reload | A turning ring ("Loading your appeal") before the thread | 30 s |
| 14 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 15 | Repeated press | Type `QA rapid` | The words stand in the field | 2 s |
| 16 | Repeated press | Rapid-click "Send" | One new message; the gate counts one request | 20 s |
| 17 | Session ends while idle | Set up SESSION-REVOKED for the suspended account | The first browser still shows the appeal | 30 s |
| 18 | Session ends while idle | Wait 90 seconds | The page is on screen | 95 s |
| 19 | Session ends while idle | Type `QA idle` | The words stand in the box | 2 s |
| 20 | Session ends while idle | Click "Send" | The words stay, and above them "Your session ended. Enter the email address of the suspended account to send your appeal." with the field "Email address of the suspended account", or the sign-in page | 30 s |
| 21 | Session ends mid-action | Open `http://localhost:3000/appeal` signed out | The empty form | 20 s |
| 22 | Session ends mid-action | Type `agi-qa-nobody@example.com` in "Email address of the suspended account" | The words are in the field | 3 s |
| 23 | Session ends mid-action | Type `QA mid` in the box | "Submit appeal" is dark | 3 s |
| 24 | Session ends mid-action | Set up SIGN-IN free in a second tab | The second tab shows the chat page | 40 s |
| 25 | Session ends mid-action | Switch to the first tab | The filled form is still there | 10 s |
| 26 | Session ends mid-action | Click "Submit appeal" | A red line "Only a suspended account can appeal its suspension."; the words stay | 40 s |
| 27 | Input limits | Type only spaces in the appeal box | The button stays greyed out | 2 s |
| 28 | Input limits | Paste 9000 characters into the box | The box holds 8,000 of them; nothing errors | 5 s |
| 29 | Input limits | Type words with the address empty, signed out | The words stand in the field | 2 s |
| 30 | Input limits | Click "Submit appeal" | "Enter the email address of the suspended account." | 3 s |
| 31 | Input limits | Type `<b>سلام😀` | The words stand in the field | 2 s |
| 32 | Input limits | Type `agi-qa-nobody@example.com` in the address field | The words are in the field | 3 s |
| 33 | Input limits | Click "Submit appeal" | The confirmation; the typed characters are not shown back | 20 s |
| 34 | Empty | Look at the page signed in with no earlier appeal | No thread above the form | 10 s |
| 35 | Error | Set up GATE-FAILING signed in as the suspended account | The gate's page says "Network gate: Server errors" | 3 s |
| 36 | Error | Reload | In place of the thread a red line "The network gate answered instead of the server." with "Try again"; the box stays usable | 30 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 38 | Error | Reload | The thread and the box are back | 30 s |
| 39 | Error | Type `QA error` | The words stand in the field | 2 s |
| 40 | Error | Press Return | The cursor moves to a new line | 2 s |
| 41 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 42 | Error | Click "Send" | A red line "Something went wrong on our side. Try again shortly." The text stays | 30 s |
| 43 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 44 | Error | Click "Send" | The message joins the thread | 20 s |
| 45 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 46 | Offline | Type `QA offline` | The words stand in the box | 2 s |
| 47 | Offline | Click "Send" | A red line "You appear to be offline. Check your connection."; the text stays | 20 s |
| 48 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 49 | Offline | Click "Send" | The message joins the thread | 20 s |
| 50 | Refresh | Reload | The thread and its reference are still there | 20 s |

### Pass

The appeal reached one thread once, the signed-out answer told nothing about the address, and refused accounts saw a reason and a way on.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the reference number.

### Reset

1. Staff resolves the appeal and lifts the suspension in Admin, or delete the test account.
2. Set up GATE-NORMAL and BROWSER-ONLINE.
