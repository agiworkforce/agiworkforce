# Sign in

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The page where a person logs in: address, code, password, other providers, the second factor, and the pages that stand around it (session expired, sign-in that cannot finish, cancelled provider, security links). Sign up and the first run are in `account/sign-up-and-first-run.md`; recovery and suspended accounts are in `account/recovery-and-suspension.md`.

## Covers

- `web:/login`
- `web:/login/complete`
- `panel:web/auth-brand`
- `panel:web/auth-entry-step`
- `panel:web/auth-email-step`
- `panel:web/auth-code-step`
- `panel:web/auth-field`
- `panel:web/auth-submit-button`
- `panel:web/auth-provider-buttons`
- `menu:web/auth-method-picker`
- `panel:web/auth-hidden-username`
- `outside:clerk/sign-in-email`
- `panel:web/auth-password-step`
- `panel:web/auth-password-field`
- `panel:web/auth-second-factor-step`
- `web:/session-expired`
- `panel:web/session-expired-actions`
- `web:/auth/sso-callback`
- `web:/login/not-me`
- `web:/login/verify`
- `panel:web/auth-notice-step`
- `panel:web/stale-session-recovery`
- `panel:web/account-policy-links`
- `panel:web/terms-review-sign-out`
- `panel:web/confirm-email-step`
- `panel:web/frame-auth-error`
- `panel:web/frame-login-error`

## Flow ACCOUNT-SIGNIN-01: Sign in with an emailed code

Covers: `web:/login`, `web:/login/complete`, `panel:web/auth-brand`, `panel:web/auth-entry-step`, `panel:web/auth-email-step`, `panel:web/auth-code-step`, `panel:web/auth-field`, `panel:web/auth-submit-button`, `panel:web/auth-provider-buttons`, `menu:web/auth-method-picker`, `panel:web/auth-hidden-username`, `outside:clerk/sign-in-email`

First run: to confirm

### Preconditions and visual anchors

