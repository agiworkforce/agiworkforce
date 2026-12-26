# Settings, Usage

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The usage page of Settings, and what a chat says when Free runs out. Buying credits and auto-reload are in billing; the upgrade dialog and the warning line above a chat are in chat/limits-and-upgrade-cards.

## Covers

- `settings:web/usage`
- `panel:web/usage-section`

## Flow USAGE-01: Read the limits, the balances and the month

Covers: `settings:web/usage`, `panel:web/usage-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset premium` first, so nothing is used.
- Anchors: the message box; the account button at the bottom of the sidebar.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/usage` | The Settings window with the heading "Usage" and "Your limits, when they reset, and where your credits went." | 30 s |
| 2 | Look at the top of the page | A link "Learn more about usage limits", and "Billing history", drawn as a link, which opens the Billing page of Settings | 5 s |
| 3 | Look at the card "Plan usage limits" | The line "No usage yet. Your full limits are available." and four bars: "Current session", "This week", "Proprietary models", "This billing period" | 10 s |
| 4 | Look at the four bars | Each says "0% used" on the right and a share such as "100% left" below; "Proprietary models" adds "The everyday models Auto uses don't count." | 5 s |
| 5 | Look below the bars | A row "Responses running now" that reads "0 of" a number "at a time" | 10 s |
| 6 | Look at the foot of the card | "Last updated: " a time, and a button "Refresh" (read aloud "Refresh usage data") | 5 s |
| 7 | Look at the card "Credit balances" | "Past a plan limit, bonus credits go first, soonest to expire, then bought credits.", "Bonus credits" "None" with "Credits from referrals and promotions show here with the date they expire.", "Purchased credits" "None" with "Purchased credits expire 12 months after purchase, or 6 months in Japan." | 5 s |
| 8 | Look at the card "Monthly spend limit" | "Caps the credits used past your plan limits each month.", a button "Manage" and "No limit set · Auto-reload off" | 10 s |
| 9 | Click "Refresh" | The button is greyed while it reads, then "Last updated: " the time now | 10 s |
| 10 | Click "Buy credits" in the card "Credit balances" | The Billing page of the Settings window | 10 s |
| 11 | Set up SIGN-IN max | The account button shows your name | 15 s |
| 12 | Open `http://localhost:3000/settings/usage` | A card "This month" with "Resets " a date, and a bar "Video" with "0 of 300 seconds used" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 14 | Loading | Open `http://localhost:3000/settings/usage` | The heading "Usage" and one card "Loading your usage" with a turning ring; no bar, no "Unavailable" and no plan before the figures; then the page, with no jump of the heading | 40 s |
| 15 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 16 | Repeated press | Rapid-click "Refresh" | One read: the button greys at the first press; nothing else moves | 15 s |
| 17 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 18 | Session ends while idle | Look | No bar, balance or figure of the account | 20 s |
| 19 | Session ends mid-action | Reload | The sign-in page | 15 s |
| 20 | Session ends mid-action | Set up SIGN-IN premium | The account button shows your name | 15 s |
| 21 | Input limits | Resize the window to 390 by 844 | Every card fits, long lines wrap, no sideways scroll | 5 s |
| 22 | Empty | Set up SIGN-IN premium | The account button shows your name | 15 s |
| 23 | Empty | Open `http://localhost:3000/settings/usage` | A reset account reads "No usage yet. Your full limits are available." and "None" for both balances; no bar is missing | 30 s |
| 24 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 25 | Error | Click "Refresh" | A card "Could not load usage"; the bars keep their figures and the foot adds "(refresh failed)". A card "This month" with "Could not load this month’s usage." may show too | 15 s |
| 26 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 27 | Offline | Click "Refresh" | A card "Could not reach the server."; the figures stay | 15 s |
| 28 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 29 | Refresh | Reload | The same page with fresh figures and no error card | 30 s |

### Pass

Every window of the plan showed a share and a reset, never a number of credits, and a failed read said so without blanking the figures.

### Fail

Take a screenshot of the whole window, and write the step number, the account, the words and the figures shown.

### Reset

1. Set up GATE-NORMAL and resize to 1280 by 800.

## Flow USAGE-02: Watch the figures after a turn, up to the limit

