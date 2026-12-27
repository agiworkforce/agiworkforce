# Sign up and the first run

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

A new account from the first press to the first chat: address, code, age, terms, the two welcome steps, the invitation page and the note about saved artifacts. Logging in is in `account/sign-in.md`.

## Covers

- `web:/signup`
- `web:/signup/complete`
- `panel:web/terms-gate`
- `panel:web/record-terms-acceptance`
- `panel:web/age-ineligible-notice`
- `panel:web/age-data-access-links`
- `panel:web/auth-marketing-email-consent`
- `panel:web/frame-signup-error`
- `outside:clerk/human-check`
- `web:/welcome`
- `panel:web/onboarding-wizard`
- `panel:web/starter-prompts`
- `panel:web/terms-review-sign-out`
- `panel:web/artifact-privacy-notice`
- `web:/r/welcome`

## Flow ACCOUNT-SIGNUP-01: Make a new account and confirm age and terms

Covers: `web:/signup`, `web:/signup/complete`, `panel:web/terms-gate`, `panel:web/record-terms-acceptance`, `panel:web/age-ineligible-notice`, `panel:web/age-data-access-links`, `panel:web/auth-marketing-email-consent`, `panel:web/frame-signup-error`, `outside:clerk/human-check`

First run: to confirm

### Preconditions and visual anchors

