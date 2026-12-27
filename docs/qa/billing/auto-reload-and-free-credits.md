# Auto-reload, credit expiry and credits without a plan

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

What buys credits by itself, what happens when they run out of time, and buying them on Free while the operator switch is on.

## Covers

- `panel:web/auto-reload-panel`
- `panel:web/billing-section`
- `panel:web/billing-payment-history`
- `panel:web/top-up-panel`

## Set up for this file

- **STRIPE-STACK.** In `apps/web/.env.local` the Stripe keys start `sk_test_` and `pk_test_`. Add `STRIPE_CHECKOUT_ENABLED=true`, `NEXT_PUBLIC_CHECKOUT_ENABLED=true`, `AGI_BILLING_WAITLIST_OPEN=1` and a `CRON_SECRET` of 32 characters or more. A key that starts `sk_live_` means stop and ask a person.
- **STRIPE-HOOKS.** In Terminal 8, signed in to the same Stripe test account with `stripe login`, run `stripe listen --all-snapshot --forward-to localhost:3001/api/stripe-webhook` (without `--all-snapshot` the command stops with an error, https://docs.stripe.com/cli/listen, read 2026-12-25; Stripe asks for version 1.51.0 or later). Put the `whsec_` secret it prints into `STRIPE_WEBHOOK_SECRET` in the same file, then restart the web server. Leave the command running.
- **Cards**, Stripe's test cards as https://docs.stripe.com/testing lists them (read 2026-12-25), with any later date and any three digits: paid `4242 4242 4242 4242`; "Generic decline" `4000 0000 0000 0002`; "Always authenticate", a 3-D Secure check on every payment, `4000 0027 6000 3184`; "Decline after attaching", which is saved and then refused at every charge, `4000 0000 0000 0341`; "Fraudulent (synchronous)", paid and disputed in the same moment, `4000 0000 0000 0259`. Never a real card.
- **STRIPE-PAGE.** A person types every card on Stripe's pages; an agent only watches. Before the first field, the page must show "Test mode" or "Sandbox"; Stripe's customer page (`billing.stripe.com`) shows neither, so there its address must hold `secret=test_`. If not, close it and stop.
- **PORTAL-CARD.** On Settings, Billing click "Manage cards", add the card named by the step on Stripe's page, make it the default, then go back to `http://localhost:3000/settings/billing`. A person types the card.

## Flow CREDITS-01: Auto-reload: turn it on, its limits, a refused charge, turn it off

Covers: `panel:web/auto-reload-panel`, `panel:web/billing-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `lane-credits`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset lane-credits`; STRIPE-STACK and STRIPE-HOOKS are done. The balance is 0, so turning it on charges the saved test card at once.
- Anchors: the block "Auto-reload" with its switch.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the switch "Auto-reload" | "When my balance falls below" 500 "credits", "Reload with" "800 credits for $9.50", "Each reload: 800 credits for $9.50 plus tax, 5% off, charged to Visa ending in 4242.", "Save auto-reload" and "Discard changes" | 30 s |
| 2 | Click "Discard changes" | The switch is off again | 3 s |
| 3 | Click the switch "Auto-reload" | The fields again | 3 s |
| 4 | Clear the field "When my balance falls below" | The field is empty; a red sentence "Choose a balance from 100 credits to 100,000 credits." | 3 s |
| 5 | Type `99` | The same sentence, and "Save auto-reload" greyed | 3 s |
| 6 | Clear the field "When my balance falls below" | The field is empty | 2 s |
| 7 | Type `500` | No red sentence | 3 s |
| 8 | Choose "Other amount" in the list "Reload with" | A field "Reload amount in US dollars" | 3 s |
| 9 | Type `9` | "Choose a pack or enter a whole-dollar amount." and "Save auto-reload" greyed | 3 s |
| 10 | Choose "800 credits for $9.50" in the list | The "Each reload" sentence again | 3 s |
| 11 | Click "Save auto-reload" | A dialog "Turn on auto-reload?" with the terms: the card, $9.50, 800 credits, the threshold, "up to $2,000 of top-ups a day", that the first charge may happen right away, and "Cancel", "Agree and turn on" | 10 s |
| 12 | Click "Cancel" | Nothing is saved | 3 s |
| 13 | Click "Save auto-reload" | The dialog again | 10 s |
| 14 | Click "Agree and turn on" | "You agreed to the auto-reload terms on " today's date | 30 s |
| 15 | Wait | Terminal 8 shows the payment events | 60 s |
| 16 | Reload | "Credit purchases" has a row "800 credits" marked "Auto-reload", "Paid"; the balance is 800 and no second charge follows | 45 s |
| 17 | Clear the field "When my balance falls below" | The field is empty | 2 s |
| 18 | Type `600` | "Save auto-reload" shows | 2 s |
| 19 | Click "Save auto-reload" | A dialog "Change auto-reload?" with "Agree and save" | 10 s |
| 20 | Click "Cancel" | Nothing is saved | 3 s |
| 21 | Click the switch "Auto-reload" | It turns off and is saved at once, with no question | 20 s |
| 22 | Run `pnpm dev:accounts reset lane-credits` | Terminal says the account was reset | 60 s |
| 23 | Set up PORTAL-CARD: make `4000 0000 0000 0341` the default card (a person) | "0341" is the default | 90 s |
| 24 | Open `http://localhost:3000/settings/billing` | The Billing page | 30 s |
| 25 | Click the switch "Auto-reload" | The fields, "charged to Visa ending in 0341" | 30 s |
| 26 | Click "Save auto-reload" | The dialog "Turn on auto-reload?" | 10 s |
| 27 | Click "Agree and turn on" | It saves | 30 s |
| 28 | Wait | Terminal 8 shows a failed payment | 60 s |
| 29 | Reload | "The last reload on " a date " did not go through: Your card was declined. Auto-reload stays off until you turn it on again."; no credits were added | 45 s |
| 30 | Look for the card-needed words | BLOCKED: an account with no saved card reads "Auto-reload charges a saved card." with "Add a payment method" | 2 s |

When only this block cannot be read it says "Your auto-reload settings could not be loaded." or a sentence about the failure, with "Try again".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 32 | Loading | Reload | "Loading auto-reload…" before the block | 45 s |
| 33 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 34 | Repeated press | Click the switch "Auto-reload" | The fields | 5 s |
| 35 | Repeated press | Click "Save auto-reload" | The dialog | 10 s |
| 36 | Repeated press | Rapid-click "Agree and turn on" | "Working…" and one save; the gate counts one save | 30 s |
| 37 | Session ends while idle | Reload | The block | 30 s |
| 38 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 5 s |
| 39 | Session ends mid-action | Click the switch "Auto-reload" | A red sentence or the unsaved fields; no charge. Write which | 20 s |
| 40 | Session ends mid-action | Set up SIGN-IN lane-credits | The account button shows your name | 20 s |
| 41 | Input limits | Run `pnpm dev:accounts reset lane-credits` | Terminal says the account was reset | 60 s |
| 42 | Input limits | Open `http://localhost:3000/settings/billing` | The Billing page | 30 s |
| 43 | Input limits | Click the switch "Auto-reload" | The fields | 30 s |
| 44 | Input limits | Clear the field "When my balance falls below" | The field is empty | 2 s |
| 45 | Input limits | Type `100001` | "Choose a balance from 100 credits to 100,000 credits." | 3 s |
| 46 | Empty | Click "Discard changes" | Only the heading, the sentence about 5% off and the switch | 3 s |
| 47 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 48 | Error | Reload | "We couldn’t load your billing account. Your plan has not been changed." | 30 s |
| 49 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 50 | Offline | Click "Try again" | The same words | 15 s |
| 51 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 52 | Refresh | Click "Try again" | The page with auto-reload off | 30 s |

### Pass

Nothing was charged without the dialog, one agreement made one charge, a refused card turned it off with its reason, and off needed no question.

### Fail

Take a screenshot of the block, and write the step number, the words, and the purchases listed.

### Reset

1. Set up GATE-NORMAL. Turn "Auto-reload" off if it is on. Run `pnpm dev:accounts reset lane-credits`.

## Flow CREDITS-02: Credits that are about to expire, and expired

Covers: `panel:web/billing-section`, `panel:web/billing-payment-history`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `lane-credits`, window 1280 by 800, gate on Normal.
- State: flow BILL-03 (file billing-invoices-and-top-ups) up to its paid purchase has just been run and not reset. A person runs the database lines; `set -a; . apps/web/.env.local; set +a` first.
- Anchors: "Credit purchases" with 800 credits; "Credit history".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `psql "$DATABASE_URL" -c "update public.expiring_credit_purchases set expires_at = now() + interval '6 days' where user_id = (select id from public.profiles where email = 'agi-dev-lane-credits+clerk_test@example.com')"` | Terminal prints "UPDATE 1" | 20 s |
| 2 | Open `http://localhost:3000/settings/usage` | "Purchased credits" "800 credits" with "800 credits bought on the web expire, the next on " a date six days from now | 30 s |
| 3 | Run `psql "$DATABASE_URL" -c "update public.expiring_credit_purchases set expires_at = now() - interval '1 minute' where user_id = (select id from public.profiles where email = 'agi-dev-lane-credits+clerk_test@example.com')"` | Terminal prints "UPDATE 1" | 20 s |
| 4 | Run `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3001/api/cron/expire-purchased-credits` | A line of JSON with "expiry" and 1 user | 60 s |
| 5 | Open `http://localhost:3000/settings/billing` | "Credit history" has a new row "Purchased credits expired" with -800 credits | 30 s |
| 6 | Look at the switch line | "Spend your credits when a usage limit stops you. Buy credits above to use this." | 10 s |
| 7 | Run the same `curl` line again | JSON with 0 users expired: nothing is taken twice | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 9 | Loading | Reload | "Loading credit history…" before the rows | 45 s |
| 10 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 11 | Repeated press | Not applicable: nothing on this page is pressed to expire credits; the second run of the job is the repeat. | - | - |
| 12 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 5 s |
| 13 | Session ends mid-action | Reload | The sign-in page | 15 s |
| 14 | Input limits | Not applicable: this flow has no field on screen. | - | - |
| 15 | Empty | Set up SIGN-IN lane-credits | The account button shows your name | 20 s |
| 16 | Empty | Open `http://localhost:3000/settings/usage` | "Purchased credits" "None" | 30 s |
| 17 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 18 | Error | Open `http://localhost:3000/settings/billing` | "We couldn’t load your billing account. Your plan has not been changed." | 30 s |
| 19 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 20 | Offline | Click "Try again" | The same words | 15 s |
| 21 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 22 | Refresh | Click "Try again" | The history with the expiry row | 30 s |

### Pass

The date was named before the credits went, they went once, and the history said why.

### Fail

Take a screenshot of the history, and write the step number, the job's answer and the rows.

### Reset

1. Set up GATE-NORMAL. Run `pnpm dev:accounts reset lane-credits`.

## Flow CREDITS-03: Credits without a plan, with the operator switch on

Covers: `panel:web/top-up-panel`, `panel:web/billing-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/billing`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free`. For this flow only, add `PAY_PER_USE_ENABLED=true` to `apps/web/.env.local` and restart the web server. STRIPE-STACK and STRIPE-HOOKS are done. A value stored in the founder console for "Credits without a plan" wins over the line: set it on there.
- Anchors: "Free plan"; "Buy credits" with packs.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at "Buy credits" | The packs, and "You stay on Free and nothing renews. Buying turns credits on" through "Until your first payment is 7 days old, you can add up to $50 in total." | 30 s |
| 2 | Look under the packs | A switch "Use credits on Free", off, with "Credits pay for what Free does not include, and when your Free usage is used up. 0 credits available." | 10 s |
| 3 | Click "Buy 800 credits" | Stripe's payment page | 30 s |
| 4 | Look at the top of Stripe's page before anything is typed | It shows "Test mode" or "Sandbox" | 5 s |
| 5 | Type `4242 4242 4242 4242` with a later date and `123` (a person) | The card is in the form | 60 s |
| 6 | Click the terms box on Stripe's page | It is ticked | 5 s |
| 7 | Click Stripe's pay button | A toast "Top-up payment received. Your balance updates after payment confirmation." | 60 s |
| 8 | Open `http://localhost:3000/settings/billing` | The switch is on and "800 credits available."; "Credit history" has +800 | 60 s |
| 9 | Look at "Credit purchases" at the end of this page | A row "800 credits", "$10.00", "Paid" with "View receipt". A Free account that never bought credits has no such block | 10 s |
| 10 | Open `http://localhost:3000/billing/invoices` | "Credit purchases" with the 800 credits and "View receipt" | 30 s |
| 11 | Open `http://localhost:3000/settings/usage` | The Free card with "Upgrade", a link "Billing history", and the card "Credit balances" with "Credits pay for what Free does not include, and when your Free usage is used up.", "Buy credits" and "Purchased credits" "800 credits"; no bars | 30 s |
| 12 | Open `http://localhost:3000/chat` | A new chat | 20 s |
| 13 | Click the model button under the message box | The list of models | 10 s |
| 14 | Choose a model that Free does not include and the test model answers | The message box shows that model | 10 s |
| 15 | Type `QA short` | The words are in the box | 2 s |
| 16 | Press Return | The answer, and once a toast "Now using your credits." with "View usage"; BLOCKED if no such model is offered on this stack | 30 s |
| 17 | Open `http://localhost:3000/settings/billing` | Fewer than 800 credits available | 30 s |
| 18 | Click the switch "Use credits on Free" | Off; the balance stays | 10 s |

After a dispute or a fraud warning on a purchase the line under the switch reads "Your credits are on hold while we check a purchase. Contact support if this looks wrong." With the operator switch off again, the block says "Credit packs are available on paid plans.", and what was bought stays in sight: Billing keeps the receipts and the switch "Use credits on Free" with "Free cannot spend credits right now. They stay on your account until they expire, and a paid plan can use them." and the credits available; Usage keeps the card "Credit balances" with the same sentence and "Open Billing" in place of "Buy credits". When the balance cannot be read, Billing says "Your credit balance could not be read. What you bought has not changed." with "Try again".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 20 | Loading | Reload | Grey shapes, then "Free plan" and the switch | 45 s |
| 21 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 22 | Repeated press | Rapid-click the switch "Use credits on Free" | It ends in one position and a reload agrees | 20 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 5 s |
| 24 | Session ends mid-action | Click the switch "Use credits on Free" | It returns to where it was with a red sentence, or the sign-in page. Write which | 20 s |
| 25 | Session ends mid-action | Set up SIGN-IN free | The account button shows your name | 20 s |
| 26 | Input limits | Open `http://localhost:3000/settings/billing` | The Billing page | 30 s |
| 27 | Input limits | Click "8,000 credits" | "Buy 8,000 credits" | 3 s |
| 28 | Input limits | Click "Buy 8,000 credits" | "Until your first payment is 7 days old, you can add up to $40. Choose a smaller amount." | 30 s |
| 29 | Empty | Look at "Invoices" | "Invoices appear here once you are billed on a paid plan." | 10 s |
| 30 | Error | Set up GATE-FAIL-ONCE | The page of the gate says "Network gate: One server error" | 2 s |
| 31 | Error | Click the switch "Use credits on Free" | It goes back, with "The network gate answered instead of the server." | 15 s |
| 32 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 33 | Offline | Click the switch "Use credits on Free" | It goes back, with "Could not reach the server." | 15 s |
| 34 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 35 | Refresh | Reload | The switch as last saved and the same balance | 45 s |

### Pass

A Free account bought credits without a plan, saw them and could stop them; nothing renewed.

### Fail

Take a screenshot, and write the step number, the balance, the model and the words.

### Reset

1. Set up GATE-NORMAL. Remove `PAY_PER_USE_ENABLED=true`, restart the web server, run `pnpm dev:accounts reset free`.
