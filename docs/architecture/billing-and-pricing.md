# Billing and pricing

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-26

How AGI Workforce prices plans and collects payment. One global USD catalog;
Stripe, Apple and Google localize it. Decided in
`docs/decisions/2026-11-28-global-usd-catalog.md`, which supersedes every earlier
regional price and channel allowance decision. The identifier migration and the
rollback procedure are in `docs/runbooks/billing-catalog-migration.md`.

This page owns the catalog, how a price reaches Stripe and the stores, the subscription lifecycle,
and the payment events we handle. Other owners: credits and top-ups are in
[credits.md](credits.md), who gets what and why a plan is what it is in
[commercial.md](../product/commercial.md), cost and margin method in
[cost-accounting.md](cost-accounting.md), and the operator steps for a refund, a dispute or a
missing plan in [billing-support-and-refunds.md](../runbooks/billing-support-and-refunds.md).

Status on 2026-12-26: paid checkout is implemented on main and switched off. No plan is sold before
2027-01-01 (`docs/product/commercial.md`, Bootstrap Rule). Credits without a plan (pay per use) are
implemented on main, switched off and awaiting migration 0488. This page says what the code does,
not what has been seen working in production. Sections 2, 3 and 7, the checkout switch and the tax alert were read against the
code on 2026-12-26; sections 1 and 6 were last read on 2026-12-24 and the rest on 2026-11-29.

Read this before touching a price, a plan, a Stripe object or a store product.
Do not reintroduce a country price, an exchange rate, a tax rate or a per-channel
allowance: each was removed on purpose, and the reasons are below.

## 1. The catalog

The catalog is code: `packages/contracts/types/src/billing-catalog.ts`
(`BILLING_PLAN_PRICING`), versioned by `BILLING_PLAN_CATALOG_VERSION` in
`billing-plan-catalog.ts` (version 6 since the Basic plan was removed).

| Plan          | Internal id    | Monthly       | Yearly          | Stripe lookup key                                     |
| ------------- | -------------- | ------------- | --------------- | ----------------------------------------------------- |
| Local Mode    | `local-only`   | $0            |                 | none                                                  |
| BYOK          | `byok`         | $0            |                 | none                                                  |
| Free          | `free`         | $0            |                 | none                                                  |
| Premium       | `premium`      | $20           |                 | `agi_premium_monthly`                                 |
| Max           | `max`          | $100          |                 | `agi_max_monthly`                                     |
| Ultra         | `ultra`        | $200          |                 | `agi_ultra_monthly`                                   |
| Team Standard | `team`         | $25 per seat  | $240 per seat   | `agi_team_monthly`, `agi_team_yearly`                 |
| Team Premium  | `team_premium` | $125 per seat | $1,200 per seat | `agi_team_premium_monthly`, `agi_team_premium_yearly` |
| Enterprise    | `enterprise`   | contract      | contract        | none; resolved by `STRIPE_PRODUCT_ENTERPRISE`         |

- Every price is a **USD base price, net of tax** (`BILLING_BASE_CURRENCY`,
  `BILLING_BASE_PRICE_TAX_BEHAVIOR = 'exclusive'`). There is no second currency.
- Individual plans are monthly only. Premium yearly was withdrawn on 2026-09-27;
  existing yearly subscribers keep it (`WITHDRAWN_BILLING_INTERVALS`).
- The price points and their keys are `CATALOG_PRICE_POINTS` in
  `packages/contracts/types/src/billing-price-points.ts`. The amount is never
  restated there; it is read from the catalog.

### Plan keys

The internal ids in the table are the only plan keys, stored and on the wire.
Every surface reads one through `parseBillingPlanTier` (`billing-catalog.ts`),
which returns a plan, no plan, or an unrecognised key, and folds no spelling into
a plan. A trusted read (a stored row, a resolved entitlement, the routing tier)
uses `requireBillingPlanTier`: no plan is Free, an unrecognised key throws
`UnrecognizedBillingPlanError` (code `billing_plan_unrecognized`), and
entitlement resolution logs it with `reconcile: billing_plan_unrecognized`
instead of serving the account as Free. A web route answers it with 409 and
`ErrorCode.BILLING_PLAN_UNRECOGNIZED`, the chat gateway with 409 and
`billing_plan_unrecognized`; both send only the fixed support line
(`BILLING_PLAN_UNRECOGNIZED_MESSAGE`), never the stored key, and log the
refusal at error level with the `reconcile` tag
(`apps/web/lib/billing/unrecognized-plan.ts`). `normalizeBillingPlanTier` is only for
input nothing is granted on. Access tier, product tier and routing tier are
exhaustive `Record<BillingPlanTier, ...>` tables, so a new plan is a compile
error. Retired spellings (`hobby`, `pro_plus`, `pro+`, `max-15x`, `max15x`,
`max_20x`) were rewritten in every stored row by migration 0442, and
`check:retired-plan-keys` fails on one spelled in product code.

