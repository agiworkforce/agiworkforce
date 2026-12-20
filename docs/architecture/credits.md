# Credits

Status: Current

## The one public definition

**1 credit = $0.005 of provider cost** at the provider's public list price.
Credits are the only unit any customer-facing surface uses for credits a person
bought or was given: top-ups, bonus credits, the credit history and receipts all
read the same number. A plan's usage is shown only as a percentage and a reset
time (D-2026-12-01-09), never in credits. Dollars appear only as the price paid at
checkout.

| identity    | value                           |
| ----------- | ------------------------------- |
| 1 credit    | 5,000 microUSD of provider cost |
| 1 credit    | 0.5 ledger cents                |
| 200 credits | $1 of provider cost             |

## Charging

Every billable action is charged `credits = provider cost ÷ 5,000 microUSD`,
rounded up to 0.01 credit and never below cost (`chargeCreditsForMicrousd`).
Model tokens are priced from the model registry at list price; tools, media,
voice, sandbox and search are priced from the rate card. There is no separate
customer price: the plan price carries the margin, and a plan's full monthly
allowance costs at most half its monthly price.

## Plan allowances

The 5-hour and weekly figures are rolling sums over the trailing 5 and 168 hours, not fixed periods.

| plan         | 5-hour   | weekly   | monthly           |
| ------------ | -------- | -------- | ----------------- |
| Free         | 200      | 1,500    | 2,000             |
| Basic        | 10       | 100      | 400               |
| Premium      | 50       | 500      | 2,000             |
| Max          | 250      | 2,500    | 10,000            |
| Ultra        | none     | 5,000    | 20,000            |
| Team         | 50       | 500      | 2,000 (per seat)  |
| Team Premium | 250      | 2,500    | 10,000 (per seat) |
| Enterprise   | contract | contract | contract          |

Where a plan has a 5-hour window it is 10% of the week, except Free (about 13%).
Ultra has no 5-hour window. On every paid plan, proprietary models (closed
weights, other than the everyday models Auto uses) may use at most 50% of the
weekly allowance; past that they run only on usage credits that are turned on,
and Auto turns to open models. Open-weight models keep the whole allowance.
`isFlagshipModel` in `packages/contracts/types/src/model-catalog.ts` names the set.

## Consumption order

A request draws on the plan windows first, then bonus credits (soonest expiry
first), then purchased credits once a plan limit is reached and extra usage is
on. Bonus credits expire 90 days after they are granted. Purchased credits
never expire, except where local law requires it: credits bought in Japan
expire six months after purchase, with a reminder seven days before.

## Usage-limit promotions

Two time-boxed promotion types adjust the 5-hour and weekly windows. Both sit
behind the `billing.usage_promotions` feature flag, which is off unless an
operator turns it on, and need migration 0390
(`apps/web/db/neon/0390_usage_limit_promotions.sql`). Every amount, plan, date
and cost ceiling is a row an operator edits through
`/api/admin/usage-promotions`; none is in code.

- A limit reset is a banked, one-time reset granted by a live promotion or a
  rewarded referral. The account holder applies it through
  `POST /api/usage/limit-resets`, and both windows restart at the apply time.
- A limit uplift raises the 5-hour or weekly cap by a percentage for given plans
  and workloads between two dates. An account claims it only when a request
  would pass the plan cap.

Both count against the promotion's ceiling, and any failure leaves the plan caps
in force. Free accounts see neither.

## Credit history

`GET /api/billing/credit-history` lists the credits a person bought or was given
and nothing that states a plan's allowance. It admits a purchase, a bonus grant, a
refund of a top-up (`top_up_refund`), an overage debit, and an adjustment only
when it carries `bonus_credit_event`, `purchased_credit_event` or `dispute_id`.
Allocation, reset, plan-refund and unmarked adjustment rows (an upgrade's extra
allocation, an operator's correction of an allowance) stay out. Every entry
is sent with one plain `label` and never the ledger's own description, which can
hold a receipt, a dispute id or an operator's note. A dispute revokes the whole
balance, the plan's allowance included, so its entry shows only the purchased share
the revocation recorded. The restoration is given that share from its revocation
(capped at what it put back), so a won dispute nets to zero; a restoration into a
later billing period put back purchased credits alone and lists its own amount. A
dispute entry with no recorded purchased share moved plan allowance only and is
left out of the list.

## Top-ups

Bought through Stripe, for Stripe-, Apple- and Google-billed paid plans, at 50 credits per $1 of pack size: $20 (no discount),
$50 (5% off), $100 (10% off), $250 (20% off) and $1,000 (30% off), or any whole
dollar amount from $20 to $1,000 at its bracket's discount. Auto-reload takes
a further 5% off. A purchase is at most $1,000 and a user's top-ups at most
$2,000 a day. The ledger is funded with the provider-cost value of the credits
sold, so a $20 pack of 1,000 credits funds $5.

## Ownership

- `packages/contracts/types/src/credits.ts`: the credit constants and
  conversions (`MICROUSD_PER_CREDIT`, `CREDITS_PER_USD`, `CENTS_PER_CREDIT`,
  `chargeCreditsForMicrousd`, `formatCredits` and the rest).
- `packages/contracts/types/src/managed-usage-limits.ts`: the per-plan window
  table (`MANAGED_USAGE_LIMITS`) and `PLAN_CREDIT_ALLOWANCES`. Nothing else may
  hand-type a plan's credit numbers.
- `packages/contracts/types/src/billing-topups.ts`: packs, discounts, purchase
  limits, quotes, and the auto-reload contract and consent text.
- `packages/contracts/types/src/rate-card.ts`: the provider cost of every
  billable action.
- `apps/web/lib/server/managed-usage-policy.ts`: turns plan credits into ledger
  budgets for the reservation system.
