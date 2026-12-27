# Plans, pricing and upgrading

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The pricing page, the upgrade and order pages, the welcome after paying, and the waitlist. Settings, Billing and credits are in billing-invoices-and-top-ups; cancelling, refunds and disputes are in cancel-refunds-and-disputes.

## Covers

- `web:/pricing`
- `panel:web/plan-comparison-table`
- `panel:web/segmented`
- `panel:web/seat-count-input`
- `panel:web/frame-pricing-error`
- `outside:stripe/checkout`
- `web:/billing`
- `panel:web/upgrade-welcome`
- `panel:web/upgrade-mark`
- `web:/upgrade`
- `web:/upgrade/[plan]`
- `panel:web/upgrade-chooser`
- `panel:web/upgrade-order-screen`
- `panel:web/upgrade-order-panel`
- `panel:web/upgrade-promotion-code`

## Set up for this file

- **STRIPE-STACK.** In `apps/web/.env.local` the Stripe keys start `sk_test_` and `pk_test_`. Add `STRIPE_CHECKOUT_ENABLED=true`, `NEXT_PUBLIC_CHECKOUT_ENABLED=true`, `AGI_BILLING_WAITLIST_OPEN=1` and a `CRON_SECRET` of 32 characters or more. A key that starts `sk_live_` means stop and ask a person.
- **STRIPE-HOOKS.** In Terminal 8, signed in to the same Stripe test account with `stripe login`, run `stripe listen --all-snapshot --forward-to localhost:3001/api/stripe-webhook` (without `--all-snapshot` the command stops with an error, https://docs.stripe.com/cli/listen, read 2026-12-25; Stripe asks for version 1.51.0 or later). Put the `whsec_` secret it prints into `STRIPE_WEBHOOK_SECRET` in the same file, then restart the web server. Leave the command running.
- **Cards**, Stripe's test cards as https://docs.stripe.com/testing lists them (read 2026-12-25), with any later date and any three digits: paid `4242 4242 4242 4242`; "Generic decline" `4000 0000 0000 0002`; "Always authenticate", a 3-D Secure check on every payment, `4000 0027 6000 3184`; "Decline after attaching", which is saved and then refused at every charge, `4000 0000 0000 0341`; "Fraudulent (synchronous)", paid and disputed in the same moment, `4000 0000 0000 0259`. Never a real card.
- **STRIPE-PAGE.** A person types every card on Stripe's pages; an agent only watches. Before the first field, the page must show "Test mode" or "Sandbox"; Stripe's customer page (`billing.stripe.com`) shows neither, so there its address must hold `secret=test_`. If not, close it and stop.
- **PORTAL-CARD.** From Settings, Billing, "Manage cards", change the default card on Stripe's page. A person types the card.

## Flow PLANS-01: Read the pricing page

Covers: `web:/pricing`, `panel:web/plan-comparison-table`, `panel:web/segmented`, `panel:web/seat-count-input`, `panel:web/frame-pricing-error`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/pricing`, in a private window with nobody signed in, window 1280 by 800, gate on Normal.
- State: STRIPE-STACK is done.
- Anchors: the heading "Pricing"; a switch "Individual" and "Team & Enterprise" (one word group, two buttons); four plan cards.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/pricing` | "Pricing", "Plans for individuals, teams and organizations." and cards "Free", "Premium", "Max", "Ultra", with "$0", "$20", "$100", "$200" each "/month" | 30 s |
| 2 | Look at the card buttons | "Start free" on Free, "Get Premium", "Get Max", "Get Ultra" | 5 s |
| 3 | Scroll to "Compare plans" | A table of the four plans with groups "Usage", "Models", "Research and creation", "Projects and files", "Tools and automation", "Admin and data". Under "Video generation": "You choose the model yourself. Automatic does not choose one." | 5 s |
| 4 | Look under the heading "Compare plans" | Links "Compare a multi-model plan with separate AI subscriptions", "See every model by plan" and "Compare with other AI apps" | 3 s |
| 5 | Scroll to the bottom of the questions | Answers about Free and billing, and a link "Read the FAQ" | 5 s |
| 6 | Scroll to the prices note above the table | "Prices are in US dollars and don't include applicable tax." and a link "Refund policy" | 5 s |
| 7 | Click "Team & Enterprise" | A "Team" card with "Standard seat" and "Premium seat", fields "Seats" and "Premium seats (of the total)", a "Get Team" button, and an "Enterprise" card with "Contact sales" | 5 s |
| 8 | Look at the foot of the "Team" card | "Minimum 2 seats" and a link "SCIM and contract terms: contact sales" | 3 s |
| 9 | Click "Monthly" in the group "Team billing cadence" | The seat prices read per month and "billed monthly". BLOCKED when no yearly test price is set up: the group is not there | 5 s |
| 10 | Click "Annual" in the group "Team billing cadence" | "billed yearly" and "save 20% annually" | 5 s |
| 11 | Click "Individual" | The four personal cards | 3 s |
| 12 | Set up SIGN-IN free | The account button shows your name | 20 s |
| 13 | Open `http://localhost:3000/pricing` | The Free card button reads "Current Plan" and is greyed; the others still "Get " a plan; a short "Checking account…" may show first | 30 s |
| 14 | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 15 | Open `http://localhost:3000/pricing` | Free reads "Manage plan in billing", Premium "Current plan" greyed, Max "Get Max", Ultra "Get Ultra" | 30 s |
| 16 | Look for a paid card after a failed renewal | BLOCKED here: it reads "Update payment"; flow CANCEL-03 sees it | 2 s |
| 17 | Look for the lower plans as a Team holder | BLOCKED here: they read "Manage billing", then "Opening billing…" while the page of Stripe is asked for | 2 s |
| 18 | Look for the page that says "Unable to load pricing" | BLOCKED: it shows only when the page itself crashes. It has "Try again", "Go home" and "contact our support team" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up SIGN-IN free | The account button shows your name | 20 s |
| 20 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 21 | Loading | Open `http://localhost:3000/pricing` | Prices and cards show at once; greyed buttons read "Checking account…" until the check is done, however long it takes: "Start free" or a "Get " button that can be pressed before it is done is FAIL. The gate delays every file, so a cold load takes up to 60 s | 60 s |
| 22 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Rapid-click "Team & Enterprise" | The business cards, once | 3 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | The page turns by itself into the visitor's page: "Start free" on the Free card | 75 s |
| 25 | Session ends while idle | Reload | The visitor's page again | 20 s |
| 26 | Session ends mid-action | Click "Get Premium" | The sign-in page; no Stripe page | 15 s |
| 27 | Input limits | Open `http://localhost:3000/pricing#pricing-team-title` | The Team card | 20 s |
| 28 | Input limits | Clear the field "Seats" | The field is empty while the cursor is in it, and shows 2, the fewest seats, once you leave it | 3 s |
| 29 | Input limits | Type `1` | The field reads 2, the fewest seats. 21, the 1 written behind the 2, is FAIL | 3 s |
| 30 | Empty | Not applicable: the plan cards come from the catalog, so this page has no empty state. | - | - |
| 31 | Error | Set up SIGN-IN free | The account button shows your name | 20 s |
| 32 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 33 | Error | Open `http://localhost:3000/pricing` | "Checkout availability could not be verified. Refresh this page to try again." and greyed "Get " buttons | 30 s |
| 34 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 35 | Offline | Click "Team & Enterprise" | The business cards still switch, without the server | 5 s |
| 36 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 37 | Refresh | Reload | The page opens on "Individual" again | 30 s |

### Pass

Each plan showed its price, its button matched what the account holds, and nothing could be bought while the price check failed.

### Fail

Take a screenshot of the whole window, and write the step number, the account and the words on the button.

### Reset

1. Set up GATE-NORMAL and resize to 1280 by 800.

## Flow PLANS-02: Upgrade from Free to Premium with a test card

Covers: `web:/pricing`, `outside:stripe/checkout`, `web:/billing`, `panel:web/upgrade-welcome`, `panel:web/upgrade-mark`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/pricing`, signed in as `new` (a fresh account), window 1280 by 800, gate on Normal.
- State: STRIPE-STACK and STRIPE-HOOKS are done.
- Anchors: the card "Premium" with "Get Premium".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Get Premium" | A toast "Redirecting to checkout..." and then Stripe's payment page for Premium at $20 a month | 30 s |
| 2 | Look at the top of Stripe's page before anything is typed | It shows "Test mode" or "Sandbox" | 5 s |
| 3 | Look at the form | The account's address, a card form and a terms box that must be ticked | 5 s |
| 4 | Type the paid card `4242 4242 4242 4242` with a later date and `123` (a person) | The card is in the form | 60 s |
| 5 | Click the terms box on Stripe's page | It is ticked | 5 s |
| 6 | Click Stripe's button that subscribes | Back on this Mac: "Payment received", "Activating your Premium plan…", then "Welcome to Premium" with "Your plan is active." and "Here is what you can use now." | 60 s |
| 7 | Look at Terminal 8 | Lines for the Stripe events, each answered 200 | 10 s |
| 8 | Look at the welcome | Tiles of what Premium adds, some with "Try it" (read aloud "Try " the feature), an "Also included:" line, "Plan" "Premium, $20/month", "Renews" a date, "Paid with" the card, "View billing" and "Start chatting" | 15 s |
| 9 | Click the symbol above the title | Its movement stops; the pointer text becomes "Resume symbol animation". With reduced motion it does not move and is named "AGIWORKFORCE" | 5 s |
| 10 | Reload | The same welcome without the confetti | 30 s |
| 11 | Click "View billing" | Settings, Billing: "Premium plan", "Status" "Active" | 20 s |

Without STRIPE-HOOKS the welcome stops after 30 seconds at "Your Premium plan has not activated yet. Check its status in billing before you buy again." with "View billing" and "Check again". "Check again" asks Stripe for the payment once more: it reads "Checking…" and cannot be pressed while it does, then the plan starts, or the same words stay.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 13 | Loading | Open `http://localhost:3000/settings/billing` | Grey shapes, then the plan; never "Free plan" on the way | 40 s |
| 14 | Repeated press | Run `pnpm dev:accounts reset free` | Terminal says the account was reset | 30 s |
| 15 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 16 | Repeated press | Set up SIGN-IN free | The account button shows your name | 20 s |
| 17 | Repeated press | Open `http://localhost:3000/pricing` | The plan cards | 20 s |
| 18 | Repeated press | Rapid-click "Get Premium" | One Stripe page; the gate counts one checkout request | 30 s |
| 19 | Session ends while idle | Go back | The pricing page | 10 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The page turns by itself into the visitor's page: "Start free" on the Free card | 75 s |
| 21 | Session ends mid-action | Click "Get Premium" | No Stripe page: a sentence under the button, or the sign-in page. Write which | 15 s |
| 22 | Session ends mid-action | Set up SIGN-IN free | The account button shows your name | 20 s |
| 23 | Input limits | Open `http://localhost:3000/billing?success=true&session_id=nonsense` | The Billing page, no welcome | 20 s |
| 24 | Empty | Open `http://localhost:3000/billing` | The Billing page: there is nothing to welcome | 20 s |
| 25 | Error | Set up GATE-FAIL-ONCE | The page of the gate says "Network gate: One server error" | 2 s |
| 26 | Error | Open `http://localhost:3000/pricing` | The plan cards | 20 s |
| 27 | Error | Click "Get Premium" | "The network gate answered instead of the server." under the Premium button | 15 s |
| 28 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 29 | Offline | Click "Get Premium" | "Could not reach the server." under the button; no Stripe page | 15 s |
| 30 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 31 | Refresh | Reload | The pricing page without the error sentence | 20 s |

### Pass

One test payment made the account Premium, the welcome said so only after the plan was active, and no failed try opened a second checkout.

### Fail

Take a screenshot (never of a card number), and write the step number, the words, and the Terminal 8 line for the event.

### Reset

1. Run `pnpm dev:accounts reset free` and `pnpm dev:accounts reset new`.
2. In the Stripe Dashboard (test mode) cancel the subscription made here.

## Flow PLANS-03: A declined card and a 3-D Secure check at checkout

Covers: `outside:stripe/checkout`, `web:/pricing`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/pricing`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free`; STRIPE-STACK and STRIPE-HOOKS are done.
- Anchors: the card "Premium" with "Get Premium".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Get Premium" | Stripe's payment page | 30 s |
| 2 | Look at the top of Stripe's page before anything is typed | It shows "Test mode" or "Sandbox" | 5 s |
| 3 | Type the declined card `4000 0000 0000 0002` with a later date and `123` (a person) | The card is in the form | 60 s |
| 4 | Click the terms box on Stripe's page | It is ticked | 5 s |
| 5 | Click Stripe's button that subscribes | Stripe says the card was declined and the page stays | 30 s |
| 6 | Type the 3-D Secure card `4000 0027 6000 3184` in place of it (a person) | The card is in the form | 60 s |
| 7 | Click Stripe's button that subscribes | A test window of Stripe that asks to confirm or fail the payment | 30 s |
| 8 | Click its button that fails the check | Stripe says the check did not pass; no charge | 20 s |
| 9 | Open `http://localhost:3000/settings/billing` | "Free plan": nothing was bought | 30 s |
| 10 | Open `http://localhost:3000/pricing` | The plan cards | 20 s |
| 11 | Click "Get Premium" | Stripe's payment page again | 30 s |
| 12 | Type `4000 0027 6000 3184` with a later date and `123` (a person) | The card is in the form | 60 s |
| 13 | Click the terms box on Stripe's page | It is ticked | 5 s |
| 14 | Click Stripe's button that subscribes | The test window again | 30 s |
| 15 | Click its button that completes the check | "Welcome to Premium" on this Mac | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 17 | Loading | Open `http://localhost:3000/settings/billing` | Grey shapes, then "Premium plan" | 40 s |
| 18 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 19 | Repeated press | Open `http://localhost:3000/pricing` | Premium reads "Current plan", greyed: it cannot be bought twice | 30 s |
| 20 | Session ends while idle | Not applicable: Stripe's page does not use our session, so the payment is not tied to the tab. | - | - |
| 21 | Session ends mid-action | Run `pnpm dev:accounts reset free` | Terminal says the account was reset | 30 s |
| 22 | Input limits | Not applicable: the card fields are Stripe's own and are not tested here. | - | - |
| 23 | Empty | Open `http://localhost:3000/settings/billing` | "Free plan" and "Invoices appear here once you are billed on a paid plan." | 30 s |
| 24 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 25 | Error | Open `http://localhost:3000/pricing` | "Checkout availability could not be verified. Refresh this page to try again." | 30 s |
| 26 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 27 | Offline | Reload | The browser says it cannot load the page | 15 s |
| 28 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 29 | Refresh | Reload | The pricing page with its buttons ready | 30 s |

### Pass

A refused card and a failed check bought nothing; a passed check bought the plan once.

### Fail

Take a screenshot (never of a card number), and write the step number and Stripe's words.

### Reset

1. Set up GATE-NORMAL. Run `pnpm dev:accounts reset free`.
2. Cancel the test subscription in the Stripe Dashboard.

## Flow PLANS-04: The upgrade page and the order page, up to payment

Covers: `web:/upgrade`, `web:/upgrade/[plan]`, `panel:web/upgrade-chooser`, `panel:web/upgrade-order-screen`, `panel:web/upgrade-order-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/upgrade`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free`; STRIPE-STACK is done.
- Anchors: the heading "Upgrade"; a link "Back"; a card "Your plan".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/upgrade` | "Checking your plan…", then "Your plan" "Free" "Free", a card "Premium" marked "Recommended" at "$20/month" with "What changes" and "Continue with Premium", and "Or jump ahead:" "Max, $100/month" | 30 s |
| 2 | Click "Continue with Premium" | "Upgrade" back link, the heading "Premium", a box "Order details" with "Premium" "$20.00" and "Tax is calculated at checkout." | 30 s |
| 3 | Look under the box | A tick box that starts "You agree that AGI Workforce will charge the payment method you provide at checkout in the amount above now and on a recurring monthly basis" with a link "terms", and a greyed "Subscribe to Premium" | 5 s |
| 4 | Click the tick box | "Subscribe to Premium" becomes active | 3 s |
| 5 | Click "Upgrade" at the top | The upgrade page | 15 s |
| 6 | Open `http://localhost:3000/upgrade/max` | Two buttons "Max" and "Ultra", each with a price "/month + tax"; "Max" is selected. A plan without a list price would read "Contact sales": BLOCKED, both have one | 30 s |
| 7 | Click the tick box | It is ticked | 3 s |
| 8 | Click "Ultra" | The order box reads Ultra at $200.00, the tick box is empty again and "Subscribe to Ultra" is greyed: agreeing to Max does not agree to Ultra | 20 s |
| 9 | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 10 | Open `http://localhost:3000/upgrade/premium` | "You are already on Premium." with "Nothing to buy here." and "Go to billing settings" | 30 s |
| 11 | Click "Go to billing settings" | Settings, Billing | 15 s |
| 12 | Set up SIGN-IN ultra | The account button shows your name | 20 s |
| 13 | Open `http://localhost:3000/upgrade` | "This plan was set up for your account by AGI Workforce. Contact support to change it." with a "Contact support" button: this account is a grant, not a card | 30 s |
| 14 | Look for a free trial offer | BLOCKED: an account that came by a friend's invite sees "Start free trial" in place of "Subscribe to Premium" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 16 | Loading | Open `http://localhost:3000/upgrade/premium` | "Loading your account…", then "Calculating your prorated cost…" with the tick box greyed, then the box; no waitlist, no price of zero and no price of another plan | 45 s |
| 17 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Set up SIGN-IN free | The account button shows your name | 20 s |
| 19 | Repeated press | Open `http://localhost:3000/upgrade/premium` | The order box | 30 s |
| 20 | Repeated press | Click the tick box | It is ticked | 3 s |
| 21 | Repeated press | Rapid-click "Subscribe to Premium" | "Subscribing…" and one Stripe page; the gate counts one checkout request | 30 s |
| 22 | Session ends while idle | Open `http://localhost:3000/upgrade/premium` | The order box | 30 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The page has gone by itself to "Log in or sign up", with the way back to the order page | 75 s |
| 24 | Session ends while idle | Reload | "Your session expired." with "Sign in again", or the sign-in page; signing in returns to the order page | 20 s |
| 25 | Session ends mid-action | Open `http://localhost:3000/upgrade` | The sign-in page, which returns to the upgrade page after signing in | 20 s |
| 26 | Session ends mid-action | Set up SIGN-IN free | The account button shows your name | 20 s |
| 27 | Input limits | Open `http://localhost:3000/upgrade/nothing` | The page that says nothing is there | 20 s |
| 28 | Empty | Open `http://localhost:3000/upgrade/team` | The pricing page at the Team card: seats are chosen there | 20 s |
| 29 | Error | Set up GATE-FAILING | The page of the gate says "Network gate: Server errors" | 2 s |
| 30 | Error | Open `http://localhost:3000/upgrade/premium` | "We couldn’t load your billing account. Nothing has been charged." with "Try again" | 30 s |
| 31 | Error | Click "Try again" | The same words; nothing is charged | 15 s |
| 32 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 33 | Offline | Click "Try again" | The same words; the page stays | 15 s |
| 34 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 35 | Refresh | Reload | The order box, with the tick box empty | 30 s |

### Pass

The chooser offered the next plan, the order page charged nothing until ticked and pressed, and each account saw its own sentence.

### Fail

Take a screenshot of the whole window, and write the step number, the account and the words in the order box.

### Reset

1. Set up GATE-NORMAL. Run `pnpm dev:accounts reset free`.

## Flow PLANS-05: Upgrade a paid plan with the saved card

Covers: `web:/upgrade/[plan]`, `panel:web/upgrade-order-panel`, `panel:web/upgrade-promotion-code`, `panel:web/upgrade-chooser`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/upgrade`, signed in as `stripe-premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset stripe-premium`; STRIPE-STACK and STRIPE-HOOKS are done. A person makes, once, in the Stripe Dashboard, test mode, a coupon of 10 percent with the promotion code `QA10`; without it steps 8 to 10 are BLOCKED.
- Anchors: the card "Your plan" "Premium"; "Recommended" on "Max".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/upgrade` | "Upgrading starts a new billing period today, with credit for unused time on your plan.", "Premium" "$20/month" with "This billing period", a percent and "Resets " a date, and "Renews " a date | 30 s |
| 2 | Click "Continue with Max" | "Order details" with lines for the new plan and the unused time, "Subtotal", "Tax", "Total due today" (with "Total" and "Applied balance", or "Credit toward future invoices", when the account has a balance) and the small line "Unused time is credited up to the second you confirm, so the charge can end a few cents higher."; below it the sentence "Your subscription will auto renew on " a date ". You will be charged " a price | 45 s |
| 3 | Look at the box "Payment method" | The card's brand and "4242", with a button "Change"; with no card it would say "No payment method on file" with "Add" | 10 s |
| 4 | Click "Add a promotion code" | A field "Promotion code" with a greyed "Apply" | 3 s |
| 5 | Type `WRONGCODE` | The word is in the field | 2 s |
| 6 | Click "Apply" | A red sentence; the total is unchanged | 20 s |
| 7 | Clear the field | The field is empty | 2 s |
| 8 | Type `QA10` | The word is in the field | 2 s |
| 9 | Click "Apply" | "Promotion QA10: 10% off this payment." with "Remove", a line "Discount (QA10)" and a lower total. A tick set before is gone, because the price is another | 30 s |
| 10 | Click "Remove" | The full total again | 30 s |
| 11 | Click "Change" | The button reads "Opening…", then Stripe's customer page on "Overview" (cards are under "Wallet"); its way back returns to this order page | 30 s |
| 12 | Look at the top of Stripe's page before anything is typed | The page shows no "Test mode" words; its address holds "secret=test_" | 5 s |
| 13 | Click Stripe's button that adds a card | A card form | 10 s |
| 14 | Type `4000 0000 0000 0341` with a later date and `123` (a person) | The card is in the form | 60 s |
| 15 | Click Stripe's button that saves it as the default | The card is listed as default | 30 s |
| 16 | Open `http://localhost:3000/upgrade/max` | The box "Payment method" shows "0341" | 45 s |
| 17 | Click the tick box | "Subscribe to Max" becomes active | 3 s |
| 18 | Click "Subscribe to Max" | Stripe's page for the unpaid invoice, because the card is refused | 45 s |
| 19 | Open `http://localhost:3000/settings/billing` | "Premium plan": the plan did not change | 30 s |
| 20 | Set up PORTAL-CARD: in Stripe's portal make `4242` the default card again (a person) | "4242" is the default | 90 s |
| 21 | Open `http://localhost:3000/upgrade/max` | The order box | 45 s |
| 22 | Click the tick box | It is ticked | 3 s |
| 23 | Click "Subscribe to Max" | "Subscribing…", then "You’re on Max.", "Your new capacity is active. It can take a moment to appear everywhere." and "Back to chat" | 60 s |
| 24 | Click "Back to chat" | The chat | 15 s |
| 25 | Open `http://localhost:3000/pricing` | The Premium card button reads "Switch to Premium", Max "Current plan" | 30 s |

A plan billed by Apple or Google shows "Manage with Apple" or "Manage with Google Play" in place of the offer, on `/upgrade` and on `/upgrade/max` alike, also while the plan is on hold or paused in the store, and a failed renewal shows "Open billing" (flow CANCEL-03). Both are BLOCKED here.

A price agreed to and then left for more than 10 minutes, or changed meanwhile, is not charged: a red sentence says "Nothing was charged.", the order is priced again and the tick box is empty.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 27 | Loading | Open `http://localhost:3000/upgrade/ultra` | "Calculating your prorated cost…" until the lines arrive; "Loading…" in the payment box; the lines and the price do arrive | 90 s |
| 28 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 29 | Repeated press | Rapid-click "Change" | "Opening…", greyed, and one page of Stripe; the gate counts one request | 30 s |
| 30 | Repeated press | Open `http://localhost:3000/upgrade/ultra` | The order box with the tick box empty | 45 s |
| 31 | Repeated press | Click the tick box | It is ticked | 3 s |
| 32 | Repeated press | Rapid-click "Subscribe to Ultra" | One charge: the Stripe Dashboard lists one new invoice, and "You’re on Ultra." shows | 60 s |
| 33 | Session ends while idle | Open `http://localhost:3000/upgrade` | "You're on our top self-serve plan. Change or cancel it any time in Billing." with "Manage billing" | 30 s |
| 34 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 35 | Session ends mid-action | Look | No "Manage billing" button | 5 s |
| 36 | Session ends mid-action | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 37 | Input limits | Run `pnpm dev:accounts reset stripe-premium` | Terminal says the account was reset | 60 s |
| 38 | Input limits | Open `http://localhost:3000/upgrade/max` | The order box | 45 s |
| 39 | Input limits | Click "Add a promotion code" | The field | 3 s |
| 40 | Input limits | Type `   ` | "Apply" stays greyed for spaces | 3 s |
| 41 | Empty | Open `http://localhost:3000/upgrade/premium` | "You are already on Premium." | 30 s |
| 42 | Error | Set up GATE-FAIL-ONCE | The page of the gate says "Network gate: One server error" | 2 s |
| 43 | Error | Open `http://localhost:3000/upgrade/max` | "No charge could be calculated for this plan right now." and "The network gate answered instead of the server."; "Subscribe to Max" greyed | 30 s |
| 44 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 45 | Offline | Click "Change" | "Could not reach the server." | 15 s |
| 46 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 47 | Refresh | Reload | The order box with the lines and totals | 45 s |

### Pass

The charge was itemised before it was made, a refused card left the plan as it was, and one press made one invoice.

### Fail

Take a screenshot of the order box, and write the step number, the totals shown and the invoice in the Stripe Dashboard.

### Reset

1. Set up GATE-NORMAL. Run `pnpm dev:accounts reset stripe-premium`.