`pro` and `max_15x` became `premium` and `ultra` on 2026-12-12. Migration 0474
rewrites stored rows, and `renamed-plan-keys.ts` (`renamed_plan_keys.rs` in the
Rust model registry) reads the old values until every row, Stripe price metadata stamp, store
product map and device cache has moved. `team` kept its id: it is the workspace
subscription that holds both seat types, and `team_premium` is its premium seat
price point. Lookup keys did not change.

`basic` was removed on 2026-12-24 (D-2026-12-24-05). The same two files read a
stored or received `basic` as `free`, never as a paid plan, and
`check:retired-plan-keys` fails on `basic` used as a plan in product code.
Versions 1 to 5 of the catalog stay readable. A Stripe price stamped with the
removed plan stays known to the webhook and resolves to `free`: the account's
row goes to Free with its Stripe ids kept, and `billing-removed-plan-alert.ts`
writes to the billing incident mailbox once for each subscription, because Stripe
is charging for a plan that no longer exists.

The Rust readers refuse the same way. The registry's Auto resolver maps a plan
key through `routing_tier` and returns `RegistryError::UnrecognizedPlan`
(`billing_plan_unrecognized`) for a key the catalog does not name. The CLI's
`tier_cache::parse_plan` returns `UnrecognisedPlan`: managed Auto routing refuses
with "plan not recognised, contact support", nothing is cached, and the model
listings and picker lock every Cloud model instead of showing the account as
Free. An absent or blank key is Free in every reader. The CLI routes each plan
on its own registry tier, keeps BYOK and Local
Mode distinct, and gates managed cloud in the CLI on the plan's own
`developer_surfaces` capability. One exemption: the Tauri
desktop router (`apps/desktop/src-tauri/src/core/llm/llm_router.rs`) still spells
`hobby` in its own budget-plan checks, because that build is not shipped. The
registry now refuses `hobby` there as well, so that router gets no Auto policy
candidate for it and logs the error.

## 2. Entitlement is the plan, never the channel

A customer's managed usage and features come from the plan and the catalog
version it was sold at (`managed-usage-limits.ts`,
`MANAGED_USAGE_LIMITS_BY_CATALOG_VERSION`), and from nothing else. A Premium
subscriber has the same allowance whether they paid on the web, in iOS or in
Google Play, in any country. The old `effectiveManagedUsageLimit` scaling, which
gave India, iOS and Google Play buyers fewer credits for the same plan, is gone.

A changed allowance is a new catalog version, never an edit of an old one. Free is the exception: its allowance changes on
a date (`FREE_ALLOWANCE_CHANGES_AT`, rules in [credits.md](credits.md)), for every account. Limits stored in
`free_usage_controls` can only make it smaller (`freeWindowsFor` in `apps/web/lib/services/free-trial-service.ts`).

## 3. Financial authorization: the payment-cost policy

What a payment costs AGI is a versioned estimate, `PAYMENT_COST_POLICY` in
`packages/contracts/types/src/billing-revenue.ts`, used only to decide whether a
plan may be sold on a channel. It never changes an allowance.

It holds, per channel and with a source and a reading date, the card and platform fees we count on:

- **Web, Stripe:** card processing, the international card surcharge (always assumed), Billing and Tax.
  Adaptive Pricing costs us nothing.
- **iOS:** the store commission of the first year and the lower one after it. The small business rate
  counts only once `APPLE_SMALL_BUSINESS_PROGRAM.enrolled` says so.
- **Google Play:** the subscription commission, with the regions that split it.

The rates are in the code and are not copied here. What we really paid is in the private business
archive.

Tax is never counted as revenue: web prices are tax-exclusive, so the charge
before tax is the gross, and a top-up is credited from the Checkout subtotal,
which excludes tax. Store proceeds are already after the store's tax handling.
Reconcile the estimate monthly against Stripe balance transactions, App Store
proceeds and Google Play earnings; a persistent gap revises the policy version.

**Sellability check.** `channelSellability(plan, channel)` passes when a month
of expected net proceeds, less an assumed refund share, pays for the plan's whole
monthly allowance, what the dearest provider adds to its list price in fees and sales tax
(`dearestPurchaseMultiple`), and a provider-failure buffer, at the store's dearest
(first-year) rate. `unsellableChannelOffers()` must be empty; the contracts test
`billing-revenue.test.ts` fails CI otherwise. The refund share and the buffer are the lead's assumed
pass-rule inputs and are replaced by measured rates when they exist. The check
covers inference only; infrastructure, support and fixed cost are outside it
([cost-accounting.md](cost-accounting.md)).

## 4. Web: Stripe

### Prices and lookup keys

There is no price id in configuration. The app reads the account's prices
(`apps/web/lib/stripe-price-registry.ts`, cached for 10 minutes per instance):

