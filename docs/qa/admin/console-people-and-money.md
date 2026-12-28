# Console: accounts, staff, refunds, feedback and plans

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-27

The staff console's work with people and what they pay. Costs and operations are in `admin/console-costs-and-operations.md`, controls over the service in `admin/console-service-and-safety.md`. Act only on test accounts, with Stripe in test mode.

## Covers

- `web:/admin`
- `panel:web/operator-dashboard-page`
- `panel:web/account-lookup-panel`
- `panel:web/feedback-inbox-panel`
- `web:/admin/staff`
- `web:/admin/staff/[role]`
- `panel:web/staff-role-shell`
- `panel:web/staff-access-panel`
- `panel:web/test-accounts-panel`
- `web:/admin/refunds`
- `panel:web/refund-operations-page`
- `panel:web/upgrade-access-panel`
- `panel:web/usage-promotions-panel`
- `panel:web/free-program-panel`
- `panel:web/waitlist-panel`

## Flow ADMIN-PEOPLE-01: Today, the tabs and one account

Covers: `web:/admin`, `panel:web/operator-dashboard-page`, `panel:web/account-lookup-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: act only on `lane-credits`, `lane-cli` and, for "Support access", `team-member`. A change asks you to sign in again: the code is `424242`.
- Anchors: the title "Founder console", the tabs "Today" to "Operations", "Staff access" and "Get help" beside the title, "Chat" in the row above.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin` | "Founder console" on "Today" with "Key numbers", "Signups, last 30 days", "Reports" (ratings are not counted) and "Beta applications" | 30 s |
| 2 | Click "Get help" | The staff help page | 20 s |
| 3 | Go back | The console on "Today" | 20 s |
| 4 | Click the tab "Accounts" | "Account email or id" with "Look up", "Clear usage for everyone" and a table of accounts with "Reset usage" and "Grant credit", side by side or one under the other from the same edge; "Plan" of a member with a seat names the plan and "through" its workspace | 30 s |
| 5 | Type the address of `lane-credits` in "Account email or id" | "Look up" is ready | 3 s |
| 6 | Click "Look up" | "Looking up…", then a card with "Plan" (for a seat "Team, through" the workspace, as the desk and the member's own app say), "Usage this period", "Banked resets", "Joined" and "Upgrade access"; the address holds `?account=` and the id, never the email | 30 s |
| 7 | Click "Copy account ID" | The button reads "Copied" | 3 s |
| 8 | Click "Reset usage" in the card | "Reset usage for" the address "?" saying it cannot be undone | 5 s |
| 9 | Click "Reset usage" in the question | A sign-in question, "Resetting…" on the table row when pressed there ("Granting…" for a grant, "Working…" for the reset of everyone), then "Cleared" an amount "of usage for" the address, or that there is no active credit period; the line stands under the pressed button, here and for every other button of this tab | 40 s |
| 10 | Type `1` in "Credits" | The field shows 1 | 3 s |
| 11 | Type `QA grant` in the "Reason" beside it | "Give credits" reacts. At phone width the field has a line of its own or room for about twenty letters | 3 s |
| 12 | Click "Give credits" | "Give" the amount "to" the address "?" saying they cannot be taken back | 5 s |
| 13 | Click "Give credits" in the question | "Gave" the amount "to" the address, after the sign-in question | 40 s |
| 14 | Click "Bank resets" | "Choose a reset promotion, a number of resets and a reason.", or "Banking resets needs an enabled reset promotion" where the button is absent | 5 s |
| 15 | Click "Use a banked reset" | "Use one of" the address "'s banked resets now?" | 5 s |
| 16 | Click "Cancel" | Nothing changes | 3 s |
| 17 | Click "Give upgrade access" | "Let" the address "upgrade?" | 5 s |
| 18 | Click "Give upgrade access" in the question | The button reads "Remove upgrade access" | 40 s |
| 19 | Click "Remove upgrade access" | "Take upgrade access away from" the address "?" | 5 s |
| 20 | Click "Remove upgrade access" in the question | "Give upgrade access" again | 40 s |
| 21 | Look for "Refund a payment" | A link to the refunds page with this account | 5 s |
| 22 | Type `QA` in "Reason, recorded with the change" | The word shows | 3 s |
| 23 | Click "Suspend" on the card of `lane-cli` | "Suspend" the address "?" saying every app refuses the account, a web plan stops renewing with nothing refunded, and an app store plan keeps charging; for a team plan also "Everyone with a seat on it loses the plan when the current period ends." | 5 s |
| 24 | Click "Suspend account" | "is suspended.", for a paid web plan also "Their web plan no longer renews", and the button "Restore" | 40 s |
| 25 | Click "Restore" | "Restore" the address "?" | 5 s |
| 26 | Click "Restore account" | "is restored.", and "Their web plan renews again." where the suspension had stopped it | 40 s |
| 27 | Look at "Support access" | "This account belongs to no workspace, so there is nothing to grant access to.", or the fields with "Request access" and a line that says which ticket is wanted; each access shows "Waiting for approval", "Approved", "Denied", "Revoked" or "Ended", the purpose and the data in words, "Reason:", "Asked" with the time and a link with the name of who asked ("you" for your own), and "Open the case" or the ticket as typed; a waiting one offers "Approve" and "Deny", your own only "Deny" and "another operator has to approve it", one older than eight hours only "Deny" and why, a given one "until" its end and "Revoke"; one past its end reads "Ended" without "Revoke", within half a minute also on an open page, whatever the clock of this computer says; a revoked one says "on" and when | 10 s |
| 28 | Type the address of `team-member` in "Account email or id" | "Look up" is ready | 3 s |
| 29 | Click "Look up" | The card, with "Support access" and the workspace of the member | 30 s |
| 30 | Choose "customer consent" in "Purpose" | The line under the fields says that the ticket is the support case in which a member, signed in, agreed | 3 s |
| 31 | Type the reference `AGI-` of a case that `team-member` wrote signed in, as the support desk shows it, in "Ticket reference" | The whole reference shows | 5 s |
| 32 | Type `QA: the member asked us to look` in "Reason, at least 20 characters" | The words show, and the line under the field says that the workspace's owners and admins read this and to name no other customer, no colleague and no member | 3 s |
| 33 | Click "Request access" | "Request support access to" the workspace "?" naming the data in words and that no page of the console shows conversations yet; its button "Request access" is not red | 5 s |
| 34 | Click "Request access" in the question | After the sign-in question, "Support access requested." under the button and a new line "Waiting for approval, customer consent, conversations" by "you", without "Approve". A ticket that does not count adds no line and says which it is: "No support case has this reference.", "Nothing in this support case counts as consent." (a visitor, words from before sign-in, a recovery request, an appeal) or "The person who wrote this support case is not an active member of this workspace with an open account now" | 40 s |
| 35 | Click "Open the case" on the new line | The support desk with that case | 30 s |
| 36 | Go back | The same account and the same request, not an empty field | 30 s |
| 37 | Click "Deny" on it | "Deny this support access?" | 5 s |
| 38 | Click "Deny" in the question | The line reads "Denied" with "Support access denied." under it, inside the window also when the button was at its lower edge; a refusal shows there at once, and under "Look up" when the line or its part of the page is gone; where another operator asked and has no name on record the link reads "an operator" | 20 s |
| 39 | Type `RESET ALL` in "Type RESET ALL USAGE to continue" (hint "RESET ALL USAGE") | "Reset all usage" stays greyed out. Never finish these words | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 40 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 41 | Loading | Open `http://localhost:3000/admin#accounts` | A spinner or "Loading…", never an empty table first | 40 s |
| 42 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 43 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 44 | Error | Reload | A red line and "Try again" where the table would be | 40 s |
| 45 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 46 | Error | Reload | The content again | 30 s |
| 47 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 48 | Repeated press | Type `nobody@example.com` in "Account email or id" | "Look up" is ready | 5 s |
| 49 | Repeated press | Rapid-click "Look up" | One question or one change, and the gate counts at most one request | 30 s |
| 50 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 51 | Session ends while idle | Type `nobody@example.com` in "Account email or id" | "Look up" is ready | 5 s |
| 52 | Session ends while idle | Click "Look up" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 53 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 54 | Session ends mid-action | Open `http://localhost:3000/admin#accounts` | The page | 30 s |
| 55 | Session ends mid-action | Type `nobody@example.com` in "Account email or id" | "Look up" is ready | 5 s |
| 56 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 57 | Session ends mid-action | Click "Look up" | Nothing is changed, as the page shows after signing in | 30 s |
| 58 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 59 | Offline | Type `nobody@example.com` in "Account email or id" | "Look up" is ready | 5 s |
| 60 | Offline | Click "Look up" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 61 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 62 | Input limits | Click the box "Account email or id" | The cursor is in it | 3 s |
| 63 | Input limits | Clear "Account email or id" | "Look up" is greyed out | 3 s |
| 64 | Input limits | Type `<b>سلام😀` in "Account email or id" | The characters show as typed | 3 s |
| 65 | Input limits | Click "Look up" | A red line that no account matches | 30 s |
| 66 | Empty | Look at "Credit ledger, newest first" of an account with no grant | "No credit transactions recorded." | 5 s |

### Pass

Each change asked first, named the account, happened once and was undone.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the account id and the notice.

### Reset

1. `pnpm dev:accounts reset lane-credits` and `lane-cli`, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-PEOPLE-02: Staff roles, limits and test accounts

Covers: `web:/admin/staff`, `web:/admin/staff/[role]`, `panel:web/staff-role-shell`, `panel:web/staff-access-panel`, `panel:web/test-accounts-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: give roles only to `lane-desktop` and take them back. A role needs a company email domain set on the server; without it the grant is refused.
- Anchors: "Staff access" with "Account id", "Role", "Grant role", "Current roles", "What staff may do on their own", "Test accounts".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Staff access" | "Loading staff access…", then the page | 30 s |
| 2 | Type the account id of `lane-desktop` in "Account id" | "Grant role" is ready | 3 s |
| 3 | Choose "Support" in "Role" (the lines are "Support", "Finance", "Operations", "Engineering", "Analyst") | The list shows it | 3 s |
| 4 | Click "Grant role" | "Give" the id "the Support role?" | 5 s |
| 5 | Click "Grant role" in the question | "Support role granted.", or a red line that says why it was refused; write which | 40 s |
| 6 | Click "Revoke" on the role (read as "Revoke the Support role from" the address) | "Revoke the Support role from" the address "?" | 5 s |
| 7 | Click "Revoke role" | "Support role revoked from" the address | 40 s |
| 8 | Type a new number in one limit | "Save limits" is ready | 3 s |
| 9 | Click "Save limits" | "Change what staff may do on their own?" with the old and new amount | 5 s |
| 10 | Click "Save limits" in the question | "Limits saved." and "Roll back the last change" | 40 s |
| 11 | Click "Roll back the last change" | "Roll back the last limit change?" | 5 s |
| 12 | Click "Roll back" | "Limits rolled back." and the old number | 40 s |
| 13 | Type the account id of `lane-vscode` in the "Account id" under "Test accounts" | The id shows | 3 s |
| 14 | Type `QA` in the "Reason" beside it | "Register" is ready | 3 s |
| 15 | Click "Register" | "Register" the id "as a test account?" | 5 s |
| 16 | Click "Register test account" | "Test account registered." | 40 s |
| 17 | Choose a plan in the list "Plan for" the address | "Serve" the address "as" the plan "?" | 5 s |
| 18 | Click "Cancel" | The list reads "Own plan (Free)" | 3 s |
| 19 | Click "Remove" (read as "Remove" the address "from the test accounts") | "Remove" the address "from the test accounts?" | 5 s |
| 20 | Click "Remove test account" | "Test account removed." | 40 s |
| 21 | Open `http://localhost:3000/admin/staff/support` | A page titled for support with "Support refund reviews" and "Refunds and disputes", or a not-found page; write which | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 23 | Loading | Open `http://localhost:3000/admin/staff` | "Loading staff access…" and "Loading test accounts…", never "No one holds a staff role." first | 40 s |
| 24 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 26 | Error | Reload | "Could not load the staff roles." or a line that the server failed, in red, and no empty list | 40 s |
| 27 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 28 | Error | Reload | The content again | 30 s |
| 29 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 30 | Repeated press | Type `user_qa` in "Account id" | "Grant role" is ready | 5 s |
| 31 | Repeated press | Rapid-click "Grant role" | One question or one change, and the gate counts at most one request | 30 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 33 | Session ends while idle | Type `user_qa` in "Account id" | "Grant role" is ready | 5 s |
| 34 | Session ends while idle | Click "Grant role" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 35 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 36 | Session ends mid-action | Open `http://localhost:3000/admin/staff` | The page | 30 s |
| 37 | Session ends mid-action | Type `user_qa` in "Account id" | "Grant role" is ready | 5 s |
| 38 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 39 | Session ends mid-action | Click "Grant role" | Nothing is changed, as the page shows after signing in | 30 s |
| 40 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 41 | Offline | Type `user_qa` in "Account id" | "Grant role" is ready | 5 s |
| 42 | Offline | Click "Grant role" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 43 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 44 | Input limits | Clear "Account id" | "Grant role" is greyed out | 3 s |
| 45 | Empty | Look at the test accounts with none | "No test accounts are registered." | 5 s |

### Pass

A role, a limit and a test account were added and removed, each after a question.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the role and id.

### Reset

1. Revoke every role you granted, remove test accounts, roll limits back, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-PEOPLE-03: Refunds, disputes and held credits

Covers: `web:/admin/refunds`, `panel:web/refund-operations-page`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin/refunds`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: `lane-credits` or `stripe-premium` with a Stripe test payment. "Clear hold" needs a purchase on hold (an early warning or a dispute from Stripe's test cards); without it those steps are BLOCKED.
- Anchors: "Refunds and disputes", "Requests waiting for a decision", "Find an account".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin/refunds` | "Loading the queue…", then requests or "No refund request is waiting." | 30 s |
| 2 | Look at a request | The amount with "plan payment" or "credit top-up", the reason, "Refund" or "Record ... refund" for a store, and "Decline"; a 14-day one says "14-day withdrawal: owed" with days left | 10 s |
| 3 | Click "Decline" on it | A box "Reason, sent to the customer" | 5 s |
| 4 | Click "Decline" in the box | "Say why. The customer sees this reason in their notification." | 5 s |
| 5 | Click "Cancel" | The box is gone | 3 s |
| 6 | Type the address of `lane-credits` in "Email, account id, customer id, payment intent id or charge id" | The address shows | 5 s |
| 7 | Click "Look up" | "Looking up…", then "Email", "Account", "Plan", "Stripe customer" and "Payments" | 30 s |
| 8 | Click "Refund" on a payment | A form "Refund" with the payment id, "Amount", "Reason Stripe records" and "Reason, recorded on the audit entry" | 5 s |
| 9 | Click "Refund" in the form | "A reason is required; it is written to the audit log with your account." | 5 s |
| 10 | Type `QA refund` in "Reason, recorded on the audit entry" | The words show | 3 s |
| 11 | Click "Refund" in the form | "Refund" the amount "?" saying it cannot be taken back | 5 s |
| 12 | Click "Cancel" in the question | Nothing was sent | 3 s |
| 13 | Click "Refund" in the form again | The same question | 5 s |
| 14 | Click "Refund" in the question | A sign-in question, then "Refund" an id and amount "is" with Stripe's word for it | 60 s |
| 15 | Look at "Credits on hold" | A field "How you checked it, for the audit log" and "Clear hold" per purchase; absent when nothing is held | 10 s |
| 16 | Click "Clear hold" with the field empty | "Write how you checked this purchase. The reason goes to the audit log." | 5 s |
| 17 | Type `QA checked` in the field | The words show | 3 s |
| 18 | Click "Clear hold" | "Clear this hold?" saying credits already spent cannot be taken back | 5 s |
| 19 | Click "Cancel" | The hold stays | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 21 | Loading | Open `http://localhost:3000/admin/refunds` | "Loading the queue…", never "No refund request is waiting." first | 40 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 23 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 24 | Error | Reload | In red, that the queue could not be read, "Someone may be waiting for a refund." and "Try again"; never "No refund request is waiting." | 40 s |
| 25 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 26 | Error | Reload | The content again | 30 s |
| 27 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 28 | Repeated press | Click "Look up" with the box empty | "Enter an email, account id, customer id, payment intent id or charge id." | 5 s |
| 29 | Repeated press | Rapid-click "Look up" | One question or one change, and the gate counts at most one request | 30 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 31 | Session ends while idle | Click "Look up" with the box empty | "Enter an email, account id, customer id, payment intent id or charge id." | 5 s |
| 32 | Session ends while idle | Click "Look up" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 33 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 34 | Session ends mid-action | Open `http://localhost:3000/admin/refunds` | The page | 30 s |
| 35 | Session ends mid-action | Click "Look up" with the box empty | "Enter an email, account id, customer id, payment intent id or charge id." | 5 s |
| 36 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 37 | Session ends mid-action | Click "Look up" | Nothing is changed, as the page shows after signing in | 30 s |
| 38 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 39 | Offline | Click "Look up" with the box empty | "Enter an email, account id, customer id, payment intent id or charge id." | 5 s |
| 40 | Offline | Click "Look up" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 41 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 42 | Input limits | Type `999999` in "Amount" of an open refund form | The field shows it | 3 s |
| 43 | Input limits | Click "Refund" in the form | "Enter an amount up to" the payment's amount | 5 s |
| 44 | Empty | Look up an account that never paid | "No completed payments." | 30 s |

### Pass

A decision needed a reason and a question, and one confirmation made one test refund.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the account and the amount.

### Reset

1. `pnpm dev:accounts reset lane-credits`, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-PEOPLE-04: Feedback

Covers: `panel:web/feedback-inbox-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin#feedback`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: one report sent by a test account ("Get help", "Send feedback") and one rating (the thumbs under an answer).
- Anchors: "Reports" and "Ratings", then "New", "Read", "Resolved", "All", each with a count, and the lists "Kind" and "Source".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin#feedback` | "Loading…", then the items under "New (" a number ")" | 30 s |
| 2 | Click "All" | Every report, 50 at a time with "Show more"; the rating is under "Ratings" | 20 s |
| 3 | Click "Diagnostics" on an item that has it | The diagnostic text opens | 3 s |
| 4 | Click "Open account" on an item | The Accounts tab with that account looked up | 30 s |
| 5 | Go back | The Feedback tab | 20 s |
| 6 | Click "Mark read" | "Marked read." | 20 s |
| 7 | Click "Mark resolved" | "Marked resolved." | 20 s |
| 8 | Click "Mark new" | "Marked new." | 20 s |
| 9 | Click "Reply with a ticket" on an item of a test account | "Open a support ticket for" the address "?" saying this feedback then has the status of the ticket, with nothing about email | 5 s |
| 10 | Click "Open ticket" | "Ticket opened. Reply to it in its case." and "Open the case" with its reference and status in place of the other buttons | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 12 | Loading | Open `http://localhost:3000/admin#feedback` | "Loading…", never "Nothing here." first | 40 s |
| 13 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 14 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 15 | Error | Reload | "Try again" under a red line, the filters without numbers | 40 s |
| 16 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 17 | Error | Reload | The content again | 30 s |
| 18 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 19 | Repeated press | Click "Read" | The read items | 5 s |
| 20 | Repeated press | Rapid-click "Mark new" | One question or one change, and the gate counts at most one request | 30 s |
| 21 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 22 | Session ends while idle | Click "Read" | The read items | 5 s |
| 23 | Session ends while idle | Click "Mark new" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 24 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 25 | Session ends mid-action | Open `http://localhost:3000/admin#feedback` | The page | 30 s |
| 26 | Session ends mid-action | Click "Read" | The read items | 5 s |
| 27 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 28 | Session ends mid-action | Click "Mark new" | Nothing is changed, as the page shows after signing in | 30 s |
| 29 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 30 | Offline | Click "Read" | The read items | 5 s |
| 31 | Offline | Click "Mark new" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 32 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 33 | Input limits | Look for a field to type in | There is none on this tab; "Kind" (first line "All kinds") and "Source" (first line "All apps") are lists, and "Show all feedback" shows only when one report was opened from its case | 5 s |
| 34 | Empty | Click a filter with nothing in it | "Nothing here." | 5 s |

### Pass

An item changed state and a ticket opened only after a question.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the item's subject.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the ticket in the support desk.

## Flow ADMIN-PEOPLE-05: Paid upgrades, promotions, the Free program and the waitlist

Covers: `panel:web/upgrade-access-panel`, `panel:web/usage-promotions-panel`, `panel:web/free-program-panel`, `panel:web/waitlist-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin#plans`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: codes start with "QA" and promotions with "qa-". Do not open upgrades to everyone on a shared server.
- Anchors: "Free program", "Paid upgrade access", "Access codes", "Usage promotions", "Waitlist".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin#plans` | The four panels after their spinners | 40 s |
| 2 | Look at "Free program" | The setting in words, "in the cohort", a tick "Early-access cohort on", "Cohort size", "Cohort ends, UTC", "Providers Free may not use, comma separated" and "Free features switched off" | 5 s |
| 3 | Type the next number up in "Cohort size" | "Save" is ready | 3 s |
| 4 | Click "Save" | "Change the Free program?" with the new setting | 5 s |
| 5 | Click "Save" in the question | "The Free program is updated." after the sign-in question | 40 s |
| 6 | Click "Roll back the last change" | "Roll the Free program back?" | 5 s |
| 7 | Click "Roll back" | The old size | 40 s |
| 8 | Click the tick "Early-access cohort on" | "Type pause free usage to confirm" appears and "Save" greys out | 5 s |
| 9 | Click the tick again | The box is gone | 3 s |
| 10 | Look at "Paid upgrades are" | "Open to everyone" with "Close paid upgrades", or "Behind the waitlist" with "Open paid upgrades to everyone" | 5 s |
| 11 | Click that button | A question that says what changes for new buyers | 5 s |
| 12 | Click "Cancel" | The state is unchanged | 3 s |
| 13 | Type `QACODE1` in "Code" (hint "Leave empty to generate one") | The code shows | 3 s |
| 14 | Type `1` in "Maximum redemptions" | The field shows 1 | 3 s |
| 15 | Choose a date in "Expires" | The field shows it | 5 s |
| 16 | Type `QA` in "Note" (hint "Who this code is for") | The word shows | 3 s |
| 17 | Click "Create access code" | "Issue an access code?" ("Working…" shows while a code is being made) | 5 s |
| 18 | Click "Issue code" | "Created QACODE1. Share it with the people it is for." | 40 s |
| 19 | Click "Disable" (read as "Disable QACODE1") | "Disable QACODE1?" | 5 s |
| 20 | Click "Disable code" | The row reads "Disabled" | 40 s |
| 21 | Look at "Usage promotions are" | "On" or "Off" with "Turn promotions off" or "Turn promotions on", and who changed it | 5 s |
| 22 | Type `qa-week` in "Name, lowercase with dashes" | The name shows | 3 s |
| 23 | Type `2026-12-31T00:00` in "Starts" | The field shows a date | 5 s |
| 24 | Type `2027-01-07T00:00` in "Ends" | The field shows a date | 5 s |
| 25 | Type `1` in "Most it may give away, in credits" | The field shows 1 | 3 s |
| 26 | Click one plan under "Plans" | It is ticked | 3 s |
| 27 | Click "Create promotion" | "Create qa-week?" saying "It is off, so nothing changes for anyone until it is switched on." | 5 s |
| 28 | Click "Create promotion" in the question | "Promotion created." and the row "Qa week" reads "Off" | 40 s |
| 29 | Click "Edit" on it | The form filled in, with "Save promotion" and "Cancel" | 5 s |
| 30 | Click "Cancel" | The empty form | 3 s |
| 31 | Look at "Waitlist" | The number "recorded", a table "Email", "Source", "Joined", "Consent on record", and "Paid plan upgrade waitlist" | 10 s |
| 32 | Click "Export CSV" | A CSV file downloads | 30 s |
| 33 | Look for "Load more entries" and "Load more accounts" | Shown only when a list is longer than one page | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 35 | Loading | Open `http://localhost:3000/admin#plans` | Spinners with "Reading the waitlist…" and "Reading paid upgrade access…", never "No access code exists yet." first | 40 s |
| 36 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 38 | Error | Reload | Red lines in each panel, and no empty table | 40 s |
| 39 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 40 | Error | Reload | The content again | 30 s |
| 41 | Refresh | Reload | The saved state, with every half-typed field empty | 30 s |
| 42 | Repeated press | Type `QACODE2` in "Code" | The code shows | 5 s |
| 43 | Repeated press | Rapid-click "Create access code" | One question or one change, and the gate counts at most one request | 30 s |
| 44 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 45 | Session ends while idle | Type `QACODE2` in "Code" | The code shows | 5 s |
| 46 | Session ends while idle | Click "Create access code" | Nothing changes; a red line or the sign-in page shows at the next request; write the words | 30 s |
| 47 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 48 | Session ends mid-action | Open `http://localhost:3000/admin#plans` | The page | 30 s |
| 49 | Session ends mid-action | Type `QACODE2` in "Code" | The code shows | 5 s |
| 50 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows the sign-in page | 30 s |
| 51 | Session ends mid-action | Click "Create access code" | Nothing is changed, as the page shows after signing in | 30 s |
| 52 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 53 | Offline | Type `QACODE2` in "Code" | The code shows | 5 s |
| 54 | Offline | Click "Create access code" | "You appear to be offline. Check your connection." and nothing changes | 20 s |
| 55 | Offline | Set up BROWSER-ONLINE | The old state still shows | 10 s |
| 56 | Input limits | Type `a b` in "Code" | The browser refuses the form at "Create access code" | 10 s |
| 57 | Empty | Look at a new server's promotions | "No usage promotion exists, so every plan keeps its own limits." | 5 s |

### Pass

Every switch and code asked first and was put back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the panel and value.

### Reset

1. Disable every "QA" code, roll the Free program back, then set up GATE-NORMAL and BROWSER-ONLINE.