Covers: `settings:web/usage`, `panel:web/usage-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/usage`, signed in as `window-nearly-full`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset window-nearly-full` first. The five-hour window is 95 percent used. In the chats of steps 4 and 9 choose the newest model with "Sonnet" in its name in the model menu.
- Anchors: the card "Plan usage limits"; the card "Where your usage went" at the foot.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at "Current session" | "95% used" on the right and "5% left · Resets in " a time, then the date and time in brackets | 15 s |
| 2 | Look at the status line | "Getting close. Some limits are nearly used up." | 5 s |
| 3 | Scroll to "Where your usage went" | A number of requests, for example "1 request"; write it down | 10 s |
| 4 | Open `http://localhost:3000/chat` | A new chat; a line above the message box says how much of this session is used | 20 s |
| 5 | Type `QA short` | The words are in the box | 2 s |
| 6 | Press Return | "Short answer from the test model." | 30 s |
| 7 | Open `http://localhost:3000/settings/usage` | The page reads again: "Current session" shows 95% or more, never less | 30 s |
| 8 | Scroll to "Where your usage went" | One request more than the number you wrote. A request still being counted shows as "1 request is still settling and not counted above." | 30 s |
| 9 | Open `http://localhost:3000/chat` | A new chat | 20 s |
| 10 | Type `QA short` | The words are in the box | 2 s |
| 11 | Press Return | The answer, or a refusal that names the limit. Repeat steps 10 and 11, about 20 times, until the refusal comes | 60 s |
| 12 | Open `http://localhost:3000/settings/usage` | "Limit reached. Use credits or wait for the reset below."; "Current session" says "100% used" in red and "Resets at " a time | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 14 | Loading | Reload | "Loading usage history" under "Where your usage went" until it arrives | 40 s |
| 15 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 16 | Repeated press | Triple-click "Refresh" | The figures do not change by pressing; nothing is charged | 15 s |
| 17 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 18 | Session ends while idle | Look | No bar or figure of the account | 20 s |
| 19 | Session ends mid-action | Reload | The sign-in page | 15 s |
| 20 | Session ends mid-action | Set up SIGN-IN window-nearly-full | The account button shows your name | 15 s |
| 21 | Input limits | Resize the window to 390 by 844 | The percent stays on the right of its bar and the reset wraps below | 5 s |
| 22 | Empty | Run `pnpm dev:accounts reset window-nearly-full` | Terminal says the account was reset | 30 s |
| 23 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 24 | Error | Open `http://localhost:3000/settings/usage` | No figure and no plan is made up: one card "Could not load usage" with "Try again", and no bars | 30 s |
| 25 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 26 | Offline | Click "Try again" | "Could not reach the server." with "Try again"; nothing else changes | 15 s |
| 27 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 28 | Refresh | Reload | The figures of the reset account: "95% used" again | 30 s |

### Pass

The share rose or stayed after a turn, the history gained the turn, and the limit said when it lifts.

### Fail

Take a screenshot of the usage page before and after the turn, and write both percents and both request counts.

### Reset

1. Set up GATE-NORMAL.
2. Delete the chats. Run `pnpm dev:accounts reset window-nearly-full`.

## Flow USAGE-03: Set and remove a monthly spend limit, and use a reset

Covers: `settings:web/usage`, `panel:web/usage-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/usage`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset premium` first. A reset keeps a monthly spend limit, so remove one that is there ("Manage", "Remove limit").
- Anchors: the card "Monthly spend limit" with "Manage".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Manage" | A field "Monthly limit in credits" with "Save limit" and "Cancel"; no "Remove limit" yet | 3 s |
| 2 | Click "Cancel" | "No limit set · Auto-reload off" again | 3 s |
| 3 | Click "Manage" | The field again, empty | 3 s |
| 4 | Type `100` | 100 in the field | 2 s |
| 5 | Click "Save limit" | The button says "Saving…", then the line "0 credits of 100 credits used this month · Auto-reload off" | 10 s |
| 6 | Click "Auto-reload off" | The Billing page of the Settings window | 10 s |
| 7 | Open `http://localhost:3000/settings/usage` | The limit of 100 credits is still there | 30 s |
| 8 | Click "Manage" | The field holds 100, and there is a button "Remove limit" | 3 s |
| 9 | Click "Remove limit" | A dialog "Remove your monthly limit?" with "Credits past your plan limits will no longer stop at 100 credits a month. You can set a new limit any time.", "Cancel" and "Remove limit" | 3 s |
| 10 | Click "Cancel" in the dialog | The dialog closes and the field still holds 100 | 3 s |
| 11 | Click "Remove limit" | The dialog again | 3 s |
| 12 | Click "Remove limit" in the dialog | The button says "Removing…", then "No limit set · Auto-reload off" | 10 s |
| 13 | Look for the card "Resets" | BLOCKED unless the operator switch for usage promotions is on: the card says "No resets right now" or "1 reset available", a sentence "A reset brings your 5-hour and weekly limits back to full.", and with a reset a button "Use reset" that asks "Use your reset?" and reads "Using reset…" while it works | 5 s |

