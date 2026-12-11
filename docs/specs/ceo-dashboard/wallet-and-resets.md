# Staff control plane E: wallets, credits, resets and banked resets

Status: Draft
Owner: Billing
Last updated: 2026-12-10

This is deliverable E of the set in `control-plane.md`, whose glossary and principles bind it. It
defines every balance, the ledger, the consumption order, the reset system and banked resets
precisely enough to build. Physical tables belong to `entitlements-architecture.md` (G); this file
fixes the semantics they must carry. "Today" statements were read from source on 2026-12-10, not
run. Migrations marked "NOT YET APPLIED" in their headers (0396, 0429) have an unconfirmed live
state.

## 1. Balance kinds

| Kind                                                                          | Unit                                                  | Money?                                                                                                               | Held in today                                                                                  | Customer sees               |
| ----------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------- |
| Plan allowance, bucket `session` (rolling, `shortWindowHours`, default 5)     | microUSD of metered cost                              | No. A usage limit with no cash value                                                                                 | rolling sum of `credit_transactions` deductions (0347, 0429)                                   | percent used and reset time |
| Plan allowance, bucket `weekly` and sub-cap `weeklyFlagship` (rolling 7 days) | microUSD                                              | No                                                                                                                   | rolling sum, same source                                                                       | percent used and reset time |
| Plan allowance, bucket `period` (billing period)                              | microUSD                                              | No                                                                                                                   | `token_credits` allocated minus used for the current period                                    | percent used and reset time |
| Purchased credits                                                             | microUSD; a credit is `MICROUSD_PER_CREDIT`           | Yes. Paid and refundable under the refund policy. Revenue is counted when charged, never when consumed (principle 4) | `token_credits.top_up_allocated_microusd`, expiring lots in `expiring_credit_purchases` (0298) | credit balance              |
| Granted credits: `promotional`, `tester`, `compensation`, `referral`          | microUSD                                              | Money-valued for spending, but zero cost basis: never paid, never revenue, never refunded as cash                    | `bonus_credit_grants` (0295), sources `referral_referrer`, `referral_friend`, `promo`          | owner decision D5           |
| Banked resets, per category                                                   | count                                                 | No. A right to one reset, never a credit                                                                             | `usage_limit_promotion_grants` (0390), one row per reset                                       | owner decision D6           |
| Allowance boost (new)                                                         | microUSD added to one bucket's cap for a bounded time | No                                                                                                                   | today's `limit_uplift` promotions (0390) are the percentage form                               | percent used falls          |

Bucket names follow `ManagedUsageBucket` in `packages/contracts/types/src/usage-vocabulary.ts`.
Plan values come from `packages/contracts/types/src/managed-usage-limits.ts`, versioned per
subscriber by plan catalog version; this file never states a number.

Purchased and granted credits are separate lot kinds in one credit ledger: never mixed in a lot
and always reported apart. Banked resets are a separate ledger (2.1).

Display rules (owner decisions, unchanged here): plan usage is percent used plus reset time,
never subscription credits; credits appear only when purchased; Free usage screens show only
Upgrade, never meters.

Category mapping from today: `referral_referrer` and `referral_friend` become `referral`; `promo`
becomes `promotional`. Operator goodwill grants are filed as `promo` today
(`features/admin/services/operator-metrics.ts`, `grantBonusCredits`) and must become
`compensation`. `tester` is new. Granted-credit expiry is the code constant
`BONUS_CREDIT_EXPIRY_DAYS` in `bonus-credit-service.ts`; it becomes a per-grant value (D3).

## 2. Ledger model

### 2.1 Entries

Every change to a money balance or a banked-reset balance is one append-only entry. An entry is
never updated or deleted; a correction is a new entry that names the one it reverses. Credits and
banked resets are two ledgers in two tables with two units (cross-cutting rule 4): the credit
ledger counts signed microUSD, the banked-reset ledger counts signed whole resets. No table holds
both, and no entry converts one into the other.

