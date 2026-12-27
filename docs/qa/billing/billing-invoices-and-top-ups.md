# Settings, Billing: invoices, buying credits and referrals

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The Billing page, the invoices page, buying credits and referrals. Auto-reload, expiry and credits without a plan are in auto-reload-and-free-credits. Cancelling, refunds and disputes are in cancel-refunds-and-disputes; plans are in plans-and-upgrade.

## Covers

- `settings:web/billing`
- `panel:web/billing-section`
- `outside:stripe/billing-portal`
- `web:/billing/invoices`
- `panel:web/invoice-list`
- `panel:web/billing-payment-history`
- `panel:web/frame-billing-error`
- `panel:web/top-up-panel`
- `settings:web/referrals`
- `panel:web/referrals-section`

## Set up for this file

- **STRIPE-STACK.** In `apps/web/.env.local` the Stripe keys start `sk_test_` and `pk_test_`. Add `STRIPE_CHECKOUT_ENABLED=true`, `NEXT_PUBLIC_CHECKOUT_ENABLED=true`, `AGI_BILLING_WAITLIST_OPEN=1` and a `CRON_SECRET` of 32 characters or more. A key that starts `sk_live_` means stop and ask a person.
- **STRIPE-HOOKS.** In Terminal 8, signed in to the same Stripe test account with `stripe login`, run `stripe listen --all-snapshot --forward-to localhost:3001/api/stripe-webhook` (without `--all-snapshot` the command stops with an error, https://docs.stripe.com/cli/listen, read 2026-12-25; Stripe asks for version 1.51.0 or later). Put the `whsec_` secret it prints into `STRIPE_WEBHOOK_SECRET` in the same file, then restart the web server. Leave the command running.
- **Cards**, Stripe's test cards as https://docs.stripe.com/testing lists them (read 2026-12-25), with any later date and any three digits: paid `4242 4242 4242 4242`; "Generic decline" `4000 0000 0000 0002`; "Always authenticate", a 3-D Secure check on every payment, `4000 0027 6000 3184`; "Decline after attaching", which is saved and then refused at every charge, `4000 0000 0000 0341`; "Fraudulent (synchronous)", paid and disputed in the same moment, `4000 0000 0000 0259`. Never a real card.
- **STRIPE-PAGE.** A person types every card on Stripe's pages; an agent only watches. Before the first field, the page must show "Test mode" or "Sandbox"; Stripe's customer page (`billing.stripe.com`) shows neither, so there its address must hold `secret=test_`. If not, close it and stop.
- **PORTAL-CARD.** On Settings, Billing click "Manage cards", add the card named by the step on Stripe's page, make it the default, then go back to `http://localhost:3000/settings/billing`. A person types the card.

## Flow BILL-01: Read the Billing page as each kind of account

Covers: `settings:web/billing`, `panel:web/billing-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `stripe-premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset stripe-premium`; STRIPE-STACK is done.
- Anchors: the heading "Billing"; "Your plan, credits, and payment details."; "Premium plan".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the top | "How plans and billing work", "Premium plan", under it "Active" (Max shows "5x more usage than Premium" there), and buttons "Compare plans" and "Adjust plan" | 30 s |
| 2 | Look at the rows | "Status" "Active", "Billed through" "AGI Workforce (card on file)", "Renews on" a date, "Price" "$20/mo" | 10 s |
| 3 | Look at the buttons under the rows | "Manage billing" and, in red, "Cancel plan"; no "Switch to a smaller plan", because Premium is the smallest paid plan | 10 s |
| 4 | Look at "Payment" | The card's brand, "•••• 4242", "Default", "Expires " a month and year, and "Manage cards" | 15 s |
| 5 | Look at "Invoices" | A table "Date", "Total", "Status", "Actions" with "$20.00", "Paid" and a link "View"; an unpaid one reads "Pay", one not ready "Not issued yet" | 15 s |
| 6 | Scroll to the end of the page | "Buy credits", "Auto-reload", a switch "Keep going after a usage limit", "Credit history", "Credit purchases" and "Referrals" with a button "Show Referrals" that opens it | 15 s |
| 7 | Set up SIGN-IN free | The account button shows your name | 20 s |
| 8 | Open `http://localhost:3000/settings/billing` | "Free plan" with "Upgrade plan"; no "Status" rows and no "Payment" | 30 s |
| 9 | Look at the rest | "Invoices appear here once you are billed on a paid plan.", "Buy credits" with "Credit packs are available on paid plans." and "Premium adds " a list with "Compare plans", and "No credit activity yet." | 15 s |
| 10 | Set up SIGN-IN max | The account button shows your name | 20 s |
| 11 | Open `http://localhost:3000/settings/billing` | In place of the plan buttons: "This plan was set up for your account by AGI Workforce. Contact support to change it." with a link "Contact support"; "Invoices for this plan are not available here." | 30 s |
| 12 | Look for a plan bought in a phone app | BLOCKED: it shows "Manage in the App Store" or "Manage on Google Play" by the store, and says receipts are issued by the store | 2 s |
| 13 | Look for the page when the card list cannot be read | BLOCKED unless Stripe fails: "Payment method unavailable", "Open billing portal" and "Try again"; an account with no card reads "No card on file" with "Add payment method" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 15 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 16 | Loading | Open `http://localhost:3000/settings/billing` | Grey shapes first, then the plan, then "Loading credit history…" and "Loading auto-reload…" in their places | 45 s |
| 17 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Reload | The plan | 30 s |
| 19 | Repeated press | Rapid-click "Manage billing" | The button reads "Opening…"; one page of Stripe; the gate counts one request | 30 s |
| 20 | Session ends while idle | Open `http://localhost:3000/settings/billing` | The plan | 30 s |
| 21 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 22 | Session ends while idle | Look | No "Manage billing" button and no page of Stripe | 5 s |
| 23 | Session ends mid-action | Reload | The sign-in page | 15 s |
| 24 | Session ends mid-action | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 25 | Input limits | Resize the window to 390 by 844 | Every list stacks its rows, with each "View" and each amount in full; nothing scrolls sideways | 10 s |
| 26 | Empty | Open `http://localhost:3000/settings/billing` | "No credit activity yet." and "No credit purchases yet. Each one you make gets a receipt here." | 30 s |
| 27 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 28 | Error | Reload | "We couldn’t load your billing account. Your plan has not been changed." with "Try again"; never "Free plan" | 30 s |
| 29 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 30 | Offline | Click "Try again" | The same words | 15 s |
| 31 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 32 | Refresh | Click "Try again" | The plan again | 30 s |

### Pass

Each account saw only the controls its way of paying allows, and a failed load never claimed the plan had changed.

### Fail

Take a screenshot of the whole page, and write the step number, the account and the rows shown.

### Reset

1. Set up GATE-NORMAL and resize to 1280 by 800.

## Flow BILL-02: Invoices, receipts and the page of Stripe

Covers: `panel:web/billing-section`, `outside:stripe/billing-portal`, `web:/billing/invoices`, `panel:web/invoice-list`, `panel:web/billing-payment-history`, `panel:web/frame-billing-error`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `stripe-premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset stripe-premium`; STRIPE-STACK is done.
- Anchors: the table "Invoices"; the button "Manage billing".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "View" in the first row of "Invoices" | A new tab with Stripe's invoice in test mode | 30 s |
| 2 | Close the tab | The Billing page | 5 s |
| 3 | Click "Manage cards" | Stripe's customer page on "Overview"; the cards are under "Wallet" | 30 s |
| 4 | Look at the top of Stripe's page before anything is typed | The page shows no "Test mode" words; its address holds "secret=test_" | 5 s |
| 5 | Click Stripe's link that goes back | The Billing page of this Mac, where you came from | 20 s |
| 6 | Open `http://localhost:3000/billing/invoices` | "Invoices and receipts", a note with a link "billing settings", a table "Date", "Invoice", "Total", "Status", "Receipt" with "View" and "PDF", then "Credit purchases" | 30 s |
| 7 | Click "PDF" | The invoice file opens or is saved | 30 s |
| 8 | Click "Settings, Billing" | The Billing page | 20 s |
| 9 | Resize the window to 390 by 844 | The window is narrow | 3 s |
| 10 | Open `http://localhost:3000/billing/invoices` | A back link "Back to billing" at the top | 30 s |
| 11 | Click "Back to billing" | The Billing page | 20 s |
| 12 | Look at a receipt of a credit purchase | After flow BILL-03 the row under "Credit purchases" has "View receipt" (a refund row has "View") | 2 s |
| 13 | Look for the billing error page | BLOCKED: it shows only when the page crashes: "Something went wrong" with "Try again", "Go to chat" and "Contact support" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Resize the window to 1280 by 800 | The window is wide | 3 s |
| 15 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 16 | Loading | Open `http://localhost:3000/billing/invoices` | "Loading your invoices" and "Loading credit purchases…" | 45 s |
| 17 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Open `http://localhost:3000/settings/billing` | The Billing page | 30 s |
| 19 | Repeated press | Triple-click "Manage cards" | One page of Stripe | 30 s |
| 20 | Session ends while idle | Open `http://localhost:3000/billing/invoices` | The invoices | 30 s |
| 21 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 22 | Session ends mid-action | Reload | The sign-in page | 20 s |
| 23 | Session ends mid-action | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 24 | Input limits | Not applicable: these lists have nothing to type and show at most the newest invoices with a note about older ones. | - | - |
| 25 | Empty | Set up SIGN-IN free | The account button shows your name | 20 s |
| 26 | Empty | Open `http://localhost:3000/billing/invoices` | "No invoices yet. A paid plan produces one each billing period, and it appears here." and "No credit purchases yet. Each one you make gets a receipt here." | 30 s |
| 27 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 28 | Error | Reload | A sentence about a failure on our side, ending "Your receipts are also available from the billing portal in Settings.", with "Try again" | 30 s |
| 29 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 30 | Offline | Click the first "Try again" | "Could not reach the server." in that block | 15 s |
| 31 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 32 | Refresh | Reload | Both lists without errors | 30 s |

### Pass

Every payment had a receipt to open, and the page of Stripe was in test mode.

### Fail

Take a screenshot (of our pages; on Stripe's never of a card number), and write the step number and the words.

### Reset

1. Set up GATE-NORMAL and resize to 1280 by 800. Change nothing on Stripe's page.

## Flow BILL-03: Buy credits: packs, another amount, limits and a test payment

Covers: `panel:web/top-up-panel`, `panel:web/billing-section`, `panel:web/billing-payment-history`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `lane-credits`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset lane-credits`; STRIPE-STACK and STRIPE-HOOKS are done. While its oldest Stripe payment is younger than 7 days it may add at most $50 in all. After that steps 12 and 41 are BLOCKED: a reset does not make the payment young again, only a new customer does.
- Anchors: the block "Buy credits" with five packs and "Other amount".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the block "Buy credits" | "Credits you buy are added to your balance", "Purchased credits expire 12 months after purchase, or 6 months in Japan.", "refund policy" and "Up to $2,000 a day." | 30 s |
| 2 | Look at the packs | "800 credits" "$10", "1,600 credits" "$20", "4,000 credits" "Save 5%" "$47.50", "8,000 credits" "Save 10%" "$90", "20,000 credits" "Save 10%" "$225" | 5 s |
| 3 | Look under the packs | "$10, Tax calculated at checkout", "Buy 800 credits", and "Max gives you more usage for the money than this pack." with "See Max" | 5 s |
| 4 | Click "Other amount" | A field "Amount in US dollars" with "$" and "Whole dollars from $10 to $1,000"; "Buy credits" greyed and "Choose a pack or enter an amount" | 3 s |
| 5 | Type `9` | Still greyed, the same hint | 2 s |
| 6 | Clear the field | The field is empty | 2 s |
| 7 | Type `10.5` | Greyed: only whole dollars | 2 s |
| 8 | Clear the field | The field is empty | 2 s |
| 9 | Type `1001` | Greyed, the same hint | 2 s |
| 10 | Clear the field | The field is empty | 2 s |
| 11 | Type `1000` | "80,000 credits for $900, save 10%" and "Buy 80,000 credits" | 2 s |
| 12 | Click "Buy 80,000 credits" | "Until your first payment is 7 days old, you can add up to $50. Choose a smaller amount." | 30 s |
| 13 | Click "800 credits" | "$10" and "Buy 800 credits" | 3 s |
| 14 | Click "Buy 800 credits" | Stripe's payment page for "AGI top-up, 800 credits" at $10 | 30 s |
| 15 | Look at the top of Stripe's page before anything is typed | It shows "Test mode" or "Sandbox" | 5 s |
| 16 | Click Stripe's link that goes back | A toast "Top-up checkout was canceled. No balance was added." | 20 s |
| 17 | Open `http://localhost:3000/settings/billing` | The Billing page | 30 s |
| 18 | Click "Buy 800 credits" | Stripe's page again; the earlier one is no longer usable | 30 s |
| 19 | Type the declined card `4000 0000 0000 0002` with a later date and `123` (a person) | The card is in the form | 60 s |
| 20 | Click the terms box on Stripe's page | It is ticked | 5 s |
| 21 | Click Stripe's pay button | Stripe says the card was declined; nothing is added | 30 s |
| 22 | Type `4000 0027 6000 3184` in place of it (a person) | The card is in the form | 60 s |
| 23 | Click Stripe's pay button | A test window that asks to confirm or fail the payment | 30 s |
| 24 | Click its button that completes the check | A toast "Top-up payment received. Your balance updates after payment confirmation." on this Mac | 60 s |
| 25 | Open `http://localhost:3000/settings/billing` | "Credit history" has a row of +800 credits, and "Credit purchases" a row "800 credits", "$10.00", "Paid", "View receipt" | 60 s |
| 26 | Look at the switch "Keep going after a usage limit" | Its line ends "800 credits available." | 10 s |
| 27 | Click the switch | It changes and stays so | 10 s |
| 28 | Click the switch | Back as before | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 30 | Loading | Click "Buy 800 credits" | The button shows it is working and cannot be pressed again, then Stripe's page | 45 s |
| 31 | Loading | Go back | The Billing page | 30 s |
| 32 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 33 | Repeated press | Rapid-click "Buy 800 credits" | One page of Stripe; the gate counts one top-up request | 30 s |
| 34 | Session ends while idle | Go back | The Billing page | 30 s |
| 35 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 36 | Session ends mid-action | Look | No "Buy 800 credits" button and no page of Stripe | 5 s |
| 37 | Session ends mid-action | Set up SIGN-IN lane-credits | The account button shows your name | 20 s |
| 38 | Input limits | Open `http://localhost:3000/settings/billing` | The Billing page | 30 s |
| 39 | Input limits | Click "Other amount" | The amount field | 3 s |
| 40 | Input limits | Type `41` | "3,280 credits for $41" and "Buy 3,280 credits" | 3 s |
| 41 | Input limits | Click "Buy 3,280 credits" | "Until your first payment is 7 days old, you can add up to $40. Choose a smaller amount." | 30 s |
| 42 | Empty | Clear the field "Amount in US dollars" | "Buy credits" greyed | 3 s |
| 43 | Error | Set up GATE-FAIL-ONCE | The page of the gate says "Network gate: One server error" | 2 s |
| 44 | Error | Click "800 credits" | The pack is selected | 3 s |
| 45 | Error | Click "Buy 800 credits" | "The network gate answered instead of the server." under the button | 15 s |
| 46 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 47 | Offline | Click "Buy 800 credits" | "Could not reach the server." | 15 s |
| 48 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 49 | Refresh | Reload | The balance of 800 credits and one purchase row, no error | 45 s |

### Pass

One test payment added 800 credits with one receipt; refused, abandoned and over-limit tries added nothing.

### Fail

Take a screenshot, and write the step number, the amount, the words and the balance before and after.

### Reset

1. Set up GATE-NORMAL. Run `pnpm dev:accounts reset lane-credits`.

## Flow BILL-04: The invite link and referral progress

Covers: `settings:web/referrals`, `panel:web/referrals-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/referrals`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset premium`. Send the link to nobody.
- Anchors: the Billing page with the heading "Referrals" below it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/referrals` | Settings on Billing, at "Referrals": "Friends get " a number of days " of Premium free." and what each gets. The title "Settings" and the x are in sight; look again with PHONE-WIDTH, then go back to 1280 by 800 | 30 s |
| 2 | Look at "Your invite link" | A field with the link (named "Invite link"), "Copy link" and "Share" | 15 s |
| 3 | Click "Copy link" | "Invite link copied." | 5 s |
| 4 | Click "Share" | The Mac's share list | 5 s |
| 5 | Press Escape | The list closes; nothing was sent | 3 s |
| 6 | Look for "Email invite" | BLOCKED in Chrome on a Mac: a browser with no share list shows it in place of "Share" | 2 s |
| 7 | Scroll down | "Your progress" with "Friends joined", "Subscribed", "Credits earned", "Bonus credits left"; "Friends" with "No one has joined with your link yet. Friends who sign up with it appear here." | 10 s |
| 8 | Scroll to "How it works" | Five rules and a sentence with a link "referral program terms" | 5 s |
| 9 | Click "referral program terms" | The terms page | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 11 | Loading | Open `http://localhost:3000/settings/referrals` | "Loading your referrals" with a turning ring | 45 s |
| 12 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 13 | Repeated press | Open `http://localhost:3000/settings/referrals` | The link | 30 s |
| 14 | Repeated press | Rapid-click "Copy link" | "Invite link copied." once | 5 s |
| 15 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 16 | Session ends while idle | Look | No invite link and no "Copy link" | 5 s |
| 17 | Session ends mid-action | Reload | The sign-in page | 15 s |
| 18 | Session ends mid-action | Set up SIGN-IN premium | The account button shows your name | 20 s |
| 19 | Input limits | Open `http://localhost:3000/settings/referrals` | The link | 30 s |
| 20 | Input limits | Click the invite link field | The whole link is selected and cannot be changed | 3 s |
| 21 | Empty | Look at "Friends" | The sentence "No one has joined with your link yet." | 10 s |
| 22 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 23 | Error | Reload | A box "Referrals could not load" with a sentence and "Try again" | 30 s |
| 24 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 25 | Offline | Click "Try again" | The box again with "Could not reach the server." | 15 s |
| 26 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 27 | Refresh | Click "Try again" | The same link as before | 30 s |

### Pass

The link copied, stayed the same, and nothing left the Mac.

### Fail

Take a screenshot of the section, and write the step number and the words.

### Reset

1. Set up GATE-NORMAL. Run `pnpm dev:accounts reset premium`.