- The **current** price of a point is the active price carrying its lookup key.
  Checkout opens for it only when it charges exactly the catalog amount, in USD,
  tax-exclusive, at the right cadence, with no hand-set `currency_options`, and
  with matching metadata. Anything else keeps checkout closed for that plan and
  is logged with the reason.
- **Any** AGI price, current or retired, resolves to its plan through the
  metadata `agi_plan` and `agi_interval` (`CATALOG_PRICE_METADATA_KEYS`). That is
  how renewals, refunds and delayed webhooks on the rupee prices
  or the retired yearly Premium price still find their plan. A price without the
  metadata is not an AGI price: the webhook refuses to provision from it.
- Test and live are separate by construction: a test key only sees test prices.

`scripts/billing/stripe-catalog-sync.mjs` keeps the account in this shape (§10).

### Checkout

`apps/web/app/api/checkout/route.ts` and `apps/web/app/api/billing/top-up/route.ts`:

- `adaptive_pricing: { enabled: true }`
  (`buildCheckoutLocalizationParams`). No session `currency` is sent, so Stripe
  prices from the USD price and converts it for eligible buyers. A session it
  cannot convert is charged in USD. For cross-border subscriptions Adaptive
  Pricing supports cards, Link, Apple Pay and Google Pay only.
- `automatic_tax: { enabled: true }`, `tax_id_collection`, required billing
  address (`buildCheckoutTaxParams`). Stripe Tax calculates on the USD price and
  reports in USD (docs.stripe.com/tax/calculating/adaptive-pricing).
- The buyer pays Stripe's 2 to 4% conversion fee inside the local price, and a
  local renewal amount can change with the exchange rate at each renewal. The
  trial disclosure says so; Stripe's own page says so at checkout.
- Session, PaymentIntent and invoice amounts stay in USD; the local amount is in
  `presentment_details` on `checkout.session.completed` and `payment_intent.succeeded`.

### Display

Pricing pages show the USD base price and the footnote "Prices are in US dollars
and don't include applicable tax. Checkout shows your total, in your local
currency where available." The page never computes a local price.
`/api/pricing/localized` keeps its wire shape for shipped clients and always
returns USD entries (`localized: false`, `taxIncluded: false`). It also says whether the server takes a
checkout now (`checkoutOpen`), and the pricing page and the upgrade dialog follow that answer
(`checkoutState` in `apps/web/features/billing/lib/localized-pricing.ts`).

### Plan changes

A subscription keeps the currency it was created in. Adaptive Pricing
subscriptions are USD subscriptions with a local presentment currency, so they
change plan normally. A subscription still on an earlier rupee price cannot move
to a USD price in place (Stripe refuses mixed currencies); the upgrade routes
refuse it and point to support. None is active in live mode (2026-11-28).

### Tax registration

Stripe Tax calculates and reports. It does not register AGI, file returns or
remit. The account holds one registration: US, Texas state sales tax. Where AGI
is not registered, Stripe Tax calculates zero tax. Which other registrations are
required (EU OSS, UK VAT, India OIDAR GST, Australia GST and so on) is an owner
and accountant decision, asked in `audit/decisions/founder-actions.md`, "[Billing] Tax registrations before the first web
sale"; this
repository never represents a registration the account does not hold.

When Stripe returns a completed checkout with no tax calculated, the webhook still gives the person
what they paid for and logs an error that starts `TAX NOT COLLECTED`
(`apps/web/app/api/stripe-webhook/lib/db.ts`). Nothing mails that line or puts it in a queue, and the host keeps
logs for one day only, so read it the same day. The line appears only when calculation was off, failed or had no address. It
does **not** find sales in a place where we are not registered: Stripe reports those as calculated with an amount of zero, and
we log them as normal (`describeSessionTax` in `apps/web/lib/billing/tax-policy.ts`). It says nothing about renewals. The
accountant's list comes from Stripe's own tax reports, by country and state (the monthly routine in
[cost-accounting.md](cost-accounting.md)).
Whether tax is owed on such a sale is a question for the accountant, never for this repository.

## 5. Mobile: App Store and Google Play

- Store products are `MOBILE_IAP_PRODUCT_DEFINITIONS` in
  `packages/contracts/types/src/mobile-iap.ts`; store ids come from
  configuration (`docs/runbooks/mobile-store-products.md`).
- The app shows only what StoreKit or Play Billing returns: the localized
  formatted price, currency, period and offer (`apps/mobile/src/features/billing/storePricing.ts`).
  No Stripe price and no hardcoded regional table is shown.
- Planned US store prices are data for the sellability check and the listing:
  `MOBILE_STORE_PRICE_TARGETS_USD`: Premium $20, Max $124.99, Ultra
  $249.99. The stores set every other storefront's price from the base.
- Native purchases are off (`apps/mobile/src/features/billing/storePurchases.json`)
  until pricing, entitlements, store compliance and the store price points are
  verified.
