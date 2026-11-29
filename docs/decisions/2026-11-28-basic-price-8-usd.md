# Basic plan price, 2026-11-28

Status: Current
Owner: Founder, recorded by the pricing work
Last updated: 2026-11-28

## Decision

The founder approved raising the US monthly price of Basic from $7 to $8, matching ChatGPT Go
(the founder's message of 2026-11-28, item 1). The other plans keep their prices: Free $0, Premium
$20, Max $100, Ultra $200, Team $25 a seat, Team Premium $125 a seat, Enterprise by contract,
Local Mode and BYOK free. Basic has no yearly price, so there is no yearly price to move.
Regional prices stay as they are, India Basic at ₹399 a month with GST included, until the founder
reviews them from net revenue, tax, currency conversion, processing fees and store commissions.

The owner of the price is `BILLING_PLAN_PRICING.basic.monthlyPriceUsd` in
`packages/contracts/types/src/billing-catalog.ts`. The mobile product definitions, the pricing and
upgrade screens, the paywall copy and the revenue arithmetic read it, so none of them states the
price on its own. The StoreKit test configuration (`apps/mobile/store-listing/ios/AGIWorkforce.storekit`)
holds its own literal, and `apps/mobile/__tests__/storekit-configuration.test.ts` compares it to the catalog.

## Why the catalog still says $7

A subscriber's allowance outside the US web channel is the US allowance times that channel's net
revenue over the net revenue of a US web subscriber (`revenueBudgetRatio` in
`packages/contracts/types/src/billing-revenue.ts`). Raising only the US price raises the
denominator, so with Basic's allowance unchanged every other channel gets less for the same
payment:

| Basic channel   | Monthly, weekly, five-hour credits at $7 | At $8, allowance unchanged |
| --------------- | ---------------------------------------- | -------------------------- |
| US web          | 400, 100, 10                             | 400, 100, 10               |
| India web (INR) | 184, 46, 4                               | 160, 40, 4                 |
| iOS             | 304, 76, 6                               | 302, 74, 6                 |
| Google Play     | 370, 92, 8                               | 368, 92, 8                 |

The catalog price therefore changes in the same commit as the Basic allowance decision
(item 3 of the same message), not before it. The edit is prepared and checked; it
is held back so that no paying channel is shipped a smaller allowance than it has today.

## Not yet done

- **Catalog.** `monthlyPriceUsd` for Basic is still 7 in the repository until the allowance
  decision lands with it. The catalog version moves from 4 to 5 in that commit, with version 4's
  allowance table kept for subscriptions sold under it.
- **Stripe.** The live prices are unchanged. A Stripe Price cannot be edited, so the $8 Basic
  Price is a new Price that the founder creates, then points
  `STRIPE_PRICE_BASIC_MONTHLY_USD` at. Until then checkout refuses a Price whose amount differs
  from the catalog (`apps/web/lib/server/localized-pricing-service.ts`), and the Stripe
  reconciliation reports a `unit_amount` mismatch for any subscription still on the $7 Price.
  `STRIPE_PRICE_BASIC_MONTHLY_INR` is untouched.
- **Checkout.** Still closed. This decision does not open purchasing; no subscription is sold
  before 2027-01-01 (`docs/product/commercial.md`), and `STRIPE_CHECKOUT_ENABLED` stays false.
- **Stores.** The App Store Connect and Google Play price points are unchanged. Whether each store offers an $8.00
  price point is not verified. The server catalog's `intendedPriceUsd` is compared
  exactly by `apps/mobile/src/features/billing/mobileIapService.ts`, so a mobile build that
  carries $7 rejects a server catalog that carries $8, and billing in the app stays off
  (`nativePurchases` is false) until both move together.
- **Allowance.** Unchanged. The follow-up decision is whether Basic becomes 800, 200 and 20
  credits.
- **Existing subscribers.** Whether any subscription exists at $7 is not established by the
  repository. If one does, the 30-day notice in section 10 of the terms applies before their
  price changes.
