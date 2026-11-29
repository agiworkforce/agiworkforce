# One global USD catalog, 2026-11-28

Status: Current
Owner: Founder, recorded by the billing-architecture work
Last updated: 2026-11-29

## Decision

The founder retired every country-specific commercial price and every per-channel
allowance (the founder's message of 2026-11-28, "one global pricing and billing
architecture"). AGI sells one USD base price per plan and interval, net of tax:

| Plan                   | Monthly       | Yearly          |
| ---------------------- | ------------- | --------------- |
| Free, Local Mode, BYOK | $0            |                 |
| Basic                  | $8            |                 |
| Premium                | $20           |                 |
| Max                    | $100          |                 |
| Ultra                  | $200          |                 |
| Team Standard          | $25 per seat  | $240 per seat   |
| Team Premium           | $125 per seat | $1,200 per seat |
| Enterprise             | contract      | contract        |

- Stripe localizes web prices (Adaptive Pricing) and calculates tax (Stripe Tax,
  tax-exclusive prices). Apple and Google localize store prices from a US base.
- India is treated like every other country. No INR price, exchange rate,
  included-GST price or regional discount is kept.
- A plan gives the same entitlement on every channel. The selling price absorbs
  channel economics; the allowance never does. A plan is sold on a channel only
  when its expected net proceeds pay for the full advertised allowance.
- Planned US store prices: Basic $8, Premium $20, Max $124.99, Ultra $249.99.
  Mobile purchases stay off until verified.
- Existing intervals and names stay; no plan is added. Existing subscribers keep
  their arrangements until a compliant migration.

How it is built: `docs/architecture/billing-and-pricing.md`. Identifier migration
and rollback: `docs/runbooks/billing-catalog-migration.md`.

## What this supersedes

- The 2026-10-10 decision that INR prices include 18% GST (Basic ₹399, Premium
  ₹1,999, Max ₹9,999, Ultra ₹19,999, Team ₹2,499 a seat or ₹23,988 a year), as
  stated in `docs/product/definition.md` before this record.
- Channel allowance scaling (`revenueBudgetRatio`, `effectiveManagedUsageLimit`),
  which sized an India, iOS or Google Play subscriber's allowance from their net
  revenue.
- The "Why the catalog still says $7" hold in `2026-11-28-basic-price-8-usd.md`:
  the $8 price lands with the allowance unchanged at 400/100/10 because no channel
  scales any more.
- D-2026-09-15-18 (India) in `2026-09-15-founder-decisions.md` as a pricing rule:
  there is no INR top-up conversion because there is no INR price at all. Its
  payment-eligibility questions (RBI e-mandate ceiling, Razorpay, OIDAR GST) are
  not settled by this record and remain founder actions.

## Test billing history wiped at launch, 2026-11-29

The founder decided (2026-11-29) to permanently delete all test billing history
for every account at launch: subscriptions, entitlements, the credit ledger and
grants, prepaid balances and top-ups, invoices and payments, refunds and
disputes, store purchases, managed usage and cost-of-goods history. The reason:
there are no real customers; every subscription belongs to the founder's own
accounts. User accounts, their content and every audit record stay, and Stripe's
own records are untouched. It is a one-time operation
(`scripts/ops/wipe-test-billing.mjs`, runbook §6), not a migration, and the
founder runs it after taking a Neon backup branch.

## Proposal: wire keys that match the plan names

Proposed, not decided; the founder decides. Premium and Ultra are stored and sent
as `pro` and `max_15x`. Renaming them to `premium` and `ultra` is safe only in
this order, because every reader now refuses a key it does not know
(`billing_plan_unrecognized`, and "plan not recognised, contact support" in the
CLI) rather than reading it as Free:

1. **Readers accept both.** The shared contract (`parseBillingPlanTier`) and the
   Rust readers (registry `routing_tier`, CLI `parse_tier_str`) map `premium` and
   `ultra` to the same plans as `pro` and `max_15x`. One release of each client:
   web (also the Electron desktop, which shows the hosted web), the iOS and
   Android builds, the Chrome extension, the VS Code extension and the CLI. Then
   the minimum supported version of each installed client is raised to that
   release, so no client in use refuses the new keys.
2. **Server switch.** The server writes and sends the new keys (`/api/me`, the
   gateway's `user_tier`, entitlements, webhook writes, Stripe `agi_plan`
   metadata through the sync script) and still reads both. A web deploy only.
3. **Data migration.** A new numbered migration rewrites `pro` and `max_15x` in
   the five columns 0442 touches, with a backup table and a down file like
   0442's, and widens `subscriptions_plan_tier_check`. The pre-deploy query in
   the runbook (section 5) is rerun first.
4. **Old keys retired.** Readers drop `pro` and `max_15x`, and
   `check:retired-plan-keys` adds them. One more release of each client, once
   step 3 has run and the minimum versions exclude step 1's predecessors.

Release count: two releases of each client (steps 1 and 4) and four web deploys
(steps 1 to 4). `team_premium` is unaffected.

## Not decided here

- The Basic allowance under the new economics (400/100/10 today; 800/200/20 is
  being evaluated).
- Tax registrations beyond Texas sales tax, Apple Small Business Program
  enrollment, store price points, and whether any plan is withheld in a country
  for payment-eligibility reasons.
- Whether the Terms need a sentence on local-currency renewals that vary with
  the exchange rate; that is legal text for counsel.
