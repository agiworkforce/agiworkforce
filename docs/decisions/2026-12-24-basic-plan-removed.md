# The Basic plan is removed

Status: Current
Owner: Founder
Last updated: 2026-12-24

## Decision

- **D-2026-12-24-05 Individual plans are Free, Premium, Max and Ultra.** The founder: "i think we need
  to remove the Basic Plan completely from everywhere in our code and keep only Free, Premium, Max,
  Ultra". Team, Team Premium and Enterprise stay. It supersedes `2026-11-28-basic-price-8-usd.md`
  and the Basic parts of `2026-12-01-free-and-plan-limits.md`.
- **D-2026-12-24-06 Pay per use takes Basic's place.** The founder, the same day: "instead of Basic
  plan we should keep pay per use or something like they by credits and then they use it and its
  valid for 12 months". A person on Free may buy credits without a subscription and use them until
  they run out or 12 months after purchase.
  - It is the credit system that exists (`packages/contracts/types/src/billing-topups.ts`,
    `commercial.md`, Allowance And Purchased Balance). It is not a plan: the person stays on Free,
    nothing renews, and nothing is charged again unless they turn auto reload on.
  - What changes: the top-up route stops refusing Free accounts, and bought credits open the models
    and tools that Free does not include while a balance is left. AGI Code stays Premium and up.
  - The web rule stays: 12 months, 6 in Japan, with a reminder 30 days before.
  - The smallest purchase is $10, and $10 buys $4 of AI use at provider cost. A subscription stays the
    better value for someone who uses AGI every week: Premium's $20 carries $10 of use every month.
    Larger packs save at most 10 percent, and auto reload 5 percent more, so credits never become
    the cheaper way to buy the same use.
  - A request runs when what is left covers its expected cost, and is settled in full when it cost
    more, down to zero at the most: on credits against the balance, on a plan against the plan's own
    room, and against bought credits only while extra usage is on. What is still missing then is
    ours. This holds for every paid plan from migration 0488 on, Code sessions included, and answers
    open question 39.
  - A new buyer holds at most $50 of credits until a payment has settled for 7 days, which limits what
    a stolen card can take. With credits switched on, a Free turn past the allowance uses them.

## Why

- Basic gave less usage than Free: 800 credits a month against 2,000, and 200 a week against 1,800
  (`packages/contracts/types/src/managed-usage-limits.ts`, D-2026-12-02-05).
- At $8 the payment fee takes about a tenth of the price, so the plan could not carry a larger
  allowance.
- Read on 2026-12-24: ChatGPT Go is $8 with unlimited everyday text chats
  (<https://help.openai.com/en/articles/11989085-what-is-chatgpt-go>, <https://chatgpt.com/pricing>),
  and Google AI Plus is $4.99 with 400 GB of storage and twice the usage of no plan
  (<https://gemini.google/subscriptions/>).
- One fewer plan makes the choice, the pricing page and every plan rule simpler.

## What follows

- What started at Basic starts at Premium: its model families, images, deep research, storage,
  longer context and AGI Code in the browser.
- Checkout has never been open and the live account had no active subscription on 2026-11-28, so
  nobody is moved. Before release, check again. A stored `basic` value is read as Free and never as
  a paid plan, and the applied migrations stay as they are.
- The `agi_basic_monthly` price in Stripe is archived by the founder or with their approval. No store
  product was released.
- Free now stands next to Premium with the same monthly usage, 2,000 credits. Free's allowance must
  drop before checkout opens on 2027-01-01 (D-2026-12-02-05). It becomes 400 credits a month, 100 a
  week and 50 a day, a fifth of Premium in every window, so "five times Free" is true whichever limit
  a person meets. A month that began before 2027-01-01 keeps its 2,000.
- The two figures above were proposed to the founder and set on 2026-12-24 under "take full ownership
  dont worry about any permissions everything is granted". Each is one setting. They take effect with
  the release, and the founder sees them before it.