The limit caps credits used past the plan in one month. The field takes whole numbers from 1 to 200,000,000.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 15 | Loading | Reload | "Loading spend limit…" in the card until the figure arrives; "Manage" is not there before it | 40 s |
| 16 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 17 | Repeated press | Click "Manage" | The field | 5 s |
| 18 | Repeated press | Type `50` | 50 in the field | 2 s |
| 19 | Repeated press | Rapid-click "Save limit" | One save: the gate counts one request and the line reads 50 credits | 15 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 21 | Session ends while idle | Look | No "Monthly spend limit" card and no field | 3 s |
| 22 | Session ends mid-action | Reload | The sign-in page again; the limit is not changed (step 24 reads it) | 15 s |
| 23 | Session ends mid-action | Set up SIGN-IN premium | The account button shows your name | 15 s |
| 24 | Input limits | Open `http://localhost:3000/settings/usage` | The limit reads 50 credits | 30 s |
| 25 | Input limits | Click "Manage" | The field holds 50 | 3 s |
| 26 | Input limits | Clear the field | The field is empty | 2 s |
| 27 | Input limits | Click "Save limit" | "Enter a whole number of credits, 1 or more." | 3 s |
| 28 | Input limits | Type `0` | 0 in the field | 2 s |
| 29 | Input limits | Click "Save limit" | The same sentence | 3 s |
| 30 | Input limits | Clear the field | The field is empty | 2 s |
| 31 | Input limits | Type `200000001` | The number is in the field | 2 s |
| 32 | Input limits | Click "Save limit" | "Enter a whole number of credits up to 200,000,000." | 10 s |
| 33 | Empty | Click "Remove limit" | The dialog "Remove your monthly limit?" | 3 s |
| 34 | Empty | Click "Remove limit" in the dialog | "No limit set · Auto-reload off" | 10 s |
| 35 | Error | Set up GATE-FAIL-ONCE | The page of the gate says "Network gate: One server error" | 2 s |
| 36 | Error | Click "Manage" | The field | 3 s |
| 37 | Error | Type `25` | 25 in the field | 2 s |
| 38 | Error | Click "Save limit" | A red sentence "The network gate answered instead of the server."; 25 stays in the field | 15 s |
| 39 | Error | Click "Save limit" | The line reads 25 credits | 15 s |
| 40 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 41 | Offline | Click "Manage" | The field holds 25 | 3 s |
| 42 | Offline | Click "Save limit" | A red sentence "Could not reach the server." | 15 s |
| 43 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 44 | Refresh | Reload | The line reads 25 credits; nothing from the offline try | 30 s |

### Pass

The limit saved, survived a reload, was removed only after a question, and bad numbers were refused with words.

### Fail

Take a screenshot of the card, and write the step number, the number typed and the words shown.

### Reset

1. Set up GATE-NORMAL.
2. Remove the limit with "Manage" and "Remove limit", which the reset does not, then run `pnpm dev:accounts reset premium`.

## Flow USAGE-04: See where usage went, download it and report a billing problem

