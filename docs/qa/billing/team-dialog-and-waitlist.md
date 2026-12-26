# The move to Team, the waitlist and access codes

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

How a personal plan moves to Team, and what a person sees while paid plans are closed. The pricing and order pages are in plans-and-upgrade.

## Covers

- `web:/pricing`
- `dialog:web/upgrade-confirm`
- `dialog:web/upgrade-waitlist`
- `web:/upgrade/[plan]`

## Set up for this file

- **STRIPE-STACK.** In `apps/web/.env.local` the Stripe keys start `sk_test_` and `pk_test_`. Add `STRIPE_CHECKOUT_ENABLED=true`, `NEXT_PUBLIC_CHECKOUT_ENABLED=true`, `AGI_BILLING_WAITLIST_OPEN=1` and a `CRON_SECRET` of 32 characters or more. A key that starts `sk_live_` means stop and ask a person.
- **STRIPE-HOOKS.** In Terminal 8, signed in to the same Stripe test account with `stripe login`, run `stripe listen --all-snapshot --forward-to localhost:3001/api/stripe-webhook` (without `--all-snapshot` the command stops with an error, https://docs.stripe.com/cli/listen, read 2026-12-25; Stripe asks for version 1.51.0 or later). Put the `whsec_` secret it prints into `STRIPE_WEBHOOK_SECRET` in the same file, then restart the web server. Leave the command running.
- **Cards**, Stripe's test cards as https://docs.stripe.com/testing lists them (read 2026-12-25), with any later date and any three digits: paid `4242 4242 4242 4242`; "Generic decline" `4000 0000 0000 0002`; "Always authenticate", a 3-D Secure check on every payment, `4000 0027 6000 3184`; "Decline after attaching", which is saved and then refused at every charge, `4000 0000 0000 0341`; "Fraudulent (synchronous)", paid and disputed in the same moment, `4000 0000 0000 0259`. Never a real card.
- **STRIPE-PAGE.** A person types every card on Stripe's pages; an agent only watches. Before the first field, the page must show "Test mode" or "Sandbox". If it does not, close it and stop.

## Flow TEAMUP-01: Team from a personal plan

Covers: `web:/pricing`, `dialog:web/upgrade-confirm`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/pricing`, signed in as `stripe-premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset stripe-premium`; STRIPE-STACK is done. Nothing is bought in this flow.
- Anchors: the switch "Team & Enterprise"; the "Team" card.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Team & Enterprise" | The Team card says "Team starts as a new plan. Contact sales to move from Premium, or get Team here after Premium ends.", with "Contact sales" and no "Get Team" button | 5 s |
| 2 | Click "Contact sales" in the Team card | The contact sales page | 20 s |
| 3 | Press the browser's back button | The pricing page | 20 s |
| 4 | Look for the dialog that changes seats | BLOCKED here: "Change seats" with "Order details", "Renews " a date, "Add a promotion code", "Cancel", "Confirm · 3 seats" and "Changing seats…" need an account on Team. The same dialog reads "Upgrade to Max" with "Confirm and pay " an amount and "Upgrading…" when Max is chosen in the Upgrade dialog of the chat; "Start Max · pay " an amount needs a plan with no card charge, and "Start free trial" needs an invite | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 6 | Loading | Open `http://localhost:3000/pricing#pricing-team-title` | The Team card; no "Get Team" button that can be pressed before the plan is read | 45 s |
| 7 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 8 | Repeated press | Triple-click "Contact sales" in the Team card | One contact sales page | 20 s |
| 9 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 5 s |
| 10 | Session ends mid-action | Open `http://localhost:3000/pricing#pricing-team-title` | The Team card for a visitor, or the sign-in page; no charge. Write which | 30 s |
| 11 | Session ends mid-action | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 12 | Input limits | Open `http://localhost:3000/pricing#pricing-team-title` | The Team card | 20 s |
| 13 | Input limits | Clear the field "Seats" | The field reads 2 | 3 s |
| 14 | Empty | Not applicable: the card always has a sentence and a link for a paid personal plan, so it has no empty state. | - | - |
| 15 | Error | Set up GATE-FAIL-ONCE | The page of the gate says "Network gate: One server error" | 2 s |
| 16 | Error | Reload | The pricing page; no charge starts | 30 s |
| 17 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 18 | Offline | Click "Contact sales" in the Team card | The browser's or the page's own words about no connection | 20 s |
| 19 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 20 | Refresh | Open `http://localhost:3000/pricing#pricing-team-title` | The same sentence and "Contact sales" in the Team card | 30 s |

### Pass

The Team card said how to move from the personal plan, and no button led to a refusal.

### Fail

Take a screenshot of the Team card, and write the step number and the words shown.

### Reset

1. Set up GATE-NORMAL.

## Flow TEAMUP-02: While paid plans are closed: waitlist and access code

Covers: `dialog:web/upgrade-waitlist`, `web:/pricing`, `web:/upgrade/[plan]`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/pricing`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free`; remove the `AGI_BILLING_WAITLIST_OPEN` line from `apps/web/.env.local` and restart the web server. The operator switch that opens upgrades is off.
- Anchors: the card "Premium" with "Join the Premium waitlist".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Join the Premium waitlist" | A dialog "Join the Premium upgrade waitlist" with "Joining…", then "You’re on the Premium waitlist" and "We’ll let you know in Notifications when you can upgrade to Premium." | 30 s |
| 2 | Look under that | "Have an access code?", a field "Access code" with "Enter code" in it, and a greyed "Continue with code" | 5 s |
| 3 | Press Escape | The pricing page: the Premium card says "You’re on the waitlist" with "Enter access code" (read aloud "Enter access code for Premium") | 5 s |
| 4 | Click "Enter access code" | The dialog "You’re on the Premium waitlist" | 10 s |
| 5 | Press Escape | The dialog is gone | 3 s |
| 6 | Open `http://localhost:3000/upgrade/max` | The order box shows "Max" and a price "+ tax", then a card "Join the Max upgrade waitlist" with "Join upgrade waitlist" and the code field | 45 s |
| 7 | Click "Join upgrade waitlist" | "Joining…", then "You’re on the Max waitlist" | 20 s |
| 8 | Look for a working code | BLOCKED unless a person makes an invite code: then "Checking code…", "Opening checkout…" and the way to pay opens | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 10 | Loading | Reload | "Loading your account…" before the box | 45 s |
| 11 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 12 | Repeated press | Open `http://localhost:3000/upgrade/ultra` | The card with "Join upgrade waitlist" | 45 s |
| 13 | Repeated press | Rapid-click "Join upgrade waitlist" | One request on the gate; one "You’re on the Ultra waitlist" | 20 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 5 s |
| 15 | Session ends mid-action | Click the field "Access code" | The cursor is in it | 2 s |
| 16 | Session ends mid-action | Type `QA-CODE` | The word is in the field | 2 s |
| 17 | Session ends mid-action | Press Return | A red sentence under the field, or the sign-in page. Write which | 20 s |
| 18 | Session ends mid-action | Set up SIGN-IN free | The account button shows your name | 20 s |
| 19 | Input limits | Open `http://localhost:3000/upgrade/max` | The waitlist card | 45 s |
| 20 | Input limits | Click the field "Access code" | The cursor is in it | 2 s |
| 21 | Input limits | Type `AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB` | The field stops at 50 characters | 5 s |
| 22 | Input limits | Clear the field | "Continue with code" is greyed | 3 s |
| 23 | Empty | Press Return | "Enter your access code." | 5 s |
| 24 | Error | Set up GATE-FAIL-ONCE | The page of the gate says "Network gate: One server error" | 2 s |
| 25 | Error | Type `QA-CODE` | The word is in the field | 2 s |
| 26 | Error | Click "Continue with code" | "The network gate answered instead of the server."; the code stays | 15 s |
| 27 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 28 | Offline | Click "Continue with code" | "Could not reach the server." | 15 s |
| 29 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 30 | Refresh | Reload | "You’re on the Max waitlist" still | 45 s |

### Pass

A closed account could join once and was never shown a payment page.

### Fail

Take a screenshot of the dialog, and write the step number, the words and the plan.

### Reset

1. Set up GATE-NORMAL.
2. Put `AGI_BILLING_WAITLIST_OPEN=1` back and restart the web server. Run `pnpm dev:accounts reset free`.
