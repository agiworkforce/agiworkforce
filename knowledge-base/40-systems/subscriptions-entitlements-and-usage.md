---
id: "SYS-subscriptions-entitlements-and-usage"
type: "system"
title: "AGI Subscription: plans, entitlements, usage and limits"
basis: "code inspection and project documents"
second_reader: "challenged and corrected; corrected after the consistency check across pages"
last_reviewed: "2026-11-24"
corrected_on: "2026-12-26"
revision: "f51d16e747"
---
# AGI Subscription: plans, entitlements, usage and limits

One AGI Subscription system serves all six apps. The account row resolves to a plan tier (own paid row, then team seat, then Free). Tier tables give capabilities and credit allowances (5-hour and weekly rolling windows, plus a billing-period total). A database reservation gates each managed turn. Stripe sells plans on web; mobile sells nothing in v1. Paid sales sit behind an access-code gate. Apps read /api/me, but CLI, VS Code, mobile, Tauri desktop and Chrome add local plan logic. Local and own-key plans carry no managed usage and no payment; which apps actually offer Local or own-key is set by the trust-boundary document, not by the plan catalog. Local needs no account on Mobile (after an on-device age confirmation), the CLI or VS Code; Electron Desktop chat and web have no Local mode.

## What it is and why it exists

**AGI Subscription** is the single system that decides what a signed-in account may do in the cloud and how much managed AI it may spend. It exists so Web, Desktop, Mobile, CLI, VS Code and Chrome never keep separate plan rules. [requirement] (docs/product/commercial.md, Subscription Ownership Across The Suite: one user has one `subscriptions` row and one billing owner; the same entitlement applies to every surface).

Plain terms used below:
- **Plan tier**: the stored plan name (`free`, `premium`, `max`, `ultra`, `team`, `team_premium`, `enterprise`, plus `local-only` and `byok`). [code] (`BillingPlanTier`, packages/contracts/types/src/billing-catalog.ts:6-16) The Basic plan was removed on 2026-12-24 (D-2026-12-24-05): a stored `basic` is read as `free`. [code] (`REMOVED_PLAN_KEYS`, packages/contracts/types/src/renamed-plan-keys.ts)
- **Credit**: the only usage unit customers see. 1 credit = $0.005 of provider cost (5,000 microUSD). [requirement] (docs/architecture/credits.md, The one public definition)
- **Entitlement**: the answer to "what plan does this account hold right now, and is it paid up". [code] (apps/web/lib/services/entitlement-resolution.ts:217-228)
- **Window**: a time slice with its own cap: rolling 5-hour, rolling weekly, and the billing period (monthly). [code] (packages/contracts/types/src/managed-usage-limits.ts:31-85)

