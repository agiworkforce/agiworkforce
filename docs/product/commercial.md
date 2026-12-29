# Commercial And Launch Model

Status: Current
Owner: Founder + commercial/platform lead
Last updated: 2026-12-26

## Bootstrap Rule

AGI should not burn founder money on unmanaged cloud usage. Local and BYOK can
launch first because users bring their own compute or provider key. Managed Free
compute is open to every signed-in account, with no invitation and no end date
(D-2026-12-01-01, which replaced the public alpha of 2026-06-27);
`AGI_MANAGED_COMPUTE_PRIVATE_BETA` is an incident-response kill-switch only. Paid upgrades remain waitlist/access-code
gated until the founder opens purchasing. The founder said on 2026-11-15 that users cannot buy
subscriptions until 2027-01-01. The web gate is the upgrade waitlist
(`apps/web/lib/server/billing-waitlist-access.ts`) plus checkout itself, which on main stays closed until
`STRIPE_CHECKOUT_ENABLED` or the founder console opens it (`apps/web/lib/billing/checkout-switch.ts`). The ability to meter cost, prevent
abuse, and survive refunds and disputes must keep pace with Free usage and must
pass the paid-launch gate before self-serve paid acquisition opens.

## Launch Posture

| Area          | Current posture                                                                                                                                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local         | Core differentiation. Free to use where technically available.                                                                                                                                                                                                    |
| BYOK          | Explicit provider trust boundary. User pays provider directly.                                                                                                                                                                                                    |
| Managed cloud | Free is open to every signed-in account (D-2026-12-01-01). Paid plan acquisition remains waitlist/access-code gated; existing paid entitlements continue to resolve normally. Env kill-switch only.                                                               |
| Mobile v1     | Small on-device Local LLMs plus signed-in Managed Free. Sells nothing in the app (`nativePurchases: false`); Web paid upgrades remain gated. No Mobile BYOK in v1.                                                                                                |
| Web           | Account/chat state through Neon. No Web BYOK. Managed Free is available after sign-in; paid upgrade acquisition remains waitlist/access-code gated.                                                                                                               |
| Desktop       | Electron Cloud chat consumes the shared account entitlement; Desktop Code uses the host-owned developer runtime shared with CLI/VS Code. The two trust domains remain separate.                                                                                   |
| CLI/VS Code   | Developer/workspace scoped and entitled through the same account; local credentials stay in the shared host credential broker. The requirement is no silent chat sync; the code copies a saved Managed Cloud session to the account after each turn (note below). |
| Chrome        | Cloud-only. Eligible Managed Cloud chats automatically mirror to the shared signed-in account conversation history; browser-task state remains local.                                                                                                             |

**Coding sessions and account history.** `sync_to_account` in `apps/cli/src/agent/mod.rs` copies a saved CLI
session that runs on Managed Cloud into the account's chat history after every turn. A chat deleted in the account
is not made again, and a chat begun in another account is not copied into this one. VS Code and local Desktop
coding sessions run the same path; Local and BYOK sessions are never sent. CLI-SYNC-001, VS-SYNC-001 and
DT-CODE-003 require an explicit handoff first, so code and requirement disagree. Which one changes is an open
founder question (75 in `audit/decisions/open-questions.md`).

## Free Plan

The founder's decisions of 2026-12-01 and 2026-12-02 set the Free plan; the
numbers live in `packages/contracts/types/src/managed-usage-limits.ts` and
`packages/contracts/types/src/billing-catalog.ts`, never here.

- Every account gets Free, counted per account; a shared daily stop that scales
  with active Free accounts is an emergency brake only (D-2026-12-01-01,
  D-2026-12-02-08). Half of it is kept for accounts below their own share of the day,
  so a few heavy accounts cannot close Free for everyone. Only spending closes it: while
  the holds of turns in flight fill it, a person is asked to try again in a moment.
  The accounts behind one network share at most a quarter of its ceiling (open question 20).
- Free's short window is a rolling 24 hours, not five hours: up to 75% of its
  month in any 24 hours and 90% in any week (D-2026-12-01-02), until 2027-01-01. From then on it is a fifth of Premium in every window (D-2026-12-24-06, `docs/architecture/credits.md`).
- Free gets the everyday model class and one open-weight family it can pick;
  Auto stays on the everyday class (D-2026-12-01-04).
- Free has no images and no deep research, and a daily count of uploads and web
  searches (D-2026-12-01-05).