| Field                       | Credit ledger                                                                                         | Banked-reset ledger                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| identity                    | `id`, `account_id`, `created_at` (database clock)                                                     | same                                                   |
| `kind`                      | `purchase`, `grant`, `consume`, `release`, `expire`, `revoke`, `adjust`, `refund`, `carry`            | `grant`, `accrue`, `apply`, `expire`, `revoke`, `trim` |
| `lot_id`                    | the purchased or granted lot drawn on or created                                                      | the banked reset (one row per reset)                   |
| `amount`                    | signed microUSD                                                                                       | signed count                                           |
| `category`                  | `purchased`, or a granted category                                                                    | a banked-reset category (5.2)                          |
| `usage_categories`          | which usage a lot may pay for (2.4)                                                                   | none; the category names the buckets                   |
| `idempotency_key`           | required, unique per `(account_id, idempotency_key)` in its own table, kept for the life of the entry | same                                                   |
| `actor`, `reason`, `source` | staff id, customer, policy run id, webhook event id or system job                                     |
| `reverses_entry_id`         | set on corrections                                                                                    |
| `operation_id`, `job_id`    | the operation and the job (`apps/web/lib/jobs`) that wrote it                                         |

A lot is the unit a grant or purchase creates: amount, category, reason, granting admin,
`created_at`, `effective_at`, `expires_at` (or none where D4 permits), applicable usage categories,
and remaining balance. Remaining balance is derived: the lot's amount plus every entry on that
lot. A stored `remaining` column may exist as a cache. It is written only in the transaction that
writes the entry, and reconciliation checks it.

### 2.2 What changes from today

- **Consumption names no lot.** `token_credits` pools plan allowance, granted and purchased value
  into one allocated/used pair. Which lot was spent is inferred afterwards by position: purchased
  is `min(top_up_allocated, allocated - used)`, granted is the next layer down
  (`prepaid_credit_balances_microusd` and `reconcile_bonus_credit_grants` in 0295). The founder's
  "know how every credit was consumed" needs a `consume` entry per lot drawn, written at
  settlement.
- **Lots are mutable rows.** `bonus_credit_grants.remaining_microusd`, `revoked_at`, and
  `usage_limit_promotion_grants.applied_at` are updated in place. They stay as caches; the entry
  becomes the record.
- **Operator writes are not idempotent.** `grant-credits` mints `goodwill:<random uuid>`,
  `grant-banked-reset` mints `operator-<random uuid>`, and `use-banked-reset` mints
  `operator:<random uuid>` on the server (`apps/web/app/api/operator/route.ts`,
  `features/admin/services/founder-accounts.ts`), so a retried request applies twice.
  `reset-all-usage` has no key. Every write must take a caller-supplied key and replay the stored
  result on a repeat.

### 2.2a Idempotency key

Every per-account effect uses the key `job:<operation id>:<account id>:<action>` (cross-cutting
rule 5). A single-account staff action is an operation of one account, so it uses the same format.
The operation id is minted once, when staff confirm the preview or when the scheduler creates an
occurrence, and a retry reuses it. An account that committed before a timeout therefore replays
its stored result and is never granted, charged or reset twice. A repeat with the same key and a
different body (amount, category, expiry, buckets) is refused with 409. Customer actions such as
"Use reset" keep a client-supplied key in the format today's `apply_key` check accepts.

### 2.3 Concurrency

- **One lock per account.** Every write that changes what the account can spend takes the same
  transaction-scoped advisory lock first. That covers reservation, settlement, grant, revoke,
  expiry, refund, reset, banked-reset apply and boost. Today reservation uses
  `managed-usage:<user>` (0347, 0429) and banked-reset apply uses `usage-limit-reset:<user>`
  (`usage-limit-promotion-service.ts`), so the two never meet. The target is one key,
  `managed-usage:<user>`, or both taken in that fixed order.
- **Lot rows** are read `for update` in consumption order inside that lock. Promotion and policy
  budget rows are locked `for no key update` after the account lock, never before, so the lock
  order cannot deadlock.