- Start: a new private window, nobody signed in, window 1280 by 800, gate on Normal.
- State: account `free` exists (`pnpm dev:accounts list` shows its address). No mail is sent to it; the code is `424242`.
- Anchors: at the top a bar with the AGI symbol at the left and a theme button at the right ("Switch to dark mode" or "Switch to light mode"); the heading "Log in or sign up"; the buttons "Continue with Google" and "Continue with GitHub" (only the providers this stack is set up with); "or"; the buttons "Log In" and "Sign Up" beside each other; no field for an address; under them "By continuing, you agree to our Terms and Privacy Policy."; at the bottom "Help", "Privacy", "Terms", "Contact".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/login` | The heading "Log in or sign up", the provider buttons, "Log In" and "Sign Up". No field for an address is on the page | 15 s |
| 2 | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 3 | Type the address of account `free` | The address is in the field | 2 s |
| 4 | Click "Continue" | "Continue" turns into a small moving AGI mark and "Checking your account and running a security check" shows below the agreement line | 2 s |
| 5 | Look | The heading "Check your inbox" and "We sent a code to" with the address of `free` | 30 s |
| 6 | Look | Beside the address "Edit"; below it the field "Code" with the cursor in it, "Continue", and "Resend code in 30s" with the number counting down | 5 s |
| 7 | Type `111111` | It sends itself at the sixth digit: "Checking what you entered", then in red under the field "Enter the six digits from the latest email." Nobody is signed in | 15 s |
| 8 | Clear the field "Code" | The field is empty | 2 s |
| 9 | Type `424242` | It sends itself: "Checking what you entered", then "Loading sign in"; "Signing you in" may flash too briefly to read | 15 s |
| 10 | Look | The chat page with a greeting and the message box, with no terms or age step | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 12 | Loading | Open `http://localhost:3000/login` in a new private window | The page after about 25 seconds, since each script file waits 5. "Log In" and "Sign Up" are greyed out until the sign-in service has loaded, about a minute in all, never a blank form that stays | 90 s |
| 13 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 14 | Repeated press | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 15 | Repeated press | Type the address of account `free` | The address is in the field | 2 s |
| 16 | Repeated press | Rapid-click "Continue" | One code screen appears, once. Chrome's Network panel shows one request that sends a code | 30 s |
| 17 | Repeated press | Wait 30 seconds | "Resend code" is on screen with no number | 32 s |
| 18 | Repeated press | Double-click "Resend code" | "Sending your code" shows, the field "Code" is empty and the link reads "Resend code in 30s" counting down. One new request | 10 s |
| 19 | Session ends while idle | Open `http://localhost:3000/login/complete?authRetry=1` | "We could not finish signing you in", words about clearing cookies for this site, and the button "Back to sign-in" | 15 s |
| 20 | Session ends while idle | Click "Back to sign-in" | The sign-in page with "Log in or sign up" | 10 s |
| 21 | Session ends mid-action | Set up SECOND-TAB, and sign in there as `free` (Set up SIGN-IN free) | The second tab shows the product | 60 s |
| 22 | Session ends mid-action | Switch to the first tab | The sign-in form is still on screen, or the product if it noticed the new session | 30 s |
| 23 | Session ends mid-action | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 24 | Session ends mid-action | Type the address of `free` | The words stand in the field | 2 s |
| 25 | Session ends mid-action | Click "Continue" | The first tab goes into the product by itself, with no red message | 30 s |
| 26 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 30 s |
| 27 | Session ends mid-action | Open `http://localhost:3000/login` in the first tab | The sign-in page with "Log in or sign up" | 30 s |
| 28 | Input limits | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 29 | Input limits | Click "Continue" with the field empty | The browser's own bubble asks for the field to be filled. No request is made | 3 s |
| 30 | Input limits | Type `a` | The words stand in the field | 2 s |
| 31 | Input limits | Click "Continue" | The browser's own bubble asks for a whole address. No request is made | 3 s |
| 32 | Input limits | Clear the field | The field is empty | 2 s |
| 33 | Input limits | Type `"<b>سلام😀"@x` | The characters stand in the field as typed, nothing is bold | 2 s |
| 34 | Input limits | Click "Continue" | The browser's own bubble refuses the address. No request is made | 3 s |
| 35 | Input limits | Clear the field | The field is empty | 2 s |
| 36 | Input limits | Paste 300 letters `a` followed by `@example.com` | The words stand in the field | 2 s |
| 37 | Input limits | Click "Continue" | A red message, "Identifier is invalid." The page does not break or widen | 15 s |
| 38 | Input limits | Clear the field | The field is empty | 2 s |
| 39 | Input limits | Type the address of `free` | The address is in the field | 2 s |
| 40 | Input limits | Click "Continue" | "Check your inbox" with the field "Code" empty | 30 s |
| 41 | Input limits | Type `12ab 3456` in "Code" | The letters and the space never appear. At the sixth digit "123456" sends itself and is refused with "Enter the six digits from the latest email." | 15 s |
| 42 | Empty | Click "Edit" beside the address on the code screen | The heading "Log In" with an empty "Email address" | 10 s |
| 43 | Empty | Click "Back" | The first screen "Log in or sign up" with "Log In" and "Sign Up"; the address is gone | 3 s |
| 44 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 45 | Error | Reload | The sign-in form loads as usual, because pages still load and the sign-in service is not behind the gate | 20 s |
| 46 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 47 | Offline | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 48 | Offline | Type the address of `free` | The address is in the field | 2 s |
| 49 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 5 s |
| 50 | Offline | Click "Continue" | A red message under the field: "We could not reach the server. Check your connection and try again." "Try again" stands beside "Back". The address stays | 40 s |
| 51 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" and the address is still in the field | 5 s |
| 52 | Offline | Click "Continue" | "Check your inbox" | 30 s |
| 53 | Refresh | Reload | The first screen "Log in or sign up" with "Log In" and "Sign Up"; the code screen is not kept and nobody is signed in | 15 s |
| 54 | Refresh | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 55 | Refresh | Type the address of `free` | The words stand in the field | 2 s |
| 56 | Refresh | Click "Continue" | "Check your inbox" with the field "Code" | 30 s |
| 57 | Refresh | Type `424242` | It sends itself and the chat page opens | 30 s |
| 58 | Refresh | Reload | The chat page again; still signed in | 40 s |