- Free stays at least as generous as Premium until 2027-01-01, so upgrade copy sells
  models and features, not more usage (D-2026-12-02-05).
- Free's usage screen shows only Upgrade where a plan can be bought or its
  waitlist joined (R-05, D-2026-12-02-06). One build differs today. Mobile v1
  sells nothing in the app (`nativePurchases: false`), so its Free usage screen
  shows the plan and when its usage resets, with no Upgrade; how R-05 applies to
  a build that sells nothing is an open owner question. The CLI shows a Free
  account its plan and an Upgrade link only.
  Where nothing can be bought, a limit notice names when usage resets and never
  leaves Upgrade as the only way on (D-2026-12-01-06). Usage is a percentage and
  a reset time, never credits (D-2026-12-01-09).

## Free On Each Surface

The Free launch scope: what a Free account is meant to get on each of the six
surfaces. Plan capabilities are `BILLING_PLAN_CAPABILITY_TIERS` and the Free counts
`BILLING_PLAN_PRODUCT_LIMITS.free` in `packages/contracts/types/src/billing-catalog.ts`;
which capability a Cloud surface needs is `getCloudChatSurfaceCapability` in
`apps/web/lib/free-chat-surface-policy.ts`. This section says what is in scope, not
what has shipped or been seen working: release state, evidence levels and known
limitations per surface are in `knowledge-base/70-qa/start-here/free-launch-readiness.md`,
and the launch gate is `docs/product/requirements.md` section 23.4.

On the Cloud surfaces (Web, Desktop, Mobile, Chrome), after sign-in, the Free plan
includes the following wherever the surface has the feature at all; which surface
has which feature is `docs/product/surface-feature-matrix.md` (Chrome, for
example, has no connectors):

- Cloud chat with Auto and the models Free may pick: the everyday class and one
  open-weight family; Auto stays on the everyday class (D-2026-12-01-04).
- Chat tools, with web search and file uploads under a daily count
  (D-2026-12-01-05); projects, five of them (E34); memory and personalization;
  skills; sync across those four surfaces; past-chat reference (owner decision
  2026-10-22, `definition.md` Entitlements).
- Connectors for released apps, with one custom connector, and Word, Excel,
  PowerPoint and PDF files (D-2026-12-07-04).
- Usage as Upgrade only, and a limit notice that names when usage resets
  (D-2026-12-02-06, D-2026-12-01-06). Mobile is the exception recorded above.

Not on Free on any surface: image generation and Deep Research
(D-2026-12-01-05, kept by D-2026-12-07-05), video generation, multi-step tasks and scheduled tasks, Cloud in the CLI and VS Code,
Cloud API access, large chat files, team administration and single sign-on (the
catalog's capability tiers and Free limits), Remote Control (Coming soon on every
plan, E31 and D-2026-12-01-12), and buying a plan (nothing is sold before
2027-01-01).

| Surface | Free gets                                                                                                                                           | Free does not get, beyond the list above                                    | Basis                                                        |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Web     | Everything in the Cloud list; the Upgrade dialog shows the paid plans and ends at the waitlist.                                                     | Local or own-key chat (Web has neither).                                    | D-2026-12-01-01; `definition.md` Surface Roles               |
| Desktop | The Cloud list, through the hosted web app in the Electron window; AGI Code on a Local model or the person's own key, through the bundled CLI host. | Cloud AGI Code (the Free code-harness ceiling is zero).                     | catalog `managed_chat`; owner minimum                        |
| Mobile  | The Cloud list after sign-in; an on-device Local model with no sign-in.                                                                             | Any purchase in the app (`nativePurchases: false`); own-key chat.           | D-2026-12-01-01; `definition.md` Mobile                      |
| Chrome  | Cloud chat in the side panel; a conversation whose turns all ran in Managed Cloud appears in the account history on the other Cloud surfaces.       | A usage dashboard (Chrome has none on any plan; limits arrive as refusals). | E35; `definition.md` Continuity                              |
| CLI     | A Local model or the person's own provider key; sign-in, `agi usage` and plan display.                                                              | Cloud turns: the server refuses them below Premium.                         | catalog `developer_surfaces`; owner minimum                  |
| VS Code | The CLI-hosted developer session on a Local model, or on the person's own key where the CLI host holds one.                                         | Cloud turns, for the same reason as the CLI.                                | catalog `developer_surfaces`; owner minimum; matrix BYOK row |

