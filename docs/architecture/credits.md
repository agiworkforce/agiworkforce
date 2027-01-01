# Credits

Status: Current
Owner: Founder + platform lead
Last updated: 2027-01-01

What a credit is, what it buys, in which order allowances and credits are spent, and the rules for
bought and granted credits. Prices, checkout and the subscription lifecycle are in
[billing-and-pricing.md](billing-and-pricing.md), and what our own cost is and how it is recorded in
[cost-accounting.md](cost-accounting.md). The allowance rules, the definition, the top-up rules and the
dispute rules below were read against the code on 2026-12-26; the paragraphs on how a call is held and
settled were last read on 2026-12-24.

## The one public definition

**1 credit = $0.005 of provider cost** at the provider's public list price.
Credits are the only unit any customer-facing surface uses for credits a person
bought or was given: top-ups, bonus credits, the credit history and receipts all
read the same number. A plan's usage is shown only as a percentage and a reset
time (D-2026-12-01-09), never in credits. Dollars appear only as the price paid at
checkout, and beside a spend limit typed in credits as what those credits would cost to buy.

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
price per action for the customer.

A live voice call is charged for its minutes and for the model that thinks behind it: what that model used, and never less
than a set allowance for each minute. The server reads the use from the provider while the call runs. The browser's own report
only adds what the server did not hear, never past what was held
(`apps/web/app/api/voice/live/sessions/lib/voice-session-settlement.ts`, needs 0496). A cancelled video costs nothing, but
when its provider had started it and did not stop, its seconds still count toward the plan's monthly video limit
(`VIDEO_USES_ITS_SECONDS` in `apps/web/lib/services/tier-unit-quota-service.ts`).

A turn that gave the person nothing is not charged. An account has a daily allowance for such turns, a share of
its plan's weekly one (`apps/web/lib/services/uncharged-day.ts`); past it they are charged what they cost.

What a plan's allowance may cost us against its price is checked by
`channelSellability` (`docs/architecture/billing-and-pricing.md`, section 3); the figures are in the
private business archive.

## Plan allowances

The 5-hour and weekly figures are rolling sums over the trailing 5 and 168 hours, not fixed periods.
A window is said to reset when half of what counts against it has left (`halfUsedAt` in
`apps/web/lib/server/rolling-usage.ts`): the first small message of the week leaving frees almost
nothing, and waiting until all of it has left would keep people away from usage they already have.

A seat keeps its allowance when it changes hands. A new member starts with a full one until everyone
the Team subscription funds in the period, people who left included, has used twice what its seats
include; from then on people who joined in that period wait for the next one or use credits of their
own (`managed_usage_organization_admission_microusd`, 0500). A plan that ends early, by a refund, a
lost dispute or a cancellation, closes its usage period at once, and bought and given credits move to
the period open next, or to one without a plan when there is none (`end_plan_credit_period`, 0500). Open:
the new member's Settings still show usage left (BILLING-SEAT-ALLOWANCE-METER-01), a dispute on a
person's own plan can hide their seat's allowance (BILLING-DISPUTE-HOLD-HIDES-SEAT-01), and somebody
with seats in two Teams draws from one of them only (BILLING-TWO-TEAM-SEATS-ONE-LEDGER-01).

The numbers are `MANAGED_USAGE_LIMITS` in `packages/contracts/types/src/managed-usage-limits.ts`, one row
for each plan, and are not copied here. The rules behind them:

- A paid plan's 5-hour window is half of its week. Ultra has no 5-hour window.
- Team is counted per seat like Premium, and Team Premium per seat like Max.
- An Enterprise member has a Team Premium seat's allowance, and the organization's contract sets the
  ceiling for everyone together (`docs/runbooks/enterprise-billing.md`, section 5.1).
