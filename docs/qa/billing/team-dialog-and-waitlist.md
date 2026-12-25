# The Team upgrade dialog, the waitlist and access codes

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The dialog that shows a charge before a Team upgrade, and what a person sees while paid plans are closed. The pricing and order pages are in plans-and-upgrade.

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

## Flow TEAMUP-01: The Team upgrade dialog, then leave it

Covers: `web:/pricing`, `dialog:web/upgrade-confirm`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/pricing`, signed in as `stripe-premium`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset stripe-premium`; STRIPE-STACK is done. Nothing is confirmed in this flow.
- Anchors: the switch "Team & Enterprise"; the "Team" card.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Team & Enterprise" | The Team card with a "Get Team" button | 5 s |
| 2 | Click "Get Team" | A dialog "Upgrade to Team" with "Calculating your prorated cost…", then "Review the charge before it goes to your saved card.", a plan summary, "Order details" ending in "Total due today" and "Unused time is credited up to the second you confirm, so the charge can end a few cents higher.", "Cancel" and "Confirm and pay " the amount | 30 s |
| 3 | Look under the order details | "Renews " a date ", then " a price, and the link "Add a promotion code" | 5 s |
| 4 | Click "Cancel" | The dialog closes; nothing was charged | 5 s |
| 5 | Look for the other words of this dialog | BLOCKED here: "Change seats" with "Confirm · 3 seats" and "Changing seats…" need a team workspace; "Start Team · pay " an amount needs a plan with no card charge; "Start free trial" needs an invite; "Upgrading…" shows only after "Confirm and pay" | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 6 | Loading | Set up GATE-SLOW | The page of the gate says "Network gate: Slow" | 2 s |
| 7 | Loading | Click "Get Team" | The dialog with the calculating sentence; the pay button greyed until the lines arrive | 30 s |
| 8 | Loading | Click "Cancel" | The dialog is gone | 5 s |
| 9 | Repeated press | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 10 | Repeated press | Triple-click "Get Team" | One dialog | 30 s |
| 11 | Repeated press | Press Escape | The dialog closes | 3 s |
| 12 | Session ends while idle | Set up SESSION-REVOKED | The page is unchanged | 5 s |
| 13 | Session ends mid-action | Click "Get Team" | A sentence in the dialog, or the sign-in page; no charge. Write which | 30 s |
| 14 | Session ends mid-action | Set up SIGN-IN stripe-premium | The account button shows your name | 20 s |
| 15 | Input limits | Open `http://localhost:3000/pricing#pricing-team-title` | The Team card | 20 s |
| 16 | Input limits | Clear the field "Seats" | The field reads 2 | 3 s |
| 17 | Empty | Not applicable: the dialog opens only with a plan and a price, so it has no empty state. | - | - |
| 18 | Error | Set up GATE-FAIL-ONCE | The page of the gate says "Network gate: One server error" | 2 s |
| 19 | Error | Click "Get Team" | "The network gate answered instead of the server." in the dialog; the pay button greyed | 30 s |
| 20 | Error | Click "Cancel" | The dialog is gone | 5 s |
| 21 | Offline | Set up GATE-OFFLINE | The page of the gate says "Network gate: No connection" | 2 s |
| 22 | Offline | Click "Get Team" | "Could not reach the server." in the dialog | 20 s |
| 23 | Refresh | Set up GATE-NORMAL | The page of the gate says "Network gate: Normal" | 2 s |
| 24 | Refresh | Reload | No dialog, the pricing page | 30 s |

### Pass

The dialog showed the whole charge before any press and Cancel charged nothing.

### Fail

Take a screenshot of the dialog, and write the step number and the words shown.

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