- **Reservation before spend.** Admission reserves an estimate and settlement converts it to
  `consume` entries plus a `release` of the remainder. Headroom counts in-flight reservations, as
  `overage_in_flight_microusd` does today.
- **Uniqueness constraints** enforce idempotency; a retry that loses the race reads the winner's
  entry.

### 2.4 Usage categories

A lot lists the usage it may pay for: `all`, or a subset of `chat`, `media` (image and video),
`voice`, `code_execution`, `tools`. The list must be the metering vocabulary the reservation path
already uses; this file adds no new names. A request draws only on lots that cover its category.

### 2.5 Reconciliation

The existing `reconcile-credits` cron (daily 00:07 UTC) is extended to assert, per account:

1. each lot's cached remaining equals amount plus its entries;
2. the pooled `token_credits` figures equal the sum of lots and allowance consumption;
3. no lot is negative, and no expired lot has remaining above zero after the expiry sweep;
4. every banked-reset lot is in exactly one state: available, applied, expired, revoked or
   trimmed.

A mismatch writes an alert and a held correction for review. It never auto-corrects money.

## 3. Consumption order

A request is admitted only while every plan bucket it counts against has headroom, or while a
lot that may pay for it has a balance. The draw order:

| Step | Source                                                                                                                            | Within the step                                                                                                  | Reason                                                                                                                         |
| ---- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1    | Plan allowance buckets (`session`, `weekly`, `weeklyFlagship`, `period`, plus any boost)                                          | all applicable buckets at once                                                                                   | Included in the plan; using it first never wastes paid or granted value                                                        |
| 2    | Automatic banked reset, only if the account chose automatic application (5.4) and the exhausted bucket is in the reset's category | soonest expiry, then oldest                                                                                      | It restores step 1 at no money cost and would otherwise expire unused                                                          |
| 3    | Granted credits covering the usage category                                                                                       | soonest expiry, then category priority `compensation`, `tester`, `promotional`, `referral`, then oldest, then id | Free value first, as Stripe, Orb and Metronome do. Soonest expiry minimises waste. Today's order is expiry, created, id (0295) |
| 4    | Purchased credits, only when the customer has extra usage on (`subscriptions.overage_enabled`)                                    | soonest expiry (expiring lots first), then oldest                                                                | Paid value last, so a refund has the most left to return. The customer's switch is respected, as today                         |

If no step can pay, the request is refused with the plan-limit message the surface already
renders. Nothing goes below zero.

- **Expiry.** A lot is unusable from `expires_at` on, checked against the database clock at
  admission, so a late sweep never lets an expired lot pay. The `expire-bonus-credits` and
  `expire-purchased-credits` crons write `expire` entries for any remainder. An in-flight
  reservation on a lot that expires settles against that lot. The reservation was valid when it
  was made, and the expiry entry takes only what is left.
- **Refund of purchased credits.** Refund writes a `refund` entry for the lot's unspent remainder
  at most, under the account lock, and the payment refund follows the refund policy
  (`billing-refund-service.ts` already prorates a top-up by its unspent share). A refund never
  touches granted lots or plan allowance. An in-flight reservation on the lot is subtracted first,
  as `unsettledTopUpRefundMicrousd` does today.

## 4. Reset system

### 4.1 What a reset is

A reset is an event, not a value: "bucket B of account A counts usage only after time T". For
rolling buckets (`session`, `weekly`, `weeklyFlagship`) it sets a floor: deductions at or before T
stop counting. That is the 0396 design, which keys off the latest `credit_transactions` row of type
`reset`. For `period` it starts a fresh count for the rest of the period without moving the
billing anchor.

Today there are two floors. Operator resets write a `reset` transaction (0396, draft). Banked
resets set `usage_limit_promotion_grants.applied_at`, which only the summary and apply code read.
The target is one `reset` event table: `account_id`, buckets, `effective_at`, source (`policy_job`,
`staff`, `banked_reset`, `subscription_cycle`) and idempotency key. Admission reads the newest
floor per bucket under the account lock.