Covers: `settings:web/usage`, `panel:web/usage-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/usage`, signed in as `window-nearly-full`, window 1280 by 800, gate on Normal.
- State: no mail key is set (README "Never"), so a report stays on this Mac. Make one turn with `QA short` in a new chat first.
- Anchors: the card "Where your usage went" with "Days", "Weeks" and "Months".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Where your usage went" | "Settled usage by UTC day, " two dates, then "Requests still settling are not counted yet.", a group "Group usage history by" with "Days" selected, a total of requests, and lists "By day", "By product area" and "By model" | 20 s |
| 2 | Click "Weeks" | "Settled usage by UTC week, Monday to Sunday", and "By week" with rows "Week of " a day | 10 s |
| 3 | Click "Months" | "Settled usage by UTC calendar month", and "By month" with a month and year | 10 s |
| 4 | Click "Days" | "By day" again | 10 s |
| 5 | Click "Download CSV" | A file named "usage-" two dates ".csv" is in the downloads | 15 s |
| 6 | Click "Report a billing problem" | A form: "Period" with "Everything shown (" two dates ")", "Request ID (optional)" with "From the request_id column of the CSV", "Invoice or charge reference (optional)" with "Invoice number, or the date and amount of the charge", "What looks wrong", "File report" and "Cancel" | 3 s |
| 7 | Click "Cancel" | The form closes | 3 s |
| 8 | Click "Report a billing problem" | The form, empty | 3 s |
| 9 | Click "File report" | "Describe what looks wrong so support knows what to check." | 3 s |
| 10 | Click the field "What looks wrong" | The cursor is in it | 2 s |
| 11 | Type `QA test report` | The words are in the field | 2 s |
| 12 | Click "File report" | "Filing report…", then "Report filed as “Billing discrepancy: usage from " a date " to " a date "”, with the usage record for that period attached." and "Support has been notified. Replies and status updates appear under Help." | 30 s |
| 13 | Look below that sentence | A link "Open Help" and a button "Done" | 3 s |
| 14 | Click "Done" | The form is gone | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 16 | Loading | Click "Weeks" | "Loading usage history"; "Download CSV" and the report button are gone until it arrives | 40 s |
| 17 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Click "Report a billing problem" | The form | 5 s |
| 19 | Repeated press | Click the field "What looks wrong" | The cursor is in it | 2 s |
| 20 | Repeated press | Type `QA twice` | The words are in the field | 2 s |
| 21 | Repeated press | Rapid-click "File report" | One report: the gate counts one request | 30 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself; the form is gone with it | 75 s |
| 23 | Session ends while idle | Set up SIGN-IN window-nearly-full | The account button shows your name | 15 s |
| 24 | Session ends mid-action | Open `http://localhost:3000/settings/usage` | The page | 30 s |
| 25 | Session ends mid-action | Click "Report a billing problem" | The form | 5 s |
| 26 | Session ends mid-action | Click the field "What looks wrong" | The cursor is in it | 2 s |
| 27 | Session ends mid-action | Type `QA lost` | The words are in the field | 2 s |
| 28 | Session ends mid-action | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself; no report is filed | 75 s |
| 29 | Session ends mid-action | Set up SIGN-IN window-nearly-full | The account button shows your name; the typed report is not kept | 15 s |
| 30 | Input limits | Open `http://localhost:3000/settings/usage` | The page | 30 s |
| 31 | Input limits | Click "Report a billing problem" | The form | 5 s |
| 32 | Input limits | Click the field "Request ID (optional)" | The cursor is in it | 2 s |
| 33 | Input limits | Type `abc` | The letters are in the field | 2 s |
| 34 | Input limits | Click the field "What looks wrong" | The cursor is in it | 2 s |
| 35 | Input limits | Type `QA <b>x</b> مرحبا` | The words show as typed, tags as text | 2 s |
| 36 | Input limits | Click "File report" | A red sentence "That request ID is not complete. Copy the whole value from the request_id column of the CSV."; the words stay and nothing is sent | 15 s |
| 37 | Input limits | Look at the fields "Invoice or charge reference (optional)" and "What looks wrong" | They take at most 200 and 4,000 characters; a longer paste is cut there | 10 s |
| 38 | Empty | Set up SIGN-IN lane-cli | The account button shows your name | 15 s |
| 39 | Empty | Open `http://localhost:3000/settings/usage` | On an account with no requests: "No settled usage in this period." with "Download CSV" still offered | 30 s |
| 40 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 41 | Error | Click "Weeks" | "Could not load your usage history." with "Try again" | 15 s |
| 42 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 43 | Offline | Click "Try again" under that sentence | The same sentence with "Try again" | 15 s |
| 44 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 45 | Refresh | Reload | The history with "Days" selected again | 30 s |

### Pass

The history grouped three ways, the file downloaded, and one report was filed with words that said what happened.

### Fail

Take a screenshot of the card, and write the step number, the grouping and the words shown.

### Reset

1. Set up GATE-NORMAL.
2. Delete the downloaded file and the chats. Run `pnpm dev:accounts reset window-nearly-full`.

## Flow USAGE-05: What a Free and a contract account see