- Start: a new private window, nobody signed in, window 1280 by 800, gate on Normal.
- State: a new account made here agrees to the terms under "Continue" on the screen with the address; the box "I agree to the" shows only to an account made another way (steps 13 to 17). Choose an address that was never used, such as `agi-dev-qa-signup1+clerk_test@example.com`. The code is `424242` and no mail is sent. An agent that may not create accounts marks the flow BLOCKED or asks a person.
- Anchors: the heading "Log in or sign up"; the buttons "Log In" and "Sign Up"; under them "By continuing, you agree to our Terms and Privacy Policy."

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/signup` | "Log in or sign up", the same screen as logging in | 15 s |
| 2 | Click "Sign Up" | The heading "Sign Up", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 3 | Type the new address | The words stand in the field | 2 s |
| 4 | Press Return | "Check your inbox" and "We sent a code to" with the new address. If a box that asks you to verify you are human shows, a person completes it (BLOCKED for an agent) | 30 s |
| 5 | Type `424242` | It sends itself. Then "Create a password" with "You will use it with" your address "to log in", or "Confirm your age". The identity service decides which; write which | 30 s |
| 6 | Look | Only on "Create a password": the field "Password" and "Use at least 8 characters. Passwords that are easy to guess or found in a data breach are not accepted." If it shows, type a long made-up test phrase of your own and click "Continue" | 20 s |
| 7 | Look | "Confirm your age", "This service is for adults. You must be at least 18 years old to use it.", the field "Your age", the link "Age requirements", "Continue" and at the bottom "Sign out" | 20 s |
| 8 | Type `17` | The words stand in the field | 2 s |
| 9 | Click "Continue" | "You must be at least 18 years old to continue." under the field, and "Your data stays yours. You can export it, delete your account or make a data request." Nothing is sent: Chrome's Network panel shows no new request | 5 s |
| 10 | Clear the field "Your age" | The field is empty and the red words stay | 2 s |
| 11 | Type `30` | The red words go away | 2 s |
| 12 | Click "Continue" | "Continue" turns into a ring, then "Finishing setting up your account", then the welcome steps ("Step 1 of 2"), which a new account sees once. Your agreement is recorded with no second box, because you agreed under "Continue" on the screen with the address. If "Continue to your workspace" with "Open chat" shows instead, click "Open chat" | 40 s |
| 13 | Run `knowledge-base/70-qa/setup/web-local-kit/make-free-user.sh agi-dev-qa-signup2+clerk_test@example.com` | Terminal prints the address and "HTTP 200" | 30 s |
| 14 | Set up SIGN-IN with that address in a new private window | "Confirm your age" | 60 s |
| 15 | Type `30` | The number is in "Your age" | 2 s |
| 16 | Click "Continue" | "Finish signing in", "Review the details below to continue.", a box "I agree to the Terms of Service and acknowledge the Privacy Policy.", "Terms include arbitration and a class-action waiver.", a box "Email me product news, tips and offers." marked "Optional", not ticked, and a greyed "Continue". With a Global Privacy Control signal it also says "Held off by this browser's Global Privacy Control." | 30 s |
| 17 | Click the link "Terms of Service" | The terms open in a new tab | 15 s |
| 18 | Close that tab | "Finish signing in" is in front, the box not ticked | 5 s |
| 19 | Click the box beside "I agree to the" | It is ticked and "Continue" is dark | 2 s |
| 20 | Click "Continue" | "Finishing signing in", then the welcome steps ("Step 1 of 2") | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up GATE-SLOW on "Confirm your age" of another new address | The gate's page says "Network gate: Slow" | 3 s |
| 22 | Loading | Reload | The tab waits at least 5 seconds, then "Confirm your age" with an empty field; never a blank page that stays | 30 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 24 | Repeated press | Type `30` on the age screen of that address | The number is in "Your age" | 2 s |
| 25 | Repeated press | Rapid-click "Continue" | "Continue" turns into one ring and the welcome steps follow. The gate's page lists one age request and one terms request | 40 s |
| 26 | Session ends while idle | Click "Sign out" at the bottom of "Confirm your age", reached with a third new address | "Signing out…" and then the sign-in page | 20 s |
| 27 | Session ends while idle | Set up SIGN-IN for that third address | "Confirm your age" again; it was not skipped | 40 s |
| 28 | Session ends mid-action | Type `25` in "Your age" | The words stand in the field | 2 s |
| 29 | Session ends mid-action | Set up SECOND-TAB | The second tab shows "Confirm your age" | 30 s |
| 30 | Session ends mid-action | Click "Sign out" there | The second tab goes to the sign-in page | 30 s |
| 31 | Session ends mid-action | Switch to the first tab | "Continue" is on screen | 30 s |
| 32 | Session ends mid-action | Click "Continue" | "We could not check your age. Try again.", or the sign-in page; never a product page | 30 s |
| 33 | Input limits | Clear the field "Your age" on "Confirm your age" | The field is empty | 2 s |
| 34 | Input limits | Click "Continue" | "Enter your age in years to continue." | 3 s |
| 35 | Input limits | Type `0` | The words stand in the field | 2 s |
| 36 | Input limits | Click "Continue" | "Enter your age in years to continue." | 3 s |
| 37 | Input limits | Type `121` in the cleared field | The words stand in the field | 2 s |
| 38 | Input limits | Click "Continue" | The same words | 3 s |
| 39 | Input limits | Type `abc😀<b>` in the cleared field | At most three characters stay | 2 s |
| 40 | Input limits | Click "Continue" | "Enter your age in years to continue." | 3 s |
| 41 | Input limits | Type `18` in the cleared field | The words stand in the field | 2 s |
| 42 | Input limits | Click "Continue" | Accepted: the welcome steps, or "Finish signing in" for an account made with the script | 30 s |
| 43 | Empty | Look | "Your age" starts empty and nothing is ticked by itself | 3 s |
| 44 | Error | Set up GATE-FAILING on "Confirm your age" of another new address | The gate's page says "Network gate: Server errors" | 3 s |
| 45 | Error | Type `30` | The words stand in the field | 2 s |
| 46 | Error | Click "Continue" | "We could not check your age. Try again." above "Continue", and the number stays | 30 s |
| 47 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 30 s |
| 48 | Error | Click "Continue" | The next screen | 30 s |
| 49 | Error | Look | Three screens cannot be forced here and are BLOCKED: "We could not record your agreement to the terms. Try again to continue." with "Try again" (the terms save fails after the age was saved), "The policies changed after this page loaded. Reload to review and accept the current version." with "Reload and review current policies", and "Something went wrong" with "Try Again", "Go Home" and the "contact@agiworkforce.com" link, which during an outage reads "We are having a problem right now" and links the "status page" | 3 s |
| 50 | Offline | Set up BROWSER-OFFLINE on "Confirm your age" | Chrome's Network panel says "Offline" | 5 s |
| 51 | Offline | Type `30` | The words stand in the field | 2 s |
| 52 | Offline | Click "Continue" | "We could not check your age. Try again." above "Continue", and the number stays | 30 s |
| 53 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 30 s |
| 54 | Offline | Click "Continue" | The next screen | 30 s |
| 55 | Refresh | Reload on "Confirm your age" | "Confirm your age" again with an empty "Your age" | 20 s |
| 56 | Refresh | Look | "This account can't be used" with "Contact support if this is a mistake" shows only to an account the server refused for age. A number under 18 typed on screen does not set it: BLOCKED unless such an account exists | 3 s |
| 57 | Empty | Type `17` on "Confirm your age" | The words stand in the field | 2 s |
| 58 | Empty | Click "Continue" | "You must be at least 18 years old to continue." and the three links | 5 s |
| 59 | Empty | Click "delete your account" | The page "Account" on its own, with "Delete account" and the tabs "Account", "Security", "Privacy" and "Billing"; never the age screen again | 30 s |
| 60 | Empty | Click the tab "Privacy" | "Export data" is on screen | 30 s |

### Pass

One account was made for each address, nobody under 18 or without the box ticked got in, and no error let a person past a screen.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the address used and the screen before and after.

### Reset

1. In each new account open Settings, Account, and delete the account, or ask the owner to remove the addresses from the test identity instance.
2. Set up GATE-NORMAL and BROWSER-ONLINE, and close the private windows.

## Flow ACCOUNT-SIGNUP-02: The two welcome steps

Covers: `web:/welcome`, `panel:web/onboarding-wizard`, `panel:web/starter-prompts`, `panel:web/terms-review-sign-out`, `panel:web/artifact-privacy-notice`

First run: to confirm

### Preconditions and visual anchors

- Start: a new account, window 1280 by 800, gate on Normal. Make one with `knowledge-base/70-qa/setup/web-local-kit/make-free-user.sh <address>`, set up SIGN-IN with that address, answer "Confirm your age" and "Finish signing in".
- State: the welcome steps were never finished for this account; a finished account is sent to the chat instead. A new account is led here once, after its first agreement to the terms, unless it came for another page. Later the address opens them until they are finished or skipped.
- Anchors: "Step 1 of 2", "What should we call you?", the field "Preferred name", the list "What best describes your work?", "Skip for now" and "Continue".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/welcome` | "Step 1 of 2", "What should we call you?", "This personalizes your chats. Change it anytime in settings.", the cursor in "Preferred name" with the grey words "Your name", and "Continue" greyed out | 20 s |
| 2 | Click "How this works" at the bottom of the card | Three points open: every chat starts with a model you pick; chats are saved to your history; your name and work shape replies | 3 s |
| 3 | Type `Kai` | "Continue" turns dark | 2 s |
| 4 | Click "Select one" | A list from "Software engineering" to "Other" | 3 s |
| 5 | Choose "Software engineering" | The list closes and shows it | 2 s |
| 6 | Click "Continue" | "Step 2 of 2", "What do you want to do first?", "We will suggest a few prompts to get you started." and five choices: "Write and debug code", "Write and edit", "Research and analyze", "Get things done at work", "Learn something new" | 3 s |
| 7 | Look | "This picks the suggestions below and nothing else. It is not saved to your account, and it does not label you or change which models you can use." with the link "Learn more"; "Start with one of these" with "Help me think through a decision", "Summarize a long document for me" and "Draft something for me to edit"; at the bottom "Back", "Skip for now" and "Finish" | 3 s |
| 8 | Click "Write and debug code" | It is selected and the suggestions change to "Review this function for bugs and edge cases", "Help me debug a failing test" and "Write unit tests for a module I paste in" | 3 s |
| 9 | Click "Back" | Step 1 with "Kai" and "Software engineering" still there | 3 s |
| 10 | Click "Continue" | Step 2 again | 3 s |
| 11 | Click "Finish" | "Finishing…", then the chat page | 30 s |
| 12 | Open `http://localhost:3000/welcome` | The chat page: the welcome steps do not come back | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW with a second new account | The gate's page says "Network gate: Slow" | 3 s |
| 14 | Loading | Open `http://localhost:3000/welcome` | After a wait of at least 5 seconds the card "Step 1 of 2" | 30 s |
| 15 | Loading | Type `Kai` in "Preferred name" at once | "Kai" is in the field | 2 s |
| 16 | Loading | Wait 10 seconds | "Kai" is still there: the saved values never overwrite what you typed | 12 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 18 | Repeated press | Clear the field "Preferred name" | The field is empty | 2 s |
| 19 | Repeated press | Type `Kai` | "Continue" turns dark | 2 s |
| 20 | Repeated press | Click "Continue" | "Start with one of these" is on screen | 2 s |
| 21 | Repeated press | Rapid-click "Help me think through a decision" | One chat page with "Help me think through a decision" in the message box, not sent. The gate counts one save | 30 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED with another new account on step 1 | The welcome card stays | 60 s |
| 23 | Session ends while idle | Click "Skip for now" | A red line on the card or the sign-in page; never the chat. The identity service decides which; write the words | 30 s |
| 24 | Session ends mid-action | Type `Half name` in "Preferred name" | The words stand in the field | 2 s |
| 25 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 30 s |
| 26 | Session ends mid-action | Click "Skip for now" in the first tab | A red line on the card or the sign-in page; never the chat. Write the words | 30 s |
| 27 | Input limits | Type only spaces in "Preferred name" | "Continue" stays greyed out | 2 s |
| 28 | Input limits | Paste 80 letters into "Preferred name" | Only 60 stay | 3 s |
| 29 | Input limits | Clear | The field is empty | 2 s |
| 30 | Input limits | Type `<b>سلام😀` | The characters as typed | 2 s |
| 31 | Empty | Open `http://localhost:3000/welcome` with another new account | "Step 1 of 2" with "Preferred name" empty and "Select one" | 20 s |
| 32 | Empty | Type `Kai` | "Continue" turns dark | 2 s |
| 33 | Empty | Click "Continue" | "Step 2 of 2" with no choice selected and the three general suggestions | 3 s |
| 34 | Error | Set up GATE-FAILING on step 2 | The gate's page says "Network gate: Server errors" | 3 s |
| 35 | Error | Click "Finish" | A red line above the choices: "The network gate answered instead of the server." or "Something went wrong on our side. Try again shortly." It depends on how long the page was open; write which. The step and your answers stay | 30 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 30 s |
| 37 | Error | Click "Finish" | The chat page | 30 s |
| 38 | Error | Set up GATE-FAILING with another new account on step 1 | The gate's page says "Network gate: Server errors" | 3 s |
| 39 | Error | Click "Skip for now" | A red line above "Preferred name": "The network gate answered instead of the server." or "Something went wrong on our side. Try again shortly." Write which. Step 1 stays | 30 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 41 | Error | Click "Skip for now" | The chat page | 40 s |
| 42 | Offline | Set up BROWSER-OFFLINE with another new account on step 2 | Chrome's Network panel says "Offline" | 5 s |
| 43 | Offline | Click "Finish" | A red line "You appear to be offline. Check your connection."; the card stays | 30 s |
| 44 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 30 s |
| 45 | Offline | Click "Finish" | The chat page | 30 s |
| 46 | Refresh | Reload with another new account on step 2 | Step 1 again with "Preferred name" empty; nothing was saved | 20 s |
| 47 | Refresh | Type `QA html` in the message box of a finished account | The words are in the box | 2 s |
| 48 | Refresh | Press Return | An answer with a small web page "Test page" | 20 s |
| 49 | Refresh | Click the card of the page in the answer | The panel beside the chat opens with "Saved to your account", "Got it" and "Privacy settings" | 10 s |
| 50 | Refresh | Click "Privacy settings" | The settings window opens on Privacy | 10 s |
| 51 | Refresh | Press Escape | The settings window closes; the note with "Got it" is still in the panel | 3 s |
| 52 | Refresh | Click "Got it" | The note is gone and the page stays in the panel | 2 s |
| 53 | Refresh | Reload | The chat again | 20 s |
| 54 | Refresh | Click the card of the page in the answer | The panel opens without "Saved to your account" | 10 s |
| 55 | Refresh | Look | "Sign out" is offered at the bottom of the age and terms screens, not on the two welcome steps | 3 s |