### Pass

The right code signed in once, the wrong code signed nobody in, and no edge case produced a second code, a lost address or a blank page.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the address typed and the red words.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and close the private window and the second tab.
2. Run `pnpm dev:accounts reset free`.

## Flow ACCOUNT-SIGNIN-02: Password, other ways and the second factor

Covers: `panel:web/auth-password-step`, `panel:web/auth-password-field`, `panel:web/auth-second-factor-step`, `menu:web/auth-method-picker`, `panel:web/auth-code-step`, `panel:web/auth-submit-button`

First run: to confirm

### Preconditions and visual anchors

- Start: a new private window at `http://localhost:3000/login`, window 1280 by 800, gate on Normal.
- State: accounts `with-password` (the password account) and `with-second-factor` exist; `pnpm dev:accounts list` prints the password and the current authenticator code. Never type a real password.
- Anchors: "Enter your password"; the address with "Edit"; the field "Password" with an eye button ("Show password") at its right; "Continue"; "Forgot password?"; "Can't reach this email?"; "Email me a code" or "Try another way to sign in".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 2 | Type the address of the password account | The words stand in the field | 2 s |
| 3 | Press Return | "Enter your password" with the address and "Edit", and the cursor in "Password" | 30 s |
| 4 | Type `wrong-pass-1` | Dots, one for each character | 2 s |
| 5 | Click the eye ("Show password") | The words `wrong-pass-1` are readable and the eye is crossed out | 2 s |
| 6 | Click the eye again | Dots again | 2 s |
| 7 | Press Caps Lock | The key is on; nothing else changes yet | 2 s |
| 8 | Press the letter a | "Caps Lock is on" under the field | 2 s |
| 9 | Press Caps Lock | The key is off again | 2 s |
| 10 | Click "Continue" | A small moving AGI mark and "Checking what you entered", then in red under the field "The email and password do not match an account." | 15 s |
| 11 | Look | Under the form "Forgot password?", "Can't reach this email?" and "Email me a code". With passkeys set up on the stack and the account, one link "Try another way to sign in" stands instead of "Email me a code". That list holds "Email me a code" and "Use a passkey or security key" | 3 s |
| 12 | Click "Email me a code" | "Sending your code", then "Check your inbox" with "We sent a code to" and the address | 30 s |
| 13 | Look | Under "Resend code in" the link "Use your password" | 3 s |
| 14 | Click "Use your password" | "Enter your password" again | 10 s |
| 15 | Click "Forgot password?" | "Check your inbox" and the field "Code". Stop here; do not change a password (that is `account/recovery-and-suspension.md`) | 30 s |
| 16 | Open `http://localhost:3000/login` in a second browser | "Log in or sign up" | 15 s |
| 17 | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 18 | Type the address of `with-second-factor` | The address is in the field | 2 s |
| 19 | Press Return | "Enter your password" with the cursor in "Password" | 30 s |
| 20 | Type the password of `with-second-factor` | Dots in the password field | 2 s |
| 21 | Press Return | "Confirm it is you", "Enter the code from your authenticator app", the field "Authenticator code", "Lost the device with your codes?" and "Use a different email" | 30 s |
| 22 | Look | Signed in with a password as `with-second-factor`, this screen is "Confirm it is you". Its other forms, "Enter the code we sent by text message", "Enter the code we emailed you" and "Enter one of your backup codes", with "Use your authenticator app", "Text me a code instead", "Email me a code instead", "Use a backup code" and "Lost your device and backup codes?", need accounts that do not exist: BLOCKED. On a new device a password sign-in may ask first: "Verify this device", "New device. We emailed a code to" with the address; an account with an unconfirmed address reads "Confirm your email. We sent a code to" with the address and "This signs you out everywhere else." BLOCKED without a second device. The words "This account does not use a password, so we emailed a code to" exist in the product, but nothing on the web shows them | 3 s |
| 23 | Type `000000` in "Authenticator code" | The six digits stand in the field; they do not send themselves | 2 s |
| 24 | Click "Continue" | In red, words that the code is not right and that name the authenticator app; words about a code that was emailed are FAIL. The screen stays | 15 s |
| 25 | Clear "Authenticator code" | The field is empty | 2 s |
| 26 | Type the current authenticator code | The six digits stand in the field; they do not send themselves | 5 s |
| 27 | Click "Continue" | The chat page | 30 s |
| 28 | Close the second browser | The first window is still on "Check your inbox" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Click "Edit" | The heading "Log In" with an empty "Email address" | 10 s |
| 30 | Loading | Type the address again | The words stand in the field | 2 s |
| 31 | Loading | Click "Continue" | The button shows a small moving AGI mark until the next screen; after 30 seconds without an answer "The security check did not finish. Try again." | 45 s |
| 32 | Repeated press | Type `wrong-pass-2` | Dots in the password field, one for each character | 2 s |
| 33 | Repeated press | Rapid-click "Continue" | One red message. Chrome's Network panel shows one password attempt | 20 s |
| 34 | Session ends while idle | Wait 180 seconds | "Enter your password" is still on screen, no message | 190 s |
| 35 | Session ends while idle | Click "Continue" with the field filled | "The email and password do not match an account." | 20 s |
| 36 | Session ends mid-action | Type `half` in "Password" | Dots in the password field, one for each character | 2 s |
| 37 | Session ends mid-action | Set up SECOND-TAB and sign in there as `free` | The second tab shows the product | 60 s |
| 38 | Session ends mid-action | Switch to the first tab | "Continue" is on screen | 20 s |
| 39 | Session ends mid-action | Click "Continue" | The first tab goes into the product. The typed password is not shown anywhere | 20 s |
| 40 | Input limits | Set up SESSION-END | The second tab is signed out | 30 s |
| 41 | Input limits | Open `http://localhost:3000/login` in a new private window | The sign-in page | 30 s |
| 42 | Input limits | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 43 | Input limits | Type the address of the password account | The address is in the field | 2 s |
| 44 | Input limits | Press Return | "Enter your password" with an empty "Password" | 30 s |
| 45 | Input limits | Clear "Password" | The field is empty | 2 s |
| 46 | Input limits | Click "Continue" | The browser's bubble asks for the field to be filled; no attempt is made | 3 s |
| 47 | Input limits | Type `<b>😀سلام` in "Password" | Dots in the password field, one for each character | 2 s |
| 48 | Input limits | Click the eye ("Show password") | The same characters as plain text | 3 s |
| 49 | Input limits | Paste 200 letters into "Password" | Dots in the password field, one for each character | 2 s |
| 50 | Input limits | Click "Continue" | "The email and password do not match an account." under the field; the field and page keep their size | 20 s |
| 51 | Empty | Look | The password field is empty each time the screen opens, never pre-filled with what was typed before | 3 s |
| 52 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 53 | Error | Click "Continue" | "The email and password do not match an account.": the password goes to the identity service, which the gate does not stand in front of | 20 s |
| 54 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 55 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 40 s |
| 56 | Offline | Type `wrong-pass-3` | Dots in the password field, one for each character | 2 s |
| 57 | Offline | Click "Continue" | A red message: "We could not reach the server. Check your connection and try again." The screen stays | 40 s |
| 58 | Offline | Click "Email me a code" | The same red message; never "Check your inbox" or "We sent a code to", because no code was sent. The password screen stays | 40 s |
| 59 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 30 s |
| 60 | Offline | Click "Continue" | "The email and password do not match an account." | 30 s |
| 61 | Refresh | Reload | The first screen, with a small "Last used" label on "Log In"; the typed password is gone | 15 s |

