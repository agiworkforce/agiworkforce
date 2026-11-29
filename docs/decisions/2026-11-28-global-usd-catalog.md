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

## Not decided here

- The Basic allowance under the new economics (400/100/10 today; 800/200/20 is
  being evaluated).
- Tax registrations beyond Texas sales tax, Apple Small Business Program
  enrollment, store price points, and whether any plan is withheld in a country
  for payment-eligibility reasons.
- Whether the Terms need a sentence on local-currency renewals that vary with
  the exchange rate; that is legal text for counsel.