- One account, one subscription: a store purchase is tied to the account by its
  app account token, the catalog withholds plans from an account another channel
  still bills (`subscriptionsUnavailableReason`), "Manage billing" goes to the
  channel that owns the subscription, and a web billing link is not drawn where
  the store forbids it (`billingManagementTarget`).

## 6. Top-ups

Top-ups are whole-dollar amounts from $10 to $1,000 (at most $2,000 a day), priced with inline
`price_data` (USD, tax-exclusive) rather than catalog prices, so they have no
lookup key. They use the same Adaptive Pricing and Stripe Tax settings as
subscriptions. A paid plan billed by Stripe, Apple or Google can buy one, and a
person on Free once credits without a plan are released (`docs/architecture/credits.md`).
Credits bought on the web expire 12 months after purchase, 6 in Japan
(`billing-topups.ts`). Included,
purchased, promotional and early-access usage stay separate ledger kinds.

## 7. Subscription lifecycle, refunds and history

One account has one `subscriptions` row. Its `plan_tier` and `status` follow Stripe or the store that
sold it. What a status allows is decided in one place, the rank ladder in
`apps/web/lib/services/subscription-access-policy.ts`, explained in `docs/product/commercial.md`
("Plan Change, Proration, And Subscription State Transitions"). This section says how a subscription
moves between states.

### 7.1 The states

```mermaid
stateDiagram-v2
    state "Free" as Free
    state "Trial (trialing)" as Trial
    state "Paid (active)" as Paid
    state "Ending at period end" as Ending
    state "Payment failed (past_due, unpaid)" as PastDue
    state "Disputed (past_due and held)" as Disputed
    [*] --> Free
    Free --> Trial: checkout that carries a trial
    Free --> Paid: checkout paid
    Trial --> Paid: first charge succeeds
    Trial --> Free: trial cancelled or no payment method
    Paid --> Paid: renewal, upgrade, scheduled downgrade
    Paid --> Ending: cancel
    Ending --> Paid: resume before the date
    Ending --> Free: the period ends
    Paid --> PastDue: renewal charge refused
    PastDue --> Paid: the open invoice is paid
    PastDue --> Free: Stripe ends the subscription
    Paid --> Disputed: the bank opens a dispute
    Disputed --> Paid: dispute won
    Disputed --> Free: dispute lost
    Paid --> Free: withdrawal, or a refund that ends the plan
```

| State                 | Stored as                                     | What the person has                                                               | How it ends                                          |
| --------------------- | --------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Free                  | no row, `free`, or an ended row               | Free's allowance and features                                                     | A paid checkout                                      |
| Trial                 | `trialing`                                    | The plan. No catalog plan sets a trial length today; only a referral can give one | The first charge, or cancelled                       |
| Paid                  | `active`                                      | The plan and its credit period                                                    | Any arrow above                                      |
| Ending                | `active` with `cancel_at_period_end`          | The plan until the date                                                           | Resume, or the date                                  |
| Payment failed        | `past_due` or `unpaid`                        | Self-serve: Free. Enterprise keeps access until its read-only stage               | The invoice is paid, or Stripe ends the subscription |
| Disputed              | `past_due`, an open row in `billing_disputes` | Free. Bought credits are held                                                     | The dispute closes                                   |
| Checkout not finished | `incomplete`, then `incomplete_expired`       | Free. Nothing is given before the money arrives                                   | The payment confirms, or the attempt expires         |

Stripe's `paused` is stored as `unpaid`, and an unknown Stripe status is stored as `unpaid` with an
error in the log (`apps/web/app/api/stripe-webhook/lib/subscription-status.ts`).

### 7.2 Changing plan

- **Up** between individual plans: `POST /api/upgrade` after `/api/upgrade/preview`. The new price is
  charged that day, minus a credit for the unused time. Both refuse, before anything is charged, while the plan is
  set to end (`isSetToEnd`) or a smaller plan is scheduled (`readScheduleHold` in
  `apps/web/lib/server/stripe-subscription-schedule.ts`). The person first keeps the current plan in Settings,
  Billing. So a payment that fails never costs them the change they had planned. How Stripe itself lets go of a
  finished schedule is untested (BILLING-SCHEDULE-RELEASE-STRIPE-UNVERIFIED-01).
- **Down** between individual plans: `/api/billing/downgrade-preview` puts a Stripe subscription
  schedule on the subscription (`scheduleDowngrade` in `apps/web/lib/server/stripe-plan-change.ts`).
  The smaller plan starts at the period end, without proration. The person can take it back until then.
- **From an individual plan to Team** is no upgrade (`upgradeRefusal` in `apps/web/lib/server/stripe-plan-change.ts`).
  Team starts as a new plan: through sales, or bought after the current plan ends. Nobody can buy it while the workspace
  they own is due to be deleted, or while another person's plan pays for it (`assertWorkspacePurchaseAllowed` in
  `apps/web/lib/services/billing-plan-change-gate.ts`).