### Pass

The answers were saved once, skipping also left the welcome steps for good, and no error or reload let the steps vanish half done.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the name typed and the choice.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the new accounts in Settings, Account, or ask the owner to remove them.

## Flow ACCOUNT-SIGNUP-03: The invitation page

Covers: `web:/r/welcome`, `panel:web/frame-signup-error`

First run: to confirm

### Preconditions and visual anchors

- Start: a new private window at `http://localhost:3000/r/welcome`, window 1280 by 800, gate on Normal.
- State: no invite cookie yet: the window is new and private.
- Anchors: the small word "Invitation", a heading, "Referral terms", and the section "What the invite includes.".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/r/welcome` | "Your invite did not reach this browser." with "Open the invite link again in this browser, with cookies allowed, then create your account here." and only "Referral terms" | 15 s |
| 2 | Scroll to "What the invite includes." | Four rows: a Premium trial, "Reminder", "Your credits", "Your friend", and a line with the link "referral program terms" | 3 s |
| 3 | Click "referral program terms" | The referral terms page | 15 s |
| 4 | Go back | The invitation page | 10 s |
| 5 | Open `http://localhost:3000/r/ABCDEFGH` | The address becomes `/r/welcome` and the page says "A friend invited you to AGI." with "Create your account" and "Referral terms". Any code of this shape is accepted here | 30 s |
| 6 | Click "Create your account" | The sign-up page "Log in or sign up" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 7 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 8 | Loading | Open `http://localhost:3000/r/welcome` | After a wait of at least 5 seconds the whole invitation page; never a half page that stays | 30 s |
| 9 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 10 | Repeated press | Rapid-click "Referral terms" | One page of terms; Go back returns once | 15 s |
| 11 | Session ends while idle | Look | The page needs no account: nothing on it changes when a session ends | 3 s |
| 12 | Session ends mid-action | Set up SESSION-END while this page is open | The page is unchanged | 30 s |
| 13 | Input limits | Open `http://localhost:3000/r/welcome?x=<b>` | The same page; nothing from the address appears on it | 15 s |
| 14 | Empty | Look | Before an invite link was opened (steps 1 to 4) the page had no "Create your account" button | 3 s |
| 15 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 16 | Error | Reload | The invitation page as before: with server errors the gate still lets pages load | 30 s |
| 17 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 18 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 10 s |
| 19 | Offline | Reload | The browser's "no internet" page | 10 s |
| 20 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 15 s |
| 21 | Offline | Reload | The invitation page | 15 s |
| 22 | Refresh | Reload | The same page | 15 s |

### Pass

The page said honestly whether an invite arrived, and its terms links opened.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add whether an invite link was used.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and close the private window.
