# Basic plan price, 2026-11-28

Status: Superseded by `2026-12-24-basic-plan-removed.md` (D-2026-12-24-05); the plan no longer exists
Owner: Founder, recorded by the pricing work
Last updated: 2026-11-29

## Decision

The founder approved raising the US monthly price of Basic from $7 to $8, matching ChatGPT Go
(the founder's message of 2026-11-28, item 1). The other plans keep their prices: Free $0, Premium
$20, Max $100, Ultra $200, Team $25 a seat, Team Premium $125 a seat, Enterprise by contract,
Local Mode and BYOK free. Basic has no yearly price, so there is no yearly price to move.
The same day the founder retired every regional price (`2026-11-28-global-usd-catalog.md`), so
there is no India Basic price any more.

The owner of the price is `BILLING_PLAN_PRICING.basic.monthlyPriceUsd` in
`packages/contracts/types/src/billing-catalog.ts`. The mobile product definitions, the pricing and
upgrade screens, the paywall copy and the revenue arithmetic read it, so none of them states the
price on its own. The StoreKit test configuration (`apps/mobile/store-listing/ios/AGIWorkforce.storekit`)
holds its own literal, and `apps/mobile/__tests__/storekit-configuration.test.ts` compares it to the catalog.

## How the $8 price landed

The price was first held back because channel allowance scaling would have given India, iOS and
Google Play subscribers fewer credits at $8 (India 184 to 160, iOS 304 to 302, Google Play 370 to
368 monthly). The global catalog decision removed that scaling: every channel now gets the plan's
catalog allowance. The $8 price therefore landed with Basic unchanged at 400 monthly, 100 weekly
and 10 five-hour credits, as catalog version 5, with version 4 kept for subscriptions sold under it.

## Still open

- **Stripe.** A Stripe Price cannot be edited, so the $8 Basic price is a new Price.
  `scripts/billing/stripe-catalog-sync.mjs` creates it with the lookup key `agi_basic_monthly`;
  the lead runs it. Until then checkout refuses Basic.
- **Checkout.** Still closed; no subscription is sold before 2027-01-01
  (`docs/product/commercial.md`), and `STRIPE_CHECKOUT_ENABLED` stays false.
- **Stores.** Whether each store offers an $8.00 price point is not verified. The server catalog's
  `intendedPriceUsd` is compared exactly by `apps/mobile/src/features/billing/mobileIapService.ts`,
  so a mobile build and the server must move together; billing in the app stays off.
- **Allowance.** Whether Basic becomes 800, 200 and 20 credits is a separate decision.
- **Existing subscribers.** The live account has no active subscription (2026-11-28); 37 canceled
  subscriptions sit on retired Hobby and Ultra prices. Nobody is moved to $8.