### 4.2 Reset policy entity

| Field                                                          | Values                                                                                                                                                                                                                       |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `name`, `version`, `enabled`, `reason`, author, approver | versioned; every edit is a new version                                                                                                                                                                                       |
| `scope`                                                        | one of: account, group (static or dynamic), plan list. The account list is frozen at each run and recorded on that run (cross-cutting rule 3)                                                                                |
| `action`                                                       | `reset` (floor), `boost` (add a stated microUSD or percent to a bucket cap until a stated end), `grant_banked_resets` (n, category), `grant_credits` (amount, category, expiry, usage categories)                            |
| `buckets`                                                      | subset of `session`, `weekly`, `weeklyFlagship`, `period`                                                                                                                                                                    |
| `schedule`                                                     | `once` at a local date and time; or `recurring`: daily, weekly (weekdays), monthly (day of month, or last day), every N hours or days from an anchor; or `subscription_cycle`; all with an IANA time zone                    |
| `conditions`                                                   | all must hold at run time: plan in list; bucket percent used at or above X (or below Y); account state active; member of group; last active within N days; not already boosted this window                                   |
| `limits`                                                       | per-account fires per window; a budget ceiling in microUSD committed as 0390 commits `cost_ceiling_microusd`; start and end dates                                                                                            |
| `bankable`                                                     | whether an unused fire accrues a banked reset (5.1)                                                                                                                                                                          |
| `emergency`                                                    | allowed only when `action = reset`. Only the Super Admin may create or run one (cross-cutting rule 8). It skips the second approver but needs step-up, a typed phrase and an audit record, and it appears in the next digest |

**Effective schedule.** A reset is an event, so two schedules cannot be merged into one value.
Rule: per account and bucket, at most one recurring `reset` policy is effective, and the most
specific wins: account, then group, then plan. Between two groups at the same level the higher
staff-set priority wins, and a tie is refused at save time as a conflict. One-off resets, boosts
and grants are additive and never displace the effective schedule.

**Reset types mapped onto the entity.**

