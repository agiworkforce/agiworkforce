# The Basic plan is removed

Status: Current
Owner: Founder
Last updated: 2026-12-24

## Decision

- **D-2026-12-24-05 Individual plans are Free, Premium, Max and Ultra.** The founder: "i think we need
  to remove the Basic Plan completely from everywhere in our code and keep only Free, Premium, Max,
  Ultra". Team, Team Premium and Enterprise stay. It supersedes `2026-11-28-basic-price-8-usd.md`
  and the Basic parts of `2026-12-01-free-and-plan-limits.md`.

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
  drop before checkout opens on 2027-01-01 (D-2026-12-02-05). The figure is the founder's.
