# Billing and pricing

Status: Current
Owner: Founder + platform lead
Last updated: 2026-11-29

How AGI Workforce prices plans and collects payment. One global USD catalog;
Stripe, Apple and Google localize it. Decided in
`docs/decisions/2026-11-28-global-usd-catalog.md`, which supersedes every earlier
regional price and channel allowance decision. The identifier migration and the
rollback procedure are in `docs/runbooks/billing-catalog-migration.md`.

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

A changed allowance is a new catalog version, never an edit of an old one. Free allowances belong to the early-access
cohort configuration and are not part of this catalog.

## 3. Financial authorization: the payment-cost policy

What a payment costs AGI is a versioned estimate, `PAYMENT_COST_POLICY` in
`packages/contracts/types/src/billing-revenue.ts`, used only to decide whether a
plan may be sold on a channel. It never changes an allowance.

| Channel     | Cost counted                                                                                                                                        | Source                         |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Web, Stripe | 2.9% + $0.30 card, +1.5% international card (always assumed), 0.7% Billing, 0.5% Tax. Adaptive Pricing: 0% to AGI                                   | stripe.com/pricing, list rates |
| iOS         | 30% first year, 15% after; 15% throughout once Small Business Program enrollment is recorded (`APPLE_SMALL_BUSINESS_PROGRAM.enrolled`, false today) | developer.apple.com            |
| Google Play | 15% on subscriptions (10% service + 5% billing in the EEA, UK, US, Australia and Japan; 15% elsewhere)                                              | support.google.com 112622      |

Tax is never counted as revenue: web prices are tax-exclusive, so the charge
before tax is the gross, and a top-up is credited from the Checkout subtotal,
which excludes tax. Store proceeds are already after the store's tax handling.
Reconcile the estimate monthly against Stripe balance transactions, App Store
proceeds and Google Play earnings; a persistent gap revises the policy version.

**Sellability check.** `channelSellability(plan, channel)` passes when a month
of expected net proceeds, less the 2% refund share, pays for the plan's whole
monthly allowance plus a 5% provider-failure buffer, at the store's dearest
(first-year) rate. `unsellableChannelOffers()` must be empty; the contracts test
`billing-revenue.test.ts` fails CI otherwise. Both shares are the lead's assumed
pass-rule inputs and are replaced by measured rates when they exist. The check
covers inference only; infrastructure, support and fixed cost are in the
economics model, not here.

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
returns USD entries (`localized: false`, `taxIncluded: false`).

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
and accountant decision recorded in `audit/decisions/founder-actions.md`; this
repository never represents a registration the account does not hold.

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

## 7. Refunds, cancellations and history

- Stripe refunds in the buyer's currency at the original exchange rate; tax is
  reversed on the USD amount.
- Retired prices stay resolvable through their metadata. Never delete a Stripe
  price, product, customer, invoice or payment; archive a price only when no
  live subscription uses it.
- Existing subscribers keep their price until a compliant migration moves them;
  nothing here migrates anyone.
- Webhook processing is idempotent by event id (`stripe-webhook/lib/idempotency.ts`).

## 8. Configuration

| Variable                                                                           | State                                          |
| ---------------------------------------------------------------------------------- | ---------------------------------------------- |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | required; one account, one mode                |
| `STRIPE_CHECKOUT_ENABLED`, `NEXT_PUBLIC_CHECKOUT_ENABLED`                          | kept equal; `false` wins over the console      |
| `STRIPE_PRODUCT_ENTERPRISE`                                                        | enterprise contracts only                      |
| every `STRIPE_PRICE_*`, `PRICE_ID_OVERRIDES`                                       | retired, not read (`RETIRED_BILLING_ENV_VARS`) |

The retired variables stay in the environment contract as `deprecated` until they
are removed from Vercel, and boot warns while one is still set.

## 9. Health and monitoring

`/api/health` reads the price list and reports billing blocked when a keyed
price exists but cannot be sold. The billed-plan reconciliation cron compares
each subscription with its price and treats a retired price as expected. Watch
the payment-cost estimate against settlement monthly.

## 10. Changing a price

1. Edit `BILLING_PLAN_PRICING`, bump `BILLING_PLAN_CATALOG_VERSION`, keep the old
   version's limits in `MANAGED_USAGE_LIMITS_BY_CATALOG_VERSION`.
2. Run the tests; `unsellableChannelOffers()` must stay empty.
3. `pnpm billing:stripe-sync --dry-run` in test mode, then without it, then the
   same with the live key and `--live`. The script creates the new price, moves
   the lookup key to it and leaves the old price stamped and resolvable.
4. Deploy. Existing subscribers stay on their price.