### Pass

The password screen refused a wrong password without signing anyone in, offered the other ways, and kept nothing typed across a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add which screen you were on.

### Reset

1. Set up BROWSER-ONLINE, close both private tabs, and run `pnpm dev:accounts reset free` and `pnpm dev:accounts reset with-second-factor`.

## Flow ACCOUNT-SIGNIN-03: Expired session, cancelled provider and the security links

Covers: `web:/session-expired`, `panel:web/session-expired-actions`, `web:/auth/sso-callback`, `web:/login/not-me`, `web:/login/verify`, `panel:web/auth-notice-step`, `panel:web/stale-session-recovery`, `panel:web/account-policy-links`, `panel:web/terms-review-sign-out`, `panel:web/confirm-email-step`, `panel:web/frame-auth-error`, `panel:web/frame-login-error`

First run: to confirm

### Preconditions and visual anchors

- Start: a new private window, nobody signed in, window 1280 by 800, gate on Normal.
- State: account `free` was reset (`pnpm dev:accounts reset free`), so it has accepted the current terms.
- Anchors: each page shows the site bar with the AGI symbol, one heading and at least one button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/session-expired` | "Your session expired." and "Sign in again" | 15 s |
| 2 | Click "Sign in again" | "Finishing signing in" may show for a moment, then the sign-in page "Log in or sign up" | 30 s |
| 3 | Open `http://localhost:3000/auth/sso-callback?error=access_denied` | "Sign-in was cancelled", "You closed the provider window before it finished. Nothing was changed." and "Try again" | 15 s |
| 4 | Click "Try again" | The sign-in page | 15 s |
| 5 | Open `http://localhost:3000/auth/sso-callback?error=server_error` | "That provider is not responding", "Couldn't reach the provider. Your account is fine. Try again." and "Try another way" | 15 s |
| 6 | Open `http://localhost:3000/login/not-me` | "Was this not you?" and "This link is incomplete. Open it again from the email." | 15 s |
| 7 | Open `http://localhost:3000/login/not-me#AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA` (43 letters A) in a new tab | "Was this not you?" and the button "Turn off Advanced Account Security"; the letters are gone from the address | 15 s |
| 8 | Click "Turn off Advanced Account Security" | A dialog "Turn off Advanced Account Security?" with "Turn off and remove registrations" and "Cancel" | 5 s |
| 9 | Click "Cancel" | The dialog closes and the button is ready again; nothing was changed | 5 s |
| 10 | Reload | "This link is incomplete. Open it again from the email.": the link is read once | 15 s |
| 11 | Open `http://localhost:3000/login/verify?handoff=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA` (43 letters A) | "Confirm sign-in" and the button "Continue with passkey or security key". Do not press it | 15 s |
| 12 | Open `http://localhost:3000/login/verify?redirectTo=%2Fchat` | The sign-in page, because nobody is signed in | 15 s |
| 13 | Set up SIGN-IN free | The chat page | 60 s |
| 14 | Open `http://localhost:3000/login/verify?redirectTo=%2Fchat` | The chat page: this account needs no extra check | 60 s |
| 15 | Open `http://localhost:3000/login` | The sign-in page does not stay: you land on the chat page | 20 s |
| 16 | Open `http://localhost:3000/login/complete?review=terms` | "Loading sign in" for a moment, then the chat page, because `free` has accepted the current terms. If "Continue to your workspace" with "Open chat" shows instead, click "Open chat" | 30 s |
| 17 | Look | Two screens need an account no seed makes, so they are BLOCKED: "Confirm your email address" (unconfirmed address), and "Finish signing in" with "Review the details below to continue.", "Sign out", "Acceptable Use Policy" and "Data Use Guidelines" (at `/login/complete?review=terms`, for an account on older terms) | 3 s |
| 18 | Set up SIGN-IN suspended in a second browser | "This account is suspended", an appeal form with "Submit appeal", "When accounts are suspended" and "Sign out" | 60 s |
| 19 | Close the second browser | The first window is as before, signed in as `free` | 5 s |
| 20 | Look | The words "Authentication Error" with "Try again" and "Go to sign in", and "Something went wrong" with "Try Again", "Go Home" and the "contact@agiworkforce.com" link, show only when a sign-in page crashes. During an outage the second one reads "We are having a problem right now" and links the "status page". They cannot be forced here: BLOCKED. If you ever see one, press "Try again" and write what follows | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Open `http://localhost:3000/session-expired?redirectTo=%2Fchat` while signed in | A turning ring, then the chat page by itself; "Your session expired." does not flash and stay | 30 s |
| 22 | Loading | Set up SESSION-END | Both tabs are signed out | 20 s |
| 23 | Repeated press | Open `http://localhost:3000/session-expired` | "Your session expired." and "Sign in again" | 30 s |
| 24 | Repeated press | Rapid-click "Sign in again" | One sign-in page in one tab, with no loop between pages | 30 s |
| 25 | Session ends while idle | Set up SIGN-IN free | The chat page | 60 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The first browser goes by itself to the sign-in page "Log in or sign up", with "Your session ended. Sign in again to continue." | 75 s |
| 27 | Session ends while idle | Wait 90 seconds | The sign-in page still stands in the first browser, with no loop between pages | 95 s |
| 28 | Session ends while idle | Open `http://localhost:3000/chat/projects` in the first browser | The sign-in page at once, at `/login?redirectTo=%2Fchat%2Fprojects`; never the projects list | 60 s |
| 29 | Session ends while idle | Click "Sign in again" if it shows | The sign-in page "Log in or sign up" | 30 s |
| 30 | Session ends while idle | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 31 | Session ends while idle | Type the address of `free` in "Email address" | The address is in the field | 2 s |
| 32 | Session ends while idle | Press Return | "Check your inbox" | 30 s |
| 33 | Session ends while idle | Type `424242` | The page "Projects" you asked for, not a new chat | 60 s |
| 34 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 30 s |
| 35 | Session ends mid-action | Open `http://localhost:3000/login/complete?redirectTo=%2Fchat` | "Finishing signing in" with "Your previous session has expired. Clearing it and returning you to sign-in.", then the sign-in page; never a page that keeps reloading | 30 s |
| 36 | Input limits | Open `http://localhost:3000/auth/sso-callback?error=<b>x</b>` | "That provider is not responding"; no "x" in bold and no code from the address on the page | 15 s |
| 37 | Input limits | Open `http://localhost:3000/session-expired?redirectTo=https%3A%2F%2Fexample.com` | "Your session expired." and "Sign in again" at once | 20 s |
| 38 | Input limits | Click "Sign in again" | You stay on `localhost`; the outside address is never opened | 20 s |
| 39 | Empty | Open `http://localhost:3000/session-expired` | The page has a button even with no address to return to | 10 s |
| 40 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 20 s |
| 41 | Error | Reload | "Your session expired." as before: with server errors the gate still lets pages load | 20 s |
| 42 | Error | Open `http://localhost:3000/auth/sso-callback?error=access_denied` | A plain page with the words "The network gate answered instead of the server.", because this address counts as a data request | 20 s |
| 43 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 15 s |
| 44 | Error | Open `http://localhost:3000/session-expired` | "Your session expired." | 15 s |
| 45 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 15 s |
| 46 | Offline | Click "Sign in again" | The browser's "No internet" page; no half-signed-in screen | 15 s |
| 47 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 20 s |
| 48 | Offline | Reload | The sign-in page "Log in or sign up" | 30 s |
| 49 | Refresh | Reload | The same page as before the reload | 15 s |

### Pass

Every page stated one reason and offered one way on, no address outside this server was opened, and no page looped.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the address you opened.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private windows and the second browser.
2. Run `pnpm dev:accounts reset free`.