- Free's short window is 24 hours, not five. From 2027-01-01 (`FREE_ALLOWANCE_CHANGES_AT`) Free is a
  fifth of Premium in every window (D-2026-12-24-06). Until then, while people are testing, it has a
  larger allowance, and a month that began before the date keeps it. The first month after such a month
  counts its day and its week from its own start, and an account's months are counted in UTC
  (`FREE_USAGE_SNAPSHOT_SQL` in `apps/web/lib/services/free-trial-service.ts`).
- A limit of zero means no managed usage. A missing limit (`null`) means that window does not apply.

On every paid plan, proprietary models (closed
weights, other than the everyday models Auto uses) may use at most half of the
weekly allowance; past that they run only on usage credits that are turned on,
and Auto turns to open models. Open-weight models keep the whole allowance.
`isFlagshipModel` in `packages/contracts/types/src/model-catalog.ts` names the set.

### What Free's 50 a day carries

Calculated on 2026-12-24 from the list prices in the model catalog, not measured on real turns.
One hour of 20 messages, 500 tokens answered each time, the history growing by 700 tokens a message,
on the three models Free offers:

| The hour                                                          | Credits    |
| ----------------------------------------------------------------- | ---------- |
| Chat, 6,000 tokens of fixed instructions                          | 6 to 9     |
| The same with one 15,000-token file, read again with each message | 12 to 17.5 |
| The same with the file and 10 web searches                        | 22 to 46   |
| Worst case: Free's full 32,000 tokens and three calls a message   | 39 to 59   |

Web search counts against the allowance (`settleFreeTrialRequest` charges the turn's tool cost with
its tokens): 1 credit for a search through the search service, whichever way we buy it
(D-2026-12-31-02), and 2.8 through Google grounding. A
first hour of normal chat with a file fits; an hour in which every message also searches through
Google grounding does not. When little is left, a turn reserves what remains with a shorter answer cap instead of being
refused.

## Consumption order

A request draws on the plan windows first, then bonus credits (soonest expiry
first), then purchased credits once a plan limit is reached and extra usage is
on. Bonus credits expire 90 days after they are granted. Credits bought on the web
expire 12 months after purchase and those bought in Japan after six; store packs
do not expire (`billing-topups.ts`). A reminder comes before, for an
account whose plan has ended too: the daily job first reopens a balance an ended
plan left behind.

## Credits without a plan

A person on Free may buy credits and spend them without subscribing
(D-2026-12-24-06). It is implemented on main, switched off and awaiting migration 0488. 0506 corrects
0488, so that what is left of a purchase stays on record through a renewal; both are applied in one run
(`docs/runbooks/release-rollback.md`). It stays off
until the release: the founder console's "Credits
without a plan" switch (`platform.pay_per_use`, `PAY_PER_USE_ENABLED`) opens it,
the staged access that gates plans gates it too, and an unreadable switch is off.

- Who pays is decided once, before a turn reserves anything (`credit-turn.ts`).
  Credits pay for a model, an image, deep research or a multi-step task that
  Free does not include, and for a turn Free would refuse because its own usage
  is spent. Auto keeps to Free's models. AGI Code, video, scheduled tasks,
  storage and longer context stay with the plans.
- Free's own allowance stays in the Free ledger. The period the paid ledger opens
  for bought credits (`open_prepaid_credit_period`, 0488) has an allowance of 0,
  so it is never given twice. A plan's period replaces it and takes the balance.
- `profiles.usage_credits_enabled` is the one switch. The first purchase turns it
  on, and the purchase screen says so.
- An early fraud warning on a credit purchase, or a dispute on any payment, holds
  the balance: nothing pays and nothing moves until that payment is refunded, the
  dispute is won, or staff clear it in Admin > Refunds. Each reason is cleared by
  itself, never on one's own account, with a written reason in the audit log. A
  lost dispute takes what is left of the disputed pack and no other.
- A buyer without a card payment at Stripe that is 7 days old and still stands may
  buy at most $50 of credits, pays by card only (no Link), and confirms the card with
  the bank (3-D Secure).
  Each payment is judged by its own age (`credit-purchase-service.ts`).