"Owner minimum" is what the owner said on 2026-11-22 every Free user must be able
to do: Web on Cloud, Mobile on Local and Cloud, Desktop AGI Code and the CLI on
Local and own key, VS Code on Local (`knowledge-base/00-start/product-overview.md`).
It has no decision record of its own.

E35 grounds Chrome on the founder's instruction of 2026-12-03 that no surface is
held back for paid users. The catalog still holds Cloud in the CLI and VS Code
for Premium and up, and no record applies that instruction to them; whether it
does is founder question 18 in `audit/decisions/open-questions.md`. Until it is
answered, the table above states what the server enforces.

## Managed Credit Requirements

Managed Free is open to every account (D-2026-12-01-01), so these controls must keep
pace with Free usage rather than block it. They are also paid-launch gates:
self-serve paid upgrades do not open until the founder accepts the evidence.

- usage ledger,
- provider price table,
- quota reservation and settlement,
- provider discount accounting,
- fraud/risk controls,
- refund and chargeback policy,
- dispute reserve,
- tax/fee model,
- provider terms review,
- customer-visible retention/deletion rules.

## Payment Guidance

Cards and Stripe are acceptable for low-risk subscriptions and waitlist capture,
but the presence of working checkout code does not open paid purchasing. A
valid access code or founder-opened acquisition gate is required until the paid
waitlist is retired. Managed top-ups can attract fraud, disputes, stolen-card
abuse, and margin loss. For enterprise managed credits, prefer invoice/ACH/wire
and signed order forms before card top-ups.

## Paid Acquisition Gate

- Free users can use the enabled Free managed routes without a waitlist code.
- Existing paid accounts keep their canonical entitlements across all surfaces.
- A Free user cannot start a new paid subscription or upgrade merely because a
  checkout route exists. The acquisition policy must return an access-code or
  waitlist decision before checkout.
- Access codes authorize acquisition, not a second subscription owner or a
  surface-specific entitlement.
- The gate applies to Stripe checkout on Web. Mobile v1 sells nothing in the
  app: `apps/mobile/src/features/billing/storePurchases.json` holds
  `nativePurchases: false` (owner deferral 2026-11-10). When store purchase is
  turned on it opens with no waitlist or access code (owner decision 2026-10-19,
  `audit/registers/mobile-store-feature-justification.md` O2).
- When the founder opens self-serve upgrades, one policy switch and its audited
  rollout state replace the waitlist decision; clients do not fork the rule.

## Subscription Ownership Across The Suite

One user has one `subscriptions` row and exactly one billing owner: Stripe (web),
Apple, or Google. The row must never carry identifiers from two channels at once.
That one effective entitlement applies across Web, Mobile, Desktop, Chrome, CLI,
and VS Code; no surface creates an additional product subscription. Local and
BYOK execution may remain available without managed usage, but any account plan
gate, allowance, or paid feature reads the same canonical entitlement.
`apps/web/lib/server/subscription-billing-owner.ts` reads that as `unverified` and
fails every billing action closed, and store renewal notifications skip a row that
also holds a Stripe subscription id.

Precedence and migration are decided by
`apps/web/lib/server/subscription-owner-handoff.ts` and applied by every write path
(`apps/web/app/api/stripe-webhook/lib/db.ts`,
`apps/web/lib/services/mobile-iap-ledger-service.ts`):

- While the recorded owner is still entitled, the second channel loses. A store
  purchase is refused with a conflict, and a Stripe write leaves the existing owner
  in place and logs the refusal rather than taking the row over silently.
- Once the recorded owner is no longer entitled, cancelled, expired, or a store row
  past its paid-through date plus renewal grace, the new purchase takes ownership
  and the losing channel's identifiers are cleared in the same write, so exactly one
  effective entitlement survives.
- Cancellation stays with the channel that sold the subscription. Nothing in this
  policy cancels a live subscription on the user's behalf.

## Plan Presentation And Usage Windows

Public plan names and prices are owned by `packages/contracts/types/src/billing-catalog.ts`.
The public pricing page separates individual plans from Team and Enterprise; changing
the visible audience does not change the account, billing channel or entitlement.
Display-name changes retain stored plan identifiers and existing price mappings.