What it does not govern: local inference and BYOK (the user's own provider key). Plans `local-only` and `byok` carry zero managed credits in every window, product limits of zero sandboxes and zero scheduled tasks, and they are absent from the cloud chat capability tiers, so managed chat, cloud sync and projects are denied to them. [code] (managed-usage-limits.ts:20-24, 33-34; billing-catalog.ts:322-336, 583-616). That is the code basis for "local inference needs no payment". Mobile Local mode never asks the server for a plan. [code] (apps/mobile/src/features/billing/store.ts, function `refreshTier` returns early unless app mode is `cloud`). Local needs no account. On Mobile the root routing sends a signed-out user through the on-device age confirmation first, then onboarding and the app, with no sign-in required. [code] (apps/mobile/src/features/auth/services/rootRouting.ts:30-60; apps/mobile/app/index.tsx:9-12). The CLI and VS Code need no account for Local either. Electron Desktop chat has no Local mode. Sign-in SDK calls reach auth hosts in either mobile mode. [requirement] (docs/architecture/trust-boundaries.md:45-60). See SYS-local-inference.

A plan tier existing is not the same as a mode being available on an app. See "Rules: access, plans, modes".

Each stored id is the name the plan is sold under; keys written before the 2026-12-12 rename (`pro`, `max_15x`) are read as `premium` and `ultra`. [code] (renamed-plan-keys.ts:8-11). Nothing else is folded into a plan: the retired ids `hobby`, `pro_plus` and `max_20x` were rewritten in every stored row by migration 0442 (to `basic`, `max` and `max_15x`), and any other key reads as unrecognized. [code] (billing-catalog.ts:1558-1574; apps/web/db/neon/0442_canonical_plan_keys.sql:78-86)

## How it works today

### 1. Who is the account, and what plan does it hold
`resolveEntitlementBundle` is the one entry point. Order: (1) the user's own paid, entitled `subscriptions` row; (2) a team seat in an organization whose owner subscription is entitled, whose plan is seat-bearing, whose funding subscription is a seat plan of the organization's family and whose seat rank is within `licensed_seats`; (3) the user's own lapsed or free row; (4) none. [code] (apps/web/lib/services/entitlement-resolution.ts:376-413)

A status counts as entitled only if it is `active` or `trialing`. Any other status collapses the effective plan to `free`. [code] (packages/contracts/types/src/subscription-entitlement.ts:3-17). Enterprise also tolerates `past_due` and `unpaid` unless the contract is in read-only collection. [code] (subscription-entitlement.ts:19-43)

Access ladder: rank 2 `active`/`trialing` gets managed execution, plan features, purchased-credit spend and plan change; rank 1 `incomplete`/`past_due` gets none (billing portal only); rank 0 everything else. Unknown status ranks 0. [code] (apps/web/lib/services/subscription-access-policy.ts:16-28, 55-79)

### 2. Asking "may this account use X"
- **Capabilities** are static tables keyed by tier: `BILLING_PLAN_CAPABILITY_TIERS` and `canUseBillingPlanCapability`. [code] (billing-catalog.ts:302-372)
- **Product limits** (projects, storage, concurrent turns, sandboxes, scheduled tasks, attachments) come from `BILLING_PLAN_PRODUCT_LIMITS`. [code] (billing-catalog.ts:580-731)
- Apps get both through `GET /api/me`, which returns `plan` (tier, display name, status, period end, `effective_tier`, `subscription_source`, `billing_owner`), `feature_flags`, a `capability_handshake` document, and attachment and message limits. [code] (apps/web/app/api/me/route.ts:250-345)
- The handshake is built from four layers: model, tier, surface, settings (operator kill switches, account and workspace switches). A capability is granted only if every layer grants it. [code] (apps/web/lib/services/capability-handshake-service.ts:114-132, 353-383)

### 3. Spending: reserve, run, settle
Every managed turn calls `reserveManagedUsageRequest`. It checks the organization spend cap, resolves the plan allowance (plan, and the catalog version of the open credit period), applies promotion caps, then calls a database function that takes a per-user lock and decides in one place. Variants: normal plan windows, `extra_usage` funding, and per-app artifact runtime. [code] (apps/web/lib/services/managed-usage-request-service.ts:738-878)
The turn then settles through `finalizeManagedUsageRequest`, which also writes `provider_cost_events`. [code] (managed-usage-request-service.ts:1140-1190; docs/architecture/cost-accounting.md)

Order of funding: plan windows, then bonus credits (soonest expiry first), then purchased credits only when a plan limit is hit and usage credits (extra usage) are on; on Free, credits without a plan have their own rule (below). A turn that crosses a cap finishes on the plan; the next one goes to credits. [requirement] (docs/architecture/credits.md, Consumption order; docs/product/commercial.md, Allowance And Purchased Balance)

### 4. Free accounts use a separate ledger
Free turns are admitted by `free-trial-service` against `free_daily_usage_reservations` and `website_auto_economy_trial_usage`, using the same Free numbers from the limits table. [code] (apps/web/lib/services/free-trial-service.ts:40-46, 394-409; apps/web/lib/services/managed-usage-summary-service.ts:91-92, 119-138). The paid ledger helpers return a zero budget for Free (`isFreeSubject`), so Free admission depends on the Free ledger only. [code] (apps/web/lib/server/managed-usage-policy.ts:98-115) Every public Free request also charges one shared daily stop that scales with the accounts that used Free that UTC day, between a floor and a ceiling the database enforces; half of it is kept for accounts that have used less than their own share of the day, so a few heavy accounts are refused before they can close Free for everyone (0515); while the holds of turns in flight fill the day, a turn is answered "try again shortly" with a retry time and nothing is recorded, and only spending trips it; the accounts behind one network share at most a quarter of its ceiling (over half of the day while few accounts are active), `free_usage_controls.provisional_ip_daily_microusd`, and a hold the store could not give back is closed by the lease sweep with what the reservation was booked at (apps/web/lib/early-access/free-network-spend.ts); when it trips, Free cloud requests are refused until midnight UTC and the owner is alerted on every incident channel through `notifyIncident`. [code] (apps/web/db/neon/0462_free_plan_open_to_every_account.sql; apps/web/db/neon/0515_free_stop_keeps_room_for_every_account.sql; apps/web/lib/early-access/free-usage-program.ts `raiseFreeUsageAlerts`)

### 5. Buying
- **Web**: `POST /api/checkout` creates a Stripe Checkout subscription session; the Stripe webhook writes the subscription and credit period. [code] (apps/web/app/api/checkout/route.ts:494-529; apps/web/app/api/stripe-webhook/route.ts:1-100)
- **Top-ups** (extra credits) via `/api/billing/top-up`, on a paid plan billed by Stripe, Apple or Google and, once the release switch `platform.pay_per_use` is on, on Free (D-2026-12-24-06). [code] (apps/web/app/api/billing/top-up/route.ts:150-168)
- **Mobile stores**: compiled out in v1. [code] (apps/mobile/src/features/billing/storePurchases.json:2)
- **Sales gate**: before checkout, an account with no live paid subscription needs waitlist access. [code] (checkout/route.ts:297-310)

## Implementation map

| Concern | Owner file | Notes |
|---|---|---|
| Plan ids, prices, capabilities, product limits, quota-block codes | packages/contracts/types/src/billing-catalog.ts | the canonical catalog. Its version is `BILLING_PLAN_CATALOG_VERSION` in billing-plan-catalog.ts. |
| Credit math | packages/contracts/types/src/credits.ts | unit constants; charge rounds up to 0.01 credit [requirement] (credits.md, Charging) |
| Window allowances per plan and catalog version | packages/contracts/types/src/managed-usage-limits.ts | `MANAGED_USAGE_LIMITS`, `PLAN_CREDIT_ALLOWANCES` |
| Whether a plan may be sold on a channel | packages/contracts/types/src/billing-revenue.ts | `channelSellability`; a check before a plan goes on sale, it never changes an allowance |
| Recovery choice at a limit | packages/contracts/types/src/work-usage.ts | add credits, turn on usage credits, upgrade, wait |
| Top-up packs and auto-reload | packages/contracts/types/src/billing-topups.ts | $10 min, $1,000 max, $2,000 per day; auto-reload threshold 100 to 100,000 credits |
| Entitled statuses | packages/contracts/types/src/subscription-entitlement.ts | |
| Entitlement resolution | apps/web/lib/services/entitlement-resolution.ts | re-exported by effective-subscription-service.ts |
| Status ladder | apps/web/lib/services/subscription-access-policy.ts | |
| Subscription row read and period credit allocation | apps/web/lib/services/subscription-service.ts | `allocateCreditsForPeriod`, `resetCreditsForNewPeriod`, `carryCreditsForUpgradePeriod` |
| Credit account | apps/web/lib/services/credit-service.ts | `getOrCreateAccount`, `settleCreditsDurably`, `carryUsageIntoUpgradedPeriod` |
| Plan credits to ledger budgets and caps | apps/web/lib/server/managed-usage-policy.ts | warning at 80%, critical at 95% (lines 207-208); Enterprise uncapped ledger allocation (lines 95-102) |
| Billing period for a subscription | apps/web/lib/server/managed-usage-period.ts | periods up to 45 days are used as is; longer (yearly) are cut into monthly slices anchored to the start (lines 46-75) |
| Rolling window sums | apps/web/lib/server/rolling-usage.ts | sums signed `deduction` rows in `credit_transactions`; excludes `is_overage` rows |
| Reserve, settle, error mapping | apps/web/lib/services/managed-usage-request-service.ts | 1,306 lines |
| Usage summary for UI | apps/web/lib/services/managed-usage-summary-service.ts | |
| Free ledger | apps/web/lib/services/free-trial-service.ts | |
| Sales gate | apps/web/lib/server/billing-waitlist-access.ts; apps/web/lib/feature-flags/billing-upgrades.ts; billing-upgrade-gate.ts | |
| Billing owner (Stripe, Apple, Google, manual) | apps/web/lib/server/subscription-billing-owner.ts; subscription-owner-handoff.ts | |
| Seats | apps/web/lib/services/team-seat-entitlement.ts; org-entitlements.ts | |
| Checkout | apps/web/app/api/checkout/route.ts | 621 lines |
| Webhook | apps/web/app/api/stripe-webhook/route.ts and lib/handlers.ts, db.ts, dispute-events.ts, refund-events.ts, seats.ts | |
| Promotions | apps/web/lib/services/usage-limit-promotion-service.ts | flag `billing.usage_promotions`, migration 0390 [requirement] (credits.md, Usage-limit promotions) |
| Mobile store ledger | apps/web/lib/services/mobile-iap-ledger-service.ts; apps/web/app/api/mobile/iap/{verify,catalog,apple-notifications,google-notifications} | |
| Offline license verifier | packages/contracts/licensing; crates/agiworkforce-licensing | verify only, not connected (see Gaps) |
| UI | apps/web/features/billing/{components,hooks,lib,services} | not read in detail [unknown] |

Implementation status: all rows above exist in code. Verification status: see "How to verify".

## Data and state

### Plans, prices and allowances (code is the source)
Prices are `BILLING_PLAN_PRICING` in billing-catalog.ts, listed with their Stripe lookup keys in `docs/architecture/billing-and-pricing.md` section 1. There is one catalog in US dollars; Stripe and the stores localize it. The India prices were removed on 2026-11-28. [code] (billing-catalog.ts; docs/decisions/2026-11-28-global-usd-catalog.md)

| Plan (id) | 5-hour credits (Free: a rolling day) | Weekly | Monthly | Flagship weekly cap |
|---|---|---|---|---|
| Free (`free`) until 2027-01-01 | 1,500 a day | 1,800 | 2,000 | none |
| Free (`free`) from 2027-01-01 | 50 a day | 100 | 400 | none |
| Premium (`premium`) | 250 | 500 | 2,000 | half of weekly |
| Max (`max`) | 1,250 | 2,500 | 10,000 | half of weekly |
| Ultra (`ultra`) | no cap (null) | 5,000 | 20,000 | half of weekly |
| Team (`team`, per seat) | 250 | 500 | 2,000 | half of weekly |
| Team Premium (`team_premium`, per seat) | 1,250 | 2,500 | 10,000 | half of weekly |
| Enterprise (per member) | 1,250 | 2,500 | 10,000 | half of weekly; the organization's contract sets the ceiling |
| Local-only, BYOK | 0 | 0 | 0 | none (no managed usage) |

Source: [code] (`MANAGED_USAGE_LIMITS`, `freeManagedUsageLimit`, `FLAGSHIP_OF_WEEKLY_BUDGET_RATIO`, managed-usage-limits.ts). Every catalog version points at the same table today (`MANAGED_USAGE_LIMITS_BY_CATALOG_VERSION`), so grandfathering is a mechanism, not yet a difference.

The allowance comes from the plan and the catalog version it was sold at, and from nothing else: not the price paid, the channel or the country. [code] (`managedUsageLimitsForCatalogVersion`, managed-usage-limits.ts). A zero cap means zero allowed usage; a null cap means no cap. [requirement] (commercial.md, Plan Presentation And Usage Windows)

### Capabilities by plan
[code] (billing-catalog.ts:315-364)
- Free and up: managed chat, chat tools, projects, memory, skills (making Word, Excel, PowerPoint and PDF files included), connectors, cloud sync (D-2026-12-07-04).
- Premium and up (`PAID_TIERS`, incl. team plans, Enterprise): multi-step tasks, managed API, developer surfaces (CLI and VS Code cloud), Slack app, artifact connectors, Remote Control, Deep Research, image generation (D-2026-12-24-05). Remote Control is Coming soon: `planCapabilityReleased('remote_control')` is false until `REMOTE_CONTROL_RELEASE_STATE` in `packages/contracts/types/src/remote-control-release.ts` is turned on, so pricing and plan cards do not list it.
- Ultra and Enterprise only: video generation.
- Team, Team Premium, Enterprise: team admin. Enterprise only: SSO, SCIM and admin controls.
- Local-only and BYOK: none of the above (not in the cloud chat tiers).

### Product limits (examples)
Free: 5 projects, 1 concurrent turn, 2 sandboxes, 1 custom MCP server, 25 connector tools, 0 scheduled tasks, 5 attachment uploads a day. [code] (`BILLING_PLAN_PRODUCT_LIMITS.free`, billing-catalog.ts:850-868). Premium: 4 concurrent turns, 10 scheduled tasks [code] (billing-catalog.ts:869-909). Max: 20 concurrent turns, 50 scheduled tasks [code] (`MAX_PLAN_PRODUCT_LIMITS`, billing-catalog.ts:792-809). Ultra: 40 concurrent turns; scheduled tasks held at `PLATFORM_SCHEDULE_RUNS_PER_SWEEP` (50) until the schedule sweep grows [code] (billing-catalog.ts:550, 910-930). Free daily caps: 1,000 message writes, 100 conversation creates, 25 MiB egress, 10 emails, 200 vector queries. [code] (`FREE_DAILY_CAPS`, billing-catalog.ts:556-562)

### Tables (names seen in code)
| Table | Role |
|---|---|
| table:subscriptions | one row per user: plan_tier, status, period dates, stripe_subscription_id, stripe_price_id, apple_original_transaction_id, google_purchase_token, plan_catalog_version [code] (entitlement-resolution.ts:39-55; checkout/route.ts:280-285) |
| table:token_credits | credit period balance (allocated, used, top-up portion, catalog version) [requirement] (commercial.md, Allowance And Purchased Balance) |
| table:credit_transactions | the usage ledger: `deduction`, `purchase`, `refund` rows with `amount_microusd`, `metadata.is_overage`, `metadata.is_flagship` [code] (rolling-usage.ts query; top-up/route.ts:190-196) |
| table:managed_usage_requests | one row per reservation with idempotency key and `is_overage` [code] (managed-usage-request-service.ts:919-939) |
| table:provider_cost_events, table:cogs_adjustments | cost of goods ledger [requirement] (docs/architecture/cost-accounting.md) |
| table:billing_disputes, table:billing_refund_requests | disputes and refunds [requirement] (commercial.md, Plan Change) |
| table:free_daily_usage_reservations, table:website_auto_economy_trial_usage | Free ledger [code] (free-trial-service.ts:647-660) |
| table:organizations, table:organization_members | seats: licensed_seats, licensed_premium_seats, seat_type, premium_paid_through [code] (entitlement-resolution.ts:62-93; team-seat-entitlement.ts:18-36) |
| table:beta_invites, table:beta_redemptions | access codes [code] (waitlist/access/route.ts:34-48; billing-waitlist-access.ts:47-53) |
| table:waitlist | per-plan waitlist joins [code] (apps/web/app/api/waitlist/route.ts GET) |
| table:mobile_iap_transactions, table:mobile_app_transactions | store purchase records [code] (mobile-iap-ledger-service.ts:158-203) |

### Periods and windows
- 5-hour and weekly windows are **rolling**: spend in the last 5 hours or 168 hours. They refill as old spend leaves, not at a fixed clock time. The reset time shown is when half of the usage has left. [code] (rolling-usage.ts `halfUsedAt`; quota text in billing-catalog.ts:922-941)
- The monthly total follows the subscription billing period, not a calendar month. [code] (managed-usage-period.ts:46-75)
- Allowance does not roll over; purchased credits carry across renewals; bonus credits expire after 90 days; credits bought on the web expire 12 months after purchase, 6 in Japan; store packs do not expire. [code] (billing-topups.ts) [requirement] (credits.md)

### Top-ups and extra usage
Two different rates, not to be confused: how many credits a dollar buys (`TOP_UP_UNITS_PER_USD` in billing-topups.ts) and what a credit is worth when it is used (`CREDITS_PER_USD` in credits.ts). They differ on purpose: every plan gives more use for the money than every pack (D-2026-12-24-06). [code] (billing-topups.ts; credits.ts) [requirement] (credits.md) Packs $10, $20, $50, $100, $250 or a whole amount; discounts 5 percent from $50 and 10 from $100; auto-reload an extra 5 percent; purchase min $10, max $1,000, $2,000 a day; auto-reload threshold 100 to 100,000 credits (default 500). [code] (billing-topups.ts:5-14). Extra usage (usage credits) must be switched on in Settings > Billing for purchased credits to be spent. [requirement] (commercial.md, Allowance And Purchased Balance)

### Credits without a plan (pay per use, off)
D-2026-12-24-06, behind the switch `platform.pay_per_use`; an unreadable switch is off, and migration 0488 goes before the code. A person on Free may buy credits and stays on Free: nothing renews. [code] (apps/web/lib/feature-flags/platform-levers.ts; apps/web/app/api/billing/top-up/route.ts)

- Who pays is decided once, before a turn reserves anything. Credits pay for a model, an image, Deep Research or a multi-step task Free does not include, and for a turn once Free's own usage is spent. AGI Code, video, schedules, storage and longer context stay with the plans. [code] (apps/web/app/api/llm/v1/chat/completions/lib/credit-turn.ts)
- Web, Desktop and Chrome take them; the phone apps, the developer apps and the API do not. [requirement] (credits.md)
- On every paid plan and on credits: a request runs when what is left covers its expected cost, and is settled in full, never below zero. A plan's request takes no bought credits while extra usage is off. [code] (step-hold.ts; migration 0488)
- On credits without a plan at most two chat turns run at once; one not seen for three minutes gives its place back. [code] (credit-call-life.ts)
- Until a payment is 7 days old a buyer may add at most $50 in all, by card only. An early fraud warning or a dispute holds the balance. [code] (billing-topups.ts; top-up/route.ts) [requirement] (credits.md)

### Configuration names (purposes only)
- STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: Stripe API and webhook signature. [code] (stripe-webhook/route.ts:12-13)
- STRIPE_PRICE_*: retired and not read. Prices are found by their lookup key in the Stripe account. [code] (apps/web/lib/stripe-price-registry.ts) [requirement] (docs/architecture/billing-and-pricing.md section 8)
- AGI_BILLING_WAITLIST_OPEN=1: forces paid upgrades open. [code] (billing-waitlist-access.ts:28-30)
- AGI_MANAGED_COMPUTE_PRIVATE_BETA: incident kill switch for managed compute. [code] (apps/web/lib/managed-compute-gate.ts:40)
- Flag `billing.upgrades_open`: runtime operator switch for the sales gate. [code] (apps/web/lib/feature-flags/billing-upgrades.ts:3)
- Flag `billing.usage_promotions`. [requirement] (credits.md, Usage-limit promotions)

## Rules: access, plans, modes

### Which apps offer which mode
The plan catalog lists `local-only`, `byok` and every other plan as selectable on web, desktop and mobile. [code] (billing-catalog.ts:235-247). That is only visibility in the plan table; Local is offered only on Mobile, CLI, VS Code and the retained Tauri build, not on web or the public Electron Desktop chat (see SYS-local-inference). It does not mean a mode runs on that app. The trust-boundary document sets the real mode support: [requirement] (docs/architecture/trust-boundaries.md:45-60)

| App | Local | Own key | Cloud (subscription) |
|---|---|---|---|
| surface:mobile | yes, on device | not offered | yes; needs the account's current consent to share with AI providers |
| surface:web | no | no | cloud only |
| surface:desktop (public Electron) | chat: no (rejects local-inference commands); local coding sessions run the bundled CLI and may use a local model or a provider key | chat: no key accepted; coding sessions via CLI yes | chat is cloud only |
| surface:cli | yes | yes (`Byok` tier; enforcement left to the user) | managed models need a subscription |
| surface:vscode | yes | yes | subscription required for managed models |
| surface:chrome | no | no | cloud only |

The CLI tier enum has its own `Byok` variant whose enforcement is the user's responsibility, so local and BYOK CLI use is not gated by the account tier. [code] (apps/cli/src/tier_cache.rs:184-200)

In mobile Local mode, the egress guard blocks every managed-cloud host except account controls, withdrawal controls and a content report the user chooses to send; sign-in SDK calls reach auth hosts in either mode. [requirement] (trust-boundaries.md:47-49)

### Rules by mode
| Mode | Subscription rule | Evidence |
|---|---|---|
| mode:local | No plan or payment needed. Mobile Local does not call `/api/me`. Plan id `local-only` has zero managed credits and no sandboxes. Needs no account. Offered only on Mobile (after the on-device age confirmation), CLI, VS Code, desktop coding sessions and the retained Tauri build; not on web or Electron Desktop chat. | [code] (store.ts `refreshTier` guard; billing-catalog.ts:583-599) [requirement] (trust-boundaries.md:45-60) |
| mode:own-key | `byok` plan: zero managed credits; user pays the provider. Not offered on mobile or web. | [code] (managed-usage-limits.ts:34) [requirement] (trust-boundaries.md:46, 56-57) |
| mode:cloud | Needs sign-in. Free uses the Free ledger; paid plans use the reservation system. Managed Free is open to every signed-in account (D-2026-12-01-01). | [requirement] (commercial.md, Bootstrap Rule and Launch Posture) |

A Local-to-cloud move is a separate trust-boundary decision. [requirement] (AGENTS.md section 6)

### Plan resolution rules
1. Own entitled paid row wins over a seat. [code] (entitlement-resolution.ts:395-398)
2. A seat applies only if the org plan is seat-bearing (per-seat or contract), the member's join-order rank is within `licensed_seats`, and the owner subscription is entitled. The funding subscription is the organization's own Stripe anchor, else the owner's subscription when no other organization claimed it (`organizationFundingSubscriptionSql`, the one rule for seats and organization entitlements), and it must itself be a seat plan of the organization's plan family: the stored seat tier records what was bought, so a cancelled or changed funding plan ends the seats. [code] (entitlement-resolution.ts:53-90, 139-147, 162-176; org-entitlements.ts:72-83)
3. Premium seat type depends on `premium_paid_through` and `licensed_premium_seats`. [code] (team-seat-entitlement.ts:18-75)
4. Plans below rank 2 resolve to Free. [code] (subscription-entitlement.ts:12-17)
5. If the seat lookup fails for a workspace member and the caller asked for strictness (`/api/me`), the call throws instead of reporting Free. [code] (entitlement-resolution.ts:258-264, 401-409) [requirement] (CLI comment tier_cache.rs:696-700)

### One billing owner
The source is read in this order. [code] (subscription-billing-owner.ts:47-67)
1. No row reads as `none`.
2. A malformed Stripe subscription id, or ids from more than one of Stripe, Apple, Google, reads as `unverified`; every billing action fails closed.
3. A valid Stripe subscription id reads as `stripe`; an Apple id as `apple`; a Google token as `google`.
4. No such ids and a `free` tier reads as `none`.
5. No such ids but a valid Stripe customer id reads as `stripe`.
6. Otherwise (a non-free tier with no store id, no Stripe subscription id and no Stripe customer id) it reads as `manual`: organization-managed or granted by hand.

`/api/me` reports `manual` for any seat holder. [code] (me/route.ts:304-307)
Handoff: a second channel loses while the owner is still entitled; once the owner is terminal the new purchase takes over and clears the other ids. [requirement] (commercial.md, Subscription Ownership Across The Suite). Store rows expire three days after the paid-through date. [code] (subscription-billing-owner.ts:31, 83-107)

### Sales gate and waitlist
- Applies to an account with no live paid subscription. It needs `billing.upgrades_open` on (or env override), or any row in `beta_redemptions`. Otherwise checkout returns HTTP 403 with the waitlist code. [code] (checkout/route.ts:297-310; billing-waitlist-access.ts:38-66)
- The flag reads closed on any failure. [code] (billing-upgrade-gate.ts:10-34)
- Existing paid accounts keep entitlements; Free users need no code for Free managed usage. [requirement] (commercial.md, Paid Acquisition Gate)
- Access codes open acquisition only; they grant no plan or trial. [requirement] (docs/runbooks/admin-surfaces.md). Redeemed through `validate_and_redeem_invite_code`. [code] (apps/web/app/api/waitlist/access/route.ts:44-48)
- Observation: the gate query counts any `beta_redemptions` row for the user, not only rows from billing-upgrade invites. [code] (billing-waitlist-access.ts:47-53) [inferred] that a beta-program redemption also opens checkout.
- Mobile v1 sells nothing. When store purchase turns on, it opens with no waitlist or code. [requirement] (commercial.md, Paid Acquisition Gate)

### What happens at a limit
The database refuses a reservation with a decision; the server maps it to HTTP and a code. [code] (managed-usage-request-service.ts, `reservationError` and `PLAN_LIMIT_WINDOWS`)
| Decision | HTTP | Code | Recovery |
|---|---|---|---|
| declined (period used up) | 402 | `insufficient_credits` | add credits or upgrade or wait |
| extra_usage_required | 402 | `extra_usage_required` | turn on usage credits |
| session_limit | 429 | `rolling_five_hour_limit_reached` | wait for refill, credits, or upgrade |
| weekly_limit | 429 | `rolling_weekly_limit_reached` | same |
| flagship_weekly_limit | 429 | `flagship_weekly_limit_reached` | choose a standard model |
| artifact_limit | 429 | `artifact_runtime_limit_reached` | per-app cap, other chats unaffected |
| organization spend cap | 402 | `organization_spend_cap_reached` | admin |
| anything else | 503 | `billing_unavailable` | retry |
Free codes: `free_trial_token_budget_reached`, `free_trial_model_only`, `free_trial_feature_unavailable`; plan lacks capability: `plan_upgrade_required`. [code] (billing-catalog.ts:884-921)
Recovery action: Free gets Upgrade; paid self-serve plans whose block is cleared by credits get Add credits; accounts not billed by Stripe, Apple or Google are told to wait or ask whoever manages the plan. [code] (work-usage.ts:22-39, 78-94; managed-usage-request-service.ts:86-104)
The next upgrade ladder is Premium, Max, Ultra; Team and Enterprise have none. [code] (billing-catalog.ts:32-37, 847-860)

### What stops misuse
Several limits work together, so that one account, one mistake or one stolen card cannot spend without a bound.

| Guard | What it stops | Where |
|---|---|---|
| Reservation before every call | A turn that the plan, the balance or the workspace cannot pay | managed-usage-request-service.ts; the step hold in apps/web/app/api/llm/v1/chat/completions/lib/step-hold.ts |
| Rolling windows and the period total | One account using its month at once | managed-usage-limits.ts; rolling-usage.ts (the display read fails open) |
| Turns at the same time, and on bought credits a lease for each | Many turns racing one balance | `maxConcurrentTurns` in billing-catalog.ts; apps/web/lib/services/credit-call-life.ts |
| Shared daily stop of Free | All Free accounts together passing the day's budget | apps/web/lib/early-access/free-usage-program.ts; migrations 0462, 0463 and 0515 |
| Plan breaker | A metering fault that lets a paid plan's accounts spend more than they could | apps/web/lib/server/plan-spend-breaker.ts; migration 0441 |
| Organization ceiling | A workspace passing its contract or its own limit | migration 0436; docs/runbooks/enterprise-billing.md section 5.1 |
| Request rate limits | Bursts on any route | apps/web/lib/rate-limit.ts |
| Limits on a new buyer of credits, one open checkout, and a keyed hash of the card | Card testing and stolen cards | apps/web/lib/services/credit-purchase-service.ts |
| Hold after a fraud warning or a dispute | Spending credits that may have to be paid back | apps/web/app/api/stripe-webhook/lib/dispute-events.ts |
| Sign-in risk | A taken-over account | apps/web/lib/server/risk-signals.ts |
| Loop detection | One task calling a provider again and again; it reports, a person acts | `detectCostLoops` in apps/web/lib/services/cost-rollups.ts |
| Kill switches | A model, provider or capability that has to stop now | docs/architecture/administration.md |

[code] (the files named). The buyer limits and holds on bought credits need migration 0488. What an operator does with a hold is in docs/runbooks/billing-support-and-refunds.md.

### Plan changes
Upgrade goes through `/api/upgrade` with immediate proration; a tier upgrade starts a new billing period and carries usage and purchased balance. On main, not deployed: an upgrade is refused, with nothing charged, while the plan is set to end or a smaller plan is scheduled, and an individual plan cannot be upgraded to Team (`upgradeRefusal` in apps/web/lib/server/stripe-plan-change.ts). A downgrade between individual plans is made in Settings, Billing: it is scheduled for the period end, without proration, and can be taken back until then; Team plans change in the Stripe portal. [code] (apps/web/app/api/billing/downgrade-preview/route.ts; `scheduleDowngrade` in apps/web/lib/server/stripe-plan-change.ts). The person agrees to the terms as shown; the server previews once more before it charges and refuses, with nothing charged, when the price moved by more than the time that passed explains. [code] (apps/web/app/api/upgrade/route.ts; stripe-plan-change.ts) Disputes set `past_due`, take the plan's allowance and hold bought credits, and give both back on a win; a lost one takes what is left of the disputed pack only (from migration 0488, which production does not have yet; before it an opened dispute takes the whole balance). Refunds revoke the refunded share, unless the person who refunds a plan payment keeps the plan: then plan and allowance stay. [requirement] (commercial.md; credits.md)

Refunds of a plan charge whose subscription also funds other users' current-period credit rows (seated Team members) are never instant, on the unused-seven-day path or the statutory-withdrawal path, whatever the consent record: the request goes to `needs_review` for a person. Listing and filing agree. Member credit rows exist even at zero usage, so nearly every seated Team refund is reviewed. The published refund policy says so: a person settles those refunds (apps/web/app/refund-policy/page.tsx). [code] (apps/web/lib/services/billing-refund-service.ts:257-270, 350-415, 450-467)

### Trials
No plan in the catalog sets `trialDays`, so catalog trials do not exist today; a trial can still arrive through a referral. [code] (billing-catalog.ts:166-231 has no `trialDays`; checkout/route.ts:431-438, 454)

### Plans granted by hand
A `subscriptions` row with a paid tier and no store id, no Stripe subscription id and no Stripe customer id is the `manual` source. [code] (subscription-billing-owner.ts:56-66). The mobile review account is meant to get its plan this way. [requirement] (docs/runbooks/mobile-store-first-release.md:92, 179, 431). No admin control writes such a row. A registered test account gets its plan another way: an override that ends after a set number of days and writes no `subscriptions` row. [code] (apps/web/app/api/admin/test-accounts/route.ts; migration 0471)

## Differences between apps

### How each app reads the same entitlement
All five client apps call `GET /api/me` (the surface is passed as a query value) and use `plan.effective_tier`, `plan.tier`, `plan.status` and `capability_handshake`. Usage meters come from `/api/usage`.

| App | How it reads the entitlement | Evidence |
|---|---|---|
| surface:web | Server code resolves the bundle directly and enforces on every managed route; billing screens in `features/billing`. | [code] (entitlement-resolution.ts:384; apps/web/app/api/llm/v1/chat/completions/route.ts:399-460) |
| surface:desktop | The public Electron Desktop shows the hosted web app, so it uses web's resolution. The Tauri code is retained internal code, not the shipped Desktop; it calls `/api/me?surface=desktop`, then uses `canUseBillingPlanCapability` and shared model lists. | [requirement] (AGENTS.md section 5) [code] (apps/desktop/src/services/cloudAccountAuth.ts:693; apps/desktop/src/services/desktopCloudEntitlements.ts:1-71) |
| surface:mobile | Zustand tier store, persisted; refresh only in cloud mode; reads tier, status, source, period end, handshake, attachment and message limits. Defaults to Free until the first refresh; `planCheckOf` reports `confirmed`, `checking` or `unconfirmed`. | [code] (apps/mobile/src/features/billing/store.ts `refreshTier`; planCheck.ts) |
| surface:cli | Caches the tier and handshake in `~/.agiworkforce/cache/tier.toml` for 300 s; fetch timeout 3 s; reads usage from `/api/usage`. | [code] (apps/cli/src/tier_cache.rs:31-35, 734-826; usage_summary.rs:11-32) |
| surface:vscode | Same 300 s cache in extension global state; plan comparison table built from shared catalog functions. | [code] (apps/extension-vscode/src/integrations/tierResolver.ts TIER_CACHE_TTL_MS; features/account-auth/planComparison.ts:1-90) |
| surface:chrome | Fetches `/api/me?surface=web` and answers capability questions with the shared `resolveCapabilityDocumentDecision`. Cloud only. | [code] (apps/extension/src/features/cloud-bridge/capabilityDocument.ts:20-92) [requirement] (commercial.md, Launch Posture; trust-boundaries.md:60) |

### Where an app checks plans in its own way
Rows 8 and 9 describe the retained Tauri build, which is internal code and not the public Desktop (the public Desktop shows the hosted web app). They are listed because they are still in the repository.

| # | App | Place | What it does differently |
|---|---|---|---|
| 1 | surface:cli | apps/cli/src/tier_cache.rs:184-252 | Own `UserTier` enum including `Byok`; own `tier_rank` and `managed_auto_routing_tier` (Team grouped with Pro; Max, Ultra and Team Premium with Max; Free and BYOK with free). |
| 2 | surface:cli | tier_cache.rs:677-710, 734-826 | A fresh cache is returned without a network call; a lower fetched tier never replaces a higher cached one, so a downgrade can lag. |
| 3 | surface:cli | apps/cli/src/usage_summary.rs:22-31 | Own copies of entitled and payment-failed status lists and of the workload labels. |
| 4 | surface:vscode | integrations/tierResolver.ts `coerceTier` | No alias map of its own: `coerceTier` reads `local` itself, passes every other key to the shared `parseBillingPlanTier` (so `pro` and `max_15x` read as `premium` and `ultra`, and retired keys such as `hobby` are unrecognized) and keeps the result only if its own `VALID_TIERS` list holds it, a list that has `local` where the catalog has `local-only`; any other key gives no tier. |
| 5 | surface:mobile | apps/mobile/src/features/billing/subscriptionSource.ts | Own terminal-status set (copy of the server's) and own source labels. |
| 6 | surface:mobile | settings/cloud-billing/index.tsx:155; model-picker/components/ModelPickerSheet.tsx:293 | Direct comparison `=== 'free'`. |
| 7 | surface:mobile | store.ts | Falls back to `effectivePlanTier(plan.tier, plan.status)` when the server omits `effective_tier`. |
| 8 | surface:desktop (retained Tauri code only) | apps/desktop/src/stores/auth.ts:796 | Sets `subscriptionStatus` locally to `none` for Free and `active` for everything else, without reading the server status. This is a client-side display value. |
| 9 | surface:desktop (retained Tauri code only) | src-tauri/src/core/llm/llm_router.rs:586, 766, 851 | A routing hint, not an entitlement check: `free` or `hobby` count as a budget plan when choosing a route, and the default Auto strategy also groups `standard` with them. |
| 10 | surface:chrome | features/side-panel/freePlanNotices.ts; cloud-bridge/freeTrialClient.ts | Free-plan notices and a free-trial gateway client of its own (contents not read). [unknown] |
| 11 | surface:web | many files (about 300 reference plan tiers under apps/web) | Direct `isFreeBillingPlanTier` checks for example in top-up route, LLM route, pricing page, voice allowance. |
| 12 | all | Free vs paid | Free is admitted through a separate ledger (free-trial-service) from paid reservations. |

### Mobile purchase state
`nativePurchases: false` means no purchase, upgrade, top-up or restore control, no store connection and no Play Billing permission. It is fixed per build, never switched by OTA update or server. [code] (apps/mobile/src/features/billing/storePurchases.json:1-14). Server-side store verification, catalog and notification routes exist for when it is turned on. [code] (apps/web/app/api/mobile/iap/*). Mobile shows web billing links for Stripe or manual sources and store links for Apple or Google. [code] (subscriptionSource.ts:44-58)

## Failure handling

| Situation | Behaviour | Evidence |
|---|---|---|
| Usage database cannot answer a reservation | HTTP 503 `billing_unavailable`; no model call (fails closed) | [code] (managed-usage-request-service.ts:283-300) |
| Organization policy or spend lookup fails | 503 `billing_unavailable` | [code] (managed-usage-request-service.ts:331-365) |
| Plan catalog lookup fails | falls back to the current catalog, logs a warning | [code] (managed-usage-request-service.ts:598-612) |
| Rolling usage read fails (display and limit-context paths) | logs a warning and treats usage as 0 (fails open for those reads) | [code] (apps/web/lib/server/rolling-usage.ts, `getRollingUsage` catch) |
| Operator sales switch unreadable | gate stays closed | [code] (billing-upgrade-gate.ts:10-34) |
| Waitlist access check errors | checkout refused with 503 | [code] (checkout/route.ts:299-306) |
| Billing owner unverifiable | all Stripe billing actions refused with a conflict | [code] (subscription-billing-owner.ts:58, 129-136) |
| Subscription lookup fails at checkout | 503, no session created | [code] (checkout/route.ts:286-293) |
| Stripe already bills this customer | 409 conflict | [code] (checkout/route.ts:415-428) |
| Webhook: rate limit, bad signature, or an event whose live or test mode does not match our key | rejected before processing | [code] (stripe-webhook/route.ts) |
| Webhook: the event can never be matched to an account or a price | after several attempts over at least an hour it is recorded as `unprocessable` and acknowledged; a person settles it | [code] (stripe-webhook/lib/unprocessable-event.ts) |
| Webhook: event already done | 200 `Event already processed` | [code] (stripe-webhook/route.ts:56-69) |
| Webhook: same event still processing | 503 with `Retry-After: 10` | [code] (stripe-webhook/route.ts:60-66) |
| Webhook: handler throws | whole event rolled back (one transaction), marked failed, HTTP 500 so Stripe retries | [code] (stripe-webhook/route.ts:71-93) |
| Out-of-order Stripe event resurrecting a canceled row | refused | [requirement] (commercial.md, Plan Change) |
| Seat lookup fails for a workspace member | `/api/me` errors rather than report Free; other paths log and fall back to the user's own row | [code] (entitlement-resolution.ts:401-409) |
| Owner seat type lookup fails | entitled at the Standard seat | [code] (entitlement-resolution.ts:360-374) |
| Seat member ledger cannot be provisioned | logged; entitlement still returned | [code] (entitlement-resolution.ts:198-208) |
| CLI tier fetch fails or times out (3 s) | no tier returned; caller uses its configured default; HTTP 401 clears cache and asks for re-login | [code] (tier_cache.rs:790-826) |
| Mobile refresh fails | keeps cached tier, returns false | [code] (store.ts `refreshTier` catch) |
| Idempotency key reused | 409 `idempotency_in_progress`, `idempotency_replay` or `idempotency_conflict` | [code] (managed-usage-request-service.ts `reservationError`) |
| Enterprise invoice overdue | read-only stage denies managed compute but keeps reads | [requirement] (docs/runbooks/enterprise-billing.md, section 5) |

## How it should work

Established requirements, then proposals.

**Requirements the code already follows**
- One account, one subscription row, one billing owner, one entitlement for all surfaces. [requirement] (commercial.md, Subscription Ownership Across The Suite)
- Credits are the only customer unit; plan numbers live only in `managed-usage-limits.ts`. [requirement] (credits.md, Ownership)
- Model and provider names are never hard-coded in consumers; usage cost comes from the registry and rate card. [requirement] (AGENTS.md section 4; credits.md, Charging)
- Local and own-key use stays usable without managed usage. [requirement] (commercial.md, Subscription Ownership Across The Suite)
- Free usage screens show only Upgrade, never meters (owner decision recorded in project memory; the UsageSection test holds it). [unknown] whether this is enforced on every app; only the web test is named.

**Proposals (not decisions)**
- [proposed] Move the CLI and Tauri status lists and tier ranks, and the VS Code tier list, to one shared function in `@agiworkforce/types` and generate the Rust copy through the existing protocol-type export, so there is one place to change a plan.
- [proposed] Have `/api/me` (or the handshake) carry a ready-made `is_free` and `is_paid` field so apps stop comparing to the string `free`.
- [proposed] Limit the sales-gate redemption query to invites of the billing-upgrade kind, so a beta redemption does not silently open checkout, if that is not intended.
- [proposed] Record a documented, audited operator path for plans granted by hand, so the `manual` source has a known writer.
- [proposed] Make the CLI cache honour a lower fresh tier from the server after a cancellation, or document the up-to-5-minute lag as accepted.
- [proposed] Make the plan catalog surface visibility match real mode support, or document that it is plan visibility only, so a reader does not take `local-only` as available on web.

## Gaps

| Gap | Status | Evidence |
|---|---|---|
| Offline signed licensing (TypeScript package and Rust crate) is built but not connected to any app, UI or enforcement path. No app package depends on it. | implemented, not wired | [code] (packages/contracts/licensing/src/index.ts:1-15; crates/agiworkforce-licensing/src/lib.rs:1-25; search found importers only in its own package, its crate, and generated indexes) |
| Every catalog version shares one allowance table, so grandfathering has never changed a number. | by design for now | [code] (`MANAGED_USAGE_LIMITS_BY_CATALOG_VERSION`, managed-usage-limits.ts) |
| No plan sets a trial length. | none sold | [code] (billing-catalog.ts:166-231) |
| No control gives a real account a plan without a payment. A registered test account can get a plan for a limited time, without a `subscriptions` row. | open: MOBILE-REVIEW-ACCOUNT-PLAN-GRANT-01 | [code] (apps/web/app/api/admin/test-accounts/route.ts; migration 0471) |
| Nothing alerts on a Stripe event that was never delivered, and no job finds a first purchase whose events were all lost. | open | docs/architecture/billing-and-pricing.md section 7.6 |
| Paid sales are gated; mobile sells nothing. | owner decision: no subscription is sold before 2027-01-01 | [requirement] (commercial.md, Bootstrap Rule and Paid Acquisition Gate) |
| Rolling usage read swallows errors as 0 used. | defect risk for meters and reset times | [code] (rolling-usage.ts catch) |
| CLI header comment lists tiers without `team_premium` and claims no per-use credits; code and the enum include `team_premium` and usage read from `/api/usage`. | stale comment | [code] (tier_cache.rs:6-9 vs 184-200; usage_summary.rs:1-8) |
| Apps keep their own plan checks (twelve listed above). | consolidation open | see Differences |
| Free managed path and paid path use two ledgers with duplicated windows logic. | design choice | [code] (free-trial-service.ts:40-46; managed-usage-policy.ts:98-115) |
| Plan catalog marks `local-only` and `byok` selectable on web, desktop and mobile, while those modes are not offered on web, Chrome or desktop chat. | catalog says plan visibility only; Local is offered only on Mobile, CLI, VS Code and the retained Tauri build | [code] (billing-catalog.ts:235-247) [requirement] (trust-boundaries.md:45-60) |
| Free users on mobile and Chrome: whether limit messages match web wording was not compared. | [unknown] | |
| Billing UI components in apps/web/features/billing and Chrome notices not read. | [unknown] | |
| Where the yearly interval is sold for individual plans: catalog has yearly prices for Team only. | by design | [code] (billing-catalog.ts:209-224) |

## How to verify

Nothing here was run by this author; the project folder was read only. All "works" statements are [code]-level.

**Recorded runs in project documents**
- A signed-in managed chat completion was refused with `billing_read_only` for an Enterprise contract in the read-only stage, while a read request still returned 200, on 2026-09-04 in test mode. [requirement] (docs/runbooks/enterprise-billing.md, section 10). This is a document record, not something repeated here.

**Tests that exist (names seen in the tree; results unknown)**
- test:apps/web/lib/services/subscription-access-policy.test.ts (status ladder)
- test:apps/web/lib/server/managed-usage-period.test.ts (period slicing)
- test:apps/web/lib/server/managed-usage-policy.test.ts (caps and budgets)
- test:apps/web/lib/server/subscription-billing-owner.test.ts and subscription-owner-handoff.test.ts (billing owner)
- test:apps/web/lib/services/managed-usage-request-service.test.ts and managed-usage-accounting-service.test.ts (reservation and settlement)
- test:apps/web/lib/services/free-plan-entitlements.test.ts, .labels.test.ts, .policy-source.test.ts
- test:apps/web/lib/services/subscription-service.usage-period.test.ts and subscription-service.store-expiry.test.ts
- test:apps/web/app/api/checkout/route.test.ts, route.catalog-binding.test.ts, route.premium-seats.test.ts, route.tax-errors.test.ts, route.trial.test.ts
- test:apps/web/app/api/waitlist/access/route.test.ts and apps/web/app/api/waitlist/route.test.ts
- test:apps/web/lib/services/usage-limit-promotion-service.live.test.ts (needs a live database)
- test:apps/web/app/api/upgrade/route.seats.test.ts and route.stale-tier.test.ts
- test:apps/mobile/__tests__/trust-boundary.test.ts (mobile Local egress rule, named in trust-boundaries.md)
- packages/contracts/licensing has fixtures shared by TypeScript and Rust verifiers. [code] (crates/agiworkforce-licensing/src/lib.rs:1-25)

**How a human or agent would check, without changing production**
1. Compare `MANAGED_USAGE_LIMITS` with the table above.
2. In a local build with seeded accounts, call `GET /api/me` for each tier and check `plan.effective_tier`, `capability_handshake.granted` and `/api/usage` windows against the tables above.
3. Drive a Free account to a window limit and confirm the code and recovery action per the limit table.
4. With the gate closed, `POST /api/checkout` for a Free account should return 403 with the waitlist code; after redeeming a code, it should create a session.
5. Replay a Stripe test event twice and confirm the second is skipped.
6. On mobile, confirm no purchase control appears while `nativePurchases` is false.
7. Run `pnpm check:llm-operability` (guard chain) per AGENTS.md section 12 for the model-literal and catalog guards.

## Key facts

| Fact | Basis | Source |
|---|---|---|
| Plan tiers are local-only, byok, free, premium, max, ultra, team, team_premium, enterprise; stored keys written before the rename (pro, max_15x) are read as premium and ultra. | read in the code | `packages/contracts/types/src/billing-catalog.ts:6-16`; `packages/contracts/types/src/renamed-plan-keys.ts:8-11` |
| The plan catalog marks every plan, including local-only and byok, selectable on web, desktop and mobile. This is visibility in the plan table, not mode support: Local is offered only on Mobile, CLI, VS Code and the retained Tauri build. | read in the code | `packages/contracts/types/src/billing-catalog.ts:235-247` |
| Mode support by app: mobile has Local and Cloud (no BYOK); web is Cloud only; public Desktop chat is Cloud only and rejects local-inference commands; Chrome is Cloud only; CLI and VS Code support subscription, BYOK and local models. | stated requirement | `docs/architecture/trust-boundaries.md:45-60` |
| local-only and byok get zero managed usage in every window, are absent from the cloud chat capability tiers (managed chat, cloud sync, projects denied), and have zero sandboxes and scheduled tasks. | read in the code | `packages/contracts/types/src/managed-usage-limits.ts:20-24`; `packages/contracts/types/src/billing-catalog.ts:322-336`; `packages/contracts/types/src/billing-catalog.ts:583-615` |
| No plan is financially unlimited: an Enterprise member has a Team Premium seat's allowance, and the organization's contract ceiling bounds the whole. | read in the code | `packages/contracts/types/src/managed-usage-limits.ts:82-84`; `packages/contracts/types/src/managed-usage-limits.ts:284-290`; `apps/web/lib/server/managed-usage-policy.ts:95-102` |
| The CLI has its own Byok tier whose enforcement is left to the user, so local and BYOK CLI use is not gated by the account tier. | read in the code | `apps/cli/src/tier_cache.rs:184-200` |
| Local needs no account: a signed-out Mobile user passes the on-device age confirmation, then onboarding and the app; CLI and VS Code need no account for Local; Electron Desktop chat has no Local mode. In Mobile Local mode the egress guard blocks managed-cloud hosts except account controls, withdrawal controls and a user-sent content report; sign-in SDK calls reach auth hosts in either mode. | read in the code | `apps/mobile/src/features/auth/services/rootRouting.ts:30-60`; `apps/mobile/app/index.tsx:9-12`; `docs/architecture/trust-boundaries.md:45-60` |
| Prices are one catalog in US dollars, `BILLING_PLAN_PRICING`; there is no regional price, and Enterprise is priced by contract. | read in the code | `packages/contracts/types/src/billing-catalog.ts`; `docs/architecture/billing-and-pricing.md` |
| 1 credit equals $0.005 of provider cost (5,000 microUSD); credits are the only usage unit shown to customers. | stated requirement | `docs/architecture/credits.md` |
| What a dollar of a top-up buys (`TOP_UP_UNITS_PER_USD`) and what a credit is worth in use (`CREDITS_PER_USD`) are two constants, kept apart on purpose: every plan gives more use for the money than every pack. Minimum $10, maximum $1,000, $2,000 a day; auto-reload threshold 100 to 100,000 credits. | read in the code | `packages/contracts/types/src/billing-topups.ts`; `packages/contracts/types/src/credits.ts`; `docs/architecture/credits.md` |
| Per-plan credit windows (5-hour / weekly / monthly): Free 1,500 a day/1,800/2,000 until 2027-01-01, then 50 a day/100/400; Premium 250/500/2,000; Max 1,250/2,500/10,000; Ultra none/5,000/20,000; Team 250/500/2,000 per seat; Team Premium and Enterprise 1,250/2,500/10,000 per seat. | read in the code | `packages/contracts/types/src/managed-usage-limits.ts:31-85` |
| Ultra has no 5-hour cap (null); a zero cap means zero allowed usage. | read in the code | `packages/contracts/types/src/managed-usage-limits.ts:63-69`; `docs/product/commercial.md` |
| Flagship-model usage is capped at half of the weekly allowance on Premium, Max, Ultra and per-seat team plans; Free has no flagship cap. | read in the code | `packages/contracts/types/src/managed-usage-limits.ts:27`; `packages/contracts/types/src/managed-usage-limits.ts:250-292` |
| The 5-hour and weekly windows are rolling sums over the last 5 and 168 hours of credit_transactions deductions; rows tagged is_overage are excluded. | read in the code | `apps/web/lib/server/rolling-usage.ts (getRollingUsage)`; `apps/web/lib/services/managed-usage-request-service.ts:480-501` |
| The monthly window follows the subscription billing period; periods over 45 days (yearly) are cut into monthly slices anchored to the start date. | read in the code | `apps/web/lib/server/managed-usage-period.ts:46-75` |
| Entitlement resolves in one function: own entitled paid row, then team seat, then own lapsed or free row, then none. | read in the code | `apps/web/lib/services/entitlement-resolution.ts:376-413` |
| Only active and trialing statuses are entitled; any other status collapses the effective plan to free. Enterprise also tolerates past_due and unpaid unless collection is read-only. | read in the code | `packages/contracts/types/src/subscription-entitlement.ts:3-43`; `apps/web/lib/services/subscription-access-policy.ts:16-28` |
| Apps ask for entitlement through GET /api/me, which returns plan, effective_tier, subscription_source, billing_owner, feature flags and a four-layer capability handshake (model, tier, surface, settings). | read in the code | `apps/web/app/api/me/route.ts:250-345`; `apps/web/lib/services/capability-handshake-service.ts:353-383` |
| Capabilities by tier: connectors on every cloud plan, Free included; Remote Control, Deep Research and images from Premium; multi-step tasks, managed API, developer surfaces, Slack app and artifact connectors from Premium; video only Ultra and Enterprise; team admin on team plans and Enterprise. | read in the code | `packages/contracts/types/src/billing-catalog.ts:315-364` |
| Every managed turn reserves usage through a per-user database function and is refused with a typed decision (402 or 429 codes) or 503 billing_unavailable when billing cannot answer. | read in the code | `apps/web/lib/services/managed-usage-request-service.ts:738-878`; `apps/web/lib/services/managed-usage-request-service.ts:283-300` |
| Funding order is plan windows, then bonus credits, then purchased credits only when usage credits are on; a turn that crosses a cap finishes on the plan. | stated requirement | `docs/architecture/credits.md`; `docs/product/commercial.md` |
| Free accounts are admitted through a separate Free ledger (free_daily_usage_reservations and website_auto_economy_trial_usage); the paid ledger helpers give Free a zero budget. Free product limits include 5 projects, 1 custom MCP server, 25 connector tools, 0 scheduled tasks, 5 daily attachment uploads and 2 sandboxes. | read in the code | `apps/web/lib/services/free-trial-service.ts:40-46`; `apps/web/lib/server/managed-usage-policy.ts:98-115`; `packages/contracts/types/src/billing-catalog.ts:850-867` |
| Checkout is gated: an account without a live paid subscription needs billing.upgrades_open on (or AGI_BILLING_WAITLIST_OPEN=1) or any beta_redemptions row; otherwise POST /api/checkout returns 403 with the waitlist code. The flag reads closed on any error. | read in the code | `apps/web/app/api/checkout/route.ts:297-310`; `apps/web/lib/server/billing-waitlist-access.ts:28-66`; `apps/web/lib/feature-flags/billing-upgrade-gate.ts` |
| A subscription has one billing owner. A malformed Stripe subscription id or ids from more than one channel read as unverified and fail closed. With no store id and no Stripe subscription id: free tier reads none; a valid Stripe customer id reads stripe; otherwise a non-free tier reads manual. Store rows expire 3 days after paid-through. | read in the code | `apps/web/lib/server/subscription-billing-owner.ts:31`; `apps/web/lib/server/subscription-billing-owner.ts:47-67`; `apps/web/lib/server/subscription-billing-owner.ts:109-127` |
| The Stripe webhook rate-limits, verifies the signature, refuses an event whose mode does not match the key (400), dedupes by event id (200 if done, 503 with Retry-After 10 if still processing), runs the handler and idempotency mark in one transaction, and returns 500 on failure so Stripe retries. An event that can never be matched is acknowledged as `unprocessable` after several attempts over at least an hour. | read in the code | `apps/web/app/api/stripe-webhook/route.ts`; `apps/web/app/api/stripe-webhook/lib/unprocessable-event.ts` |
| Mobile v1 sells nothing: storePurchases.json has nativePurchases false, compiled per build; mobile only refreshes the tier in cloud mode. | read in the code | `apps/mobile/src/features/billing/storePurchases.json:2`; `apps/mobile/src/features/billing/store.ts (refreshTier)` |
| CLI and VS Code cache the account tier for 300 seconds; the CLI keeps a higher cached tier over a lower fetched one and times out the fetch at 3 seconds. | read in the code | `apps/cli/src/tier_cache.rs:31-35`; `apps/cli/src/tier_cache.rs:696-710`; `apps/extension-vscode/src/integrations/tierResolver.ts (TIER_CACHE_TTL_MS)` |
| Team seat entitlement comes from the organization's funding subscription (its Stripe anchor, else the owner's), which must be a seat plan of the organization's family, limited by join-order rank within licensed_seats; /api/me reports subscription_source manual for seat holders. | read in the code | `apps/web/lib/services/entitlement-resolution.ts:62-120`; `apps/web/app/api/me/route.ts:304-307` |
| The offline licensing verifier (TypeScript package and Rust crate) is not wired into any app runtime. | read in the code | `packages/contracts/licensing/src/index.ts:1-15`; `crates/agiworkforce-licensing/src/lib.rs:1-25` |
| Every catalog version maps to the same allowance table; a subscription records the version it was sold under. | read in the code | `packages/contracts/types/src/managed-usage-limits.ts:89-96`; `packages/contracts/types/src/billing-plan-catalog.ts:19` |
| No plan in the catalog sets trialDays, so trials come only from referrals. | read in the code | `packages/contracts/types/src/billing-catalog.ts:166-231`; `apps/web/app/api/checkout/route.ts:431-454` |
| Access codes open acquisition only and grant no plan or trial. | stated requirement | `docs/runbooks/admin-surfaces.md`; `docs/product/commercial.md` |
| Apps with their own plan logic include the CLI tier enum, the VS Code tier list (`VALID_TIERS` in tierResolver.ts, which reads each key through the shared parser) and mobile direct free comparisons. The retained Tauri code (not the public Desktop) derives subscription status locally and uses a free/basic/hobby budget-plan routing hint, which is not an entitlement check. | read in the code | `apps/cli/src/tier_cache.rs:184-252`; `apps/extension-vscode/src/integrations/tierResolver.ts:22-42`; `apps/desktop/src/stores/auth.ts:796`; `apps/desktop/src-tauri/src/core/llm/llm_router.rs:757`; `apps/mobile/src/features/settings/cloud-billing/index.tsx:155`; `AGENTS.md section 5` |

## Open questions

- How the mobile review account gets its plan: no control writes the `manual` source (MOBILE-REVIEW-ACCOUNT-PLAN-GRANT-01).
- Is it intended that any beta_redemptions row (not only billing-upgrade invites) opens the paid checkout gate? Code counts any row for the user.
- Is the up-to-5-minute CLI and VS Code cache lag after a cancellation accepted by the owner?
- What do the Chrome free-trial client and free-plan notices check, and do they match web wording and numbers? Not read.
- Do apps/web/features/billing components add any plan checks of their own beyond the shared helpers? Not read.
- Will catalog versions ever differ in allowances, and what is the 30-day notice process in practice? Only the mechanism exists.
- How the Free usage screen rule (Upgrade only, no meters) is enforced on mobile, desktop and Chrome; only a web test is named in project memory.
- Challenge 'local-only and byok listed as available on web, desktop and mobile' was accepted in substance. The catalog does list them for web, desktop and mobile (billing-catalog.ts:235-247), but the page now states this is plan visibility only and adds the per-app mode table from trust-boundaries.md:45-60. The page never claimed Local ran on web; the mismatch between catalog visibility and mode support is now listed as a gap, and the page states that Local is offered only on Mobile, CLI, VS Code and the retained Tauri build.
- Challenge on Tauri desktop logic was accepted in part. The page already marked the Tauri code as retained, but rows 8 and 9 now say plainly they are not the public Desktop, and row 9 is described as a routing hint (free, hobby), not an entitlement check. The findings stay listed because the code is still in the repository.
- Challenge on the manual billing source was accepted and corrected: a valid Stripe customer id with no subscription id reads as stripe (subscription-billing-owner.ts:56-66), and a free tier reads none. Manual needs a paid tier with no store id, no Stripe subscription id and no Stripe customer id.
- Challenge that the top-up rate is not reconciled with the credit definition was checked: the code has two separate constants and D-2026-12-24-06 makes the difference deliberate.
- Challenge that Free has no flagship cap was checked against managed-usage-limits.ts:250-258 and is right. The page table shows none for Free, and says why.
- Challenge on the webhook 503 was checked at stripe-webhook/route.ts:60-66 and is right. The page already mentioned it in prose; it now has its own failure-handling row and key fact.
- The Enterprise unlimited point was checked and is right (managed-usage-limits.ts:82-84; managed-usage-policy.ts:95-102). The page had Enterprise as 'contract (unlimited flag)'. It now states the Infinity allowance and the uncapped ledger constant.

## Project documents found out of date

- `apps/cli/src/tier_cache.rs (module header comment)`: Lists canonical tiers without team_premium and says the CLI no longer reads credits because there are no per-use credits. The code says: The UserTier enum includes TeamPremium, and usage_summary.rs reads /api/usage credit windows (monthly, weekly, five_hour). (apps/cli/src/tier_cache.rs:6-9 versus 184-200; apps/cli/src/usage_summary.rs:1-8, 40-62)
- `packages/contracts/licensing/src/index.ts and crates/agiworkforce-licensing/src/lib.rs (header comments)`: Not outdated as such, but they are the only statement that the verifier is unwired. No project guide says whether Team and Enterprise editions will use it. The code says: No app imports the package or crate; editions are only team and enterprise in the claims schema. (packages/contracts/licensing/src/claims.ts:3-4; searches found no app-level importer)
- `packages/contracts/types/src/billing-catalog.ts (PLAN_SURFACE_VISIBILITY, lines 235-247)`: Marks local-only and byok selectable on web, desktop and mobile, which reads as if those modes run there. The code says: The trust-boundary document says web and Chrome are Cloud only, public Desktop chat is Cloud only, and BYOK is not offered on mobile. This is a catalog-versus-document mismatch; the catalog is code and wins as plan visibility, but it is not mode support. (packages/contracts/types/src/billing-catalog.ts:235-247; docs/architecture/trust-boundaries.md:45-60)