| Founder's type                                  | Configuration                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Manual individual                               | staff `reset` on one account, `once` now                                                                                                                                 |
| Manual bulk                                     | bulk operation (6.2) of `reset` over a frozen list                                                                                                                       |
| Scheduled                                       | `once` at a future local time                                                                                                                                            |
| Recurring                                       | `recurring` daily, weekly or monthly                                                                                                                                     |
| Custom interval                                 | `recurring` every N hours or days from an anchor                                                                                                                         |
| Subscription cycle                              | `subscription_cycle`, fired by the period renewal                                                                                                                        |
| Calendar                                        | `recurring` weekly on named weekdays or monthly on a day, in a time zone (for example "group X every Monday 09:00 America/New_York")                                     |
| One-time bonus                                  | `boost` or `grant_banked_resets`, `once`                                                                                                                                 |
| Promotional                                     | any action with a start and end date and a budget ceiling (today's 0390 promotions)                                                                                      |
| Tester-specific                                 | scope = a tester group                                                                                                                                                   |
| Emergency                                       | `emergency` flag on a `reset` action only, Super Admin only, usually scope = plan list, `once` now. Credits, boosts, banked resets and plans are never emergency actions |
| "Extra allowance at a threshold"                | `boost` with condition "bucket at or above X percent", limit one per window. This is today's `limit_uplift`, not a reset and not a credit                                |
| "Immediate extra allowance, schedule unchanged" | `boost`, `once` now; never moves the floor or the schedule                                                                                                               |
| "Reset only eligible accounts"                  | conditions; ineligible accounts are recorded as skipped with the failed condition                                                                                        |

### 4.3 Scheduling and execution

A reset policy is a kind of automation (cross-cutting rule 3). It has no scheduler or cron of its
own. Triggers, recurrence evaluation, run logs, retries and notifications are the automation
engine's, defined in `control-plane-prd.md`. Execution uses the existing job system in
`apps/web/lib/jobs`: `enqueueJob` and the job drain. This section fixes only what a reset run must
guarantee.

- **One run per occurrence.** Each occurrence is enqueued as a job whose idempotency key names the
  automation and the occurrence: `(automation id, occurrence time)`. The policy version is not
  part of the key, so editing a policy cannot make one occurrence fire twice; the run records which
  version it executed. Per-account effects use
  `job:<operation id>:<account id>:<action>` (2.2a), so a retried or duplicated job replays and
  never applies twice. Each account runs in its own transaction under its account lock, and its
  result is applied, skipped (with the failed condition), failed (with the error) or refused.
- **Frozen list.** A recurring policy resolves its accounts once at the start of each run and
  records the list on that run; accounts that join a group mid-run wait for the next occurrence. A
  one-time policy, scheduled or immediate, freezes its list when it is confirmed, so what was
  approved is what runs.
- **Missed runs.** After an outage, the latest missed occurrence runs once; earlier ones are
  recorded as missed and are not replayed. For a reset this loses nothing, since two resets equal
  one. For a scheduled grant it means at most one grant per outage. The record tells staff what was
  skipped, and they can run a bulk grant if they want to make it up.
- **Daylight saving.** Occurrences are computed in the policy's time zone from local wall time. A
  local time that does not exist (spring forward) fires at the first instant after the gap. A
  local time that occurs twice (fall back) fires once, at the first instance, because the
  occurrence key is the local date and time. Hour intervals are computed in UTC; day intervals
  keep local wall time.
- **Clock.** Only the database clock decides whether a run is due, whether a lot has expired and
  what a window holds. Job pickup time, app server time and client time never decide them.

### 4.4 Subscription-cycle interaction

The `period` bucket is anchored to the billing period. Today `cron/reset-credits` (daily
00:00 UTC) rolls `token_credits` to a new period from `subscriptions.current_period_*`. Rules:

- A renewal is the `subscription_cycle` reset of `period`, keyed by the period id, so a replayed
  webhook or cron cannot reset twice. The daily cron is a backstop. Admission must treat a period
  whose `period_end` has passed as ended even before the cron runs.
- A policy `reset` of `period` mid-period sets a floor inside the period. It never moves
  `period_end`, never changes the invoice date and never creates a Stripe object.
- Rolling buckets have no cycle. A renewal does not reset them unless a policy says so.
- **Complimentary plan with no billing period.** An account on a complimentary plan with no paid
  subscription still needs a `period` bucket. Its period is anchored at the complimentary plan's
  start instant and runs in monthly cycles: each cycle ends on the same day of the next month (the
  last day when that day does not exist), and each cycle start is a `subscription_cycle` reset keyed
  by the cycle's start. The last cycle is cut short at the expiry instant. At expiry the account
  reverts to its paid or Free plan. If that plan has a billing period, the `period` bucket follows
  it again, with usage in the current paid period counting as normal. If it is Free, Free's limits
  apply from the expiry instant with a fresh count. No cycle of a complimentary plan creates a
  payment, invoice or revenue record.
- A renewal never consumes, expires or creates banked resets, and does not expire granted or
  purchased lots, which keep their own expiry. Today, carrying lots into the new period is
  `carry_prepaid_credits_into_new_account` (0298); it writes `carry` entries.

## 5. Banked resets

### 5.1 Accrual

A banked reset is created by one of three things:

1. **Staff grant** (`grant-banked-reset`), with reason, step-up and the role's daily limit, as
   today.
2. **Promotion or referral**, as 0390 does with `ensurePromotionResetGrants` and `reset_source`.
3. **Accrual from an unused scheduled reset (new).** A `reset` policy with `bankable = true` fires
   for an account. If, at that moment, the account's usage in every bucket the policy resets is
   below the policy's `bank_below_percent` (D2), the fire is unused. The account's windows are left
   as they are and one banked reset of the policy's category accrues instead. Otherwise the reset
   applies normally. It is one or the other, never both. Subscription-cycle renewals are never
   bankable, so unused period allowance never rolls over.

Accrual happens only for accounts that are not suspended or banned and whose effective plan
covers the category. "Restricted" is not a status (cross-cutting rule 9): a restriction is an
account denial at layer 7, and accrual is skipped only when a denial covers banked resets or the
buckets of the category.

### 5.2 Categories

| Category         | Restarts                                          | Bankable by default                  |
| ---------------- | ------------------------------------------------- | ------------------------------------ |
| `session_weekly` | `session`, `weekly` and `weeklyFlagship` together | yes (today's only behaviour)         |
| `session`        | `session` only                                    | yes                                  |
| `period`         | the period bucket                                 | no; only if the owner allows it (D7) |

A banked reset applies only to its own category's buckets.

### 5.3 Cap, expiry and order

- **Cap.** Per account and category, at most `bank_cap` available (D1). When an accrual or grant
  would exceed it, the soonest-expiring available reset is trimmed (a `trim` entry), as Autumn
  trims oldest first. Staff may grant above the cap only up to a hard ceiling with a reason. Today
  there is no per-account cap; only `MAX_OPERATOR_RESETS_PER_GRANT` per grant and the role's daily
  count.
- **Expiry.** Each banked reset has its own `expires_at`. The default for accrued ones is D1;
  promotional ones use the promotion's `reset_valid_days`, as today. Never non-expiring. An expired
  reset is unusable at the database clock; a sweep writes the `expire` entry.
- **Order.** Soonest expiry first, then oldest granted, then id. This matches today's
  `order by g.expires_at, g.id`. Where every expiry is equal it is oldest first, which is what the
  brief asked for.

### 5.4 Application

- **Manual (default, as today).** The customer taps "Use reset", or staff use it for them. Allowed
  when the nearest bucket in its category is at or above the promotion's `apply_at_percent`, the
  promotion is enabled and covers the plan, and the budget ceiling has room. All of this happens
  under the account lock and an idempotency key.
- **Automatic (new, opt-in per account, D6).** At admission, when a bucket in the category would
  refuse the request, the reservation transaction applies one usable banked reset, writes the
  `apply` entry and the reset event, then admits. It never fires below `apply_at_percent`.
- **Effect.** It is the same reset event as 4.1, with source `banked_reset`. The refreshed amount
  (today `max(session used, weekly used)`) is committed against the promotion's ceiling, as today.

### 5.5 How it differs from resets and credits

- An ordinary reset happens on a schedule or by staff action and is never held. A banked reset is
  held, counted, expires, and is spent only by application.
- Applying a banked reset does not change any policy schedule, and a scheduled reset never
  consumes a banked one.
- Banked resets never convert to or from credits, carry no money value, are never refunded and
  never appear in revenue. Granted credits keep their order (step 3) whether or not a banked reset
  exists; with automatic application the reset is tried first (step 2).

### 5.6 Changes from today's 0390

| Today                                                                         | Target                                                                      |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Rows mutated (`applied_at`, `committed_microusd`)                             | Append-only entries: `grant`, `accrue`, `apply`, `expire`, `revoke`, `trim` |
| Always restarts `session` and `weekly` together                               | Category per reset (5.2)                                                    |
| No per-account cap                                                            | `bank_cap` per category with trimming                                       |
| No accrual from unused resets                                                 | `bankable` policies (5.1)                                                   |
| Manual only                                                                   | Manual or automatic per account                                             |
| No revoke path                                                                | Staff revoke of an available reset, audited                                 |
| Separate lock from reservation                                                | One account lock (2.3)                                                      |
| Floor in `applied_at`, unread by admission                                    | One reset event table read by admission                                     |
| A downgrade to a plan the promotion does not cover strands the reset silently | The reset is shown as "paused on this plan" and keeps its expiry            |
| Server-minted keys on operator grant and use                                  | Caller-supplied keys                                                        |

## 6. Admin operations

### 6.1 Single-account operations

Every operation needs a capability from `staff-roles.md`, a reason, an idempotency key and step-up
where the role matrix says so. Its audit record carries actor, account, before, after, reason, time
and result, written in the same transaction as the change. Today's pattern is `auditStaffChange` or
`recordAuditEvent` with `db: tx`.

| Operation                                                  | Ledger effect                                                                                         | Undo or compensation                                                                |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Grant credits (category, amount, expiry, usage categories) | `grant` lot                                                                                           | Revoke the unspent remainder; spent value cannot be undone                          |
| Adjust credits (+ or -)                                    | `adjust` on a named lot; a minus is capped at the lot's remaining                                     | The opposite adjustment                                                             |
| Revoke a grant                                             | `revoke` of the remaining. The function `revoke_bonus_credit_grant` exists; no admin route or UI does | Re-grant as a new lot, linked                                                       |
| Grant banked resets                                        | `grant` entries                                                                                       | Revoke the available ones                                                           |
| Revoke a banked reset                                      | `revoke`                                                                                              | Re-grant                                                                            |
| Apply a banked reset for the customer                      | `apply` plus reset event                                                                              | None; covered by the confirmation                                                   |
| Reset usage (buckets chosen)                               | reset event                                                                                           | None exact. A wrong reset is compensated by no action; the preview is the safeguard |
| Boost allowance                                            | boost row with end time                                                                               | End the boost now                                                                   |
| Create, edit, pause a policy                               | new policy version                                                                                    | Restore the previous version as a new version                                       |

### 6.2 Bulk and scheduled operations

Bulk operations follow the core model's definition and run as jobs (cross-cutting rule 3):

- **Selection.** A one-time operation, scheduled or immediate, freezes its list when it is
  confirmed, and the preview is made from that list. A recurring policy freezes its list again at
  each run (4.3). The preview shows the affected count, the per-account before and after, the
  skips and the total microUSD or count.
- **Execution.** A dry run is available. Confirming mints one operation id. Each account's effect
  uses `job:<operation id>:<account id>:<action>`, so a retry finishes only what has not committed,
  and a changed body under the same key gets 409. Each account gets its own result row.
- **Approval.** Which roles may act, and which totals need a second approver, are set only by the
  matrix in `staff-roles.md` (cross-cutting rule 6). The one exception is an emergency `reset`
  policy (4.2). It is Super Admin only and skips the second approver, but not step-up, the typed
  phrase, the audit record or the digest. Credit grants, boosts and banked-reset grants are never
  emergency actions, so they never skip approval.

Scheduled and recurring grants are policies (4.2) with the `grant_credits` or
`grant_banked_resets` action. Automation rules from the founder's section 13, such as "tester group
X gets credits expiring after 14 days", are policies triggered by group membership. Their expiry is
the lot's own `expires_at`, and leaving the group revokes the remainder only if the rule says
`revoke_on_exit`.

**Group-carried grants (cross-cutting rule 1).** When a group carries credits or banked resets,
adding an account to it is checked as the grant itself. The person adding the account, or the
rule's creator for an automation or dynamic-group sync, must hold the grant capability. The
grant's value counts toward the role's per-grant and daily limits and toward the approval
thresholds. A dynamic group carries credits only under an approved ceiling on its member count. The
membership write and the grant entries commit in one transaction. A group-carried grant is keyed
by `(group id, grant version, account id)`, not by the membership row, so removing and re-adding a
member, or a dynamic group whose membership flaps, never grants the same version twice
(cross-cutting rule 5). A new grant version, which a staff edit creates, grants once more to
current members.

## 7. Edge cases

| Case                             | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Upgrade mid-window               | The new plan's caps apply at once, read by the subscriber's catalog version. Usage already in each bucket stays and is measured against the new caps                                                                                                                                                                                                                                                                                                  |
| Downgrade mid-window             | The lower caps apply at once. A bucket over its new cap shows 100% and refuses until usage rolls out, or until renewal for `period`. Lots are unaffected. Banked resets whose category the new plan lacks are paused, not deleted                                                                                                                                                                                                                     |
| Complimentary plan expiry        | A complimentary plan ends only at its expiry or when the CEO revokes it, with notice to the account (cross-cutting rule 13). No budget, cost ceiling or credit balance ends it. Caps revert to the paid plan at the expiry instant, at the database clock. Lots granted with the complimentary plan and marked `expires_with_plan` expire with it; other lots keep their own expiry. No payment, invoice or revenue record is created at start or end |
| Suspended account                | Admission refuses (layer 2). Policies record `skipped: suspended`. No accrual. Expiry sweeps still run. Staff may grant, but nothing becomes usable until the account is reactivated. No grant or tester status reopens it                                                                                                                                                                                                                            |
| Refund                           | Purchased: section 3. A chargeback on a partly spent lot takes the remainder only. The shortfall is recorded for billing review; the balance is never negative                                                                                                                                                                                                                                                                                        |
| Negative balance attempt         | Refused by check constraints and by the lock-held headroom check. A minus adjustment or revoke above the remaining is refused, not clamped silently                                                                                                                                                                                                                                                                                                   |
| Concurrent grant and consumption | Both take the account lock. The grant is visible to the next admission in full or not at all, and a reservation never reads half a grant                                                                                                                                                                                                                                                                                                              |
| Clock skew                       | Only the database clock decides. Client-sent times are accepted only as schedule definitions and expiry dates, validated against server now                                                                                                                                                                                                                                                                                                           |
| Two staff act at once            | Idempotency keys plus the lock. Policy edits use the `version` column as a compare-and-set, as 0390 does                                                                                                                                                                                                                                                                                                                                              |
| Local or BYOK plan               | Receives no complimentary plan and no Managed Cloud grant (cross-cutting rule 11)                                                                                                                                                                                                                                                                                                                                                                     |
| Plan without caps (`unlimited`)  | Resets and boosts are refused with `uncapped`, as today. Lots stay unspent                                                                                                                                                                                                                                                                                                                                                                            |
| Free account                     | Free shows Upgrade only. Whether Free may hold banked resets or granted credits is D6 and D5                                                                                                                                                                                                                                                                                                                                                          |
| Deletion and erasure             | `bonus_credit_grants` and `usage_limit_promotion_grants` cascade on profile delete. Purchased-credit and payment entries may carry a legal retention duty that conflicts with erasure. How long they are kept and how they are pseudonymised is a legal and compliance decision for `docs/compliance/`, not set here. Promotion budget counters are aggregates and stay                                                                               |

**Separation.** Granted credits, banked resets, boosts and complimentary plans never call Stripe or
a store and never write an invoice, payment or revenue row. Revenue reporting reads only
`purchase`, `refund` and subscription payments that carry a payment reference. That bonus credits
are excluded from revenue today is unverified; it needs a check in `cost-rollups.ts` and the
economics routes before this spec is called met.

## 8. Owner decisions needed

| ID  | Decision                                                                      | Options                                                                                                      |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| D1  | Banked-reset cap and expiry for accrued resets                                | cap 1, 3 or 5 per category; expiry 7, 30 or 90 days                                                          |
| D2  | When a scheduled reset counts as unused                                       | usage below 25%, 50%, or exactly 0% at fire time                                                             |
| D3  | Default expiry for granted credits, per category                              | keep 90 days for all (today); or compensation 365, tester with the tester grant, promotional and referral 90 |
| D4  | Whether any granted category may be non-expiring                              | none; compensation only                                                                                      |
| D5  | What a customer sees for granted credits, given "credits only when purchased" | shown as a labelled bonus balance with expiry; or hidden, with percent meters only                           |
| D6  | Automatic banked-reset application and Free                                   | manual only (today); opt-in automatic; and whether Free holds banked resets or granted credits at all        |
| D7  | Whether the `period` bucket may be banked                                     | no (recommended: it is the costliest); yes with cap 1                                                        |
| D8  | Granted-credit category priority within equal expiry                          | as in section 3, or staff-set priority per lot                                                               |