The `ultra` tier has no rolling five-hour plan cap. Its weekly and monthly
allowances remain enforced. `packages/contracts/types/src/managed-usage-limits.ts`
represents the absent cap explicitly, and `apps/web/lib/server/managed-usage-policy.ts`
passes a null session ceiling to the reservation path. A zero ceiling continues
to mean zero permitted usage, including for unknown plans.

The account usage contract returns `credits.five_hour: null` for that tier. Clients
omit the session meter and use the remaining active windows when calculating
spendable credits. The allowance comes from the plan and the catalog version it was
sold at, never from the price paid, the channel or the country. Feature-specific
limits, file limits and concurrency admission remain separate; the asterisk on the
pricing card explains that a missing session cap is not unlimited overall usage.

Storage, download and concurrency allowances are owned by
`BILLING_PLAN_PRODUCT_LIMITS`, not display-only rounding in the pricing page.
The dated founder decisions and verification evidence are recorded in
`audit/baselines/seo-content-2026-11-07.json`.

## Profit Target

AGI can target modest margin on managed usage, but only after all processor fees, refunds, chargebacks, taxes, provider cost, support cost, and abuse reserves are accounted for. The product should remain valuable without managed cloud because Local and BYOK are first-class.

## Enterprise Path

Enterprise launch needs:

- organization policy,
- audit logs,
- SSO/SCIM,
- role-based admin,
- provider/connector policy,
- managed-credit ledger,
- support and feedback links,
- release-fix traceability.

The current enterprise control-plane foundation is the first step, not the final enterprise product.

## Plan Change, Proration, And Subscription State Transitions

Upgrade (paid to strictly larger paid allowance) runs through `apps/web/app/api/upgrade`.
Stripe is called with `proration_behavior: 'always_invoice'` and the anchor
`planChangeAnchor` in `apps/web/lib/server/stripe-plan-change.ts` picks for both preview
and apply. A tier upgrade uses `billing_cycle_anchor: 'now'`: a new billing period starts
that day, and the customer pays the new plan's price minus a credit for the unused time
on the old one. Stripe refuses `proration_date` with that reset, so the credit runs until the
person confirms and the order page says the charge can end a few cents higher. Before charging,
the server previews again and refuses when the price moved by more than that. A seat increase
keeps the renewal date, and the preview and the charge share one signed `proration_date`.
Nothing is charged, and the upgrade is refused, while the plan is set to end or a smaller plan is
scheduled: the person first keeps the current plan. An individual plan cannot be upgraded to Team, which
starts as a new plan (`docs/architecture/billing-and-pricing.md`, section 7.2).
Raw usage survives the change: `SubscriptionService.carryCreditsForUpgradePeriod`
refuses any non-upgrade delta and `CreditService.carryUsageIntoUpgradedPeriod` mutates
the existing `token_credits` row in place, `credits_used_cents` is never reset and
`top_up_allocated_cents` is never touched, so consumed usage and purchased balance both
carry forward. The adjustment is keyed by `upgrade_allocation_key`, so a replayed
webhook cannot allocate twice.

Downgrade between individual plans is made in Settings, Billing.
`apps/web/app/api/billing/downgrade-preview/route.ts` shows what changes and then schedules it in
Stripe for the end of the paid period, with no proration (`scheduleDowngrade` in
`apps/web/lib/server/stripe-plan-change.ts`). Nothing changes before that date, and the person can keep
the current plan until then (`apps/web/app/api/billing/resume-cancellation/route.ts`). A Team plan
is changed in the Stripe billing portal, whose proration is Stripe dashboard configuration, not repo
state. `apps/web/app/api/upgrade` refuses any target that is not an upgrade.

A smaller plan that arrives in the middle of a period, which only the portal or the Stripe
Dashboard can cause, comes with the
same `current_period_start`, so `updateSubscriptionFromStripeSubscription` takes the
`allocateCreditsForPeriod` branch. That is a no-op on an existing account, so the
already-granted billing-period allowance is not clawed back mid-period, while plan-tier
gates (model access, rolling caps, surface entitlement) drop immediately with
`plan_tier`. The smaller allowance takes effect at the next renewal, when
`reset_credits_for_period` allocates the new plan's budget and carries only unexpired
purchased balance.

State transitions are ranked by `apps/web/lib/services/subscription-access-policy.ts`,
which is the single ladder every access decision must read:

| Rank | Stored statuses                                                         | Access                                                                |
| ---- | ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 2    | `active`, `trialing`                                                    | Managed execution, plan features, purchased-credit spend, plan change |
| 1    | `incomplete`, `past_due`                                                | None of the above; remediation through the billing portal only        |
| 0    | `unpaid`, `paused`, `canceled`, `expired`, `incomplete_expired`, `none` | None of the above                                                     |

An unrecognized status ranks 0. Access is monotonic: no state lower on this ladder may
grant a capability a higher state withholds, on any plan tier, and the effective plan
tier collapses to `free` below rank 2. `isMonotonicSubscriptionTransition` states the
rule for a transition, and the webhook already refuses the specific resurrection case
where an out-of-order Stripe update would move a `canceled` row back to entitled.

Disputes and chargebacks share the rank-1 `past_due` state. `charge.dispute.created`
records the dispute in `billing_disputes` with the subscription state before it, stores
`past_due`, sets `cancel_at_period_end`, pauses collection in Stripe, takes the plan's allowance of the
current credit period through `revoke_disputed_credits_microusd` and holds bought credits, every
pack of them. `apps/web/app/api/stripe-webhook/lib/dispute-events.ts` settles the outcome.
A dispute that closes won, an inquiry that closes, or one that was prevented gives back
what the opening took, once: inside the same period the allowance returns; after
a renewal it does not, because the period's allowance would have
lapsed anyway; the bought credits can be spent again; and the plan hold lifts to the subscription's
state in Stripe once no other dispute on the account is open. A lost dispute ends the subscription and
takes what is left of the disputed pack. A later win in Stripe returns the plan's
allowance if its period is still open and releases the hold. It does not bring back the ended
subscription or the credits already taken.

That is the behaviour with migration 0488, which production does not have yet. Before it, an opened dispute
takes the whole balance and records how much of it was bought, and after a renewal only that bought
part comes back.

A plan refund takes back the refunded share of the plan allowance of the period the
payment covered, through `revoke_plan_allowance_microusd`, and never purchased credits, nor given ones
once migration 0500 is applied.
It ends the entitlement only when the current period's payment is refunded in full; a
refund of an earlier period's payment changes neither credits nor plan. An operator can
also refund and keep the plan, and then the plan and its allowance stay as they are
(`refundKeepsPlan` in `apps/web/app/api/stripe-webhook/lib/refund-events.ts`), or end the
plan with a partial refund. A top-up refund
calls `handle_top_up_refund`, which retires `top_up_allocated_cents` even after the
balance was spent. Operators refund from `/admin/refunds`, and customers request refunds
on `/refund-policy`; both issue the refund in Stripe, and cancel the subscription there when
the plan is to end. Credits change only when the `charge.refunded` webhook arrives, with one exception: a plan purchase that
we handle after its payment went back (`apps/web/app/api/stripe-webhook/lib/payment-standing.ts`). After a full refund or
a dispute we have not won, no plan starts and no allowance is given. After a part refund the plan starts without the refunded
share. A refund made to keep the plan does not stop it.

An EU, EEA or UK customer who asks within 14 days of a plan payment or a top-up gets the
payment back. Both checkouts require the statement in
`apps/web/lib/billing/withdrawal-consent.ts`, a request for immediate access that
acknowledges a reduced refund, through Stripe `consent_collection` and
`custom_text.terms_of_service_acceptance`; the webhook records its version and time in the
subscription or payment intent metadata. With that record the refund is prorated by the
credits used, as Claude does (support.claude.com/en/articles/12386328): a plan payment by
the share of the period's plan credits not used, a top-up by the share of its credits not
spent. Without it the whole payment is refunded, because EU and UK law allows a deduction
only after an express request for immediate performance.
`apps/web/lib/services/billing-refund-service.ts` issues the refund on request, cancels a
withdrawn plan in Stripe, and records the amount in
`billing_refund_requests.assessed_refund_cents`; an operator settling that request cannot
refund less. The country is the payment's billing address, then the Stripe customer's
address or tax location, then the card's issuing country. Both paths reach Stripe only
through `apps/web/lib/server/payments/stripe-provider.ts`.

## Allowance And Purchased Balance Are Distinct Entitlements

`public.token_credits` carries two balances in one cents ledger:
`credits_allocated_cents` is the spendable total and `top_up_allocated_cents` is the
purchased portion inside it.