- An account has one open credit checkout. The checkout, auto reload and the
  webhook that credits the payment ask the same limits, and what is on its way
  counts as bought. A purchase that passes the limit all the same, or a card that
  passes it across several accounts, is credited and held until it is a week old. So
  is a payment that names no card, unless the buyer has a settled payment. When Stripe
  cannot say whether there is one, the event fails and comes again.
  The card is known by a keyed hash, never by Stripe's fingerprint.
- Every provider call is held first, on a plan and on bought credits alike, at what it
  is expected to cost: admission's estimate of the text, pictures and pages by their
  provider's published rule (`imageInput.tokenRule` in the model catalog), the output cap
  that is sent, a cache write when the request asks for one, and the searches the
  provider may run (`step-hold.ts` owns the rule). When less is left, what is left is
  held. `cover_managed_usage_step_microusd` (0488) compares that with the hold and the
  spend of the request row, so a run that goes on in another process, or after a failure,
  continues from what it has spent.
- On credits a call runs while the balance covers what it is expected to cost, and a round
  of research keeps room for the report. On a plan a call runs while there is room for
  what admission estimated, and research that was admitted is finished with its report
  although a window fills up on the way. When the month runs out, research stops searching
  and still writes its report from what it found; with no source at all it stops at the limit.
- What a call really cost is settled in full. A plan's windows count all of it, so one call
  may pass a limit, and the next waits. A call on a plan is paid by the plan's own room:
  bought and granted credits are taken only while extra usage is on, and as far as the
  person's own limit for it allows. Credits go down to exactly zero, never below; what is
  left over is recorded as not collected (`managed_usage_shortfall_uncollected`).
- On credits without a plan at most two chat turns run at once, so that the one-time
  overrun cannot be multiplied. What a turn starts, such as a search or a picture, and
  pictures of their own do not count. A turn counts while the process that runs it signs
  its row, once a minute (`credit-call-life.ts`): one not seen for three minutes is lost
  and gives its place back, and a server of our own gives back what it held when it
  starts again. The hold of a lost turn stays until its lease ends.
- Extra usage on a plan has no such limit, because the released product allows as many
  turns there as the plan does (`maxConcurrentTurns` in the billing catalog). Its ceiling
  is therefore one overrun for each of those turns, once, after which the balance is zero.
- When the room does not pay for every search a provider may run, Anthropic and OpenAI are
  sent a lower limit and the answer says so. Google takes no limit: its search is offered
  or left out.
- The order in which the ledger's locks are taken is written at `lockCreditAccount`.
- The web, the desktop app and the Chrome extension take them. The phone apps, the
  developer apps and the API do not.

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
hold a receipt, a dispute id or an operator's note. A dispute takes the plan's
allowance and only holds bought credits; one opened before migration 0488 took the
whole balance, so its entry shows the purchased share the revocation recorded. The restoration is given that share from its revocation
(capped at what it put back), so a won dispute nets to zero; a restoration into a
later billing period put back purchased credits alone and lists its own amount. A
dispute entry with no recorded purchased share moved plan allowance only and is
left out of the list.

## Top-ups

Bought through Stripe, on a plan billed by Stripe, Apple or Google and, once
released, on Free, at 80 credits per $1 of pack size: $10 and $20 (no discount), $50 (5% off), $100 and $250
(10% off), or any whole dollar amount from $10 to $1,000 at its bracket's
discount. Auto-reload takes a further 5% off. A purchase is at most $1,000 and a
user's top-ups at most $2,000 a day. The ledger is funded with the provider-cost
value of the credits sold. Every plan gives
more for the money than every pack, and `billing-topups.test.ts` fails when a
price change turns that round. Auto-reload buys only while a usage period is open:
between two periods it waits, and it checks the balance again once the next one opens
(`planReload` in `apps/web/lib/services/auto-reload-service.ts`). A checkout opened at the earlier 50 credits per $1
is still credited at the rate it was sold at.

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