- **Team seats** change in the workspace settings (`apps/web/app/api/settings/team/seats/route.ts`).
  Other changes of a Team plan go through the Stripe portal, whose proration is a Dashboard setting
  this repository cannot see. The plan does not follow a change of owner: the previous owner's card keeps paying, and no
  Premium seat can be added until that plan ends (WEB-WORKSPACE-BILLING-HANDOVER-01).
- **Enterprise** changes in the Stripe Dashboard under its contract
  (`docs/runbooks/enterprise-billing.md`).

### 7.3 Webhook events

The one endpoint is `apps/web/app/api/stripe-webhook/route.ts`. It checks in this order: rate limit,
that Stripe is configured, the signature, that a live event meets a live key and a test event a test key (else 400),
and that the event id was not handled before. A handled id answers 200, one still being handled 503
with `Retry-After`. The handler and the "succeeded" mark then commit in one transaction. If the
handler fails, everything it wrote is undone and the answer is 500, so Stripe sends the event again.

An event that can never be matched to an account or an AGI price is not repeated for ever: after
several attempts over at least an hour it is recorded as `unprocessable` and answered with 200
(`apps/web/app/api/stripe-webhook/lib/unprocessable-event.ts`). A person has to settle those rows.
Credits paid for after the account was erased are recorded so at once, because a mail has already asked
the founder to refund them. So is a plan purchase whose payment was refunded in full or disputed before we handled it: no
plan starts, and a mail asks for the subscription to be cancelled in Stripe (`assertPaymentStillEntitles` in
`apps/web/app/api/stripe-webhook/lib/payment-standing.ts`).