| Attribute         | Included plan allowance                | Purchased balance                                                                      |
| ----------------- | -------------------------------------- | -------------------------------------------------------------------------------------- |
| Expiry            | End of the billing period              | Carries across renewals; a purchase older than 12 months is excluded at the next carry |
| Refundable        | In proportion, current period only     | Yes, `handle_top_up_refund` retires the purchase even after it was spent               |
| Revocable         | Yes, on dispute; restored if it is won | Held on dispute; what is left of the disputed pack is taken if it is lost              |
| Transferable      | No                                     | No                                                                                     |
| Consumption order | First                                  | Second, reachable only once the included allowance is exhausted                        |

The consumption order is enforced at admission by
`reserve_managed_usage_request_with_limits_microusd` and
`extend_managed_usage_request_provider_step_microusd` (0392), under the per-user lock:

- A 5-hour, weekly or flagship weekly window funds a turn on the plan while its plan usage
  is below the cap. The turn that crosses the cap finishes on the plan, as Claude lets the
  last message finish; only a turn reserved once the window is already used up goes to
  credits.
- The billing period has a hard edge. The plan's remaining allowance is the pooled
  balance less the bonus and purchased lots still held, and a turn whose estimate exceeds
  it goes to credits, because an overshoot there would be paid from purchased credits.
- A turn sent to credits is admitted only on headroom from
  `prepaid_credit_balances_microusd`: bonus credits, plus purchased credits only while
  usage credits are on, within the personal spend limit (0378). Otherwise it is refused
  with the limit that stopped it. Purchased credits are never spent while usage credits
  are off.
- An admitted credit turn is tagged `is_overage` for its whole life. Every plan window
  (`apps/web/lib/server/rolling-usage.ts`) and the billing-period meter
  (`managed-usage-summary-service.ts`) leave tagged spend out, and the 0298 trigger draws
  it from bonus, then purchased lots.

An account billed by Stripe, Apple or Google, and one on Free once credits without a plan are
released (D-2026-12-24-06), buys credits and switches them on in Settings > Billing (`credits.purchased.self_serve` in the usage summary). Any other
account is told that whoever manages its plan controls them, as business plans at both
leaders leave extra usage to admins. Non-transferability is enforced by migration
`0126_credit_balance_transferability.sql`: the owner of a credit account and of a ledger
entry is immutable, so no write can detach a balance from the identity that paid for it
and from its refund and dispute path.

## Grandfathered Plans And Catalog Versions

A subscription records the billing plan catalog version it was sold under,
`subscriptions.plan_catalog_version` (0300). Checkout sends the current
`BILLING_PLAN_CATALOG_VERSION`; the webhook records it at purchase, keeps it at each
renewal while the subscription stays on the same Stripe price, and records the current
version when the price changes. `resolveEntitlementBundle` reads the subscription
through `resolveSubscriberPlan` in `apps/web/lib/services/plan-catalog-service.ts`, so
every entitlement answer carries the plan and the version the subscriber holds. Each
credit period records the version it was allocated under in
`token_credits.plan_catalog_version`, which is what the reservation path reads for the
5-hour and weekly caps. Allowances per version live in
`packages/contracts/types/src/managed-usage-limits.ts` and resolve through
`managedUsageLimitsForCatalogVersion`, so a reprice or a new allowance table reaches new
buyers while an existing subscriber keeps what they bought for as long as they stay on
that price. `resolvePurchasablePlan` sends a buyer of a withdrawn plan to its successor.

Moving an existing subscriber off the version they bought follows the stricter of the
two leaders: Anthropic's consumer terms (section 6, fetched 2026-09-27) change fees only
from the next renewal term with at least 30 days' notice and a right to cancel first,
and OpenAI's terms of use (read from the search index 2026-09-27, direct fetch blocked)
give 30 days' notice effective at the next renewal. Neither extends that promise to usage
limits; we do, because the allowance is part of what the subscriber bought. Any such move
needs at least 30 days' notice by email and in the product, takes effect only at a
renewal, and states the right to cancel before it applies.

## Cost Of Goods Ledger

What a provider charged us, how shared cost is spread, how margin is computed and what is reconciled
against Stripe and the providers is in `docs/architecture/cost-accounting.md`. No cost or margin figure
belongs in this repository (D-2026-12-02-18); the figures are in the private business archive.

## What Was Read When

The statements on usage windows, plan changes, disputes and refunds were read against the code on
2026-12-26. The launch posture, the Free tables and the enterprise path were last read on 2026-12-04.