Covers: `settings:web/usage`, `panel:web/usage-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free` first.
- Anchors: the message box; the account button at the bottom of the sidebar.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/usage` | The heading "Usage" and one card "Upgrade for more models and features" with a button "Upgrade"; no bars, balances, spend limit or history | 30 s |
| 2 | Click "Upgrade" | The Settings window closes and the way to a paid plan opens: a dialog about upgrading | 10 s |
| 3 | Press Escape | The chat | 3 s |
| 4 | Set up SIGN-IN enterprise | The account button shows your name | 15 s |
| 5 | Open `http://localhost:3000/settings/usage` | "Your usage allowances and billing are set by your workspace contract.", the usage bars and a link "View workspace usage" | 30 s |
| 6 | Click "View workspace usage" | The usage page of the workspace | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 7 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 8 | Loading | Open `http://localhost:3000/settings/usage` | "Loading your usage" with a turning ring, then the contract's page; never the Free card, bars or "Unavailable" first | 40 s |
| 9 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 10 | Repeated press | Set up SIGN-IN free | The account button shows your name | 15 s |
| 11 | Repeated press | Open `http://localhost:3000/settings/usage` | The Free card | 30 s |
| 12 | Repeated press | Triple-click "Upgrade" | One dialog about upgrading | 10 s |
| 13 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 14 | Session ends while idle | Reload | The sign-in page | 15 s |
| 15 | Session ends mid-action | Set up SIGN-IN free | The account button shows your name | 15 s |
| 16 | Input limits | Resize the window to 390 by 844 | The card fits with no sideways scroll | 5 s |
| 17 | Empty | Open `http://localhost:3000/settings/usage` | The Free card is the whole page: it is what an account with nothing to count shows. One that bought credits also sees "Credit balances" (flow CREDITS-03 in billing/auto-reload-and-free-credits) | 30 s |
| 18 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 19 | Error | Reload | One card "Could not load usage" with "Try again"; no Free card, no bars and no figure, because the plan is not known | 30 s |
| 20 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 21 | Offline | Click "Try again" | "Could not reach the server." with "Try again" | 15 s |
| 22 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 23 | Refresh | Reload | The Free card again | 30 s |

### Pass

A Free account saw no figures and one way up; a contract account was told its contract decides.

### Fail

Take a screenshot, and write the step number, the account and the words shown.

### Reset

1. Set up GATE-NORMAL and resize to 1280 by 800.

## Flow USAGE-06: Free runs out: the daily, weekly and monthly limit

Covers: `panel:web/usage-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `free-at-cap`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free-at-cap`, `pnpm dev:accounts reset free-week-full` and `pnpm dev:accounts reset free-month-full` first: the day, the week and the month of Free are used up, each on its own account. Reset them on the day of the run, because a full week or month empties as days pass. When one says the shared daily Free budget stopped it, all tests of the day on this Mac used it up: go on tomorrow. The notice must then say "Free cloud usage has reached today's shared limit and is paused until " and a date and time; "Free limit reached." with no time is FAIL. Free has 1,500 credits a day, 1,800 a week and 2,000 a month until 2027-01-01, and 50, 100 and 400 from then on; the screen never shows these numbers.
- Anchors: the message box; a notice above it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look above the message box | "Limit reached. Resets " a time, with a button "Upgrade" | 20 s |
| 2 | Look at the send button | The message box and the send button are greyed out | 5 s |
| 3 | Reload | The same notice and time again | 30 s |
| 4 | Click "Upgrade" in the notice | The way to a paid plan opens | 10 s |
| 5 | Press Escape | The chat with the notice | 3 s |
| 6 | Set up SIGN-IN free-week-full | "Limit reached. Resets " a weekday and a time a few days from now, not later today: the week is used up while today's window is open | 20 s |
| 7 | Set up SIGN-IN free-month-full | "Limit reached. Resets " a time later than the one of step 6. More than six days away it is written as a day, such as a month and a number | 20 s |
| 8 | Set up SIGN-IN free-at-cap | The first notice again | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 10 | Loading | Reload | The message box first; the notice arrives when the usage has been read | 40 s |
| 11 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 12 | Repeated press | Rapid-click the send button | Nothing is sent and the gate counts no message | 5 s |
| 13 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 14 | Session ends while idle | Look | No limit notice of the account | 15 s |
| 15 | Session ends mid-action | Reload | The sign-in page or the chat for visitors | 15 s |
| 16 | Session ends mid-action | Set up SIGN-IN free-at-cap | The chat with the notice again | 20 s |
| 17 | Input limits | Resize the window to 390 by 844 | The notice is one line beside "Upgrade": on a narrow box it shows "Resets " and the time only | 10 s |
| 18 | Empty | Run `pnpm dev:accounts reset free` | Terminal says the account was reset | 30 s |
| 19 | Empty | Set up SIGN-IN free | No notice above the message box | 20 s |
| 20 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 21 | Error | Reload | No notice is made up | 20 s |
| 22 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 23 | Offline | Reload | The browser says it cannot load the page | 15 s |
| 24 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 25 | Refresh | Set up SIGN-IN free-at-cap | The notice and the reset time are back | 30 s |

### Pass

The limit was said before anything was sent, with the time it lifts on this Mac's clock and one way up.

### Fail

Take a screenshot of the notice, and write the step number, the words, the time shown and the time on the Mac.

### Reset

1. Set up GATE-NORMAL and resize to 1280 by 800.
2. Run `pnpm dev:accounts reset free-at-cap`, `pnpm dev:accounts reset free-week-full` and `pnpm dev:accounts reset free-month-full`.