| Event                                                                                       | What it changes                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkout.session.completed`                                                                | Starts the plan or adds the credits, once the money is confirmed. Records the withdrawal statement the buyer accepted                                                            |
| `checkout.session.async_payment_succeeded`                                                  | The same, for a method that confirms later                                                                                                                                       |
| `checkout.session.async_payment_failed`                                                     | Subscription: `past_due`. Credits: the open checkout is cleared                                                                                                                  |
| `checkout.session.expired`                                                                  | An abandoned credit checkout stops counting against what the account may buy                                                                                                     |
| `customer.subscription.created`, `.updated`, `.pending_update_applied`                      | Plan, status, period, price and seats; opens or carries the credit period; the Enterprise contract row                                                                           |
| `customer.subscription.deleted`                                                             | The row becomes `canceled` and Free; the usage period closes; seats are released; an Enterprise contract gets its end date                                                       |
| `invoice.paid`, `invoice.payment_succeeded`                                                 | Reads the subscription again from Stripe and applies it; Enterprise invoice row; referral reward, unless any of that payment was returned                                        |
| `invoice.payment_failed`                                                                    | Stores the status Stripe has now and leaves an in-app notice; a replayed event leaves none for an invoice paid since. An open dispute keeps its own hold                         |
| `invoice.created`, `.finalized`, `.updated`, `.marked_uncollectible`, `.voided`, `.overdue` | Enterprise invoice rows and collection dates only                                                                                                                                |
| `charge.refunded`                                                                           | Takes back the refunded share of the credits, and ends the plan when the current period is refunded in full. Changes neither when the person who refunded chose to keep the plan |
| `refund.created`, `refund.updated`, `refund.failed`, `charge.refund.updated`                | The state of a refund request, and the customer's update                                                                                                                         |
| `charge.dispute.created`                                                                    | Opens the hold (section 7.5)                                                                                                                                                     |
| `charge.dispute.updated`, `.closed`, `.funds_reinstated`                                    | Records the state; gives back on a win, ends on a loss                                                                                                                           |
| `radar.early_fraud_warning.created`                                                         | A security event; a warned credit purchase holds the bought credits                                                                                                              |
| `payment_intent.succeeded`, `.payment_failed`, `.requires_action`, `.canceled`              | Auto-reload purchases only                                                                                                                                                       |
| `payment_intent.processing`, `payment_intent.payment_failed`                                | For cards under an Indian mandate: the waiting time, or a mandate that can no longer be charged                                                                                  |

Any other event is logged as unhandled and answered with 200. The switch in
`apps/web/app/api/stripe-webhook/lib/handlers.ts` (`dispatchStripeEvent`) and
`auto-reload-events.ts` beside it are the source of this table. The live endpoint in Stripe has to be
subscribed to all of these. Whether it is cannot be read from this repository; the founder's check is
in `audit/decisions/founder-actions.md` ("Credits without a plan"), which points here.

Events can arrive twice and out of order. The time of the last applied event is kept on the row
(`last_stripe_event_at`), an older snapshot is ignored, and two events of the same second make the
handler ask Stripe for the subscription as it is now. So does an event about a subscription we hold no row for. An ended
subscription gives no plan then, and neither does one whose payment was refunded in full or disputed since, unless we won
the dispute or the person who refunded chose to keep the plan. After a part refund the plan starts and the refunded share of
its allowance is taken back.

### 7.4 Failed payments

| Who sold it        | What the person keeps after a refused renewal                                         | Owner                                               |
| ------------------ | ------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Stripe, self-serve | Nothing paid. There is no grace period; paid features return when the invoice is paid | this section                                        |
| Stripe, Enterprise | Access, then the 30, 60 and 90 day stages                                             | `docs/runbooks/enterprise-billing.md`, section 5    |
| Apple or Google    | The store's grace period, then Free                                                   | `docs/runbooks/mobile-store-products.md`, section 5 |

For a self-serve plan, `invoice.payment_failed` stores Stripe's status and leaves one in-app notice per
attempt. We send no email for it. Settings, Billing then offers "Update payment method" and, when an
invoice is open, a button that pays it (`apps/web/features/billing/components/BillingPlanNotices.tsx`).
Changing the card does not charge it by itself.

Ending access at the first refused renewal is our choice, and the terms and the help article say so.
Stripe leaves that decision to the business. How often Stripe tries again, and whether it then cancels
the subscription or leaves it unpaid, are settings in the Stripe Dashboard. **Their values are not
recorded anywhere in this repository.** The terms of service tell customers that the subscription is
cancelled when Stripe stops retrying (`apps/web/app/terms/page.tsx`), so the setting has to be "cancel".
Reading it in the Dashboard and writing it here settles it.

### 7.5 Cancellation, refunds and disputes

A subscription ends in one of these ways:

1. The person cancels in the Stripe portal, opened from Settings, Billing (`/api/portal`). The plan
   stays until the paid period ends. "Resume" undoes it (`/api/billing/resume-cancellation`).
2. The person asks the support assistant, which does the same after a confirmation
   (`apps/web/lib/support/actions/subscription.ts`).
3. The person schedules the deletion of the account, which stops the renewal. Cancelling the deletion
   restores it (`apps/web/lib/server/account-deletion-plan-renewal.ts`).
4. A 14-day withdrawal, or a refund for which a person chose to end the plan.
5. A dispute is lost.
6. Stripe gives up on a failed payment.
7. A store subscription ends in the App Store or Google Play. We cannot cancel it.
8. We suspend or ban the account. The renewal stops, the plan ends with its current period, a failed payment is
   not tried again and nothing is refunded. Restoring the account turns that renewal on again, unless the
   suspension had to remove a scheduled change: then the plan ends. Only the customer can stop a store plan
   (`apps/web/lib/server/account-status-plan-renewal.ts`).

When a plan ends before its period does, its usage period closes at once. What happens to bought and given credits then
is in [credits.md](credits.md), "Plan allowances". This needs migration 0500, which production does not have yet.

Data is never deleted because a plan ended.

A **refund** goes to the card that paid. Stripe refunds in the buyer's currency at the original
exchange rate and reverses tax on the USD amount. The rules are in `docs/product/commercial.md` and
the published refund policy; the steps are in
[billing-support-and-refunds.md](../runbooks/billing-support-and-refunds.md).

A **dispute** puts the plan on hold at once: the row becomes `past_due`, Stripe stops collecting, the plan's
allowance is taken back and bought credits are held. A win gives them back. A loss ends the
subscription and takes what is left of the disputed credit pack only. Holding bought credits instead
of taking them needs migration 0488, which production does not have yet; before it, a dispute takes the
whole balance.

A **second subscription** for the same account, started by a second checkout, is cancelled and its
payment refunded by the webhook itself, and the person is told
(`apps/web/app/api/stripe-webhook/lib/duplicate-subscription-settlement.ts`).

### 7.6 Daily checks, and recovering missed events

| Job (`vercel.json`)          | What it compares or repairs                                                                                                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `replay-stripe-events`       | Runs the events Stripe could not deliver, or that failed here, through the webhook's own code, the ones about money first. Reports what it could not apply                                          |
| `reconcile-credits`          | Settles queued usage. Reads known Stripe subscriptions again, longest unread first, and repairs status, period and cancellation. Looks for paid plans no account holds. Imports fees and refunds    |
| `reconcile-billed-plans`     | Compares the price Stripe charges with the plan we give. Repairs nothing; logs each difference, and mails a report only once enough subscriptions are compared (`STRIPE_RECONCILIATION_MIN_SAMPLE`) |
| `reset-credits`              | Opens the next credit period                                                                                                                                                                        |
| `expire-purchased-credits`   | Expires old credit packs and sends the reminder before it                                                                                                                                           |
| `expire-bonus-credits`       | Expires granted credits                                                                                                                                                                             |
| `run-auto-reloads`           | Buys a pack for accounts that asked for it                                                                                                                                                          |
| `remind-trials`              | The mail before a trial ends                                                                                                                                                                        |
| `enforce-billing-collection` | Enterprise overdue stages                                                                                                                                                                           |
| `report-enterprise-usage`    | Enterprise overage to Stripe's meter                                                                                                                                                                |
| `reconcile-provider-costs`   | Provider bills against our ledger ([cost-accounting.md](cost-accounting.md))                                                                                                                        |

Stripe repeats a failed live delivery for up to three days, then stops. A longer outage leaves events
undelivered. That includes the time the production database is paused: the
endpoint cannot record an event without it and answers 500.

Three things find what was lost. They are implemented on main and not deployed, and none has run against Stripe's test mode
(BILLING-STRIPE-EVENT-MISSED-01 in `audit/registers/known-flaws.md`).

1. **The event replay**, `replay-stripe-events`, once a day (`apps/web/app/api/stripe-webhook/lib/replay-events.ts`).
   It lists the events Stripe could not deliver, from an hour old back to `REPLAY_WINDOW_SECONDS`, one day less than Stripe
   lists them for, and adds those that failed here although Stripe holds them as delivered (`readFailedEvents`).
   Each goes through `processStripeEvent` like a delivered one, so an event handled before changes
   nothing. A checkout, a subscription or a failed invoice is read from Stripe again first, so what is applied is true now.
   One run takes at most `MAX_EVENTS_PER_RUN` events and leaves the rest to the next day. An event that fails is tried again
   the next day. One that is refused for good, such as a purchase of an erased account, is not. One report lists both. It goes
   out like every incident alert, by mail and by the other channels that are set up (`notifyIncident` in
   `apps/web/lib/server/incident/dispatch.ts`). After the database was restored from a backup, call it with `?since=` and the
   time of that backup: it then reads every event since, delivered or not, no further back than the same window
   ([database-backup-restore.md](../runbooks/database-backup-restore.md)).
2. **The search for paid plans**, in `reconcile-credits` every night (`recoverUnheldPaidSubscriptions` in
   `apps/web/lib/services/paid-subscription-recovery-service.ts`). It reads the active and trial subscriptions created within
   `RECOVERY_WINDOW_SECONDS` and applies those that no account here holds. So it also finds a purchase that has no event, or
   one too old for the replay. What it may not apply, it reports with the reason, in the same way.
3. **The buyer.** When the plan has not started half a minute after the welcome page opens, the page offers "Check again"
   (`POST /api/billing/resync`). The support assistant can do the same at any time. When the page finds a paid subscription and
   may not apply it, it mails the billing mailbox, unless the bank is still processing the payment.

The last two run `resyncSubscriptionFromStripe` (`apps/web/lib/support/actions/resync-subscription.ts`). It applies a
subscription only when Stripe shows it paid and the payment still stands, and it never lowers a plan. A payment
refunded in part goes to a person there.

To recover after an outage (a founder action, because it uses the live Stripe account):

1. Wait for the night, or call `replay-stripe-events` and then `reconcile-credits`. The call is in
   [incident-response.md](../runbooks/incident-response.md), "Data integrity: reconcile before calling it resolved".
2. Read the answer of the replay: `replayed`, `failed`, `needsPerson` and `deferred`. While `deferred` is not zero, call it
   again. When `listingTruncated` is true, older events were not read: compare those payments in Stripe with our rows by hand.
3. Read the events that were not applied. The next replay tries a `failed` one again. Settle an `unprocessable` one, or one that
   keeps failing, by hand. This read is safe:

   ```sql
   select event_id, status, attempts, last_error, updated_at
     from public.processed_stripe_events
    where status in ('failed', 'unprocessable')
    order by updated_at desc
    limit 50;
   ```

4. Where the replay cannot run, and in production until it is deployed, list the events that were not delivered in Stripe
   and resend each one. Stripe returns only the last 30 days. The Dashboard resends for 15 days, the Stripe CLI for 30. A
   second copy changes nothing, because the endpoint checks the event id. With the code on main, order does not matter.
   In production until then, check the plan of each account afterwards.
5. Let `reconcile-billed-plans` run, or call it, and read what it reports.

What is missing today:

- The replay needs a Stripe key that may read events. Whether the production key may is not confirmed
  (BILLING-STRIPE-EVENT-MISSED-01).
- A credit purchase for which Stripe has no event is found by nothing (BILLING-CREDIT-PURCHASE-NO-EVENT-01), and neither is
  one older than the replay reads. The founder compares Stripe's payments with our rows by hand.
- The replay after a restore covers Stripe only. App Store and Google Play purchases made since the backup stay missing
  (BILLING-STORE-PURCHASE-RESTORE-GAP-01).
- The support desk has no control that applies a paid plan (BILLING-DESK-APPLY-PLAN-01).
- The settlement report of `reconcile-credits` and the report of `reconcile-billed-plans` go out by one email and no other way
  (BILLING-ALERTS-ONE-CHANNEL-01). A job that fails is not tried again before its next run
  (INFRA-SCHEDULED-JOB-FAILURE-UNSEEN-01).
- The webhook objective in `apps/web/lib/server/slo/catalogue.ts` does not count an event Stripe never delivered. The report of
  the replay is what tells us about those.

### 7.7 History we keep

- Retired prices stay resolvable through their metadata. Never delete a Stripe
  price, product, customer, invoice or payment; archive a price only when no
  live subscription uses it.
- Existing subscribers keep their price until a compliant migration moves them;
  nothing here migrates anyone.
- Webhook event ids are kept for replay protection and then purged on the schedule in
  `apps/web/lib/billing/financial-record-retention.ts`.

## 8. Configuration

| Variable                                                                           | State                                          |
| ---------------------------------------------------------------------------------- | ---------------------------------------------- |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | required; one account, one mode                |
| `STRIPE_CHECKOUT_ENABLED`, `NEXT_PUBLIC_CHECKOUT_ENABLED`                          | `false` is a lock the console cannot open      |
| `STRIPE_PRODUCT_ENTERPRISE`                                                        | enterprise contracts only                      |
| every `STRIPE_PRICE_*`, `PRICE_ID_OVERRIDES`                                       | retired, not read (`RETIRED_BILLING_ENV_VARS`) |

Checkout is closed until somebody opens it. `STRIPE_CHECKOUT_ENABLED=false` closes it whatever the console says. Otherwise
the console's "Checkout and top-ups" switch decides. Until that switch is set once, the variable decides: `true` opens, unset
stays closed. A switch that cannot be read also closes it (`resolveLever` in `apps/web/lib/feature-flags/platform-levers.ts`).
Top-ups and auto-reload follow the same switch. `NEXT_PUBLIC_CHECKOUT_ENABLED=false` holds the buttons closed. It can never
open what the server refuses. That unset means closed is on main and not deployed: the build in production reads an unset
`STRIPE_CHECKOUT_ENABLED` as open, so keep `false` set there.

The retired variables stay in the environment contract as `deprecated` until they
are removed from Vercel, and boot warns while one is still set.

## 9. Health and monitoring

`/api/health` reads the price list and reports billing blocked when a keyed
price exists but cannot be sold. The billed-plan reconciliation cron compares
each subscription with its price and treats a retired price as expected. The daily jobs that touch
money and what each one checks are in section 7.6. Watch the payment-cost estimate against
settlement monthly.

## 10. Changing a price

1. Edit `BILLING_PLAN_PRICING`, bump `BILLING_PLAN_CATALOG_VERSION`, keep the old
   version's limits in `MANAGED_USAGE_LIMITS_BY_CATALOG_VERSION`.
2. Run the tests; `unsellableChannelOffers()` must stay empty.
3. `pnpm billing:stripe-sync --dry-run` in test mode, then without it, then the
   same with the live key and `--live`. The script creates the new price, moves
   the lookup key to it and leaves the old price stamped and resolvable.
4. Deploy. Existing subscribers stay on their price.

## 11. How it is tested

- Webhook order, retries and replay: `apps/web/app/api/stripe-webhook/lib/__tests__/`, above all
  `delivery-guarantees.test.ts`, `event-dispatch-contract.test.ts`, `event-replay-convergence.test.ts`
  and `subscription-event-ordering.test.ts`.
- Money paths against a real database and Stripe's test mode run only with their environment set:
  `apps/web/lib/services/__tests__/billing-ledger-replay.live.test.ts`,
  `apps/web/lib/support/actions/__tests__/refund.stripe-test.live.test.ts` and
  `subscription.stripe-test.live.test.ts` beside it.
- Lost events: `apps/web/app/api/cron/replay-stripe-events/route.test.ts` and
  `apps/web/lib/services/paid-subscription-recovery-service.test.ts`. With its environment set,
  `apps/web/lib/services/__tests__/lost-stripe-event-recovery.live.test.ts` runs them against a real database and a stand-in for
  Stripe.
- Prices on the page match the catalog: `apps/web/lib/billing/pricing-page-matches-catalog.test.ts`.
- Guards: `pnpm check:entitlement-entry-point`, `pnpm check:billing-provider-ids`,
  `pnpm check:money-paths`, `pnpm check:ledger-postings`, `pnpm check:retired-plan-keys`.
- Steps for a person or a computer-use agent: `docs/qa/billing/`. Its flows say "First run: to
  confirm", so none of them is evidence yet.

## 12. External references

Stripe's own documents, read 2026-12-26. They say how Stripe behaves, not what our product does.

- Webhook delivery, retries and order: <https://docs.stripe.com/webhooks>
- Events that were never delivered: <https://docs.stripe.com/events/manage-webhook-endpoints>
- Subscription statuses: <https://docs.stripe.com/billing/subscriptions/overview>
- Automatic payment retries: <https://docs.stripe.com/billing/revenue-recovery/smart-retries>
- Refunds: <https://docs.stripe.com/refunds>
- Disputes: <https://docs.stripe.com/disputes>
