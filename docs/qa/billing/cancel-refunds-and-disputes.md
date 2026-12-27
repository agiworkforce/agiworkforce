# Cancel, come back, failed renewals, refunds and disputes

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

Everything that takes a plan or money back: cancelling and resuming, switching down, a refused renewal, refunds, disputes and the trial link. Buying is in plans-and-upgrade and billing-invoices-and-top-ups.

## Covers

- `panel:web/billing-plan-notices`
- `panel:web/billing-section`
- `panel:web/own-plan-panel`
- `panel:web/plan-owner-notice`
- `dialog:web/downgrade-review`
- `web:/payment-failure`
- `outside:stripe/billing-portal`
- `web:/refund-policy`
- `panel:web/refund-request-form`
- `web:/trial/cancel`
- `panel:web/trial-cancel-controls`

## Set up for this file

- **STRIPE-STACK.** In `apps/web/.env.local` the Stripe keys start `sk_test_` and `pk_test_`. Add `STRIPE_CHECKOUT_ENABLED=true`, `NEXT_PUBLIC_CHECKOUT_ENABLED=true`, `AGI_BILLING_WAITLIST_OPEN=1` and a `CRON_SECRET` of 32 characters or more. A key that starts `sk_live_` means stop and ask a person.
- **STRIPE-HOOKS.** In Terminal 8, signed in to the same Stripe test account with `stripe login`, run `stripe listen --all-snapshot --forward-to localhost:3001/api/stripe-webhook` (without `--all-snapshot` the command stops with an error, https://docs.stripe.com/cli/listen, read 2026-12-25; Stripe asks for version 1.51.0 or later). Put the `whsec_` secret it prints into `STRIPE_WEBHOOK_SECRET` in the same file, then restart the web server. Leave the command running.
- **Cards**, Stripe's test cards as https://docs.stripe.com/testing lists them (read 2026-12-25), with any later date and any three digits: paid `4242 4242 4242 4242`; "Generic decline" `4000 0000 0000 0002`; "Always authenticate", a 3-D Secure check on every payment, `4000 0027 6000 3184`; "Decline after attaching", which is saved and then refused at every charge, `4000 0000 0000 0341`; "Fraudulent (synchronous)", paid and disputed in the same moment, `4000 0000 0000 0259`. Never a real card.
- **STRIPE-PAGE.** A person types every card on Stripe's pages; an agent only watches. Before the first field, the page must show "Test mode" or "Sandbox"; Stripe's customer page (`billing.stripe.com`) shows neither, so there its address must hold `secret=test_`. If not, close it and stop.
- **PORTAL-CARD.** On Stripe's page for cards, add the card named by the step and make it the default. A person types the card.

## Flow CANCEL-01: Cancel at the end of the period, then come back

Covers: `panel:web/billing-plan-notices`, `panel:web/billing-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `stripe-premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset stripe-premium`; STRIPE-STACK and STRIPE-HOOKS are done. Stripe's test portal allows cancelling at the end of the period.
- Anchors: "Premium plan"; "Cancel plan" in red.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Cancel plan" | Stripe's page that asks to confirm the cancellation | 30 s |
| 2 | Look at the top of Stripe's page before anything is pressed | The page shows no "Test mode" words; its address holds "secret=test_" | 5 s |
| 3 | Click Stripe's button that cancels the plan (a person) | Stripe says the plan will end on a date | 30 s |
| 4 | Click Stripe's link that goes back | The Billing page of this Mac, where you came from | 20 s |
| 5 | Open `http://localhost:3000/settings/billing` | "Your Premium plan ends on " a date ".", "You keep Premium features and credits until then. After that, your account moves to Free; your chats, projects and files stay." and "Resume Premium"; the row "Ends on"; no "Cancel plan" | 45 s |
| 6 | Click "Resume Premium" | The button works, then the notice is gone, the row reads "Renews on" and "Cancel plan" is back | 30 s |
| 7 | Click "Manage billing" | Stripe's page shows the plan renewing again | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 9 | Loading | Open `http://localhost:3000/settings/billing` | The plan first, then the date and notices; "Cancel plan" never shows together with "ends on" | 45 s |
| 10 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 11 | Repeated press | Rapid-click "Cancel plan" | One page of Stripe; the gate counts one request | 30 s |
| 12 | Session ends while idle | Go back | The Billing page | 30 s |
| 13 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 14 | Session ends mid-action | Look | No "Cancel plan" button and no page of Stripe | 5 s |
| 15 | Session ends mid-action | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 16 | Input limits | Not applicable: cancelling and resuming are buttons; this screen has nothing to type. | - | - |
| 17 | Empty | Set up SIGN-IN free | The account button shows your name | 20 s |
| 18 | Empty | Open `http://localhost:3000/settings/billing` | No "Cancel plan" and no notice on a Free account | 30 s |
| 19 | Error | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 20 | Error | Open `http://localhost:3000/settings/billing` | The plan | 30 s |
| 21 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 22 | Error | Reload | "We couldn’t load your billing account. Your plan has not been changed." with "Try again" | 30 s |
| 23 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 24 | Offline | Click "Try again" | The same words | 15 s |
| 25 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 26 | Refresh | Click "Try again" | The page with the same plan notices as before the failure | 30 s |

### Pass

The plan stayed usable until the date, the page said so, and one press brought the renewal back.

### Fail

Take a screenshot of the Billing page, and write the step number, the date shown and the date in the Stripe Dashboard.

### Reset

1. Set up GATE-NORMAL. Run `pnpm dev:accounts reset stripe-premium`.

## Flow CANCEL-02: Switch to a smaller plan, and keep the current one instead

Covers: `dialog:web/downgrade-review`, `panel:web/billing-plan-notices`, `panel:web/billing-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `stripe-premium`, window 1280 by 800, gate on Normal.
- State: first upgrade this account to Max as flow PLANS-05 does, without its promotion code. STRIPE-STACK and STRIPE-HOOKS are done.
- Anchors: "Max plan"; "Switch to a smaller plan".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Switch to a smaller plan" | A dialog "Switch to Premium" with "Checking your plan…" and "Loading plan options", then "Premium starts on " a date ", at the end of your current billing period. You keep Max and its credits until then, and nothing is charged today." | 30 s |
| 2 | Look at the box in the dialog | "Price" with "Plan price, plus tax" from the $100 price to the $20 price, "Usage", "Limits", "Not included in Premium" where something is lost, and "Your chats, projects and files stay. You can keep Max any time before the switch from Settings, Billing." | 10 s |
| 3 | Click "Keep Max" | The dialog closes; nothing changed | 5 s |
| 4 | Click "Switch to a smaller plan" | The dialog again | 30 s |
| 5 | Click "Switch on " the date | The dialog closes and the page says "Your plan switches to Premium on " a date ", at " the price " plus tax.", "You keep Max and its credits until then." and "Keep Max" | 30 s |
| 6 | Open `http://localhost:3000/pricing` | The Premium card has "Switch to Premium" | 30 s |
| 7 | Click "Switch to Premium" | The same dialog | 30 s |
| 8 | Press Escape | The dialog is gone | 5 s |
| 9 | Open `http://localhost:3000/upgrade/ultra` | In red "You have a plan change scheduled for your renewal, so this plan cannot be upgraded yet. Nothing was charged. Keep your current plan in Settings > Billing, then upgrade."; "Subscribe to Ultra" is greyed | 30 s |
| 10 | Click "Go to billing settings" | Settings, Billing | 15 s |
| 11 | Open `http://localhost:3000/settings/billing` | The scheduled notice is still there | 30 s |
| 12 | Click "Keep Max" | The notice is gone | 30 s |
| 13 | Look for the other words | BLOCKED or seen only in other states: "No smaller plan is available in your billing currency right now.", or the reason why not with a button "Close"; yearly plans, which are no longer sold, offer "Switch to monthly billing" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 15 | Loading | Click "Switch to a smaller plan" | "Checking your plan…" and a ring; no switch button before the plan is read | 45 s |
| 16 | Loading | Press Escape | The dialog is gone | 5 s |
| 17 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Click "Switch to a smaller plan" | The dialog | 30 s |
| 19 | Repeated press | Rapid-click "Switch on " the date | One change: the gate counts one request and one notice shows | 30 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 21 | Session ends mid-action | Look | No "Keep Max" button; the switch stays scheduled | 5 s |
| 22 | Session ends mid-action | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 23 | Input limits | Not applicable: the dialog only chooses among the plans offered and has no field. | - | - |
| 24 | Empty | Open `http://localhost:3000/settings/billing` | With a switch scheduled, no "Switch to a smaller plan" button | 30 s |
| 25 | Error | Click "Keep Max" | The notice is gone | 30 s |
| 26 | Error | Set up GATE-FAIL-ONCE | The page of the gate says "Network gate: One server error" | 2 s |
| 27 | Error | Click "Switch to a smaller plan" | The dialog | 30 s |
| 28 | Error | Click "Switch on " the date | "The network gate answered instead of the server." in the dialog; nothing changed | 30 s |
| 29 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 30 | Offline | Click "Switch on " the date | "Could not reach the server." | 15 s |
| 31 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 32 | Refresh | Reload | No dialog and no scheduled notice | 30 s |

### Pass

The dialog showed what would be lost before anything changed, nothing was charged, and the switch could be undone.

### Fail

Take a screenshot of the dialog, and write the step number, the date and the prices shown.

### Reset

1. Set up GATE-NORMAL. Run `pnpm dev:accounts reset stripe-premium`.

## Flow CANCEL-03: A month passes: a refused renewal, paying it, and the end of a plan

Covers: `panel:web/billing-plan-notices`, `panel:web/billing-section`, `web:/payment-failure`, `outside:stripe/billing-portal`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free`; STRIPE-STACK and STRIPE-HOOKS are done. A person runs the Terminal lines; CLOCK_ID and CUSTOMER_ID are the ids the lines print. The clock commands are Stripe's own (https://docs.stripe.com/api/test_clocks/create and `/advance`, read 2026-12-25): a clock only moves forward, and with a monthly plan at most two months at a time.
- Anchors: "Free plan".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `set -a; . apps/web/.env.local; set +a` | Terminal is ready | 5 s |
| 2 | Run `stripe test_helpers test_clocks create --frozen-time=$(date +%s)` | An id that starts "clock_" | 20 s |
| 3 | Run `stripe customers create --test-clock=CLOCK_ID --email=agi-dev-free+clerk_test@example.com` | An id that starts "cus_", with "livemode": false | 20 s |
| 4 | Run `psql "$DATABASE_URL" -c "update public.profiles set stripe_customer_id = 'CUSTOMER_ID' where email = 'agi-dev-free+clerk_test@example.com'"` | "UPDATE 1" | 20 s |
| 5 | Open `http://localhost:3000/pricing` | The plan cards | 30 s |
| 6 | Click "Get Premium" | Stripe's payment page | 30 s |
| 7 | Look at the top of Stripe's page before anything is pressed | It shows "Test mode" or "Sandbox" | 5 s |
| 8 | Type `4242 4242 4242 4242` with a later date and `123` (a person) | The card is in the form | 60 s |
| 9 | Click the terms box on Stripe's page | It is ticked | 5 s |
| 10 | Click Stripe's button that subscribes | "Welcome to Premium" | 60 s |
| 11 | Open `http://localhost:3000/settings/billing` | "Manage cards" in "Payment" | 30 s |
| 12 | Click "Manage cards" | Stripe's page for cards | 30 s |
| 13 | Set up PORTAL-CARD with `4000 0000 0000 0341` (a person) | The card ending 0341 is listed | 90 s |
| 14 | Look at the subscription in the Stripe Dashboard, test mode (a person sets its payment method to 0341) | The subscription shows the card ending 0341 | 90 s |
| 15 | Run `stripe test_helpers test_clocks advance CLOCK_ID --frozen-time=$(( $(date +%s) + 32*86400 ))` | The clock is "advancing", then "ready"; Terminal 8 shows a failed invoice payment | 180 s |
| 16 | Open `http://localhost:3000/settings/billing` | "Status" "Past due", "Your last Premium payment didn’t go through, so the plan is past due.", "Update payment method", "Pay $20.00 now" (with tax added where it applies) and "Self-serve plans have no grace period" | 45 s |
| 17 | Click "why a payment fails and what to do" | A new tab: "Payment didn’t go through." with "If a renewal failed", "Open billing", "If you were starting a new plan", "See plans" and "contact@agiworkforce.com" | 20 s |
| 18 | Close the tab | The Billing page | 5 s |
| 19 | Open `http://localhost:3000/pricing` | "Your last payment didn’t go through." with a link "Billing", and "Update payment" on the paid cards | 30 s |
| 20 | Open `http://localhost:3000/upgrade` | "Your last Premium payment didn’t go through. Settle it in Billing, then upgrade." and "Open billing" | 30 s |
| 21 | Click "Open billing" | The Billing page | 20 s |
| 22 | Click "Update payment method" | Stripe's page for cards | 30 s |
| 23 | Set up PORTAL-CARD with `4242 4242 4242 4242` (a person) | "4242" is the default | 90 s |
| 24 | Click "Pay $20.00 now" | A new tab with Stripe's invoice and a way to pay it | 30 s |
| 25 | Click Stripe's button that pays with the card ending 4242 (a person) | Stripe says it is paid | 60 s |
| 26 | Close the tab | The Billing page | 5 s |
| 27 | Reload | "Status" "Active" and no red notice | 45 s |
| 28 | Click "Cancel plan" | Stripe's page to confirm | 30 s |
| 29 | Click Stripe's button that cancels the plan (a person) | It will end on a date | 30 s |
| 30 | Run `stripe test_helpers test_clocks advance CLOCK_ID --frozen-time=$(( $(date +%s) + 70*86400 ))` | "ready"; Terminal 8 shows the subscription ending | 180 s |
| 31 | Open `http://localhost:3000/settings/billing` | "Free plan"; chats made before are still in the sidebar | 45 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 33 | Loading | Reload | Grey shapes, then "Free plan" | 45 s |
| 34 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 35 | Repeated press | Rapid-click "Upgrade plan" | The upgrade page once | 20 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 37 | Session ends mid-action | Reload | The sign-in page | 20 s |
| 38 | Session ends mid-action | Set up SIGN-IN free | The account button shows your name | 20 s |
| 39 | Input limits | Open `http://localhost:3000/payment-failure` | "Payment didn’t go through.": a plain page with nothing to type | 20 s |
| 40 | Empty | Open `http://localhost:3000/settings/billing` | After the end: no notice and no date | 30 s |
| 41 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 42 | Error | Reload | "We couldn’t load your billing account. Your plan has not been changed." with "Try again" | 30 s |
| 43 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 44 | Offline | Click "Try again" | The same words | 15 s |
| 45 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 46 | Refresh | Click "Try again" | The page with the same plan notices as before the failure | 30 s |

### Pass

A refused renewal stopped the paid plan and said how to pay, paying brought it back, and a cancelled plan ended in Free with chats kept.

### Fail

Take a screenshot (never of a card number), and write the step number, the status and the clock's date.

### Reset

1. Set up GATE-NORMAL. Run `stripe test_helpers test_clocks delete CLOCK_ID` and answer `yes`: it also deletes the test customer and its subscription. Stripe deletes a forgotten clock by itself after 30 days.
2. Run `pnpm dev:accounts reset free`.

## Flow CANCEL-04: Ask for a refund: one paid at once, one that waits

Covers: `web:/refund-policy`, `panel:web/refund-request-form`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/refund-policy`, signed in as `lane-credits`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset lane-credits`, then buy 800 credits as flow BILL-03 does. STRIPE-STACK and STRIPE-HOOKS are done. The account has never had a refund: there is no "Your requests" list.
- Anchors: the heading "Refunds."; the form under "How to request."

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the top | "Legal", "Refunds.", "Last updated: " and how long ago, such as "5 days ago.", and sections "When we refund.", "Statutory withdrawal rights." and "How to request." | 20 s |
| 2 | Scroll to the form | "Payment" with "Choose a payment…", "Reason" with "Choose a reason…", "Details (optional)" and "Request refund" | 20 s |
| 3 | Look below the form | Links "Get support" and "Terms of service"; the text above names "/sla" and "contact@agiworkforce.com" | 5 s |
| 4 | Click "Request refund" | "Choose the payment and the reason." | 3 s |
| 5 | Choose "Credit top-up, $10.00, " a date in "Payment" | It is selected (the amount includes any tax) | 5 s |
| 6 | Choose "I bought this by mistake" in "Reason" | It is selected | 3 s |
| 7 | Click "Request refund" | A dialog "Request this refund?" with "If this payment qualifies under the policy above", "the credits this payment bought are removed from your balance", "A refund cannot be undone.", "If it needs a person to decide, it waits and nothing changes until then.", "Cancel" and "Request refund" | 5 s |
| 8 | Click "Cancel" | Nothing was sent | 3 s |
| 9 | Click "Request refund" | The dialog again | 5 s |
| 10 | Click "Request refund" in the dialog | "Refunded" with "Refunded $10.00 to the card you paid with. Your bank usually shows it within 5 to 10 business days.", and "Your requests" | 45 s |
| 11 | Open `http://localhost:3000/settings/billing` | The balance lost 800 credits; "Credit history" has "Credits removed after a refund"; a table "Refunds" with "Requested", "For", "Amount", "Status" "Refunded" and a "View" link | 45 s |
| 12 | Open `http://localhost:3000/refund-policy` | The refunded payment is not offered again | 30 s |
| 13 | Choose "Plan payment, $20.00, " a date in "Payment" | It is selected | 5 s |
| 14 | Choose "It did not do what I expected" in "Reason" | It is selected | 3 s |
| 15 | Click "Request refund" | The dialog, with "If this payment qualifies under the policy above", "your plan ends today" and "If it needs a person to decide, it waits and nothing changes until then." | 5 s |
| 16 | Click "Request refund" in the dialog | "Waiting for a decision" with "Waiting for a person to decide. You will get a notification with the answer." This is the second refund of the account | 45 s |
| 17 | Open `http://localhost:3000/settings/billing` | "Premium plan", still "Active" | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 19 | Loading | Open `http://localhost:3000/refund-policy` | A turning ring where the form will be | 45 s |
| 20 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 21 | Repeated press | Reload | The page | 30 s |
| 22 | Repeated press | Triple-click "Request refund" | One sentence or one dialog, never two | 5 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The page stays. In place of the form: "Sign in to choose a payment and request its refund here." | 75 s |
| 24 | Session ends mid-action | Reload | In place of the form: "Sign in to choose a payment and request its refund here." | 30 s |
| 25 | Session ends mid-action | Click "Sign in" | The sign-in page | 20 s |
| 26 | Session ends mid-action | Set up SIGN-IN lane-credits | The account button shows your name | 20 s |
| 27 | Input limits | Open `http://localhost:3000/refund-policy` | The page with "Your requests" below | 30 s |
| 28 | Input limits | Look at "Details (optional)" | It takes at most 2,000 characters; BLOCKED when no payment is left to refund and the form is gone | 10 s |
| 29 | Empty | Set up SIGN-IN premium | The account button shows your name | 20 s |
| 30 | Empty | Open `http://localhost:3000/refund-policy` | "There is no payment on this account that can still be refunded." | 30 s |
| 31 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 32 | Error | Reload | "Your payments could not be loaded. Reload the page, or email us." | 30 s |
| 33 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 34 | Offline | Reload | The browser says it cannot load the page | 15 s |
| 35 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 36 | Refresh | Reload | The page again with the same requests | 30 s |

### Pass

A refund asked once was paid once and took back what it paid for; the next one waited for a person and changed nothing.

### Fail

Take a screenshot of the form and the answer, and write the step number, the payment, the reason and the words.

### Reset

1. Set up GATE-NORMAL. In the Stripe Dashboard refund or leave the waiting payment.
2. Run `pnpm dev:accounts reset lane-credits`. The refund requests stay ("Your requests"), so a next run that needs an account with no refund needs a new one.

## Flow CANCEL-05: A payment disputed with the bank, then won or lost

Covers: `panel:web/billing-plan-notices`, `panel:web/billing-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/pricing`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free`; STRIPE-STACK and STRIPE-HOOKS are done.
- Anchors: the card "Premium".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Get Premium" | Stripe's payment page | 30 s |
| 2 | Look at the top of Stripe's page before anything is pressed | It shows "Test mode" or "Sandbox" | 5 s |
| 3 | Type `4000 0000 0000 0259` with a later date and `123` (a person) | The card is in the form | 60 s |
| 4 | Click the terms box on Stripe's page | It is ticked | 5 s |
| 5 | Click Stripe's button that subscribes | Back on this Mac; Terminal 8 shows a dispute event. If Stripe asked for a 3-D Secure check, the payment is protected and no dispute counts: write so | 60 s |
| 6 | Open `http://localhost:3000/settings/billing` | "Status" "Payment disputed", "A $20.00 payment is disputed with your bank, opened on " today ".", "While a dispute is open, your account is on Free limits and your Premium credits are on hold." and "Contact support about this dispute" | 60 s |
| 7 | Look at the controls | "Resolve the current billing status in Manage billing before changing plans.", "Manage billing"; no "Cancel plan", no resume button, no "Buy credits" | 10 s |
| 8 | Click "Contact support about this dispute" | The support page | 20 s |
| 9 | Look at the dispute in the Stripe Dashboard, test mode (a person fills in the evidence form and, on its review step, chooses "Select test outcome" and the winning outcome) | The dispute is "Won"; Terminal 8 shows it closed | 90 s |
| 10 | Open `http://localhost:3000/settings/billing` | "Status" "Active", no dispute notice; a notification "Your plan and credits are back" | 60 s |
| 11 | Look for a lost dispute | Run again and choose the losing outcome in "Select test outcome": the plan does not come back. Write the rows shown | 90 s |

The outcomes are Stripe's (https://docs.stripe.com/testing#evidence, read 2026-12-25). A dispute answered through Stripe's API instead of the Dashboard takes `winning_evidence` or `losing_evidence` as its `uncategorized_text`.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 13 | Loading | Open `http://localhost:3000/settings/billing` | The plan, then the notice; no payment button flashes before the dispute is read. Write what flashes | 45 s |
| 14 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 15 | Repeated press | Rapid-click "Manage billing" | One page of Stripe. BLOCKED without the paid plan of the steps before: a Free account has no "Manage billing" | 30 s |
| 16 | Session ends while idle | Go back | The Billing page | 30 s |
| 17 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 18 | Session ends mid-action | Reload | The sign-in page | 15 s |
| 19 | Session ends mid-action | Set up SIGN-IN free | The account button shows your name | 20 s |
| 20 | Input limits | Not applicable: a disputed account has no field on this page. | - | - |
| 21 | Empty | Set up SIGN-IN max | The account button shows your name | 20 s |
| 22 | Empty | Open `http://localhost:3000/settings/billing` | No dispute notice on an account without one | 30 s |
| 23 | Error | Set up SIGN-IN free | The account button shows your name | 20 s |
| 24 | Error | Open `http://localhost:3000/settings/billing` | The plan | 30 s |
| 25 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 26 | Error | Reload | "We couldn’t load your billing account. Your plan has not been changed." with "Try again" | 30 s |
| 27 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 28 | Offline | Click "Try again" | The same words | 15 s |
| 29 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 30 | Refresh | Click "Try again" | The page with the same plan notices as before the failure | 30 s |

### Pass

The dispute was named with its amount and date, nothing could be bought or resumed meanwhile, and a won dispute gave the plan back.

### Fail

Take a screenshot of the notice, and write the step number, the words and the dispute's state in Stripe.

### Reset

1. Set up GATE-NORMAL. In the Stripe Dashboard cancel the subscription.
2. Run `pnpm dev:accounts reset free`.

## Flow CANCEL-06: The link that cancels a free trial

Covers: `web:/trial/cancel`, `panel:web/trial-cancel-controls`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/trial/cancel`, in a private window, window 1280 by 800, gate on Normal.
- State: nobody signed in. A working link comes only in a mail, which the test stack does not send.
- Anchors: a card with one heading and one button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/trial/cancel` | "This link has expired." with "Cancel links work until the trial ends. Sign in to see your plan and cancel it in Settings > Billing." and "Manage your plan" | 20 s |
| 2 | Click "Manage your plan" | The sign-in page | 20 s |
| 3 | Open `http://localhost:3000/trial/cancel?token=wrong` | The same "This link has expired." | 20 s |
| 4 | Look for a working link | BLOCKED: "Cancel your Premium trial?" with "Cancel trial", which reads "Cancelling…" and ends at "Your trial is cancelled." | 2 s |
| 5 | Look for a link after the trial | BLOCKED: "This trial has already ended." with "Manage your plan" and "Refund policy" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 6 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 7 | Loading | Open `http://localhost:3000/trial/cancel` | The card arrives whole; no button that does nothing | 30 s |
| 8 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 9 | Repeated press | Reload | The card | 20 s |
| 10 | Repeated press | Rapid-click "Manage your plan" | The sign-in page once | 20 s |
| 11 | Session ends while idle | Not applicable: this page is made for a visitor and needs no session. | - | - |
| 12 | Session ends mid-action | Not applicable: nobody is signed in on this page, so no session can end during it. | - | - |
| 13 | Input limits | Open `http://localhost:3000/trial/cancel?token=%3Cb%3E` | "This link has expired."; no tags are shown or run | 20 s |
| 14 | Empty | Open `http://localhost:3000/trial/cancel?token=` | "This link has expired." | 20 s |
| 15 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 16 | Error | Reload | The same card: the page needs no data request | 20 s |
| 17 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 18 | Offline | Reload | The browser says it cannot load the page | 15 s |
| 19 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 20 | Refresh | Reload | The card again | 20 s |

### Pass

A visitor without a good link was told it expired and was sent to sign in; nothing was cancelled.

### Fail

Take a screenshot of the card, and write the step number and the address.

### Reset

1. Set up GATE-NORMAL.

## Flow CANCEL-07: A seat holder whose own plan could not renew

Covers: `panel:web/own-plan-panel`, `panel:web/plan-owner-notice`, `panel:web/billing-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `team-member`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset team-member`. The member has a seat and no plan of their own.
- Anchors: "Team plan" with "This plan is managed by your organization."; under it, once step 2 is done, the heading "Your own Premium plan".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/billing` | "Team plan" and "This plan is managed by your organization. Contact an administrator to change it.", and no "Manage billing" | 30 s |
| 2 | Run `psql "$DATABASE_URL" -c "insert into public.subscriptions (user_id, plan_tier, status, stripe_customer_id, stripe_subscription_id, current_period_start, current_period_end) select id, 'premium', 'past_due', 'cus_qaOwnPlan', 'sub_qaOwnPlan', now(), now() + interval '20 days' from public.profiles where email = 'agi-dev-team-member+clerk_test@example.com'"` | "INSERT 0 1" | 20 s |
| 3 | Reload | Still "Team plan", then "Your own Premium plan" with "Past due", "You pay for this plan yourself. You are using your organization’s plan now, and you keep it if you cancel this one." and "Your last Premium payment didn’t go through, so the plan is past due." | 45 s |
| 4 | Look at the buttons of "Your own Premium plan" | "Update payment method", "Manage billing" and "Cancel plan" | 5 s |
| 5 | Look for "Manage in the App Store" and "Manage on Google Play" | BLOCKED: they stand here in place of the other buttons when Apple or Google bills the plan | 2 s |
| 6 | Open `http://localhost:3000/upgrade/max` | "You’re on Team." with "This plan is managed by your organization. Contact an administrator to change it." and "Contact administrator"; no price, no "Order details" and no "Subscribe to Max" | 30 s |
| 7 | Click "Contact administrator" | Settings opens at "Workspace", where "Members" shows who is owner or admin | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 9 | Loading | Reload | Grey shapes, then both plans | 45 s |
| 10 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 11 | Repeated press | Rapid-click "Manage billing" | "Opening…" once, then "Could not open billing portal." or another plain sentence, because Stripe does not know this customer | 30 s |
| 12 | Session ends while idle | Not applicable: this part only shows a plan; flow CANCEL-03 ends the session on the same page. | - | - |
| 13 | Session ends mid-action | Not applicable: nothing is typed here; flow CANCEL-03 ends the session on the same page. | - | - |
| 14 | Input limits | Not applicable: there is nothing to type. | - | - |
| 15 | Empty | Run `psql "$DATABASE_URL" -c "delete from public.subscriptions where stripe_subscription_id = 'sub_qaOwnPlan'"` | "DELETE 1" | 20 s |
| 16 | Empty | Reload | Only "Team plan"; "Your own Premium plan" is gone | 45 s |
| 17 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 18 | Error | Reload | "We couldn’t load your billing account. Your plan has not been changed." with "Try again" | 30 s |
| 19 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 20 | Offline | Click "Try again" | The same words | 15 s |
| 21 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 22 | Refresh | Click "Try again" | "Team plan" again | 30 s |

### Pass

The member saw the plan they pay for themselves beside the seat, with a way to fix the card and a way to cancel.

### Fail

Take a screenshot of the page, and write the step number and the words.

### Reset

1. Set up GATE-NORMAL. Run the command of step 13.
2. Run `pnpm dev:accounts reset team-member`.
